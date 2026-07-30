import { Router } from 'express';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { isCourierLive } from '../config/env';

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
    const withLiveFlag = rows.map((r: any) => ({ ...r, isLive: isCourierLive(r.code) }));
    res.json({ couriers: withLiveFlag });
  }),
);

couriersRouter.get(
  '/rate-cards',
  ah(async (req: AuthedRequest, res) => {
    if (req.user!.role !== 'seller') {
      return res.status(403).json({ error: 'Only sellers can access this endpoint' });
    }
    const rows = await query(
      `SELECT DISTINCT ON (c.id) rc.*, c.name as courier_name, c.code as courier_code
       FROM rate_cards rc 
       JOIN couriers c ON c.id = rc.courier_id
       WHERE (rc.seller_id = $1 OR rc.seller_id IS NULL) AND rc.is_active = true
       ORDER BY c.id, rc.seller_id NULLS LAST, rc.base_rate ASC`,
      [req.user!.sellerId]
    );
    res.json({ rateCards: rows });
  })
);

// ════════════════════════════════════════════════════════════
// MASTER ADMIN — merchant management, margins, wallet control, COD
// ════════════════════════════════════════════════════════════
export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole('master_admin', 'super_admin'));

adminRouter.get(
  '/merchants',
  ah(async (req, res) => {
    const rows = await query(
      `SELECT s.id, s.business_name, s.gstin, s.pan, s.bank_account_number, s.bank_ifsc, s.payment_cycle, s.credit_limit, u.email, u.status, u.kyc_status, u.first_name, u.last_name, s.merchant_level, s.company_address,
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

      // 5. Enable default active couriers
      await client.query(`
        INSERT INTO merchant_courier_access (seller_id, courier_id, is_enabled)
        SELECT $1, id, true FROM couriers WHERE status = 'active'
      `, [sellerId]);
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
      CREATE TABLE IF NOT EXISTS admin_impersonation_logs (
        id SERIAL PRIMARY KEY,
        admin_email VARCHAR(255) NOT NULL,
        admin_user_id UUID NOT NULL,
        seller_id UUID NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    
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

adminRouter.patch(
  '/merchants/:sellerId/kyc',
  ah(async (req, res) => {
    const { kycStatus, reason, paymentCycle, creditLimit, autoRecoverCod, accountManagerId, salesManagerId } = req.body; // 'verified' | 'rejected' | 'hold'
    const seller = await queryOne(`SELECT user_id FROM sellers WHERE id = $1`, [req.params.sellerId]);
    if (!seller) return res.status(404).json({ error: 'Seller not found' });
    const newUserStatus = kycStatus === 'verified' ? 'active' : 'pending_kyc';
    if (kycStatus === 'rejected') {
      await query(`UPDATE users SET kyc_status = $1, status = $2, kyc_rejection_reason = $3 WHERE id = $4`, [kycStatus, newUserStatus, reason || null, seller.user_id]);
    } else {
      await query(`UPDATE users SET kyc_status = $1, status = $2, kyc_rejection_reason = NULL WHERE id = $3`, [kycStatus, newUserStatus, seller.user_id]);
    }

    // Update seller config
    if (paymentCycle !== undefined) {
      await query(
        `UPDATE sellers SET 
          payment_cycle = COALESCE($1, payment_cycle),
          credit_limit = COALESCE($2, credit_limit),
          auto_recover_cod = COALESCE($3, auto_recover_cod),
          account_manager_id = $4,
          sales_manager_id = $5
         WHERE id = $6`,
        [paymentCycle, creditLimit, autoRecoverCod, accountManagerId || null, salesManagerId || null, req.params.sellerId]
      );
    }
    
    res.json({ message: `KYC ${kycStatus}` });
  }),
);

adminRouter.post(
  '/wallets/:sellerId/adjust',
  ah(async (req: AuthedRequest, res) => {
    const { amount, type } = req.body; // type: 'credit' | 'debit'
    if (!amount || amount <= 0) throw new ApiError(400, 'amount must be positive');

    await withTransaction(async (client) => {
      const w = await client.query(`SELECT id, balance FROM wallets WHERE seller_id = $1`, [req.params.sellerId]);
      if (!w.rows[0]) throw new ApiError(404, 'Wallet not found');
      const before = parseFloat(w.rows[0].balance);
      const after = type === 'credit' ? before + amount : before - amount;
      await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [after, w.rows[0].id]);
      await client.query(
        `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, description)
         VALUES ($1,'adjustment',$2,$3,$4,$5)`,
        [w.rows[0].id, type === 'credit' ? amount : -amount, before, after, `Manual ${type} by admin`],
      );
    });

    res.json({ message: 'Wallet adjusted' });
  }),
);

adminRouter.get(
  '/margins',
  ah(async (req, res) => {
    const rows = await query(
      `SELECT m.*, c.name as courier_name, c.code as courier_code, s.business_name
       FROM margin_settings m
       LEFT JOIN couriers c ON c.id = m.courier_id
       LEFT JOIN sellers s ON s.id = m.seller_id
       ORDER BY m.created_at DESC`,
    );
    res.json({ margins: rows });
  }),
);

adminRouter.post(
  '/margins',
  ah(async (req, res) => {
    const { sellerId, courierId, marginType, marginValue } = req.body;
    const row = await queryOne(
      `INSERT INTO margin_settings (seller_id, courier_id, margin_type, margin_value)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [sellerId || null, courierId || null, marginType, marginValue],
    );
    res.status(201).json({ margin: row });
  }),
);

