/**
 * Postpaid credit facility — a per-seller limit that tops up the wallet once
 * its balance runs out. Assigned by Admin → Credit Mgmt (`adminCreditRouter`);
 * the seller reads their own standing through `creditRouter`.
 *
 * Restored from the pre-removal version (git history `cfb0a1b`) with one
 * deliberate change kept from that removal: there is no "Billing Cycle" field
 * here or in `credit_facilities` — that column was already dropped on its own,
 * correct request, before the whole module was mistakenly removed with it.
 * The seller's own settlement cycle (`sellers.payment_cycle`) is the only
 * cycle a credit facility ever needs.
 *
 * Money movement goes through `wallet/ledger.ts`'s credit-aware functions,
 * which lock both the wallet row and the credit facility row before touching
 * either — the original version of this file read both outside a lock and
 * wrote them back as absolute values, the same double-spend shape fixed for
 * plain wallet debits elsewhere in this codebase.
 */
import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { recoverCreditFromCod } from '../wallet/ledger';

// ────────────────────────────────────────────────────────────────
// SELLER CREDIT ROUTES  (/api/v1/credit)
// ────────────────────────────────────────────────────────────────

export const creditRouter = Router();
creditRouter.use(requireAuth, requireRole('seller'));

function sellerIdOf(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller account');
  return req.user!.sellerId;
}

/** GET /  — seller's credit status + utilization */
creditRouter.get(
  '/',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const facility = await queryOne<any>(
      `SELECT cf.*,
              w.balance          AS wallet_balance,
              w.credit_outstanding,
              cf.credit_limit - w.credit_outstanding AS available_credit,
              CASE WHEN cf.credit_limit > 0
                   THEN ROUND((w.credit_outstanding / cf.credit_limit * 100)::numeric, 2)
                   ELSE 0
              END                AS utilization_pct
       FROM credit_facilities cf
       JOIN wallets w ON w.seller_id = cf.seller_id
       WHERE cf.seller_id = $1`,
      [sellerId],
    );

    // If no credit facility exists, still return wallet-only view
    if (!facility) {
      const wallet = await queryOne<any>(`SELECT * FROM wallets WHERE seller_id = $1`, [sellerId]);
      return res.json({
        hasCreditFacility: false,
        wallet: { balance: wallet?.balance ?? 0 },
        creditFacility: null,
      });
    }

    res.json({
      hasCreditFacility: true,
      wallet: {
        balance: parseFloat(facility.wallet_balance),
        creditOutstanding: parseFloat(facility.credit_outstanding),
      },
      creditFacility: {
        id: facility.id,
        creditLimit: parseFloat(facility.credit_limit),
        availableCredit: parseFloat(facility.available_credit),
        utilizationPct: parseFloat(facility.utilization_pct),
        status: facility.status,
        autoBlockAtLimit: facility.auto_block_at_limit,
        alertThresholdPct: facility.alert_threshold_pct,
        riskBand:
          parseFloat(facility.credit_outstanding) >= parseFloat(facility.credit_limit) ? 'exhausted'
          : parseFloat(facility.utilization_pct) >= facility.alert_threshold_pct ? 'near_limit'
          : 'ok',
      },
    });
  }),
);

/** GET /transactions  — credit transaction history */
creditRouter.get(
  '/transactions',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const limit = Math.min(parseInt((req.query.limit as string) || '50', 10), 200);
    const rows = await query(
      `SELECT ct.*, o.mozopost_order_id, o.awb_number
       FROM credit_transactions ct
       LEFT JOIN orders o ON o.id = ct.order_id
       WHERE ct.seller_id = $1
       ORDER BY ct.created_at DESC LIMIT $2`,
      [sellerId, limit],
    );
    res.json({ transactions: rows });
  }),
);

// ────────────────────────────────────────────────────────────────
// ADMIN CREDIT ROUTES  (/api/v1/admin/credit)
// ────────────────────────────────────────────────────────────────

export const adminCreditRouter = Router();
adminCreditRouter.use(requireAuth, requireRole('master_admin', 'super_admin'));

/** GET /  — all credit facilities with live utilization */
adminCreditRouter.get(
  '/',
  ah(async (_req, res) => {
    const rows = await query(
      `SELECT cf.*,
              s.business_name,
              u.email,
              w.balance          AS wallet_balance,
              w.credit_outstanding,
              cf.credit_limit - w.credit_outstanding AS available_credit,
              CASE WHEN cf.credit_limit > 0
                   THEN ROUND((w.credit_outstanding / cf.credit_limit * 100)::numeric, 2)
                   ELSE 0
              END                AS utilization_pct
       FROM credit_facilities cf
       JOIN sellers s ON s.id = cf.seller_id
       JOIN users   u ON u.id = s.user_id
       JOIN wallets w ON w.seller_id = cf.seller_id
       ORDER BY utilization_pct DESC`,
    );
    res.json({ creditFacilities: rows });
  }),
);

