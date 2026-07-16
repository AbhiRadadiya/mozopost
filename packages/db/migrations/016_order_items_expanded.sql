ALTER TABLE order_items ADD COLUMN tax_rate numeric(5,2) DEFAULT 0;
ALTER TABLE order_items ADD COLUMN hsn_code character varying(255);
ALTER TABLE orders ADD COLUMN total_discount numeric(12,2) DEFAULT 0;
ALTER TABLE orders ADD COLUMN total_tax numeric(12,2) DEFAULT 0;
