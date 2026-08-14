import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { errorHandler } from './middleware';
import { authRouter } from './auth/routes';
import { ordersRouter } from './orders/routes';
import { trackingRouter } from './tracking/routes';
import { walletRouter } from './wallet/routes';
import { ndrRouter } from './ndr/routes';
import { couriersRouter, adminRouter, superAdminRouter } from './admin/routes';
import { webhooksRouter } from './webhooks/routes';
import { weightDisputesRouter, adminWeightDisputesRouter } from './weight-disputes/routes';
import { rolesRouter, staffRouter } from './staff/routes';
import { reportsRouter } from './reports/routes';
import { pickupsRouter, adminPickupsRouter } from './pickups/routes';
import { smtpRouter } from './smtp/routes';
import { referralRouter, adminReferralRouter } from './referral/routes';
import { futureCodRouter, adminFutureCodRouter } from './future-cod/routes';
import { labelSettingsRouter } from './labels/routes';
import { storeIntegrationsRouter, adminStoreRouter } from './store-integrations/routes';
import { shopifyOAuthRouter } from './store-integrations/shopify-oauth';
import { riskRouter } from './risk/routes';
import { translationRouter, adminTranslationRouter } from './address-translation/routes';
import { adminTicketsRouter, ticketsRouter } from './tickets/routes';
import { adminCodRouter, codRouter } from './cod/routes';
import { creditRouter, adminCreditRouter } from './credit/routes';
import { settingsRouter } from './settings/routes';
import { uploadRouter } from './upload/routes';
import { filesRouter } from './files/routes';
import { warehousesRouter } from './warehouses/routes';
import { shopifyAppRouter } from './shopify-app/routes';
import { paymentsRouter } from './payments/routes';
import { adminRatesRouter, sellerRatesRouter, superAdminRatesRouter } from './rates/routes';
import { sellerRateSetupRouter } from './rates/seller-rate-setup';
import { returnsRouter } from './returns/routes';
import { paymentCyclesSuperAdminRouter } from './admin/payment-cycles';
import { startStuckBookingSweeper } from './orders/stuck-booking-recovery';
import { startBulkUploadWorker } from './workers/bulk-upload-worker';
import { careersRouter } from './careers/routes';
import { adminCareersRouter } from './admin/careers';
import { pool } from './db/pool';

const app = express();

const CORS_ORIGINS = [
  'https://seller.mozopost.in',
  'https://admin.mozopost.in',
  'https://masteradmin.mozopost.in',
  'http://localhost:3000',
  'http://localhost:4000',
  'http://localhost:4002',
  'http://localhost:4003',
  ...(env.CORS_ORIGINS || []),
];

app.use(cors({ origin: CORS_ORIGINS, credentials: true }));
app.use(express.json({ 
  limit: '10mb',
  verify: (req: any, res, buf) => {
    if (req.originalUrl.startsWith('/api/v1/webhooks/shopify')) {
      req.rawBody = buf.toString('utf8');
    }
  }
}));

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected', time: new Date().toISOString() });
  } catch (err: any) {
    res.status(503).json({ status: 'error', database: 'disconnected', error: err.message });
  }
});

// ── Auth ──────────────────────────────────────────────────────
app.use('/api/v1/auth',                    authRouter);

