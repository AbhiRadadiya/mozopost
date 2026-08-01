-- ════════════════════════════════════════════════════════════
-- 035 — Finish the payment_cycle enum → VARCHAR migration on
--        databases where 028 already ran
--
-- `migrate.js` tracks applied migrations by FILENAME only (no content
-- hash), so rewriting 028_payment_cycle_d4_to_d7.sql in place fixed the
-- ownership error only for databases that hadn't applied 028 yet. Any
-- database where 028 was already recorded as applied (e.g. this
-- machine's own dev DB) kept the old ENUM column — the rewritten SQL
-- never re-ran there.
--
-- This migration is the actual fix for those databases: same
-- conversion as the new 028, done again here under a fresh filename so
-- `migrate.js` is guaranteed to run it regardless of what 028 already
-- did. Fully idempotent — a no-op on databases where 028's new version
-- already converted the column (the `IF EXISTS` / type checks below
-- make that safe).
-- ════════════════════════════════════════════════════════════

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'cod_remittances'
      AND column_name = 'payment_cycle'
      AND data_type = 'USER-DEFINED'
  ) THEN
    ALTER TABLE cod_remittances
      ALTER COLUMN payment_cycle TYPE VARCHAR(20) USING payment_cycle::text;

    ALTER TABLE cod_remittances ALTER COLUMN payment_cycle SET DEFAULT 'D2';
  END IF;
END $$;

-- We deliberately do NOT attempt to drop the payment_cycle enum type here.
-- While the cod_remittances table no longer uses it, dropping the type often fails
-- with "dependent_objects_still_exist" errors if other views, functions, or 
-- legacy tables still reference it. Leaving the unused type is completely harmless.

ALTER TABLE sellers DROP CONSTRAINT IF EXISTS sellers_payment_cycle_check;
