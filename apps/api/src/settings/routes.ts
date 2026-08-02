import { Router } from 'express';
import { query, queryOne } from '../db/pool';
import axios from 'axios';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { PAYMENT_CYCLE_LABELS, defaultPaymentCycle } from '../config/payment-cycles';
import { PRICEABLE } from '../rates/repository';

export const settingsRouter = Router();
settingsRouter.use(requireAuth, requireRole('seller'));

/**
 * Upper bound for a courier's position in a seller's priority list. The list is
 * one row per courier the seller was granted, so anything past a couple of dozen
 * is a bad payload rather than a real ordering.
 */
const MAX_COURIER_PRIORITY = 999;

function sellerIdOf(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller');
  return req.user!.sellerId;
}

// ─────────────────────────────────────────────────────────────────
// GET Settings
// ─────────────────────────────────────────────────────────────────
settingsRouter.get('/', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const userId = req.user!.sub;

  const user = await queryOne(`SELECT first_name || ' ' || COALESCE(last_name, '') AS name, email, phone AS phone_number FROM users WHERE id=$1`, [userId]);
  const seller = await queryOne(`SELECT business_name, business_type, gstin, pan, bank_account_name, bank_account_number, bank_ifsc, auto_allocate_courier, company_address, return_address, same_address, gst_verified, gst_trade_name, gst_constitution, gst_status, gst_address, payment_cycle FROM sellers WHERE id=$1`, [sellerId]);

  // `sellers.payment_cycle = NULL` means this seller follows the platform
  // default, so resolve it here — the seller should see the cycle that will
  // actually apply to their settlements, not a blank.
  //
  // Uses the shared `defaultPaymentCycle()` rather than reading the setting
  // inline: that helper case-normalises and validates against the accepted
  // list, so a malformed `global_settings` value falls back cleanly instead of
  // being shown to the seller verbatim (and then failing the label lookup).
  const cycleCode = seller?.payment_cycle || (await defaultPaymentCycle());

  // TPL Priorities list. Must return exactly the same couriers, in the same
  // order, as `effectiveRatesAll` gives the rate card — two lists the seller sees
  // side by side that must never disagree. The rule lives in `PRICEABLE` so both
  // queries test it identically.
  //
  // BEFORE KYC the live set is shown (every active, priceable courier) and access
  // rows are ignored: registration seeds them once, so reading them froze the
  // seller's default list at their signup moment — a courier priced later, or
  // taken down and brought back, never reached them.
  //
  // AFTER KYC the access rows are the authority: only what the Master Admin
  // switched ON. A courier Super Admin has since taken down stays listed with
  // `is_available = false` and sorts last, so the next live courier becomes
  // position 1 while the down one sits at the bottom greyed out — hiding it made
  // their main courier disappear with no explanation. Pre-KYC there is nothing to
  // preserve, so a down courier is filtered out entirely.
  const verified = seller ? (await queryOne<{ ok: boolean }>(
    `SELECT (u.kyc_status = 'verified') AS ok
       FROM sellers s JOIN users u ON u.id = s.user_id WHERE s.id = $1`,
    [sellerId],
  ))?.ok === true : false;

  const couriersRes = await query(
    `SELECT c.id, c.name, c.code,
            COALESCE(mca.priority, c.priority) AS priority,
            (c.status = 'active') AS is_available,
            c.status AS courier_status
     FROM couriers c
     LEFT JOIN merchant_courier_access mca
          ON mca.courier_id = c.id AND mca.seller_id = $1
     WHERE CASE WHEN $2::boolean
                THEN mca.is_enabled IS TRUE
                     AND (
                       EXISTS (SELECT 1 FROM seller_rates sr
                                WHERE sr.seller_id = $1 AND sr.courier_id = c.id
                                  AND sr.is_active = true)
                       OR EXISTS (SELECT 1 FROM global_rates g
                                   WHERE g.courier_id = c.id AND g.is_active = true)
                     )
                ELSE c.status = 'active' AND ${PRICEABLE('c.id')}
           END
     ORDER BY is_available DESC, priority ASC, c.name ASC`,
    [sellerId, verified]
  );

  res.json({
    profile: {
      name: user?.name,
      email: user?.email,
      phone_number: user?.phone_number,
      business_name: seller?.business_name,
      business_type: seller?.business_type,
      gstin: seller?.gstin,
      pan: seller?.pan,
      company_address: seller?.company_address || '',
      return_address: seller?.return_address || '',
      same_address: !!seller?.same_address,
      gst_verified: seller?.gst_verified || false,
      gst_trade_name: seller?.gst_trade_name || '',
      gst_constitution: seller?.gst_constitution || '',
      gst_status: seller?.gst_status || '',
      gst_address: seller?.gst_address || '',
    },
    billing: {
      bank_account_name: seller?.bank_account_name,
      bank_account_number: seller?.bank_account_number,
      bank_ifsc: seller?.bank_ifsc,
    },
    settlement: {
      payment_cycle: cycleCode,
      payment_cycle_label: PAYMENT_CYCLE_LABELS[cycleCode] ?? cycleCode,
      /** true when it comes from the platform default rather than a negotiated cycle. */
      is_platform_default: !seller?.payment_cycle,
    },
    couriers: couriersRes,
    auto_allocate_courier: seller?.auto_allocate_courier,
  });
}));

