import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { calculateRate, autoAllocateCourier } from './rating';
import { runFraudCheck } from '../fraud/engine';
import { getAdapter } from '../couriers/adapter';
import { pushFulfillmentToShopify } from '../shopify-app/fulfillment';
import { CourierFactory } from '../couriers/core/CourierFactory';

export const ordersRouter = Router();
ordersRouter.use(requireAuth);

function sellerIdOf(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller account');
  return req.user!.sellerId;
}

const createOrderSchema = z.object({
  order_reference: z.string().optional(),
  order_date: z.string().optional(),
  payment_mode: z.enum(['PREPAID', 'COD', 'prepaid', 'cod'], { required_error: "Payment Mode is required" }).transform(v => v.toLowerCase() as 'prepaid' | 'cod'),
  cod_amount: z.number().min(0).default(0),
  declared_value: z.number().min(0).default(0),
  customer: z.object({
    name: z.string().min(2, "Consignee Name must be at least 2 characters"),
    email: z.string().email("Invalid email format").optional().or(z.literal('')),
    phone: z.string().regex(/^[6-9]\d{9}$/, "Invalid Indian Mobile Number"),
  }),
  shipping_address: z.object({
    address_line_1: z.string().min(5, "Address must be at least 5 characters long"),
    address_line_2: z.string().optional(),
    landmark: z.string().optional(),
    city: z.string().min(2, "City is required"),
    state: z.string().min(2, "State is required"),
    country: z.string().optional(),
    postal_code: z.string().regex(/^\d{6}$/, "Pincode must be exactly 6 digits"),
  }),
  billing_address: z.any().optional(),
  package: z.object({
    weight: z.number({ required_error: "Weight is required" }).positive("Weight must be greater than 0"),
    length: z.number().positive("Length must be positive").optional(),
    width: z.number().positive("Width must be positive").optional(),
    height: z.number().positive("Height must be positive").optional(),
    unit: z.string().optional(),
  }),
  items: z.array(z.any()).optional(),
  shipping: z.object({
    courier_id: z.string().uuid().nullable().optional(),
    service_type: z.string().optional(),
  }).optional(),
  notes: z.string().optional(),
  metadata: z.any().optional(),
  warehouse_id: z.string().uuid("Invalid Warehouse selection").optional(),
});

ordersRouter.post(
  '/fraud-check',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const { mobile, address, city, state, pincode, paymentMode, codAmount } = req.body;
    const result = await runFraudCheck({
      sellerId,
      mobile: mobile || '',
      address: address || '',
      city: city || '',
      state: state || '',
      pincode: pincode || '',
      paymentMode: paymentMode === 'cod' ? 'cod' : 'prepaid',
      codAmount: codAmount || 0,
    });
    res.json(result);
  }),
);

