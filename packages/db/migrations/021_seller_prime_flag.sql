-- ════════════════════════════════════════════════════════════
-- 021 — Prime Customer flag on sellers
--
-- Set from Master Admin → KYC → "Onboard & Approve". A plain on/off marker
-- for priority merchants; it carries no pricing or booking behaviour on its
-- own, so it defaults to false for every existing seller.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

ALTER TABLE sellers ADD COLUMN IF NOT EXISTS is_prime BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_sellers_prime ON sellers(is_prime) WHERE is_prime = true;
