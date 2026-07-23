CREATE TABLE IF NOT EXISTS merchant_courier_access (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE,
  courier_id UUID REFERENCES couriers(id) ON DELETE CASCADE,
  is_enabled BOOLEAN DEFAULT true,
  priority INT DEFAULT 50,
  UNIQUE(seller_id, courier_id)
);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'margin_type') THEN
        CREATE TYPE margin_type AS ENUM ('fixed', 'percentage');
    END IF;
END$$;

CREATE TABLE IF NOT EXISTS margin_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE,
  courier_id UUID REFERENCES couriers(id) ON DELETE CASCADE,
  margin_type margin_type NOT NULL DEFAULT 'fixed',
  margin_value DECIMAL(10,2) NOT NULL DEFAULT 5,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Global default margin (seller_id and courier_id NULL = applies to everyone)
INSERT INTO margin_settings (seller_id, courier_id, margin_type, margin_value)
SELECT NULL, NULL, 'fixed', 5
WHERE NOT EXISTS (SELECT 1 FROM margin_settings WHERE seller_id IS NULL AND courier_id IS NULL);

ALTER TABLE rate_cards ADD COLUMN IF NOT EXISTS seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_rate_cards_seller ON rate_cards(seller_id);
