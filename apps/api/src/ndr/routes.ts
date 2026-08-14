import { Router } from 'express';
import { query, queryOne } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { CourierFactory } from '../couriers/core/CourierFactory';

export const ndrRouter = Router();
ndrRouter.use(requireAuth, requireRole('seller'));

function sellerIdOf(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller account');
  return req.user!.sellerId;
}

ndrRouter.get(
  '/',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const page = parseInt((req.query.page as string) || '1', 10);
    const limit = Math.min(parseInt((req.query.limit as string) || '20', 10), 100);
    const offset = (page - 1) * limit;

    const filters: string[] = ['o.seller_id = $1', 'n.resolved_at IS NULL'];
    const params: any[] = [sellerId];

    if (req.query.courierId) {
      params.push(req.query.courierId);
      filters.push(`o.courier_id = $${params.length}`);
    }
    if (req.query.startDate) {
      params.push(`${req.query.startDate} 00:00:00`);
      filters.push(`n.ndr_at >= $${params.length}`);
    }
    if (req.query.endDate) {
      params.push(`${req.query.endDate} 23:59:59`);
      filters.push(`n.ndr_at <= $${params.length}`);
    }
    if (req.query.search) {
      params.push(`%${req.query.search}%`);
      filters.push(`(o.mozopost_order_id ILIKE $${params.length} OR o.awb_number ILIKE $${params.length})`);
    }

    const where = filters.join(' AND ');

    if (req.query.export === 'true') {
      const rows = await query(
        `SELECT n.*, o.mozopost_order_id, o.awb_number, o.consignee_name, o.consignee_phone, c.name as courier_name
         FROM ndr_records n
         JOIN orders o ON o.id = n.order_id
         LEFT JOIN couriers c ON c.id = o.courier_id
         WHERE ${where}
         ORDER BY n.ndr_at DESC LIMIT 5000`,
        params,
      );
      return res.json({ data: rows, meta: { total: rows.length, page: 1, limit: rows.length, totalPages: 1 } });
    }

    const totalRow = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text as count FROM ndr_records n JOIN orders o ON o.id = n.order_id WHERE ${where}`,
      params
    );
    const total = parseInt(totalRow?.count || '0', 10);

    const rows = await query(
      `SELECT n.*, o.mozopost_order_id, o.awb_number, o.consignee_name, o.consignee_phone, c.name as courier_name
       FROM ndr_records n
       JOIN orders o ON o.id = n.order_id
       LEFT JOIN couriers c ON c.id = o.courier_id
       WHERE ${where}
       ORDER BY n.ndr_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );
    res.json({ ndrRecords: rows, data: rows, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } });
  }),
);

ndrRouter.post(
  '/bulk-action',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const { orderIds, action } = req.body; // action: 'reattempt' | 'rto'

    if (!orderIds || !Array.isArray(orderIds) || orderIds.length === 0) {
      throw new ApiError(400, 'orderIds array is required');
    }
    if (action !== 'reattempt' && action !== 'rto') {
      throw new ApiError(400, 'Invalid action. Must be reattempt or rto');
    }

    const successful = [];
    const failed = [];

    for (const orderId of orderIds) {
      try {
        const order = await queryOne<any>(`SELECT * FROM orders WHERE id = $1 AND seller_id = $2`, [orderId, sellerId]);
        if (!order) throw new Error('Order not found');

        const ndr = await queryOne<any>(`SELECT * FROM ndr_records WHERE order_id = $1 AND resolved_at IS NULL ORDER BY ndr_at DESC LIMIT 1`, [order.id]);
        if (!ndr) throw new Error('No pending NDR for this order');
        if (!order.awb_number) throw new Error('Order has no AWB number');

        // Resolve the courier provider dynamically and fire the action
        const courierConfig = await queryOne<any>(`SELECT * FROM courier_configs WHERE id = $1`, [order.courier_id]);
        if (!courierConfig) throw new Error('Courier config not found');
        
        const provider = CourierFactory.getProvider(courierConfig);
        if (provider.actionNdr) {
          const apiAction = action === 'reattempt' ? 'REATTEMPT' : 'RTO';
          const success = await provider.actionNdr(order.awb_number, apiAction);
          if (!success) {
            throw new Error('Logistics partner API rejected the action');
          }
        }

        // Action successful - record it locally
        await query(`UPDATE ndr_records SET action_taken = $1, action_at = NOW(), resolved_at = NOW() WHERE id = $2`, [action, ndr.id]);

        if (action === 'rto') {
          await query(`UPDATE orders SET status = 'rto_initiated', rto_initiated_at = NOW() WHERE id = $1`, [order.id]);
        } else if (action === 'reattempt') {
          await query(`UPDATE orders SET status = 'reattempt_requested' WHERE id = $1`, [order.id]);
        }

        successful.push(orderId);
      } catch (err: any) {
        console.error(`Failed to action NDR for order ${orderId}:`, err.message);
        failed.push({ orderId, reason: err.message });
      }
    }

    res.json({
      success: successful.length > 0,
      processed: successful.length,
      failed: failed.length,
      errors: failed
    });
  })
);

