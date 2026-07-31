-- ── ADMIN IMPERSONATION LOGS ────────────────────────────────────
CREATE TABLE IF NOT EXISTS admin_impersonation_logs (
  id SERIAL PRIMARY KEY,
  admin_email VARCHAR(255) NOT NULL,
  admin_user_id UUID NOT NULL,
  seller_id UUID NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
