-- ════════════════════════════════════════════════════════════
-- 034 — Restore the postpaid credit facility module
--
-- Migration 031 removed the whole credit system on a misreading of the ask —
-- the actual request was only to drop the "Billing Cycle" field from the
-- Admin → Credit Mgmt → "Assign / Update Credit Facility" form (that part was
-- already done correctly, earlier, in migration 027, which dropped
-- `credit_facilities.billing_cycle`). This migration restores everything else
-- 031 took out, WITHOUT bringing billing_cycle back — so the original ask
-- stays satisfied.
--
-- Shape matches what existed just before 031, minus billing_cycle:
--   credit_status enum          active | frozen | suspended | removed
--   credit_facilities           one row per seller, the limit + risk controls
--   credit_transactions         ledger of limit-side movements (assign, cod-recovery)
--   wallets.credit_outstanding  how much of the limit is currently drawn
--   sellers.credit_limit        mirrored onto the seller row for list views
--   cod_remittances.credit_used display-only column the COD page reads
--   wallet_txn_type             + credit_utilized / credit_repaid / credit_cod_recovered
--   credit_utilization_summary  admin dashboard view
--
-- Booking now draws on credit through `wallet/ledger.ts`'s
-- `debitWalletOrCredit`, which locks BOTH the wallet row and the credit
-- facility row with `FOR UPDATE` before checking or writing anything. The
-- pre-031 code read the balance outside a lock and wrote it back as an
-- absolute value — the same double-spend shape fixed for plain wallet debits
-- in migration 033 — so this restore does not reintroduce it.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

DO $$ BEGIN
  CREATE TYPE credit_status AS ENUM ('active', 'frozen', 'suspended', 'removed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS credit_facilities (
  id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id            UUID NOT NULL UNIQUE REFERENCES sellers(id) ON DELETE CASCADE,
  credit_limit         DECIMAL(12,2) NOT NULL DEFAULT 0,
  status               credit_status NOT NULL DEFAULT 'active',
  auto_block_at_limit  BOOLEAN DEFAULT true,
  alert_threshold_pct  INTEGER DEFAULT 80,
  assigned_by          UUID REFERENCES users(id),
  assigned_at          TIMESTAMPTZ DEFAULT NOW(),
  created_at           TIMESTAMPTZ DEFAULT NOW(),
  updated_at           TIMESTAMPTZ DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_touch_credit_facilities ON credit_facilities;
CREATE TRIGGER trg_touch_credit_facilities
  BEFORE UPDATE ON credit_facilities
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE IF NOT EXISTS credit_transactions (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  credit_facility_id  UUID NOT NULL REFERENCES credit_facilities(id) ON DELETE CASCADE,
  seller_id           UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  order_id            UUID REFERENCES orders(id),
  type                VARCHAR(30) NOT NULL,
  amount              DECIMAL(12,2) NOT NULL,
  outstanding_before  DECIMAL(12,2) NOT NULL,
  outstanding_after   DECIMAL(12,2) NOT NULL,
  description         TEXT NOT NULL,
  created_at          TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ct_facility ON credit_transactions(credit_facility_id);
CREATE INDEX IF NOT EXISTS idx_ct_seller   ON credit_transactions(seller_id);

ALTER TABLE wallets ADD COLUMN IF NOT EXISTS credit_outstanding DECIMAL(12,2) DEFAULT 0;
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS credit_limit DECIMAL(10,2) DEFAULT 0;
ALTER TABLE cod_remittances ADD COLUMN IF NOT EXISTS credit_used NUMERIC(10,2) DEFAULT 0;

-- Rebuild wallet_txn_type with the three credit-facility values back in.
-- Guarded so a re-run (values already present) is a no-op.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
     WHERE t.typname = 'wallet_txn_type' AND e.enumlabel = 'credit_utilized'
  ) THEN
    ALTER TYPE wallet_txn_type RENAME TO wallet_txn_type_old;

    CREATE TYPE wallet_txn_type AS ENUM (
      'credit',                -- wallet recharge (Razorpay / manual)
      'debit',                 -- freight and other charges
      'adjustment',            -- manual correction by an admin
      'refund',                -- booking cancelled or failed
      'cod_settlement',        -- COD remittance released to the seller
      'credit_utilized',       -- freight paid from the credit facility, not the wallet
      'credit_repaid',         -- seller pays down outstanding credit directly
      'credit_cod_recovered'   -- COD settlement used to clear outstanding credit
    );

    ALTER TABLE wallet_transactions
      ALTER COLUMN type TYPE wallet_txn_type
      USING type::text::wallet_txn_type;

    DROP TYPE wallet_txn_type_old;
  END IF;
END $$;

CREATE OR REPLACE VIEW credit_utilization_summary AS
SELECT cf.id,
       s.business_name,
       u.email,
       cf.credit_limit,
       cf.status,
       w.balance AS wallet_balance,
       w.credit_outstanding,
       cf.credit_limit - w.credit_outstanding AS available_credit,
       CASE WHEN cf.credit_limit > 0::numeric
            THEN round(w.credit_outstanding / cf.credit_limit * 100::numeric, 2)
            ELSE 0::numeric END AS utilization_pct,
       CASE WHEN w.credit_outstanding >= cf.credit_limit THEN 'exhausted'::text
            WHEN cf.credit_limit > 0::numeric
                 AND (w.credit_outstanding / cf.credit_limit) >= 0.8 THEN 'near_limit'::text
            ELSE 'ok'::text END AS risk_band,
       cf.auto_block_at_limit,
       cf.alert_threshold_pct
  FROM credit_facilities cf
  JOIN sellers  s ON s.id = cf.seller_id
  JOIN users    u ON u.id = s.user_id
  JOIN wallets  w ON w.seller_id = cf.seller_id;
