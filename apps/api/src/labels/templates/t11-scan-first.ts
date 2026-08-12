/**
 * 11 — Scan-first.
 *
 * The barcode owns the top third, reversed out of a black band so the eye and
 * the scanner both find it before anything else. The courier lockup is generic,
 * which makes this the sensible default when a seller ships across several
 * carriers and does not want a label that looks like it belongs to one of them.
 */
import { Pen } from './pen';
import { amountStyle, Assets, badgeStrip, contents, contentsSummary, returnLine } from './blocks';
import { LabelData, LabelOptions } from './types';

const SIDE = 118;

export function drawScanFirst(
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
): void {
  const splitX = W - SIDE;

  // ── Black scan band ─────────────────────────────────────────
  const qrSize = 54;
  const bandH = 11 + 10 + 66 + 6 + 20 + 9;
  pen.rect(0, 0, W, bandH, { fill: '#000' });
  pen.text('AWB — SCAN THIS', 14, 11, { size: 7.5, bold: true, tracking: 0.16, color: '#fff', opacity: 0.75 });
  pen.text(data.courierName.toUpperCase(), 14, 11, {
    size: 9,
    bold: true,
    tracking: 0.12,
    color: '#fff',
    width: W - 28,
    align: 'right',
  });

  // A white inset, because a barcode has to be dark-on-light to scan at all.
  pen.rect(14, 28, W - 28, 66, { fill: '#fff' });
  const barW = opts.showQr && assets.qr ? W - 40 - qrSize - 6 : W - 40;
  pen.image(assets.awbBar, 20, 34, barW, 54);
  if (opts.showQr) pen.image(assets.qr, W - 20 - qrSize, 34, qrSize, qrSize);

  pen.text(data.awbGrouped, 0, 100, { size: 15, bold: true, mono: true, tracking: 0.18, color: '#fff', width: W, align: 'center' });
  let y = bandH;

  // ── Carrier | Route ─────────────────────────────────────────
  pen.text('Carrier', 14, y + 10, { size: 7.5, bold: true, tracking: 0.13, upper: true, opacity: 0.62 });
  pen.text([data.courierName, data.courierService].filter(Boolean).join(' '), 14, y + 22, {
    size: 13,
    bold: true,
    width: splitX - 28,
  });
  if (opts.showRouting) {
    pen.vline(splitX, y, y + 42);
    pen.kicker('Route', splitX, y + 10, { width: SIDE, align: 'center' });
    pen.text(data.routeCode, splitX, y + 22, { size: 15, bold: true, width: SIDE, align: 'center' });
  }
  y += 42;
  pen.hline(y, 0, W);

  // ── Ship to ─────────────────────────────────────────────────
  y += 9;
  pen.kicker('Ship to', 14, y);
  y += 13;
  pen.text(data.toName, 14, y, { size: 19, bold: true, width: W - 28 });
  y += 24;
  const addr = data.toAddressFull;
  pen.para(addr, 14, y, W - 28, { size: 12, lineGap: 3 });
  y += pen.paraHeight(addr, W - 28, { size: 12, lineGap: 3 }) + 6;
  pen.text(data.toPincode, 14, y, { size: 19, bold: true, mono: true, tracking: 0.1 });
  if (opts.showMobile) pen.text(data.toPhone, 14 + 92, y + 5, { size: 11.5, mono: true });
  y += 26;
  pen.hline(y, 0, W);

  // ── Order | Weight and date ─────────────────────────────────
  pen.kicker('Order number', 14, y + 9);
  pen.image(assets.orderBar, 14, y + 22, splitX - 28, 34);
  pen.text(data.orderId, 14, y + 59, { size: 10.5, mono: true, tracking: 0.1, width: splitX - 28 });
  pen.vline(splitX, y, y + 78);
  pen.kicker('Weight · date', splitX, y + 9, { width: SIDE, align: 'center' });
  pen.text(data.weight + ' kg', splitX, y + 26, { size: 11, bold: true, width: SIDE, align: 'center' });
  pen.text(data.date, splitX, y + 42, { size: 11, bold: true, width: SIDE, align: 'center' });
  y += 78;
  pen.hline(y, 0, W);

  // ── Footer, measured up from the bottom ─────────────────────
  const footH = opts.showReturnAddress || opts.showBadges ? 40 : 0;
  const payH = 40;
  const footerTop = H - footH - payH;

  if (opts.showProductName) {
    pen.kicker('Contents', 14, y + 8);
    pen.kicker(contentsSummary(data), 14, y + 8, { width: W - 28, align: 'right' });
    const rows = Math.max(1, Math.floor((footerTop - y - 26) / 17));
    contents(pen, 14, y + 22, W - 28, data, { max: rows });
  }

  // ── Payment: an outlined pill, not a reversed bar ───────────
  pen.hline(footerTop, 0, W);
  const pill = data.payShort;
  const pillW = data.isCod ? 54 : 84;
  pen.roundRect(14, footerTop + 9, pillW, 22, 11, { stroke: '#000', lineWidth: 2.5 });
  pen.text(pill, 14, footerTop + 15, { size: 13, bold: true, tracking: 0.1, width: pillW, align: 'center' });

  pen.kicker(data.isCod ? 'Collectable amount' : 'Nothing to collect', 14, footerTop + 8, {
    width: W - 28,
    align: 'right',
  });
  const amount = amountStyle(data, 20);
  pen.text(data.payAmount, 14, footerTop + 28 - amount.size * 0.6, {
    ...amount,
    width: W - 28,
    align: 'right',
  });

  if (!footH) return;
  pen.hline(footerTop + payH, 0, W);
  const fy = footerTop + payH + 8;
  if (opts.showReturnAddress) {
    pen.para(`Return to ${returnLine(data)}`, 14, fy, opts.showBadges ? W - 120 : W - 28, { size: 9, lineGap: 1.5 });
  }
  if (opts.showBadges) {
    badgeStrip(pen, W - 106, fy, { size: 15, gap: 7, labels: false });
  }
}
