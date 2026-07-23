ALTER TABLE order_items ADD COLUMN IF NOT EXISTS tax_rate numeric(5,2) DEFAULT 0;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS hsn_code character varying(255);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS total_discount numeric(12,2) DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS total_tax numeric(12,2) DEFAULT 0;
