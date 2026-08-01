-- `sellers.payment_cycle` is plain VARCHAR, not an enum. An enum type was used
-- here originally, but every value this column has ever needed (D1-D7, weekly,
-- custom) is just a short code the app already validates in
-- `config/payment-cycles.ts` — the enum bought no real safety, and
-- `ALTER TYPE ... ADD VALUE` for it is exactly what broke migration 028 on any
-- database where the type's owner is a different role than the one running
-- migrations (see that file). VARCHAR needs no such privilege to extend.
--
-- Idempotent — safe to re-run.
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS payment_cycle VARCHAR(50) DEFAULT 'D2';
