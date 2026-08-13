import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../db/pool';
import { ZPaymentMode } from '../db/enums';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { calculateRate, autoAllocateCourier } from './rating';
import { runFraudCheck } from '../fraud/engine';
import { getAdapter } from '../couriers/adapter';
import { pushFulfillmentToShopify } from '../shopify-app/fulfillment';
import { CourierFactory } from '../couriers/core/CourierFactory';

import { processBulkBook } from './services';
// Used only by the seller-initiated cancel paths below. Courier-side outcomes
// (RTO, failed delivery, address issues) never refund — those arrive through
// tracking/webhooks, which move the order's status and nothing else.
import { creditWallet } from '../wallet/ledger';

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
  items: z.array(z.object({
    name: z.string().min(1, "Product name is required"),
    sku: z.string().optional(),
    quantity: z.number().int().positive("Quantity must be at least 1"),
    unit_price: z.number().min(0, "Unit price cannot be negative"),
    tax_rate: z.number().min(0).optional(),
    hsn_code: z.string().optional(),
  })).optional(),
  total_discount: z.number().min(0).optional().default(0),
  shipping: z.object({
    courier_id: z.string().uuid().nullable().optional(),
    service_type: z.string().optional(),
  }).optional(),
  notes: z.string().optional(),
  metadata: z.any().optional(),
  warehouse_id: z.string().nullable().optional().transform(v => v === "" ? null : v),
});

ordersRouter.get(
  '/counts',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const rows = await query(`
      SELECT status, COUNT(*) as count 
      FROM orders 
      WHERE seller_id = $1 
      GROUP BY status
    `, [sellerId]);

    const counts: Record<string, number> = {};
    let totalAll = 0;
    for (const row of rows) {
      const val = parseInt(row.count, 10);
      counts[row.status] = val;
      totalAll += val;
    }
    
    // Group counts logic based on frontend groupings
    const unprocessed = (counts['unprocessed'] || 0) + (counts['failed'] || 0);
    const in_transit = (counts['picked'] || 0) + (counts['in_transit'] || 0);
    const rto = (counts['rto_initiated'] || 0) + (counts['rto_in_transit'] || 0) + (counts['rto_delivered'] || 0);

    const fullCounts = {
      ...counts,
      unprocessed,
      in_transit,
      rto,
      all: totalAll
    };

    res.json({ counts: fullCounts });
  })
);

/**
 * Refuses a pickup warehouse that belongs to somebody else.
 *
 * `warehouse_id` arrives from the client as a bare UUID, and nothing tied it
 * back to the caller: a seller could quote another seller's warehouse and have
 * that address printed on their labels as the return address — and the courier
 * sent there to collect. Checked against the caller's own rows, so an id that
 * is not theirs reads as "not found" rather than confirming it exists.
 */
