import crypto from 'crypto';
import { query, queryOne } from '../db/pool';
import { env } from '../config/env';

/**
 * Decrypts an encrypted token string.
 */
function decryptToken(encryptedToken: string): string {
  const parts = encryptedToken.split(':');
  if (parts.length !== 2) return encryptedToken; // Fallback if unencrypted

  const iv = Buffer.from(parts[0], 'hex');
  const encryptedText = Buffer.from(parts[1], 'hex');
  const key = crypto.createHash('sha256').update(env.SHOPIFY_CLIENT_SECRET).digest();

  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  let decrypted = decipher.update(encryptedText);
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Encrypts a token string.
 */
function encryptToken(text: string): string {
  const key = crypto.createHash('sha256').update(env.SHOPIFY_CLIENT_SECRET).digest();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

/**
 * Gets a valid Shopify access token for a store.
 * If the token is expired (or close to expiring), it will use the refresh token
 * to fetch a new access token and update the database.
 */
export async function getValidShopifyAccessToken(storeId: string): Promise<string> {
  const store = await queryOne<any>(
    `SELECT store_url, access_token_encrypted, refresh_token_encrypted, expires_at 
     FROM store_integrations 
     WHERE id = $1 AND is_active = true`,
    [storeId]
  );

  if (!store) {
    throw new Error(`Active store integration not found for ID: ${storeId}`);
  }

  if (!store.access_token_encrypted) {
    throw new Error(`Access token missing for store: ${storeId}`);
  }

  const now = new Date();
  
  // If expires_at is null, this is an old permanent token (no refresh needed)
  // Or if it expires more than 5 minutes from now, it's still valid
  if (!store.expires_at || (new Date(store.expires_at).getTime() - now.getTime()) > 5 * 60 * 1000) {
    return decryptToken(store.access_token_encrypted);
  }

  // Token is expired or expiring very soon, refresh it
  if (!store.refresh_token_encrypted) {
    throw new Error(`Refresh token missing for store: ${storeId}. Merchant needs to re-authenticate.`);
  }

  const refreshToken = decryptToken(store.refresh_token_encrypted);
  const shop = store.store_url.replace('https://', '');

  const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: env.SHOPIFY_CLIENT_ID,
      client_secret: env.SHOPIFY_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    // If the refresh token is invalid (e.g. revoked), we should mark store as inactive
    if (response.status >= 400 && response.status < 500) {
      await query(`UPDATE store_integrations SET is_active = false, last_error = $1 WHERE id = $2`, [
        'Refresh token invalid or expired. Please reconnect.',
        storeId
      ]);
    }
    throw new Error(`Failed to refresh Shopify access token: ${errorText}`);
  }

  const data = await response.json() as any;
  const newAccessToken = data.access_token;
  const newRefreshToken = data.refresh_token || refreshToken; // Fallback to old if not provided
  
  let newExpiresAt = null;
  if (data.expires_in) {
    newExpiresAt = new Date(Date.now() + data.expires_in * 1000).toISOString();
  }

  const encryptedNewAccessToken = encryptToken(newAccessToken);
  const encryptedNewRefreshToken = encryptToken(newRefreshToken);

  await query(
    `UPDATE store_integrations 
     SET access_token_encrypted = $1, 
         refresh_token_encrypted = $2, 
         expires_at = $3,
         updated_at = NOW()
     WHERE id = $4`,
    [encryptedNewAccessToken, encryptedNewRefreshToken, newExpiresAt, storeId]
  );

  return newAccessToken;
}
