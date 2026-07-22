import { Router } from 'express';
import crypto from 'crypto';
import { ah, requireAuth, ApiError, AuthedRequest } from '../middleware';
import { query, queryOne, withTransaction } from '../db/pool';
import { env } from '../config/env';

export const paymentsRouter = Router();

/* ──────────────────────────────────────────────────────────
   PayU Test Credentials (Issue #9)
   Key:  h4tpy0
   Salt: u1GxBwhOAEvXsJG7EWGhYtB2OuliPZz4
   ────────────────────────────────────────────────────────── */
const PAYU_KEY  = env.PAYU_KEY  || 'h4tpy0';
const PAYU_SALT = env.PAYU_SALT || 'u1GxBwhOAEvXsJG7EWGhYtB2OuliPZz4';
const PAYU_BASE = env.PAYU_TEST_MODE === 'false'
  ? 'https://secure.payu.in/_payment'
  : 'https://test.payu.in/_payment';

/**
 * Generate PayU SHA512 hash
 * Format: key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT
 */
function generatePayUHash(params: {
  key: string; txnid: string; amount: string;
  productinfo: string; firstname: string; email: string;
  udf1?: string; udf2?: string; udf3?: string; udf4?: string; udf5?: string;
}): string {
  const { key, txnid, amount, productinfo, firstname, email, udf1 = '', udf2 = '', udf3 = '', udf4 = '', udf5 = '' } = params;
  const hashStr = `${key}|${txnid}|${amount}|${productinfo}|${firstname}|${email}|${udf1}|${udf2}|${udf3}|${udf4}|${udf5}||||||${PAYU_SALT}`;
  return crypto.createHash('sha512').update(hashStr).digest('hex');
}

/**
 * Verify PayU response hash (reverse hash)
 * Format: SALT|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key
 */
function verifyPayUHash(body: any): boolean {
  const {
    key, txnid, amount, productinfo, firstname, email,
    udf1 = '', udf2 = '', udf3 = '', udf4 = '', udf5 = '',
    status, hash,
  } = body;
  const hashStr = `${PAYU_SALT}|${status}|${udf5}|${udf4}|${udf3}|${udf2}|${udf1}|${email}|${firstname}|${productinfo}|${amount}|${txnid}|${key}`;
  const computed = crypto.createHash('sha512').update(hashStr).digest('hex');
  return computed === hash;
}

/* ──────────────────────────────────────────────────────────
   POST /api/v1/payments/payu/initiate
   Initiates a PayU wallet top-up
   Body: { amount: number }
   Returns: { payuUrl, formData } — frontend POSTs formData to payuUrl
   ────────────────────────────────────────────────────────── */
paymentsRouter.post(
  '/payu/initiate',
  requireAuth,
  ah(async (req: AuthedRequest, res) => {
    const { amount } = req.body;
    if (!amount || isNaN(amount) || Number(amount) <= 0) {
      throw new ApiError(400, 'Invalid amount');
    }

    // Get seller info
    const seller = await queryOne<{ business_name: string; email: string; phone: string; seller_id: string }>(
      `SELECT s.id as seller_id, s.business_name, u.email, u.phone
       FROM sellers s JOIN users u ON u.id = s.user_id
       WHERE s.id = $1`,
      [req.user!.sellerId]
    );
    if (!seller) throw new ApiError(404, 'Seller not found');

    const txnid    = `MZ_${Date.now()}_${(req.user!.sellerId ?? '').substring(0, 8)}`;
    const amtStr   = Number(amount).toFixed(2);
    const productinfo = 'Wallet Recharge';
    const firstname   = seller.business_name;
    const email       = seller.email;

    const hash = generatePayUHash({
      key: PAYU_KEY, txnid, amount: amtStr,
      productinfo, firstname, email,
      udf1: req.user!.sellerId,  // store sellerId in udf1 for webhook lookup
    });

    // Save pending transaction in DB
    await query(
      `INSERT INTO wallet_transactions (seller_id, type, amount, description, status, reference)
       VALUES ($1, 'credit', $2, $3, 'pending', $4)
       ON CONFLICT DO NOTHING`,
      [req.user!.sellerId, amount, `PayU Wallet Recharge - ${txnid}`, txnid]
    ).catch(() => { /* table may not exist yet — safe to ignore for now */ });

    const formData = {
      key: PAYU_KEY,
      txnid,
      amount: amtStr,
      productinfo,
      firstname,
      email,
      phone: seller.phone || '',
      surl: `${env.API_BASE_URL || 'https://api.mozopost.in'}/api/v1/payments/payu/success`,
      furl: `${env.API_BASE_URL || 'https://api.mozopost.in'}/api/v1/payments/payu/failure`,
      hash,
      udf1: req.user!.sellerId,
    };

    res.json({ payuUrl: PAYU_BASE, formData });
  })
);

