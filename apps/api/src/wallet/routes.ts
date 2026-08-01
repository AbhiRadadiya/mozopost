import { Router } from 'express';
import crypto from 'crypto';
import { query, queryOne } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { env } from '../config/env';
import { splitGst } from '../rates/pricing';
import { gstPercent } from '../rates/repository';

export const walletRouter = Router();
walletRouter.use(requireAuth, requireRole('seller'));

function sellerIdOf(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller account');
  return req.user!.sellerId;
}

walletRouter.get(
  '/',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const wallet = await queryOne(`SELECT * FROM wallets WHERE seller_id = $1`, [sellerId]);
    res.json({ wallet });
  }),
);

walletRouter.get(
  '/metrics',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const wallet = await queryOne<{ id: string }>(`SELECT id FROM wallets WHERE seller_id = $1`, [sellerId]);
    if (!wallet) throw new ApiError(404, 'Wallet not found');

    // 1. Withdrawn Till Date (sum of all debit/withdrawal transactions)
    const withdrawnRes = await queryOne<{ total: string }>(
      `SELECT SUM(amount) as total FROM wallet_transactions WHERE wallet_id = $1 AND type = 'debit'`,
      [wallet.id]
    );
    const withdrawn = parseFloat(withdrawnRes?.total || '0');

    // 2. 7 Days Avg Payments (average daily credit over the last 7 days)
    const sevenDaysRes = await queryOne<{ avg: string }>(
      `SELECT SUM(amount) / 7.0 as avg 
       FROM wallet_transactions 
       WHERE wallet_id = $1 
         AND type = 'credit' 
         AND created_at >= NOW() - INTERVAL '7 days'`,
      [wallet.id]
    );
    const sevenDaysAvg = parseFloat(sevenDaysRes?.avg || '0');

    res.json({
      metrics: {
        withdrawnTillDate: withdrawn,
        sevenDaysAvgPayments: sevenDaysAvg,
      },
    });
  }),
);

walletRouter.get(
  '/transactions',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const wallet = await queryOne<{ id: string }>(`SELECT id FROM wallets WHERE seller_id = $1`, [sellerId]);
    if (!wallet) throw new ApiError(404, 'Wallet not found');

    const { search, date } = req.query;
    let queryStr = `SELECT * FROM wallet_transactions WHERE wallet_id = $1`;
    const params: any[] = [wallet.id];

    if (search) {
      params.push(`%${search}%`);
      queryStr += ` AND (description ILIKE $${params.length} OR payment_gateway_txn_id ILIKE $${params.length})`;
    }
    if (date) {
      params.push(date as string);
      queryStr += ` AND DATE(created_at) = $${params.length}`;
    }

    const limit = Math.min(parseInt((req.query.limit as string) || '50', 10), 200);
    params.push(limit);
    queryStr += ` ORDER BY created_at DESC LIMIT $${params.length}`;

    const txns = await query(queryStr, params);
    res.json({ transactions: txns });
  }),
);

