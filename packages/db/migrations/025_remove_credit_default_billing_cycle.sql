-- ════════════════════════════════════════════════════════════
-- 025 — Remove the unused `credit_default_billing_cycle` setting
--
-- Nothing ever read this key. A credit facility's cycle lives on
-- `credit_facilities.billing_cycle`, which is set during KYC Onboard & Approve
-- from `sellers.payment_cycle` — the global fallback there is a literal 'D2' in
-- the upsert, not this setting. Keeping a knob that changes nothing is worse
-- than not having it, so it goes.
--
-- Platform-wide cycle default that IS honoured: global_settings.default_payment_cycle
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

DELETE FROM global_settings WHERE key = 'credit_default_billing_cycle';
