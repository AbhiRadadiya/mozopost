-- ════════════════════════════════════════════════════════════
-- 039 — Who looked at whose documents
--
-- Uploaded files used to be served by express.static, so a KYC document sat at
-- a public URL that anyone could open and nobody could account for. They are
-- served through an authenticated route now, and when a Master Admin opens a
-- seller's Aadhaar or PAN that disclosure is recorded here.
--
-- Sellers reading their own files are not logged — there is nothing to account
-- for when someone looks at their own identity document.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS document_access_log (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  admin_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id     UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  -- "Aadhaar (front)", "PAN card", "Ticket attachment" …
  document_type VARCHAR(64) NOT NULL,
  file_path     TEXT        NOT NULL,
  ip_address    VARCHAR(64),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The two questions this table gets asked: "what did this admin look at?" and
-- "who has seen this seller's documents?"
CREATE INDEX IF NOT EXISTS idx_doc_access_admin  ON document_access_log(admin_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_doc_access_seller ON document_access_log(seller_id, created_at DESC);
