-- 018 — Merchant courier access
--
-- NOTE: this migration previously also created `rate_cards.seller_id` and the
-- `margin_settings` table. Both were retired by 019_base_global_seller_rates.sql
-- (replaced by base_rates / global_rates / seller_rates), so those statements
-- were removed from here — otherwise re-running the migration set would fail
-- with "relation rate_cards does not exist" after 019 drops it.

CREATE TABLE IF NOT EXISTS merchant_courier_access (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE,
  courier_id UUID REFERENCES couriers(id) ON DELETE CASCADE,
  is_enabled BOOLEAN DEFAULT true,
  priority INT DEFAULT 50,
  UNIQUE(seller_id, courier_id)
);

CREATE INDEX IF NOT EXISTS idx_mca_seller ON merchant_courier_access(seller_id, is_enabled);
