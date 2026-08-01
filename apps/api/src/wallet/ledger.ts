/**
 * The only safe way to move money in or out of a seller wallet.
 *
 * WHY THIS EXISTS
 * ---------------
 * Twelve places used to do their own version of:
 *
 *     const { balance } = await query(`SELECT balance FROM wallets ...`);   // no lock
 *     const after = balance - charge;                                       // in JS
 *     await client.query(`UPDATE wallets SET balance = $1 ...`, [after]);    // absolute write
 *
 * Under Postgres READ COMMITTED that is a textbook lost update. Two bookings
 * that overlap both read the same balance, both compute the same "after", and
 * the second write silently overwrites the first. Measured on this codebase:
 * a ₹1000 wallet shipped 10 orders of ₹100 and was debited ₹200 — the seller
 * got ₹800 of freight for free. Nothing in the code prevented it, because the
 * balance was read outside the transaction and written as an absolute value.
 *
 * HOW THIS FIXES IT
 * -----------------
 *   1. `SELECT ... FOR UPDATE` takes a row lock on the wallet. A second caller
 *      blocks on that lock until the first commits, so it reads the *new*
 *      balance rather than the stale one.
 *   2. The write is relative (`balance = balance + $delta`), not absolute, so
 *      even an unexpected interleaving cannot erase another transaction's work.
 *   3. The sufficiency check happens after the lock is held, inside the same
 *      transaction as the debit — so "can I afford it" and "take the money"
 *      can no longer be separated by another request.
 *
 * Callers MUST pass the `client` from an open `withTransaction`, otherwise the
 * lock is released the moment this function returns and buys nothing.
 */

import type { PoolClient } from 'pg';

export type WalletTxnType =
  | 'credit'
  | 'debit'
  | 'adjustment'
  | 'refund'
  | 'cod_settlement';

export interface WalletMovement {
  /** Positive rupees. Direction comes from the function you call. */
  amount: number;
  type: WalletTxnType;
  description: string;
  orderId?: string | null;
  /** Razorpay payment id — makes a credit idempotent. */
  gatewayTxnId?: string | null;
}

export interface WalletMovementResult {
  walletId: string;
  before: number;
  after: number;
  /** True when a credit was skipped because its gateway txn was already applied. */
  duplicate?: boolean;
}

/** Thrown when a debit would take the wallet below zero. */
export class InsufficientBalanceError extends Error {
  constructor(
    readonly required: number,
    readonly available: number,
  ) {
    super(`Needs ₹${required.toFixed(2)}, wallet has ₹${available.toFixed(2)}.`);
    this.name = 'InsufficientBalanceError';
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Locks the seller's wallet row for the rest of the transaction.
 * Returns null when the seller has no wallet.
 */
async function lockWallet(
  client: PoolClient,
  sellerId: string,
): Promise<{ id: string; balance: number } | null> {
  const res = await client.query<{ id: string; balance: string }>(
    `SELECT id, balance FROM wallets WHERE seller_id = $1 FOR UPDATE`,
    [sellerId],
  );
  if (!res.rows.length) return null;
  return { id: res.rows[0].id, balance: parseFloat(res.rows[0].balance) };
}

async function move(
  client: PoolClient,
  sellerId: string,
  delta: number,
  m: WalletMovement,
): Promise<WalletMovementResult> {
  const wallet = await lockWallet(client, sellerId);
  if (!wallet) throw new Error('Wallet not found for this account.');

  const amount = round2(m.amount);
  if (delta < 0 && wallet.balance < amount) {
    throw new InsufficientBalanceError(amount, wallet.balance);
  }

  // Relative write — never `SET balance = <value computed in JS>`.
  const updated = await client.query<{ balance: string }>(
    `UPDATE wallets SET balance = balance + $1, updated_at = NOW()
      WHERE id = $2 RETURNING balance`,
    [round2(delta), wallet.id],
  );
  const after = parseFloat(updated.rows[0].balance);

  await client.query(
    `INSERT INTO wallet_transactions
       (wallet_id, type, amount, balance_before, balance_after, order_id, description, payment_gateway_txn_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      wallet.id,
      m.type,
      amount,
      wallet.balance,
      after,
      m.orderId ?? null,
      m.description,
      m.gatewayTxnId ?? null,
    ],
  );

  return { walletId: wallet.id, before: wallet.balance, after };
}

/**
 * Takes money out. Throws `InsufficientBalanceError` if the locked balance
 * cannot cover it — catch that to report the order as unshipped.
 */
export function debitWallet(
  client: PoolClient,
  sellerId: string,
  m: WalletMovement,
): Promise<WalletMovementResult> {
  return move(client, sellerId, -Math.abs(m.amount), m);
}

/** Puts money in — recharge, refund, COD release, admin adjustment. */
export function creditWallet(
  client: PoolClient,
  sellerId: string,
  m: WalletMovement,
): Promise<WalletMovementResult> {
  return move(client, sellerId, Math.abs(m.amount), m);
}

/**
 * Credit that must happen at most once for a given gateway payment.
 *
 * The wallet row is locked first, so two concurrent callers (the browser's
 * /verify call and Razorpay's webhook for the same payment) serialise here
 * instead of both seeing "no existing row" and crediting twice. A UNIQUE index
 * on `payment_gateway_txn_id` backs this up at the database level.
 */
export async function creditWalletOnce(
  client: PoolClient,
  sellerId: string,
  m: WalletMovement & { gatewayTxnId: string },
): Promise<WalletMovementResult> {
  const wallet = await lockWallet(client, sellerId);
  if (!wallet) throw new Error('Wallet not found for this account.');

  const seen = await client.query(
    `SELECT 1 FROM wallet_transactions WHERE payment_gateway_txn_id = $1`,
    [m.gatewayTxnId],
  );
  if (seen.rowCount) {
    return { walletId: wallet.id, before: wallet.balance, after: wallet.balance, duplicate: true };
  }

  return move(client, sellerId, Math.abs(m.amount), m);
}
