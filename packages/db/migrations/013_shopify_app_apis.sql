-- ════════════════════════════════════════════════════════════
-- MOZOPOST MIGRATION 013
-- Adds: order_items table, shopify_order_id on orders, shipments table
-- Required for: Shopify App Integration APIs
-- Safe to re-run (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS everywhere)
-- ════════════════════════════════════════════════════════════

-- ── ORDER ITEMS ───────────────────────────────────────────────
-- Line items for each order (already used in shopify webhook handler
-- but the table was never formally defined in schema migrations).
CREATE TABLE IF NOT EXISTS order_items (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sku         VARCHAR(255) DEFAULT 'UNKNOWN',
  name        VARCHAR(500) NOT NULL,
  quantity    INT NOT NULL DEFAULT 1,
  unit_price  DECIMAL(12,2) DEFAULT 0,
  weight_kg   DECIMAL(8,3) DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

-- ── SHOPIFY ORDER ID ON ORDERS ────────────────────────────────
-- Stores Shopify's own numeric order ID so the Shopify app can
-- query / update / ship an order by its Shopify reference.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shopify_order_id VARCHAR(100);
CREATE INDEX IF NOT EXISTS idx_orders_shopify_id ON orders(shopify_order_id);

-- ── SHIPMENTS ─────────────────────────────────────────────────
-- A lightweight table to represent a booked shipment record.
-- This lets the Create Shipment API return a proper shipment_id
-- that the Shopify app can track independently.
CREATE TABLE IF NOT EXISTS shipments (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  seller_id       UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  store_id        UUID REFERENCES store_integrations(id),

  awb_number      VARCHAR(100),
  courier_id      UUID REFERENCES couriers(id),
  courier_name    VARCHAR(100),
  courier_code    VARCHAR(50),

  status          VARCHAR(50) DEFAULT 'booked',
  label_url       TEXT,

  -- Source of this shipment booking
  booked_via      VARCHAR(50) DEFAULT 'dashboard',  -- 'dashboard' | 'shopify_app'

  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_shipments_order   ON shipments(order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_seller  ON shipments(seller_id);
CREATE INDEX IF NOT EXISTS idx_shipments_awb     ON shipments(awb_number);

-- Auto-update updated_at on shipments
DO $$
BEGIN
  EXECUTE 'DROP TRIGGER IF EXISTS trg_touch_shipments ON shipments';
  EXECUTE 'CREATE TRIGGER trg_touch_shipments BEFORE UPDATE ON shipments FOR EACH ROW EXECUTE FUNCTION touch_updated_at()';
END $$;
