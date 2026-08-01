-- ════════════════════════════════════════════════════════════
-- 031 — Remove the postpaid credit system entirely
--
-- Mozopost is prepaid: a seller recharges the wallet and ships until the balance
-- runs out. The credit facility layer sat alongside that and let a booking spend
-- past a zero balance, tracked on `wallets.credit_outstanding`.
--
-- It goes away completely — table, ledger, columns, enum values and UI. What it
-- actually cost while it existed:
--
--   * `orders/services.ts` wrote wallet_transactions with type 'credit_refunded',
--     which was never a member of `wallet_txn_type`. Every credit-funded booking
--     that failed at the courier API therefore aborted its own refund
--     transaction: the seller kept the debt, the order stayed 'booked' with no
--     AWB, and nothing was refunded.
--   * `credit_utilized` rows recorded the FULL charge as `amount` while
--     balance_before/after moved only by the wallet's share, so the ledger could
--     not be reconciled, and invoices (which filter on type='debit') silently
--     omitted every credit-funded shipment.
--   * Riya Fashion was left holding ₹2400 of `credit_outstanding` against a
--     ₹0 limit on a 'removed' facility — a debt she could never clear.
--
-- Dropping the tables discards those stuck balances, which is the intended
-- outcome. Booking now stops at a zero wallet instead of running up invisible
-- debt.
--
-- `wallet_txn_type` keeps its 'credit' value — that is a wallet RECHARGE, not a
-- credit facility, and live rows depend on it. Only the three facility-specific
-- values go. Postgres cannot drop an enum value, so the type is rebuilt; this is
-- safe because no row uses any of the three (verified before writing this).
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

-- 1. View depends on credit_facilities.
DROP VIEW IF EXISTS credit_utilization_summary;

-- 2. Ledger first (FK to facilities), then the facilities themselves.
DROP TABLE IF EXISTS credit_transactions;
DROP TABLE IF EXISTS credit_facilities;
DROP TYPE  IF EXISTS credit_status;

-- 3. Per-seller / per-wallet remnants.
ALTER TABLE wallets DROP COLUMN IF EXISTS credit_outstanding;
ALTER TABLE sellers DROP COLUMN IF EXISTS credit_limit;

-- 4. COD remittances no longer net off a credit balance. `ALTER TABLE IF EXISTS`
--    because this table is created by a later migration on some installs.
ALTER TABLE IF EXISTS cod_remittances DROP COLUMN IF EXISTS credit_used;

-- 5. Rebuild wallet_txn_type without the facility-only values.
--    Guarded so a re-run (when the values are already gone) is a no-op.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
     WHERE t.typname = 'wallet_txn_type'
       AND e.enumlabel IN ('credit_utilized', 'credit_repaid', 'credit_cod_recovered')
  ) THEN
    ALTER TYPE wallet_txn_type RENAME TO wallet_txn_type_old;

    CREATE TYPE wallet_txn_type AS ENUM (
      'credit',          -- wallet recharge (Razorpay / manual)
      'debit',           -- freight and other charges
      'adjustment',      -- manual correction by an admin
      'refund',          -- booking cancelled or failed
      'cod_settlement'   -- COD remittance released to the seller
    );

    ALTER TABLE wallet_transactions
      ALTER COLUMN type TYPE wallet_txn_type
      USING type::text::wallet_txn_type;

    DROP TYPE wallet_txn_type_old;
  END IF;
END $$;