ordersRouter.post(
  '/',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const dto = createOrderSchema.parse(req.body);

    const lengthCm = dto.package.length;
    const widthCm = dto.package.width;
    const heightCm = dto.package.height;
    const deadWeightKg = dto.package.weight;

    const volWeight = lengthCm && widthCm && heightCm
      ? (lengthCm * widthCm * heightCm) / 5000
      : 0;
    const billedWeight = Math.max(deadWeightKg, volWeight);

    // Fraud check (stored on the order, not blocking — seller decides)
    const fraud = await runFraudCheck({
      sellerId,
      mobile: dto.customer.phone,
      address: dto.shipping_address.address_line_1 + ' ' + (dto.shipping_address.address_line_2 || ''),
      city: dto.shipping_address.city,
      state: dto.shipping_address.state,
      pincode: dto.shipping_address.postal_code,
      paymentMode: dto.payment_mode,
      codAmount: dto.cod_amount,
    });

    // Fetch warehouse details to get origin pincode
    const warehouseRes = await queryOne<{ id: string, pincode: string, name: string, contact_phone: string, address_line1: string, city: string, state: string }>(`SELECT id, pincode, name, contact_phone, address_line1, city, state FROM warehouses WHERE id = $1`, [dto.warehouse_id || null]);
    const originPincode = warehouseRes?.pincode || '110001';

    // Resolve courier (manual or auto)
    const reqCourierId = dto.shipping?.courier_id;
    let rate;
    if (reqCourierId) {
      rate = await calculateRate({
        courierId: reqCourierId,
        sellerId,
        weightKg: billedWeight,
        paymentMode: dto.payment_mode,
        codAmount: dto.cod_amount,
      });
    } else {
      rate = await autoAllocateCourier(sellerId, originPincode, dto.shipping_address.postal_code, billedWeight, dto.payment_mode, dto.cod_amount);
    }
    if (!rate) throw new ApiError(422, 'No courier available for this route/weight combination');

    const wallet = await queryOne<{ id: string; balance: string; credit_outstanding: string }>(
      `SELECT id, balance, COALESCE(credit_outstanding,0) AS credit_outstanding FROM wallets WHERE seller_id = $1`,
      [sellerId],
    );
    if (!wallet) throw new ApiError(500, 'Wallet not found for seller');

    const balance     = parseFloat(wallet.balance);
    const outstanding = parseFloat(wallet.credit_outstanding);

    // Check if seller has a credit facility (postpaid wallet)
    const creditFacility = await queryOne<any>(
      `SELECT * FROM credit_facilities WHERE seller_id = $1 AND status = 'active'`,
      [sellerId],
    );

    let useCredit = false;
    let availableToSpend = balance; // prepaid only by default

    if (creditFacility) {
      const creditLimit    = parseFloat(creditFacility.credit_limit);
      const availableCredit = creditLimit - outstanding;
      availableToSpend = balance + availableCredit; // wallet + remaining credit
      useCredit = balance < rate.totalFreight; // only go to credit if wallet can't cover

      // Hard block: credit facility exhausted
      if (creditFacility.auto_block_at_limit && availableCredit <= 0 && balance < rate.totalFreight) {
        throw new ApiError(402, 'Credit limit exhausted. Please recharge your wallet.');
      }
      if (availableToSpend < rate.totalFreight) {
        throw new ApiError(402, `Insufficient balance. Wallet ₹${balance.toFixed(2)} + Available credit ₹${availableCredit.toFixed(2)} < Required ₹${rate.totalFreight}`);
      }
    } else {
      // Prepaid only — block if insufficient
      if (balance < rate.totalFreight) {
        throw new ApiError(402, `Insufficient wallet balance. Required ₹${rate.totalFreight}, available ₹${balance.toFixed(2)}`);
      }
    }

    const order = await withTransaction(async (client) => {
      const orderRes = await client.query(
        `INSERT INTO orders (
          seller_id, seller_order_id, status, payment_mode,
          consignee_name, consignee_phone, consignee_email,
          consignee_address1, consignee_address2, consignee_city, consignee_state, consignee_pincode,
          warehouse_id, dead_weight_kg, length_cm, width_cm, height_cm, volumetric_weight_kg, billed_weight_kg,
          declared_value, num_pieces, item_description,
          courier_id, auto_allocated, base_freight, cod_charge, margin_applied, total_freight, cod_amount,
          fraud_score, fraud_flags
        ) VALUES (
          $1,$2,'unprocessed',$3,
          $4,$5,$6,
          $7,$8,$9,$10,$11,
          $12,$13,$14,$15,$16,$17,$18,
          $19,$20,$21,
          $22,$23,$24,$25,$26,$27,$28,
          $29,$30
        ) RETURNING *`,
        [
          sellerId, dto.order_reference || null, dto.payment_mode,
          dto.customer.name, dto.customer.phone, dto.customer.email || null,
          dto.shipping_address.address_line_1, dto.shipping_address.address_line_2 || null, dto.shipping_address.city, dto.shipping_address.state, dto.shipping_address.postal_code,
          dto.warehouse_id || null, deadWeightKg, lengthCm || null, widthCm || null, heightCm || null, volWeight, billedWeight,
          dto.declared_value, dto.items ? dto.items.length || 1 : 1, dto.notes || null,
          rate.courierId, !reqCourierId, rate.baseFreight, rate.codCharge, rate.marginApplied, rate.totalFreight, dto.cod_amount,
          fraud.score, JSON.stringify(fraud.flags),
        ],
      );
      const newOrder = orderRes.rows[0];

      const charge = rate.totalFreight;

      if (useCredit && creditFacility) {
        // Deduct from credit: wallet goes negative (or partial wallet + partial credit)
        const walletPays  = Math.min(balance, charge);
        const creditPays  = charge - walletPays;
        const balAfter    = balance - walletPays;
        const newOutstanding = outstanding + creditPays;

        await client.query(
          `UPDATE wallets SET balance = $1, credit_outstanding = $2 WHERE id = $3`,
          [balAfter, newOutstanding, wallet.id],
        );
        await client.query(
          `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
           VALUES ($1,'credit_utilized',$2,$3,$4,$5,$6)`,
          [wallet.id, charge, balance, balAfter, newOrder.id,
           `Freight on credit — wallet ₹${walletPays.toFixed(2)}, credit ₹${creditPays.toFixed(2)} — order ${newOrder.mozopost_order_id}`],
        );
        await client.query(
          `INSERT INTO credit_transactions
             (credit_facility_id, seller_id, order_id, type, amount, outstanding_before, outstanding_after, description)
           VALUES ($1,$2,$3,'utilized',$4,$5,$6,$7)`,
          [creditFacility.id, sellerId, newOrder.id, creditPays, outstanding, newOutstanding,
           `Freight for order ${newOrder.mozopost_order_id}`],
        );
      } else {
        // Normal prepaid debit
        const balBefore = balance;
        const balAfter  = balBefore - charge;
        await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [balAfter, wallet.id]);
        await client.query(
          `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
           VALUES ($1,'debit',$2,$3,$4,$5,$6)`,
          [wallet.id, charge, balBefore, balAfter, newOrder.id,
           `Freight charge for order ${newOrder.mozopost_order_id}`],
        );
      }

      return newOrder;
    });

    // Book AWB with courier (mock or live depending on configured keys)
    const adapter = getAdapter(rate.courierCode);

    const booking = await adapter.book({
      orderId: order.id,
      mozopostOrderId: order.mozopost_order_id,
      customer: {
        name: dto.customer.name,
        phone: dto.customer.phone,
        email: dto.customer.email,
      },
      shipping_address: {
        address_line_1: dto.shipping_address.address_line_1,
        address_line_2: dto.shipping_address.address_line_2,
        city: dto.shipping_address.city,
        state: dto.shipping_address.state,
        postal_code: dto.shipping_address.postal_code,
      },
      originPincode: originPincode,
      warehouseId: warehouseRes?.id,
      originName: warehouseRes?.name,
      originPhone: warehouseRes?.contact_phone,
      originAddress: warehouseRes?.address_line1,
      originCity: warehouseRes?.city,
      originState: warehouseRes?.state,
      package: {
        weight: billedWeight,
        length: dto.package.length,
        width: dto.package.width,
        height: dto.package.height,
      },
      items: dto.items?.map((item: any) => ({
        name: String(item.name || 'Item'),
        sku: String(item.sku || ''),
        quantity: Number(item.quantity || item.qty || 1),
        price: Number(item.price || item.unit_price || 0),
      })),
      payment_mode: dto.payment_mode,
      cod_amount: dto.cod_amount,
      declared_value: dto.declared_value,
    });

    if (booking.success) {
      await query(`UPDATE orders SET awb_number = $1, status = 'booked' WHERE id = $2`, [booking.awbNumber, order.id]);
      await query(
        `INSERT INTO tracking_events (order_id, status, location, description, source)
         VALUES ($1,'booked','Origin Hub','Shipment booked with courier',$2)`,
        [order.id, booking.mock ? 'mock' : 'live'],
      );

      // Non-blocking: push fulfillment back to Shopify if this order came from Shopify
      pushFulfillmentToShopify(order.id, booking.awbNumber!, rate.courierCode, rate.courierCode)
        .catch(err => console.error('[orders] Shopify fulfillment push failed:', err));
    } else {
      // Revert if booking failed (refund)
      await withTransaction(async (client) => {
        await client.query(`UPDATE orders SET status = 'unprocessed', courier_id = NULL WHERE id = $1`, [order.id]);
        const w2 = await client.query(`SELECT balance FROM wallets WHERE seller_id = $1`, [sellerId]);
        const currBal = parseFloat(w2.rows[0].balance);
        const refBalAfter = currBal + rate.totalFreight;
        await client.query(`UPDATE wallets SET balance = $1 WHERE seller_id = $2`, [refBalAfter, sellerId]);
        await client.query(
          `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
           VALUES ((SELECT id FROM wallets WHERE seller_id = $1),'credit',$2,$3,$4,$5,$6)`,
          [sellerId, rate.totalFreight, currBal, refBalAfter, order.id, `Refund: Booking failed for ${order.mozopost_order_id}`],
        );
      });
      throw new ApiError(400, booking.error ? `[${rate.courierCode.toUpperCase()} API] ${booking.error}` : 'Courier API rejected booking');
    }

    res.status(201).json({
      order: { ...order, awb_number: booking.awbNumber, status: 'booked' },
      fraud,
      courierMock: booking.mock,
    });
  }),
);

