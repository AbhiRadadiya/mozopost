import { Router } from 'express';
import { query, queryOne } from '../db/pool';
import axios from 'axios';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { PAYMENT_CYCLE_LABELS, defaultPaymentCycle } from '../config/payment-cycles';
import { PRICEABLE } from '../rates/repository';
import {
  IDENTIFIER_RULES,
  IdentifierKind,
  normaliseIdentifier,
} from '../config/identifiers';
import { discardReplacedFiles } from '../storage/replace';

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

/**
 * What a seller may no longer change once Master Admin has verified them.
 *
 * These are the values the verification was ABOUT — the exec checked this GSTIN,
 * this PAN, this Aadhaar, this address against the documents on screen. Letting
 * the seller edit them afterwards would mean a verified account quietly carrying
 * details nobody ever checked, and the badge would say otherwise.
 *
 * Everything else on the profile stays open: return address, business type and
 * the label settings are operational, not identity, and a seller should not need
 * a support ticket to fix a typo in one.
 *
 * Admin is not subject to this — Onboard & Approve and Sellers → Edit write the
 * same columns through their own routes precisely so corrections stay possible.
 */
const KYC_LOCKED_FIELDS: Record<string, string> = {
  business_name: 'Company name',
  phone: 'Phone number',
  gstin: 'GSTIN',
  pan: 'PAN',
  aadhaar_number: 'Aadhaar number',
  aadhaar_front_url: 'Aadhaar (front)',
  aadhaar_back_url: 'Aadhaar (back)',
  pan_front_url: 'PAN card',
  company_address: 'Company address',
  // The settlement account. Locked for the same reason as the rest, and with the
  // sharpest consequence if it is not: COD remittance pays out to whatever is on
  // this row, so a verified seller who could edit it could redirect their own
  // money — or have it redirected for them by anyone who took over the account.
  bank_account_name: 'Bank account holder',
  bank_account_number: 'Bank account number',
  bank_ifsc: 'Bank IFSC',
};

/**
 * Refuses a seller's own edit to anything the verification covered.
 *
 * Call BEFORE writing. Nothing in these handlers is transactional, so a check
 * placed after the first update has already saved half the request by the time
 * it refuses the rest.
 *
 * `proposed` holds the value each column would land on, already normalised the
 * same way the write normalises it — an `undefined` entry means the request does
 * not touch that column.
 *
 * Values are COMPARED, not merely detected: the profile form posts every field
 * on every save, so a seller changing their return address sends an unchanged
 * GSTIN along with it. Refusing on presence would lock them out of the fields
 * that are still theirs to edit.
 *
 * Admin routes do not go through here — Onboard & Approve and Sellers → Edit
 * write these columns directly, which is what keeps corrections possible.
 */
async function assertKycUnlocked(
  sellerId: string,
  proposed: Record<string, unknown>,
): Promise<void> {
  const verified = await queryOne<{ ok: boolean }>(
    `SELECT (u.kyc_status = 'verified') AS ok
       FROM sellers s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1`,
    [sellerId],
  );
  if (!verified?.ok) return;

  const stored = await queryOne<Record<string, string | null>>(
    `SELECT s.business_name, s.gstin, s.pan, s.aadhaar_number, s.aadhaar_front_url,
            s.aadhaar_back_url, s.pan_front_url, s.company_address,
            s.bank_account_name, s.bank_account_number, s.bank_ifsc, u.phone
       FROM sellers s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1`,
    [sellerId],
  );

  const attempted = Object.entries(KYC_LOCKED_FIELDS)
    .filter(([column]) => {
      const next = proposed[column];
      if (next === undefined) return false;
      return String(next ?? '') !== String(stored?.[column] ?? '');
    })
    .map(([, label]) => label);

  if (attempted.length) {
    throw new ApiError(
      403,
      `${attempted.join(', ')} cannot be changed after KYC verification. ` +
        'Raise a support ticket and an administrator will update it for you.',
    );
  }
}


/**
 * Normalise and check one identifier against the shared rules.
 *
 * The seller's form used to mask Aadhaar and uppercase PAN in the browser and
 * send whatever it had; GSTIN, IFSC and the account number were never checked at
 * all. Master Admin validates all of them, so the same value could be rejected
 * from one screen and accepted from the other. Both go through this table now.
 *
 * Blank means "clear it" rather than "invalid" — a seller part-way through
 * filling their profile is not an error.
 */
function checkIdentifier(
  kind: IdentifierKind,
  raw: unknown,
): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const value = normaliseIdentifier(kind, String(raw));
  if (value === '') return null;
  const { pattern, message } = IDENTIFIER_RULES[kind];
  if (!pattern.test(value)) throw new ApiError(400, message);
  return value;
}