walletRouter.get(
  '/invoice-data',
  ah(async (req: AuthedRequest, res) => {
    const sellerId = sellerIdOf(req);
    const { month } = req.query; // format: YYYY-MM
    if (!month || typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
      throw new ApiError(400, 'Valid month required in YYYY-MM format');
    }

    const [year, mm] = month.split('-');
    const startDate = `${month}-01 00:00:00`;
    // Last day of month trick in Postgres:
    const endDate = `${month}-01 00:00:00`; 

    const wallet = await queryOne<{ id: string }>(`SELECT id FROM wallets WHERE seller_id = $1`, [sellerId]);
    if (!wallet) throw new ApiError(404, 'Wallet not found');

    const seller = await queryOne(`SELECT business_name, gstin, pan, company_address, gst_address, gst_verified FROM sellers WHERE id=$1`, [sellerId]);
    const user = await queryOne(`SELECT email, phone FROM users WHERE id=$1`, [req.user!.sub]);

    // Query for shipping charges
    const shippingRes = await queryOne<{ total: string, count: string }>(
      `SELECT SUM(amount) as total, COUNT(*) as count 
       FROM wallet_transactions 
       WHERE wallet_id = $1 
         AND type = 'debit' 
         AND description ILIKE '%freight%' 
         AND created_at >= $2::timestamp 
         AND created_at < ($2::timestamp + interval '1 month')`,
      [wallet.id, startDate]
    );

    const refundsRes = await queryOne<{ total: string }>(
      `SELECT SUM(amount) as total
       FROM wallet_transactions 
       WHERE wallet_id = $1 
         AND type IN ('credit', 'refund') 
         AND description ILIKE '%refund%'
         AND created_at >= $2::timestamp 
         AND created_at < ($2::timestamp + interval '1 month')`,
      [wallet.id, startDate]
    );

    const ndrRes = await queryOne<{ total: string, count: string }>(
      `SELECT SUM(amount) as total, COUNT(*) as count 
       FROM wallet_transactions 
       WHERE wallet_id = $1 
         AND type = 'debit' 
         AND description ILIKE '%ndr%' 
         AND created_at >= $2::timestamp 
         AND created_at < ($2::timestamp + interval '1 month')`,
      [wallet.id, startDate]
    );

    const whatsappRes = await queryOne<{ total: string, count: string }>(
      `SELECT SUM(amount) as total, COUNT(*) as count 
       FROM wallet_transactions 
       WHERE wallet_id = $1 
         AND type = 'debit' 
         AND (description ILIKE '%whatsapp%' OR description ILIKE '%sms%') 
         AND created_at >= $2::timestamp 
         AND created_at < ($2::timestamp + interval '1 month')`,
      [wallet.id, startDate]
    );

    const shippingTotal = Math.max(0, parseFloat(shippingRes?.total || '0') - parseFloat(refundsRes?.total || '0'));
    const shippingCount = parseInt(shippingRes?.count || '0', 10);
    const ndrTotal = parseFloat(ndrRes?.total || '0');
    const ndrCount = parseInt(ndrRes?.count || '0', 10);
    const waTotal = parseFloat(whatsappRes?.total || '0');
    const waCount = parseInt(whatsappRes?.count || '0', 10);

    // Every wallet debit is already GST-inclusive — rates are configured that
    // way, so the amounts summed above are gross. The tax is extracted back out
    // rather than added: adding 9%+9% on top here charged the seller GST twice.
    const gstPct = await gstPercent();
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const gross = shippingTotal + ndrTotal + waTotal;
    const { taxable: taxableValue, tax: gstTotal } = splitGst(gross, gstPct);
    const cgst = round2(gstTotal / 2);
    const sgst = round2(gstTotal - cgst);
    const total = Math.round(gross);
    const roundOff = round2(total - gross);
    /** Per-line split of an inclusive amount, for the invoice rows. */
    const line = (amount: number) => splitGst(amount, gstPct);

    const shortSellerId = sellerId.replace(/-/g, '').substring(0, 4).toUpperCase();
    const invoiceNo = `MZP/${year.substring(2)}-${(parseInt(year.substring(2)) + 1)}/${mm}${shortSellerId}`;

    res.json({
      invoiceNo,
      invoiceDate: `${year}-${mm}-28`, // Example date, usually generated at end of month
      dueDate: `${year}-${String(parseInt(mm)+1).padStart(2, '0')}-07`,
      sellerDetails: {
        business_name: seller?.business_name,
        gstin: seller?.gstin,
        pan: seller?.pan,
        address: seller?.gst_verified ? seller?.gst_address : seller?.company_address,
        email: user?.email,
        phone: user?.phone,
      },
      items: [
        {
          description: 'Shipping Charges',
          subtitle: `${shippingCount} shipments`,
          hsn: '996812',
          qty: shippingCount,
          rate: shippingCount > 0 ? (line(shippingTotal).taxable / shippingCount).toFixed(2) : '0.00',
          taxableVal: line(shippingTotal).taxable,
          cgst: round2(line(shippingTotal).tax / 2),
          sgst: round2(line(shippingTotal).tax - round2(line(shippingTotal).tax / 2)),
          amount: shippingTotal,
        },
        {
          description: 'NDR Charges',
          subtitle: `Non-delivery report handling - ${ndrCount} attempts`,
          hsn: '996812',
          qty: ndrCount,
          rate: ndrCount > 0 ? (line(ndrTotal).taxable / ndrCount).toFixed(2) : '0.00',
          taxableVal: line(ndrTotal).taxable,
          cgst: round2(line(ndrTotal).tax / 2),
          sgst: round2(line(ndrTotal).tax - round2(line(ndrTotal).tax / 2)),
          amount: ndrTotal,
        },
        {
          description: 'WhatsApp/SMS Charges',
          subtitle: `Order notifications - ${waCount}`,
          hsn: '998439',
          qty: waCount,
          rate: waCount > 0 ? (line(waTotal).taxable / waCount).toFixed(2) : '0.00',
          taxableVal: line(waTotal).taxable,
          cgst: round2(line(waTotal).tax / 2),
          sgst: round2(line(waTotal).tax - round2(line(waTotal).tax / 2)),
          amount: waTotal,
        }
      ].filter(item => item.qty > 0 || item.taxableVal > 0),
      gstPercent: gstPct,
      summary: {
        subtotal: taxableValue,
        discount: 0,
        taxableValue,
        cgst,
        sgst,
        roundOff,
        total,
      }
    });
  })
);
