import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import {
  PAYMENT_CYCLES,
  SELECTABLE_PAYMENT_CYCLES,
  defaultPaymentCycle,
} from '../config/payment-cycles';
import { BILLING_MODES, DEFAULT_BILLING_MODE } from '../config/billing-modes';
import { identifierField } from '../config/identifiers';
import { creditWallet, debitWallet } from '../wallet/ledger';
import { PRICEABLE } from '../rates/repository';
// ════════════════════════════════════════════════════════════
// COURIERS — accessible to authenticated sellers (read-only list)
// ════════════════════════════════════════════════════════════
export const couriersRouter = Router();
couriersRouter.use(requireAuth);

couriersRouter.get(
  '/',
  ah(async (req: AuthedRequest, res) => {
    let rows;
    if (req.user!.role === 'seller' && req.user!.sellerId) {
      rows = await query(
        `SELECT c.*, mca.is_enabled, mca.priority as merchant_priority
         FROM couriers c
         LEFT JOIN merchant_courier_access mca ON mca.courier_id = c.id AND mca.seller_id = $1
         ORDER BY c.priority DESC`,
        [req.user!.sellerId],
      );
    } else {
      rows = await query(`SELECT * FROM couriers ORDER BY priority DESC`);
    }
    res.json({ couriers: rows });
  }),
);

// Seller rate cards moved to GET /api/v1/rates/my-rates (see src/rates/routes.ts)

// ════════════════════════════════════════════════════════════
// MASTER ADMIN — merchant management, margins, wallet control, COD
// ════════════════════════════════════════════════════════════
export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole('master_admin', 'super_admin'));

/**
 * GET /platform-defaults
 * Values Super Admin owns that Master Admin needs while onboarding a seller.
 * The KYC modal pre-selects `defaultPaymentCycle` for any seller who has no
 * cycle of their own yet.
 */
adminRouter.get(
  '/platform-defaults',
  ah(async (_req, res) => {
    const cyclesRes = await query(`SELECT * FROM payment_cycles ORDER BY created_at ASC`);
    res.json({
      defaultPaymentCycle: await defaultPaymentCycle(),
      selectablePaymentCycles: cyclesRes,
      defaultBillingMode: DEFAULT_BILLING_MODE,
    });
  }),
);



adminRouter.get(
  '/merchants',
  ah(async (req, res) => {
    const rows = await query(
      `SELECT s.id, s.business_name, s.gstin, s.pan, s.bank_account_name, s.bank_account_number,
              s.bank_ifsc, s.payment_cycle,
              s.aadhaar_number, s.aadhaar_front_url, s.aadhaar_back_url, s.pan_front_url,
              -- Filled by the seller's GST verification, which writes the address
              -- the GST portal holds into its own column. The onboarding modal
              -- falls back to it when the seller never typed a company address.
              s.gst_address, s.gst_verified,
              s.account_manager_id, s.sales_manager_id, s.created_at, s.is_prime, s.billing_mode, s.credit_limit,
              u.email, u.phone, u.status, u.kyc_status, u.first_name, u.last_name,
              s.merchant_level, s.company_address,
              w.balance as wallet_balance,
              (SELECT COUNT(*) FROM orders o WHERE o.seller_id = s.id) as order_count,
              (SELECT COALESCE(SUM(declared_value), 0) FROM orders o WHERE o.seller_id = s.id AND o.status != 'cancelled') as gmv,
              (SELECT COUNT(*) FROM orders o WHERE o.seller_id = s.id AND o.status IN ('rto_initiated', 'rto_in_transit', 'rto_delivered')) as rto_count
       FROM sellers s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN wallets w ON w.seller_id = s.id
       ORDER BY s.created_at DESC`,
    );
    res.json({ merchants: rows });
  }),
);

