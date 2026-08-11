import { Router } from 'express';
import { z } from 'zod';
import PDFDocument from 'pdfkit';
import bwipjs from 'bwip-js';
import path from 'path';
import fs from 'fs';
import { query, queryOne } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { getFile, keyFromStoredPath } from '../storage';
import { discardReplacedFiles } from '../storage/replace';

export const labelSettingsRouter = Router();

function sellerId(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller');
  return req.user!.sellerId;
}

// ── GET SETTINGS ──────────────────────────────────────────────────
labelSettingsRouter.get('/settings', requireAuth, requireRole('seller'), ah(async (req: AuthedRequest, res) => {
  const sid = sellerId(req);
  let settings = await queryOne(
    `SELECT ls.*, s.phone AS phone_number 
     FROM label_settings ls 
     JOIN sellers s ON s.id = ls.seller_id 
     WHERE ls.seller_id=$1`, [sid],
  );
  if (!settings) {
    const fresh = await queryOne(
      `INSERT INTO label_settings (seller_id) VALUES ($1) RETURNING *`, [sid],
    );
    const seller = await queryOne(`SELECT phone FROM sellers WHERE id=$1`, [sid]);
    settings = { ...fresh, phone_number: seller?.phone || '' };
  }
  
  const courierOverrides = await query(`SELECT courier_code, template_id FROM label_courier_templates WHERE seller_id=$1`, [sid]);
  const courier_templates: Record<string, number> = {};
  for (const row of courierOverrides) {
    courier_templates[row.courier_code] = row.template_id;
  }
  
  res.json({ settings, courier_templates });
}));

const labelSettingsSchema = z.object({
  showLogo:       z.boolean().optional().nullable(),
  showBrandName:  z.boolean().optional().nullable(),
  showGst:        z.boolean().optional().nullable(),
  showReturnAddr: z.boolean().optional().nullable(),
  labelSize:      z.enum(['4x6','3x5','A5','A6']).optional().nullable(),
  templateId:     z.number().int().min(1).max(7).optional().nullable(),
  logoUrl:        z.string().url().optional().nullable().or(z.literal('')),
  brandName:      z.string().max(100).optional().nullable(),
  returnAddress:  z.string().max(500).optional().nullable(),
  showMobile:     z.boolean().optional().nullable(),
  labelImageUrl:  z.string().max(500).optional().nullable().or(z.literal('')),
  /**
   * Up to four certification badges. The screen has always advertised four; only
   * one slot was ever wired up, so this replaces the single `labelImageUrl`.
   * Paths only — the files themselves went through POST /upload, which is where
   * type and size are enforced.
   */
  badgeUrls: z
    .array(
      // Validated with the storage module's own parser rather than a regex
      // copied to here. The copy said `/uploads/<name>` with no slashes, and
      // silently started rejecting every real badge the moment keys gained
      // folders — `/uploads/sellers/<id>/badges/<uuid>.png`.
      z.string().refine((v) => keyFromStoredPath(v) !== null, 'Not an uploaded file path'),
    )
    .max(4, 'At most 4 badges')
    .optional(),
});

// ── PATCH SETTINGS ────────────────────────────────────────────────
labelSettingsRouter.patch('/settings', requireAuth, requireRole('seller'), ah(async (req: AuthedRequest, res) => {
  const sid = sellerId(req);
  const dto = labelSettingsSchema.parse(req.body);
  const fields: string[] = [];
  const params: any[] = [];
  const map: Record<string, string> = {
    showLogo: 'show_logo', showBrandName: 'show_brand_name', showGst: 'show_gst',
    showReturnAddr: 'show_return_addr', labelSize: 'label_size', templateId: 'template_id',
    logoUrl: 'logo_url', brandName: 'brand_name', returnAddress: 'return_address',
    showMobile: 'show_mobile', labelImageUrl: 'label_image_url'
  };
  for (const [k, v] of Object.entries(dto)) {
    if (v !== undefined && map[k]) {
      params.push(v);
      fields.push(`${map[k]}=$${params.length}`);
    }
  }

  // `badge_urls` is jsonb, so it goes in as JSON text rather than as a pg array.
  // The first badge is mirrored onto the old single column so anything still
  // reading `label_image_url` keeps working.
  let replacedBadges: string[] = [];
  if (dto.badgeUrls !== undefined) {
    // What is being dropped — a badge the seller removed, or one they replaced.
    // Read before the write, discarded after it.
    const before = await queryOne<{ badge_urls: string[] | null }>(
      `SELECT badge_urls FROM label_settings WHERE seller_id=$1`,
      [sid],
    );
    replacedBadges = Array.isArray(before?.badge_urls) ? before!.badge_urls : [];

    params.push(JSON.stringify(dto.badgeUrls));
    fields.push(`badge_urls=$${params.length}::jsonb`);
    params.push(dto.badgeUrls[0] ?? null);
    fields.push(`label_image_url=$${params.length}`);
  }
  if (!fields.length) throw new ApiError(400, 'No fields to update');
  params.push(sid);
  await query(
    `UPDATE label_settings SET ${fields.join(', ')}, updated_at=NOW() WHERE seller_id=$${params.length}`,
    params,
  );
  if (dto.badgeUrls !== undefined) {
    discardReplacedFiles(replacedBadges, dto.badgeUrls);
  }

  res.json({ message: 'Label settings saved' });
}));

