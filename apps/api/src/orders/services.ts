import { query, queryOne, withTransaction } from '../db/pool';
import { autoAllocateCourier } from './rating';
import { getAdapter } from '../couriers/adapter';
import { pushFulfillmentToShopify } from '../shopify-app/fulfillment';
import { debitWalletOrCredit, refundWalletOrCredit, InsufficientBalanceError } from '../wallet/ledger';


/**
 * The order was claimed by someone else (or is no longer shippable) between the
 * pre-flight status read and the locked re-read inside the booking transaction.
 * Thrown to abort that transaction so nothing is debited for it.
 */
class OrderNotBookableError extends Error {
  constructor(public readonly currentStatus: string) {
    super(
      currentStatus === 'not_found'
        ? 'Order not found'
        : `Order is already ${currentStatus}`,
    );
    this.name = 'OrderNotBookableError';
  }
}

/** Why an order did not ship — lets the UI branch without parsing messages. */
export type BookFailReason =
  | 'kyc'          // account not verified yet
  | 'wallet'       // not enough balance for this order's freight
  | 'no_warehouse'
  | 'no_courier'   // nothing serviceable for this pincode by priority
  | 'courier_api'
  | 'not_found'
  | 'already'
  | 'error';

export interface BookResult {
  orderId: string;
  shopify_order_id: string | null;
  mozopost_order_id?: string;
  success: boolean;
  message: string;
  reason?: BookFailReason;
  /** On success. */
  courier?: string;
  awb?: string;
  charged?: number;
  /** On a wallet failure — what this one order needed. */
  required?: number;
}

export interface BookSummary {
  total: number;
  shipped: number;
  failed: number;
  /** Debited across the orders that did ship. */
  totalCharged: number;
  /** Wallet balance left after the run. */
  walletBalance: number;
  /**
   * What the seller must top up to clear everything that failed on balance.
   * Freight still owed minus whatever is left in the wallet.
   */
  shortfall: number;
  /** Set when the whole run was refused before pricing anything. */
  blocked?: 'kyc';
}

