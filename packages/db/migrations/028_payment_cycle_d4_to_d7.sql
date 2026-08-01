-- ════════════════════════════════════════════════════════════
-- 028 — Settlement cycles extended to D+1 … D+7, then Weekly
--
-- Sales needs the full daily range, not just D+1/D+2/D+3. The accepted set
-- becomes:
--
--   D1, D2, D3, D4, D5, D6, D7, weekly        (+ 'custom', legacy only)
--
-- `sellers.payment_cycle` is a VARCHAR on existing databases, so it accepts the
-- new codes with no change. `cod_remittances.payment_cycle` is the enum type
-- `payment_cycle`, which has to learn the new values or any remittance row
-- carrying a D+4…D+7 seller would fail to insert.
--
-- The new values go in BEFORE 'weekly' so `ORDER BY payment_cycle` still reads
-- D+1 → D+7 → Weekly instead of putting D4 at the end.
--
-- ALTER TYPE ... ADD VALUE is transaction-safe here (PG 12+) because this file
-- only *declares* the values — nothing casts a literal to the new values in the
-- same transaction.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

ALTER TYPE payment_cycle ADD VALUE IF NOT EXISTS 'D4' BEFORE 'weekly';
ALTER TYPE payment_cycle ADD VALUE IF NOT EXISTS 'D5' BEFORE 'weekly';
ALTER TYPE payment_cycle ADD VALUE IF NOT EXISTS 'D6' BEFORE 'weekly';
ALTER TYPE payment_cycle ADD VALUE IF NOT EXISTS 'D7' BEFORE 'weekly';

-- A stale CHECK from migration 020 would reject the new codes. 021 already
-- drops it; repeat here so a database that skipped 021 is not left broken.
ALTER TABLE sellers DROP CONSTRAINT IF EXISTS sellers_payment_cycle_check;
