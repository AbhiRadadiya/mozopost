-- ════════════════════════════════════════════════════════════
-- 036 — users.kyc_rejection_reason
--
-- `PATCH /admin/merchants/:sellerId/kyc` has written this column since
-- commit 5dc6d61, but it was never added to schema.sql or to any
-- migration — it only ever existed on databases where someone ran an
-- ad-hoc ALTER TABLE by hand. Every fresh install, and every machine
-- that did not get that manual ALTER, fails KYC verification with:
--
--   column "kyc_rejection_reason" of relation "users" does not exist
--
-- Idempotent — a no-op where the manual ALTER already added it.
-- ════════════════════════════════════════════════════════════

ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_rejection_reason TEXT;
