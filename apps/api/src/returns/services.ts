import { query, queryOne, withTransaction } from '../db/pool';
import { autoAllocateCourier, calculateRate } from '../orders/rating';
import { getAdapter } from '../couriers/adapter';
import { CourierFactory } from '../couriers/core/CourierFactory';

export async function getBulkCourierOptions(sellerId: string, returnIds: string[]) {
  if (!returnIds.length) return [];

  // Fetch all return requests
  const returns = [];
  for (const rid of returnIds) {
    const rr = await queryOne<{ pickup_pincode: string; warehouse_pincode: string; status: string }>(
      `SELECT rr.pickup_pincode, w.pincode as warehouse_pincode, rr.status 
       FROM return_requests rr
       JOIN warehouses w ON w.id = rr.warehouse_id
       WHERE rr.id = $1 AND rr.seller_id = $2`,
      [rid, sellerId]
    );
    if (rr && rr.status === 'draft') returns.push(rr);
  }
  if (!returns.length) return [];

  // Fetch enabled couriers
  const enabledCouriers = await query<{ courier_id: string; priority: number; code: string; name: string }>(
    `SELECT mca.courier_id, mca.priority, c.code, c.name
     FROM merchant_courier_access mca
     JOIN couriers c ON c.id = mca.courier_id
     WHERE mca.seller_id = $1 AND mca.is_enabled = true AND c.status = 'active'`,
    [sellerId]
  );
  if (!enabledCouriers.length) return [];

  const validCouriers: any[] = [];
  
  for (const c of enabledCouriers) {
    let allServiceable = true;
    let totalRate = 0;
    
    for (const rr of returns) {
      try {
        const provider = CourierFactory.getProvider(c.code);
        const svc = await provider.checkServiceability({
          pickup_pincode: rr.warehouse_pincode,
          delivery_pincode: rr.pickup_pincode,
          payment_mode: 'PREPAID',
          weight: 500, // 0.5kg in grams
        });
        
        if (!svc.is_serviceable) {
          allServiceable = false;
          break;
        }

        const rate = await calculateRate({
          courierId: c.courier_id,
          sellerId,
          weightKg: 0.5,
          paymentMode: 'prepaid',
          codAmount: 0,
        });

        if (!rate) {
          allServiceable = false;
          break;
        }
        totalRate += rate.totalFreightWithGst;
      } catch (err) {
        allServiceable = false;
        break;
      }
    }
    
    if (allServiceable) {
      validCouriers.push({
        courierId: c.courier_id,
        courierName: c.name,
        courierCode: c.code,
        totalRateWithGst: totalRate,
        priority: c.priority,
      });
    }
  }

  // Sort by priority (asc) then rate (asc)
  return validCouriers.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.totalRateWithGst - b.totalRateWithGst;
  });
}

