-- ════════════════════════════════════════════════════════════
-- MOZOPOST MIGRATION 012
-- Adds: refresh_token_encrypted and expires_at for expiring offline access tokens
-- Safe to re-run
-- ════════════════════════════════════════════════════════════

ALTER TABLE store_integrations 
ADD COLUMN IF NOT EXISTS refresh_token_encrypted TEXT,
ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
