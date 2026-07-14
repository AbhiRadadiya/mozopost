import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

function req(name: string, fallback?: string): string {
  const val = process.env[name] ?? fallback;
  if (val === undefined) {
    console.error(`❌ Missing required environment variable: ${name}`);
    console.error('   Copy apps/api/.env.example to apps/api/.env and fill it in.');
    process.exit(1);
  }
  return val;
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '3001', 10),
  CORS_ORIGINS: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(','),

  DATABASE_URL: req('DATABASE_URL'),
  REDIS_URL: process.env.REDIS_URL || '',

  JWT_SECRET: req('JWT_SECRET'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '15m',
  JWT_REFRESH_EXPIRES_DAYS: parseInt(process.env.JWT_REFRESH_EXPIRES_DAYS || '30', 10),

  CREDENTIALS_ENCRYPTION_KEY: process.env.CREDENTIALS_ENCRYPTION_KEY || '',

  // Payments
  RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID || '',
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET || '',
  RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET || '',

  // SMS
  MSG91_AUTH_KEY: process.env.MSG91_AUTH_KEY || '',
  MSG91_SENDER_ID: process.env.MSG91_SENDER_ID || 'MOZPST',
  MSG91_OTP_TEMPLATE_ID: process.env.MSG91_OTP_TEMPLATE_ID || '',

  // Email
  SENDGRID_API_KEY: process.env.SENDGRID_API_KEY || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'noreply@mozopost.in',

  // Shopify OAuth
  SHOPIFY_CLIENT_ID: process.env.SHOPIFY_CLIENT_ID || '',
  SHOPIFY_CLIENT_SECRET: process.env.SHOPIFY_CLIENT_SECRET || '',
  SHOPIFY_CALLBACK_URL: process.env.SHOPIFY_CALLBACK_URL || '',
  APP_API_URL: process.env.APP_API_URL || 'http://localhost:3001',

  // Couriers — presence of these flags whether each adapter runs live or mock
  COURIERS: {
    delhivery: { apiKey: process.env.DELHIVERY_API_KEY || '', baseUrl: process.env.DELHIVERY_BASE_URL || 'https://track.delhivery.com', clientName: process.env.DELHIVERY_CLIENT_NAME || '' },
    bluedart: { loginId: process.env.BLUEDART_LOGIN_ID || '', licenseKey: process.env.BLUEDART_LICENSE_KEY || '' },
    dtdc: { apiKey: process.env.DTDC_API_KEY || '', customerCode: process.env.DTDC_CUSTOMER_CODE || '' },
    ekart: {
      clientId: process.env.EKART_CLIENT_ID || process.env.EKART_MERCHANT_ID || '',
      username: process.env.EKART_USERNAME || '',
      password: process.env.EKART_PASSWORD || '',
      baseUrl: process.env.EKART_BASE_URL || 'https://app.elite.ekartlogistics.in',
    },
    shadowfax: { apiKey: process.env.SHADOWFAX_API_KEY || '' },
    xpressbees: {
      email: process.env.XPRESSBEES_EMAIL || '',
      password: process.env.XPRESSBEES_PASSWORD || '',
      baseUrl: process.env.XPRESSBEES_BASE_URL || 'https://shipment.xpressbees.com',
    },
    ecomexpress: { username: process.env.ECOMEXPRESS_USERNAME || '', password: process.env.ECOMEXPRESS_PASSWORD || '' },
    amazon_shipping: { clientId: process.env.AMAZON_SHIPPING_CLIENT_ID || '', clientSecret: process.env.AMAZON_SHIPPING_CLIENT_SECRET || '' },
    india_post: { apiKey: process.env.INDIA_POST_API_KEY || '' },
    gati: { apiKey: process.env.GATI_API_KEY || '' },
    dhl: { apiKey: process.env.DHL_API_KEY || '' },
  },
};

export function isCourierLive(code: keyof typeof env.COURIERS | string): boolean {
  switch (code.toLowerCase()) {
    case 'delhivery':
      return Boolean(env.COURIERS.delhivery.apiKey);
    case 'ekart':
      return Boolean(env.COURIERS.ekart.clientId && env.COURIERS.ekart.username && env.COURIERS.ekart.password);
    case 'xpressbees':
      return Boolean(env.COURIERS.xpressbees.email && env.COURIERS.xpressbees.password);
    case 'bluedart':
      return Boolean(env.COURIERS.bluedart.loginId && env.COURIERS.bluedart.licenseKey);
    case 'dtdc':
      return Boolean(env.COURIERS.dtdc.apiKey && env.COURIERS.dtdc.customerCode);
    case 'ecomexpress':
      return Boolean(env.COURIERS.ecomexpress.username && env.COURIERS.ecomexpress.password);
    case 'amazon_shipping':
      return Boolean(env.COURIERS.amazon_shipping.clientId && env.COURIERS.amazon_shipping.clientSecret);
    default: {
      const credentials = env.COURIERS[code.toLowerCase() as keyof typeof env.COURIERS] as Record<string, string> | undefined;
      return Boolean(credentials && Object.entries(credentials).some(([key, value]) => key !== 'baseUrl' && value));
    }
  }
}
