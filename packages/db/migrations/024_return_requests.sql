-- Migration 024: Return Requests Table
CREATE TABLE IF NOT EXISTS return_requests (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id       UUID NOT NULL REFERENCES sellers(id),
  order_id        UUID NOT NULL REFERENCES orders(id),
  return_id       VARCHAR(20) UNIQUE,
  status          VARCHAR(50) NOT NULL DEFAULT 'draft',
  -- draft | pickup_scheduled | in_transit | received | cancelled
  return_reason   TEXT NOT NULL,
  items           JSONB NOT NULL,
  -- Pickup address (pre-filled from customer, editable)
  pickup_address  TEXT NOT NULL,
  pickup_pincode  VARCHAR(10) NOT NULL,
  pickup_city     VARCHAR(100),
  pickup_state    VARCHAR(100),
  -- Destination warehouse
  warehouse_id    UUID REFERENCES warehouses(id),
  -- Courier assignment
  courier_id      UUID REFERENCES couriers(id),
  awb_number      VARCHAR(100),
  pickup_charge   NUMERIC(10,2),
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_return_requests_seller ON return_requests(seller_id);
CREATE INDEX IF NOT EXISTS idx_return_requests_status ON return_requests(status);
CREATE INDEX IF NOT EXISTS idx_return_requests_order ON return_requests(order_id);

-- Auto-generate return_id like RET-00001
CREATE OR REPLACE FUNCTION generate_return_id()
RETURNS TRIGGER AS $$
DECLARE
  seq INT;
BEGIN
  SELECT COALESCE(MAX(CAST(SUBSTRING(return_id FROM 5) AS INT)), 0) + 1
    INTO seq
    FROM return_requests
    WHERE return_id IS NOT NULL;
  NEW.return_id := 'RET-' || LPAD(seq::TEXT, 5, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_return_id ON return_requests;
CREATE TRIGGER set_return_id
  BEFORE INSERT ON return_requests
  FOR EACH ROW
  WHEN (NEW.return_id IS NULL)
  EXECUTE FUNCTION generate_return_id();
