import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { CourierFactory } from '../couriers/core/CourierFactory';
import { getAdapter } from '../couriers/adapter';
import { calculateRate } from '../orders/rating';
import { processBulkBookReturns, getBulkCourierOptions } from './services';

export const returnsRouter = Router();
returnsRouter.use(requireAuth, requireRole('seller'));

function sellerIdOf(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller account');
  return req.user!.sellerId;
}

// ─────────────────────────────────────────────────────────────────
// GET /  — list return requests for this seller (filter by status)
// ─────────────────────────────────────────────────────────────────
returnsRouter.get('/', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const page = parseInt((req.query.page as string) || '1', 10);
  const limit = Math.min(parseInt((req.query.limit as string) || '20', 10), 100);
  const offset = (page - 1) * limit;

  const filters: string[] = ['rr.seller_id = $1'];
  const params: any[] = [sellerId];

  if (req.query.status && req.query.status !== 'all') {
    const statuses = (req.query.status as string).split(',');
    if (statuses.length === 1) {
      params.push(statuses[0]);
      filters.push(`rr.status = $${params.length}`);
    } else {
      const placeholders = statuses.map(s => {
        params.push(s);
        return `$${params.length}`;
      });
      filters.push(`rr.status IN (${placeholders.join(', ')})`);
    }
  }

  if (req.query.courierId) {
    params.push(req.query.courierId);
    filters.push(`rr.courier_id = $${params.length}`);
  }
  if (req.query.startDate) {
    params.push(`${req.query.startDate} 00:00:00`);
    filters.push(`rr.created_at >= $${params.length}`);
  }
  if (req.query.endDate) {
    params.push(`${req.query.endDate} 23:59:59`);
    filters.push(`rr.created_at <= $${params.length}`);
  }
  if (req.query.search) {
    params.push(`%${req.query.search}%`);
    filters.push(`(o.mozopost_order_id ILIKE $${params.length} OR o.awb_number ILIKE $${params.length} OR rr.return_id ILIKE $${params.length})`);
  }

  const where = filters.join(' AND ');

  if (req.query.export === 'true') {
    const rows = await query(
      `SELECT rr.*, 
              o.consignee_name, o.consignee_email, o.consignee_phone,
              o.mozopost_order_id, o.shopify_order_id, o.awb_number,
              c.name AS courier_name,
              w.address_line1 AS warehouse_address, w.name AS warehouse_name
       FROM return_requests rr
       LEFT JOIN orders o ON o.id = rr.order_id
       LEFT JOIN couriers c ON c.id = rr.courier_id
       LEFT JOIN warehouses w ON w.id = rr.warehouse_id
       WHERE ${where}
       ORDER BY rr.created_at DESC LIMIT 5000`,
      params
    );
    return res.json({ data: rows, meta: { total: rows.length, page: 1, limit: rows.length, totalPages: 1 } });
  }

  const totalRow = await queryOne<{ count: string }>(
    `SELECT COUNT(*)::text as count FROM return_requests rr LEFT JOIN orders o ON o.id = rr.order_id WHERE ${where}`,
    params
  );
  const total = parseInt(totalRow?.count || '0', 10);

  const rows = await query(
    `SELECT rr.*, 
            o.consignee_name, o.consignee_email, o.consignee_phone,
            o.mozopost_order_id, o.shopify_order_id, o.awb_number,
            c.name AS courier_name,
            w.address_line1 AS warehouse_address, w.name AS warehouse_name
     FROM return_requests rr
     LEFT JOIN orders o ON o.id = rr.order_id
     LEFT JOIN couriers c ON c.id = rr.courier_id
     LEFT JOIN warehouses w ON w.id = rr.warehouse_id
     WHERE ${where}
     ORDER BY rr.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  res.json({ returns: rows, data: rows, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } });
}));

// ─────────────────────────────────────────────────────────────────
// GET /eligible-orders — recent 10 delivered/shipped orders
// ─────────────────────────────────────────────────────────────────
returnsRouter.get('/eligible-orders', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const { search } = req.query;

  const searchFilter = search
    ? `AND (o.shopify_order_id ILIKE $2 OR o.mozopost_order_id ILIKE $2 OR o.consignee_name ILIKE $2)`
    : '';
  const params: any[] = search ? [sellerId, `%${search}%`] : [sellerId];

  const rows = await query(
    `SELECT o.id, o.mozopost_order_id, o.shopify_order_id,
            o.consignee_name, o.consignee_phone, o.consignee_email,
            o.consignee_address1, o.consignee_address2, o.consignee_city, 
            o.consignee_state, o.consignee_pincode, o.created_at,
            COALESCE(json_agg(oi) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
     FROM orders o
     LEFT JOIN order_items oi ON oi.order_id = o.id
     WHERE o.seller_id = $1
       AND o.status IN ('delivered', 'picked', 'in_transit', 'out_for_delivery')
       ${searchFilter}
     GROUP BY o.id
     ORDER BY o.created_at DESC
     LIMIT 10`,
    params
  );

  res.json({ orders: rows });
}));

// ─────────────────────────────────────────────────────────────────
// GET /courier-options — check which couriers are serviceable for return pickup
// Uses existing CourierFactory.checkServiceability + calculateRate
// ─────────────────────────────────────────────────────────────────
returnsRouter.get('/courier-options', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const { pickupPincode, warehousePincode, weightKg } = req.query;

  if (!pickupPincode || !warehousePincode) {
    throw new ApiError(400, 'pickupPincode and warehousePincode are required');
  }

  const weight = parseFloat(String(weightKg) || '0.5');

  // Fetch seller's enabled couriers
  const enabledCouriers = await query<{ courier_id: string; priority: number; code: string; name: string }>(
    `SELECT mca.courier_id, mca.priority, c.code, c.name
     FROM merchant_courier_access mca
     JOIN couriers c ON c.id = mca.courier_id
     WHERE mca.seller_id = $1 AND mca.is_enabled = true AND c.status = 'active'`,
    [sellerId]
  );

  if (!enabledCouriers.length) {
    return res.json({ couriers: [] });
  }

  // Check serviceability for each courier using existing CourierFactory
  const results = await Promise.all(
    enabledCouriers.map(async (c) => {
      try {
        const provider = CourierFactory.getProvider(c.code);
        const svc = await provider.checkServiceability({
          pickup_pincode: String(warehousePincode),   // warehouse is pickup for return
          delivery_pincode: String(pickupPincode),    // customer address is delivery for return
          payment_mode: 'PREPAID',
          weight: weight * 1000,
        });
        if (!svc.is_serviceable) return null;

        // Use existing calculateRate function
        const rate = await calculateRate({
          courierId: c.courier_id,
          sellerId,
          weightKg: weight,
          paymentMode: 'prepaid',
          codAmount: 0,
        });
        if (!rate) return null;

        return {
          courierId: c.courier_id,
          courierName: c.name,
          courierCode: c.code,
          rate: rate.totalFreight,
          rateWithGst: rate.totalFreightWithGst,
          priority: c.priority ?? 0,
        };
      } catch (_err) {
        return null;
      }
    })
  );

  const serviceable = results
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => a.priority - b.priority);

  res.json({ couriers: serviceable });
}));

// ─────────────────────────────────────────────────────────────────
// POST /  — create a return request (draft or pickup_scheduled)
// ─────────────────────────────────────────────────────────────────
const createReturnSchema = z.object({
  orderId: z.string().uuid().optional(),
  returnReason: z.string().min(1),
  items: z.array(z.object({
    name: z.string(),
    sku: z.string().optional(),
    quantity: z.number().int().positive(),
    unit_price: z.number().min(0),
    tax_rate: z.number().min(0).optional(),
    hsn_code: z.string().optional(),
  })).min(1),
  pickupAddress: z.string().min(5),
  pickupPincode: z.string().regex(/^\d{6}$/),
  pickupCity: z.string().optional(),
  pickupState: z.string().optional(),
  warehouseId: z.string().uuid(),
  // Fields required for dummy order if orderId is missing:
  customerName: z.string().optional(),
  customerPhone: z.string().optional(),
  customerEmail: z.string().optional(),
  deadWeightKg: z.number().optional(),
  lengthCm: z.number().optional(),
  widthCm: z.number().optional(),
  heightCm: z.number().optional(),
});

returnsRouter.post('/', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const dto = createReturnSchema.parse(req.body);

  // Verify warehouse belongs to this seller
  const warehouse = await queryOne<{ id: string }>(
    `SELECT id FROM warehouses WHERE id = $1 AND seller_id = $2`,
    [dto.warehouseId, sellerId]
  );
  if (!warehouse) throw new ApiError(404, 'Warehouse not found');

  let finalOrderId = dto.orderId;

  if (finalOrderId) {
    // Verify order belongs to this seller
    const order = await queryOne<{ id: string }>(
      `SELECT id FROM orders WHERE id = $1 AND seller_id = $2`,
      [finalOrderId, sellerId]
    );
    if (!order) throw new ApiError(404, 'Order not found');
  } else {
    // Manual return: Create a dummy forward order
    const dummyOrder = await queryOne<{ id: string }>(
      `INSERT INTO orders 
       (seller_id, status, channel, payment_mode, consignee_name, consignee_phone, consignee_email, 
        consignee_address1, consignee_city, consignee_state, consignee_pincode, warehouse_id, dead_weight_kg, length_cm, width_cm, height_cm)
       VALUES ($1, 'delivered', 'Return delivered', 'prepaid', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id`,
      [
        sellerId,
        dto.customerName || 'Manual Return Buyer',
        dto.customerPhone || '0000000000',
        dto.customerEmail || '',
        dto.pickupAddress,
        dto.pickupCity || 'Unknown',
        dto.pickupState || 'Unknown',
        dto.pickupPincode,
        dto.warehouseId,
        dto.deadWeightKg || 0.5,
        dto.lengthCm || null,
        dto.widthCm || null,
        dto.heightCm || null,
      ]
    );
    if (!dummyOrder) throw new ApiError(500, 'Failed to create manual return order');
    finalOrderId = dummyOrder.id;
  }

  const row = await queryOne(
    `INSERT INTO return_requests 
       (seller_id, order_id, status, return_reason, items, pickup_address, pickup_pincode, pickup_city, pickup_state, warehouse_id)
     VALUES ($1, $2, 'draft', $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      sellerId, finalOrderId, dto.returnReason,
      JSON.stringify(dto.items),
      dto.pickupAddress, dto.pickupPincode,
      dto.pickupCity ?? null, dto.pickupState ?? null,
      dto.warehouseId,
    ]
  );

  res.status(201).json({ returnRequest: row, message: 'Return request created as draft' });
}));