async function assertOwnWarehouse(sellerId: string, warehouseId?: string | null): Promise<void> {
  if (!warehouseId) return;
  const own = await queryOne<{ id: string }>(
    `SELECT id FROM warehouses WHERE id = $1 AND seller_id = $2`,
    [warehouseId, sellerId],
  );
  if (!own) throw new ApiError(400, 'Pickup warehouse not found');
}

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
    await assertOwnWarehouse(sellerId, dto.warehouse_id);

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



    let totalDiscount = dto.total_discount || 0;
    let subtotal = 0;
    let totalTax = 0;
    let numPieces = 0;
    let itemDescription = dto.notes || '';

    if (dto.items && dto.items.length > 0) {
      for (const item of dto.items) {
        subtotal += item.unit_price * item.quantity;
        totalTax += (item.unit_price * item.quantity * (item.tax_rate || 0)) / 100;
        numPieces += item.quantity;
      }
      if (!itemDescription) {
        itemDescription = dto.items.map(i => i.name).join(', ').substring(0, 500);
      }
    } else {
      numPieces = 1;
      // If no items provided, use the manually provided declared_value
      subtotal = dto.declared_value; 
    }

    const declaredValue = (dto.items && dto.items.length > 0) 
      ? Math.max(0, subtotal - totalDiscount + totalTax)
      : dto.declared_value;

    const order = await withTransaction(async (client) => {
      const orderRes = await client.query(
        `INSERT INTO orders (
          seller_id, seller_order_id, status, payment_mode,
          consignee_name, consignee_phone, consignee_email,
          consignee_address1, consignee_address2, consignee_city, consignee_state, consignee_pincode,
          warehouse_id, dead_weight_kg, length_cm, width_cm, height_cm, volumetric_weight_kg, billed_weight_kg,
          declared_value, num_pieces, item_description,
          courier_id, auto_allocated, base_freight, cod_charge, margin_applied, total_freight, cod_amount,
          fraud_score, fraud_flags, total_discount, total_tax
        ) VALUES (
          $1,$2,'unprocessed',$3,
          $4,$5,$6,
          $7,$8,$9,$10,$11,
          $12,$13,$14,$15,$16,$17,$18,
          $19,$20,$21,
          $22,$23,$24,$25,$26,$27,$28,
          $29,$30,$31,$32
        ) RETURNING *`,
        [
          sellerId, dto.order_reference || null, dto.payment_mode,
          dto.customer.name, dto.customer.phone, dto.customer.email || null,
          dto.shipping_address.address_line_1, dto.shipping_address.address_line_2 || null, dto.shipping_address.city, dto.shipping_address.state, dto.shipping_address.postal_code,
          dto.warehouse_id || null, deadWeightKg, lengthCm || null, widthCm || null, heightCm || null, volWeight, billedWeight,
          declaredValue, numPieces, itemDescription || null,
          null, false, 0, 0, 0, 0, dto.cod_amount,
          fraud.score, JSON.stringify(fraud.flags), totalDiscount, totalTax
        ],
      );
      const newOrder = orderRes.rows[0];

      if (dto.items && dto.items.length > 0) {
        for (const item of dto.items) {
          await client.query(
            `INSERT INTO order_items (order_id, name, sku, quantity, unit_price, tax_rate, hsn_code, weight_kg)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 0)`,
            [newOrder.id, item.name, item.sku || 'UNKNOWN', item.quantity, item.unit_price, item.tax_rate || 0, item.hsn_code || null]
          );
        }
      }

      return newOrder;
    });

    res.status(201).json({
      order: order,
      fraud,
      courierMock: false,
    });
  }),
);

/**
 * Which of these references the seller has already used.
 *
 * Asked before an upload so the screen can warn rather than silently create a
 * second copy of every order in a re-uploaded export. Read-only, and scoped to
 * the caller's own orders — it cannot be used to probe another seller's.
 */
ordersRouter.post(
  '/bulk-upload/duplicates',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const { references } = z
      .object({ references: z.array(z.string()).max(500) })
      .parse(req.body);

    const rows = references.length
      ? await query<{ seller_order_id: string }>(
          `SELECT DISTINCT seller_order_id FROM orders
            WHERE seller_id = $1 AND seller_order_id = ANY($2::text[])`,
          [sellerId, references],
        )
      : [];

    res.json({ duplicates: rows.map((r) => r.seller_order_id) });
  }),
);

