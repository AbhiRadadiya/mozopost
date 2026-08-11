-- ════════════════════════════════════════════════════════════
-- MIGRATION 040 — COD Settlement V2
--
-- Adds:
--   1. orders.cod_released  — guard flag to prevent double-payout
--   2. cod_cycle_change_requests — seller→admin cycle request flow
-- ════════════════════════════════════════════════════════════

-- 1. Flag: was this COD order's amount released in a settled remittance?
--    Once TRUE, it is NEVER included in a future batch.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cod_released BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_orders_cod_released
  ON orders(cod_released)
  WHERE payment_mode = 'cod';

-- 2. Seller-to-admin COD cycle change requests
CREATE TABLE IF NOT EXISTS cod_cycle_change_requests (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id    UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  current_cycle VARCHAR(20) NOT NULL,
  requested_cycle VARCHAR(20) NOT NULL,
  reason       TEXT,
  status       VARCHAR(20) NOT NULL DEFAULT 'pending',   -- pending | approved | rejected
  admin_note   TEXT,
  reviewed_by  UUID REFERENCES users(id),
  reviewed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ccr_seller ON cod_cycle_change_requests(seller_id);
CREATE INDEX IF NOT EXISTS idx_ccr_status ON cod_cycle_change_requests(status);
