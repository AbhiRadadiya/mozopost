-- ════════════════════════════════════════════════════════════
-- 038 — Seller KYC document fields
--
-- My Profile → KYC Documents already collects an Aadhaar number and uploads
-- the Aadhaar front/back and PAN card images. `PATCH /api/v1/settings/profile`
-- destructured only the business fields, so every one of those values was
-- silently discarded: the seller saw "Saved", the files sat unreferenced in
-- /uploads, and nothing reached the database. There were no columns to reach.
--
-- These are the columns. The API now writes them, and Master Admin reads them
-- in KYC → Onboard & Approve so a sales exec can check the card against the
-- number, or fill both in themselves when the seller has not.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

ALTER TABLE sellers
  ADD COLUMN IF NOT EXISTS aadhaar_number    VARCHAR(20),
  ADD COLUMN IF NOT EXISTS aadhaar_front_url TEXT,
  ADD COLUMN IF NOT EXISTS aadhaar_back_url  TEXT,
  ADD COLUMN IF NOT EXISTS pan_front_url     TEXT;

-- Aadhaar is 12 digits. Stored without spaces so a lookup cannot miss on
-- formatting; the UI groups it for display. NULL stays allowed — a seller who
-- has not reached that step yet is not invalid.
ALTER TABLE sellers DROP CONSTRAINT IF EXISTS sellers_aadhaar_number_check;
ALTER TABLE sellers ADD  CONSTRAINT sellers_aadhaar_number_check
  CHECK (aadhaar_number IS NULL OR aadhaar_number ~ '^[0-9]{12}$');