// ── PATCH COURIER TEMPLATE ───────────────────────────────────────
labelSettingsRouter.patch('/settings/courier-template', requireAuth, requireRole('seller'), ah(async (req: AuthedRequest, res) => {
  const sid = sellerId(req);
  const { courierCode, templateId } = req.body;
  if (!courierCode || !templateId) throw new ApiError(400, 'courierCode and templateId are required');

  await query(
    `INSERT INTO label_courier_templates (seller_id, courier_code, template_id) 
     VALUES ($1, $2, $3)
     ON CONFLICT (seller_id, courier_code) 
     DO UPDATE SET template_id = EXCLUDED.template_id, updated_at = NOW()`,
    [sid, courierCode.toUpperCase(), templateId]
  );
  res.json({ message: 'Courier template saved' });
}));

// ── HELPERS ───────────────────────────────────────────────────────
const TEMPLATE_NAMES: Record<number, string> = {
  1: 'MozoPost Standard',
  2: 'Ekart Classic',
  3: 'Delhivery Surface',
  4: 'Shadowfax',
  5: 'Shadowfax DS',
  6: 'Ekart Prime',
  7: 'XpressBees',
};

async function generateBarcode(text: string): Promise<Buffer> {
  return bwipjs.toBuffer({
    bcid: 'code128',
    text,
    scale: 3,
    height: 14,
    includetext: false,
  });
}

function formatDate(d: Date): string {
  return `${d.getDate().toString().padStart(2, '0')}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getFullYear()}`;
}

/**
 * `openImage` has been in PDFKit for years (js/pdfkit.js) but is missing from
 * @types/pdfkit. Declared here rather than reaching for `any`, so registering a
 * badge once and reusing it stays type-checked.
 *
 * It matters because `doc.image(buffer)` caches only when the source is a file
 * path — hand it a Buffer and PDFKit re-embeds the whole file on every call.
 */
interface OpenedImage {
  width: number;
  height: number;
}
interface DocumentWithOpenImage {
  openImage(src: Buffer): OpenedImage;
  image(src: OpenedImage, x: number, y: number, options?: PDFKit.Mixins.ImageOption): void;
}
const imageApi = (doc: InstanceType<typeof PDFDocument>): DocumentWithOpenImage =>
  doc as unknown as DocumentWithOpenImage;

function drawHLine(doc: InstanceType<typeof PDFDocument>, y: number, x1?: number, x2?: number) {
  doc.moveTo(x1 ?? 10, y).lineTo(x2 ?? doc.page.width - 10, y).lineWidth(1).stroke('#000');
}

function drawVLine(doc: InstanceType<typeof PDFDocument>, x: number, y1: number, y2: number) {
  doc.moveTo(x, y1).lineTo(x, y2).lineWidth(1).stroke('#000');
}