adminRouter.post(
  '/rate-cards',
  ah(async (req, res) => {
    const { courierIds, sellerId, baseRate, additionalRatePerKg, codChargeFixed, codChargePct, zoneTo } = req.body;
    
    if (!Array.isArray(courierIds) || courierIds.length === 0) {
      return res.status(400).json({ error: 'courierIds array is required' });
    }

    const insertedCards: any[] = [];
    await withTransaction(async (client) => {
      for (const cId of courierIds) {
        const result = await client.query(
          `INSERT INTO rate_cards (courier_id, min_weight_kg, max_weight_kg, base_rate, additional_rate_per_kg, cod_charge_fixed, cod_charge_pct, is_active, seller_id, zone_to)
           VALUES ($1, 0, 9999, $2, $3, $4, $5, true, $6, $7) RETURNING *`,
          [cId, baseRate, additionalRatePerKg, codChargeFixed, codChargePct, sellerId || null, zoneTo || 'ALL']
        );
        insertedCards.push(result.rows[0]);
      }
    });
    
    res.status(201).json({ rateCards: insertedCards });
  }),
);

adminRouter.get(
  '/rate-cards',
  ah(async (req, res) => {
    const rows = await query(
      `SELECT rc.*, c.name as courier_name, c.code as courier_code
       FROM rate_cards rc JOIN couriers c ON c.id = rc.courier_id
       ORDER BY c.priority DESC`,
    );
    res.json({ rateCards: rows });
  }),
);

adminRouter.put(
  '/rate-cards/:id',
  ah(async (req, res) => {
    const { baseRate, additionalRatePerKg, codChargeFixed, codChargePct, zoneTo, sellerId } = req.body;
    await query(
      `UPDATE rate_cards SET base_rate=$1, additional_rate_per_kg=$2, cod_charge_fixed=$3, cod_charge_pct=$4, zone_to=$5, seller_id=$6 WHERE id=$7`,
      [baseRate, additionalRatePerKg, codChargeFixed, codChargePct, zoneTo || 'ALL', sellerId || null, req.params.id],
    );
    res.json({ message: 'Rate card updated' });
  }),
);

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
        (SELECT COUNT(*) FROM orders ${orderDateFilter ? orderDateFilter + " AND " : "WHERE "} status::text LIKE 'rto%') as total_rto`,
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
    const pendingKycCount = await queryOne<{count: string}>(`SELECT COUNT(*) FROM users WHERE kyc_status = 'submitted'`);
    const openTicketsCount = await queryOne<{count: string}>(`SELECT COUNT(*) FROM tickets WHERE status = 'open'`);
    const disputedShipmentsCount = await queryOne<{count: string}>(`SELECT COUNT(*) FROM weight_disputes WHERE status = 'open'`);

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

superAdminRouter.patch(
  '/global-settings/:key',
  ah(async (req, res) => {
    await query(
      `INSERT INTO global_settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
      [req.params.key, JSON.stringify(req.body.value)],
    );
    res.json({ message: 'Setting updated' });
  }),
);

superAdminRouter.get(
  '/rate-cards',
  ah(async (req, res) => {
    const rows = await query(
      `SELECT rc.*, c.name as courier_name, c.code as courier_code
       FROM rate_cards rc JOIN couriers c ON c.id = rc.courier_id
       ORDER BY c.priority DESC`,
    );
    res.json({ rateCards: rows });
  }),
);

superAdminRouter.put(
  '/rate-cards/:id',
  ah(async (req, res) => {
    const { baseRate, additionalRatePerKg, codChargeFixed, codChargePct, zoneTo } = req.body;
    await query(
      `UPDATE rate_cards SET base_rate=$1, additional_rate_per_kg=$2, cod_charge_fixed=$3, cod_charge_pct=$4, zone_to=$5 WHERE id=$6`,
      [baseRate, additionalRatePerKg, codChargeFixed, codChargePct, zoneTo || 'ALL', req.params.id],
    );
    res.json({ message: 'Rate card updated' });
  }),
);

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
      `INSERT INTO couriers (name, code, is_mock, priority) VALUES ($1, $2, false, 50) RETURNING *`,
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
    await query(
      `UPDATE cod_remittances SET utr_number=$1, payment_mode=$2, bank_reference=$3,
       status='settled', settled_at=NOW(), settled_by=$4
       WHERE id=$5`,
      [utrNumber, paymentMode || 'neft', bankReference || null, req.user!.sub, req.params.id],
    );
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
