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
  | 'cod_settlement'
  | 'credit_utilized'
  | 'credit_repaid'
  | 'credit_cod_recovered';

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
): Promise<{ id: string; balance: number; creditOutstanding: number } | null> {
  const res = await client.query<{ id: string; balance: string; credit_outstanding: string | null }>(
    `SELECT id, balance, COALESCE(credit_outstanding, 0) AS credit_outstanding
       FROM wallets WHERE seller_id = $1 FOR UPDATE`,
    [sellerId],
  );
  if (!res.rows.length) return null;
  return {
    id: res.rows[0].id,
    balance: parseFloat(res.rows[0].balance),
    creditOutstanding: parseFloat(res.rows[0].credit_outstanding ?? '0'),
  };
}

/**
 * Locks the seller's ACTIVE credit facility, if they have one. Always called
 * after `lockWallet` in this file — every function that needs both locks
 * takes them in that same order, so two callers can never deadlock on each
 * other by locking wallets and credit_facilities in opposite order.
 */
async function lockActiveCreditFacility(
  client: PoolClient,
  sellerId: string,
): Promise<{ id: string; creditLimit: number } | null> {
  const res = await client.query<{ id: string; credit_limit: string; status: string }>(
    `SELECT id, credit_limit, status FROM credit_facilities WHERE seller_id = $1 FOR UPDATE`,
    [sellerId],
  );
  if (!res.rows.length || res.rows[0].status !== 'active') return null;
  return { id: res.rows[0].id, creditLimit: parseFloat(res.rows[0].credit_limit) };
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

/* ══════════════════════════════════════════════════════════════
   POSTPAID CREDIT FACILITY
   ══════════════════════════════════════════════════════════════
   A seller can be given a credit limit (Admin → Credit Mgmt) that tops up
   their wallet balance: booking spends the wallet first, then draws on the
   limit once the balance runs out. `wallets.credit_outstanding` tracks how
   much of the limit is currently drawn.

   Every function below locks the wallet row AND the credit_facilities row
   (in that order, `FOR UPDATE`) before reading or writing either — the
   pre-restore version of this code read both outside a lock and wrote them
   back as absolute values, which is the exact double-spend shape fixed for
   plain wallet debits elsewhere in this file.
   ══════════════════════════════════════════════════════════════ */

export interface CreditAwareResult extends WalletMovementResult {
  /** How much of the amount was drawn from the wallet balance vs the credit limit. */
  walletPortion: number;
  creditPortion: number;
}

/**
 * Charges an order. Spends the wallet balance first; whatever is left draws on
 * the seller's active credit facility, up to `credit_limit - credit_outstanding`.
 * Throws `InsufficientBalanceError` if the combined room can't cover it.
 *
 * Two ledger rows are written when credit is used, each amount matching what it
 * actually moved: a 'debit' row for the wallet's share (cash balance changes),
 * and a 'credit_utilized' row for the credit share (only `credit_outstanding`
 * changes — the wallet balance does not move again for that portion). The
 * pre-restore version recorded the FULL charge on the 'credit_utilized' row
 * while balance_before/after only reflected the wallet's share, so the ledger
 * could never be reconciled and invoices under-counted credit-funded freight
 * (they filtered on type='debit' alone). Both are fixed here.
 */
export async function debitWalletOrCredit(
  client: PoolClient,
  sellerId: string,
  m: WalletMovement & { creditDescription?: string },
): Promise<CreditAwareResult> {
  const wallet = await lockWallet(client, sellerId);
  if (!wallet) throw new Error('Wallet not found for this account.');
  const facility = await lockActiveCreditFacility(client, sellerId);

  const amount = round2(m.amount);
  const creditRoom = facility ? Math.max(0, facility.creditLimit - wallet.creditOutstanding) : 0;
  const availableToSpend = round2(wallet.balance + creditRoom);

  if (availableToSpend < amount) {
    throw new InsufficientBalanceError(amount, availableToSpend);
  }

  const walletPortion = round2(Math.min(wallet.balance, amount));
  const creditPortion = round2(amount - walletPortion);

  const updated = await client.query<{ balance: string }>(
    `UPDATE wallets
        SET balance = balance - $1,
            credit_outstanding = COALESCE(credit_outstanding, 0) + $2,
            updated_at = NOW()
      WHERE id = $3 RETURNING balance`,
    [walletPortion, creditPortion, wallet.id],
  );
  const after = parseFloat(updated.rows[0].balance);

  if (walletPortion > 0) {
    await client.query(
      `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
       VALUES ($1,'debit',$2,$3,$4,$5,$6)`,
      [wallet.id, walletPortion, wallet.balance, after, m.orderId ?? null, m.description],
    );
  }

  if (creditPortion > 0 && facility) {
    const outstandingAfter = round2(wallet.creditOutstanding + creditPortion);
    const desc = m.creditDescription ?? m.description;
    // Credit usage doesn't move cash balance further — before/after are equal.
    await client.query(
      `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
       VALUES ($1,'credit_utilized',$2,$3,$3,$4,$5)`,
      [wallet.id, creditPortion, after, m.orderId ?? null, desc],
    );
    await client.query(
      `INSERT INTO credit_transactions
         (credit_facility_id, seller_id, order_id, type, amount, outstanding_before, outstanding_after, description)
       VALUES ($1,$2,$3,'utilized',$4,$5,$6,$7)`,
      [facility.id, sellerId, m.orderId ?? null, creditPortion, wallet.creditOutstanding, outstandingAfter, desc],
    );
  }

  return { walletId: wallet.id, before: wallet.balance, after, walletPortion, creditPortion };
}

/**
 * Reverses a `debitWalletOrCredit` charge exactly — the caller supplies the
 * same wallet/credit split that was actually charged (from that call's
 * result), so a booking that fails after the debit hands back precisely what
 * it took: cash to the wallet, exposure off the credit facility.
 */
export async function refundWalletOrCredit(
  client: PoolClient,
  sellerId: string,
  m: {
    walletPortion: number;
    creditPortion: number;
    orderId?: string | null;
    description: string;
  },
): Promise<WalletMovementResult> {
  const wallet = await lockWallet(client, sellerId);
  if (!wallet) throw new Error('Wallet not found for this account.');
  const facility = m.creditPortion > 0 ? await lockActiveCreditFacility(client, sellerId) : null;

  const walletPortion = round2(m.walletPortion);
  const creditPortion = round2(m.creditPortion);

  const updated = await client.query<{ balance: string }>(
    `UPDATE wallets
        SET balance = balance + $1,
            credit_outstanding = GREATEST(0, COALESCE(credit_outstanding, 0) - $2),
            updated_at = NOW()
      WHERE id = $3 RETURNING balance`,
    [walletPortion, creditPortion, wallet.id],
  );
  const after = parseFloat(updated.rows[0].balance);

  if (walletPortion > 0) {
    await client.query(
      `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
       VALUES ($1,'refund',$2,$3,$4,$5,$6)`,
      [wallet.id, walletPortion, wallet.balance, after, m.orderId ?? null, m.description],
    );
  }

  if (creditPortion > 0) {
    const outstandingAfter = round2(Math.max(0, wallet.creditOutstanding - creditPortion));
    await client.query(
      `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
       VALUES ($1,'credit_repaid',$2,$3,$3,$4,$5)`,
      [wallet.id, creditPortion, after, m.orderId ?? null, m.description],
    );
    if (facility) {
      await client.query(
        `INSERT INTO credit_transactions
           (credit_facility_id, seller_id, order_id, type, amount, outstanding_before, outstanding_after, description)
         VALUES ($1,$2,$3,'reversed',$4,$5,$6,$7)`,
        [facility.id, sellerId, m.orderId ?? null, creditPortion, wallet.creditOutstanding, outstandingAfter, m.description],
      );
    }
  }

  return { walletId: wallet.id, before: wallet.balance, after };
}

/**
 * Admin-triggered recovery: an incoming COD settlement first clears whatever
 * is outstanding on the seller's credit facility, and only the remainder is
 * released to their wallet. Locks both rows before computing anything, so two
 * settlements landing at once can't both "see" the same outstanding balance.
 */
export async function recoverCreditFromCod(
  client: PoolClient,
  facilityId: string,
  settlementAmount: number,
): Promise<{ recovered: number; releasedToMerchant: number; newOutstanding: number }> {
  // Resolve the owner WITHOUT locking first. Taking the `credit_facilities`
  // lock before `wallets` would invert the order every other function in this
  // file uses, so an admin COD recovery running while the same seller is
  // booking an order could deadlock — each holding the row the other waits on.
  const ownerRes = await client.query<{ seller_id: string }>(
    `SELECT seller_id FROM credit_facilities WHERE id = $1`,
    [facilityId],
  );
  if (!ownerRes.rows.length) throw new Error('Credit facility not found');
  const { seller_id: sellerId } = ownerRes.rows[0];

  // Wallet first, then the facility — the order used everywhere else here.
  const wallet = await lockWallet(client, sellerId);
  if (!wallet) throw new Error('Wallet not found for this account.');

  const facilityRes = await client.query<{ id: string; credit_limit: string }>(
    `SELECT id, credit_limit FROM credit_facilities WHERE id = $1 FOR UPDATE`,
    [facilityId],
  );
  if (!facilityRes.rows.length) throw new Error('Credit facility not found');

  const settlement = round2(settlementAmount);
  const recover = round2(Math.min(wallet.creditOutstanding, settlement));
  const release = round2(settlement - recover);
  const outstandingAfter = round2(wallet.creditOutstanding - recover);

  const updated = await client.query<{ balance: string }>(
    `UPDATE wallets
        SET balance = balance + $1,
            credit_outstanding = $2,
            updated_at = NOW()
      WHERE id = $3 RETURNING balance`,
    [release, outstandingAfter, wallet.id],
  );
  const after = parseFloat(updated.rows[0].balance);

  if (recover > 0) {
    await client.query(
      `INSERT INTO credit_transactions
         (credit_facility_id, seller_id, type, amount, outstanding_before, outstanding_after, description)
       VALUES ($1,$2,'cod_recovered',$3,$4,$5,$6)`,
      [facilityId, sellerId, recover, wallet.creditOutstanding, outstandingAfter,
       `Auto-recovered ₹${recover.toFixed(2)} from COD settlement of ₹${settlement.toFixed(2)}`],
    );
    await client.query(
      `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, description)
       VALUES ($1,'credit_cod_recovered',$2,$3,$4,$5)`,
      [wallet.id, release, wallet.balance, after,
       `COD settlement ₹${settlement.toFixed(2)} — credit recovered ₹${recover.toFixed(2)}, released ₹${release.toFixed(2)}`],
    );
  }

  return { recovered: recover, releasedToMerchant: release, newOutstanding: outstandingAfter };
}
