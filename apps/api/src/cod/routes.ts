import { Router } from 'express';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { PAYMENT_CYCLES } from '../config/payment-cycles';

export const codRouter = Router();
codRouter.use(requireAuth, requireRole('seller'));

function sellerIdOf(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller account');
  return req.user!.sellerId;
}

// ─────────────────────────────────────────────────────────────
// SELLER ROUTES
// ─────────────────────────────────────────────────────────────

codRouter.get(
  '/',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);

    const sellerRow = await queryOne<{ payment_cycle: string; billing_mode: string; charge_pct: string }>(
      `SELECT s.payment_cycle, s.billing_mode, pc.charge_pct 
       FROM sellers s
       LEFT JOIN payment_cycles pc ON pc.name = s.payment_cycle
       WHERE s.id = $1`,
      [sellerId]
    );
    const paymentCycle = sellerRow?.payment_cycle || 'D2';
    const billingMode  = sellerRow?.billing_mode  || 'wallet';
    const chargePct    = sellerRow?.charge_pct    || '0';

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

    // Latest pending or rejected cycle-change request (if any)
    const latestCycleReq = await queryOne<any>(
      `SELECT id, current_cycle, requested_cycle, reason, status, admin_note, created_at
       FROM cod_cycle_change_requests
       WHERE seller_id = $1 AND status IN ('pending', 'rejected')
       ORDER BY created_at DESC LIMIT 1`,
      [sellerId]
    );

    // Get remittances history
    const { search, date } = req.query;
    let queryStr = `SELECT * FROM cod_remittances WHERE seller_id = $1`;
    const params: any[] = [sellerId];

    if (search) {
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
        paymentCycle,
        billingMode,
        chargePct,
      },
      latestCycleReq: latestCycleReq || null,
      remittances: historyRows,
    });
  })
);

// POST /cod/cycle-change-request  — seller raises a settlement cycle change request
codRouter.post(
  '/cycle-change-request',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const { requestedCycle, reason } = req.body;

    if (!requestedCycle || !(PAYMENT_CYCLES as readonly string[]).includes(requestedCycle)) {
      throw new ApiError(400, `Invalid cycle. Must be one of: ${PAYMENT_CYCLES.join(', ')}`);
    }

    const sellerRow = await queryOne<{ payment_cycle: string }>(
      `SELECT payment_cycle FROM sellers WHERE id = $1`,
      [sellerId]
    );
    if (!sellerRow) throw new ApiError(404, 'Seller not found');

    const currentCycle = sellerRow.payment_cycle || 'D2';
    if (currentCycle === requestedCycle) {
      throw new ApiError(400, 'Requested cycle is the same as your current cycle');
    }

    // Block if there's already a pending request
    const existingPending = await queryOne(
      `SELECT id FROM cod_cycle_change_requests WHERE seller_id = $1 AND status = 'pending'`,
      [sellerId]
    );
    if (existingPending) {
      throw new ApiError(409, 'You already have a pending cycle change request. Please wait for admin review.');
    }

    const newReq = await queryOne<any>(
      `INSERT INTO cod_cycle_change_requests (seller_id, current_cycle, requested_cycle, reason)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [sellerId, currentCycle, requestedCycle, reason || null]
    );

    // Notify all admins
    await query(
      `INSERT INTO notifications (user_id, title, body, type)
       SELECT u.id,
              'Cycle Change Request',
              'Seller ' || s.business_name || ' has requested a COD settlement cycle change from ' || $2 || ' to ' || $3,
              'cod_cycle_request'
       FROM sellers s
       JOIN users u ON u.role IN ('master_admin', 'super_admin')
       WHERE s.id = $1`,
      [sellerId, currentCycle, requestedCycle]
    );

    res.status(201).json({ request: newReq });
  })
);

// GET /cod/:id — remittance detail with order breakdown
codRouter.get(
  '/:id',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const remittanceId = req.params.id;

    const remittance = await queryOne(
      `SELECT cr.*, pc.charge_pct 
       FROM cod_remittances cr
       LEFT JOIN payment_cycles pc ON pc.name = cr.payment_cycle 
       WHERE cr.id = $1 AND cr.seller_id = $2`,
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
         o.cod_released,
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


// ─────────────────────────────────────────────────────────────
// ADMIN ROUTES
// ─────────────────────────────────────────────────────────────

export const adminCodRouter = Router();
adminCodRouter.use(requireAuth, requireRole('master_admin', 'super_admin'));

// GET /admin/cod/ — list all remittance batches with billing_mode
adminCodRouter.get(
  '/',
  ah(async (req, res) => {
    const { search, date, status } = req.query;
    let queryStr = `
      SELECT cr.*, s.business_name, s.payment_cycle, s.billing_mode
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
    const kpiRows = await query(`
      SELECT
        COALESCE(SUM(net_amount) FILTER (WHERE status = 'settled' AND settled_at >= NOW() - INTERVAL '30 days'), 0) AS settled_30d,
        COALESCE(SUM(total_cod_amount) FILTER (WHERE status = 'pending'), 0) AS total_pending,
        COUNT(*) FILTER (WHERE status = 'pending') AS pending_count
      FROM cod_remittances
    `);
    const kpi = kpiRows[0] || {};

    res.json({
      remittances: rows,
      kpis: {
        settled30d:    parseFloat(kpi.settled_30d   || '0'),
        totalPending:  parseFloat(kpi.total_pending || '0'),
        pendingCount:  parseInt(kpi.pending_count   || '0'),
      },
    });
  })
);