ndrRouter.post(
  '/:orderId/action',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const { action } = req.body; // 'reattempt' | 'update_address' | 'rto' | 'hold'

    const order = await queryOne<any>(`SELECT * FROM orders WHERE id = $1 AND seller_id = $2`, [req.params.orderId, sellerId]);
    if (!order) throw new ApiError(404, 'Order not found');

    const ndr = await queryOne<any>(`SELECT * FROM ndr_records WHERE order_id = $1 AND resolved_at IS NULL ORDER BY ndr_at DESC LIMIT 1`, [order.id]);
    if (!ndr) throw new ApiError(404, 'No pending NDR for this order');

    // Make API call to courier if it's a direct logistics action
    if ((action === 'reattempt' || action === 'rto') && order.awb_number) {
      const courierConfig = await queryOne<any>(`SELECT * FROM courier_configs WHERE id = $1`, [order.courier_id]);
      if (courierConfig) {
        const provider = CourierFactory.getProvider(courierConfig);
        if (provider.actionNdr) {
          const apiAction = action === 'reattempt' ? 'REATTEMPT' : 'RTO';
          const success = await provider.actionNdr(order.awb_number, apiAction);
          if (!success) {
            throw new ApiError(500, 'Logistics partner API rejected the action');
          }
        }
      }
    }

    await query(`UPDATE ndr_records SET action_taken = $1, action_at = NOW(), resolved_at = NOW() WHERE id = $2`, [action, ndr.id]);

    if (action === 'rto') {
      await query(`UPDATE orders SET status = 'rto_initiated', rto_initiated_at = NOW() WHERE id = $1`, [order.id]);
    } else if (action === 'reattempt') {
      await query(`UPDATE orders SET status = 'out_for_delivery' WHERE id = $1`, [order.id]);
    } else if (action === 'update_address') {
      await query(`UPDATE orders SET status = 'unprocessed' WHERE id = $1`, [order.id]);
    }

    res.json({ message: `NDR action '${action}' recorded and sent to courier.` });
  }),
);

/**
 * Dev/testing helper — manually trigger an NDR on an order without waiting
 * for a real courier webhook. Useful for testing the NDR resolution flow
 * end-to-end while couriers are still in mock mode. In production, NDRs
 * normally arrive via POST /api/v1/webhooks/courier-status instead.
 */
ndrRouter.post(
  '/:orderId/simulate',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const order = await queryOne<any>(`SELECT * FROM orders WHERE id = $1 AND seller_id = $2`, [req.params.orderId, sellerId]);
    if (!order) throw new ApiError(404, 'Order not found');

    const reason = req.body.reason || 'customer_not_available';
    const lastAttempt = await queryOne<{ count: string }>(
      `SELECT COUNT(*)::text as count FROM ndr_records WHERE order_id = $1`,
      [order.id],
    );
    const attemptNumber = parseInt(lastAttempt?.count || '0', 10) + 1;

    await query(`INSERT INTO ndr_records (order_id, attempt_number, ndr_reason) VALUES ($1,$2,$3)`, [
      order.id,
      attemptNumber,
      reason,
    ]);
    await query(`UPDATE orders SET status = 'failed' WHERE id = $1`, [order.id]);
    await query(
      `INSERT INTO tracking_events (order_id, status, location, description, source)
       VALUES ($1,'failed','Destination Hub',$2,'simulated')`,
      [order.id, `Delivery attempt failed: ${reason.replace(/_/g, ' ')}`],
    );

    res.status(201).json({ message: 'NDR simulated for testing', attemptNumber });
  }),
);