export async function processBulkBookReturns(sellerId: string, returnIds: string[], courierId?: string): Promise<any[]> {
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
        ? 'Your KYC is under review. Please wait for admin approval before shipping returns.'
        : sellerUser.kyc_status === 'rejected'
          ? 'Your KYC was rejected. Please contact support to resolve this.'
          : 'Your account is pending KYC verification. Please complete KYC to ship returns.';
    return returnIds.map(id => ({ returnId: id, success: false, message: reason }));
  }

  const results = [];

  for (const returnId of returnIds) {
    try {
      const rr = await queryOne<any>(
        `SELECT rr.*, o.mozopost_order_id, o.consignee_name, o.consignee_phone, o.consignee_email,
                w.id as warehouse_id, w.name as warehouse_name, w.contact_phone as warehouse_phone, 
                w.address_line1 as warehouse_address, w.city as warehouse_city, w.state as warehouse_state, w.pincode as warehouse_pincode
         FROM return_requests rr
         JOIN orders o ON o.id = rr.order_id
         JOIN warehouses w ON w.id = rr.warehouse_id
         WHERE rr.id = $1 AND rr.seller_id = $2`,
        [returnId, sellerId]
      );

      if (!rr) {
        results.push({ returnId, success: false, message: 'Return request not found' });
        continue;
      }

      if (rr.status !== 'draft') {
        results.push({ returnId, success: false, message: `Return is already ${rr.status}` });
        continue;
      }

      // Origin for return is the customer's pickup address
      const originPincode = rr.pickup_pincode;
      // Destination is the seller's warehouse
      const destPincode = rr.warehouse_pincode;
      
      const billedWeight = 0.5; // Default for returns

      let rate: any = null;

      if (courierId) {
        // User manually selected a courier
        const c = await queryOne<{ code: string }>(`SELECT code FROM couriers WHERE id = $1`, [courierId]);
        if (c) {
          // Double check serviceability
          const provider = CourierFactory.getProvider(c.code);
          const svc = await provider.checkServiceability({
            pickup_pincode: destPincode,
            delivery_pincode: originPincode,
            payment_mode: 'PREPAID',
            weight: 500,
          }).catch(() => ({ is_serviceable: false }));
          
          if (svc.is_serviceable) {
            rate = await calculateRate({
              courierId,
              sellerId,
              weightKg: billedWeight,
              paymentMode: 'prepaid',
              codAmount: 0,
            });
          }
        }
      } else {
        rate = await autoAllocateCourier(
          sellerId,
          originPincode,
          destPincode,
          billedWeight,
          'prepaid',
          0,
        );
      }

      if (!rate) {
        results.push({ returnId, success: false, message: 'No serviceable courier available by priority for this route' });
        continue;
      }

      // ── Wallet check ─────────────────────────────────────────────────────
      const walletRes = await query(
        `SELECT id, balance, COALESCE(credit_outstanding,0) AS credit_outstanding FROM wallets WHERE seller_id = $1`,
        [sellerId],
      );
      if (!walletRes.length) {
        results.push({ returnId, success: false, message: 'Wallet not found for seller' });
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
        results.push({ returnId, success: false, message: `Insufficient wallet balance. Required ₹${charge.toFixed(2)}, available ₹${availableToSpend.toFixed(2)}.` });
        continue;
      }

      const useCredit = cf ? balance < charge : false;

      // Book with live courier adapter first before deducting wallet
      const adapter = getAdapter(rate.courierCode);
      const itemsArray = typeof rr.items === 'string' ? JSON.parse(rr.items) : rr.items;
      
      const booking = await adapter.book({
        orderId: rr.order_id,
        mozopostOrderId: rr.mozopost_order_id,
        customer: {
          name: rr.consignee_name,
          phone: rr.consignee_phone,
          email: rr.consignee_email,
        },
        shipping_address: {
          address_line_1: rr.pickup_address,
          city: rr.pickup_city || '',
          state: rr.pickup_state || '',
          postal_code: rr.pickup_pincode,
        },
        originPincode: rr.warehouse_pincode,
        warehouseId: rr.warehouse_id,
        originName: rr.warehouse_name,
        originPhone: rr.warehouse_phone,
        originAddress: rr.warehouse_address,
        originCity: rr.warehouse_city,
        originState: rr.warehouse_state,
        package: { weight: billedWeight },
        payment_mode: 'prepaid',
        cod_amount: 0,
        declared_value: 0,
        items: itemsArray,
        is_reverse: true, // Crucial for reverse pickup routing
      });

      if (!booking.success) {
        results.push({ returnId, success: false, message: `Failed to book pickup with ${rate.courierCode}: ${booking.error}` });
        continue;
      }

      // ── Deduct wallet and update DB ─────────────────────────────────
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
            [wallet.id, charge, balance, balAfter, rr.order_id,
             `Return Freight on credit — Return ${rr.return_id ?? rr.id.slice(0, 8)}`],
          );
        } else {
          const balBefore = balance;
          const balAfter = balBefore - charge;
          await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [balAfter, wallet.id]);
          await client.query(
            `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
             VALUES ($1,'debit',$2,$3,$4,$5,$6)`,
            [wallet.id, charge, balBefore, balAfter, rr.order_id,
             `Return Freight (incl. GST) — Return ${rr.return_id ?? rr.id.slice(0, 8)}`],
          );
        }

        await client.query(
          `UPDATE return_requests SET 
             courier_id = $1, awb_number = $2, status = 'pickup_scheduled'
           WHERE id = $3`,
          [rate.courierId, booking.awbNumber, rr.id]
        );
      });

      results.push({ returnId, success: true });
    } catch (err: any) {
      results.push({ returnId, success: false, message: err.message });
    }
  }

  return results;
}
