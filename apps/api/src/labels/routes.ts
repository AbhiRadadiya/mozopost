/**
 * Label settings, and the labels themselves.
 *
 * A seller picks one paper size and one of eleven templates; that choice is
 * what comes out of the printer. There is no per-courier override and no
 * hardcoded courier-to-template map — the previous version had both, and the
 * map quietly won, so the design named on screen was not the design that
 * printed.
 *
 * The same eleven templates back the settings preview, drawn from the same
 * coordinates, so what a seller sees before saving is what a warehouse peels
 * off the roll.
 */
import { Router } from 'express';
import { z } from 'zod';
import PDFDocument from 'pdfkit';
import bwipjs from 'bwip-js';
import { query, queryOne } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { buildLabelData, buildLabelOptions, ItemRow, OrderRow } from './data';
import {
  Assets,
  drawA4Sheet,
  drawLabel,
  isSheetTemplate,
  LabelPaper,
  PAPER,
  Pen,
  SheetEntry,
  templateById,
  TEMPLATES,
} from './templates';

export const labelSettingsRouter = Router();

function sellerId(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller');
  return req.user!.sellerId;
}

/**
 * A batch is capped.
 *
 * Every label costs two barcode renders and a QR, so an unbounded `orderIds`
 * list was a way for one request to hold a worker for minutes and hand back a
 * PDF nobody could open. Five hundred is far more than a day's despatch for a
 * single seller and still finishes in seconds.
 */
const MAX_LABELS = 500;

// ── SETTINGS ──────────────────────────────────────────────────
labelSettingsRouter.get(
  '/settings',
  requireAuth,
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sid = sellerId(req);
    /**
     * Created on first read, and on conflict updated rather than inserted
     * twice. Two parallel requests — a double-click, two tabs, or React's
     * development double-mount — used to race here and hand the loser a 500 on
     * a brand-new seller's very first visit.
     */
    const settings = await queryOne(
      `INSERT INTO label_settings (seller_id) VALUES ($1)
       ON CONFLICT (seller_id) DO UPDATE SET updated_at = NOW()
       RETURNING *`,
      [sid],
    );
    // The registered name goes out too: with the custom brand name switched
    // off, this is what the label prints as the sender, so the preview needs it
    // to show the same thing the printer will.
    const seller = await queryOne<{ business_name: string }>(
      `SELECT business_name FROM sellers WHERE id = $1`,
      [sid],
    );
    res.json({ settings, templates: TEMPLATES, businessName: seller?.business_name ?? '' });
  }),
);

const settingsSchema = z.object({
  labelFormat: z.enum(['A4', '4x6', '4x4']).optional(),
  a4PerSheet: z.union([z.literal(2), z.literal(4)]).optional(),
  templateId: z.number().int().min(1).max(11).optional(),
  brandName: z.string().max(100).nullable().optional(),
  returnAddress: z.string().max(500).nullable().optional(),
  showBrandName: z.boolean().optional(),
  showOrderValue: z.boolean().optional(),
  showMobile: z.boolean().optional(),
  showCustomerAddress: z.boolean().optional(),
  showReturnAddr: z.boolean().optional(),
  hideProductName: z.boolean().optional(),
  showQr: z.boolean().optional(),
  showRouting: z.boolean().optional(),
  showBadges: z.boolean().optional(),
});

const COLUMN: Record<string, string> = {
  labelFormat: 'label_format',
  a4PerSheet: 'a4_per_sheet',
  templateId: 'template_id',
  brandName: 'brand_name',
  returnAddress: 'return_address',
  showBrandName: 'show_brand_name',
  showOrderValue: 'show_order_value',
  showMobile: 'show_mobile',
  showCustomerAddress: 'show_customer_address',
  showReturnAddr: 'show_return_addr',
  hideProductName: 'hide_product_name',
  showQr: 'show_qr',
  showRouting: 'show_routing',
  showBadges: 'show_badges',
};

labelSettingsRouter.patch(
  '/settings',
  requireAuth,
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sid = sellerId(req);
    const dto = settingsSchema.parse(req.body);

    /**
     * A template belongs to exactly one paper size, so the two cannot be saved
     * out of step. Rejecting the combination beats silently correcting it: a
     * seller who picked the A4 sheet and then switched to 4x6 should be told,
     * not handed a different template than the one on screen.
     */
    const format = dto.labelFormat;
    const template = dto.templateId;
    if (format && template && templateById(template).paper !== format) {
      throw new ApiError(400, `Template "${templateById(template).name}" is not drawn for ${format}`);
    }

    const fields: string[] = [];
    const params: unknown[] = [];
    for (const [key, value] of Object.entries(dto)) {
      if (value === undefined || !COLUMN[key]) continue;
      params.push(value);
      fields.push(`${COLUMN[key]} = $${params.length}`);
    }
    if (!fields.length) throw new ApiError(400, 'No fields to update');

    params.push(sid);
    const updated = await queryOne(
      `UPDATE label_settings SET ${fields.join(', ')}, updated_at = NOW()
        WHERE seller_id = $${params.length}
        RETURNING *`,
      params,
    );
    // No row means no settings to update — reporting success would tell the
    // seller their choice was saved when nothing was written.
    if (!updated) throw new ApiError(404, 'Label settings not found');

    res.json({ message: 'Label settings saved', settings: updated });
  }),
);