// ── GENERATE LABEL PDF ───────────────────────────────────────────
labelSettingsRouter.get('/generate', requireAuth, requireRole('seller'), ah(async (req: AuthedRequest, res) => {
  const sid = sellerId(req);
  const orderIdsParam = req.query.orderIds as string;
  if (!orderIdsParam) throw new ApiError(400, 'orderIds query parameter is required');

  const orderIds = orderIdsParam.split(',').map(id => id.trim()).filter(Boolean);
  if (orderIds.length === 0) throw new ApiError(400, 'No valid orderIds provided');

  // Load label settings with fallback if not explicitly configured
  let settings = await queryOne(`
    SELECT ls.*, s.business_name, s.gstin, s.return_address AS seller_return_address
    FROM sellers s
    LEFT JOIN label_settings ls ON s.id = ls.seller_id
    WHERE s.id = $1
  `, [sid]);

  if (!settings) throw new ApiError(404, 'Seller not found');

  // Set default settings if label_settings row doesn't exist
  if (!settings.id) {
    settings = {
      ...settings,
      show_logo: false,
      show_brand_name: true,
      show_gst: false,
      show_return_addr: true,
      show_mobile: true,
      template_id: 1, // MozoPost Standard
    };
  }

  // Load orders with warehouse and courier info
  const orderList: any[] = await query(`
    SELECT 
      o.*,
      c.name AS courier_name,
      c.code AS courier_code,
      w.name AS warehouse_name,
      w.address_line1 AS warehouse_addr1,
      w.city AS warehouse_city,
      w.state AS warehouse_state,
      w.pincode AS warehouse_pincode,
      w.contact_name AS warehouse_contact,
      w.contact_phone AS warehouse_phone
    FROM orders o
    LEFT JOIN couriers c ON c.id = o.courier_id
    LEFT JOIN warehouses w ON w.id = o.warehouse_id
    WHERE o.seller_id = $1 AND o.id = ANY($2::uuid[])
    ORDER BY o.created_at DESC
  `, [sid, orderIds]);

  if (orderList.length === 0) throw new ApiError(404, 'No orders found');

  const courierOverridesRes = await query(`SELECT courier_code, template_id FROM label_courier_templates WHERE seller_id=$1`, [sid]);
  const courierOverrides: Record<string, number> = {};
  for (const row of courierOverridesRes) {
    courierOverrides[row.courier_code] = row.template_id;
  }

  const DEFAULT_COURIER_TEMPLATES: Record<string, number> = {
    'DELHIVERY': 3,
    'XPRESSBEES': 7,
    'EKART': 2,
    'SHADOWFAX': 4
  };

  // Label physical size: 4x6 inches = 288x432 pt
  const PAGE_W = 288;
  const PAGE_H = 432;

  /**
   * The seller's certification badges, fetched once rather than per label — the
   * same handful of images would otherwise be pulled from storage for every
   * order in a 200-label batch.
   *
   * A badge that fails to load is dropped instead of failing the batch: a broken
   * image must not cost a seller their whole print run. Only JPG and PNG are
   * accepted at upload, which is exactly what PDFKit can embed, so nothing needs
   * converting here.
   */
  const badgePaths: string[] = Array.isArray(settings.badge_urls) ? settings.badge_urls : [];
  const badgeBuffers: Buffer[] = [];
  for (const storedPath of badgePaths.slice(0, 4)) {
    const key = keyFromStoredPath(storedPath);
    if (!key) continue;
    try {
      const file = await getFile(key);
      if (file) badgeBuffers.push(file.body);
    } catch (err) {
      console.error('[labels] badge load failed', storedPath, err);
    }
  }

  const doc = new PDFDocument({ size: [PAGE_W, PAGE_H], margin: 0, autoFirstPage: false });

  /**
   * Registered with the document ONCE, not per page.
   *
   * Handing `doc.image()` a Buffer embeds a fresh copy of the file every call,
   * so four badges across a 200-label batch would write 800 copies of the same
   * few images — a PDF hundreds of megabytes wide. `openImage` registers each
   * one as a single reusable object that every page then points at.
   */
  const badgeImages = badgeBuffers
    .map((buf) => {
      try {
        return imageApi(doc).openImage(buf);
      } catch (err) {
        console.error('[labels] badge is not a usable JPG/PNG', err);
        return null;
      }
    })
    .filter((img): img is OpenedImage => img !== null);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="mozopost_labels_${Date.now()}.pdf"`);
  doc.pipe(res);

  for (const order of orderList) {
    doc.addPage();

    // ── resolved values ─────────────────────────────────────────
    const brandName   = (settings.show_brand_name && settings.brand_name) ? settings.brand_name : (settings.business_name || 'MOZOPOST');
    const awb         = order.awb_number || 'N/A';
    const orderId     = order.mozopost_order_id || order.id?.toString().slice(0, 8).toUpperCase();
    const isCod       = order.payment_mode?.toLowerCase() === 'cod';
    const codAmt      = parseFloat(order.cod_amount || '0');
    const weight      = parseFloat(order.billed_weight_kg || order.dead_weight_kg || '0');
    const declaredVal = parseFloat(order.declared_value || '0');
    const courierName = order.courier_name || 'DELHIVERY';
    const courierCode = order.courier_code?.toUpperCase() || 'DELHIVERY';
    const orderDate   = formatDate(new Date(order.created_at));
    const numPcs      = order.num_pieces || 1;

    const templateId = courierOverrides[courierCode] 
      ?? DEFAULT_COURIER_TEMPLATES[courierCode] 
      ?? settings.template_id 
      ?? 1;

    // Delivery address
    const shipName    = order.consignee_name || '';
    const shipPhone   = order.consignee_phone || '';
    const shipAddr1   = order.consignee_address1 || '';
    const shipAddr2   = order.consignee_address2 || '';
    const shipCity    = order.consignee_city || '';
    const shipState   = order.consignee_state || '';
    const shipPin     = order.consignee_pincode || '';
    const fullShipAddr = [shipAddr1, shipAddr2, `${shipCity}, ${shipState} - ${shipPin}`].filter(Boolean).join(', ');

    // Return/pickup address
    const returnAddr = settings.return_address
      || settings.seller_return_address
      || [order.warehouse_addr1, order.warehouse_city, order.warehouse_state, order.warehouse_pincode].filter(Boolean).join(', ')
      || 'Not configured';
    const returnName  = settings.business_name || brandName;
    const returnPhone = order.warehouse_phone || '';

    // Product
    const productDesc = order.item_description || 'Product';

    // ──────────────────────────────────────────────────────────────
    // Draw outer border
    doc.rect(10, 10, PAGE_W - 20, PAGE_H - 20).lineWidth(1.5).stroke('#000');

    // ── TEMPLATE 1: MozoPost Standard ────────────────────────────
    if (templateId === 1) {
      let y = 10;

      // Header row: Brand | Courier
      const headerH = 36;
      doc.rect(10, y, PAGE_W - 20, headerH).lineWidth(1.5).stroke('#000');
      doc.font('Helvetica-Bold').fontSize(13).fillColor('#000')
         .text(brandName, 14, y + 10, { width: 130, lineBreak: false });
      drawVLine(doc, 150, y, y + headerH);
      doc.font('Helvetica-Bold').fontSize(11).text(courierName, 152, y + 12, { width: 130 });
      y += headerH;

      // AWB row
      const awbHeaderH = 14;
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#000')
         .text(`AWB: ${awb}`, 0, y + 4, { align: 'center', width: PAGE_W });
      y += awbHeaderH;

      // Barcode
      const bcH = 50;
      try {
        const bc = await generateBarcode(awb);
        doc.image(bc, (PAGE_W - 180) / 2, y + 4, { width: 180, height: 40 });
      } catch { doc.text('[BARCODE]', 0, y + 15, { align: 'center', width: PAGE_W }); }
      doc.font('Helvetica').fontSize(7).text(orderId, 0, y + 45, { align: 'center', width: PAGE_W });
      y += bcH + 4;

      drawHLine(doc, y);

      // Ship To | COD box
      const addrH = 80;
      doc.font('Helvetica-Bold').fontSize(8).text('Ship To:', 14, y + 6);
      doc.font('Helvetica-Bold').fontSize(9).text(shipName, 14, y + 17, { width: 140 });
      if (settings.show_mobile) doc.font('Helvetica').fontSize(8).text(`Ph: ${shipPhone}`, 14, y + 30, { width: 140 });
      doc.font('Helvetica').fontSize(8).text(fullShipAddr, 14, settings.show_mobile ? y + 42 : y + 32, { width: 140 });

      drawVLine(doc, PAGE_W / 2 + 10, y, y + addrH);
      const boxX = PAGE_W / 2 + 14;
      const boxY = y + 8;
      const boxW = PAGE_W / 2 - 24;
      if (isCod) {
        doc.rect(boxX, boxY, boxW, 28).lineWidth(1).stroke('#000');
        doc.font('Helvetica-Bold').fontSize(10).text('CASH ON DELIVERY', boxX, boxY + 4, { width: boxW, align: 'center' });
        doc.font('Helvetica-Bold').fontSize(12).text(`Rs. ${codAmt.toFixed(2)}`, boxX, boxY + 15, { width: boxW, align: 'center' });
      } else {
        doc.rect(boxX, boxY, boxW, 20).lineWidth(1).stroke('#000');
        doc.font('Helvetica-Bold').fontSize(12).text('PREPAID', boxX, boxY + 4, { width: boxW, align: 'center' });
      }
      doc.font('Helvetica').fontSize(8)
         .text(`Order: ${orderId}`, boxX, boxY + 34)
         .text(`Date: ${orderDate}`, boxX, boxY + 45)
         .text(`Weight: ${weight.toFixed(3)} kg`, boxX, boxY + 56);

      y += addrH;
      drawHLine(doc, y);

      // Product table
      const tableHdr = 14;
      const colW = [PAGE_W - 20 - 50 - 36 - 70, 50, 36, 70];
      const colX = [10, 10 + colW[0], 10 + colW[0] + colW[1], 10 + colW[0] + colW[1] + colW[2]];
      doc.font('Helvetica-Bold').fontSize(8);
      ['Product Name', 'SKU', 'Qty', 'Price'].forEach((h, i) => {
        doc.text(h, colX[i] + 3, y + 4, { width: colW[i] - 3, lineBreak: false });
        if (i < 3) drawVLine(doc, colX[i + 1], y, y + tableHdr);
      });
      y += tableHdr;
      drawHLine(doc, y);

      doc.font('Helvetica').fontSize(8);
      const rowH = 18;
      doc.text(productDesc, colX[0] + 3, y + 5, { width: colW[0] - 6, lineBreak: false });
      doc.text('', colX[1] + 3, y + 5, { width: colW[1] - 6 });
      doc.text(String(numPcs), colX[2] + 3, y + 5, { width: colW[2] - 6 });
      doc.text(`Rs. ${declaredVal.toFixed(2)}`, colX[3] + 3, y + 5, { width: colW[3] - 6 });
      [1, 2, 3].forEach(i => drawVLine(doc, colX[i], y, y + rowH));
      y += rowH;
      drawHLine(doc, y);

      // Total row
      const totH = 16;
      doc.font('Helvetica-Bold').fontSize(8);
      doc.text('Total', colX[0] + 3, y + 4, { width: colW[0] + colW[1] - 6 });
      drawVLine(doc, colX[2], y, y + totH);
      doc.text(String(numPcs), colX[2] + 3, y + 4, { width: colW[2] - 6 });
      drawVLine(doc, colX[3], y, y + totH);
      doc.text(`Rs. ${declaredVal.toFixed(2)}`, colX[3] + 3, y + 4, { width: colW[3] - 6 });
      y += totH;
      drawHLine(doc, y);

      // Return To
      if (settings.show_return_addr) {
        doc.font('Helvetica-Bold').fontSize(8).text('Return To:', 14, y + 6);
        doc.font('Helvetica').fontSize(8).text(`${returnName}: ${returnAddr}`, 14, y + 17, { width: PAGE_W - 30 });
        y += 30;
      }
    }

    // ── TEMPLATE 3: Delhivery Surface ─────────────────────────────
    else if (templateId === 3) {
      let y = 10;

      // Header: Brand | DELHIVERY SURFACE
      const hdrH = 42;
      doc.rect(10, y, PAGE_W - 20, hdrH).lineWidth(1.5).stroke('#000');
      doc.font('Helvetica-Bold').fontSize(13).fillColor('#000')
         .text(brandName, 14, y + 12, { width: 130, lineBreak: false });
      drawVLine(doc, PAGE_W / 2, y, y + hdrH);
      doc.font('Helvetica-Bold').fontSize(12).text('DELHIVERY', PAGE_W / 2 + 4, y + 7, { width: 120, align: 'center' });
      doc.font('Helvetica-Bold').fontSize(8).text('SURFACE', PAGE_W / 2 + 4, y + 22, { width: 120, align: 'center' });
      y += hdrH;

      // Barcode | COD row
      const bcRowH = 68;
      doc.rect(10, y, PAGE_W - 20, bcRowH).lineWidth(1).stroke('#000');
      drawVLine(doc, PAGE_W / 2, y, y + bcRowH);

      // Barcode left side
      try {
        const bc = await generateBarcode(awb);
        doc.image(bc, 14, y + 8, { width: PAGE_W / 2 - 22, height: 40 });
      } catch { doc.text('[BARCODE]', 14, y + 20, { width: PAGE_W / 2 - 22 }); }
      doc.font('Helvetica').fontSize(7).fillColor('#000')
         .text(awb, 14, y + 52, { width: PAGE_W / 2 - 22, align: 'center' });

      // COD / PREPAID right side
      if (isCod) {
        doc.font('Helvetica-Bold').fontSize(11).text('(COD)', PAGE_W / 2 + 4, y + 14, { width: PAGE_W / 2 - 18, align: 'center' });
        doc.font('Helvetica-Bold').fontSize(14).text(`Rs. ${codAmt.toFixed(2)}`, PAGE_W / 2 + 4, y + 30, { width: PAGE_W / 2 - 18, align: 'center' });
      } else {
        doc.font('Helvetica-Bold').fontSize(14).text('PREPAID', PAGE_W / 2 + 4, y + 24, { width: PAGE_W / 2 - 18, align: 'center' });
      }
      y += bcRowH;

      // Deliver To | Order details row
      const infoRowH = 90;
      doc.rect(10, y, PAGE_W - 20, infoRowH).lineWidth(1).stroke('#000');
      drawVLine(doc, PAGE_W / 2, y, y + infoRowH);

      // Left: Ship To
      doc.font('Helvetica-Bold').fontSize(7.5);
      doc.text('Deliver To:', 14, y + 6);
      doc.font('Helvetica-Bold').fontSize(9).text(shipName, 14, y + 18, { width: PAGE_W / 2 - 22 });
      if (settings.show_mobile) doc.font('Helvetica').fontSize(8).text(`Contact: ${shipPhone}`, 14, y + 30, { width: PAGE_W / 2 - 22 });
      doc.font('Helvetica').fontSize(8).text(`Address: ${shipAddr1}${shipAddr2 ? ', ' + shipAddr2 : ''}`, 14, y + 42, { width: PAGE_W / 2 - 22 });
      doc.font('Helvetica').fontSize(8).text(`${shipCity} ${shipPin}`, 14, y + 68, { width: PAGE_W / 2 - 22 });

      // Right: order meta
      const rx = PAGE_W / 2 + 6;
      doc.font('Helvetica').fontSize(8)
         .text(`Order Id: ${orderId}`, rx, y + 6, { width: PAGE_W / 2 - 18 })
         .text(`Ref./Invoice#: ${orderId}`, rx, y + 20, { width: PAGE_W / 2 - 18 })
         .text(`Date: ${orderDate}`, rx, y + 34, { width: PAGE_W / 2 - 18 })
         .text(`Weight: ${weight.toFixed(3)} kg`, rx, y + 48, { width: PAGE_W / 2 - 18 })
         .text(`Value: Rs. ${declaredVal.toFixed(2)}`, rx, y + 62, { width: PAGE_W / 2 - 18 });
      y += infoRowH;

      // Product table header
      const colW = [PAGE_W - 20 - 50 - 36 - 70, 50, 36, 70];
      const colX = [10, 10 + colW[0], 10 + colW[0] + colW[1], 10 + colW[0] + colW[1] + colW[2]];
      const tblHdrH = 14;
      doc.rect(10, y, PAGE_W - 20, tblHdrH).lineWidth(1).stroke('#000');
      doc.font('Helvetica-Bold').fontSize(8);
      ['Product Name', 'SKU', 'Qty', 'Price'].forEach((h, i) => {
        doc.text(h, colX[i] + 3, y + 3, { width: colW[i] - 6, lineBreak: false });
        if (i < 3) drawVLine(doc, colX[i + 1], y, y + tblHdrH);
      });
      y += tblHdrH;

      // Product row
      const rowH = 20;
      doc.rect(10, y, PAGE_W - 20, rowH).lineWidth(1).stroke('#000');
      doc.font('Helvetica').fontSize(8);
      doc.text(productDesc, colX[0] + 3, y + 6, { width: colW[0] - 6, lineBreak: false });
      [1, 2, 3].forEach(i => drawVLine(doc, colX[i], y, y + rowH));
      doc.text('', colX[1] + 3, y + 6, { width: colW[1] - 6 });
      doc.text(String(numPcs), colX[2] + 3, y + 6, { width: colW[2] - 6 });
      doc.text(`${declaredVal.toFixed(2)}`, colX[3] + 3, y + 6, { width: colW[3] - 6 });
      y += rowH;

      // Total row
      const totH = 14;
      doc.rect(10, y, PAGE_W - 20, totH).lineWidth(1).stroke('#000');
      doc.font('Helvetica-Bold').fontSize(8);
      drawVLine(doc, colX[2], y, y + totH);
      doc.text('Total', colX[0] + 3, y + 3, { width: colW[0] + colW[1] - 6 });
      doc.text(String(numPcs), colX[2] + 3, y + 3, { width: colW[2] - 6 });
      drawVLine(doc, colX[3], y, y + totH);
      doc.text(`Rs.${declaredVal.toFixed(2)}`, colX[3] + 3, y + 3, { width: colW[3] - 6 });
      y += totH;

      drawHLine(doc, y);

      // Return To
      if (settings.show_return_addr) {
        const retH = PAGE_H - y - 10;
        doc.font('Helvetica-Bold').fontSize(8).text('Return / Pickup:', 14, y + 6, { width: PAGE_W - 30 });
        doc.font('Helvetica').fontSize(8).text(`${returnName}`, 14, y + 18, { width: PAGE_W - 30 });
        doc.font('Helvetica').fontSize(8).text(returnAddr, 14, y + 29, { width: PAGE_W - 30 });
        if (returnPhone) doc.font('Helvetica').fontSize(8).text(`Ph: ${returnPhone}`, 14, y + 40, { width: PAGE_W - 30 });
      }
    }

    // ── TEMPLATE 7: XpressBees ─────────────────────────────
    else if (templateId === 7) {
      let y = 10;

      // Header: Brand | XpressBees
      const hdrH = 42;
      doc.rect(10, y, PAGE_W - 20, hdrH).lineWidth(1.5).stroke('#000');
      doc.font('Helvetica-Bold').fontSize(13).fillColor('#000')
         .text(brandName, 14, y + 12, { width: 130, lineBreak: false });
      drawVLine(doc, PAGE_W / 2, y, y + hdrH);
      doc.font('Helvetica-Bold').fontSize(14).text('XpressBees', PAGE_W / 2 + 4, y + 15, { width: 120, align: 'center' });
      y += hdrH;

      // Barcode | COD row
      const bcRowH = 68;
      doc.rect(10, y, PAGE_W - 20, bcRowH).lineWidth(1).stroke('#000');
      drawVLine(doc, PAGE_W / 2, y, y + bcRowH);

      // Barcode left side
      try {
        const bc = await generateBarcode(awb);
        doc.image(bc, 14, y + 8, { width: PAGE_W / 2 - 22, height: 40 });
      } catch { doc.text('[BARCODE]', 14, y + 20, { width: PAGE_W / 2 - 22 }); }
      doc.font('Helvetica').fontSize(7).fillColor('#000')
         .text(awb, 14, y + 52, { width: PAGE_W / 2 - 22, align: 'center' });

      // COD / PREPAID right side
      if (isCod) {
        doc.font('Helvetica-Bold').fontSize(11).text('CASH ON DELIVERY', PAGE_W / 2 + 4, y + 14, { width: PAGE_W / 2 - 18, align: 'center' });
        doc.font('Helvetica-Bold').fontSize(14).text(`Rs. ${codAmt.toFixed(2)}`, PAGE_W / 2 + 4, y + 30, { width: PAGE_W / 2 - 18, align: 'center' });
      } else {
        doc.font('Helvetica-Bold').fontSize(14).text('PREPAID', PAGE_W / 2 + 4, y + 24, { width: PAGE_W / 2 - 18, align: 'center' });
      }
      y += bcRowH;

      // Deliver To | Order details row
      const infoRowH = 90;
      doc.rect(10, y, PAGE_W - 20, infoRowH).lineWidth(1).stroke('#000');
      drawVLine(doc, PAGE_W / 2, y, y + infoRowH);

      // Left: Ship To
      doc.font('Helvetica-Bold').fontSize(7.5);
      doc.text('Deliver To:', 14, y + 6);
      doc.font('Helvetica-Bold').fontSize(9).text(shipName, 14, y + 18, { width: PAGE_W / 2 - 22 });
      if (settings.show_mobile) doc.font('Helvetica').fontSize(8).text(`Phone: ${shipPhone}`, 14, y + 30, { width: PAGE_W / 2 - 22 });
      doc.font('Helvetica').fontSize(8).text(`Address: ${shipAddr1}${shipAddr2 ? ', ' + shipAddr2 : ''}`, 14, y + 42, { width: PAGE_W / 2 - 22 });
      doc.font('Helvetica').fontSize(8).text(`${shipCity} ${shipPin}`, 14, y + 68, { width: PAGE_W / 2 - 22 });

      // Right: order meta
      const rx = PAGE_W / 2 + 6;
      doc.font('Helvetica').fontSize(8)
         .text(`Order Id: ${orderId}`, rx, y + 6, { width: PAGE_W / 2 - 18 })
         .text(`Ref#: ${orderId}`, rx, y + 20, { width: PAGE_W / 2 - 18 })
         .text(`Date: ${orderDate}`, rx, y + 34, { width: PAGE_W / 2 - 18 })
         .text(`Weight: ${weight.toFixed(3)} kg`, rx, y + 48, { width: PAGE_W / 2 - 18 })
         .text(`Value: Rs. ${declaredVal.toFixed(2)}`, rx, y + 62, { width: PAGE_W / 2 - 18 });
      y += infoRowH;

      // Product table header
      const colW = [PAGE_W - 20 - 50 - 36 - 70, 50, 36, 70];
      const colX = [10, 10 + colW[0], 10 + colW[0] + colW[1], 10 + colW[0] + colW[1] + colW[2]];
      const tblHdrH = 14;
      doc.rect(10, y, PAGE_W - 20, tblHdrH).lineWidth(1).stroke('#000');
      doc.font('Helvetica-Bold').fontSize(8);
      ['Product Name', 'SKU', 'Qty', 'Price'].forEach((h, i) => {
        doc.text(h, colX[i] + 3, y + 3, { width: colW[i] - 6, lineBreak: false });
        if (i < 3) drawVLine(doc, colX[i + 1], y, y + tblHdrH);
      });
      y += tblHdrH;

      // Product row
      const rowH = 20;
      doc.rect(10, y, PAGE_W - 20, rowH).lineWidth(1).stroke('#000');
      doc.font('Helvetica').fontSize(8);
      doc.text(productDesc, colX[0] + 3, y + 6, { width: colW[0] - 6, lineBreak: false });
      [1, 2, 3].forEach(i => drawVLine(doc, colX[i], y, y + rowH));
      doc.text('', colX[1] + 3, y + 6, { width: colW[1] - 6 });
      doc.text(String(numPcs), colX[2] + 3, y + 6, { width: colW[2] - 6 });
      doc.text(`${declaredVal.toFixed(2)}`, colX[3] + 3, y + 6, { width: colW[3] - 6 });
      y += rowH;

      // Total row
      const totH = 14;
      doc.rect(10, y, PAGE_W - 20, totH).lineWidth(1).stroke('#000');
      doc.font('Helvetica-Bold').fontSize(8);
      drawVLine(doc, colX[2], y, y + totH);
      doc.text('Total', colX[0] + 3, y + 3, { width: colW[0] + colW[1] - 6 });
      doc.text(String(numPcs), colX[2] + 3, y + 3, { width: colW[2] - 6 });
      drawVLine(doc, colX[3], y, y + totH);
      doc.text(`Rs.${declaredVal.toFixed(2)}`, colX[3] + 3, y + 3, { width: colW[3] - 6 });
      y += totH;

      drawHLine(doc, y);

      // Return To
      if (settings.show_return_addr) {
        const retH = PAGE_H - y - 10;
        doc.font('Helvetica-Bold').fontSize(8).text('Return / Pickup:', 14, y + 6, { width: PAGE_W - 30 });
        doc.font('Helvetica').fontSize(8).text(`${returnName}`, 14, y + 18, { width: PAGE_W - 30 });
        doc.font('Helvetica').fontSize(8).text(returnAddr, 14, y + 29, { width: PAGE_W - 30 });
        if (returnPhone) doc.font('Helvetica').fontSize(8).text(`Ph: ${returnPhone}`, 14, y + 40, { width: PAGE_W - 30 });
        y += 50;
      }
    }

    // ── TEMPLATE 2 & others: Generic MozoPost Standard fallback ──
    else {
      let y = 10;

      // Header
      doc.rect(10, y, PAGE_W - 20, 36).lineWidth(1.5).stroke('#000');
      doc.font('Helvetica-Bold').fontSize(12).fillColor('#000').text(brandName, 14, y + 10, { width: 130 });
      drawVLine(doc, PAGE_W / 2 + 10, y, y + 36);
      doc.font('Helvetica-Bold').fontSize(10).text(courierName, PAGE_W / 2 + 14, y + 12, { width: 120 });
      y += 36;

      // AWB + Barcode
      doc.font('Helvetica-Bold').fontSize(8).text(`AWB: ${awb}`, 0, y + 4, { align: 'center', width: PAGE_W });
      y += 14;
      try {
        const bc = await generateBarcode(awb);
        doc.image(bc, (PAGE_W - 200) / 2, y, { width: 200, height: 40 });
      } catch { doc.text('[BARCODE]', 0, y + 10, { align: 'center', width: PAGE_W }); }
      doc.font('Helvetica').fontSize(7).text(orderId, 0, y + 42, { align: 'center', width: PAGE_W });
      y += 50;
      drawHLine(doc, y);

      // Ship + COD
      doc.font('Helvetica-Bold').fontSize(8).text('Ship To:', 14, y + 6);
      doc.font('Helvetica-Bold').fontSize(9).text(shipName, 14, y + 17, { width: 140 });
      doc.font('Helvetica').fontSize(8).text(shipPhone, 14, y + 29, { width: 140 });
      doc.font('Helvetica').fontSize(7.5).text(fullShipAddr, 14, y + 40, { width: 140 });
      drawVLine(doc, PAGE_W / 2 + 10, y, y + 85);
      const bx = PAGE_W / 2 + 14;
      doc.rect(bx, y + 6, PAGE_W / 2 - 24, 22).stroke('#000');
      doc.font('Helvetica-Bold').fontSize(isCod ? 10 : 12);
      doc.text(isCod ? `COD: Rs.${codAmt.toFixed(2)}` : 'PREPAID', bx, y + 12, { width: PAGE_W / 2 - 24, align: 'center' });
      doc.font('Helvetica').fontSize(8)
         .text(`Weight: ${weight.toFixed(3)} kg`, bx, y + 35)
         .text(`Date: ${orderDate}`, bx, y + 47)
         .text(`Pieces: ${numPcs}`, bx, y + 59);
      y += 85;
      drawHLine(doc, y);

      // Return
      if (settings.show_return_addr) {
        doc.font('Helvetica-Bold').fontSize(8).text('Return To:', 14, y + 6);
        doc.font('Helvetica').fontSize(7.5).text(`${returnName}: ${returnAddr}`, 14, y + 18, { width: PAGE_W - 28 });
        y += 40;
        drawHLine(doc, y);
      }

      // Product
      doc.font('Helvetica-Bold').fontSize(8).text('Items:', 14, y + 6);
      doc.font('Helvetica').fontSize(8).text(`${productDesc}  × ${numPcs}  =  Rs. ${declaredVal.toFixed(2)}`, 14, y + 18, { width: PAGE_W - 28 });
      y += 35;
    }

    // ── Certification badges ──────────────────────────────────────
    //
    // Drawn after the template branches so all four layouts get them from one
    // place, and pinned to the bottom of the label rather than following `y` —
    // every template ends at a different height, and a strip that floated would
    // land somewhere different on each one.
    //
    // Whatever the seller uploaded is what prints: one badge prints one, four
    // print four, none prints nothing at all.
    if (badgeImages.length) {
      const size = 26;
      const gap = 8;
      const stripW = badgeImages.length * size + (badgeImages.length - 1) * gap;
      const startX = (PAGE_W - stripW) / 2;
      const badgeY = PAGE_H - 14 - size;

      badgeImages.forEach((img, i) => {
        try {
          // `fit` keeps the aspect ratio inside the square, so a wide logo is
          // letterboxed rather than squashed.
          imageApi(doc).image(img, startX + i * (size + gap), badgeY, {
            fit: [size, size],
            align: 'center',
            valign: 'center',
          });
        } catch (err) {
          console.error('[labels] badge render failed', err);
        }
      });
    }
  }

  doc.end();
}));
