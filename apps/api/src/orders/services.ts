import { query, queryOne, withTransaction } from '../db/pool';
import { autoAllocateCourier } from './rating';
import { getAdapter } from '../couriers/adapter';
import { pushFulfillmentToShopify } from '../shopify-app/fulfillment';


export async function processBulkBook(sellerId: string, orderIds: string[]): Promise<any[]> {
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
        ? 'Your KYC is under review. Please wait for admin approval before shipping orders.'
        : sellerUser.kyc_status === 'rejected'
          ? 'Your KYC was rejected. Please contact support to resolve this.'
          : 'Your account is pending KYC verification. Please complete KYC to ship orders.';
    return orderIds.map(id => ({ orderId: id, success: false, message: reason }));
  }

  const results = [];

  // Process sequentially to easily handle wallet state and external API limits
  for (const orderId of orderIds) {
    let shopifyOrderId = null;
    try {
      const order = await queryOne<any>(`SELECT * FROM orders WHERE id = $1 AND seller_id = $2`, [orderId, sellerId]);
      if (order && order.shopify_order_id) shopifyOrderId = order.shopify_order_id;
      if (!order) {
        results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, message: 'Order not found' });
        continue;
      }
      if (order.status !== 'unprocessed') {
        results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, message: `Order is already ${order.status}` });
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
        results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, message: 'Please add a warehouse first before you can ship the order.' });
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
        results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, message: 'No serviceable courier available by priority' });
        continue;
      }

      // ── Wallet check ─────────────────────────────────────────────────────
      const walletRes = await query(
        `SELECT id, balance, COALESCE(credit_outstanding,0) AS credit_outstanding FROM wallets WHERE seller_id = $1`,
        [sellerId],
      );
      if (!walletRes.length) {
        results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, message: 'Wallet not found for seller' });
        continue;
      }

      const wallet = walletRes[0];
      const balance = parseFloat(wallet.balance);
      const outstanding = parseFloat(wallet.credit_outstanding);

      const cfRes = await query(
        `SELECT * FROM credit_facilities WHERE seller_id = $1 AND status = 'active'`, [sellerId],
      );
      const cf = cfRes[0] || null;

      let availableToSpend = balance;
      if (cf) {
        availableToSpend = balance + (parseFloat(cf.credit_limit) - outstanding);
      }

      // Deduct GST-inclusive amount
      const charge = rate.totalFreightWithGst;

      if (availableToSpend < charge) {
        results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, message: `Insufficient wallet balance. Required ₹${charge.toFixed(2)}, available ₹${availableToSpend.toFixed(2)}.` });
        continue;
      }

      const useCredit = cf ? balance < charge : false;

      // ── Deduct wallet and assign courier ─────────────────────────────────
      await withTransaction(async (client) => {
        if (useCredit && cf) {
          const walletPays = Math.min(balance, charge);
          const creditPays = charge - walletPays;
          const balAfter = balance - walletPays;
          const newOutstanding = outstanding + creditPays;
          await client.query(
            `UPDATE wallets SET balance = $1, credit_outstanding = $2 WHERE id = $3`,
            [balAfter, newOutstanding, wallet.id],
          );
          await client.query(
            `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
             VALUES ($1,'credit_utilized',$2,$3,$4,$5,$6)`,
            [wallet.id, charge, balance, balAfter, order.id,
             `Freight on credit — Bulk order ${order.mozopost_order_id}`],
          );
        } else {
          const balBefore = balance;
          const balAfter = balBefore - charge;
          await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [balAfter, wallet.id]);
          await client.query(
            `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
             VALUES ($1,'debit',$2,$3,$4,$5,$6)`,
            [wallet.id, charge, balBefore, balAfter, order.id,
             `Freight (incl. GST ${rate.gstPct}%) — Order ${order.mozopost_order_id}`],
          );
        }

        await client.query(
          `UPDATE orders SET courier_id=$1, auto_allocated=true,
           base_freight=$2, cod_charge=$3, margin_applied=$4, total_freight=$5,
           billed_weight_kg=$6, gst_pct=$7, total_freight_with_gst=$8,
           updated_at=NOW(), status='booked' WHERE id=$9`,
          [rate.courierId, rate.baseFreight, rate.codCharge, rate.marginApplied,
           rate.totalFreight, billedWeight, rate.gstPct, rate.totalFreightWithGst, order.id],
        );
      });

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
          const w2 = await client.query(`SELECT balance, COALESCE(credit_outstanding,0) AS credit_outstanding FROM wallets WHERE id = $1`, [wallet.id]);
          const currBal = parseFloat(w2.rows[0].balance);
          const currOut = parseFloat(w2.rows[0].credit_outstanding);

          if (useCredit && cf) {
            const creditPays = charge - Math.min(balance, charge);
            const walletPays = charge - creditPays;
            const newOutstanding = currOut - creditPays;
            const refBalAfter = currBal + walletPays;
            await client.query(`UPDATE wallets SET balance = $1, credit_outstanding = $2 WHERE id = $3`, [refBalAfter, newOutstanding, wallet.id]);
            await client.query(
              `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
               VALUES ($1,'credit_refunded',$2,$3,$4,$5,$6)`,
              [wallet.id, charge, currBal, refBalAfter, order.id, `Refund: Bulk booking failed for ${order.mozopost_order_id}`]
            );
          } else {
            const refBalAfter = currBal + charge;
            await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [refBalAfter, wallet.id]);
            await client.query(
              `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
               VALUES ($1,'credit',$2,$3,$4,$5,$6)`,
              [wallet.id, charge, currBal, refBalAfter, order.id, `Refund: Bulk booking failed for ${order.mozopost_order_id}`]
            );
          }
        });
        results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, message: booking.error ? `[${rate.courierCode.toUpperCase()} API] ${booking.error}` : 'Courier API rejected booking' });
      } else {
        await query(`UPDATE orders SET status = 'booked', awb_number = $1 WHERE id = $2`, [booking.awbNumber, order.id]);

        // Non-blocking: push fulfillment back to Shopify if this order came from Shopify
        pushFulfillmentToShopify(order.id, booking.awbNumber!, rate.courierCode, rate.courierCode)
          .catch(err => console.error('[bulk-book] Shopify fulfillment push failed:', err));

        results.push({
          orderId,
          shopify_order_id: shopifyOrderId,
          success: true,
          message: `AWB: ${booking.awbNumber}`,
          tracking_number: booking.awbNumber,
          courier: rate.courierName || rate.courierCode
        });
      }
    } catch (err: any) {
      results.push({ orderId, shopify_order_id: shopifyOrderId, success: false, message: err.message || 'Internal error processing order' });
    }
  }

  return results;
}
