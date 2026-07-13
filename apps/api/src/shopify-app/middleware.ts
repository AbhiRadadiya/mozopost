import { Request, Response, NextFunction } from 'express';
import { queryOne } from '../db/pool';

/**
 * Extends Express Request to carry the authenticated store + seller context
 * when a Shopify App API request comes in via X-Mozopost-Store-Token header.
 */
export interface ShopifyAppRequest extends Request {
  store?: {
    id: string;
    seller_id: string;
    store_name: string;
    store_url: string;
    platform: string;
    status: string;
    is_active: boolean;
    webhook_registered: boolean;
    last_sync_at: string | null;
    uuid: string;
  };
}

/**
 * Middleware: requireShopifyStore
 *
 * Validates the X-Mozopost-Store-Token header (which is the store's UUID).
 * The Shopify app developer gets this UUID from the Mozopost dashboard after
 * OAuth is completed, and must send it with every API call.
 *
 * On success: attaches `req.store` with store + seller context.
 * On failure: returns 401 Unauthorized.
 */
export async function requireShopifyStore(
  req: ShopifyAppRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const storeToken = req.headers['x-mozopost-store-token'] as string | undefined;

  if (!storeToken || storeToken.trim() === '') {
    res.status(401).json({
      error: 'Missing X-Mozopost-Store-Token header. Obtain your store token from the Mozopost dashboard.',
    });
    return;
  }

  // Validate UUID format to prevent PostgreSQL 500 errors if passed an invalid string (like "{{store_token}}")
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(storeToken.trim())) {
    res.status(401).json({
      error: 'Invalid X-Mozopost-Store-Token format. It must be a valid UUID.',
    });
    return;
  }

  const store = await queryOne<{
    id: string;
    seller_id: string;
    store_name: string;
    store_url: string;
    platform: string;
    status: string;
    is_active: boolean;
    webhook_registered: boolean;
    last_sync_at: string | null;
    uuid: string;
  }>(
    `SELECT id, seller_id, store_name, store_url, platform, status, is_active,
            webhook_registered, last_sync_at, uuid
     FROM store_integrations
     WHERE uuid = $1`,
    [storeToken.trim()],
  );

  if (!store) {
    res.status(401).json({
      error: 'Invalid store token. The provided X-Mozopost-Store-Token does not match any connected store.',
    });
    return;
  }

  if (!store.is_active) {
    res.status(403).json({
      error: 'This store connection has been deactivated. Please reconnect your store from the Mozopost dashboard.',
    });
    return;
  }

  req.store = store;
  next();
}
