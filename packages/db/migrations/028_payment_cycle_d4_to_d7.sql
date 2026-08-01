-- ════════════════════════════════════════════════════════════
-- 028 — Settlement cycles extended to D+1 … D+7, then Weekly
--
-- Sales needs the full daily range, not just D+1/D+2/D+3. The accepted set
-- becomes:
--
--   D1, D2, D3, D4, D5, D6, D7, weekly        (+ 'custom', legacy only)
--
-- `sellers.payment_cycle` is a VARCHAR on existing databases, so it accepts the
-- new codes with no change.
--
-- `cod_remittances.payment_cycle` was the only column still on the `payment_cycle`
-- ENUM type. This used to add the new values with `ALTER TYPE ... ADD VALUE`,
-- which failed on any database where the type's owner is a different role than
-- the one running migrations — a common split when `schema.sql` is applied by
-- one role (e.g. a superuser bootstrap) and `migrate.js` runs as another (the
-- app's own DB role). `ALTER TYPE ADD VALUE` requires owning the TYPE; the
-- `IF NOT EXISTS` guard does not help because Postgres checks the permission
-- before checking whether the value is already there.
--
-- The column is converted to VARCHAR instead — matching `sellers.payment_cycle`,
-- which has taken every new code without any type changes since it was never an
-- enum to begin with. `ALTER TABLE ... ALTER COLUMN TYPE` only requires owning
-- the TABLE, which every environment that got this far already does (every
-- earlier migration touching `cod_remittances` succeeded). The now-unused enum
-- type is dropped on a best-effort basis: if this role doesn't own it either,
-- the DROP is skipped rather than failing the migration — an orphaned, unused
-- type is harmless.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

ALTER TABLE cod_remittances
  ALTER COLUMN payment_cycle TYPE VARCHAR(20) USING payment_cycle::text;

ALTER TABLE cod_remittances ALTER COLUMN payment_cycle SET DEFAULT 'D2';

-- We deliberately do NOT attempt to drop the payment_cycle enum type here.
-- While the cod_remittances table no longer uses it, dropping the type often fails
-- with "dependent_objects_still_exist" errors if other views, functions, or 
-- legacy tables still reference it. Leaving the unused type is completely harmless.

-- A stale CHECK from migration 020 would reject the new codes. 021 already
-- drops it; repeat here so a database that skipped 021 is not left broken.
ALTER TABLE sellers DROP CONSTRAINT IF EXISTS sellers_payment_cycle_check;
