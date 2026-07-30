-- Add GST columns to orders table
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS gst_pct         NUMERIC(5,2)  DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_freight_with_gst NUMERIC(10,2) DEFAULT 0;
