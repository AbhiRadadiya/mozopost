-- ════════════════════════════════════════════════════════════
-- 019 — Base / Global / Seller rate tables
--
-- Replaces the old single `rate_cards` table (+ `margin_settings`) with a
-- three-tier model:
--
--   base_rates    floor / cost price   — Super Admin only. A seller rate can
--                                        never be set below this.
--   global_rates  default sell price   — Super Admin manages, Master Admin
--                                        reads, new sellers are charged this.
--   seller_rates  per-seller override  — set by sales exec during KYC
--                                        "Onboard & Approve". Wins over global.
--
-- Pricing shape (all three tables identical):
--   one row per (courier, weight_slab_kg)
--   fwd_rate   → freight for that slab
--   addl_rate  → per additional 0.50 kg, only used above the largest slab
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── BASE RATES (floor / cost) ─────────────────────────────────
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

-- ── GLOBAL RATES (default sell price) ─────────────────────────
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

-- ── SELLER RATES (per-seller override, set at KYC) ────────────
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

-- ── GST setting (used by seller-facing "Include GST" toggle) ──
INSERT INTO global_settings (key, value) VALUES ('gst_rate', '18'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ════════════════════════════════════════════════════════════
-- ONE-TIME DATA MIGRATION from the legacy rate_cards table.
-- Only runs while rate_cards still exists (i.e. the first time this
-- migration is applied). Old shape → new shape:
--   base_rate              → fwd_rate            (slab 1.00 kg)
--   additional_rate_per_kg → addl_rate / 2       (was per kg, now per 0.50 kg)
--   global margin (fixed)  → added on top for global_rates
-- ════════════════════════════════════════════════════════════
DO $$
DECLARE
  v_margin NUMERIC := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables
                 WHERE table_schema = 'public' AND table_name = 'rate_cards') THEN
    RAISE NOTICE '019: rate_cards absent — skipping data migration';
    RETURN;
  END IF;

  -- Legacy platform-wide margin (seller_id IS NULL AND courier_id IS NULL)
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = 'margin_settings') THEN
    SELECT COALESCE(MAX(CASE WHEN margin_type = 'fixed' THEN margin_value ELSE 0 END), 0)
      INTO v_margin
      FROM margin_settings
     WHERE seller_id IS NULL AND courier_id IS NULL AND is_active = true;
  END IF;

  -- 1. Platform rate cards (seller_id IS NULL) → base_rates
  INSERT INTO base_rates (courier_id, weight_slab_kg, fwd_rate, addl_rate,
                          cod_charge_fixed, cod_charge_pct, is_active)
  SELECT DISTINCT ON (rc.courier_id)
         rc.courier_id, 1.000,
         rc.base_rate,
         ROUND(COALESCE(rc.additional_rate_per_kg, 0) / 2, 2),
         COALESCE(rc.cod_charge_fixed, 0),
         COALESCE(rc.cod_charge_pct, 0),
         true
    FROM rate_cards rc
   WHERE rc.seller_id IS NULL AND rc.is_active = true
   ORDER BY rc.courier_id, rc.base_rate ASC
  ON CONFLICT (courier_id, weight_slab_kg) DO NOTHING;

  -- 2. Platform rate cards + legacy margin → global_rates
  INSERT INTO global_rates (courier_id, weight_slab_kg, fwd_rate, addl_rate,
                            cod_charge_fixed, cod_charge_pct, is_active)
  SELECT DISTINCT ON (rc.courier_id)
         rc.courier_id, 1.000,
         rc.base_rate + v_margin,
         ROUND(COALESCE(rc.additional_rate_per_kg, 0) / 2, 2),
         COALESCE(rc.cod_charge_fixed, 0),
         COALESCE(rc.cod_charge_pct, 0),
         true
    FROM rate_cards rc
   WHERE rc.seller_id IS NULL AND rc.is_active = true
   ORDER BY rc.courier_id, rc.base_rate ASC
  ON CONFLICT (courier_id, weight_slab_kg) DO NOTHING;

  -- 3. Seller-specific rate cards → seller_rates
  INSERT INTO seller_rates (seller_id, courier_id, weight_slab_kg, fwd_rate, addl_rate,
                            cod_charge_fixed, cod_charge_pct, is_active)
  SELECT DISTINCT ON (rc.seller_id, rc.courier_id)
         rc.seller_id, rc.courier_id, 1.000,
         rc.base_rate,
         ROUND(COALESCE(rc.additional_rate_per_kg, 0) / 2, 2),
         COALESCE(rc.cod_charge_fixed, 0),
         COALESCE(rc.cod_charge_pct, 0),
         true
    FROM rate_cards rc
   WHERE rc.seller_id IS NOT NULL AND rc.is_active = true
   ORDER BY rc.seller_id, rc.courier_id, rc.base_rate ASC
  ON CONFLICT (seller_id, courier_id, weight_slab_kg) DO NOTHING;

  RAISE NOTICE '019: migrated rate_cards → base_rates/global_rates/seller_rates (margin applied: %)', v_margin;
END$$;

-- A courier with no rate rows is simply skipped during auto-allocation
-- (calculateRate returns null), which is the correct behaviour — do NOT seed
-- ₹0 placeholder rows, they would only block "Add New" in Super Admin.
--
-- Clean up ₹0 inactive placeholders if an earlier revision of this migration
-- created them.
DELETE FROM base_rates
 WHERE is_active = false AND fwd_rate = 0 AND addl_rate = 0
   AND cod_charge_fixed = 0 AND cod_charge_pct = 0;
DELETE FROM global_rates
 WHERE is_active = false AND fwd_rate = 0 AND addl_rate = 0
   AND cod_charge_fixed = 0 AND cod_charge_pct = 0;

-- ── Retire the legacy tables ──────────────────────────────────
DROP TABLE IF EXISTS rate_cards      CASCADE;
DROP TABLE IF EXISTS margin_settings CASCADE;
DROP TYPE  IF EXISTS margin_type;
