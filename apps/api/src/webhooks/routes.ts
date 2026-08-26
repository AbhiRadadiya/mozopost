import { Router } from "express";
import { query, queryOne } from "../db/pool";
import { ah, ApiError } from "../middleware";
import { shopifyWebhooksRouter } from "./shopify";
import { success } from "zod/v4";

export const webhooksRouter = Router();

webhooksRouter.use("/shopify", shopifyWebhooksRouter);

/**
 * Generic courier status webhook. In production, point your courier's
 * webhook URL at POST /api/v1/webhooks/courier-status (no auth — couriers
 * call this directly; verify with a shared secret in production).
 *
 * Body: { awbNumber, status, location?, description?, ndrReason? }
 */
webhooksRouter.post(
  "/courier-status",
  ah(async (req, res) => {
    const { awbNumber, status, location, description, ndrReason, chargedWeightKg } = req.body;
    if (!awbNumber || !status) throw new ApiError(400, "awbNumber and status are required");

    const order = await queryOne<any>(`SELECT * FROM orders WHERE awb_number = $1`, [awbNumber]);
    if (!order) throw new ApiError(404, "No order found for this AWB");

    await query(
      `INSERT INTO tracking_events (order_id, status, location, description, source)
       VALUES ($1,$2,$3,$4,'webhook')`,
      [order.id, status, location || "", description || status],
    );
    await query(
      `UPDATE orders SET status = $1, last_tracking_status = $2, last_tracking_at = NOW(), delivered_at = CASE WHEN $1 = 'delivered' AND delivered_at IS NULL THEN NOW() ELSE delivered_at END WHERE id = $3`,
      [status, status, order.id],
    );

    // Auto-flag weight discrepancy when courier posts a charged weight
    if (chargedWeightKg && parseFloat(chargedWeightKg) > 0) {
      const sellerKg = parseFloat(order.dead_weight_kg) || 0;
      const volKg = parseFloat(order.volumetric_weight_kg) || 0;
      const billedKg = Math.max(sellerKg, volKg);
      const chargedKg = parseFloat(chargedWeightKg);
      const diffGm = Math.round((chargedKg - billedKg) * 1000);
      const diffPct = billedKg > 0 ? ((chargedKg - billedKg) / billedKg) * 100 : 0;
      if (diffPct >= 20) {
        await query(
          `UPDATE orders SET
             courier_charged_weight_kg = $1,
             weight_discrepancy_gm = $2,
             weight_discrepancy_auto_flagged = true
           WHERE id = $3`,
          [chargedKg, diffGm, order.id],
        );
      }
    }

    if (status === "failed" && ndrReason) {
      const lastAttempt = await queryOne<{ count: string }>(
        `SELECT COUNT(*)::text as count FROM ndr_records WHERE order_id = $1`,
        [order.id],
      );
      const attemptNumber = parseInt(lastAttempt?.count || "0", 10) + 1;
      await query(`INSERT INTO ndr_records (order_id, attempt_number, ndr_reason) VALUES ($1,$2,$3)`, [
        order.id,
        attemptNumber,
        ndrReason,
      ]);
    }

    res.json({ message: "Webhook processed" });
  }),
);

/**
 * Normalization Engine:
 * Maps Partner-specific statuses (Ekart) to Mozopost unified statuses.
 */
function normalizeEkartStatus(rawStatus: string): string {
  const statusMap: Record<string, string> = {
    Pickup_Scheduled: "manifested",
    Picked_Up: "picked_up",
    In_Transit: "in_transit",
    Out_of_Hub: "in_transit",
    Out_For_Delivery: "out_for_delivery",
    Delivered: "delivered",
    Delivery_Failed: "failed", // triggers NDR logic below
    RTO_Initiated: "rto_initiated",
    RTO_Delivered: "rto_delivered",
    Cancelled: "cancelled",
  };

  return statusMap[rawStatus] || ""; // default fallback
}

/**
 * Endpoint for Ekart to push real-time tracking updates.
 * POST /api/v1/webhooks/ekart
 */
