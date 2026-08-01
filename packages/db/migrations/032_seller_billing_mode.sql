-- ════════════════════════════════════════════════════════════
-- 032 — Per-seller billing mode
--
-- Set by the sales exec in KYC → Onboard & Approve → Billing System:
--
--   'wallet'  →  prepaid. Freight is debited from the wallet at booking and
--                shipping stops when the balance runs out. This is the default
--                and the only mode wired into the booking engine today.
--   'billing' →  postpaid. Reserved: the toggle stores the choice so accounts
--                can be tagged now, but booking still runs the wallet path
--                until the postpaid flow is built.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

ALTER TABLE sellers
  ADD COLUMN IF NOT EXISTS billing_mode VARCHAR(16) NOT NULL DEFAULT 'wallet';

-- Anything unrecognised (or seeded before this column existed) falls back to
-- prepaid — the safe side, since it can never run up an unpaid balance.
UPDATE sellers SET billing_mode = 'wallet'
 WHERE billing_mode IS NULL OR billing_mode NOT IN ('wallet', 'billing');

ALTER TABLE sellers DROP CONSTRAINT IF EXISTS sellers_billing_mode_check;
ALTER TABLE sellers ADD  CONSTRAINT sellers_billing_mode_check
  CHECK (billing_mode IN ('wallet', 'billing'));