ordersRouter.post(
  '/bulk-book',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const { orderIds } = z.object({ orderIds: z.array(z.string().uuid()) }).parse(req.body);

    const results = [];
    
    // Process sequentially to easily handle wallet state and external API limits
    for (const orderId of orderIds) {
      try {
        const order = await queryOne<any>(`SELECT * FROM orders WHERE id = $1 AND seller_id = $2`, [orderId, sellerId]);
        if (!order) {
          results.push({ orderId, success: false, message: 'Order not found' });
          continue;
        }
        if (order.status !== 'unprocessed') {
          results.push({ orderId, success: false, message: `Order is already ${order.status}` });
          continue;
        }

        const volWeight = order.length_cm && order.width_cm && order.height_cm
          ? (order.length_cm * order.width_cm * order.height_cm) / 5000 : 0;
        const billedWeight = Math.max(parseFloat(order.dead_weight_kg || '0'), volWeight);

        const warehouseRes = await queryOne<{ id: string, pincode: string, name: string, contact_phone: string, address_line1: string, city: string, state: string }>(
          `SELECT id, pincode, name, contact_phone, address_line1, city, state FROM warehouses WHERE id = $1`, [order.warehouse_id || null]
        );
        const originPincode = warehouseRes?.pincode || '110001';

        const rate = await autoAllocateCourier(sellerId, originPincode, order.consignee_pincode, billedWeight, order.payment_mode, parseFloat(order.cod_amount || '0'));
        if (!rate) {
          results.push({ orderId, success: false, message: 'No serviceable courier available by priority' });
          continue;
        }

        // Check wallet
        const wallet = await queryOne<{ id: string; balance: string; credit_outstanding: string }>(
          `SELECT id, balance, COALESCE(credit_outstanding,0) AS credit_outstanding FROM wallets WHERE seller_id = $1`,
          [sellerId],
        );
        if (!wallet) throw new ApiError(500, 'Wallet not found');

        const balance = parseFloat(wallet.balance);
        if (balance < rate.totalFreight) {
          results.push({ orderId, success: false, message: 'Insufficient wallet balance' });
          continue; // Simplification: assuming prepaid wallet for bulk to prevent complex credit loops
        }

        // Deduct wallet and assign courier
        await withTransaction(async (client) => {
          const balAfter = balance - rate.totalFreight;
          await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [balAfter, wallet.id]);
          await client.query(
            `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
             VALUES ($1,'debit',$2,$3,$4,$5,$6)`,
            [wallet.id, rate.totalFreight, balance, balAfter, order.id, `Freight for bulk order ${order.mozopost_order_id}`],
          );
          await client.query(`UPDATE orders SET courier_id = $1, status = 'booked' WHERE id = $2`, [rate.courierId, order.id]);
        });

        // Book AWB
        const adapter = getAdapter(rate.courierCode);

        const booking = await adapter.book({
          orderId: order.id,
          mozopostOrderId: order.mozopost_order_id,
          customer: {
            name: order.consignee_name,
            phone: order.consignee_phone,
            email: order.consignee_email,
          },
          shipping_address: {
            address_line_1: order.consignee_address1,
            address_line_2: order.consignee_address2,
            city: order.consignee_city,
            state: order.consignee_state,
            postal_code: order.consignee_pincode,
          },
          originPincode: originPincode,
          warehouseId: warehouseRes?.id,
          originName: warehouseRes?.name,
          originPhone: warehouseRes?.contact_phone,
          originAddress: warehouseRes?.address_line1,
          originCity: warehouseRes?.city,
          originState: warehouseRes?.state,
          package: {
            weight: billedWeight,
            length: Number(order.length_cm) || undefined,
            width: Number(order.width_cm) || undefined,
            height: Number(order.height_cm) || undefined,
          },
          payment_mode: order.payment_mode,
          cod_amount: parseFloat(order.cod_amount || '0'),
          declared_value: parseFloat(order.declared_value || '0'),
        });

        if (!booking.success) {
          // Revert if booking failed (refund)
          await withTransaction(async (client) => {
            await client.query(`UPDATE orders SET status = 'unprocessed', courier_id = NULL WHERE id = $1`, [order.id]);
            const w2 = await client.query(`SELECT balance FROM wallets WHERE id = $1`, [wallet.id]);
            const currBal = parseFloat(w2.rows[0].balance);
            const refBalAfter = currBal + rate.totalFreight;
            await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [refBalAfter, wallet.id]);
            await client.query(
              `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
               VALUES ($1,'credit',$2,$3,$4,$5,$6)`,
              [wallet.id, rate.totalFreight, currBal, refBalAfter, order.id, `Refund: Bulk booking failed for ${order.mozopost_order_id}`],
            );
          });
          results.push({ orderId, success: false, message: booking.error ? `[${rate.courierCode.toUpperCase()} API] ${booking.error}` : 'Courier API rejected booking' });
        } else {
          await query(`UPDATE orders SET status = 'booked', awb_number = $1 WHERE id = $2`, [booking.awbNumber, order.id]);

          // Non-blocking: push fulfillment back to Shopify if this order came from Shopify
          pushFulfillmentToShopify(order.id, booking.awbNumber!, rate.courierCode, rate.courierCode)
            .catch(err => console.error('[bulk-book] Shopify fulfillment push failed:', err));

          results.push({ orderId, success: true, message: `AWB: ${booking.awbNumber}` });
        }
      } catch (err: any) {
        results.push({ orderId, success: false, message: err.message || 'Internal error processing order' });
      }
    }
    
    res.json({ results });
  })
);

