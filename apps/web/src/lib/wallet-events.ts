/**
 * Cross-screen signal that the wallet balance changed.
 *
 * The balance is shown in the seller layout's header pill on every page, but the
 * layout only fetched it once on mount — so after shipping orders (or a refund,
 * or a recharge) the pill kept showing the old, higher number while the real
 * balance had dropped. The seller then made decisions off a stale figure.
 *
 * Anything that moves money calls `notifyWalletChanged()`; the layout listens
 * and refetches. Deliberately an event rather than a store: the layout and these
 * screens live in different React trees, and this matches the existing
 * `openWalletModal` bridge already used for the recharge modal.
 */
export const WALLET_CHANGED_EVENT = 'walletBalanceChanged';

/** Call after any action that debits, credits or refunds the wallet. */
export function notifyWalletChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(WALLET_CHANGED_EVENT));
}

/** Subscribe to balance changes. Returns an unsubscribe function. */
export function onWalletChanged(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(WALLET_CHANGED_EVENT, handler);
  return () => window.removeEventListener(WALLET_CHANGED_EVENT, handler);
}
