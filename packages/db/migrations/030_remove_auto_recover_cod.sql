-- ════════════════════════════════════════════════════════════
-- 030 — Remove sellers.auto_recover_cod ("Auto-recover from COD / Net-Off")
--
-- This was a per-seller toggle in KYC → Onboard & Approve, meant to decide
-- whether a COD remittance should first pay off wallet dues before the balance
-- was released to the merchant.
--
-- Nothing ever read it. The column was written by the KYC handler and shown as a
-- toggle in the modal, but no settlement or recovery code branched on it — the
-- Admin → COD page's "Net-Off" controls are platform-wide display and are not
-- wired to this column either. A switch that looks meaningful to a sales exec
-- and changes nothing is worse than no switch, so it goes.
--
-- No view or constraint depends on it (checked), so this is a plain drop.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

ALTER TABLE sellers DROP COLUMN IF EXISTS auto_recover_cod;