ordersRouter.post(
  '/bulk-cancel',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const { orderIds } = req.body;
    if (!Array.isArray(orderIds) || !orderIds.length) {
      throw new ApiError(400, 'orderIds array is required');
    }

    const results: { orderId: string; success: boolean; message: string }[] = [];

    for (const orderId of orderIds) {
      try {
        const order = await queryOne<{
          id: string; status: string; total_freight: string; awb_number: string; courier_id: string; mozopost_order_id: string;
        }>(
          `SELECT id, status, total_freight, awb_number, courier_id, mozopost_order_id 
           FROM orders WHERE id = $1 AND seller_id = $2`,
          [orderId, sellerId]
        );

        if (!order) {
          results.push({ orderId, success: false, message: 'Order not found' });
          continue;
        }

        if (order.status !== 'booked') {
          results.push({ orderId, success: false, message: 'Only booked orders can be cancelled' });
          continue;
        }

        if (order.courier_id && order.awb_number) {
          const courier = await queryOne<{ code: string }>(`SELECT code FROM couriers WHERE id = $1`, [order.courier_id]);
          if (courier) {
            const provider = CourierFactory.getProvider(courier.code);
            const cancelSuccess = await provider.cancelShipment(order.awb_number);
            if (!cancelSuccess) {
               results.push({ orderId, success: false, message: 'Courier partner rejected cancellation' });
               continue;
            }
          }
        }

        const freightAmount = parseFloat(order.total_freight || '0');

        await withTransaction(async (client) => {
          await client.query(
            `UPDATE orders SET status = 'unprocessed', awb_number = NULL, courier_id = NULL WHERE id = $1`,
            [order.id]
          );

          if (freightAmount > 0) {
            const walletRes = await client.query(`SELECT id, balance FROM wallets WHERE seller_id = $1`, [sellerId]);
            if (walletRes.rows.length > 0) {
              const wallet = walletRes.rows[0];
              const currBal = parseFloat(wallet.balance);
              const refBalAfter = currBal + freightAmount;
              await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [refBalAfter, wallet.id]);
              
              await client.query(
                `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
                 VALUES ($1,'credit',$2,$3,$4,$5,$6)`,
                [wallet.id, freightAmount, currBal, refBalAfter, order.id, `Refund: Shipment cancelled for ${order.mozopost_order_id}`]
              );
            }
          }
        });

        results.push({ orderId, success: true, message: 'Shipment cancelled and wallet refunded' });
      } catch (err: any) {
        results.push({ orderId, success: false, message: err.message || 'Internal error cancelling shipment' });
      }
    }

    res.json({ results });
  })
);

