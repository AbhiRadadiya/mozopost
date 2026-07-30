-- ════════════════════════════════════════════════════════════
-- 020 — Normalise KYC commercial terms
--
-- `sellers.payment_cycle` is a VARCHAR, so mixed-case values slipped in from
-- the KYC modal ('Weekly' instead of 'weekly'). Those values match nothing in
-- the UI's cycle selector, so the pill rendered as unselected and re-saved the
-- bad value. The API now normalises on write; this fixes the existing rows.
--
-- Also backfills `credit_facilities` from `sellers.credit_limit` — the booking
-- engine reads credit from `credit_facilities`, so a limit set during
-- onboarding previously had no effect on shipping.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

-- ── payment_cycle → canonical casing ──────────────────────────
UPDATE sellers SET payment_cycle = 'D1'     WHERE lower(payment_cycle::text) = 'd1';
UPDATE sellers SET payment_cycle = 'D2'     WHERE lower(payment_cycle::text) = 'd2';
UPDATE sellers SET payment_cycle = 'D3'     WHERE lower(payment_cycle::text) = 'd3';
UPDATE sellers SET payment_cycle = 'weekly' WHERE lower(payment_cycle::text) = 'weekly';
UPDATE sellers SET payment_cycle = 'custom' WHERE lower(payment_cycle::text) = 'custom';

-- Anything still unrecognised falls back to the platform default.
UPDATE sellers
   SET payment_cycle = 'weekly'
 WHERE payment_cycle IS NOT NULL
   AND payment_cycle NOT IN ('D1', 'D2', 'D3', 'weekly', 'custom');

-- Keep the column self-describing so bad values cannot come back.
ALTER TABLE sellers DROP CONSTRAINT IF EXISTS sellers_payment_cycle_check;
ALTER TABLE sellers ADD  CONSTRAINT sellers_payment_cycle_check
  CHECK (payment_cycle IS NULL OR payment_cycle IN ('D1', 'D2', 'D3', 'weekly', 'custom'));

-- ── credit_facilities backfill ────────────────────────────────
-- Only for sellers that have a limit on `sellers` but no facility row yet.
INSERT INTO credit_facilities (seller_id, credit_limit, status, billing_cycle)
SELECT s.id,
       s.credit_limit,
       'active',
       CASE WHEN s.payment_cycle IN ('D1', 'D2', 'weekly')
            THEN s.payment_cycle::text::credit_billing_cycle
            ELSE 'D2'::credit_billing_cycle END
  FROM sellers s
 WHERE COALESCE(s.credit_limit, 0) > 0
   AND NOT EXISTS (SELECT 1 FROM credit_facilities cf WHERE cf.seller_id = s.id)
ON CONFLICT (seller_id) DO NOTHING;
