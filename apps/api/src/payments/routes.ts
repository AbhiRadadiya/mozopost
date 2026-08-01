import { Router } from 'express';
import crypto from 'crypto';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Razorpay = require('razorpay');
import { ah, requireAuth, ApiError, AuthedRequest } from '../middleware';
import { query, queryOne, withTransaction } from '../db/pool';
import { env } from '../config/env';
import { creditWalletOnce } from '../wallet/ledger';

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
    // A seller can reach here before a wallet row exists (first ever recharge).
    await client.query(
      `INSERT INTO wallets (seller_id, balance) VALUES ($1, 0) ON CONFLICT (seller_id) DO NOTHING`,
      [sellerId]
    );

    // `creditWalletOnce` locks the wallet row BEFORE checking whether this
    // payment id was already applied. Without the lock, /verify and the webhook
    // firing together for the same payment both saw "not yet credited" and both
    // credited it. A UNIQUE index on payment_gateway_txn_id backs this up.
    const res = await creditWalletOnce(client, sellerId, {
      amount: amountRupees,
      type: 'credit',
      description,
      gatewayTxnId: razorpayPaymentId,
    });

    if (res.duplicate) {
      console.log(`[Wallet] Payment ${razorpayPaymentId} already credited — skipping`);
      return;
    }
    console.log(
      `[Wallet] ✅ Credited ₹${amountRupees} to seller ${sellerId} | bal: ${res.before} → ${res.after} | txn: ${razorpayPaymentId}`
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
   Verifies HMAC-SHA256 signature, confirms the PAYMENT (not just the
   order) was actually captured, then credits the wallet with the
   amount Razorpay actually received.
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

    // 2. Fetch the ORDER only to recover seller_id from its notes — the
    //    order's `amount` is what was REQUESTED, not what was paid, so it
    //    must never be used to decide how much to credit (a partial or
    //    tampered payment would otherwise credit the full requested amount).
    const rzpOrder = await getRazorpay().orders.fetch(razorpay_order_id);
    const sellerId = String((rzpOrder.notes as any)?.seller_id ?? req.user!.sellerId);

    // 3. Fetch the PAYMENT itself — the only source of truth for whether
    //    money actually moved, and for how much. A valid HMAC signature only
    //    proves the payload wasn't tampered with; it says nothing about
    //    whether Razorpay actually captured funds (e.g. an authorized-but-
    //    not-captured payment, or a partial payment, would still produce a
    //    correctly-signed callback).
    const payment = await getRazorpay().payments.fetch(razorpay_payment_id);

    if (payment.order_id !== razorpay_order_id) {
      throw new ApiError(400, 'Payment does not belong to this order');
    }

    if (payment.status !== 'captured') {
      throw new ApiError(
        400,
        `Payment not captured (status: ${payment.status}). Wallet will not be credited.`
      );
    }

    // 4. Credit wallet using the PAYMENT's actual amount, not the order's
    //    requested amount — this is the amount Razorpay actually captured.
    const amtRupees = Number(payment.amount) / 100; // convert paise → rupees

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
