/**
 * shopify-app/fulfillment.ts
 *
 * Helper: After seller ships an order from the Mozopost dashboard,
 * this function pushes the fulfillment (AWB + courier) BACK to Shopify
 * so the Shopify order is marked as fulfilled on the Shopify side too.
 *
 * This runs AFTER AWB is booked in Mozopost — completely non-blocking.
 * If Shopify push fails, the Mozopost order is already booked — we just log the error.
 */

import { queryOne } from '../db/pool';
import { getValidShopifyAccessToken } from '../store-integrations/shopify-token-manager';

const SHOPIFY_API_VERSION = process.env.SHOPIFY_API_VERSION || '2024-04';

/**
 * Push fulfillment to Shopify after Mozopost books a shipment.
 *
 * @param orderId        - Mozopost internal order UUID
 * @param awbNumber      - Booked AWB number
 * @param courierName    - Human-readable courier name (e.g. "Delhivery")
 * @param courierCode    - Courier code (e.g. "delhivery") — used to map to Shopify carrier identifier
 */
export async function pushFulfillmentToShopify(
  orderId: string,
  awbNumber: string,
  courierName: string,
  courierCode: string,
): Promise<void> {
  try {
    // Only push if this order came from Shopify (has shopify_order_id + channel='shopify')
    const order = await queryOne<{
      shopify_order_id: string | null;
      channel: string;
      seller_id: string;
    }>(
      `SELECT shopify_order_id, channel, seller_id FROM orders WHERE id = $1`,
      [orderId],
    );

    if (!order || order.channel !== 'shopify' || !order.shopify_order_id) {
      // Not a Shopify order — nothing to push
      return;
    }

    // Find the active store integration for this seller
    const store = await queryOne<{
      id: string;
      store_url: string;
      access_token_encrypted: string | null;
    }>(
      `SELECT id, store_url, access_token_encrypted
       FROM store_integrations
       WHERE seller_id = $1 AND platform = 'shopify' AND is_active = true
       ORDER BY created_at DESC
       LIMIT 1`,
      [order.seller_id],
    );

    if (!store || !store.access_token_encrypted) {
      console.warn(`[Shopify Fulfillment] No active Shopify store found for seller ${order.seller_id}`);
      return;
    }

    // Get valid (possibly refreshed) access token
    const accessToken = await getValidShopifyAccessToken(store.id);
    const shop = store.store_url.replace('https://', '').replace('http://', '');

    // Step 1: Get or create fulfillment order on Shopify
    // First fetch the fulfillment orders for this Shopify order
    const foRes = await fetch(
      `https://${shop}/admin/api/${SHOPIFY_API_VERSION}/orders/${order.shopify_order_id}/fulfillment_orders.json`,
      {
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
      },
    );

    if (!foRes.ok) {
      const errText = await foRes.text();
      console.error(`[Shopify Fulfillment] Failed to fetch fulfillment orders for Shopify order ${order.shopify_order_id}: ${errText}`);
      return;
    }

    const foData = await foRes.json() as any;
    const fulfillmentOrders: any[] = foData.fulfillment_orders || [];

    // Pick the first open fulfillment order
    const openFO = fulfillmentOrders.find(
      (fo: any) => fo.status === 'open' || fo.status === 'in_progress',
    );

    if (!openFO) {
      console.warn(`[Shopify Fulfillment] No open fulfillment order found for Shopify order ${order.shopify_order_id}`);
      return;
    }

    // Step 2: Create the fulfillment using the fulfillment order ID
    const fulfillmentPayload = {
      fulfillment: {
        line_items_by_fulfillment_order: [
          {
            fulfillment_order_id: openFO.id,
          },
        ],
        tracking_info: {
          number: awbNumber,
          company: courierName,
          // Shopify accepts a tracking URL if available — leave blank for now
          url: null,
        },
        notify_customer: true,  // Shopify will send shipping email to customer
      },
    };

    const fulfillRes = await fetch(
      `https://${shop}/admin/api/${SHOPIFY_API_VERSION}/fulfillments.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(fulfillmentPayload),
      },
    );

    if (!fulfillRes.ok) {
      const errText = await fulfillRes.text();
      console.error(`[Shopify Fulfillment] Failed to create Shopify fulfillment for order ${order.shopify_order_id}: ${errText}`);
      return;
    }

    const fulfillData = await fulfillRes.json() as any;
    console.log(`[Shopify Fulfillment] ✅ Fulfillment created on Shopify for order ${order.shopify_order_id}, AWB: ${awbNumber}, Fulfillment ID: ${fulfillData.fulfillment?.id}`);

  } catch (err) {
    // Non-blocking — Mozopost order is already booked even if Shopify push fails
    console.error(`[Shopify Fulfillment] Error pushing fulfillment to Shopify for order ${orderId}:`, err);
  }
}