// ─────────────────────────────────────────────────────────────────
// POST /bulk-courier-options — get courier rates for multiple returns
// ─────────────────────────────────────────────────────────────────
returnsRouter.post('/bulk-courier-options', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const { returnIds } = z.object({ returnIds: z.array(z.string()) }).parse(req.body);

  const couriers = await getBulkCourierOptions(sellerId, returnIds);
  res.json({ couriers });
}));

// ─────────────────────────────────────────────────────────────────
// POST /bulk-book — bulk assign couriers and schedule pickup
// ─────────────────────────────────────────────────────────────────
returnsRouter.post('/bulk-book', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const { returnIds, courierId } = z.object({ 
    returnIds: z.array(z.string()),
    courierId: z.string().optional(),
  }).parse(req.body);

  const results = await processBulkBookReturns(sellerId, returnIds, courierId);
  res.json({ results });
}));

// ─────────────────────────────────────────────────────────────────
// PATCH /:id/assign-courier — assign a courier and schedule pickup
// ─────────────────────────────────────────────────────────────────
returnsRouter.patch('/:id/assign-courier', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const { courierId, pickupCharge } = req.body;

  if (!courierId) throw new ApiError(400, 'courierId is required');

  const rr = await queryOne<any>(
    `SELECT rr.*, o.mozopost_order_id, o.consignee_name, o.consignee_phone, o.consignee_email,
            c.code as courier_code,
            w.id as warehouse_id, w.name as warehouse_name, w.contact_phone as warehouse_phone, 
            w.address_line1 as warehouse_address, w.city as warehouse_city, w.state as warehouse_state, w.pincode as warehouse_pincode
     FROM return_requests rr
     JOIN orders o ON o.id = rr.order_id
     JOIN warehouses w ON w.id = rr.warehouse_id
     LEFT JOIN couriers c ON c.id = $2
     WHERE rr.id = $1`,
    [req.params.id, courierId]
  );
  if (!rr || rr.seller_id !== sellerId) throw new ApiError(404, 'Return request not found');
  if (rr.status !== 'draft') throw new ApiError(400, 'Only draft returns can be scheduled');
  if (!rr.courier_code) throw new ApiError(404, 'Courier not found');

  const charge = parseFloat(pickupCharge) || 0;

  // Book with live courier adapter first before deducting wallet
  const adapter = getAdapter(rr.courier_code);
  const itemsArray = typeof rr.items === 'string' ? JSON.parse(rr.items) : rr.items;
  
  const booking = await adapter.book({
    orderId: rr.order_id,
    mozopostOrderId: rr.mozopost_order_id,
    customer: {
      name: rr.consignee_name,
      phone: rr.consignee_phone,
      email: rr.consignee_email,
    },
    shipping_address: {
      address_line_1: rr.pickup_address,
      city: rr.pickup_city || '',
      state: rr.pickup_state || '',
      postal_code: rr.pickup_pincode,
    },
    originPincode: rr.warehouse_pincode,
    warehouseId: rr.warehouse_id,
    originName: rr.warehouse_name,
    originPhone: rr.warehouse_phone,
    originAddress: rr.warehouse_address,
    originCity: rr.warehouse_city,
    originState: rr.warehouse_state,
    package: { weight: 0.5 }, // Assume default return weight
    payment_mode: 'prepaid', // Return is generally prepaid by seller
    cod_amount: 0,
    declared_value: 0,
    items: itemsArray,
    is_reverse: true, // Crucial for reverse pickup routing!
  });

  if (!booking.success) {
    throw new ApiError(400, `Failed to book pickup with ${rr.courier_code}: ${booking.error}`);
  }

  await withTransaction(async (client) => {
    // Check wallet
    if (charge > 0) {
      const walletRes = await client.query(`SELECT id, balance FROM wallets WHERE seller_id = $1 FOR UPDATE`, [sellerId]);
      if (walletRes.rows.length === 0) throw new ApiError(402, 'Wallet not found. Please recharge your wallet.');
      
      const wallet = walletRes.rows[0];
      const currBal = parseFloat(wallet.balance);
      
      if (currBal < charge) {
        throw new ApiError(402, 'Insufficient wallet balance. Please recharge your wallet.');
      }
      
      const newBal = currBal - charge;
      
      await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [newBal, wallet.id]);
      
      await client.query(
        `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, description)
         VALUES ($1, 'debit', $2, $3, $4, $5)`,
        [wallet.id, charge, currBal, newBal, `Return pickup charge for ${rr.return_id}`]
      );
    }

    await client.query(
      `UPDATE return_requests
       SET courier_id = $1, pickup_charge = $2, status = 'pickup_scheduled', awb_number = $3, updated_at = NOW()
       WHERE id = $4`,
      [courierId, pickupCharge ?? null, booking.awbNumber, req.params.id]
    );
  });

  const updated = await queryOne(`SELECT * FROM return_requests WHERE id = $1`, [req.params.id]);
  res.json({ returnRequest: updated, message: 'Courier assigned and pickup scheduled' });
}));

