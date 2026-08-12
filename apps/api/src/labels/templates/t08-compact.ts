/**
 * 8 — Compact.
 *
 * The same shipment on a 4x4in label. Everything is present but tighter: the
 * sender moves inside the consignee cell under a dashed rule, the manifest
 * moves to a narrow right column, and the badges lose their words. Nothing is
 * dropped — a smaller label is not a licence to leave the return address off.
 */
import { Pen } from './pen';
import { amountStyle, Assets, badgeStrip, contents, returnLine } from './blocks';
import { BADGES, LabelData, LabelOptions } from './types';

const SIDE = 92;

export function drawCompact(
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
): void {
  const splitX = W - SIDE;

  // ── Header ──────────────────────────────────────────────────
  let y = 0;
  pen.text(data.courierName, 10, y + 5, { size: 12, bold: true, width: 140 });
  pen.text(
    [data.courierService, data.dateShort, `${data.weight}KG`].filter(Boolean).join(' · '),
    10,
    y + 7,
    { size: 9, bold: true, mono: true, upper: true, width: W - 20, align: 'right' },
  );
  y += 22;
  pen.hline(y, 0, W, { lineWidth: 1.5 });

  // ── AWB | Route ─────────────────────────────────────────────
  const awbTop = y;
  pen.kicker('AWB', 10, y + 6);
  const qrSize = 38;
  const barW = opts.showQr && assets.qr ? splitX - 20 - qrSize - 6 : splitX - 20;
  pen.image(assets.awbBar, 10, y + 17, barW, 38);
  if (opts.showQr) pen.image(assets.qr, splitX - 10 - qrSize, y + 17, qrSize, qrSize);
  pen.text(data.awbGrouped, 10, y + 58, { size: 11, bold: true, mono: true, tracking: 0.12, width: splitX - 20 });

  if (opts.showRouting) {
    pen.vline(splitX, awbTop, awbTop + 76);
    pen.kicker('Route', splitX, y + 6, { width: SIDE, align: 'center' });
    pen.text(data.routeCode, splitX, y + 18, { size: 18, bold: true, width: SIDE, align: 'center' });
    pen.text(data.sortCode, splitX, y + 42, { size: 9, bold: true, mono: true, width: SIDE, align: 'center' });
  }
  y += 76;
  pen.hline(y, 0, W);

  // ── Footer, measured up from the bottom ─────────────────────
  const badgeH = opts.showBadges ? 22 : 0;
  // Deep enough for the caption, the barcode and the readable number to sit
  // inside it. At 40 the number landed exactly on the page edge, and PDFKit
  // answered by starting a second page for every label in the batch.
  const payH = 46;
  const footerTop = H - badgeH - payH;

  // ── Consignee | Contents ────────────────────────────────────
  const bodyTop = y;
  pen.kicker('To', 10, y + 6);
  pen.text(data.toName, 10, y + 17, { size: 13, bold: true, width: splitX - 20 });
  const addr = data.toAddressFull;
  pen.para(addr, 10, y + 33, splitX - 20, { size: 9.5, lineGap: 1.5 });
  const addrH = pen.paraHeight(addr, splitX - 20, { size: 9.5, lineGap: 1.5 });
  let ty = y + 36 + addrH;
  pen.text(data.toPincode, 10, ty, { size: 11.5, bold: true, mono: true });
  if (opts.showMobile) pen.text(data.toPhone, 66, ty + 1, { size: 9.5, mono: true });
  ty += 18;

  if (opts.showReturnAddress) {
    pen.hline(ty, 10, splitX - 10, { dash: 2, stroke: '#666', lineWidth: 0.6 });
    pen.kicker('From', 10, ty + 5);
    pen.para(returnLine(data), 10, ty + 15, splitX - 20, { size: 8.5, lineGap: 1 });
  }

  if (opts.showProductName) {
    pen.vline(splitX, bodyTop, footerTop);
    pen.kicker('Contents', splitX + 6, bodyTop + 6);
    const rows = Math.max(1, Math.floor((footerTop - bodyTop - 34) / 13));
    contents(pen, splitX + 6, bodyTop + 17, SIDE - 12, data, { size: 8.5, gap: 2, max: rows });
    pen.text(`${data.unitCount} units / ${data.skuCount} SKU`, splitX + 6, footerTop - 14, {
      size: 8.5,
      mono: true,
      width: SIDE - 12,
    });
  }
  pen.hline(footerTop, 0, W);

  // ── Order | Amount ──────────────────────────────────────────
  const amtW = 132;
  pen.kicker('Order no.', 10, footerTop + 4);
  pen.image(assets.orderBar, 10, footerTop + 13, W - amtW - 20, 18);
  pen.text(data.orderId, 10, footerTop + 33, { size: 8.5, mono: true, tracking: 0.08 });
  pen.vline(W - amtW, footerTop, footerTop + payH);

  pen.rect(W - amtW, footerTop, amtW, payH, { fill: '#000' });
  if (data.isCod) {
    pen.text('COLLECTABLE AMOUNT', W - amtW, footerTop + 8, {
      size: 8.5,
      bold: true,
      tracking: 0.12,
      color: '#fff',
      width: amtW,
      align: 'center',
    });
    const amount = amountStyle(data, 14);
    pen.text(data.payAmount, W - amtW, footerTop + 28 - amount.size * 0.6, {
      ...amount,
      color: '#fff',
      width: amtW,
      align: 'center',
    });
  } else {
    pen.text('PREPAID', W - amtW, footerTop + 9, {
      size: 12,
      bold: true,
      tracking: 0.12,
      color: '#fff',
      width: amtW,
      align: 'center',
    });
    pen.text('DO NOT COLLECT CASH', W - amtW, footerTop + 25, {
      size: 7.5,
      bold: true,
      color: '#fff',
      width: amtW,
      align: 'center',
    });
  }

  // ── Badges, marks only ──────────────────────────────────────
  if (opts.showBadges) {
    badgeStrip(pen, 10, footerTop + payH + 5, { size: 12, gap: 10, labels: false });
    pen.text(BADGES.map((b) => b.label).join(' · '), 10 + BADGES.length * 22 + 6, footerTop + payH + 7, {
      size: 7.5,
      bold: true,
      tracking: 0.04,
      upper: true,
      opacity: 0.7,
      width: W - BADGES.length * 22 - 26,
    });
  }
}
