-- ════════════════════════════════════════════════════════════
-- MOZOPOST DATABASE SCHEMA — PostgreSQL 14+
-- Run this once against your database before starting the API.
-- Safe to re-run: uses IF NOT EXISTS everywhere.
-- ════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── ENUMS ──────────────────────────────────────────────────────
DO $$ BEGIN CREATE TYPE user_role AS ENUM ('seller','master_admin','super_admin','staff'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE user_status AS ENUM ('active','suspended','pending_kyc','inactive'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE kyc_status AS ENUM ('pending','submitted','verified','rejected'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE order_status AS ENUM ('unprocessed','booked','picked','in_transit','out_for_delivery','delivered','rto_initiated','rto_in_transit','rto_delivered','cancelled','failed','lost'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_mode AS ENUM ('prepaid','cod'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- The three credit-facility values are created here rather than being bolted on
-- by migration 002's `ALTER TYPE ... ADD VALUE`. That ALTER needs the caller to
-- OWN the type, and 002 swallows the failure (`EXCEPTION WHEN others`), so on a
-- fresh install applied by one role and migrated by another the values were
-- silently never added — and the first credit-funded booking then died at
-- runtime with "invalid input value for enum wallet_txn_type: credit_utilized".
-- Creating them up front makes 002's ALTER a no-op on every install.
DO $$ BEGIN CREATE TYPE wallet_txn_type AS ENUM ('credit','debit','adjustment','refund','cod_settlement','credit_utilized','credit_repaid','credit_cod_recovered'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ndr_reason AS ENUM ('customer_not_available','wrong_address','refused_delivery','premises_closed','out_of_delivery_area','fake_attempt','other'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ndr_action AS ENUM ('reattempt','update_address','hold','rto','customer_confirm'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE pickup_status AS ENUM ('scheduled','picked_up','failed','cancelled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE cod_settlement_status AS ENUM ('pending','processing','settled','on_hold','disputed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE courier_status AS ENUM ('active','inactive','testing','error'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ticket_status AS ENUM ('open','in_progress','escalated','closed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ticket_priority AS ENUM ('low','medium','high','critical'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- No `payment_cycle` enum type here on purpose — see migration 028. It used to
-- exist only for `cod_remittances.payment_cycle`, and pre-creating it here (in
-- a fresh install applied by one role, e.g. a superuser bootstrap) before
-- `migrate.js` runs as a different role caused later `ALTER TYPE` migrations to
-- fail with "must be owner of type". Both `sellers.payment_cycle` and
-- `cod_remittances.payment_cycle` are plain VARCHAR.

-- ── TENANTS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(100) UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
INSERT INTO tenants (name, slug) VALUES ('Mozopost','mozopost') ON CONFLICT (slug) DO NOTHING;

-- ── USERS ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  email VARCHAR(255) UNIQUE NOT NULL,
  phone VARCHAR(20),
  password_hash TEXT NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100),
  role user_role NOT NULL DEFAULT 'seller',
  status user_status DEFAULT 'pending_kyc',
  kyc_status kyc_status DEFAULT 'pending',
  kyc_rejection_reason TEXT,
  email_verified BOOLEAN DEFAULT false,
  last_login_at TIMESTAMPTZ,
  login_attempts INT DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  device_info JSONB,
  ip_address VARCHAR(64),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rt_user ON refresh_tokens(user_id);

-- ── SELLERS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sellers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  business_name VARCHAR(255) NOT NULL,
  business_type VARCHAR(100),
  gstin VARCHAR(20),
  pan VARCHAR(20),
  bank_account_name VARCHAR(255),
  bank_account_number VARCHAR(50),
  bank_ifsc VARCHAR(20),
  auto_allocate_courier BOOLEAN DEFAULT true,
  is_prime BOOLEAN NOT NULL DEFAULT false,
  gst_verified BOOLEAN DEFAULT false,
  gst_trade_name VARCHAR(255) DEFAULT '',
  gst_constitution VARCHAR(255) DEFAULT '',
  gst_status VARCHAR(100) DEFAULT '',
  gst_address TEXT DEFAULT '',
  early_cod_fee_pct DECIMAL(5,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS warehouses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  contact_name VARCHAR(255),
  contact_phone VARCHAR(20),
  address_line1 TEXT NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  pincode VARCHAR(10) NOT NULL,
  is_default BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wh_seller ON warehouses(seller_id);

-- ── COURIERS ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS couriers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  code VARCHAR(50) UNIQUE NOT NULL,
  status courier_status DEFAULT 'active',
  supports_cod BOOLEAN DEFAULT true,
  supports_prepaid BOOLEAN DEFAULT true,
  priority INT DEFAULT 50,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
INSERT INTO couriers (name, code, priority) VALUES
  ('Delhivery','delhivery',90), ('Shadowfax','shadowfax',80),
  ('XpressBees','xpressbees',75), ('EcomExpress','ecomexpress',70),
  ('Amazon Shipping','amazon_shipping',65), ('BlueDart','bluedart',85),
  ('DTDC','dtdc',72), ('Ekart','ekart',68), ('Gati','gati',60),
  ('India Post','india_post',40), ('DLH','dlh',55)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS courier_credentials (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  courier_id UUID REFERENCES couriers(id) ON DELETE CASCADE,
  environment VARCHAR(20) DEFAULT 'production',
  api_key_encrypted TEXT,
  api_secret_encrypted TEXT,
  extra_encrypted TEXT,
  is_active BOOLEAN DEFAULT true,
  last_tested_at TIMESTAMPTZ,
  test_status VARCHAR(50),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS merchant_courier_access (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE,
  courier_id UUID REFERENCES couriers(id) ON DELETE CASCADE,
  is_enabled BOOLEAN DEFAULT true,
  priority INT DEFAULT 50,
  UNIQUE(seller_id, courier_id)
);

-- ── RATES — three tiers ────────────────────────────────────────
--   base_rates    floor / cost price  (Super Admin only; seller rate can
--                                      never be set below this)
--   global_rates  default sell price  (Super Admin manages, Master Admin
--                                      reads, new sellers are charged this)
--   seller_rates  per-seller override (set by sales exec during KYC)
-- All three share the same shape: one row per (courier, weight_slab_kg).
--   fwd_rate  → freight for that slab
--   addl_rate → per additional 0.50 kg, used only above the largest slab
CREATE TABLE IF NOT EXISTS base_rates (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  courier_id       UUID NOT NULL REFERENCES couriers(id) ON DELETE CASCADE,
  weight_slab_kg   DECIMAL(8,3)  NOT NULL CHECK (weight_slab_kg > 0),
  fwd_rate         DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (fwd_rate >= 0),
  addl_rate        DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (addl_rate >= 0),
  cod_charge_fixed DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (cod_charge_fixed >= 0),
  cod_charge_pct   DECIMAL(5,2)  NOT NULL DEFAULT 0 CHECK (cod_charge_pct >= 0 AND cod_charge_pct <= 100),
  is_active        BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (courier_id, weight_slab_kg)
);
CREATE INDEX IF NOT EXISTS idx_base_rates_courier ON base_rates(courier_id, weight_slab_kg);

CREATE TABLE IF NOT EXISTS global_rates (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  courier_id       UUID NOT NULL REFERENCES couriers(id) ON DELETE CASCADE,
  weight_slab_kg   DECIMAL(8,3)  NOT NULL CHECK (weight_slab_kg > 0),
  fwd_rate         DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (fwd_rate >= 0),
  addl_rate        DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (addl_rate >= 0),
  cod_charge_fixed DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (cod_charge_fixed >= 0),
  cod_charge_pct   DECIMAL(5,2)  NOT NULL DEFAULT 0 CHECK (cod_charge_pct >= 0 AND cod_charge_pct <= 100),
  is_active        BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (courier_id, weight_slab_kg)
);
CREATE INDEX IF NOT EXISTS idx_global_rates_courier ON global_rates(courier_id, weight_slab_kg);

CREATE TABLE IF NOT EXISTS seller_rates (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id        UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  courier_id       UUID NOT NULL REFERENCES couriers(id) ON DELETE CASCADE,
  weight_slab_kg   DECIMAL(8,3)  NOT NULL CHECK (weight_slab_kg > 0),
  fwd_rate         DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (fwd_rate >= 0),
  addl_rate        DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (addl_rate >= 0),
  cod_charge_fixed DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK (cod_charge_fixed >= 0),
  cod_charge_pct   DECIMAL(5,2)  NOT NULL DEFAULT 0 CHECK (cod_charge_pct >= 0 AND cod_charge_pct <= 100),
  is_active        BOOLEAN NOT NULL DEFAULT true,
  set_by           UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (seller_id, courier_id, weight_slab_kg)
);
CREATE INDEX IF NOT EXISTS idx_seller_rates_lookup ON seller_rates(seller_id, courier_id, weight_slab_kg);

-- Seed a default 1 kg slab per courier so orders can be priced out of the box
INSERT INTO base_rates (courier_id, weight_slab_kg, fwd_rate, addl_rate, cod_charge_fixed, cod_charge_pct)
SELECT id, 1.000, CASE code
    WHEN 'delhivery' THEN 60 WHEN 'bluedart' THEN 125 WHEN 'dtdc' THEN 82
    WHEN 'ekart' THEN 65 WHEN 'shadowfax' THEN 70 WHEN 'xpressbees' THEN 78
    WHEN 'ecomexpress' THEN 64 WHEN 'amazon_shipping' THEN 90
    WHEN 'gati' THEN 58 WHEN 'india_post' THEN 35 WHEN 'dlh' THEN 68
    ELSE 70 END,
  9, 15, 1.5
FROM couriers
ON CONFLICT (courier_id, weight_slab_kg) DO NOTHING;

INSERT INTO global_rates (courier_id, weight_slab_kg, fwd_rate, addl_rate, cod_charge_fixed, cod_charge_pct)
SELECT courier_id, weight_slab_kg, fwd_rate + 5, addl_rate, cod_charge_fixed, cod_charge_pct
FROM base_rates
ON CONFLICT (courier_id, weight_slab_kg) DO NOTHING;

CREATE TABLE IF NOT EXISTS pincode_master (
  pincode VARCHAR(10) PRIMARY KEY,
  city VARCHAR(100),
  state VARCHAR(100),
  zone VARCHAR(5) DEFAULT 'C',
  is_active BOOLEAN DEFAULT true
);
INSERT INTO pincode_master (pincode, city, state, zone) VALUES
  ('394230','Surat','Gujarat','A'), ('400013','Mumbai','Maharashtra','A'),
  ('411001','Pune','Maharashtra','A'), ('560001','Bengaluru','Karnataka','B'),
  ('110001','Delhi','Delhi','B'), ('600001','Chennai','Tamil Nadu','B'),
  ('500001','Hyderabad','Telangana','B'), ('700001','Kolkata','West Bengal','C')
ON CONFLICT (pincode) DO NOTHING;

CREATE TABLE IF NOT EXISTS courier_serviceability (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  courier_id UUID REFERENCES couriers(id) ON DELETE CASCADE,
  pincode VARCHAR(10) NOT NULL,
  supports_delivery BOOLEAN DEFAULT true,
  supports_cod BOOLEAN DEFAULT true,
  UNIQUE(courier_id, pincode)
);
-- Seed: every active courier services every seed pincode (mock-friendly default)
INSERT INTO courier_serviceability (courier_id, pincode)
SELECT c.id, p.pincode FROM couriers c CROSS JOIN pincode_master p
ON CONFLICT (courier_id, pincode) DO NOTHING;

-- ── ORDERS ─────────────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS mozopost_order_seq START 1;

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE,
  mozopost_order_id VARCHAR(30) UNIQUE,
  seller_order_id VARCHAR(255),
  status order_status DEFAULT 'unprocessed',
  payment_mode payment_mode NOT NULL DEFAULT 'prepaid',

  consignee_name VARCHAR(255) NOT NULL,
  consignee_phone VARCHAR(20) NOT NULL,
  consignee_email VARCHAR(255),
  consignee_address1 TEXT NOT NULL,
  consignee_address2 TEXT,
  consignee_city VARCHAR(100) NOT NULL,
  consignee_state VARCHAR(100) NOT NULL,
  consignee_pincode VARCHAR(10) NOT NULL,

  warehouse_id UUID REFERENCES warehouses(id),

  dead_weight_kg DECIMAL(8,3) NOT NULL,
  length_cm DECIMAL(8,2), width_cm DECIMAL(8,2), height_cm DECIMAL(8,2),
  volumetric_weight_kg DECIMAL(8,3),
  billed_weight_kg DECIMAL(8,3),
  declared_value DECIMAL(12,2) DEFAULT 0,
  num_pieces INT DEFAULT 1,
  item_description TEXT,

  courier_id UUID REFERENCES couriers(id),
  awb_number VARCHAR(100),
  auto_allocated BOOLEAN DEFAULT true,

  base_freight DECIMAL(10,2) DEFAULT 0,
  cod_charge DECIMAL(10,2) DEFAULT 0,
  margin_applied DECIMAL(10,2) DEFAULT 0,
  total_freight DECIMAL(10,2) DEFAULT 0,
  gst_pct NUMERIC(5,2) DEFAULT 0,
  total_freight_with_gst NUMERIC(10,2) DEFAULT 0,
  cod_amount DECIMAL(12,2) DEFAULT 0,

  label_url TEXT,

  -- Fraud engine results (computed at creation time)
  fraud_score INT,
  fraud_flags JSONB DEFAULT '[]',

  last_tracking_status VARCHAR(100),
  last_tracking_at TIMESTAMPTZ,
  rto_initiated_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,

  channel VARCHAR(50) DEFAULT 'dashboard',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_orders_seller ON orders(seller_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_awb ON orders(awb_number);
CREATE INDEX IF NOT EXISTS idx_orders_moz_id ON orders(mozopost_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);

CREATE OR REPLACE FUNCTION generate_mozopost_order_id() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.mozopost_order_id IS NULL THEN
    NEW.mozopost_order_id := 'MP' || TO_CHAR(NOW(),'YYMM') || LPAD(nextval('mozopost_order_seq')::TEXT, 6, '0');
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_order_id ON orders;
CREATE TRIGGER trg_order_id BEFORE INSERT ON orders FOR EACH ROW EXECUTE FUNCTION generate_mozopost_order_id();

CREATE TABLE IF NOT EXISTS tracking_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  status order_status,
  location VARCHAR(255),
  description TEXT,
  event_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source VARCHAR(50) DEFAULT 'mock',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_te_order ON tracking_events(order_id);

CREATE TABLE IF NOT EXISTS ndr_records (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID REFERENCES orders(id) ON DELETE CASCADE,
  attempt_number INT DEFAULT 1,
  ndr_reason ndr_reason NOT NULL,
  ndr_at TIMESTAMPTZ DEFAULT NOW(),
  action_taken ndr_action,
  action_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ndr_order ON ndr_records(order_id);

CREATE TABLE IF NOT EXISTS pickup_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE,
  warehouse_id UUID REFERENCES warehouses(id),
  courier_id UUID REFERENCES couriers(id),
  pickup_date DATE NOT NULL,
  expected_package_count INT DEFAULT 1,
  status pickup_status DEFAULT 'scheduled',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ── WALLET ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS wallets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID UNIQUE REFERENCES sellers(id) ON DELETE CASCADE,
  balance DECIMAL(15,2) DEFAULT 0,
  low_balance_alert_threshold DECIMAL(10,2) DEFAULT 500,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  wallet_id UUID REFERENCES wallets(id) ON DELETE CASCADE,
  type wallet_txn_type NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  balance_before DECIMAL(15,2) NOT NULL,
  balance_after DECIMAL(15,2) NOT NULL,
  order_id UUID REFERENCES orders(id),
  description TEXT NOT NULL,
  payment_gateway_txn_id VARCHAR(255),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wt_wallet ON wallet_transactions(wallet_id);
CREATE INDEX IF NOT EXISTS idx_wt_created ON wallet_transactions(created_at DESC);

-- ── COD ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cod_remittances (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE,
  total_orders INT DEFAULT 0,
  total_cod_amount DECIMAL(15,2) DEFAULT 0,
  net_amount DECIMAL(15,2) DEFAULT 0,
  payment_cycle VARCHAR(20) DEFAULT 'D2',
  due_date DATE,
  status cod_settlement_status DEFAULT 'pending',
  utr_number VARCHAR(100),
  payment_mode VARCHAR(50),
  bank_reference VARCHAR(100),
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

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

-- ── TICKETS ────────────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS ticket_seq START 1;
CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ticket_number VARCHAR(30) UNIQUE,
  seller_id UUID REFERENCES sellers(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id),
  type VARCHAR(50) NOT NULL,
  subject VARCHAR(500) NOT NULL,
  description TEXT,
  priority ticket_priority DEFAULT 'medium',
  status ticket_status DEFAULT 'open',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE OR REPLACE FUNCTION generate_ticket_number() RETURNS TRIGGER AS $$
BEGIN
  NEW.ticket_number := 'TKT-' || TO_CHAR(NOW(),'YYYY') || '-' || LPAD(nextval('ticket_seq')::TEXT, 5, '0');
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_ticket_number ON tickets;
CREATE TRIGGER trg_ticket_number BEFORE INSERT ON tickets FOR EACH ROW EXECUTE FUNCTION generate_ticket_number();

-- ── NOTIFICATIONS ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  type VARCHAR(50),
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);

-- ── ADMIN ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS admin_impersonation_logs (
  id SERIAL PRIMARY KEY,
  admin_email VARCHAR(255) NOT NULL,
  admin_user_id UUID NOT NULL,
  seller_id UUID NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
-- ── AUDIT LOG ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id),
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50),
  entity_id UUID,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

-- ── GLOBAL SETTINGS ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS global_settings (
  key VARCHAR(100) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
INSERT INTO global_settings (key, value) VALUES
  ('default_payment_cycle','"D2"'), ('wallet_minimum_balance','0'),
  ('low_balance_alert','500'), ('gst_rate','18'), ('max_bulk_upload_rows','500')
ON CONFLICT (key) DO NOTHING;

-- Auto-update updated_at on orders/wallets/sellers/users
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$ LANGUAGE plpgsql;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','sellers','orders','wallets','courier_credentials','tickets']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_touch_%s ON %s', t, t);
    EXECUTE format('CREATE TRIGGER trg_touch_%s BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t, t);
  END LOOP;
END $$;
-- ---------------------------------------------------------------------------
-- Bulk Upload Jobs Queue
--
-- This table acts as both the job queue and the progress/result store.
-- The worker uses SELECT FOR UPDATE SKIP LOCKED to safely claim the next
-- queued job without a Redis dependency. Multiple worker instances (e.g.
-- PM2 cluster) can run concurrently — each will claim a different row.
--
-- Why JSONB for payload + results?
--   The payload (validated order rows) lives here for the duration of the
--   job. Once the job is done it can be discarded (the orders are in the
--   orders table). Results grow one row at a time as the worker processes
--   each order, so the frontend can show live per-order progress.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bulk_upload_jobs (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id     UUID        NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,

  -- Lifecycle: queued → processing → done | failed
  status        TEXT        NOT NULL DEFAULT 'queued'
                            CHECK (status IN ('queued','processing','done','failed')),

  -- Counts updated incrementally by the worker
  total         INT         NOT NULL DEFAULT 0,
  processed     INT         NOT NULL DEFAULT 0,
  success_count INT         NOT NULL DEFAULT 0,
  skip_count    INT         NOT NULL DEFAULT 0,
  fail_count    INT         NOT NULL DEFAULT 0,

  on_duplicate  TEXT        NOT NULL DEFAULT 'skip'
                            CHECK (on_duplicate IN ('skip','allow')),

  -- Full validated order payload stored so the worker doesn't need the
  -- original HTTP request. Cleared after the job completes to save space.
  payload       JSONB       NOT NULL DEFAULT '[]',

  -- Per-order results array — worker appends as it goes so the frontend
  -- can poll progress in real time. { index, success, error?, duplicate? }
  results       JSONB       NOT NULL DEFAULT '[]',

  -- Top-level error message if the whole job fails (rare).
  error         TEXT,

  -- Which server instance/process claimed this job. Helps with debugging.
  worker_id     TEXT,

  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- When the worker started processing this job. Used for stuck-job detection.
  started_at    TIMESTAMPTZ
);

-- Seller can look up their own jobs quickly
CREATE INDEX IF NOT EXISTS idx_bulk_upload_jobs_seller
  ON bulk_upload_jobs(seller_id, created_at DESC);

-- Worker polls this index to find the next job to claim
CREATE INDEX IF NOT EXISTS idx_bulk_upload_jobs_queued
  ON bulk_upload_jobs(status, created_at ASC)
  WHERE status = 'queued';

CREATE TABLE IF NOT EXISTS payment_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(50) UNIQUE NOT NULL,
  display_name VARCHAR(100) NOT NULL,
  charge_pct NUMERIC(5,2) DEFAULT 0.00,
  settlement_days INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