webhooksRouter.post(
  "/ekart",
  ah(async (req, res) => {
    // Ekart Webhook Payload Example:
    // { "awb": "FMPC12345678", "status": "Out_For_Delivery", "timestamp": "...", "location": "..." }
    const awb = req.body.awb || req.body.wbn || req.body.id;
    const status = req.body.status;
    const location = req.body.location;
    const timestamp = req.body.timestamp || req.body.ctime;
    const reason = req.body.reason || req.body.desc;

    if (!awb || !status) throw new ApiError(400, "awb and status are required");

    const unifiedStatus = normalizeEkartStatus(status);
    console.log(`[WEBHOOK - EKART] Received status ${status} for AWB ${awb}. Mapped to ${unifiedStatus}`);

    if (!!!unifiedStatus) {
      return res.json({
        success: false,
        message: `Unknown Status: ${status}`,
      });
    }

    const order = await queryOne<any>(`SELECT * FROM orders WHERE awb_number = $1`, [awb]);
    if (!order) throw new ApiError(404, "No order found for this AWB");

    await query(
      `INSERT INTO tracking_events (order_id, status, location, description, source)
       VALUES ($1,$2,$3,$4,'webhook')`,
      [order.id, unifiedStatus, location || "", reason || status],
    );
    await query(
      `UPDATE orders
   SET
     status = $1::order_status,
     last_tracking_status = $2,
     last_tracking_at = NOW(),
     delivered_at = CASE
       WHEN $1::order_status = 'delivered'
            AND delivered_at IS NULL
       THEN NOW()
       ELSE delivered_at
     END
   WHERE id = $3`,
      [unifiedStatus, status, order.id],
    );

    // Handle NDR
    if (unifiedStatus === "failed") {
      const lastAttempt = await queryOne<{ count: string }>(
        `SELECT COUNT(*)::text as count FROM ndr_records WHERE order_id = $1`,
        [order.id],
      );
      const attemptNumber = parseInt(lastAttempt?.count || "0", 10) + 1;
      await query(`INSERT INTO ndr_records (order_id, attempt_number, ndr_reason) VALUES ($1,$2,$3)`, [
        order.id,
        attemptNumber,
        reason || "Delivery Failed",
      ]);
    }

    res.json({ success: true, message: "Ekart Webhook processed" });
  }),
);

/**
 * Normalization Engine: Delhivery
 */
function normalizeDelhiveryStatus(rawStatus: string): string {
  const statusMap: Record<string, string> = {
    Manifested: "manifested",
    "Picked Up": "picked_up",
    "In Transit": "in_transit",
    Pending: "in_transit",
    Dispatched: "in_transit",
    "Out for Delivery": "out_for_delivery",
    Delivered: "delivered",
    RTO: "rto_initiated",
    Returned: "rto_delivered",
    Cancelled: "cancelled",
  };
  return statusMap[rawStatus] || "in_transit";
}

/**
 * Endpoint for Delhivery to push real-time tracking updates.
 * POST /api/v1/webhooks/delhivery
 */