// ─────────────────────────────────────────────────────────────────
// PATCH Profile
// ─────────────────────────────────────────────────────────────────
settingsRouter.patch('/profile', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const userId = req.user!.sub;
  const { name, phone_number, business_name, business_type, gstin, pan, company_address, return_address, same_address } = req.body;

  if (name !== undefined || phone_number !== undefined) {
    const userFields = [];
    const userParams = [];
    if (name !== undefined) { 
      const parts = name.split(' ');
      userParams.push(parts[0] || ''); userFields.push(`first_name=$${userParams.length}`); 
      userParams.push(parts.slice(1).join(' ')); userFields.push(`last_name=$${userParams.length}`); 
    }
    if (phone_number !== undefined) { userParams.push(phone_number); userFields.push(`phone=$${userParams.length}`); }
    if (userFields.length) {
      userParams.push(userId);
      await query(`UPDATE users SET ${userFields.join(', ')} WHERE id=$${userParams.length}`, userParams);
    }
  }

  if (business_name !== undefined || business_type !== undefined || gstin !== undefined || pan !== undefined || company_address !== undefined || return_address !== undefined || same_address !== undefined) {
    const sellerFields = [];
    const sellerParams = [];
    if (business_name !== undefined) { sellerParams.push(business_name); sellerFields.push(`business_name=$${sellerParams.length}`); }
    if (business_type !== undefined) { sellerParams.push(business_type); sellerFields.push(`business_type=$${sellerParams.length}`); }
    if (gstin !== undefined) { sellerParams.push(gstin); sellerFields.push(`gstin=$${sellerParams.length}`); }
    if (pan !== undefined) { sellerParams.push(pan); sellerFields.push(`pan=$${sellerParams.length}`); }
    if (company_address !== undefined) { sellerParams.push(company_address); sellerFields.push(`company_address=$${sellerParams.length}`); }
    if (return_address !== undefined) { sellerParams.push(return_address); sellerFields.push(`return_address=$${sellerParams.length}`); }
    if (same_address !== undefined) { sellerParams.push(same_address); sellerFields.push(`same_address=$${sellerParams.length}`); }
    if (sellerFields.length) {
      sellerParams.push(sellerId);
      await query(`UPDATE sellers SET ${sellerFields.join(', ')} WHERE id=$${sellerParams.length}`, sellerParams);
    }
  }

  res.json({ message: 'Profile updated' });
}));

