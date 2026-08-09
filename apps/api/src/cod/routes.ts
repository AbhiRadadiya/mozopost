import { Router } from 'express';
import { query, queryOne } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';

export const codRouter = Router();
codRouter.use(requireAuth, requireRole('seller'));

function sellerIdOf(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller account');
  return req.user!.sellerId;
}

codRouter.get(
  '/',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);

    const sellerRow = await queryOne<{payment_cycle: string}>(
      `SELECT payment_cycle FROM sellers WHERE id = $1`,
      [sellerId]
    );
    const paymentCycle = sellerRow?.payment_cycle || 'd+2';

    // Get stats
    const statsRow = await queryOne<any>(
      `SELECT
         COALESCE(SUM(net_amount), 0)::float AS total_collected,
         COALESCE(SUM(net_amount) FILTER (WHERE status = 'pending'), 0)::float AS pending_release,
         MIN(due_date) FILTER (WHERE status = 'pending') AS next_settlement,
         COALESCE(SUM(net_amount) FILTER (WHERE LOWER(payment_cycle) = LOWER($2) AND status = 'pending'), 0)::float AS cycle_pending
       FROM cod_remittances
       WHERE seller_id = $1`,
      [sellerId, paymentCycle]
    );

    // Get remittances history
    const { search, date } = req.query;
    let queryStr = `SELECT * FROM cod_remittances WHERE seller_id = $1`;
    const params: any[] = [sellerId];

    if (search) {
      // In COD remittances, there isn't a direct description field. We can search by ID or payment cycle
      params.push(`%${search}%`);
      queryStr += ` AND (id::text ILIKE $${params.length} OR payment_cycle ILIKE $${params.length})`;
    }
    if (date) {
      params.push(date as string);
      queryStr += ` AND DATE(created_at) = $${params.length}`;
    }

    queryStr += ` ORDER BY created_at DESC LIMIT 50`;
    const historyRows = await query(queryStr, params);

    res.json({
      stats: {
        totalCollected: statsRow.total_collected,
        pendingRelease: statsRow.pending_release,
        nextSettlement: statsRow.next_settlement,
        cyclePending: statsRow.cycle_pending,
        paymentCycle: paymentCycle
      },
      remittances: historyRows
    });
  })
);

codRouter.get(
  '/:id',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const remittanceId = req.params.id;

    const remittance = await queryOne(
      `SELECT * FROM cod_remittances WHERE id = $1 AND seller_id = $2`,
      [remittanceId, sellerId]
    );

    if (!remittance) {
      throw new ApiError(404, 'Remittance not found');
    }

    const orders = await query(
      `SELECT
         cro.id, cro.remittance_id, cro.order_id,
         CASE WHEN o.payment_mode = 'cod' THEN COALESCE(NULLIF(cro.cod_collected, 0), o.cod_amount) ELSE 0 END AS cod_collected,
         cro.early_cod_fee, cro.net_settled,
         o.mozopost_order_id,
         o.awb_number,
         o.created_at AS order_date
       FROM cod_remittance_orders cro
       JOIN orders o ON o.id = cro.order_id
       WHERE cro.remittance_id = $1
       ORDER BY cro.created_at DESC`,
      [remittanceId]
    );

    res.json({ remittance, orders });
  })
);

export const adminCodRouter = Router();
adminCodRouter.use(requireAuth, requireRole('master_admin', 'super_admin'));

adminCodRouter.get(
  '/',
  ah(async (req, res) => {
    const { search, date, status } = req.query;
    let queryStr = `
      SELECT cr.*, s.business_name, s.payment_cycle, s.early_cod_fee_pct
      FROM cod_remittances cr
      JOIN sellers s ON s.id = cr.seller_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (search) {
      params.push(`%${search}%`);
      queryStr += ` AND s.business_name ILIKE $${params.length}`;
    }
    if (date) {
      params.push(date as string);
      queryStr += ` AND DATE(cr.due_date) = $${params.length}`;
    }
    if (status) {
      params.push(status as string);
      queryStr += ` AND cr.status = $${params.length}`;
    }

    queryStr += ` ORDER BY cr.created_at DESC LIMIT 100`;
    const rows = await query(queryStr, params);

    // Fetch KPIs
    const [{ settled_30d }] = await query(`
      SELECT SUM(net_amount) AS settled_30d 
      FROM cod_remittances 
      WHERE status = 'settled' 
        AND settled_at >= NOW() - INTERVAL '30 days'
    `);

    res.json({ 
      remittances: rows,
      kpis: {
        settled30d: parseFloat(settled_30d || "0")
      }
    });
  })
);

adminCodRouter.patch(
  '/:id/status',
  ah(async (req, res) => {
    const { status, utrNumber, paymentMode, bankReference, netAmount } = req.body;
    if (status === 'settled') {
      if (!utrNumber || !utrNumber.trim()) {
        throw new ApiError(400, 'UTR number is required before releasing a COD settlement');
      }
      await query(
        `UPDATE cod_remittances
         SET status = 'settled', settled_at = NOW(),
             utr_number = $1, payment_mode = $2, bank_reference = $3,
             net_amount = COALESCE($5, net_amount)
         WHERE id = $4`,
        [utrNumber.trim(), paymentMode || 'NEFT', bankReference || null, req.params.id, netAmount],
      );
    } else {
      await query(`UPDATE cod_remittances SET status = $1 WHERE id = $2`, [status, req.params.id]);
    }
    res.json({ message: 'Status updated' });
  })
);

adminCodRouter.get(
  '/upcoming',
  ah(async (req, res) => {
    // Find all sellers with delivered COD orders that are not yet remitted
    const rows = await query(`
      SELECT
        s.id AS seller_id,
        s.business_name,
        s.early_cod_fee_pct,
        s.payment_cycle,
        COUNT(o.id) AS unremitted_orders,
        SUM(o.cod_amount) AS total_cod_collected,
        MIN(
          (COALESCE(o.delivered_at, o.updated_at) + (
            CASE 
              WHEN s.payment_cycle = 'D1' THEN 1
              WHEN s.payment_cycle = 'D2' THEN 2
              WHEN s.payment_cycle = 'D3' THEN 3
              WHEN s.payment_cycle = 'D4' THEN 4
              WHEN s.payment_cycle = 'D5' THEN 5
              WHEN s.payment_cycle = 'D6' THEN 6
              WHEN s.payment_cycle = 'D7' THEN 7
              WHEN s.payment_cycle = 'weekly' THEN 7
              ELSE 2
            END
          ) * interval '1 day')::date
        ) as next_due_date
      FROM sellers s
      JOIN orders o ON o.seller_id = s.id
      WHERE o.payment_mode = 'cod'
        AND o.status = 'delivered'
        AND NOT EXISTS (
          SELECT 1 FROM cod_remittance_orders cro WHERE cro.order_id = o.id
        )
      GROUP BY s.id, s.business_name, s.early_cod_fee_pct, s.payment_cycle
      HAVING COUNT(o.id) > 0
      ORDER BY next_due_date ASC
    `);
    res.json({ sellers: rows });
  })
);