ordersRouter.post(
  '/bulk-upload',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    
    const bulkOrderSchema = z.object({
      orders: z.array(z.object({
        order_reference: z.string().optional(),
        payment_mode: ZPaymentMode,
        cod_amount: z.number().min(0),
        declared_value: z.number().min(0),
        warehouse_id: z.string().uuid().optional(),
        customer: z.object({
          name: z.string().min(2),
          // The same rules the single-order form enforces. Length alone let
          // "0000000000" and a six-letter pincode through, and an order the
          // courier cannot deliver is worse than one that never uploaded.
          phone: z.string().regex(/^[6-9]\d{9}$/, 'Invalid Indian Mobile Number'),
          email: z.string().email().optional().or(z.literal('')),
        }),
        shipping_address: z.object({
          address_line_1: z.string().min(5),
          address_line_2: z.string().optional(),
          city: z.string().min(2),
          state: z.string().min(2),
          postal_code: z.string().regex(/^\d{6}$/, 'Pincode must be exactly 6 digits'),
        }),
        package: z.object({
          weight: z.number().positive(),
          // Optional, but when the file carries them the billed weight is the
          // greater of dead and volumetric — the same sum the single-order path
          // does. Without it a large light parcel was billed as if it were small.
          length: z.number().positive().optional(),
          width: z.number().positive().optional(),
          height: z.number().positive().optional(),
        }),
        items: z.array(z.object({
          name: z.string().min(1),
          quantity: z.number().int().positive(),
        })).max(50).optional(),
        /**
         * What is in the box, and how many units.
         *
         * Both are recorded on the order because every shipping label prints
         * them. Without these the uploader could send a product name and a
         * quantity and neither would survive: unknown keys are stripped here,
         * so the column stayed null and the label printed "Product x1" for
         * every parcel a seller ever imported.
         */
        notes: z.string().max(500).optional(),
        num_pieces: z.number().int().positive().max(999).optional(),
      })).max(500),
      /**
       * What to do when a reference is already on an order, or repeats inside
       * the file itself.
       *
       * `skip` keeps the first and reports the rest, which is what a seller
       * re-uploading the same export almost always wants. `allow` inserts them
       * anyway, for the seller who genuinely reuses a reference. There is no
       * silent default that guesses — the screen asks first.
       */
      on_duplicate: z.enum(['skip', 'allow']).default('skip'),
    });

    const { orders, on_duplicate } = bulkOrderSchema.parse(req.body);

    // Checked once for the whole batch rather than per row: a file uploaded
    // from one screen carries one warehouse, and 500 identical lookups would
    // be 500 round trips to prove the same thing.
    for (const id of new Set(orders.map((o) => o.warehouse_id).filter(Boolean))) {
      await assertOwnWarehouse(sellerId, id as string);
    }

    /**
     * Which references the seller already has an order under.
     *
     * Asked once for the whole batch. Re-uploading the same export is the most
     * common way a seller ends up shipping a parcel twice, and nothing stopped
     * it: `seller_order_id` carries no unique index, so the second upload
     * silently produced a second set of orders.
     */
    const references = orders.map((o) => o.order_reference).filter(Boolean) as string[];
    const existingRows = references.length
      ? await query<{ seller_order_id: string }>(
          `SELECT DISTINCT seller_order_id FROM orders
            WHERE seller_id = $1 AND seller_order_id = ANY($2::text[])`,
          [sellerId, references],
        )
      : [];
    const alreadyOnFile = new Set(existingRows.map((r) => r.seller_order_id));

    const results: any[] = [];
    let successCount = 0;
    let skippedCount = 0;
    // References used earlier in this same batch, so a file that repeats a
    // reference internally is caught alongside one that clashes with the past.
    const seenInBatch = new Set<string>();

    for (let i = 0; i < orders.length; i++) {
      const dto = orders[i];
      const reference = dto.order_reference || null;
      const isDuplicate = !!reference && (alreadyOnFile.has(reference) || seenInBatch.has(reference));
      if (reference) seenInBatch.add(reference);

      if (isDuplicate && on_duplicate === 'skip') {
        skippedCount++;
        results.push({ index: i, success: false, duplicate: true, error: 'Duplicate order ID — already uploaded' });
        continue;
      }

      try {
        const deadWeightKg = dto.package.weight;
        const { length, width, height } = dto.package;
        const volumetric = length && width && height ? (length * width * height) / 5000 : 0;
        const billedWeight = Math.max(deadWeightKg, volumetric);

        // Recorded, not blocking — the same contract the single-order path has.
        // Bulk upload used to store a flat zero, which made it a way to put an
        // order on the system without the fraud engine ever seeing it.
        const fraud = await runFraudCheck({
          sellerId,
          mobile: dto.customer.phone,
          address: `${dto.shipping_address.address_line_1} ${dto.shipping_address.address_line_2 || ''}`,
          city: dto.shipping_address.city,
          state: dto.shipping_address.state,
          pincode: dto.shipping_address.postal_code,
          paymentMode: dto.payment_mode,
          codAmount: dto.cod_amount,
        });

        await withTransaction(async (client) => {
          const inserted = await client.query<{ id: string }>(
            `INSERT INTO orders (
              seller_id, seller_order_id, status, payment_mode,
              consignee_name, consignee_phone, consignee_email,
              consignee_address1, consignee_address2, consignee_city, consignee_state, consignee_pincode,
              warehouse_id, dead_weight_kg, billed_weight_kg,
              declared_value, num_pieces, item_description,
              courier_id, auto_allocated, base_freight, cod_charge, margin_applied, total_freight, cod_amount,
              fraud_score, fraud_flags
            ) VALUES (
              $1,$2,'unprocessed',$3,
              $4,$5,$6,
              $7,$8,$9,$10,$11,
              $12,$13,$14,
              $15,$16,$17,
              null,false,0,0,0,0,$18,
              $19,$20
            ) RETURNING id`,
            [
              sellerId, dto.order_reference || null, dto.payment_mode,
              dto.customer.name, dto.customer.phone, dto.customer.email || null,
              dto.shipping_address.address_line_1, dto.shipping_address.address_line_2 || null, dto.shipping_address.city, dto.shipping_address.state, dto.shipping_address.postal_code,
              dto.warehouse_id || null, deadWeightKg, billedWeight,
              dto.declared_value, dto.num_pieces ?? 1, dto.notes || null, dto.cod_amount,
              fraud.score, JSON.stringify(fraud.flags)
            ]
          );

          // Line items, when the file carried them. Prices are not in the
          // upload, so the declared value stays what the seller stated rather
          // than being recomputed from zeroes.
          if (dto.items?.length) {
            for (const item of dto.items) {
              await client.query(
                `INSERT INTO order_items (order_id, name, quantity, unit_price) VALUES ($1,$2,$3,0)`,
                [inserted.rows[0].id, item.name.substring(0, 500), item.quantity],
              );
            }
          }
        });
        successCount++;
        results.push({ index: i, success: true });
      } catch (err: any) {
        results.push({ index: i, success: false, error: err.message });
      }
    }

    const failedCount = orders.length - successCount - skippedCount;
    res.status(201).json({
      message: `Uploaded ${successCount} of ${orders.length} orders`,
      uploaded: successCount,
      skipped: skippedCount,
      failed: failedCount,
      total: orders.length,
      results,
    });
  })
);