webhooksRouter.post(
  "/delhivery",
  ah(async (req, res) => {
    // Delhivery Payload structure: { "Waybill": "...", "Status": { "Status": "Out for Delivery", ... } }
    const awb = req.body.Waybill || req.body.waybill || req.body.awb || req.body.AWB || req.body.Shipment?.AWB;
    const statusObj = req.body.Status || req.body.status || req.body.Shipment?.Status || {};
    const status = typeof statusObj === "string" ? statusObj : statusObj.Status || statusObj.status;
    const location = typeof statusObj === "object" ? statusObj.Location || statusObj.location : "";
    const instructions = typeof statusObj === "object" ? statusObj.Instructions || statusObj.instructions : "";

    if (!awb || !status) {
      console.log("[WEBHOOK - DELHIVERY] Missing AWB or Status in payload");
      return res.status(200).json({ success: true, message: "Payload received but missing awb/status" });
    }

    const unifiedStatus = normalizeDelhiveryStatus(status);
    console.log(`[WEBHOOK - DELHIVERY] Received status ${status} for AWB ${awb}. Mapped to ${unifiedStatus}`);

    const order = await queryOne<any>(`SELECT * FROM orders WHERE awb_number = $1`, [awb]);
    if (!order) {
      console.log(`[WEBHOOK - DELHIVERY] No order found for AWB ${awb}`);
      return res.status(200).json({ success: true, message: "Order not found" });
    }

    await query(
      `INSERT INTO tracking_events (order_id, status, location, description, source)
       VALUES ($1,$2,$3,$4,'webhook')`,
      [order.id, unifiedStatus, location || "", instructions || status],
    );
    await query(
      `UPDATE orders SET status = $1, last_tracking_status = $2, last_tracking_at = NOW(), delivered_at = CASE WHEN $1 = 'delivered' AND delivered_at IS NULL THEN NOW() ELSE delivered_at END WHERE id = $3`,
      [unifiedStatus, status, order.id],
    );

    res.json({ success: true, message: "Delhivery Webhook processed" });
  }),
);

/**
 * Normalization Engine: XpressBees
 */
function normalizeXpressBeesStatus(rawStatus: string): string {
  const statusMap: Record<string, string> = {
    Manifested: "manifested",
    "Picked Up": "picked_up",
    "In Transit": "in_transit",
    "Out For Delivery": "out_for_delivery",
    Delivered: "delivered",
    "RTO Initiated": "rto_initiated",
    "RTO Delivered": "rto_delivered",
    Cancelled: "cancelled",
  };
  return statusMap[rawStatus] || "in_transit";
}

/**
 * Endpoint for XpressBees to push real-time tracking updates.
 * POST /api/v1/webhooks/xpressbees
 */
webhooksRouter.post(
  "/xpressbees",
  ah(async (req, res) => {
    // XpressBees Payload structure typically includes awb/waybill and status
    console.log("[WEBHOOK - XPRESSBEES] Raw Payload:", JSON.stringify(req.body, null, 2));

    // Attempt to extract standard fields (adjust based on actual payload structure)
    const awb = req.body.awb || req.body.waybill || req.body.awb_number;
    const status = req.body.status || req.body.current_status;
    const location = req.body.location || req.body.current_location;
    const reason = req.body.reason || req.body.ndr_reason;

    if (!awb || !status) {
      console.log("[WEBHOOK - XPRESSBEES] Missing AWB or Status in payload");
      return res.status(200).json({ success: true, message: "Payload received but missing awb/status" });
    }

    const unifiedStatus = normalizeXpressBeesStatus(status);
    console.log(`[WEBHOOK - XPRESSBEES] Mapped status ${status} for AWB ${awb} to ${unifiedStatus}`);

    const order = await queryOne<any>(`SELECT * FROM orders WHERE awb_number = $1`, [awb]);
    if (!order) {
      console.log(`[WEBHOOK - XPRESSBEES] No order found for AWB ${awb}`);
      return res.status(200).json({ success: true, message: "Order not found" });
    }

    await query(
      `INSERT INTO tracking_events (order_id, status, location, description, source)
       VALUES ($1,$2,$3,$4,'webhook')`,
      [order.id, unifiedStatus, location || "", reason || status],
    );
    await query(
      `UPDATE orders SET status = $1, last_tracking_status = $2, last_tracking_at = NOW(), delivered_at = CASE WHEN $1 = 'delivered' AND delivered_at IS NULL THEN NOW() ELSE delivered_at END WHERE id = $3`,
      [unifiedStatus, status, order.id],
    );

    // Handle NDR
    if (unifiedStatus === "failed") {
      const lastAttempt = await queryOne<{ count: string }>(
        `SELECT COUNT(*)::text as count FROM ndr_records WHERE order_id = $1`,
        [order.id],
      );
      const attemptNumber = parseInt(lastAttempt?.count || "0", 10) + 1;
      await query(`INSERT INTO ndr_records (order_id, attempt_number, ndr_reason) VALUES ($1,$2,$3)`, [
        order.id,
        attemptNumber,
        reason || "Delivery Failed",
      ]);
    }

    res.json({ success: true, message: "XpressBees Webhook processed" });
  }),
);

