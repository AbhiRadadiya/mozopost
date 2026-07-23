/**
 * ════════════════════════════════════════════════════════════════
 * MOZOPOST — Shopify App Integration APIs
 * Base Path: /api/v1/shopify-app
 * Auth: X-Mozopost-Store-Token: <store_uuid>
 *
 * ┌─────────────────────────────────────────────────────────────────────────┐
 * │  1. Store Verification  GET  /verify                                    │
 * │  2. Create Order        POST /orders                                    │
 * │  3. Update Order        PUT  /orders/:shopifyOrderId                    │
 * │  4. Create Shipment     POST /orders/:shopifyOrderId/shipment           │
 * │     → Books AWB + deducts wallet (if unprocessed)                      │
 * │     → Returns existing AWB info  (if already booked — idempotent)      │
 * │  5. Update Shipment     PUT  /shipments/:awbNumber                      │
 * └─────────────────────────────────────────────────────────────────────────┘
 *
 * KEY FLOW:
 *  Shopify Order → webhook → Mozopost unprocessed order
 *  Option A: Seller ships from MOZOPOST DASHBOARD
 *            → AWB booked, wallet deducted, Mozopost auto-pushes AWB to Shopify
 *  Option B: Shopify app calls Create Shipment API
 *            → Same: AWB booked, wallet deducted, shipment_id returned
 *  Both options are supported. Whichever runs first wins (idempotent).
 * ════════════════════════════════════════════════════════════════
 */

import { Router, Response } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError } from '../middleware';
import { requireShopifyStore, ShopifyAppRequest } from './middleware';
import { calculateRate, autoAllocateCourier } from '../orders/rating';
import { getAdapter } from '../couriers/adapter';
import { pushFulfillmentToShopify } from './fulfillment';

export const shopifyAppRouter = Router();

// Apply store-token authentication to ALL routes in this router
shopifyAppRouter.use(ah(requireShopifyStore as any));

