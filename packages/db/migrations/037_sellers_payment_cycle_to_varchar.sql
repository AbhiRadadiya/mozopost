-- ════════════════════════════════════════════════════════════
-- 037 — finish the payment_cycle enum removal on `sellers`
--
-- THE BUG THIS FIXES:
--   Saving a KYC approval with D+4..D+7 fails with
--     invalid input value for enum payment_cycle: "D7"
--   and, because that write shares a transaction with kyc_status /
--   billing_mode / is_prime, the WHOLE approval rolls back.
--
-- WHY IT HAPPENS ON SOME MACHINES AND NOT OTHERS:
--   The original 014 did
--     CREATE TYPE payment_cycle AS ENUM ('D1','D2','D3','weekly','custom')
--   and typed `sellers.payment_cycle` with it — note D4..D7 are absent.
--   014 was later rewritten to create the column as plain VARCHAR, but
--   `migrate.js` tracks migrations by FILENAME only, so on any database
--   that had already run the old 014 the rewrite is a no-op and the
--   column stays that 5-value enum forever. Fresh installs get VARCHAR
--   and work fine — which is exactly why this only breaks on machines
--   that predate the rewrite.
--
--   Migrations 028 and 035 converted `cod_remittances.payment_cycle`
--   off the enum but never did the same for `sellers`.
--
-- Guarded on the column's real type, so this is a no-op where the column
-- is already VARCHAR. Safe to re-run.
--
-- Uses ALTER TABLE ... ALTER COLUMN TYPE (needs only TABLE ownership)
-- rather than ALTER TYPE (needs TYPE ownership) — see 028 for why that
-- distinction matters across DB roles here.
-- ════════════════════════════════════════════════════════════

-- Drop the old CHECK FIRST. Migration 020 added
--   CHECK (payment_cycle IS NULL OR payment_cycle IN ('D1','D2','D3','weekly','custom'))
-- whose literals are bound to the enum type. Changing the column to VARCHAR
-- makes Postgres re-validate it, and the comparison then fails with
--   operator does not exist: character varying = payment_cycle
-- so the conversion must not run while that constraint is still attached.
-- (021 and 028 also drop it, but only on databases that reached those files.)
ALTER TABLE sellers DROP CONSTRAINT IF EXISTS sellers_payment_cycle_check;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name  = 'sellers'
      AND column_name = 'payment_cycle'
      AND data_type   = 'USER-DEFINED'
  ) THEN
    -- The enum-typed DEFAULT blocks the conversion, so drop it — and do NOT put
    -- one back. Migration 024 deliberately removed this column's DEFAULT: NULL
    -- means "inherit `global_settings.default_payment_cycle`", so a column
    -- default would hardcode a cycle onto every new seller and stop the Super
    -- Admin's platform default from ever reaching them.
    ALTER TABLE sellers ALTER COLUMN payment_cycle DROP DEFAULT;

    ALTER TABLE sellers
      ALTER COLUMN payment_cycle TYPE VARCHAR(50) USING payment_cycle::text;
  END IF;
END $$;

-- Belt and braces: a database that converted the column some other way could
-- still be carrying the old DEFAULT. NULL must stay the "inherit" signal.
ALTER TABLE sellers ALTER COLUMN payment_cycle DROP DEFAULT;

-- Nothing references the type once both columns are VARCHAR. Best-effort
-- drop: a role that does not own it simply skips, leaving an unused type
-- behind rather than failing the migration.
DO $$
BEGIN
  DROP TYPE IF EXISTS payment_cycle;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Skipping DROP TYPE payment_cycle — this role does not own it. '
               'Harmless: nothing references the type any more.';
END $$;

-- 'custom' was a legacy cycle with no UI and no sellers on it. Anything
-- still carrying it falls back to the platform default, which is what the
-- app already did for unrecognised values.
UPDATE sellers SET payment_cycle = NULL WHERE payment_cycle = 'custom';