// ─────────────────────────────────────────────────────────────────
// POST Verify GST
// ─────────────────────────────────────────────────────────────────
settingsRouter.post('/verify-gst', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const { gstin } = req.body;
  if (!gstin) throw new ApiError(400, 'GSTIN is required');

  const keySecret = process.env.APPYFLOW_KEY_SECRET;
  if (!keySecret) throw new ApiError(500, 'Appyflow key secret not configured');

  try {
    const response = await axios.post('https://appyflow.in/api/verifyGST', {
      key_secret: keySecret,
      gstNo: gstin
    });

    const data = response.data;
    if (data.error) {
      throw new ApiError(400, data.message || 'Invalid GST number');
    }

    const info = data.taxpayerInfo;
    if (!info) {
      throw new ApiError(400, 'Taxpayer info not found in response');
    }

    const tradeName = info.tradeNam || info.lgnm || data.tradeNam || data.lgnm || '';
    const constitution = info.ctb || '';
    const status = info.sts || '';
    
    // Construct address
    const pradr = info.pradr?.addr || {};
    const addrParts = [
      pradr.bno, pradr.st, pradr.loc, pradr.city, pradr.dst, pradr.stcd, pradr.pncd
    ].filter(p => !!p);
    const fullAddress = addrParts.join(', ');

    await query(
      `UPDATE sellers SET 
        gstin=$1, gst_verified=true, gst_trade_name=$2, gst_constitution=$3, gst_status=$4, gst_address=$5 
       WHERE id=$6`,
      [gstin, tradeName, constitution, status, fullAddress, sellerId]
    );

    res.json({
      message: 'GST Verified Successfully',
      gstDetails: {
        gst_trade_name: tradeName,
        gst_constitution: constitution,
        gst_status: status,
        gst_address: fullAddress,
      }
    });

  } catch (error: any) {
    if (error instanceof ApiError) throw error;
    console.error('[GST Verification Error]', error.response?.data || error.message);
    const msg = error.response?.data?.message || error.message || 'Failed to verify GST with external provider';
    throw new ApiError(400, msg);
  }
}));

// ─────────────────────────────────────────────────────────────────
// PATCH Billing
// ─────────────────────────────────────────────────────────────────
settingsRouter.patch('/billing', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const { bank_account_name, bank_account_number, bank_ifsc } = req.body;

  const fields = [];
  const params = [];
  if (bank_account_name !== undefined) { params.push(bank_account_name); fields.push(`bank_account_name=$${params.length}`); }
  if (bank_account_number !== undefined) { params.push(bank_account_number); fields.push(`bank_account_number=$${params.length}`); }
  if (bank_ifsc !== undefined) { params.push(bank_ifsc); fields.push(`bank_ifsc=$${params.length}`); }
  
  if (fields.length) {
    params.push(sellerId);
    await query(`UPDATE sellers SET ${fields.join(', ')} WHERE id=$${params.length}`, params);
  }

  res.json({ message: 'Billing details updated' });
}));

// ─────────────────────────────────────────────────────────────────
// PATCH Couriers
// ─────────────────────────────────────────────────────────────────
/**
 * Sellers may ONLY reorder the couriers they already have access to.
 *
 * Who is switched on is the Master Admin's call (KYC → Courier Access & Seller
 * Rate). Earlier this handler took `is_enabled` straight from the request body
 * and upserted it, so a seller could POST `is_enabled: true` for a courier the
 * sales exec had deliberately left off — or insert an access row for a courier
 * they were never granted. Both are privilege escalation, so the write is now a
 * priority-only UPDATE against rows that already exist and are enabled.
 */
settingsRouter.patch('/couriers', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const { auto_allocate_courier, priorities } = req.body; // priorities: [{ courier_id, priority }]

  if (auto_allocate_courier !== undefined) {
    await query(`UPDATE sellers SET auto_allocate_courier=$1 WHERE id=$2`, [auto_allocate_courier, sellerId]);
  }

  if (Array.isArray(priorities)) {
    for (const p of priorities) {
      // Position must be a small positive integer. Allocation sorts ascending,
      // so a negative priority would jump a courier ahead of everything —
      // letting a seller pin one courier to always win — and an absurd value
      // would break the 1..n numbering the UI relies on.
      const priority = Number(p?.priority);
      if (
        !p?.courier_id ||
        !Number.isInteger(priority) ||
        priority < 1 ||
        priority > MAX_COURIER_PRIORITY
      ) {
        continue;
      }
      // No INSERT and no is_enabled — access itself is admin-owned. A courier
      // that is down platform-wide keeps its stored priority so it drops back
      // into its old slot when Super Admin brings it back up.
      await query(
        `UPDATE merchant_courier_access mca
            SET priority = $3
          WHERE mca.seller_id = $1 AND mca.courier_id = $2 AND mca.is_enabled = true
            AND EXISTS (
              SELECT 1 FROM couriers c WHERE c.id = mca.courier_id AND c.status = 'active'
            )`,
        [sellerId, p.courier_id, priority]
      );
    }
  }

  res.json({ message: 'Courier priorities updated' });
}));