// GET /admin/cod/cycle-requests — list all cycle change requests
adminCodRouter.get(
  '/cycle-requests',
  ah(async (_req, res) => {
    const rows = await query(`
      SELECT
        ccr.*,
        s.business_name,
        s.payment_cycle AS current_seller_cycle,
        u.email AS seller_email
      FROM cod_cycle_change_requests ccr
      JOIN sellers s ON s.id = ccr.seller_id
      JOIN users   u ON u.id = s.user_id
      ORDER BY
        CASE WHEN ccr.status = 'pending' THEN 0 ELSE 1 END,
        ccr.created_at DESC
    `);
    res.json({ requests: rows });
  })
);

// PATCH /admin/cod/cycle-requests/:id — approve or reject a cycle request
adminCodRouter.patch(
  '/cycle-requests/:id',
  ah(async (req: AuthedRequest, res) => {
    const { action, adminNote } = req.body; // action: 'approved' | 'rejected'
    if (!['approved', 'rejected'].includes(action)) {
      throw new ApiError(400, 'action must be "approved" or "rejected"');
    }

    const cycleReq = await queryOne<any>(
      `SELECT * FROM cod_cycle_change_requests WHERE id = $1`,
      [req.params.id]
    );
    if (!cycleReq) throw new ApiError(404, 'Request not found');
    if (cycleReq.status !== 'pending') throw new ApiError(409, 'Request is no longer pending');

    await withTransaction(async (client) => {
      // Update the request
      await client.query(
        `UPDATE cod_cycle_change_requests
         SET status = $1, admin_note = $2, reviewed_by = $3, reviewed_at = NOW()
         WHERE id = $4`,
        [action, adminNote || null, req.user!.sub, req.params.id]
      );

      if (action === 'approved') {
        // Update the seller's payment_cycle
        await client.query(
          `UPDATE sellers SET payment_cycle = $1 WHERE id = $2`,
          [cycleReq.requested_cycle, cycleReq.seller_id]
        );

        // Notify the seller
        await client.query(
          `INSERT INTO notifications (user_id, title, body, type)
           SELECT u.id,
                  'Cycle Change Approved',
                  'Your COD settlement cycle has been updated from ' || $2 || ' to ' || $3 || '.',
                  'cod_cycle_approved'
           FROM sellers s JOIN users u ON u.id = s.user_id
           WHERE s.id = $1`,
          [cycleReq.seller_id, cycleReq.current_cycle, cycleReq.requested_cycle]
        );
      } else {
        // Notify seller of rejection
        await client.query(
          `INSERT INTO notifications (user_id, title, body, type)
           SELECT u.id,
                  'Cycle Change Request Declined',
                  'Your request to change COD cycle to ' || $2 || ' was declined.' || CASE WHEN $3::text IS NOT NULL THEN ' Reason: ' || $3::text ELSE '' END,
                  'cod_cycle_rejected'
           FROM sellers s JOIN users u ON u.id = s.user_id
           WHERE s.id = $1`,
          [cycleReq.seller_id, cycleReq.requested_cycle, adminNote || null]
        );
      }
    });

    res.json({ message: `Request ${action} successfully` });
  })
);