/**
 * Normalization Engine: Shadowfax
 */
function normalizeShadowfaxStatus(rawStatus: string): string {
  const statusMap: Record<string, string> = {
    received_from_client_warehouse: "picked_up",
    in_transit: "in_transit",
    pincode_updated: "in_transit",
    assigned_for_delivery: "out_for_delivery",
    ofd: "out_for_delivery",
    delivered: "delivered",
    nc: "failed", // Not Contactable
    na: "failed", // Not Attempted
    cid: "failed", // Customer Initiated Delay
    rts: "rto_initiated",
    rto: "rto_initiated",
    rts_in_process: "rto_in_transit",
    rts_ofd: "rto_in_transit",
    rts_d: "rto_delivered",
    rto_d: "rto_delivered",
    cancelled_by_seller: "cancelled",
    cancelled_by_customer: "cancelled",
    lost: "exception",
    item_misrouted: "exception",
  };
  return statusMap[rawStatus.toLowerCase().trim()] || "";
}

/**
 * Endpoint for Shadowfax to push real-time tracking updates.
 * POST /api/v1/webhooks/shadowfax
 */
webhooksRouter.post(
  "/shadowfax",
  ah(async (req, res) => {
    // Shadowfax typically posts a JSON payload containing awb_number and status
    const awb = req.body.awb_number || req.body.awb || req.body.waybill || req.body.id;

    const status = req.body.status || req.body.current_status || req.body.state;

    const location = req.body.location || req.body.current_location;

    const remarks = req.body.remarks || req.body.reason || req.body.description;

    if (!awb || !status) {
      console.log("[WEBHOOK - SHADOWFAX] Missing awb_number or status in payload");

      return res.status(200).json({
        success: true,
        message: "Payload received but missing awb_number/status",
      });
    }

    const unifiedStatus = normalizeShadowfaxStatus(status);

    if (!unifiedStatus) {
      return res.json({
        success: false,
        message: `Unknown Status: ${status}`,
      });
    }

    console.log(`[WEBHOOK - SHADOWFAX] Received status ${status} for AWB ${awb}. Mapped to ${unifiedStatus}`);

    const order = await queryOne<any>(`SELECT * FROM orders WHERE awb_number = $1`, [awb]);

    if (!order) {
      console.log(`[WEBHOOK - SHADOWFAX] No order found for AWB ${awb}`);

      return res.status(200).json({
        success: true,
        message: "Order not found",
      });
    }

    // Insert tracking event
    await query(
      `INSERT INTO tracking_events
        (order_id, status, location, description, source)
       VALUES
        ($1, $2::order_status, $3, $4, 'webhook')`,
      [order.id, unifiedStatus, location || "", remarks || status],
    );

    // Update order status
    await query(
      `UPDATE orders
       SET
         status = $1::order_status,
         last_tracking_status = $2,
         last_tracking_at = NOW(),
         delivered_at = CASE
           WHEN $1::order_status = 'delivered'::order_status
             AND delivered_at IS NULL
           THEN NOW()
           ELSE delivered_at
         END
       WHERE id = $3`,
      [unifiedStatus, status, order.id],
    );

    // Handle NDR
    if (unifiedStatus === "failed") {
      const lastAttempt = await queryOne<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM ndr_records
         WHERE order_id = $1`,
        [order.id],
      );

      const attemptNumber = parseInt(lastAttempt?.count || "0", 10) + 1;

      await query(
        `INSERT INTO ndr_records
          (order_id, attempt_number, ndr_reason)
         VALUES ($1, $2, $3)`,
        [order.id, attemptNumber, remarks || "Delivery Failed"],
      );
    }

    res.json({
      success: true,
      message: "Shadowfax Webhook processed",
    });
  }),
);
