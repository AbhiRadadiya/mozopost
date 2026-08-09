-- Add early_cod_fee_pct to sellers
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS early_cod_fee_pct DECIMAL(5,2) DEFAULT 0;

-- Add tracking columns to cod_remittances
ALTER TABLE cod_remittances ADD COLUMN IF NOT EXISTS utr_number VARCHAR(100);
ALTER TABLE cod_remittances ADD COLUMN IF NOT EXISTS payment_mode VARCHAR(50);
ALTER TABLE cod_remittances ADD COLUMN IF NOT EXISTS bank_reference VARCHAR(100);

-- Create table to track order-wise remittance breakdown
CREATE TABLE IF NOT EXISTS cod_remittance_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  remittance_id UUID REFERENCES cod_remittances(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  cod_collected DECIMAL(12,2) DEFAULT 0,
  early_cod_fee DECIMAL(12,2) DEFAULT 0,
  other_deductions DECIMAL(12,2) DEFAULT 0,
  net_settled DECIMAL(12,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cro_remittance ON cod_remittance_orders(remittance_id);
CREATE INDEX IF NOT EXISTS idx_cro_order ON cod_remittance_orders(order_id);