// PATCH /admin/cod/:id/status — settle a remittance (auto-calculates net)
// Wallet mode  → full gross COD paid to seller
// Billing mode → gross COD minus outstanding freight debt (negative wallet balance)
adminCodRouter.patch(
  '/:id/status',
  ah(async (req: AuthedRequest, res) => {
    const { status, utrNumber, paymentMode, bankReference } = req.body;
    const remittanceId = req.params.id;

    if (status === 'settled') {
      if (!utrNumber || !utrNumber.trim()) {
        throw new ApiError(400, 'UTR number is required before releasing a COD settlement');
      }

      await withTransaction(async (client) => {
        // 1. Fetch remittance + seller billing mode
        const remittanceRes = await client.query(
          `SELECT cr.*, s.billing_mode, s.id AS seller_id_col
           FROM cod_remittances cr
           JOIN sellers s ON s.id = cr.seller_id
           WHERE cr.id = $1`,
          [remittanceId]
        );
        if (remittanceRes.rows.length === 0) throw new ApiError(404, 'Remittance not found');
        const rem = remittanceRes.rows[0];

        const grossCod = parseFloat(rem.total_cod_amount) || 0;
        // The cron job already deducted the Cycle Charge when it populated net_amount.
        const baseNet = parseFloat(rem.net_amount) || grossCod;

        // 2. Determine net based on billing mode
        let finalNet = baseNet; // wallet mode pays base net (gross - cycle charge)
        let freightDebtRecovered = 0;

        if (rem.billing_mode === 'billing') {
          // Billing-mode: check how much freight debt seller owes (negative wallet = debt)
          const walletRes = await client.query(
            `SELECT id, balance FROM wallets WHERE seller_id = $1 FOR UPDATE`,
            [rem.seller_id]
          );
          if (walletRes.rows.length > 0) {
            const wallet = walletRes.rows[0];
            const walletBalance = parseFloat(wallet.balance);

            if (walletBalance < 0) {
              // Recover debt from the remaining base net (after platform took cycle charge)
              freightDebtRecovered = Math.min(Math.abs(walletBalance), baseNet);
              finalNet = +(baseNet - freightDebtRecovered).toFixed(2);

              const balBefore = walletBalance;
              const balAfter  = +(walletBalance + freightDebtRecovered).toFixed(2);
              await client.query(
                `INSERT INTO wallet_transactions
                   (wallet_id, type, amount, balance_before, balance_after, description)
                 VALUES ($1, 'credit_cod_recovered', $2, $3, $4, $5)`,
                [
                  wallet.id,
                  freightDebtRecovered,
                  balBefore,
                  balAfter,
                  `Freight debt recovered from COD | Remittance ${remittanceId} | UTR: ${utrNumber.trim()}`,
                ]
              );
              await client.query(
                `UPDATE wallets SET balance = $1, updated_at = NOW() WHERE id = $2`,
                [balAfter, wallet.id]
              );
            }
          }
        }

        // 3. Update remittance record with computed net
        await client.query(
          `UPDATE cod_remittances
           SET status = 'settled', settled_at = NOW(),
               utr_number = $1, payment_mode = $2, bank_reference = $3,
               net_amount = $4
           WHERE id = $5`,
          [utrNumber.trim(), paymentMode || 'NEFT', bankReference || null, finalNet, remittanceId]
        );

        // 4. Mark all linked orders as cod_released = true (prevents double-payout)
        await client.query(
          `UPDATE orders
           SET cod_released = true
           WHERE id IN (
             SELECT order_id FROM cod_remittance_orders WHERE remittance_id = $1
           )`,
          [remittanceId]
        );

        // 5. Notify seller
        const debtMsg = freightDebtRecovered > 0
          ? ` Freight charges recovered: ₹${freightDebtRecovered.toFixed(2)}.`
          : '';
        await client.query(
          `INSERT INTO notifications (user_id, title, body, type)
           SELECT u.id,
                  'COD Remittance Settled',
                  $2,
                  'cod_settled'
           FROM sellers s JOIN users u ON u.id = s.user_id
           WHERE s.id = $1`,
          [
            rem.seller_id,
            `₹${finalNet.toFixed(2)} transferred to your bank. UTR: ${utrNumber.trim()}.${debtMsg}`,
          ]
        );
      });
    } else {
      await query(
        `UPDATE cod_remittances SET status = $1 WHERE id = $2`,
        [status, remittanceId]
      );
    }

    res.json({ message: 'Status updated' });
  })
);

// GET /admin/cod/upcoming — sellers with unremitted delivered COD orders (cod_released=false)
adminCodRouter.get(
  '/upcoming',
  ah(async (_req, res) => {
    const rows = await query(`
      SELECT
        s.id AS seller_id,
        s.business_name,
        s.payment_cycle,
        s.billing_mode,
        COALESCE(pc.charge_pct, 0) AS cycle_charge_pct,
        w.balance AS wallet_balance,
        COUNT(o.id) AS unremitted_orders,
        SUM(o.cod_amount) AS total_cod_collected,
        MIN(
          (COALESCE(o.delivered_at, o.updated_at) + (COALESCE(pc.settlement_days, 2) * interval '1 day'))::date
        ) AS next_due_date
      FROM sellers s
      JOIN orders o ON o.seller_id = s.id
      LEFT JOIN wallets w ON w.seller_id = s.id
      LEFT JOIN payment_cycles pc ON pc.name = s.payment_cycle
      WHERE o.payment_mode = 'cod'
        AND o.status = 'delivered'
        AND o.cod_released = false
        AND NOT EXISTS (
          SELECT 1 FROM cod_remittance_orders cro WHERE cro.order_id = o.id
        )
      GROUP BY s.id, s.business_name, s.payment_cycle, s.billing_mode, w.balance, pc.charge_pct, pc.settlement_days
      HAVING COUNT(o.id) > 0
      ORDER BY next_due_date ASC
    `);
    res.json({ sellers: rows });
  })
);
