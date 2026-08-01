-- ════════════════════════════════════════════════════════════
-- 024 — Payment cycle: platform default + per-seller override
--
-- Model:
--   global_settings.default_payment_cycle  →  platform default (Super Admin)
--   sellers.payment_cycle = NULL           →  "inherit the platform default"
--   sellers.payment_cycle = 'D1'/'D2'/…    →  this seller was given a specific
--                                             cycle during KYC Onboard & Approve
--
-- The column DEFAULT was `'Weekly'` — an invalid casing that matched none of the
-- accepted values, so every new seller silently started with a broken cycle and
-- the KYC modal showed nothing selected. Dropping the DEFAULT makes "not set"
-- explicit (NULL) so the platform default can be inherited instead.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

-- 1. New sellers no longer get a hardcoded cycle — NULL means "inherit".
ALTER TABLE sellers ALTER COLUMN payment_cycle DROP DEFAULT;

-- 2. Normalise casing on anything that is still set. The `::text` cast matters:
--    on a database where this column is still the `payment_cycle` enum (fresh
--    install path, migration 014) `lower()` has no enum overload and the
--    statement would abort.
UPDATE sellers SET payment_cycle = 'D1'     WHERE lower(payment_cycle::text) = 'd1';
UPDATE sellers SET payment_cycle = 'D2'     WHERE lower(payment_cycle::text) = 'd2';
UPDATE sellers SET payment_cycle = 'D3'     WHERE lower(payment_cycle::text) = 'd3';
UPDATE sellers SET payment_cycle = 'weekly' WHERE lower(payment_cycle::text) = 'weekly';
UPDATE sellers SET payment_cycle = 'custom' WHERE lower(payment_cycle::text) = 'custom';

-- 3. Anything unrecognised was never a real choice → inherit instead.
UPDATE sellers
   SET payment_cycle = NULL
 WHERE payment_cycle IS NOT NULL
   AND payment_cycle NOT IN ('D1', 'D2', 'D3', 'weekly', 'custom');

-- 4. Sellers who have never been KYC-verified never had a cycle chosen by a
--    sales exec — whatever they hold came from the old column DEFAULT. Clear it
--    so they inherit the platform default in the Onboard & Approve modal.
UPDATE sellers s
   SET payment_cycle = NULL
  FROM users u
 WHERE u.id = s.user_id
   AND u.kyc_status <> 'verified';

-- 5. Make sure the platform default exists and is one of the accepted values.
INSERT INTO global_settings (key, value) VALUES ('default_payment_cycle', '"D2"'::jsonb)
ON CONFLICT (key) DO NOTHING;

UPDATE global_settings
   SET value = '"D2"'::jsonb, updated_at = NOW()
 WHERE key = 'default_payment_cycle'
   AND value #>> '{}' NOT IN ('D1', 'D2', 'D3', 'weekly');