// ── Seller ────────────────────────────────────────────────────
app.use('/api/v1/orders',                  ordersRouter);
app.use('/api/v1/tracking',                trackingRouter);
app.use('/api/v1/wallet',                  walletRouter);
app.use('/api/v1/credit',                  creditRouter);
app.use('/api/v1/ndr',                     ndrRouter);
app.use('/api/v1/pickups',                 pickupsRouter);
app.use('/api/v1/weight-disputes',         weightDisputesRouter);
app.use('/api/v1/reports',                 reportsRouter);
app.use('/api/v1/referrals',               referralRouter);
app.use('/api/v1/future-cod',              futureCodRouter);
app.use('/api/v1/labels',                  labelSettingsRouter);
app.use('/api/v1/shopify',                 shopifyOAuthRouter);
app.use('/api/v1/stores',                  storeIntegrationsRouter);
app.use('/api/v1/tickets',                 ticketsRouter);
app.use('/api/v1/cod',                     codRouter);
app.use('/api/v1/settings',                settingsRouter);
app.use('/api/v1/warehouses',              warehousesRouter);
app.use('/api/v1/upload',                  uploadRouter);
app.use('/api/v1/files',                   filesRouter);
app.use('/api/v1/shopify-app',             shopifyAppRouter);
app.use('/api/v1/payments',                paymentsRouter);
app.use('/api/v1/rates',                   sellerRatesRouter);
app.use('/api/v1/returns',                 returnsRouter);
// NO express.static here on purpose. Serving this folder statically put every
// seller's KYC document at a public URL — no login, no expiry, and readable
// forever once a link leaked. Files go through /api/v1/files/:key instead, which
// checks who owns each one. See src/files/routes.ts.

// ── Shared ────────────────────────────────────────────────────
app.use('/api/v1/couriers',                couriersRouter);
app.use('/api/v1/webhooks',                webhooksRouter);
app.use('/api/v1/careers',                 careersRouter);

// ── Master Admin ──────────────────────────────────────────────
app.use('/api/v1/admin',                   adminRouter);
app.use('/api/v1/admin/weight-disputes',   adminWeightDisputesRouter);
app.use('/api/v1/admin/staff',             staffRouter);
app.use('/api/v1/admin/pickups',           adminPickupsRouter);
app.use('/api/v1/admin/referrals',         adminReferralRouter);
app.use('/api/v1/admin/future-cod',        adminFutureCodRouter);
app.use('/api/v1/admin/smtp',              smtpRouter);
app.use('/api/v1/admin/stores',            adminStoreRouter);
app.use('/api/v1/admin/tickets',           adminTicketsRouter);
app.use('/api/v1/admin/cod',               adminCodRouter);
app.use('/api/v1/admin/credit',            adminCreditRouter);
app.use('/api/v1/admin/base-rates',        adminRatesRouter);
app.use('/api/v1/admin/seller-rates',      sellerRateSetupRouter);
app.use('/api/v1/admin/careers',           adminCareersRouter);

// ── Cron Endpoints ──────────────────────────────────────────
const { codCronRouter } = require('./cod/cron');
app.use('/api/v1/cron/cod', codCronRouter);

// ── Super Admin ───────────────────────────────────────────────
app.use('/api/v1/translations',             translationRouter);
app.use('/api/v1/admin/translations',       adminTranslationRouter);
app.use('/api/v1/super-admin',             superAdminRouter);
app.use('/api/v1/super-admin/roles',       rolesRouter);
app.use('/api/v1/super-admin/risk',        riskRouter);
app.use('/api/v1/super-admin/rates',       superAdminRatesRouter);
app.use('/api/v1/super-admin/payment-cycles', paymentCyclesSuperAdminRouter);

app.use((req, res) => res.status(404).json({ error: `Not found: ${req.method} ${req.path}` }));
app.use(errorHandler);

app.listen(env.PORT, () => {
  console.log(`\n🚀 Mozopost API on http://localhost:${env.PORT}`);
  console.log(`   Health: http://localhost:${env.PORT}/health\n`);

  // A crash between the freight debit and the courier call leaves the seller
  // charged for a shipment that was never booked. Sweep those up on boot and
  // periodically — see orders/stuck-booking-recovery.ts.
  startStuckBookingSweeper();

  // Background worker: picks bulk-upload jobs off the PostgreSQL queue and
  // processes orders one-by-one in strict file order. Zero Redis dependency.
  // See workers/bulk-upload-worker.ts.
  startBulkUploadWorker();
});