// ─────────────────────────────────────────────────────────────────
// GET Settings
// ─────────────────────────────────────────────────────────────────
settingsRouter.get('/', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const userId = req.user!.sub;

  const user = await queryOne(`SELECT first_name || ' ' || COALESCE(last_name, '') AS name, email, phone AS phone_number, kyc_status FROM users WHERE id=$1`, [userId]);
  const seller = await queryOne(`SELECT business_name, business_type, gstin, pan, bank_account_name, bank_account_number, bank_ifsc, auto_allocate_courier, company_address, return_address, same_address, gst_verified, gst_trade_name, gst_constitution, gst_status, gst_address, payment_cycle, aadhaar_number, aadhaar_front_url, aadhaar_back_url, pan_front_url FROM sellers WHERE id=$1`, [sellerId]);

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
      /**
       * Drives the read-only state on the KYC fields. The API refuses the change
       * regardless, but a disabled input with a reason beats a form that looks
       * editable and then throws a 403 on save.
       */
      kyc_status: user?.kyc_status || 'pending',
      kyc_locked: user?.kyc_status === 'verified',
      aadhaar_number: seller?.aadhaar_number || '',
      aadhaar_front_url: seller?.aadhaar_front_url || '',
      aadhaar_back_url: seller?.aadhaar_back_url || '',
      pan_front_url: seller?.pan_front_url || '',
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
  const {
    name, phone_number, business_name, business_type, gstin, pan,
    company_address, return_address, same_address,
    // KYC Documents. These were collected by the form and then dropped here —
    // the seller saw "Saved" while the number and both uploaded card images went
    // nowhere. `pan_number` is the KYC-section input for the same value as
    // `pan`; it is only sent when typed, so it wins when present.
    aadhaar_number, aadhaar_front_url, aadhaar_back_url, pan_number, pan_front_url,
  } = req.body;

  await assertKycUnlocked(sellerId, {
    business_name,
    phone: phone_number,
    gstin: gstin === undefined ? undefined : normaliseIdentifier('gstin', String(gstin ?? '')),
    pan:
      pan_number !== undefined
        ? normaliseIdentifier('pan', String(pan_number ?? ''))
        : pan === undefined
          ? undefined
          : normaliseIdentifier('pan', String(pan ?? '')),
    aadhaar_number:
      aadhaar_number === undefined
        ? undefined
        : normaliseIdentifier('aadhaar', String(aadhaar_number ?? '')),
    aadhaar_front_url,
    aadhaar_back_url,
    pan_front_url,
    company_address,
  });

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

  /**
   * Body key → column, so adding a field is one line rather than another `if`.
   * Everything here lives on `sellers`; `name`/`phone_number` went to `users`
   * above.
   */
  // `pan_number` is the KYC-section alias for the same column; it only arrives
  // when typed, so it wins when both are present.
  const cleanGstin = checkIdentifier('gstin', gstin);
  const incoming: Record<string, unknown> = {
    business_name,
    business_type,
    gstin: cleanGstin,
    pan: checkIdentifier('pan', pan_number !== undefined ? pan_number : pan),
    company_address,
    return_address,
    same_address,
    aadhaar_number: checkIdentifier('aadhaar', aadhaar_number),
    aadhaar_front_url,
    aadhaar_back_url,
    pan_front_url,
  };

  // A changed GSTIN has not been re-verified with Appyflow, so the verified flag
  // and everything derived from it has to go. Without this a seller could verify
  // one GSTIN, swap in another, and keep the verified badge — which decides the
  // address printed on their tax invoice.
  if (gstin !== undefined) {
    await query(
      `UPDATE sellers
          SET gst_verified = false, gst_trade_name = '', gst_constitution = '',
              gst_status = '', gst_address = ''
        WHERE id = $1 AND COALESCE(gstin, '') <> COALESCE($2::text, '')`,
      // Compare the normalised value, otherwise retyping the same GSTIN in
      // lower case reads as a change and drops a valid verification.
      [sellerId, cleanGstin ?? null],
    );
  }

  const sellerFields: string[] = [];
  const sellerParams: unknown[] = [];
  for (const [column, value] of Object.entries(incoming)) {
    if (value === undefined) continue;
    sellerParams.push(value);
    sellerFields.push(`${column}=$${sellerParams.length}`);
  }
  if (sellerFields.length) {
    // Re-uploading a card writes a new object and repoints the row at it. Read
    // what was there first so the superseded file can be removed afterwards —
    // otherwise every replacement leaves an unreachable copy in the bucket.
    const DOC_COLUMNS = ['aadhaar_front_url', 'aadhaar_back_url', 'pan_front_url'] as const;
    const before = await queryOne<Record<string, string | null>>(
      `SELECT ${DOC_COLUMNS.join(', ')} FROM sellers WHERE id=$1`,
      [sellerId],
    );

    sellerParams.push(sellerId);
    await query(
      `UPDATE sellers SET ${sellerFields.join(', ')}, updated_at=NOW() WHERE id=$${sellerParams.length}`,
      sellerParams,
    );

    if (before) {
      const after = await queryOne<Record<string, string | null>>(
        `SELECT ${DOC_COLUMNS.join(', ')} FROM sellers WHERE id=$1`,
        [sellerId],
      );
      discardReplacedFiles(
        DOC_COLUMNS.map((c) => before[c]),
        DOC_COLUMNS.map((c) => after?.[c] ?? null),
      );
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

  // Same rules Master Admin applies in Onboard & Approve — a settlement account
  // that fails there must not be storable from here.
  const incoming: Record<string, unknown> = {
    bank_account_name,
    bank_account_number: checkIdentifier('bankAccount', bank_account_number),
    bank_ifsc: checkIdentifier('ifsc', bank_ifsc),
  };

  // Frozen once verified. Checked before the write, and against the stored
  // values, so re-saving the same account is not mistaken for a change.
  await assertKycUnlocked(sellerId, incoming);

  const fields: string[] = [];
  const params: unknown[] = [];
  for (const [column, value] of Object.entries(incoming)) {
    if (value === undefined) continue;
    params.push(value);
    fields.push(`${column}=$${params.length}`);
  }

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
