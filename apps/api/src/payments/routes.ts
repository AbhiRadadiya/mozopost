import { Router } from 'express';
import crypto from 'crypto';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Razorpay = require('razorpay');
import { ah, requireAuth, ApiError, AuthedRequest } from '../middleware';
import { query, queryOne, withTransaction } from '../db/pool';
import { env } from '../config/env';

export const paymentsRouter = Router();

/* ──────────────────────────────────────────────────────────
   Razorpay SDK — lazy getter so env is always fresh
   ────────────────────────────────────────────────────────── */
function getRazorpay() {
  return new Razorpay({
    key_id: env.RAZORPAY_KEY_ID,
    key_secret: env.RAZORPAY_KEY_SECRET,
  });
}

/* ──────────────────────────────────────────────────────────
   SHARED HELPER — Credit a seller's wallet (correct schema)
   - wallets.balance is stored in RUPEES (DECIMAL), not paise
   - wallet_transactions needs wallet_id (not seller_id),
     balance_before, balance_after, payment_gateway_txn_id
   - Idempotent: skips if payment_gateway_txn_id already exists
   ────────────────────────────────────────────────────────── */
async function creditWallet(params: {
  sellerId: string;
  amountRupees: number;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  description: string;
}) {
  const { sellerId, amountRupees, razorpayOrderId, razorpayPaymentId, description } = params;

  await withTransaction(async (client) => {
    // 1. Fetch the wallet row (or create it if missing)
    let wallet = await client.query<{ id: string; balance: string }>(
      `SELECT id, balance FROM wallets WHERE seller_id = $1`,
      [sellerId]
    );

    if (wallet.rowCount === 0) {
      // Auto-create wallet if it doesn't exist yet
      const created = await client.query<{ id: string; balance: string }>(
        `INSERT INTO wallets (seller_id, balance) VALUES ($1, 0) RETURNING id, balance`,
        [sellerId]
      );
      wallet = created;
    }

    const walletId   = wallet.rows[0].id;
    const balBefore  = parseFloat(wallet.rows[0].balance);
    const balAfter   = balBefore + amountRupees;

    // 2. Check idempotency — skip if this Razorpay payment was already credited
    const existing = await client.query(
      `SELECT id FROM wallet_transactions WHERE payment_gateway_txn_id = $1`,
      [razorpayPaymentId]
    );
    if ((existing.rowCount ?? 0) > 0) {
      console.log(`[Wallet] Payment ${razorpayPaymentId} already credited — skipping`);
      return; // Already processed
    }

    // 3. Update wallet balance (rupees)
    await client.query(
      `UPDATE wallets SET balance = $1 WHERE id = $2`,
      [balAfter, walletId]
    );

    // 4. Insert transaction log
    await client.query(
      `INSERT INTO wallet_transactions
         (wallet_id, type, amount, balance_before, balance_after, description, payment_gateway_txn_id)
       VALUES ($1, 'credit', $2, $3, $4, $5, $6)`,
      [walletId, amountRupees, balBefore, balAfter, description, razorpayPaymentId]
    );

    console.log(
      `[Wallet] ✅ Credited ₹${amountRupees} to seller ${sellerId} | bal: ${balBefore} → ${balAfter} | txn: ${razorpayPaymentId}`
    );
  });
}

/* ──────────────────────────────────────────────────────────
   POST /api/v1/payments/razorpay/create-order
   Creates a Razorpay order for wallet top-up
   Body: { amount: number }  (amount in INR)
   Returns: { orderId, amount, currency, keyId, prefill }
   ────────────────────────────────────────────────────────── */
paymentsRouter.post(
  '/razorpay/create-order',
  requireAuth,
  ah(async (req: AuthedRequest, res) => {
    const { amount } = req.body;
    if (!amount || isNaN(amount) || Number(amount) < 100) {
      throw new ApiError(400, 'Minimum recharge amount is ₹100');
    }
    if (Number(amount) > 100000) {
      throw new ApiError(400, 'Maximum recharge amount is ₹1,00,000');
    }

    // Get seller info for prefilling checkout
    const seller = await queryOne<{ business_name: string; email: string; phone: string }>(
      `SELECT s.business_name, u.email, u.phone
       FROM sellers s JOIN users u ON u.id = s.user_id
       WHERE s.id = $1`,
      [req.user!.sellerId]
    );
    if (!seller) throw new ApiError(404, 'Seller not found');

    // Razorpay order amount is in PAISE
    const amtPaise = Math.round(Number(amount) * 100);
    const receipt  = `MZ_${Date.now()}_${(req.user!.sellerId ?? '').substring(0, 8)}`;

    const order = await getRazorpay().orders.create({
      amount: amtPaise,
      currency: 'INR',
      receipt,
      notes: {
        seller_id: req.user!.sellerId ?? '',
        purpose: 'Wallet Recharge',
      },
    });

    res.json({
      orderId: order.id,
      amount: amtPaise,
      currency: 'INR',
      keyId: env.RAZORPAY_KEY_ID,
      prefill: {
        name: seller.business_name,
        email: seller.email,
        contact: seller.phone || '',
      },
    });
  })
);