ordersRouter.get(
  '/',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const page = parseInt((req.query.page as string) || '1', 10);
    const limit = Math.min(parseInt((req.query.limit as string) || '20', 10), 100);
    const offset = (page - 1) * limit;

    const filters: string[] = ['o.seller_id = $1'];
    const params: any[] = [sellerId];

    if (req.query.status) {
      const statuses = (req.query.status as string).split(',');
      if (statuses.length === 1) {
        params.push(statuses[0]);
        filters.push(`o.status = $${params.length}`);
      } else {
        const placeholders = statuses.map(s => {
          params.push(s);
          return `$${params.length}`;
        });
        filters.push(`o.status IN (${placeholders.join(', ')})`);
      }
    }
    if (req.query.paymentMode) { params.push(req.query.paymentMode); filters.push(`o.payment_mode = $${params.length}`); }
    if (req.query.search) {
      params.push(`%${req.query.search}%`);
      filters.push(`(o.mozopost_order_id ILIKE $${params.length} OR o.awb_number ILIKE $${params.length} OR o.consignee_name ILIKE $${params.length})`);
    }

    const where = filters.join(' AND ');
    const totalRow = await queryOne<{ count: string }>(`SELECT COUNT(*)::text as count FROM orders o WHERE ${where}`, params);
    const total = parseInt(totalRow?.count || '0', 10);

    const rows = await query(
      `SELECT o.*, c.name as courier_name, c.code as courier_code
       FROM orders o LEFT JOIN couriers c ON c.id = o.courier_id
       WHERE ${where} ORDER BY o.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );

    res.json({ data: rows, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } });
  }),
);

ordersRouter.get(
  '/stats',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const stats = await queryOne<any>(
      `SELECT
        COUNT(*) FILTER (WHERE status = 'unprocessed') as unprocessed,
        COUNT(*) FILTER (WHERE status IN ('booked','picked')) as picked,
        COUNT(*) FILTER (WHERE status = 'in_transit') as in_transit,
        COUNT(*) FILTER (WHERE status = 'delivered') as delivered,
        COUNT(*) FILTER (WHERE status::text LIKE 'rto%') as rto,
        COUNT(*) FILTER (WHERE status = 'cancelled') as cancelled,
        COUNT(*) as total,
        COALESCE(SUM(total_freight),0)::float as total_freight,
        COALESCE(SUM(cod_amount) FILTER (WHERE payment_mode = 'cod'),0)::float as total_cod
       FROM orders WHERE seller_id = $1`,
      [sellerId],
    );
    res.json(stats);
  }),
);

ordersRouter.get(
  '/:id',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const order = await queryOne<any>(
      `SELECT o.*, c.name as courier_name, c.code as courier_code
       FROM orders o LEFT JOIN couriers c ON c.id = o.courier_id
       WHERE o.seller_id = $1 AND (o.id::text = $2 OR o.mozopost_order_id = $2 OR o.awb_number = $2)`,
      [sellerId, req.params.id],
    );
    if (!order) throw new ApiError(404, 'Order not found');
    const events = await query(`SELECT * FROM tracking_events WHERE order_id = $1 ORDER BY event_timestamp ASC`, [order.id]);
    res.json({ order, trackingEvents: events });
  }),
);

ordersRouter.patch(
  '/:id/cancel',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const order = await queryOne<any>(
      `SELECT o.*, c.code AS courier_code
       FROM orders o LEFT JOIN couriers c ON c.id = o.courier_id
       WHERE o.id = $1 AND o.seller_id = $2`,
      [req.params.id, sellerId],
    );
    if (!order) throw new ApiError(404, 'Order not found');
    if (!['unprocessed', 'booked'].includes(order.status)) {
      throw new ApiError(422, `Cannot cancel order in status: ${order.status}`);
    }

    if (order.status === 'booked' && order.awb_number && order.courier_code) {
      const cancelled = await getAdapter(order.courier_code).cancel(order.awb_number);
      if (!cancelled) throw new ApiError(502, 'Courier rejected the cancellation; the order was not refunded');
    }

    await withTransaction(async (client) => {
      await client.query(`UPDATE orders SET status = 'cancelled' WHERE id = $1`, [order.id]);
      const wallet = await client.query(`SELECT id, balance FROM wallets WHERE seller_id = $1`, [sellerId]);
      const w = wallet.rows[0];
      const balBefore = parseFloat(w.balance);
      const balAfter = balBefore + parseFloat(order.total_freight);
      await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [balAfter, w.id]);
      await client.query(
        `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
         VALUES ($1,'refund',$2,$3,$4,$5,$6)`,
        [w.id, order.total_freight, balBefore, balAfter, order.id, `Refund for cancelled order ${order.mozopost_order_id}`],
      );
    });

    res.json({ message: 'Order cancelled and freight refunded' });
  }),
);
