-- ════════════════════════════════════════════════════════════
-- 033 — One wallet credit per gateway payment
--
-- `creditWalletOnce` locks the wallet row before checking whether a Razorpay
-- payment was already applied, which serialises the browser's /verify call
-- against Razorpay's webhook for the same payment. This index is the backstop:
-- even if a future code path forgets the lock, the database refuses the second
-- credit instead of silently doubling the seller's balance.
--
-- Partial index — most rows (freight debits, refunds, adjustments) carry no
-- gateway id and must not collide with each other on NULL.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_txn_gateway_id
  ON wallet_transactions (payment_gateway_txn_id)
  WHERE payment_gateway_txn_id IS NOT NULL;