// ── BARCODES ──────────────────────────────────────────────────
async function code128(text: string): Promise<Buffer | null> {
  if (!text) return null;
  try {
    return await bwipjs.toBuffer({ bcid: 'code128', text, scale: 3, height: 14, includetext: false });
  } catch {
    // An AWB a symbology cannot encode should cost the barcode, not the batch;
    // every template prints the number in readable type beside it.
    return null;
  }
}

async function qrcode(text: string): Promise<Buffer | null> {
  if (!text) return null;
  try {
    return await bwipjs.toBuffer({ bcid: 'qrcode', text, scale: 4 });
  } catch {
    return null;
  }
}

async function buildAssets(awb: string, orderId: string): Promise<Assets> {
  const [awbBar, orderBar, qr] = await Promise.all([code128(awb), code128(orderId), qrcode(awb || orderId)]);
  return { awbBar, orderBar, qr };
}

// ── GENERATE ──────────────────────────────────────────────────
labelSettingsRouter.get(
  '/generate',
  requireAuth,
  requireRole('seller'),
  ah(async (req: AuthedRequest, res) => {
    const sid = sellerId(req);

    const raw = String(req.query.orderIds || '');
    const orderIds = [...new Set(raw.split(',').map((id) => id.trim()).filter(Boolean))];
    if (!orderIds.length) throw new ApiError(400, 'orderIds query parameter is required');
    if (orderIds.length > MAX_LABELS) {
      throw new ApiError(400, `Too many labels in one request — the limit is ${MAX_LABELS}`);
    }
    // A malformed id would otherwise reach Postgres as a cast error and come
    // back as a 500 rather than the client mistake it is.
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (orderIds.some((id) => !UUID.test(id))) throw new ApiError(400, 'orderIds must be order UUIDs');

    const settings = await queryOne<Record<string, unknown>>(
      `INSERT INTO label_settings (seller_id) VALUES ($1)
       ON CONFLICT (seller_id) DO UPDATE SET updated_at = NOW()
       RETURNING *`,
      [sid],
    );
    const seller = await queryOne<{ business_name: string; gstin: string; phone: string; return_address: string }>(
      `SELECT business_name, gstin, phone, return_address FROM sellers WHERE id = $1`,
      [sid],
    );
    if (!seller) throw new ApiError(404, 'Seller not found');

    const def = templateById(settings?.template_id);
    const paper = PAPER[def.paper as LabelPaper];
    const opts = buildLabelOptions(settings ?? {});

    const orders = await query<OrderRow & { id: string }>(
      `SELECT o.*,
              c.name AS courier_name,
              w.address_line1  AS warehouse_addr1,
              w.city           AS warehouse_city,
              w.state          AS warehouse_state,
              w.pincode        AS warehouse_pincode,
              w.contact_phone  AS warehouse_phone
         FROM orders o
         LEFT JOIN couriers   c ON c.id = o.courier_id
         LEFT JOIN warehouses w ON w.id = o.warehouse_id
        WHERE o.seller_id = $1 AND o.id = ANY($2::uuid[])
        ORDER BY o.created_at DESC`,
      [sid, orderIds],
    );
    if (!orders.length) throw new ApiError(404, 'No orders found');

    // Line items for the whole batch in one query rather than one per label.
    const itemRows = await query<ItemRow & { order_id: string }>(
      `SELECT order_id, name, sku, quantity FROM order_items WHERE order_id = ANY($1::uuid[])`,
      [orders.map((o) => o.id)],
    );
    const itemsByOrder = new Map<string, ItemRow[]>();
    for (const row of itemRows) {
      const list = itemsByOrder.get(row.order_id) ?? [];
      list.push(row);
      itemsByOrder.set(row.order_id, list);
    }

    const entries: SheetEntry[] = [];
    for (const order of orders) {
      const data = buildLabelData(order, seller, settings ?? {}, itemsByOrder.get(order.id) ?? [], opts);
      entries.push({ data, assets: await buildAssets(data.awb, data.orderId) });
    }

    const doc = new PDFDocument({ size: [paper.w, paper.h], margin: 0, autoFirstPage: false });
    // Headers before piping, because once the stream is open an error can no
    // longer be turned into a JSON response.
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="mozopost_labels_${orders.length}.pdf"`);
    doc.pipe(res);

    const pen = new Pen(doc, paper.scale, paper.pyh);

    if (isSheetTemplate(def.id)) {
      const perSheet = (Number(settings?.a4_per_sheet) === 4 ? 4 : 2) as 2 | 4;
      const sheets: SheetEntry[][] = [];
      for (let i = 0; i < entries.length; i += perSheet) sheets.push(entries.slice(i, i + perSheet));
      sheets.forEach((sheet, i) => {
        doc.addPage();
        drawA4Sheet(pen, sheet, opts, perSheet, i + 1, sheets.length, paper.px, paper.pyh);
      });
    } else {
      for (const entry of entries) {
        doc.addPage();
        drawLabel(pen, def.id, entry.data, opts, entry.assets);
      }
    }

    doc.end();
  }),
);