// ─────────────────────────────────────────────────────────────────
// POST /bulk-cancel — Cancel return requests and refund wallet
// ─────────────────────────────────────────────────────────────────
returnsRouter.post('/bulk-cancel', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const { ids } = req.body;

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    throw new ApiError(400, 'Array of return request IDs is required');
  }

  let cancelledCount = 0;
  
  await withTransaction(async (client) => {
    for (const id of ids) {
      const rr = await client.query(
        `SELECT id, return_id, status, pickup_charge FROM return_requests WHERE id = $1 AND seller_id = $2 FOR UPDATE`,
        [id, sellerId]
      );
      if (rr.rows.length === 0) continue;
      const request = rr.rows[0];
      
      if (request.status === 'cancelled' || request.status === 'received' || request.status === 'in_transit') {
        continue; // Cannot cancel these
      }

      // If scheduled, refund the pickup charge
      if (request.status === 'pickup_scheduled') {
        const refundAmt = parseFloat(request.pickup_charge) || 0;
        if (refundAmt > 0) {
          const walletRes = await client.query(`SELECT id, balance FROM wallets WHERE seller_id = $1`, [sellerId]);
          if (walletRes.rows.length > 0) {
            const wallet = walletRes.rows[0];
            const currBal = parseFloat(wallet.balance);
            const refBalAfter = currBal + refundAmt;
            await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [refBalAfter, wallet.id]);
            await client.query(
              `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, description)
               VALUES ($1, 'credit', $2, $3, $4, $5)`,
              [wallet.id, refundAmt, currBal, refBalAfter, `Refund: Return cancelled for ${request.return_id}`]
            );
          }
        }
      }

      await client.query(
        `UPDATE return_requests SET status = 'cancelled', updated_at = NOW() WHERE id = $1`,
        [id]
      );
      cancelledCount++;
    }
  });

  res.json({ message: `Successfully cancelled ${cancelledCount} return(s)` });
}));