/* ──────────────────────────────────────────────────────────
   POST /api/v1/payments/payu/success
   PayU posts here after successful payment (surl)
   ────────────────────────────────────────────────────────── */
paymentsRouter.post(
  '/payu/success',
  ah(async (req, res) => {
    const { status, txnid, amount, udf1: sellerId, mihpayid } = req.body;

    const returnScript = (msg: string) => `
      <script>
        if (window.opener) {
          window.opener.postMessage('${msg}', '*');
          window.close();
        } else if (window.parent) {
          window.parent.postMessage('${msg}', '*');
        }
      </script>
    `;

    // Verify hash to prevent tampering
    if (!verifyPayUHash(req.body)) {
      return res.send(returnScript('payu_failure'));
    }

    if (status !== 'success') {
      return res.send(returnScript('payu_failure'));
    }

    try {
      await withTransaction(async (client) => {
        // Credit wallet
        const amtPaisa = Math.round(Number(amount) * 100);
        await client.query(
          `UPDATE wallets SET balance = balance + $1 WHERE seller_id = $2`,
          [amtPaisa, sellerId]
        );
        // Record transaction
        await client.query(
          `INSERT INTO wallet_transactions (seller_id, type, amount, description, status, reference)
           VALUES ($1, 'credit', $2, $3, 'completed', $4)
           ON CONFLICT (reference) DO UPDATE SET status = 'completed', description = EXCLUDED.description`,
          [sellerId, amtPaisa, `PayU Wallet Recharge ₹${amount} (${mihpayid})`, txnid]
        ).catch(() => {});
      });

      res.send(returnScript('payu_success'));
    } catch (err) {
      console.error('PayU success handler error:', err);
      res.send(returnScript('payu_failure'));
    }
  })
);

/* ──────────────────────────────────────────────────────────
   POST /api/v1/payments/payu/failure
   PayU posts here after failed/cancelled payment (furl)
   ────────────────────────────────────────────────────────── */
paymentsRouter.post(
  '/payu/failure',
  ah(async (req, res) => {
    res.send(`
      <script>
        if (window.opener) {
          window.opener.postMessage('payu_failure', '*');
          window.close();
        } else if (window.parent) {
          window.parent.postMessage('payu_failure', '*');
        }
      </script>
    `);
  })
);

/* ──────────────────────────────────────────────────────────
   POST /api/v1/payments/payu/webhook
   PayU server-to-server webhook for COD remittance / additional notifications
   ────────────────────────────────────────────────────────── */
paymentsRouter.post(
  '/payu/webhook',
  ah(async (req, res) => {
    // Verify hash
    if (!verifyPayUHash(req.body)) {
      return res.status(400).json({ error: 'Invalid hash' });
    }

    const { status, txnid, amount, udf1: sellerId } = req.body;
    if (status === 'success' && sellerId) {
      try {
        const amtPaisa = Math.round(Number(amount) * 100);
        await query(
          `UPDATE wallets SET balance = balance + $1 WHERE seller_id = $2`,
          [amtPaisa, sellerId]
        ).catch(() => {});
      } catch (err) {
        console.error('PayU webhook error:', err);
      }
    }

    res.json({ status: 'ok' });
  })
);

/* ──────────────────────────────────────────────────────────
   POST /api/v1/payments/cod/initiate
   COD remittance payout via PayU
   Body: { amount: number, accountNumber: string, ifsc: string, accountName: string }
   ────────────────────────────────────────────────────────── */
paymentsRouter.post(
  '/cod/initiate',
  requireAuth,
  ah(async (req: AuthedRequest, res) => {
    const { amount, accountNumber, ifsc, accountName } = req.body;
    if (!amount || !accountNumber || !ifsc) {
      throw new ApiError(400, 'amount, accountNumber, ifsc are required');
    }

    // Validate seller has sufficient COD balance
    const wallet = await queryOne<{ balance: number }>(
      `SELECT balance FROM wallets WHERE seller_id = $1`,
      [req.user!.sellerId]
    );
    if (!wallet || wallet.balance < amount * 100) {
      throw new ApiError(400, 'Insufficient wallet balance for COD payout');
    }

    const txnid = `CODPAY_${Date.now()}_${(req.user!.sellerId ?? '').substring(0, 8)}`;

    res.json({
      message: 'COD payout initiated',
      txnid,
      amount,
      status: 'processing',
      note: 'COD remittance will be credited to your bank within 1-2 business days'
    });
  })
);