// ─────────────────────────────────────────────────────────────────────────────
// HELPER: Get seller's default warehouse (is_default=true), fallback to first
// ─────────────────────────────────────────────────────────────────────────────
async function getDefaultWarehouse(sellerId: string) {
  return queryOne<{
    id: string;
    pincode: string;
    name: string;
    contact_phone: string;
    address_line1: string;
    city: string;
    state: string;
  }>(
    `SELECT id, pincode, name, contact_phone, address_line1, city, state
     FROM warehouses
     WHERE seller_id = $1 AND is_active = true
     ORDER BY is_default DESC, created_at ASC
     LIMIT 1`,
    [sellerId],
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. STORE VERIFICATION API
// GET /api/v1/shopify-app/verify?store_name=xyz
// ─────────────────────────────────────────────────────────────────────────────
shopifyAppRouter.get(
  '/verify',
  ah(async (req: ShopifyAppRequest, res: Response) => {
    const store = req.store!;
    const requestedStoreName = req.query.store_name as string;

    if (!requestedStoreName) {
      throw new ApiError(400, 'store_name query parameter is required for verification.');
    }

    // Basic string comparison (could be case-insensitive if needed, but exact match is safer)
    if (store.store_name !== requestedStoreName) {
      throw new ApiError(401, 'Invalid store_name for the provided store token.');
    }

    const seller = await queryOne<{ business_name: string }>(
      `SELECT s.business_name FROM sellers s WHERE s.id = $1`,
      [store.seller_id],
    );
    res.json({
      connected: true,
      store: {
        id: store.id,
        uuid: store.uuid,
        platform: store.platform,
        store_name: store.store_name,
        store_url: store.store_url,
        status: store.status,
        is_active: store.is_active,
        webhook_registered: store.webhook_registered,
        last_sync_at: store.last_sync_at,
      },
      seller: {
        business_name: seller?.business_name || null,
      },
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// 2. CREATE ORDER API
// POST /api/v1/shopify-app/orders
// ─────────────────────────────────────────────────────────────────────────────
const createOrderSchema = z.object({
  shopify_order_id:   z.string().min(1, 'shopify_order_id is required'),
  shopify_order_name: z.string().optional(),
  payment_mode: z
    .enum(['PREPAID', 'COD', 'prepaid', 'cod'], { required_error: 'payment_mode is required' })
    .transform(v => v.toLowerCase() as 'prepaid' | 'cod'),
  cod_amount:     z.number().min(0).default(0),
  declared_value: z.number().min(0).default(0),
  customer: z.object({
    name:  z.string().min(2, 'Customer name must be at least 2 characters'),
    email: z.string().email('Invalid email').optional().or(z.literal('')),
    phone: z.string().min(6, 'Phone is required'),
  }),
  shipping_address: z.object({
    address_line_1: z.string().min(1, 'Address is required'),
    address_line_2: z.string().optional(),
    city:           z.string().min(1, 'City is required'),
    state:          z.string().min(1, 'State is required'),
    country:        z.string().optional(),
    postal_code:    z.string().min(1, 'Postal code is required'),
  }),
  package: z.object({
    weight: z.number().positive('Weight must be greater than 0'),
    length: z.number().positive().optional(),
    width:  z.number().positive().optional(),
    height: z.number().positive().optional(),
  }),
  items:        z.array(z.any()).optional(),
  warehouse_id: z.string().uuid().optional(),
  notes:        z.string().optional(),
});

shopifyAppRouter.post(
  '/orders',
  ah(async (req: ShopifyAppRequest, res: Response) => {
    const store    = req.store!;
    const sellerId = store.seller_id;
    const dto      = createOrderSchema.parse(req.body);

    // Idempotency: if this Shopify order already exists, return it
    const existing = await queryOne<{ id: string; mozopost_order_id: string; status: string }>(
      `SELECT id, mozopost_order_id, status FROM orders
       WHERE seller_id = $1 AND shopify_order_id = $2`,
      [sellerId, dto.shopify_order_id],
    );
    if (existing) {
      return res.status(200).json({
        success: true,
        already_exists: true,
        mozopost_order_id: existing.mozopost_order_id,
        order_id: existing.id,
        status: existing.status,
        message: 'Order already exists in Mozopost',
      });
    }

    // Resolve warehouse
    const resolvedWarehouse = dto.warehouse_id
      ? await queryOne<{ id: string; pincode: string; name: string; contact_phone: string; address_line1: string }>(
          `SELECT id, pincode, name, contact_phone, address_line1
           FROM warehouses WHERE id = $1 AND seller_id = $2 AND is_active = true`,
          [dto.warehouse_id, sellerId],
        )
      : await getDefaultWarehouse(sellerId);
    const warehouseId = resolvedWarehouse?.id || null;

    const { weight: deadWeightKg, length: lengthCm, width: widthCm, height: heightCm } = dto.package;
    const volWeight = lengthCm && widthCm && heightCm ? (lengthCm * widthCm * heightCm) / 5000 : 0;
    const billedWeightKg = Math.max(deadWeightKg, volWeight);

    const order = await withTransaction(async client => {
      const result = await client.query(
        `INSERT INTO orders (
          seller_id, shopify_order_id, seller_order_id, status, payment_mode,
          consignee_name, consignee_phone, consignee_email,
          consignee_address1, consignee_address2, consignee_city, consignee_state, consignee_pincode,
          warehouse_id,
          dead_weight_kg, length_cm, width_cm, height_cm, volumetric_weight_kg, billed_weight_kg,
          declared_value, num_pieces, item_description,
          cod_amount, channel
        ) VALUES (
          $1,$2,$3,'unprocessed',$4,
          $5,$6,$7,
          $8,$9,$10,$11,$12,
          $13,
          $14,$15,$16,$17,$18,$19,
          $20,$21,$22,
          $23,'shopify'
        ) RETURNING id, mozopost_order_id, status, created_at`,
        [
          sellerId,
          dto.shopify_order_id,
          dto.shopify_order_name || dto.shopify_order_id,
          dto.payment_mode,
          dto.customer.name, dto.customer.phone, dto.customer.email || null,
          dto.shipping_address.address_line_1, dto.shipping_address.address_line_2 || null,
          dto.shipping_address.city, dto.shipping_address.state, dto.shipping_address.postal_code,
          warehouseId,
          deadWeightKg, lengthCm || null, widthCm || null, heightCm || null, volWeight, billedWeightKg,
          dto.declared_value,
          dto.items ? (dto.items.length || 1) : 1,
          dto.notes || null,
          dto.cod_amount,
        ],
      );
      const newOrder = result.rows[0];

      if (dto.items && dto.items.length > 0) {
        for (const item of dto.items) {
          await client.query(
            `INSERT INTO order_items (order_id, sku, name, quantity, unit_price, weight_kg)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [
              newOrder.id,
              item.sku || 'UNKNOWN',
              item.name || item.title || 'Product',
              item.quantity || 1,
              item.price || item.unit_price || 0,
              (item.grams || 0) / 1000,
            ],
          );
        }
      }

      await client.query(
        `UPDATE store_integrations SET total_imported = total_imported + 1, last_sync_at = NOW() WHERE id = $1`,
        [store.id],
      );

      return newOrder;
    });

    res.status(201).json({
      success: true,
      mozopost_order_id: order.mozopost_order_id,
      order_id: order.id,
      status: order.status,
      created_at: order.created_at,
      message: 'Order created successfully. Ready to be shipped.',
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// 2B. CREATE BULK ORDERS API
// POST /api/v1/shopify-app/orders/bulk
// ─────────────────────────────────────────────────────────────────────────────
const bulkOrderSchema = z.object({
  orders: z.array(createOrderSchema).min(1, 'At least one order is required').max(100, 'Maximum 100 orders per request'),
});

shopifyAppRouter.post(
  '/orders/bulk',
  ah(async (req: ShopifyAppRequest, res: Response) => {
    const store    = req.store!;
    const sellerId = store.seller_id;
    const dto      = bulkOrderSchema.parse(req.body);

    const defaultWarehouse = await getDefaultWarehouse(sellerId);
    let successfulCount = 0;
    let failedCount = 0;
    const results: any[] = [];

    for (const orderDto of dto.orders) {
      try {
        // Idempotency check
        const existing = await queryOne<{ id: string; mozopost_order_id: string; status: string }>(
          `SELECT id, mozopost_order_id, status FROM orders
           WHERE seller_id = $1 AND shopify_order_id = $2`,
          [sellerId, orderDto.shopify_order_id],
        );

        if (existing) {
          results.push({
            shopify_order_id: orderDto.shopify_order_id,
            success: true,
            already_exists: true,
            mozopost_order_id: existing.mozopost_order_id,
            message: 'Order already exists in Mozopost',
          });
          successfulCount++;
          continue;
        }

        // Resolve warehouse
        let warehouseId = defaultWarehouse?.id || null;
        if (orderDto.warehouse_id) {
          const w = await queryOne<{ id: string }>(
            `SELECT id FROM warehouses WHERE id = $1 AND seller_id = $2 AND is_active = true`,
            [orderDto.warehouse_id, sellerId],
          );
          if (w) warehouseId = w.id;
        }

        const { weight: deadWeightKg, length: lengthCm, width: widthCm, height: heightCm } = orderDto.package;
        const volWeight = lengthCm && widthCm && heightCm ? (lengthCm * widthCm * heightCm) / 5000 : 0;
        const billedWeightKg = Math.max(deadWeightKg, volWeight);

        const newOrder = await withTransaction(async client => {
          const result = await client.query(
            `INSERT INTO orders (
              seller_id, shopify_order_id, seller_order_id, status, payment_mode,
              consignee_name, consignee_phone, consignee_email,
              consignee_address1, consignee_address2, consignee_city, consignee_state, consignee_pincode,
              warehouse_id,
              dead_weight_kg, length_cm, width_cm, height_cm, volumetric_weight_kg, billed_weight_kg,
              declared_value, num_pieces, item_description,
              cod_amount, channel
            ) VALUES (
              $1,$2,$3,'unprocessed',$4,
              $5,$6,$7,
              $8,$9,$10,$11,$12,
              $13,
              $14,$15,$16,$17,$18,$19,
              $20,$21,$22,
              $23,'shopify'
            ) RETURNING id, mozopost_order_id`,
            [
              sellerId,
              orderDto.shopify_order_id,
              orderDto.shopify_order_name || orderDto.shopify_order_id,
              orderDto.payment_mode,
              orderDto.customer.name, orderDto.customer.phone, orderDto.customer.email || null,
              orderDto.shipping_address.address_line_1, orderDto.shipping_address.address_line_2 || null,
              orderDto.shipping_address.city, orderDto.shipping_address.state, orderDto.shipping_address.postal_code,
              warehouseId,
              deadWeightKg, lengthCm || null, widthCm || null, heightCm || null, volWeight, billedWeightKg,
              orderDto.declared_value,
              orderDto.items ? (orderDto.items.length || 1) : 1,
              orderDto.notes || null,
              orderDto.cod_amount,
            ],
          );
          const order = result.rows[0];

          if (orderDto.items && orderDto.items.length > 0) {
            for (const item of orderDto.items) {
              await client.query(
                `INSERT INTO order_items (order_id, sku, name, quantity, unit_price, weight_kg)
                 VALUES ($1,$2,$3,$4,$5,$6)`,
                [
                  order.id,
                  item.sku || 'UNKNOWN',
                  item.name || item.title || 'Product',
                  item.quantity || 1,
                  item.price || item.unit_price || 0,
                  (item.grams || 0) / 1000,
                ],
              );
            }
          }
          return order;
        });

        results.push({
          shopify_order_id: orderDto.shopify_order_id,
          success: true,
          mozopost_order_id: newOrder.mozopost_order_id,
          message: 'Order created successfully',
        });
        successfulCount++;
      } catch (err: any) {
        results.push({
          shopify_order_id: orderDto.shopify_order_id,
          success: false,
          message: err.message || 'Failed to create order',
        });
        failedCount++;
      }
    }

    if (successfulCount > 0) {
      await query(
        `UPDATE store_integrations SET total_imported = total_imported + $1, last_sync_at = NOW() WHERE id = $2`,
        [successfulCount, store.id],
      );
    }

    res.status(201).json({
      success: true,
      summary: {
        total: dto.orders.length,
        successful: successfulCount,
        failed: failedCount,
      },
      results,
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// 3. UPDATE ORDER API
// PUT /api/v1/shopify-app/orders/:shopifyOrderId
// ─────────────────────────────────────────────────────────────────────────────
const updateOrderSchema = z
  .object({
    status: z.enum(['cancelled']).optional(),
    customer: z
      .object({
        name:  z.string().min(2).optional(),
        email: z.string().email().optional().or(z.literal('')),
        phone: z.string().min(6).optional(),
      })
      .optional(),
    shipping_address: z
      .object({
        address_line_1: z.string().optional(),
        address_line_2: z.string().optional(),
        city:           z.string().optional(),
        state:          z.string().optional(),
        postal_code:    z.string().optional(),
      })
      .optional(),
    declared_value: z.number().min(0).optional(),
    cod_amount:     z.number().min(0).optional(),
    notes:          z.string().optional(),
  })
  .refine(data => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update',
  });

shopifyAppRouter.put(
  '/orders/:shopifyOrderId',
  ah(async (req: ShopifyAppRequest, res: Response) => {
    const store    = req.store!;
    const sellerId = store.seller_id;
    const { shopifyOrderId } = req.params;
    const dto = updateOrderSchema.parse(req.body);

    const order = await queryOne<{
      id: string; mozopost_order_id: string; status: string; total_freight: string;
    }>(
      `SELECT id, mozopost_order_id, status, total_freight
       FROM orders WHERE seller_id = $1 AND shopify_order_id = $2`,
      [sellerId, shopifyOrderId],
    );
    if (!order) throw new ApiError(404, `Order with Shopify ID "${shopifyOrderId}" not found in Mozopost.`);

    const updatedFields: string[] = [];

    await withTransaction(async client => {
      if (dto.status === 'cancelled') {
        if (['in_transit', 'out_for_delivery', 'delivered'].includes(order.status)) {
          throw new ApiError(422, `Cannot cancel order in status "${order.status}". Contact Mozopost support.`);
        }
        if (order.status !== 'cancelled') {
          await client.query(`UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [order.id]);
          if (order.status === 'booked' && parseFloat(order.total_freight) > 0) {
            const w = await client.query(`SELECT id, balance FROM wallets WHERE seller_id = $1`, [sellerId]);
            if (w.rows.length > 0) {
              const wallet = w.rows[0];
              const balBefore = parseFloat(wallet.balance);
              const balAfter  = balBefore + parseFloat(order.total_freight);
              await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [balAfter, wallet.id]);
              await client.query(
                `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
                 VALUES ($1,'refund',$2,$3,$4,$5,$6)`,
                [wallet.id, order.total_freight, balBefore, balAfter, order.id,
                 `Refund — order ${order.mozopost_order_id} cancelled via Shopify app`],
              );
            }
          }
          updatedFields.push('status');
        }
      }

      const setClauses: string[] = [];
      const params: any[]        = [];
      const addField = (col: string, val: any) => {
        if (val !== undefined && val !== null) {
          params.push(val); setClauses.push(`${col} = $${params.length}`); updatedFields.push(col);
        }
      };
      if (dto.customer) {
        addField('consignee_name', dto.customer.name);
        addField('consignee_phone', dto.customer.phone);
        addField('consignee_email', dto.customer.email);
      }
      if (dto.shipping_address) {
        addField('consignee_address1', dto.shipping_address.address_line_1);
        addField('consignee_address2', dto.shipping_address.address_line_2);
        addField('consignee_city',     dto.shipping_address.city);
        addField('consignee_state',    dto.shipping_address.state);
        addField('consignee_pincode',  dto.shipping_address.postal_code);
      }
      addField('declared_value',   dto.declared_value);
      addField('cod_amount',       dto.cod_amount);
      addField('item_description', dto.notes);

      if (setClauses.length > 0) {
        if (['delivered', 'cancelled'].includes(order.status) && dto.status !== 'cancelled') {
          throw new ApiError(422, `Cannot update details of a "${order.status}" order.`);
        }
        params.push(order.id);
        await client.query(
          `UPDATE orders SET ${setClauses.join(', ')}, updated_at = NOW() WHERE id = $${params.length}`,
          params,
        );
      }
    });

    res.json({
      success: true,
      mozopost_order_id: order.mozopost_order_id,
      order_id: order.id,
      updated_fields: updatedFields,
      message: updatedFields.length > 0 ? 'Order updated successfully' : 'No changes were needed',
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// 4. CREATE SHIPMENT API
// POST /api/v1/shopify-app/orders/:shopifyOrderId/shipment
//
// Creates a shipment for an existing order:
//   → If order is UNPROCESSED: books AWB with courier + deducts freight from wallet
//   → If order is already BOOKED: idempotent — returns existing shipment details
//   → If order is CANCELLED:  returns 422
//
// Response always includes: shipment_id, awb_number, courier_name, initial_status
//
// Both paths (Shopify app calling this OR seller shipping from Mozopost dashboard)
// are fully supported. Whichever happens first wins — the second call is idempotent.
// ─────────────────────────────────────────────────────────────────────────────
shopifyAppRouter.post(
  '/orders/:shopifyOrderId/shipment',
  ah(async (req: ShopifyAppRequest, res: Response) => {
    const store    = req.store!;
    const sellerId = store.seller_id;
    const { shopifyOrderId } = req.params;

    // Optional: caller can specify a courier — otherwise auto-allocated
    const { courier_id: reqCourierId } = req.body || {};

    // 1. Find order
    const order = await queryOne<any>(
      `SELECT o.*, c.name AS courier_name, c.code AS courier_code
       FROM orders o
       LEFT JOIN couriers c ON c.id = o.courier_id
       WHERE o.seller_id = $1 AND o.shopify_order_id = $2`,
      [sellerId, shopifyOrderId],
    );

    if (!order) {
      throw new ApiError(
        404,
        `Order with Shopify ID "${shopifyOrderId}" not found. Create the order first via POST /orders.`,
      );
    }

    // 2. Idempotent: already booked — return existing shipment info
    if (order.awb_number && ['booked', 'picked', 'in_transit', 'out_for_delivery', 'delivered'].includes(order.status)) {
      const existingShipment = await queryOne<{ id: string }>(
        `SELECT id FROM shipments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [order.id],
      );

      let shipmentId = existingShipment?.id;
      if (!shipmentId) {
        const created = await queryOne<{ id: string }>(
          `INSERT INTO shipments (order_id, seller_id, store_id, awb_number, courier_name, courier_code, status, booked_via)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'dashboard') RETURNING id`,
          [order.id, sellerId, store.id, order.awb_number,
           order.courier_name || 'Unknown', order.courier_code || 'unknown', order.status],
        );
        shipmentId = created!.id;
      }

      return res.status(200).json({
        success: true,
        already_booked: true,
        shipment_id:       shipmentId,
        mozopost_order_id: order.mozopost_order_id,
        awb_number:        order.awb_number,
        tracking_number:   order.awb_number,
        courier_name:      order.courier_name || null,
        initial_status:    order.status,
        label_url:         order.label_url || null,
        message:           'Shipment already booked for this order',
      });
    }

    // 3. Validate: only unprocessed orders can be booked
    if (order.status === 'cancelled') {
      throw new ApiError(422, 'Cannot create shipment for a cancelled order.');
    }
    if (order.status !== 'unprocessed') {
      throw new ApiError(422, `Cannot create shipment for order in status "${order.status}".`);
    }

    // 4. Get warehouse for origin pincode
    const warehouse = order.warehouse_id
      ? await queryOne<{ id: string; pincode: string; name: string; contact_phone: string; address_line1: string; city: string; state: string }>(
          `SELECT id, pincode, name, contact_phone, address_line1, city, state FROM warehouses WHERE id = $1`,
          [order.warehouse_id],
        )
      : await getDefaultWarehouse(sellerId);

    if (!warehouse) {
      throw new ApiError(400, 'Please add a warehouse first before you can ship the order.');
    }

    const originPincode = warehouse.pincode;

    // 5. Calculate billed weight
    const deadWeightKg = parseFloat(order.dead_weight_kg || '0');
    const volWeight =
      order.length_cm && order.width_cm && order.height_cm
        ? (parseFloat(order.length_cm) * parseFloat(order.width_cm) * parseFloat(order.height_cm)) / 5000
        : 0;
    const billedWeight = Math.max(deadWeightKg, volWeight);

    const isDevMode = process.env.MODE === 'dev' || process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'dev' || process.env.MOCK_COURIER === 'true';

    // 6. Rate & courier allocation
    let rate;
    if (isDevMode) {
      const dummyCourier = await queryOne<{ id: string, code: string }>(`SELECT id, code FROM couriers LIMIT 1`);
      if (dummyCourier) {
        rate = {
          courierId: dummyCourier.id,
          courierCode: dummyCourier.code,
          baseFreight: 50,
          codCharge: 0,
          marginApplied: 10,
          totalFreight: 60
        };
      }
    } else {
      if (reqCourierId) {
        rate = await calculateRate({
          courierId:   reqCourierId,
          sellerId,
          weightKg:    billedWeight,
          paymentMode: order.payment_mode,
          codAmount:   parseFloat(order.cod_amount || '0'),
        });
      } else {
        rate = await autoAllocateCourier(
          sellerId, originPincode, order.consignee_pincode,
          billedWeight, order.payment_mode, parseFloat(order.cod_amount || '0'),
        );
      }
    }
    
    if (!rate) throw new ApiError(422, 'No courier available for this route/weight combination.');

    // 7. Wallet check + deduction (in transaction)
    await withTransaction(async client => {
      const walletRes = await client.query(
        `SELECT id, balance, COALESCE(credit_outstanding,0) AS credit_outstanding FROM wallets WHERE seller_id = $1`,
        [sellerId],
      );
      if (!walletRes.rows.length) throw new ApiError(500, 'Wallet not found for seller.');

      const wallet      = walletRes.rows[0];
      const balance     = parseFloat(wallet.balance);
      const outstanding = parseFloat(wallet.credit_outstanding);

      const cfRes = await client.query(
        `SELECT * FROM credit_facilities WHERE seller_id = $1 AND status = 'active'`, [sellerId],
      );
      const cf = cfRes.rows[0] || null;

      let availableToSpend = balance;
      if (cf) {
        availableToSpend = balance + (parseFloat(cf.credit_limit) - outstanding);
      }

      if (availableToSpend < rate!.totalFreight) {
        throw new ApiError(402,
          `Insufficient wallet balance. Required ₹${rate!.totalFreight.toFixed(2)}, available ₹${availableToSpend.toFixed(2)}. ` +
          `Please recharge the seller wallet from the Mozopost dashboard.`,
        );
      }

      const useCredit = cf ? balance < rate!.totalFreight : false;
      const charge    = rate!.totalFreight;

      if (useCredit && cf) {
        const walletPays     = Math.min(balance, charge);
        const creditPays     = charge - walletPays;
        const balAfter       = balance - walletPays;
        const newOutstanding = outstanding + creditPays;
        await client.query(
          `UPDATE wallets SET balance = $1, credit_outstanding = $2 WHERE id = $3`,
          [balAfter, newOutstanding, wallet.id],
        );
        await client.query(
          `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
           VALUES ($1,'credit_utilized',$2,$3,$4,$5,$6)`,
          [wallet.id, charge, balance, balAfter, order.id,
           `Freight on credit — Shopify order ${shopifyOrderId} (${order.mozopost_order_id})`],
        );
      } else {
        const balBefore = balance;
        const balAfter  = balBefore - charge;
        await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [balAfter, wallet.id]);
        await client.query(
          `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
           VALUES ($1,'debit',$2,$3,$4,$5,$6)`,
          [wallet.id, charge, balBefore, balAfter, order.id,
           `Freight — Shopify order ${shopifyOrderId} (${order.mozopost_order_id})`],
        );
      }

      // Assign courier & freight to order
      await client.query(
        `UPDATE orders SET courier_id=$1, auto_allocated=$2,
         base_freight=$3, cod_charge=$4, margin_applied=$5, total_freight=$6,
         billed_weight_kg=$7, updated_at=NOW() WHERE id=$8`,
        [rate!.courierId, !reqCourierId, rate!.baseFreight, rate!.codCharge,
         rate!.marginApplied, rate!.totalFreight, billedWeight, order.id],
      );
    });

    // 8. Book AWB with courier adapter
    let booking: any;
    if (isDevMode) {
      booking = {
        success: true,
        awbNumber: 'MOCK_AWB_' + Date.now(),
        mock: true
      };
    } else {
      const adapter = getAdapter(rate.courierCode);
      booking = await adapter.book({
        orderId:         order.id,
        mozopostOrderId: order.mozopost_order_id,
        customer: { name: order.consignee_name, phone: order.consignee_phone, email: order.consignee_email },
        shipping_address: {
          address_line_1: order.consignee_address1, address_line_2: order.consignee_address2,
          city: order.consignee_city, state: order.consignee_state, postal_code: order.consignee_pincode,
        },
        originPincode, warehouseId: warehouse.id, originName: warehouse.name,
        originPhone: warehouse.contact_phone, originAddress: warehouse.address_line1,
        originCity: warehouse.city, originState: warehouse.state,
        package: { weight: billedWeight },
        payment_mode: order.payment_mode,
        cod_amount:   parseFloat(order.cod_amount || '0'),
        declared_value: parseFloat(order.declared_value || '0'),
      });
    }

    // 9. Handle booking result
    if (!booking.success) {
      // Refund wallet on courier failure
      await withTransaction(async client => {
        await client.query(
          `UPDATE orders SET status = 'unprocessed', courier_id = NULL, updated_at = NOW() WHERE id = $1`,
          [order.id],
        );
        const w2 = await client.query(`SELECT id, balance FROM wallets WHERE seller_id = $1`, [sellerId]);
        const w  = w2.rows[0];
        const currBal     = parseFloat(w.balance);
        const refBalAfter = currBal + rate!.totalFreight;
        await client.query(`UPDATE wallets SET balance = $1 WHERE id = $2`, [refBalAfter, w.id]);
        await client.query(
          `INSERT INTO wallet_transactions (wallet_id, type, amount, balance_before, balance_after, order_id, description)
           VALUES ($1,'refund',$2,$3,$4,$5,$6)`,
          [w.id, rate!.totalFreight, currBal, refBalAfter, order.id,
           `Refund — Courier booking failed for Shopify order ${shopifyOrderId}`],
        );
      });
      throw new ApiError(502, `Courier booking failed: ${booking.error || 'Courier API rejected the request.'}`);
    }

    // 10. Update order status + tracking event
    await query(
      `UPDATE orders SET awb_number=$1, status='booked', updated_at=NOW() WHERE id=$2`,
      [booking.awbNumber, order.id],
    );
    await query(
      `INSERT INTO tracking_events (order_id, status, location, description, source)
       VALUES ($1,'booked','Origin Hub','Shipment booked via Shopify app',$2)`,
      [order.id, booking.mock ? 'mock' : 'live'],
    );

    // 11. Fetch courier name
    const courierRow = await queryOne<{ name: string }>(
      `SELECT name FROM couriers WHERE id = $1`, [rate.courierId],
    );

    // 12. Create shipment record
    const shipmentRecord = await queryOne<{ id: string }>(
      `INSERT INTO shipments (order_id, seller_id, store_id, awb_number, courier_id, courier_name, courier_code, status, booked_via)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'booked','shopify_app') RETURNING id`,
      [order.id, sellerId, store.id, booking.awbNumber,
       rate.courierId, courierRow?.name || rate.courierCode, rate.courierCode],
    );

    // 13. Non-blocking: also push fulfillment to Shopify (marks order as fulfilled there too)
    pushFulfillmentToShopify(order.id, booking.awbNumber!, courierRow?.name || rate.courierCode, rate.courierCode)
      .catch(err => console.error('[shopify-app] Fulfillment push after Create Shipment failed:', err));

    res.status(201).json({
      success:           true,
      shipment_id:       shipmentRecord!.id,
      mozopost_order_id: order.mozopost_order_id,
      awb_number:        booking.awbNumber,
      tracking_number:   booking.awbNumber,
      courier_name:      courierRow?.name || rate.courierCode,
      initial_status:    'booked',
      label_url:         null,
      mock:              booking.mock || false,
      message:           'Shipment created successfully',
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// 5. CREATE BULK SHIPMENTS API
// POST /api/v1/shopify-app/shipments/bulk
// ─────────────────────────────────────────────────────────────────────────────
const bulkShipmentSchema = z.object({
  orderIds: z.array(z.string().uuid()).optional(),
  shopifyOrderIds: z.array(z.string()).optional(),
}).refine(data => (data.orderIds?.length || 0) + (data.shopifyOrderIds?.length || 0) > 0, {
  message: "At least one of 'orderIds' or 'shopifyOrderIds' must be provided and not empty.",
});

shopifyAppRouter.post(
  '/shipments/bulk',
  ah(async (req: ShopifyAppRequest, res: Response) => {
    const store = req.store!;
    const sellerId = store.seller_id;
    const dto = bulkShipmentSchema.parse(req.body);

    const finalOrderIds = new Set<string>();

    if (dto.orderIds && dto.orderIds.length > 0) {
      dto.orderIds.forEach(id => finalOrderIds.add(id));
    }

    if (dto.shopifyOrderIds && dto.shopifyOrderIds.length > 0) {
      const orderRows = await query<{ id: string }>(
        `SELECT id FROM orders WHERE seller_id = $1 AND shopify_order_id = ANY($2)`,
        [sellerId, dto.shopifyOrderIds]
      );
      orderRows.forEach(r => finalOrderIds.add(r.id));
    }

    const { processBulkBook } = await import('../orders/services');
    const results = await processBulkBook(sellerId, Array.from(finalOrderIds));

    res.status(201).json({
      success: true,
      message: 'Bulk shipment processing completed',
      summary: {
        total: finalOrderIds.size,
        successful: results.filter(r => r.success).length,
        failed: results.filter(r => !r.success).length,
      },
      results,
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// 5. UPDATE SHIPMENT API
// PUT /api/v1/shopify-app/shipments/:awbNumber
// ─────────────────────────────────────────────────────────────────────────────
const validShipmentStatuses = [
  'booked', 'picked', 'in_transit', 'out_for_delivery',
  'delivered', 'rto_initiated', 'rto_in_transit', 'rto_delivered',
  'cancelled', 'failed', 'lost',
] as const;

const updateShipmentSchema = z.object({
  status:      z.enum(validShipmentStatuses).optional(),
  location:    z.string().optional(),
  description: z.string().optional(),
});

shopifyAppRouter.put(
  '/shipments/:awbNumber',
  ah(async (req: ShopifyAppRequest, res: Response) => {
    const store    = req.store!;
    const sellerId = store.seller_id;
    const { awbNumber } = req.params;
    const dto = updateShipmentSchema.parse(req.body);

    const order = await queryOne<{ id: string; mozopost_order_id: string; status: string }>(
      `SELECT id, mozopost_order_id, status FROM orders WHERE awb_number = $1 AND seller_id = $2`,
      [awbNumber, sellerId],
    );
    if (!order) throw new ApiError(404, `No shipment found with AWB "${awbNumber}" for this store.`);

    const updatedFields: string[] = [];

    if (dto.status && dto.status !== order.status) {
      await query(
        `UPDATE orders SET status=$1, last_tracking_status=$2, last_tracking_at=NOW(), updated_at=NOW() WHERE id=$3`,
        [dto.status, dto.status, order.id],
      );
      updatedFields.push('status');
    }

    if (dto.status || dto.location || dto.description) {
      await query(
        `INSERT INTO tracking_events (order_id, status, location, description, source)
         VALUES ($1,$2,$3,$4,'shopify_app')`,
        [order.id, dto.status || order.status, dto.location || '',
         dto.description || dto.status || 'Status updated via Shopify app'],
      );
      if (dto.location)    updatedFields.push('location');
      if (dto.description) updatedFields.push('description');
    }

    if (dto.status) {
      await query(
        `UPDATE shipments SET status=$1, updated_at=NOW() WHERE awb_number=$2 AND seller_id=$3`,
        [dto.status, awbNumber, sellerId],
      );
    }

    res.json({
      success:           true,
      awb_number:        awbNumber,
      mozopost_order_id: order.mozopost_order_id,
      updated_status:    dto.status || order.status,
      updated_fields:    updatedFields,
      message:           updatedFields.length > 0 ? 'Shipment updated successfully' : 'No changes were needed',
    });
  }),
);