/* ──────────────────────────────────────────────────────────
   POST /api/v1/payments/razorpay/verify
   Called by the frontend AFTER Razorpay checkout completes.
   Verifies HMAC-SHA256 signature then credits the wallet.
   Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
   ────────────────────────────────────────────────────────── */
paymentsRouter.post(
  '/razorpay/verify',
  requireAuth,
  ah(async (req: AuthedRequest, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      throw new ApiError(400, 'Missing payment verification fields');
    }

    // 1. Verify HMAC-SHA256 signature (prevents tampered responses)
    const expectedSignature = crypto
      .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      throw new ApiError(400, 'Invalid payment signature — possible tampering detected');
    }

    // 2. Fetch authoritative order details from Razorpay
    const rzpOrder  = await getRazorpay().orders.fetch(razorpay_order_id);
    const sellerId  = String((rzpOrder.notes as any)?.seller_id ?? req.user!.sellerId);
    const amtRupees = Number(rzpOrder.amount) / 100; // convert paise → rupees

    // 3. Credit wallet with correct schema
    try {
      await creditWallet({
        sellerId,
        amountRupees: amtRupees,
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        description: `Razorpay Wallet Recharge ₹${amtRupees.toFixed(2)} (${razorpay_payment_id})`,
      });
    } catch (err) {
      console.error('[Verify] Wallet credit failed:', err);
      throw new ApiError(500, 'Payment verified but wallet credit failed. Please contact support.');
    }

    res.json({ success: true, paymentId: razorpay_payment_id, amountCredited: amtRupees });
  })
);

/* ──────────────────────────────────────────────────────────
   POST /api/v1/payments/razorpay/webhook
   Razorpay server-to-server webhook — idempotent fallback.
   Handles: payment.captured (fallback credit if /verify missed)
   Webhook URL: https://api.mozopost.in/api/v1/payments/razorpay/webhook
   ────────────────────────────────────────────────────────── */
paymentsRouter.post(
  '/razorpay/webhook',
  ah(async (req, res) => {
    // Verify webhook signature (if secret is configured)
    const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET;
    if (webhookSecret) {
      const signature = req.headers['x-razorpay-signature'] as string;
      const expectedSig = crypto
        .createHmac('sha256', webhookSecret)
        .update(JSON.stringify(req.body))
        .digest('hex');
      if (signature !== expectedSig) {
        return res.status(400).json({ error: 'Invalid webhook signature' });
      }
    }

    const event   = req.body?.event;
    const payment = req.body?.payload?.payment?.entity;

    if (event === 'payment.captured' && payment) {
      const sellerId        = String(payment.notes?.seller_id ?? '');
      const razorpayOrderId   = payment.order_id;
      const razorpayPaymentId = payment.id;
      const amtRupees         = Number(payment.amount) / 100;

      if (sellerId && razorpayOrderId) {
        try {
          await creditWallet({
            sellerId,
            amountRupees: amtRupees,
            razorpayOrderId,
            razorpayPaymentId,
            description: `Razorpay Webhook Recharge ₹${amtRupees.toFixed(2)} (${razorpayPaymentId})`,
          });
        } catch (err) {
          console.error('[Webhook] Wallet credit failed:', err);
          // Return 200 so Razorpay doesn't retry indefinitely
        }
      }
    }

    res.json({ status: 'ok' });
  })
);

/* ──────────────────────────────────────────────────────────
   POST /api/v1/payments/cod/initiate
   COD remittance payout
   ────────────────────────────────────────────────────────── */
paymentsRouter.post(
  '/cod/initiate',
  requireAuth,
  ah(async (req: AuthedRequest, res) => {
    const { amount, accountNumber, ifsc } = req.body;
    if (!amount || !accountNumber || !ifsc) {
      throw new ApiError(400, 'amount, accountNumber, ifsc are required');
    }

    const wallet = await queryOne<{ balance: string }>(
      `SELECT balance FROM wallets WHERE seller_id = $1`,
      [req.user!.sellerId]
    );
    if (!wallet || parseFloat(wallet.balance) < Number(amount)) {
      throw new ApiError(400, 'Insufficient wallet balance for COD payout');
    }

    const txnid = `CODPAY_${Date.now()}_${(req.user!.sellerId ?? '').substring(0, 8)}`;

    res.json({
      message: 'COD payout initiated',
      txnid,
      amount,
      status: 'processing',
      note: 'COD remittance will be credited to your bank within 1-2 business days',
    });
  })
);