adminRouter.post(
  '/merchants',
  ah(async (req, res) => {
    const { businessName, ownerName, email, phone, gstin, city, password } = req.body;
    
    // Check if email exists
    const exists = await queryOne(`SELECT id FROM users WHERE email = $1`, [email]);
    if (exists) throw new ApiError(409, 'Email already registered');

    // Hash password
    const bcrypt = require('bcryptjs');
    const passwordHash = await bcrypt.hash(password || 'password123', 10);

    await withTransaction(async (client) => {
      // Get tenant
      const tenant = await client.query(`SELECT id FROM tenants WHERE slug = 'mozopost' LIMIT 1`);
      const tenantId = tenant.rows[0].id;

      // 1. Create User
      const [firstName, ...lastNameParts] = (ownerName || '').split(' ');
      const lastName = lastNameParts.join(' ');
      const userRes = await client.query(
        `INSERT INTO users (tenant_id, email, password_hash, role, first_name, last_name, status, kyc_status, phone)
         VALUES ($1, $2, $3, 'seller', $4, $5, 'pending_kyc', 'pending', $6) RETURNING id`,
        [tenantId, email, passwordHash, firstName || '', lastName || '', phone]
      );
      const userId = userRes.rows[0].id;

      // 2. Default Level
      const level = 1;

      // 3. Create Seller
      const sellerRes = await client.query(
        `INSERT INTO sellers (user_id, business_name, phone, gstin, company_address, merchant_level)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [userId, businessName, phone, gstin, city, level]
      );
      const sellerId = sellerRes.rows[0].id;

      // 4. Create Wallet
      await client.query(`INSERT INTO wallets (seller_id, balance) VALUES ($1, 0)`, [sellerId]);

      // 5. Seed the seller's courier order with every currently priceable courier.
      // Uses the same PRICEABLE guard as self-registration (auth/routes.ts) so that
      // admin-created sellers only see couriers that have both a base rate (cost price)
      // AND a global rate (default sell price) — identical to what a self-registered
      // seller receives. Priority is row-number ordered (not the raw couriers.priority
      // value) to avoid gaps and ties in auto-allocation.
      await client.query(
        `INSERT INTO merchant_courier_access (seller_id, courier_id, is_enabled, priority)
         SELECT $1, c.id, true,
                ROW_NUMBER() OVER (ORDER BY c.priority ASC, c.name ASC)
           FROM couriers c
          WHERE c.status = 'active' AND ${PRICEABLE('c.id')}`,
        [sellerId],
      );
    });

    res.status(201).json({ message: 'Seller onboarded successfully' });
  })
);

adminRouter.get(
  '/merchants/:sellerId/modal-stats',
  ah(async (req, res) => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const stats = await queryOne(
      `SELECT 
        (SELECT COALESCE(SUM(declared_value), 0) FROM orders WHERE seller_id = $1 AND created_at >= $2 AND status != 'cancelled') as gmv_30d,
        (SELECT COUNT(*) FROM orders WHERE seller_id = $1 AND created_at >= $2 AND status != 'cancelled') as orders_30d,
        (SELECT COUNT(*) FROM orders WHERE seller_id = $1 AND created_at >= $2 AND status IN ('rto_initiated', 'rto_in_transit', 'rto_delivered')) as rto_30d,
        (SELECT COUNT(*) FROM merchant_courier_access WHERE seller_id = $1) as active_couriers,
        s.created_at as joined_at,
        u.kyc_status,
        s.bank_account_number
       FROM sellers s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = $1`,
       [req.params.sellerId, thirtyDaysAgo]
    );

    res.json({ stats });
  })
);

// ── Issue #15: Admin impersonation — Login as seller ──
adminRouter.post(
  '/merchants/:sellerId/impersonate',
  ah(async (req: AuthedRequest, res) => {
    const { sellerId } = req.params;
    const row = await queryOne<{ user_id: string; email: string; role: string }>(
      `SELECT u.id as user_id, u.email, u.role 
       FROM sellers s 
       JOIN users u ON u.id = s.user_id 
       WHERE s.id = $1`,
      [sellerId]
    );
    if (!row) throw new ApiError(404, 'Seller not found');

    const { signAccessToken } = require('../auth/jwt');
    const impersonationToken = signAccessToken({
      sub: row.user_id,
      email: row.email,
      role: 'seller',
      sellerId,
      impersonatedBy: req.user!.sub,
    });
    // Short-lived token for impersonation (15 minutes override at sign time)
    const jwt = require('jsonwebtoken');
    const { env } = require('../config/env');
    const shortToken = jwt.sign(
      { sub: row.user_id, email: row.email, role: 'seller', sellerId, impersonatedBy: req.user!.sub },
      env.JWT_SECRET,
      { expiresIn: '15m' }
    );

    // Log this impersonation event for Master Admin auditing
    await query(`
      INSERT INTO admin_impersonation_logs (admin_email, admin_user_id, seller_id)
      VALUES ($1, $2, $3)
    `, [req.user!.email, req.user!.sub, sellerId]);

    res.json({ token: shortToken, email: row.email, sellerId });
  })
);

adminRouter.patch(
  '/merchants/:sellerId/status',
  ah(async (req, res) => {
    const { status } = req.body; // 'active' | 'suspended'
    const seller = await queryOne<{ user_id: string }>(`SELECT user_id FROM sellers WHERE id = $1`, [req.params.sellerId]);
    if (!seller) throw new ApiError(404, 'Merchant not found');
    await query(`UPDATE users SET status = $1 WHERE id = $2`, [status, seller.user_id]);
    res.json({ message: `Merchant status updated to ${status}` });
  }),
);

const KYC_STATUSES = ['pending', 'submitted', 'verified', 'rejected'] as const;

/**
 * Three distinct meanings, all of which matter:
 *   omitted  → leave the seller's cycle untouched (Reject does this)
 *   null     → clear it, so the seller follows the platform default
 *   'D1'/…   → pin this cycle to this seller only
 * Legacy casing ('Weekly') is normalised before validation.
 */
const paymentCycleField = z.preprocess(
  (v) => {
    if (v === null || v === undefined) return v;
    const s = String(v);
    return PAYMENT_CYCLES.find((c) => c.toLowerCase() === s.toLowerCase()) ?? s;
  },
  z.union([z.enum(PAYMENT_CYCLES), z.null()]).optional(),
);

/**
 * A free-text seller field: trimmed, and blank collapsed to NULL so "missing"
 * is one value in the DB rather than two ('' and NULL) that read differently.
 * Length caps mirror the columns, so a long paste is a 400 and not a 500.
 */
const sellerText = (max: number) =>
  z.preprocess(
    (v) => {
      if (v === null || v === undefined) return v;
      const s = String(v).trim();
      return s === '' ? null : s;
    },
    z.string().max(max).nullable().optional(),
  );

/**
 * Step ① of the onboarding modal — the seller's own business details.
 *
 * These used to be read-only labels with a tick box beside each one, which meant
 * an exec could confirm a GSTIN that was blank. They are editable inputs now, so
 * a wrong or missing value is fixed in place instead of blocking onboarding.
 */
const profileShape = {
  businessName: sellerText(255),
  /** Written to `users.phone` and mirrored onto `sellers.phone` — see saveSellerTerms. */
  phone: identifierField('phone'),
  /** `users.email`. This is the seller's login, so a clash is a 409, not a 500. */
  email: z.preprocess(
    (v) => {
      if (v === null || v === undefined) return v;
      const s = String(v).trim().toLowerCase();
      return s === '' ? null : s;
    },
    z.string().email('Enter a valid email address').max(255).nullable().optional(),
  ),
  gstin: identifierField('gstin'),
  pan: identifierField('pan'),
  aadhaarNumber: identifierField('aadhaar'),
  bankAccountName: sellerText(255),
  bankAccountNumber: identifierField('bankAccount'),
  bankIfsc: identifierField('ifsc'),
  companyAddress: sellerText(1000),
};

/** The commercial terms an exec sets while onboarding — no KYC verdict. */
const termsShape = {
  paymentCycle: paymentCycleField,
  billingMode: z.enum(BILLING_MODES).optional(),
  creditLimit: z.coerce.number().min(0).optional(),
  isPrime: z.boolean().optional(),
  accountManagerId: z.string().uuid().nullable().optional(),
  salesManagerId: z.string().uuid().nullable().optional(),
};

const kycSchema = z.object({
  kycStatus: z.enum(KYC_STATUSES),
  reason: z.string().optional(),
  ...termsShape,
  ...profileShape,
});

const termsSchema = z.object({ ...termsShape, ...profileShape });

/**
 * Writes the onboarding modal's seller details + commercial terms. Shared by the
 * KYC verdict route and the terms-only route so the two can never drift.
 *
 * Each "…Provided" flag decides whether that column is written at all, because
 * the value itself may legitimately be NULL — that is how a cycle goes back to
 * inheriting the platform default, or a GSTIN is cleared for an unregistered
 * business. `COALESCE` cannot express that difference; a CASE can.
 *
 * Every column expression below reads the OLD row, so the `gst_verified` reset
 * can compare the incoming GSTIN against the stored one in the same statement.
 */
async function saveSellerTerms(
  client: import('pg').PoolClient,
  sellerId: string,
  dto: z.infer<typeof termsSchema>,
  actorUserId: string,
) {
  // `sellers.business_name` is NOT NULL. Blank collapses to null in the schema,
  // which would surface as a constraint violation 500 rather than telling the
  // exec they cleared a required field.
  if (dto.businessName === null) {
    throw new ApiError(400, 'Company name cannot be blank');
  }

  // ── users: login email and phone ──────────────────────────────
  // Both live on `users`, not `sellers`. `sellers.phone` exists too and the
  // seller's own profile reads `users.phone`, so the write below mirrors it —
  // otherwise a number changed here would never reach the seller's screen.
  if (dto.email !== undefined || dto.phone !== undefined) {
    const owner = await client.query<{ user_id: string }>(
      `SELECT user_id FROM sellers WHERE id = $1`,
      [sellerId],
    );
    const userId = owner.rows[0]?.user_id;
    if (!userId) throw new ApiError(404, 'Seller has no user account');

    if (dto.email !== undefined) {
      if (dto.email === null) throw new ApiError(400, 'Email cannot be blank — it is the login');
      // The UNIQUE index would surface as a 500. Check first so the exec is told
      // which account already owns the address.
      const clash = await client.query(`SELECT id FROM users WHERE email = $1 AND id <> $2`, [
        dto.email,
        userId,
      ]);
      if (clash.rowCount) throw new ApiError(409, `${dto.email} is already used by another account`);
    }

    await client.query(
      `UPDATE users SET
         email      = CASE WHEN $1::boolean THEN $2::text ELSE email END,
         phone      = CASE WHEN $3::boolean THEN $4::text ELSE phone END,
         updated_at = NOW()
       WHERE id = $5`,
      [dto.email !== undefined, dto.email ?? null, dto.phone !== undefined, dto.phone ?? null, userId],
    );
  }

  // A changed GSTIN has not been through Appyflow, so the verified flag and
  // everything derived from it must go — otherwise an unverified number keeps
  // printing as verified on the seller's tax invoice. Runs BEFORE the write
  // below so it can still see the stored GSTIN to compare against.
  if (dto.gstin !== undefined) {
    await client.query(
      `UPDATE sellers
          SET gst_verified     = false,
              gst_trade_name   = '',
              gst_constitution = '',
              gst_status       = '',
              gst_address      = ''
        WHERE id = $1
          AND COALESCE(gstin, '') <> COALESCE($2::text, '')`,
      [sellerId, dto.gstin ?? null],
    );
  }

  await client.query(
    `UPDATE sellers SET
       payment_cycle       = CASE WHEN $1::boolean  THEN $2::text  ELSE payment_cycle       END,
       billing_mode        = COALESCE($3, billing_mode),
       credit_limit        = COALESCE($4, credit_limit),
       is_prime            = COALESCE($5, is_prime),
       account_manager_id  = $6,
       sales_manager_id    = $7,
       business_name       = CASE WHEN $9::boolean  THEN $10::text ELSE business_name       END,
       -- Mirrors users.phone so the seller sees the same number they were given.
       phone               = CASE WHEN $11::boolean THEN $12::text ELSE phone               END,
       gstin               = CASE WHEN $13::boolean THEN $14::text ELSE gstin               END,
       pan                 = CASE WHEN $15::boolean THEN $16::text ELSE pan                 END,
       aadhaar_number      = CASE WHEN $17::boolean THEN $18::text ELSE aadhaar_number      END,
       bank_account_name   = CASE WHEN $19::boolean THEN $20::text ELSE bank_account_name   END,
       bank_account_number = CASE WHEN $21::boolean THEN $22::text ELSE bank_account_number END,
       bank_ifsc           = CASE WHEN $23::boolean THEN $24::text ELSE bank_ifsc           END,
       company_address     = CASE WHEN $25::boolean THEN $26::text ELSE company_address     END,
       updated_at          = NOW()
     WHERE id = $8`,
    [
      dto.paymentCycle !== undefined,
      dto.paymentCycle ?? null,
      dto.billingMode ?? null,
      dto.creditLimit ?? null,
      dto.isPrime ?? null,
      dto.accountManagerId ?? null,
      dto.salesManagerId ?? null,
      sellerId,
      dto.businessName !== undefined,
      dto.businessName ?? null,
      dto.phone !== undefined,
      dto.phone ?? null,
      dto.gstin !== undefined,
      dto.gstin ?? null,
      dto.pan !== undefined,
      dto.pan ?? null,
      dto.aadhaarNumber !== undefined,
      dto.aadhaarNumber ?? null,
      dto.bankAccountName !== undefined,
      dto.bankAccountName ?? null,
      dto.bankAccountNumber !== undefined,
      dto.bankAccountNumber ?? null,
      dto.bankIfsc !== undefined,
      dto.bankIfsc ?? null,
      dto.companyAddress !== undefined,
      dto.companyAddress ?? null,
    ],
  );

  // The booking engine reads credit from `credit_facilities`, not
  // `sellers.credit_limit` — keep the two in sync so a limit set during
  // onboarding actually lets the seller draw on credit. No billing_cycle
  // here: a credit facility settles on the seller's own payment_cycle.
  if (dto.creditLimit !== undefined) {
    await client.query(
      `INSERT INTO credit_facilities (seller_id, credit_limit, status, assigned_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (seller_id) DO UPDATE
         SET credit_limit = EXCLUDED.credit_limit,
             status       = EXCLUDED.status,
             updated_at   = NOW()`,
      [sellerId, dto.creditLimit, dto.creditLimit > 0 ? 'active' : 'removed', actorUserId],
    );
  }

  // An onboarded seller must have a wallet, otherwise booking fails later.
  await client.query(
    `INSERT INTO wallets (seller_id, balance) VALUES ($1, 0)
     ON CONFLICT (seller_id) DO NOTHING`,
    [sellerId],
  );
}

/**
 * PATCH /merchants/:sellerId/terms
 *
 * Re-saves an already-onboarded seller's commercial terms — this is what
 * Sellers → Edit calls. Deliberately separate from the KYC route: that one
 * forces `users.status = kycStatus === 'verified' ? 'active' : 'pending_kyc'`,
 * so editing a suspended seller's payment cycle through it would silently
 * un-suspend them. Nothing here touches `users`.
 */
adminRouter.patch(
  '/merchants/:sellerId/terms',
  ah(async (req: AuthedRequest, res) => {
    const dto = termsSchema.parse(req.body);
    const { sellerId } = req.params;

    const seller = await queryOne<{ id: string }>(`SELECT id FROM sellers WHERE id = $1`, [
      sellerId,
    ]);
    if (!seller) throw new ApiError(404, 'Seller not found');

    await withTransaction((client) => saveSellerTerms(client, sellerId, dto, req.user!.sub));

    res.json({ message: 'Seller terms updated' });
  }),
);

/* ══════════════════════════════════════════════════════════════
   SELLER WAREHOUSES (admin view)

   The seller's own /api/v1/warehouses is seller-scoped, so onboarding could not
   see a pickup address at all. Read and correct only: an exec on the call fixes
   a wrong pincode or a missing contact number, but creating and removing a
   pickup address stays with the seller — one the platform invented is one they
   never agreed to ship from, and removing one changes where live orders are
   collected.

   Routes are nested under the seller on purpose: ownership comes from the path
   rather than a lookup, so a guessed warehouse id cannot touch another seller.
   ══════════════════════════════════════════════════════════════ */

const updateWarehouseSchema = z
  .object({
    name: z.string().trim().min(1, 'Warehouse name is required').max(255),
    contactName: z.string().trim().max(255).optional().nullable(),
    contactPhone: z.string().trim().max(20).optional().nullable(),
    addressLine1: z.string().trim().min(1, 'Address is required'),
    city: z.string().trim().min(1, 'City is required').max(100),
    state: z.string().trim().min(1, 'State is required').max(100),
    pincode: z.string().trim().regex(/^\d{6}$/, 'Pincode must be exactly 6 digits'),
    isDefault: z.boolean().optional(),
  })
  .partial();

const WAREHOUSE_COLUMNS = `id, name, contact_name, contact_phone, address_line1,
                           city, state, pincode, is_default, is_active, created_at`;

async function assertSellerExists(sellerId: string) {
  const seller = await queryOne(`SELECT id FROM sellers WHERE id = $1`, [sellerId]);
  if (!seller) throw new ApiError(404, 'Seller not found');
}

adminRouter.get(
  '/merchants/:sellerId/warehouses',
  ah(async (req, res) => {
    await assertSellerExists(req.params.sellerId);
    const warehouses = await query(
      `SELECT ${WAREHOUSE_COLUMNS} FROM warehouses
        WHERE seller_id = $1 AND is_active = true
        ORDER BY is_default DESC, created_at DESC`,
      [req.params.sellerId],
    );
    res.json({ warehouses });
  }),
);

adminRouter.patch(
  '/merchants/:sellerId/warehouses/:id',
  ah(async (req, res) => {
    const { sellerId, id } = req.params;
    const dto = updateWarehouseSchema.parse(req.body);

    const columns: Record<string, unknown> = {
      name: dto.name,
      contact_name: dto.contactName,
      contact_phone: dto.contactPhone,
      address_line1: dto.addressLine1,
      city: dto.city,
      state: dto.state,
      pincode: dto.pincode,
      is_default: dto.isDefault,
    };

    const warehouse = await withTransaction(async (client) => {
      const owned = await client.query(
        `SELECT id FROM warehouses WHERE id = $1 AND seller_id = $2`,
        [id, sellerId],
      );
      if (!owned.rowCount) throw new ApiError(404, 'Warehouse not found for this seller');

      if (dto.isDefault) {
        await client.query(
          `UPDATE warehouses SET is_default = false WHERE seller_id = $1 AND id <> $2`,
          [sellerId, id],
        );
      }

      const sets: string[] = [];
      const params: unknown[] = [];
      for (const [column, value] of Object.entries(columns)) {
        if (value === undefined) continue;
        params.push(value);
        sets.push(`${column} = $${params.length}`);
      }
      if (!sets.length) throw new ApiError(400, 'No fields to update');

      params.push(id);
      const updated = await client.query(
        `UPDATE warehouses SET ${sets.join(', ')} WHERE id = $${params.length}
         RETURNING ${WAREHOUSE_COLUMNS}`,
        params,
      );
      return updated.rows[0];
    });

    res.json({ message: 'Warehouse updated', warehouse });
  }),
);

adminRouter.patch(
  '/merchants/:sellerId/kyc',
  ah(async (req: AuthedRequest, res) => {
    const dto = kycSchema.parse(req.body);
    const { sellerId } = req.params;

    const seller = await queryOne<{ user_id: string }>(
      `SELECT user_id FROM sellers WHERE id = $1`,
      [sellerId],
    );
    if (!seller) throw new ApiError(404, 'Seller not found');

    // Only a verified seller becomes active; everything else stays gated.
    const newUserStatus = dto.kycStatus === 'verified' ? 'active' : 'pending_kyc';

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE users SET kyc_status = $1, status = $2, kyc_rejection_reason = $3, updated_at = NOW()
          WHERE id = $4`,
        [dto.kycStatus, newUserStatus, dto.kycStatus === 'rejected' ? dto.reason || null : null, seller.user_id],
      );

      // Commercial terms are saved independently of the verdict — a "Hold"
      // must not lose the cycle the exec already entered.
      await saveSellerTerms(client, sellerId, dto, req.user!.sub);
    });

    res.json({ message: `KYC ${dto.kycStatus}`, paymentCycle: dto.paymentCycle });
  }),
);

adminRouter.post(
  '/wallets/:sellerId/adjust',
  ah(async (req: AuthedRequest, res) => {
    // `amount` used to be taken straight off the body. A JSON string slipped
    // through the `amount <= 0` guard and then `balance + "500"` concatenated,
    // turning ₹1000 into ₹1000500. Coerce and validate before it reaches money.
    const { amount: amt, type } = z
      .object({
        amount: z.coerce.number().positive('amount must be positive').max(10_000_000),
        type: z.enum(['credit', 'debit']),
      })
      .parse(req.body);

    await withTransaction(async (client) => {
      const move = type === 'credit' ? creditWallet : debitWallet;
      await move(client, req.params.sellerId, {
        amount: amt,
        type: 'adjustment',
        description: `Manual ${type} by admin`,
      });
    });

    res.json({ message: 'Wallet adjusted' });
  }),
);

adminRouter.get(
  '/wallet-transactions/:sellerId',
  ah(async (req, res) => {
    const rows = await query(
      `SELECT wt.*, s.business_name 
       FROM wallet_transactions wt
       JOIN wallets w ON w.id = wt.wallet_id
       JOIN sellers s ON s.id = w.seller_id
       WHERE s.id = $1
       ORDER BY wt.created_at DESC
       LIMIT 500`,
      [req.params.sellerId]
    );
    res.json({ transactions: rows });
  })
);

// Margins are gone — platform margin is now implicit (global_rates − base_rates).
// Rate cards moved to:
//   Super Admin CRUD  → /api/v1/super-admin/rates/:tier   (src/rates/routes.ts)
//   Master Admin read → /api/v1/admin/base-rates          (src/rates/routes.ts)
//   Per-seller (KYC)  → /api/v1/admin/seller-rates/:id    (src/rates/seller-rate-setup.ts)

adminRouter.get(
  '/cod-settlements',
  ah(async (req, res) => {
    const rows = await query(
      `SELECT cr.*, s.business_name FROM cod_remittances cr
       JOIN sellers s ON s.id = cr.seller_id
       ORDER BY cr.created_at DESC`,
    );
    res.json({ settlements: rows });
  }),
);

adminRouter.patch(
  '/cod-settlements/:id/release',
  ah(async (req, res) => {
    await query(`UPDATE cod_remittances SET status = 'settled', settled_at = NOW() WHERE id = $1`, [req.params.id]);
    res.json({ message: 'COD settlement released' });
  }),
);

adminRouter.get(
  '/analytics/overview',
  ah(async (req, res) => {
    const { from, to } = req.query;
    let orderDateFilter = '';
    const params: any[] = [];
    
    if (from && to) {
      orderDateFilter = 'WHERE created_at >= $1 AND created_at <= $2';
      params.push(from, to);
    }

    // Basic KPIs
    const stats = await queryOne(
      `SELECT
        (SELECT COUNT(*) FROM sellers) as total_merchants,
        (SELECT COUNT(*) FROM orders ${orderDateFilter}) as total_orders,
        (SELECT COALESCE(SUM(total_freight),0)::float FROM orders ${orderDateFilter}) as total_revenue,
        (SELECT COALESCE(SUM(margin_applied),0)::float FROM orders ${orderDateFilter}) as total_margin,
        (SELECT COUNT(*) FROM orders ${orderDateFilter ? orderDateFilter + " AND " : "WHERE "} status = 'delivered') as total_delivered,
        (SELECT COUNT(*) FROM orders ${orderDateFilter ? orderDateFilter + " AND " : "WHERE "} status::text LIKE 'rto%') as total_rto,
        (SELECT COALESCE(SUM(balance),0)::float FROM wallets) as total_wallet_balance`,
      params
    );

    // Top Sellers
    let topSellerFilter = orderDateFilter ? orderDateFilter.replace(/created_at/g, 'o.created_at') : '';
    let rtoFilter = orderDateFilter ? orderDateFilter.replace(/created_at/g, 'rto_o.created_at') + " AND " : "WHERE ";
    
    const topSellers = await query(
      `SELECT s.id, s.business_name, 
        COUNT(o.id) as order_count, 
        COALESCE(SUM(o.total_freight), 0)::float as gmv,
        (SELECT COUNT(*) FROM orders rto_o ${rtoFilter} rto_o.seller_id = s.id AND rto_o.status::text LIKE 'rto%') as rto_count
       FROM sellers s
       LEFT JOIN orders o ON o.seller_id = s.id
       ${topSellerFilter}
       GROUP BY s.id
       ORDER BY gmv DESC
       LIMIT 5`,
       params
    );

    // Attention Needs
    const pendingKycCount = await queryOne<{count: string}>(`SELECT COUNT(*) FROM users WHERE kyc_status IN ('submitted', 'pending') OR status = 'pending_kyc'`);
    const openTicketsCount = await queryOne<{count: string}>(`SELECT COUNT(*) FROM tickets WHERE status = 'open'`);
    const disputedShipmentsCount = await queryOne<{count: string}>(`SELECT COUNT(*) FROM weight_disputes WHERE status = 'open'`);
    const codBatchesCount = await queryOne<{count: string}>(`SELECT COUNT(*) FROM cod_remittances WHERE status = 'pending'`);

    // Courier Split
    const courierSplit = await query(
      `SELECT c.name as courier_name, COUNT(o.id) as order_count
       FROM orders o
       JOIN couriers c ON c.id = o.courier_id
       ${topSellerFilter}
       GROUP BY c.id, c.name
       ORDER BY order_count DESC`,
       params
    );

    res.json({
      kpis: stats,
      topSellers,
      attention: {
        pendingKyc: parseInt(pendingKycCount?.count || '0', 10),
        openTickets: parseInt(openTicketsCount?.count || '0', 10),
        disputedShipments: parseInt(disputedShipmentsCount?.count || '0', 10),
        codBatches: parseInt(codBatchesCount?.count || '0', 10),
      },
      courierSplit
    });
  }),
);

adminRouter.get(
  '/rtos',
  ah(async (req, res) => {
    const { from, to } = req.query;
    let orderDateFilter = '';
    const params: any[] = [];
    
    if (from && to) {
      orderDateFilter = 'AND o.created_at >= $1 AND o.created_at <= $2';
      params.push(from, to);
    }

    const rtos = await query(
      `SELECT
         o.mozopost_order_id as id,
         s.business_name as merchant,
         COALESCE(c.name, 'Unassigned') as courier,
         COALESCE(w.city, 'Hub') || ' → ' || o.consignee_city as route,
         o.cod_amount as cod,
         (o.base_freight * 0.8) as charge,
         o.status,
         TO_CHAR(o.created_at, 'DD Mon') as date
       FROM orders o
       JOIN sellers s ON s.id = o.seller_id
       LEFT JOIN couriers c ON c.id = o.courier_id
       LEFT JOIN warehouses w ON w.id = o.warehouse_id
       WHERE o.status::text LIKE 'rto%' ${orderDateFilter}
       ORDER BY o.created_at DESC
       LIMIT 100`,
       params
    );
    
    res.json({ rtos });
  })
);

// ════════════════════════════════════════════════════════════
// SUPER ADMIN — courier credentials, rate cards, global settings
// ════════════════════════════════════════════════════════════
export const superAdminRouter = Router();
superAdminRouter.use(requireAuth, requireRole('super_admin'));

superAdminRouter.get(
  '/global-settings',
  ah(async (req, res) => {
    const rows = await query(`SELECT * FROM global_settings ORDER BY key`);
    res.json({ settings: rows });
  }),
);

/**
 * Settings that only accept a fixed set of values. The Super Admin UI renders a
 * dropdown for these; validating here too stops a bad value from reaching the
 * KYC modal (where it would silently fall back and confuse the sales team).
 */
const SETTING_ALLOWED_VALUES: Record<string, readonly string[]> = {
  default_payment_cycle: SELECTABLE_PAYMENT_CYCLES,
};

superAdminRouter.patch(
  '/global-settings/:key',
  ah(async (req, res) => {
    const { key } = req.params;
    const allowed = SETTING_ALLOWED_VALUES[key];

    if (allowed && !allowed.includes(String(req.body.value))) {
      throw new ApiError(
        400,
        `Invalid value for "${key}". Allowed: ${allowed.join(', ')}`,
      );
    }

    await query(
      `INSERT INTO global_settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
      [key, JSON.stringify(req.body.value)],
    );
    res.json({ message: 'Setting updated' });
  }),
);

// Rate cards replaced by Base Rate / Global Rate — see /api/v1/super-admin/rates/:tier

superAdminRouter.patch(
  '/couriers/:id/status',
  ah(async (req, res) => {
    await query(`UPDATE couriers SET status = $1 WHERE id = $2`, [req.body.status, req.params.id]);
    res.json({ message: 'Courier status updated' });
  }),
);

superAdminRouter.post(
  '/couriers',
  ah(async (req, res) => {
    const { name, code } = req.body;
    if (!name || !code) throw new ApiError(400, 'Name and code are required');
    const row = await queryOne(
      `INSERT INTO couriers (name, code, priority) VALUES ($1, $2, 50) RETURNING *`,
      [name, code]
    );
    res.status(201).json({ courier: row });
  })
);

superAdminRouter.delete(
  '/couriers/:id',
  ah(async (req, res) => {
    await query(`DELETE FROM couriers WHERE id = $1`, [req.params.id]);
    res.json({ message: 'Courier deleted' });
  })
);

adminRouter.get(
  '/impersonation-logs',
  requireRole('master_admin', 'super_admin'),
  ah(async (req, res) => {
    const rows = await query(`
      SELECT 
        e.id, e.admin_user_id, e.seller_id, e.method, e.endpoint, e.module, e.details, e.created_at,
        u.email as admin_email, u.first_name as admin_first_name, u.last_name as admin_last_name,
        s.business_name as seller_name
      FROM admin_impersonation_events e
      JOIN users u ON u.id = e.admin_user_id
      JOIN sellers s ON s.id = e.seller_id
      ORDER BY e.created_at DESC
      LIMIT 1000
    `);
    
    // Group by admin -> seller -> events
    const grouped: any = {};
    for (const row of rows) {
      const adminKey = row.admin_email;
      if (!grouped[adminKey]) {
        grouped[adminKey] = {
          admin: { email: row.admin_email, name: `${row.admin_first_name || ''} ${row.admin_last_name || ''}`.trim() },
          sellers: {}
        };
      }
      
      const sellerKey = row.seller_id;
      if (!grouped[adminKey].sellers[sellerKey]) {
        grouped[adminKey].sellers[sellerKey] = {
          sellerId: row.seller_id,
          businessName: row.seller_name,
          events: []
        };
      }
      
      grouped[adminKey].sellers[sellerKey].events.push({
        id: row.id,
        method: row.method,
        endpoint: row.endpoint,
        module: row.module,
        details: row.details,
        timestamp: row.created_at
      });
    }

    res.json({ logs: Object.values(grouped).map((g: any) => ({
      ...g.admin,
      sellers: Object.values(g.sellers)
    }))});
  })
);

// ── DASHBOARD ANALYTICS ──────────────────────────────────────
adminRouter.get(
  '/analytics/charts',
  ah(async (req, res) => {
    const days = parseInt((req.query.days as string) || '30', 10);

    const [dailyOrders, courierPerf, topStates, topCities] = await Promise.all([
      // Daily order performance last N days
      query(
        `SELECT DATE(created_at) AS day,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,
                COUNT(*) FILTER (WHERE status::text LIKE 'rto%')::int AS rto,
                COUNT(*) FILTER (WHERE status='failed')::int AS ndr
         FROM orders
         WHERE created_at >= NOW() - INTERVAL '${days} days'
         GROUP BY day ORDER BY day ASC`,
      ),
      // Courier performance
      query(
        `SELECT c.name AS courier_name, c.code,
                COUNT(o.id)::int AS total,
                COUNT(*) FILTER (WHERE o.status='delivered')::int AS delivered,
                ROUND(100.0*COUNT(*) FILTER (WHERE o.status='delivered')/NULLIF(COUNT(*),0),2)::float AS delivery_rate,
                COUNT(*) FILTER (WHERE o.status::text LIKE 'rto%')::int AS rto
         FROM couriers c
         LEFT JOIN orders o ON o.courier_id = c.id AND o.created_at >= NOW() - INTERVAL '${days} days'
         GROUP BY c.id, c.name, c.code
         ORDER BY total DESC`,
      ),
      // Top states by orders
      query(
        `SELECT consignee_state AS state, COUNT(*)::int AS orders,
                COUNT(*) FILTER (WHERE status='delivered')::int AS delivered
         FROM orders WHERE created_at >= NOW() - INTERVAL '${days} days'
         GROUP BY consignee_state ORDER BY orders DESC LIMIT 10`,
      ),
      // Top cities
      query(
        `SELECT consignee_city AS city, consignee_state AS state,
                COUNT(*)::int AS orders
         FROM orders WHERE created_at >= NOW() - INTERVAL '${days} days'
         GROUP BY consignee_city, consignee_state ORDER BY orders DESC LIMIT 10`,
      ),
    ]);

    res.json({ dailyOrders, courierPerf, topStates, topCities });
  }),
);

// Seller analytics (same charts but scoped to one seller)
adminRouter.get(
  '/analytics/seller/:sellerId',
  ah(async (req, res) => {
    const { sellerId } = req.params;
    const days = parseInt((req.query.days as string) || '30', 10);

    const [daily, byCourier] = await Promise.all([
      query(
        `SELECT DATE(created_at) AS day, COUNT(*)::int AS orders,
                COUNT(*) FILTER (WHERE status='delivered')::int AS delivered
         FROM orders WHERE seller_id=$1 AND created_at >= NOW() - INTERVAL '${days} days'
         GROUP BY day ORDER BY day ASC`,
        [sellerId],
      ),
      query(
        `SELECT c.name AS courier_name,
                COUNT(o.id)::int AS orders,
                COUNT(*) FILTER (WHERE o.status='delivered')::int AS delivered,
                ROUND(100.0*COUNT(*) FILTER (WHERE o.status='delivered')/NULLIF(COUNT(*),0),2)::float AS delivery_rate
         FROM orders o JOIN couriers c ON c.id=o.courier_id
         WHERE o.seller_id=$1 AND o.created_at >= NOW() - INTERVAL '${days} days'
         GROUP BY c.id,c.name ORDER BY orders DESC`,
        [sellerId],
      ),
    ]);

    res.json({ daily, byCourier });
  }),
);

// UTR entry for COD settlements
adminRouter.patch(
  '/cod-settlements/:id/utr',
  ah(async (req, res) => {
    const { utrNumber, paymentMode, bankReference } = req.body;
    if (!utrNumber) throw new ApiError(400, 'UTR number is required');
    const remittanceId = req.params.id;
    
    await withTransaction(async (client) => {
      // 1. Fetch remittance and lock it
      const remRes = await client.query(`SELECT * FROM cod_remittances WHERE id = $1 FOR UPDATE`, [remittanceId]);
      const remittance = remRes.rows[0];
      if (!remittance) throw new ApiError(404, 'Settlement not found');
      if (remittance.status === 'settled') throw new ApiError(400, 'Already settled');
      
      // 2. Fetch seller
      const sellerRes = await client.query(`SELECT * FROM sellers WHERE id = $1`, [remittance.seller_id]);
      const seller = sellerRes.rows[0];
      if (!seller) throw new ApiError(404, 'Seller not found');

      let finalNetAmount = parseFloat(remittance.net_amount || '0');
      let recoveredAmount = 0;
      
      // 3. Billing Mode deduction logic
      if (seller.billing_mode === 'billing') {
        const walletRes = await client.query(`SELECT * FROM wallets WHERE seller_id = $1 FOR UPDATE`, [seller.id]);
        const wallet = walletRes.rows[0];
        
        if (wallet) {
          const walletBal = parseFloat(wallet.balance || '0');
          if (walletBal < 0) {
            const debt = Math.abs(walletBal);
            recoveredAmount = Math.min(debt, finalNetAmount);
            
            if (recoveredAmount > 0) {
              // Update net amount and log wallet due
              finalNetAmount -= recoveredAmount;
              
              // Add back to wallet
              await client.query(
                `UPDATE wallets SET balance = balance + $1 WHERE id = $2`,
                [recoveredAmount, wallet.id]
              );
              
              // Log wallet transaction
              await client.query(
                `INSERT INTO wallet_transactions (wallet_id, type, amount, description, reference_id, status)
                 VALUES ($1, 'credit', $2, $3, $4, 'success')`,
                [wallet.id, recoveredAmount, `COD Freight Debt Recovery (Batch BAT-${remittanceId.substring(0,4).toUpperCase()})`, remittanceId]
              );
            }
          }
        }
      }
      
      // 4. Update the remittance
      await client.query(
        `UPDATE cod_remittances 
         SET utr_number=$1, payment_mode=$2, bank_reference=$3, status='settled', settled_at=NOW(), settled_by=$4, net_amount=$5, wallet_due=$6
         WHERE id=$7`,
        [utrNumber, paymentMode || 'neft', bankReference || null, req.user!.sub, finalNetAmount, recoveredAmount, remittanceId]
      );
    });
    
    res.json({ message: `UTR ${utrNumber} recorded and settlement marked as settled` });
  }),
);

// Bulk NDR actions
adminRouter.post(
  '/ndr/bulk-action',
  ah(async (req, res) => {
    const { orderIds, action } = req.body;
    if (!Array.isArray(orderIds) || !orderIds.length) throw new ApiError(400, 'orderIds array required');
    if (!['reattempt','rto','hold'].includes(action)) throw new ApiError(400, 'Invalid action');
    const updated: string[] = [];
    for (const orderId of orderIds) {
      const order = await queryOne<any>(`SELECT * FROM orders WHERE id=$1`, [orderId]);
      if (!order) continue;
      const ndr = await queryOne(`SELECT * FROM ndr_records WHERE order_id=$1 AND resolved_at IS NULL ORDER BY ndr_at DESC LIMIT 1`, [orderId]);
      if (!ndr) continue;
      await query(`UPDATE ndr_records SET action_taken=$1, action_at=NOW(), resolved_at=NOW() WHERE id=$2`, [action, ndr.id]);
      if (action === 'rto') await query(`UPDATE orders SET status='rto_initiated', rto_initiated_at=NOW() WHERE id=$1`, [orderId]);
      else if (action === 'reattempt') await query(`UPDATE orders SET status='out_for_delivery' WHERE id=$1`, [orderId]);
      updated.push(orderId);
    }
    res.json({ message: `Bulk ${action} applied`, updatedCount: updated.length, updatedIds: updated });
  }),
);

// Edit merchant details
adminRouter.put(
  '/merchants/:sellerId/details',
  ah(async (req, res) => {
    const { businessName, gstin, pan, phone, website, notes, accountManagerId } = req.body;
    const fields: string[] = [];
    const params: any[] = [];
    if (businessName)     { params.push(businessName);     fields.push(`business_name=$${params.length}`); }
    if (gstin)            { params.push(gstin);            fields.push(`gstin=$${params.length}`); }
    if (pan)              { params.push(pan);              fields.push(`pan=$${params.length}`); }
    if (phone !== undefined)   { params.push(phone);   fields.push(`phone=$${params.length}`); }
    if (website !== undefined) { params.push(website); fields.push(`website=$${params.length}`); }
    if (notes !== undefined)   { params.push(notes);   fields.push(`notes=$${params.length}`); }
    if (accountManagerId !== undefined) { params.push(accountManagerId || null); fields.push(`account_manager_id=$${params.length}`); }
    if (!fields.length) throw new ApiError(400, 'No fields to update');
    params.push(req.params.sellerId);
    await query(`UPDATE sellers SET ${fields.join(', ')}, updated_at=NOW() WHERE id=$${params.length}`, params);
    res.json({ message: 'Merchant details updated' });
  }),
);

// NDR Insights
adminRouter.get(
  '/ndr/insights',
  ah(async (req, res) => {
    const openNdrsRes = await queryOne<{count: string}>(`SELECT COUNT(*) FROM ndr_records WHERE resolved_at IS NULL`);
    const openNdrs = openNdrsRes?.count || "0";

    const avgHoursRes = await queryOne<{avg_hours: number}>(`
      SELECT EXTRACT(EPOCH FROM AVG(resolved_at - ndr_at))/3600 as avg_hours
      FROM ndr_records WHERE resolved_at IS NOT NULL
    `);
    const avg_hours = avgHoursRes?.avg_hours || 0;

    const resStats = await query(`
      SELECT 
        COUNT(*) as total_resolved,
        COUNT(*) FILTER (WHERE o.status = 'delivered') as delivered,
        COUNT(*) FILTER (WHERE o.status::text LIKE 'rto%') as rto
      FROM ndr_records n
      JOIN orders o ON o.id = n.order_id
      WHERE n.resolved_at IS NOT NULL
    `);
    const totalRes = parseInt(resStats[0]?.total_resolved || '0', 10);
    const delivered = parseInt(resStats[0]?.delivered || '0', 10);
    const rto = parseInt(resStats[0]?.rto || '0', 10);
    const pctDelivered = totalRes ? Math.round((delivered/totalRes)*100) : 0;
    const pctRto = totalRes ? Math.round((rto/totalRes)*100) : 0;

    const reasons = await query<{reason: string, count: string}>(`
      SELECT ndr_reason as reason, COUNT(*) as count 
      FROM ndr_records 
      GROUP BY ndr_reason
      ORDER BY count DESC
    `);
    const totalReasons = reasons.reduce((sum, r) => sum + parseInt(r.count, 10), 0);
    const formattedReasons = reasons.map(r => ({
      reason: r.reason,
      percentage: totalReasons ? Math.round((parseInt(r.count, 10) / totalReasons) * 100) : 0
    }));

    const sellers = await query(`
      SELECT 
        s.business_name, 
        COUNT(n.id) as total_ndrs,
        COUNT(n.id) FILTER (WHERE n.resolved_at IS NOT NULL) as resolved_ndrs
      FROM ndr_records n
      JOIN orders o ON o.id = n.order_id
      JOIN sellers s ON s.id = o.seller_id
      GROUP BY s.id, s.business_name
      ORDER BY total_ndrs DESC
      LIMIT 10
    `);
    const formattedSellers = sellers.map(s => ({
      seller: s.business_name,
      ndrCount: parseInt(s.total_ndrs, 10),
      resolvedPct: parseInt(s.total_ndrs, 10) ? Math.round((parseInt(s.resolved_ndrs, 10) / parseInt(s.total_ndrs, 10)) * 100) : 0
    }));

    res.json({
      metrics: {
        openNdrs: parseInt(openNdrs, 10),
        avgResolutionHours: avg_hours ? parseFloat(avg_hours as any).toFixed(1) : "0.0",
        pctDelivered,
        pctRto
      },
      reasons: formattedReasons,
      sellers: formattedSellers
    });
  })
);

// NDR List
adminRouter.get(
  '/ndr/list',
  ah(async (req, res) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = (page - 1) * limit;

    const rows = await query(`
      SELECT 
        n.id, n.ndr_reason, n.attempt_number, n.action_taken, n.ndr_at,
        o.id as order_id, o.mozopost_order_id, o.awb_number, o.consignee_name, o.consignee_phone, o.payment_mode, o.cod_amount,
        c.name as courier_name,
        s.business_name
      FROM ndr_records n
      JOIN orders o ON o.id = n.order_id
      JOIN couriers c ON c.id = o.courier_id
      JOIN sellers s ON s.id = o.seller_id
      WHERE n.resolved_at IS NULL
      ORDER BY n.ndr_at DESC
      LIMIT $1 OFFSET $2
    `, [limit, offset]);
    
    res.json({ ndrs: rows });
  })
);
