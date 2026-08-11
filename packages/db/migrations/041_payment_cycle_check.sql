-- ════════════════════════════════════════════════════════════
-- 041 — put the payment_cycle CHECK back
--
-- Migration 037 had to drop `sellers_payment_cycle_check` before it could
-- convert the column from the old enum to VARCHAR: the constraint's literals
-- were bound to the enum type, and Postgres re-validates a CHECK on a type
-- change, which failed with
--   operator does not exist: character varying = payment_cycle
--
-- It never added one back, so both columns have been unconstrained VARCHAR
-- since. The API's Zod schema is the only thing standing between them and a
-- typo — and the history of this column is precisely a history of bad values
-- getting in: 020 cleaned up mixed-case 'Weekly', 037 cleaned up legacy
-- 'custom', 028 and 035 chased the same problem on cod_remittances.
--
-- NULL stays allowed and stays meaningful: on `sellers` it is the signal to
-- inherit `global_settings.default_payment_cycle`, so it must never be
-- constrained away (see 024).
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

-- Anything unrecognised falls back to inheriting the platform default, which is
-- what the application already does with a value it does not know. Done before
-- the constraint so an old row cannot block the migration.
UPDATE sellers
   SET payment_cycle = NULL
 WHERE payment_cycle IS NOT NULL
   AND payment_cycle NOT IN ('D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'weekly');

ALTER TABLE sellers DROP CONSTRAINT IF EXISTS sellers_payment_cycle_check;
ALTER TABLE sellers ADD  CONSTRAINT sellers_payment_cycle_check
  CHECK (
    payment_cycle IS NULL
    OR payment_cycle IN ('D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'weekly')
  );

-- `cod_remittances` records the cycle a settlement was paid on. Same values,
-- same reasoning — 028 and 035 converted this column off the enum and likewise
-- left nothing guarding it.
UPDATE cod_remittances
   SET payment_cycle = NULL
 WHERE payment_cycle IS NOT NULL
   AND payment_cycle NOT IN ('D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'weekly');

ALTER TABLE cod_remittances DROP CONSTRAINT IF EXISTS cod_remittances_payment_cycle_check;
ALTER TABLE cod_remittances ADD  CONSTRAINT cod_remittances_payment_cycle_check
  CHECK (
    payment_cycle IS NULL
    OR payment_cycle IN ('D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'weekly')
  );
