-- ════════════════════════════════════════════════════════════
-- 027 — Remove credit_facilities.billing_cycle entirely
--
-- A credit facility never needed a cycle of its own. The seller's settlement
-- cycle is the single source of truth:
--
--   global_settings.default_payment_cycle   →  platform default
--   sellers.payment_cycle (NULL = inherit)  →  set in KYC Onboard & Approve
--
-- Having a second cycle field in Credit Mgmt meant two places could disagree,
-- and its dropdown was a hardcoded list that had already drifted from the enum.
-- Column, enum type and every UI/API reference go away together.
--
-- `credit_utilization_summary` selects billing_cycle, so it is recreated without it.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

DROP VIEW IF EXISTS credit_utilization_summary;

ALTER TABLE credit_facilities DROP COLUMN IF EXISTS billing_cycle;

DROP TYPE IF EXISTS credit_billing_cycle;

CREATE VIEW credit_utilization_summary AS
SELECT cf.id,
       s.business_name,
       u.email,
       cf.credit_limit,
       cf.status,
       w.balance AS wallet_balance,
       w.credit_outstanding,
       cf.credit_limit - w.credit_outstanding AS available_credit,
       CASE WHEN cf.credit_limit > 0::numeric
            THEN round(w.credit_outstanding / cf.credit_limit * 100::numeric, 2)
            ELSE 0::numeric END AS utilization_pct,
       CASE WHEN w.credit_outstanding >= cf.credit_limit THEN 'exhausted'::text
            WHEN cf.credit_limit > 0::numeric
                 AND (w.credit_outstanding / cf.credit_limit) >= 0.8 THEN 'near_limit'::text
            ELSE 'ok'::text END AS risk_band,
       cf.auto_block_at_limit,
       cf.alert_threshold_pct
  FROM credit_facilities cf
  JOIN sellers  s ON s.id = cf.seller_id
  JOIN users    u ON u.id = s.user_id
  JOIN wallets  w ON w.seller_id = cf.seller_id;