ordersRouter.post(
  '/bulk-book',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const { orderIds } = z.object({ orderIds: z.array(z.string().uuid()) }).parse(req.body);

    // Process bulk shipment using the shared service. `summary` carries the
    // counts, what was debited and the top-up needed, so the UI can show the
    // result without re-deriving anything from the per-order messages.
    const { results, summary } = await processBulkBook(sellerId, orderIds);

    res.json({ results, summary });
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
          id: string; status: string; total_freight: string; total_freight_with_gst: string; awb_number: string; courier_id: string; mozopost_order_id: string;
        }>(
          `SELECT id, status, total_freight, total_freight_with_gst, awb_number, courier_id, mozopost_order_id 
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

        // Refund the GST-inclusive amount that was deducted at booking time.
        //
        // This is the SELLER cancelling the shipment themselves, before the
        // parcel is with the courier — the pickup is called off, so the freight
        // comes back and the order returns to the queue to be shipped again.
        // Courier-side outcomes are a different thing entirely: an RTO, a failed
        // delivery or an address problem all mean the courier DID the work, so
        // none of those refund anything (and none of them touch the wallet —
        // tracking and webhooks only move the order's status).
        const freightAmount = parseFloat(order.total_freight_with_gst || order.total_freight || '0');

        const refunded = await withTransaction(async (client) => {
          // The status check above ran outside any transaction, so two
          // overlapping cancels for the same order both passed it and both
          // refunded the freight — the seller got paid twice for one shipment.
          // Claiming the row here, and guarding the UPDATE on the status we
          // expect, means only the first cancel moves money.
          //
          // Order locked BEFORE the wallet, matching the ship path in
          // `orders/services.ts`, so the two can never deadlock each other.
          const claim = await client.query<{ status: string }>(
            `SELECT status FROM orders WHERE id = $1 AND seller_id = $2 FOR UPDATE`,
            [order.id, sellerId],
          );
          if (!claim.rows.length || claim.rows[0].status !== 'booked') return false;

          const upd = await client.query(
            `UPDATE orders SET status = 'unprocessed', awb_number = NULL, courier_id = NULL,
             gst_pct = 0, total_freight_with_gst = 0 WHERE id = $1 AND status = 'booked'`,
            [order.id]
          );
          if (upd.rowCount !== 1) return false;

          if (freightAmount > 0) {
            await creditWallet(client, sellerId, {
              amount: freightAmount,
              type: 'refund',
              orderId: order.id,
              description: `Refund: shipment cancelled for ${order.mozopost_order_id}`,
            });
          }
          return true;
        });

        if (!refunded) {
          results.push({ orderId, success: false, message: 'Order was already cancelled' });
          continue;
        }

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
      const mode = req.query.searchMode;
      if (mode === 'user_name') {
        filters.push(`o.consignee_name ILIKE $${params.length}`);
      } else if (mode === 'user_phone') {
        filters.push(`o.consignee_phone ILIKE $${params.length}`);
      } else {
        filters.push(`(o.mozopost_order_id ILIKE $${params.length} OR o.seller_order_id ILIKE $${params.length} OR o.awb_number ILIKE $${params.length})`);
      }
    }
    if (req.query.courierId) {
      params.push(req.query.courierId);
      filters.push(`o.courier_id = $${params.length}`);
    }
    if (req.query.startDate) {
      params.push(`${req.query.startDate} 00:00:00`);
      filters.push(`o.created_at >= $${params.length}`);
    }
    if (req.query.endDate) {
      params.push(`${req.query.endDate} 23:59:59`);
      filters.push(`o.created_at <= $${params.length}`);
    }

    const where = filters.join(' AND ');

    if (req.query.export === 'true') {
      const rows = await query(
        `SELECT o.*, c.name as courier_name, c.code as courier_code
         FROM orders o LEFT JOIN couriers c ON c.id = o.courier_id
         WHERE ${where} ORDER BY o.created_at DESC LIMIT 5000`,
        params,
      );
      return res.json({ data: rows, meta: { total: rows.length, page: 1, limit: rows.length, totalPages: 1 } });
    }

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
    const items = await query(`SELECT * FROM order_items WHERE order_id = $1 ORDER BY created_at ASC`, [order.id]);
    res.json({ order: { ...order, items }, trackingEvents: events });
  }),
);

ordersRouter.put(
  '/:id',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const orderId = req.params.id;
    
    // Ensure order exists and is unprocessed
    const existingOrder = await queryOne<any>(`SELECT * FROM orders WHERE id = $1 AND seller_id = $2`, [orderId, sellerId]);
    if (!existingOrder) throw new ApiError(404, 'Order not found');
    if (existingOrder.status !== 'unprocessed') {
      throw new ApiError(422, `Cannot edit order in status: ${existingOrder.status}`);
    }

    const dto = createOrderSchema.parse(req.body);
    await assertOwnWarehouse(sellerId, dto.warehouse_id);

    const lengthCm = dto.package.length;
    const widthCm = dto.package.width;
    const heightCm = dto.package.height;
    const deadWeightKg = dto.package.weight;

    const volWeight = lengthCm && widthCm && heightCm
      ? (lengthCm * widthCm * heightCm) / 5000
      : 0;
    const billedWeight = Math.max(deadWeightKg, volWeight);

    let totalDiscount = dto.total_discount || 0;
    let subtotal = 0;
    let totalTax = 0;
    let numPieces = 0;
    let itemDescription = dto.notes || '';

    if (dto.items && dto.items.length > 0) {
      for (const item of dto.items) {
        subtotal += item.unit_price * item.quantity;
        totalTax += (item.unit_price * item.quantity * (item.tax_rate || 0)) / 100;
        numPieces += item.quantity;
      }
      if (!itemDescription) {
        itemDescription = dto.items.map(i => i.name).join(', ').substring(0, 500);
      }
    } else {
      numPieces = 1;
      subtotal = dto.declared_value; 
    }

    const declaredValue = (dto.items && dto.items.length > 0) 
      ? Math.max(0, subtotal - totalDiscount + totalTax)
      : dto.declared_value;

    const updatedOrder = await withTransaction(async (client) => {
      const orderRes = await client.query(
        `UPDATE orders SET
          payment_mode = $1,
          consignee_name = $2, consignee_phone = $3, consignee_email = $4,
          consignee_address1 = $5, consignee_address2 = $6, consignee_city = $7, consignee_state = $8, consignee_pincode = $9,
          dead_weight_kg = $10, length_cm = $11, width_cm = $12, height_cm = $13, volumetric_weight_kg = $14, billed_weight_kg = $15,
          declared_value = $16, num_pieces = $17, item_description = $18,
          cod_amount = $19, total_discount = $20, total_tax = $21,
          seller_order_id = $22
        WHERE id = $23 AND seller_id = $24
        RETURNING *`,
        [
          dto.payment_mode,
          dto.customer.name, dto.customer.phone, dto.customer.email || null,
          dto.shipping_address.address_line_1, dto.shipping_address.address_line_2 || null, dto.shipping_address.city, dto.shipping_address.state, dto.shipping_address.postal_code,
          deadWeightKg, lengthCm || null, widthCm || null, heightCm || null, volWeight, billedWeight,
          declaredValue, numPieces, itemDescription || null,
          dto.cod_amount, totalDiscount, totalTax,
          dto.order_reference || null,
          orderId, sellerId
        ]
      );
      
      const updOrder = orderRes.rows[0];

      // Delete existing items and insert new ones
      await client.query(`DELETE FROM order_items WHERE order_id = $1`, [orderId]);
      
      if (dto.items && dto.items.length > 0) {
        for (const item of dto.items) {
          await client.query(
            `INSERT INTO order_items (order_id, name, sku, quantity, unit_price, tax_rate, hsn_code, weight_kg)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 0)`,
            [orderId, item.name, item.sku || 'UNKNOWN', item.quantity, item.unit_price, item.tax_rate || 0, item.hsn_code || null]
          );
        }
      }
      return updOrder;
    });

    res.json({ order: updatedOrder, message: 'Order updated successfully' });
  }),
);

ordersRouter.patch(
  '/:id/cancel',
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const order = await queryOne<any>(`SELECT * FROM orders WHERE id = $1 AND seller_id = $2`, [req.params.id, sellerId]);
    if (!order) throw new ApiError(404, 'Order not found');
    if (!['unprocessed', 'booked'].includes(order.status)) {
      throw new ApiError(422, `Cannot cancel order in status: ${order.status}`);
    }

    // Seller-initiated cancel — the pickup is called off, so the freight comes
    // back. Courier-side outcomes (RTO, failed delivery, bad address) are not
    // this path and never refund.
    const refunded = await withTransaction(async (client) => {
      // Claim the row before refunding. Without this, two overlapping cancels
      // both passed the status check above and both credited the freight back.
      // Order is locked BEFORE the wallet, same order as the ship path.
      const claim = await client.query<{ status: string }>(
        `SELECT status FROM orders WHERE id = $1 AND seller_id = $2 FOR UPDATE`,
        [order.id, sellerId],
      );
      if (!claim.rows.length || !['unprocessed', 'booked'].includes(claim.rows[0].status)) {
        return false;
      }

      const upd = await client.query(
        `UPDATE orders SET status = 'cancelled', gst_pct = 0, total_freight_with_gst = 0
          WHERE id = $1 AND status IN ('unprocessed','booked')`,
        [order.id]
      );
      if (upd.rowCount !== 1) return false;

      // Refund exactly what was debited at booking (GST-inclusive).
      const refundAmount = parseFloat(order.total_freight_with_gst) || parseFloat(order.total_freight) || 0;
      if (refundAmount > 0) {
        await creditWallet(client, sellerId, {
          amount: refundAmount,
          type: 'refund',
          orderId: order.id,
          description: `Refund for cancelled order ${order.mozopost_order_id}`,
        });
      }
      return true;
    });

    if (!refunded) throw new ApiError(422, 'Order was already cancelled');

    res.json({ message: 'Order cancelled and freight refunded' });
  }),
);