export interface BulkBookOutcome {
  results: BookResult[];
  summary: BookSummary;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function processBulkBook(
  sellerId: string,
  orderIds: string[],
): Promise<BulkBookOutcome> {
  const walletNow = async (): Promise<number> => {
    const w = await queryOne<{ balance: string }>(
      `SELECT balance FROM wallets WHERE seller_id = $1`,
      [sellerId],
    );
    return w ? parseFloat(w.balance) : 0;
  };

  const summarise = (rows: BookResult[], balance: number, blocked?: 'kyc'): BulkBookOutcome => {
    const shipped = rows.filter((r) => r.success);
    const owed = rows
      .filter((r) => !r.success && r.reason === 'wallet')
      .reduce((sum, r) => sum + (r.required ?? 0), 0);
    return {
      results: rows,
      summary: {
        total: rows.length,
        shipped: shipped.length,
        failed: rows.length - shipped.length,
        totalCharged: round2(shipped.reduce((sum, r) => sum + (r.charged ?? 0), 0)),
        walletBalance: round2(balance),
        shortfall: round2(Math.max(0, owed - balance)),
        ...(blocked ? { blocked } : {}),
      },
    };
  };

  // ── KYC Gate ─────────────────────────────────────────────────────────────
  const sellerUser = await queryOne<{ kyc_status: string; status: string }>(
    `SELECT u.kyc_status, u.status
     FROM users u
     JOIN sellers s ON s.user_id = u.id
     WHERE s.id = $1`,
    [sellerId],
  );

  if (!sellerUser || sellerUser.kyc_status !== 'verified') {
    const reason = !sellerUser
      ? 'Seller account not found.'
      : sellerUser.kyc_status === 'submitted'
        ? 'Your KYC is under review. Our team will activate shipping once it is approved — contact support if it is taking long.'
        : sellerUser.kyc_status === 'rejected'
          ? 'Your KYC was rejected. Please contact support to get your account activated.'
          : 'Complete your KYC first. Contact support to get your account activated for shipping.';
    return summarise(
      orderIds.map((id) => ({
        orderId: id,
        shopify_order_id: null,
        success: false,
        reason: 'kyc' as const,
        message: reason,
      })),
      await walletNow(),
      'kyc',
    );
  }

  const results: BookResult[] = [];

  // Process sequentially to easily handle wallet state and external API limits
  for (const orderId of orderIds) {
    let shopifyOrderId = null;
    try {
      const order = await queryOne<any>(`SELECT * FROM orders WHERE id = $1 AND seller_id = $2`, [orderId, sellerId]);
      if (order && order.shopify_order_id) shopifyOrderId = order.shopify_order_id;
      if (!order) {
        results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, reason: 'not_found', message: 'Order not found' });
        continue;
      }
      if (order.status !== 'unprocessed') {
        results.push({ orderId, shopify_order_id: shopifyOrderId, mozopost_order_id: order.mozopost_order_id, success: false, reason: 'already', message: `Order is already ${order.status}` });
        continue;
      }

      const volWeight = order.length_cm && order.width_cm && order.height_cm
        ? (order.length_cm * order.width_cm * order.height_cm) / 5000 : 0;
      const billedWeight = Math.max(parseFloat(order.dead_weight_kg || '0'), volWeight);

      let warehouseRes = null;
      if (order.warehouse_id) {
        warehouseRes = await queryOne<{ id: string, pincode: string, name: string, contact_phone: string, address_line1: string, city: string, state: string }>(
          `SELECT id, pincode, name, contact_phone, address_line1, city, state FROM warehouses WHERE id = $1`, [order.warehouse_id]
        );
      }

      if (!warehouseRes) {
        warehouseRes = await queryOne<{ id: string, pincode: string, name: string, contact_phone: string, address_line1: string, city: string, state: string }>(
          `SELECT id, pincode, name, contact_phone, address_line1, city, state FROM warehouses WHERE seller_id = $1 AND is_active=true ORDER BY is_default DESC, created_at DESC LIMIT 1`,
          [sellerId]
        );
      }

      if (!warehouseRes) {
        results.push({ orderId, shopify_order_id: shopifyOrderId, mozopost_order_id: order.mozopost_order_id, success: false, reason: 'no_warehouse', message: 'Add a pickup warehouse before shipping.' });
        continue;
      }

      const originPincode = warehouseRes.pincode;

      const rate = await autoAllocateCourier(
        sellerId,
        originPincode,
        order.consignee_pincode,
        billedWeight,
        order.payment_mode,
        parseFloat(order.cod_amount || '0'),
      );

      if (!rate) {
        results.push({ orderId, shopify_order_id: shopifyOrderId, mozopost_order_id: order.mozopost_order_id, success: false, reason: 'no_courier', message: 'No courier in your priority list delivers to this pincode.' });
        continue;
      }

      // ── Deduct wallet (+ credit facility if any) and assign courier ───────
      // The wallet balance is spent first; once it runs out, a seller with an
      // active credit facility draws on `credit_limit - credit_outstanding`
      // instead of failing outright. The check and the debit happen together,
      // inside one transaction, against LOCKED wallet + credit_facilities rows
      // — see wallet/ledger.ts. Reading either balance first and deducting
      // afterwards let two overlapping runs both spend the same money.
      const charge = rate.totalFreightWithGst;
      // Remembers the wallet/credit split so a failed booking can be refunded
      // to exactly where it came from.
      let charged: { walletPortion: number; creditPortion: number } | null = null;

      try {
        await withTransaction(async (client) => {
          // Claim the ORDER before touching money. The status read above happens
          // outside any transaction, so two overlapping runs for the same order
          // (double-click, two tabs, a retry after a slow response) both saw
          // 'unprocessed' and both went on to debit and book it — two AWBs with
          // the courier and two freight charges for one shipment. Locking the
          // row here and re-reading the status inside the transaction makes the
          // second caller wait and then find the order already booked.
          //
          // Lock order FIRST, wallet SECOND — `cancelOrderCharge` below takes
          // them in the same order, so ship and cancel can never deadlock.
          const claim = await client.query<{ status: string }>(
            `SELECT status FROM orders WHERE id = $1 AND seller_id = $2 FOR UPDATE`,
            [order.id, sellerId],
          );
          if (!claim.rows.length) throw new OrderNotBookableError('not_found');
          if (claim.rows[0].status !== 'unprocessed') {
            throw new OrderNotBookableError(claim.rows[0].status);
          }

          const debited = await debitWalletOrCredit(client, sellerId, {
            amount: charge,
            type: 'debit',
            orderId: order.id,
            description: `Freight ₹${charge.toFixed(2)} (incl. ₹${rate.gstAmount.toFixed(2)} GST @ ${rate.gstPct}%) — Order ${order.mozopost_order_id}`,
            creditDescription: `Freight on credit — Order ${order.mozopost_order_id}`,
          });
          charged = { walletPortion: debited.walletPortion, creditPortion: debited.creditPortion };

          // `AND status='unprocessed'` is belt-and-braces on top of the lock.
          const upd = await client.query(
            `UPDATE orders SET courier_id=$1, auto_allocated=true,
             base_freight=$2, cod_charge=$3, margin_applied=$4, total_freight=$5,
             billed_weight_kg=$6, gst_pct=$7, total_freight_with_gst=$8,
             updated_at=NOW(), status='booked' WHERE id=$9 AND status='unprocessed'`,
            [rate.courierId, rate.baseFreight, rate.codCharge, rate.marginApplied,
             rate.totalFreight, billedWeight, rate.gstPct, rate.totalFreightWithGst, order.id],
          );
          if (upd.rowCount !== 1) throw new OrderNotBookableError('booked');
        });
      } catch (walletErr) {
        if (walletErr instanceof OrderNotBookableError) {
          results.push({
            orderId, shopify_order_id: shopifyOrderId, mozopost_order_id: order.mozopost_order_id,
            success: false, reason: walletErr.currentStatus === 'not_found' ? 'not_found' : 'already',
            message: walletErr.message,
          });
          continue;
        }
        if (walletErr instanceof InsufficientBalanceError) {
          results.push({
            orderId, shopify_order_id: shopifyOrderId, mozopost_order_id: order.mozopost_order_id,
            success: false, reason: 'wallet', required: round2(charge), message: walletErr.message,
          });
          continue;
        }
        results.push({
          orderId, shopify_order_id: shopifyOrderId, mozopost_order_id: order.mozopost_order_id,
          success: false, reason: 'wallet',
          message: (walletErr as Error)?.message || 'Wallet not found for this account.',
        });
        continue;
      }

      // ── Book AWB via live courier adapter ─────────────────────────────────
      const adapter = getAdapter(rate.courierCode);
      const booking = await adapter.book({
        orderId: order.id,
        mozopostOrderId: order.mozopost_order_id,
        customer: {
          name: order.consignee_name,
          phone: order.consignee_phone,
          email: order.consignee_email,
        },
        shipping_address: {
          address_line_1: order.consignee_address1,
          address_line_2: order.consignee_address2,
          city: order.consignee_city,
          state: order.consignee_state,
          postal_code: order.consignee_pincode,
        },
        originPincode: originPincode,
        warehouseId: warehouseRes.id,
        originName: warehouseRes.name,
        originPhone: warehouseRes.contact_phone,
        originAddress: warehouseRes.address_line1,
        originCity: warehouseRes.city,
        originState: warehouseRes.state,
        package: {
          weight: billedWeight,
        },
        payment_mode: order.payment_mode,
        cod_amount: parseFloat(order.cod_amount || '0'),
        declared_value: parseFloat(order.declared_value || '0'),
      });

      if (!booking.success) {
        // Revert if booking failed (refund)
        await withTransaction(async (client) => {
          await client.query(
            `UPDATE orders SET status = 'unprocessed', courier_id = NULL, gst_pct = 0, total_freight_with_gst = 0 WHERE id = $1`,
            [order.id]
          );
          // Reverse exactly what was charged — cash back to the wallet, the
          // matching share off the credit facility, never a blanket refund
          // that could hand back more wallet cash than the order actually took.
          await refundWalletOrCredit(client, sellerId, {
            walletPortion: charged?.walletPortion ?? charge,
            creditPortion: charged?.creditPortion ?? 0,
            orderId: order.id,
            description: `Refund: booking failed for ${order.mozopost_order_id}`,
          });
        });
        results.push({ orderId, shopify_order_id: shopifyOrderId, mozopost_order_id: order.mozopost_order_id, success: false, reason: 'courier_api',
          message: booking.error ? `[${rate.courierCode.toUpperCase()}] ${booking.error}` : 'Courier rejected the booking.' });
      } else {
        await query(`UPDATE orders SET status = 'booked', awb_number = $1 WHERE id = $2`, [booking.awbNumber, order.id]);

        // Non-blocking: push fulfillment back to Shopify if this order came from Shopify
        pushFulfillmentToShopify(order.id, booking.awbNumber!, rate.courierCode, rate.courierCode)
          .catch(err => console.error('[bulk-book] Shopify fulfillment push failed:', err));

        results.push({
          orderId,
          shopify_order_id: shopifyOrderId,
          mozopost_order_id: order.mozopost_order_id,
          success: true,
          message: `AWB ${booking.awbNumber}`,
          awb: booking.awbNumber,
          charged: round2(charge),
          courier: rate.courierName || rate.courierCode,
        });
      }
    } catch (err: any) {
      results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, reason: 'error', message: err.message || 'Internal error processing order' });
    }
  }

  return summarise(results, await walletNow());
}
