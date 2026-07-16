-- Migration 017: Per-courier label template preferences per seller

CREATE TABLE IF NOT EXISTS label_courier_templates (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id    UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  courier_code VARCHAR(50) NOT NULL,  -- 'DELHIVERY', 'XPRESSBEES', 'EKART', 'SHADOWFAX', etc.
  template_id  INT NOT NULL DEFAULT 1,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(seller_id, courier_code)
);

CREATE INDEX IF NOT EXISTS idx_label_courier_templates_seller ON label_courier_templates(seller_id);