/** GET /stats  — platform-wide credit exposure dashboard */
adminCreditRouter.get(
  '/stats',
  ah(async (_req, res) => {
    const row = await queryOne<any>(
      `SELECT
         COUNT(*)                                                             AS total_merchants_with_credit,
         COALESCE(SUM(cf.credit_limit),0)::float                             AS total_credit_limit,
         COALESCE(SUM(w.credit_outstanding),0)::float                        AS total_outstanding,
         COALESCE(SUM(cf.credit_limit - w.credit_outstanding),0)::float      AS total_available,
         COUNT(*) FILTER (WHERE cf.status = 'frozen')                        AS frozen_count,
         COUNT(*) FILTER (WHERE w.credit_outstanding >= cf.credit_limit)     AS exhausted_count,
         COUNT(*) FILTER (
           WHERE cf.credit_limit > 0
           AND (w.credit_outstanding / cf.credit_limit) >= 0.8
           AND w.credit_outstanding < cf.credit_limit
         )                                                                    AS near_limit_count
       FROM credit_facilities cf
       JOIN wallets w ON w.seller_id = cf.seller_id
       WHERE cf.status != 'removed'`,
    );
    res.json({ stats: row });
  }),
);

// No `billingCycle` field — a credit facility settles on the seller's own
// payment_cycle, never a separate cycle of its own.
const assignCreditSchema = z.object({
  sellerId: z.string().uuid(),
  creditLimit: z.number().positive(),
  autoBlockAtLimit: z.boolean().default(true),
  alertThresholdPct: z.number().min(1).max(100).default(80),
});

/** POST /assign  — admin assigns credit to a merchant */
adminCreditRouter.post(
  '/assign',
  ah(async (req: AuthedRequest, res) => {
    const dto = assignCreditSchema.parse(req.body);
    const row = await queryOne(
      `INSERT INTO credit_facilities
         (seller_id, credit_limit, auto_block_at_limit, alert_threshold_pct, assigned_by)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (seller_id) DO UPDATE SET
         credit_limit = EXCLUDED.credit_limit,
         auto_block_at_limit = EXCLUDED.auto_block_at_limit,
         alert_threshold_pct = EXCLUDED.alert_threshold_pct,
         status = 'active',
         assigned_by = EXCLUDED.assigned_by,
         updated_at = NOW()
       RETURNING *`,
      [dto.sellerId, dto.creditLimit, dto.autoBlockAtLimit, dto.alertThresholdPct, req.user!.sub],
    );
    // Keep sellers.credit_limit (used by list views) in sync with the facility.
    await query(`UPDATE sellers SET credit_limit = $1 WHERE id = $2`, [dto.creditLimit, dto.sellerId]);
    res.status(201).json({ creditFacility: row, message: `Credit facility of ₹${dto.creditLimit} assigned` });
  }),
);

/** PATCH /:id/limit  — change credit limit */
adminCreditRouter.patch(
  '/:id/limit',
  ah(async (req: AuthedRequest, res) => {
    const { creditLimit } = req.body;
    if (!creditLimit || creditLimit < 0) throw new ApiError(400, 'creditLimit must be >= 0');
    const row = await queryOne<{ seller_id: string }>(
      `UPDATE credit_facilities SET credit_limit = $1, updated_at = NOW() WHERE id = $2 RETURNING seller_id`,
      [creditLimit, req.params.id],
    );
    if (!row) throw new ApiError(404, 'Credit facility not found');
    await query(`UPDATE sellers SET credit_limit = $1 WHERE id = $2`, [creditLimit, row.seller_id]);
    res.json({ message: `Credit limit updated to ₹${creditLimit}` });
  }),
);

const creditStatusSchema = z.object({
  action: z.enum(['freeze', 'unfreeze', 'remove']),
  reason: z.string().max(500).optional(),
});

/** PATCH /:id/status  — freeze, unfreeze, or remove credit */
adminCreditRouter.patch(
  '/:id/status',
  ah(async (req: AuthedRequest, res) => {
    const dto = creditStatusSchema.parse(req.body);
    const statusMap = { freeze: 'frozen', unfreeze: 'active', remove: 'removed' } as const;
    const row = await queryOne<{ id: string }>(
      `UPDATE credit_facilities SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id`,
      [statusMap[dto.action], req.params.id],
    );
    if (!row) throw new ApiError(404, 'Credit facility not found');
    res.json({ message: `Credit facility ${dto.action}d` });
  }),
);

/**
 * POST /:id/recover-from-cod
 * Admin triggers COD recovery — deducts outstanding credit from
 * an incoming COD settlement and releases the remainder to the merchant.
 */
adminCreditRouter.post(
  '/:id/recover-from-cod',
  ah(async (req: AuthedRequest, res) => {
    const { codSettlementAmount } = req.body;
    if (!codSettlementAmount || codSettlementAmount <= 0) {
      throw new ApiError(400, 'codSettlementAmount must be > 0');
    }

    const result = await withTransaction((client) =>
      recoverCreditFromCod(client, req.params.id, Number(codSettlementAmount)),
    );

    res.json({
      message: 'COD recovery complete',
      recovered: result.recovered,
      releasedToMerchant: result.releasedToMerchant,
      newOutstanding: result.newOutstanding,
    });
  }),
);
