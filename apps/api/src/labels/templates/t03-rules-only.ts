/**
 * 3 — Rules only.
 *
 * No cells and no fills: the hierarchy is carried by type size and three
 * horizontal rules. The destination pincode is set enormous because on this
 * design it is the only sorting aid a hub gets — there is no boxed route cell
 * to fall back on.
 */
import { Pen } from './pen';
import { Assets, badgeStrip, contents, contentsSummary, returnLine } from './blocks';
import { BADGES, LabelData, LabelOptions } from './types';

const PAD = 18;

export function drawRulesOnly(
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
): void {
  const x = PAD;
  const w = W - PAD * 2;

  // ── Courier and date ────────────────────────────────────────
  let y = PAD;
  pen.text([data.courierName, data.courierService].filter(Boolean).join(' · '), x, y, {
    size: 12,
    bold: true,
    tracking: 0.04,
    width: w - 90,
  });
  pen.text(data.date, x, y + 1, { size: 9.5, mono: true, upper: true, width: w, align: 'right' });
  y += 22;

  // ── AWB ─────────────────────────────────────────────────────
  const qrSize = 60;
  const barW = opts.showQr && assets.qr ? w - qrSize - 9 : w;
  pen.image(assets.awbBar, x, y, barW, qrSize);
  if (opts.showQr) pen.image(assets.qr, x + w - qrSize, y, qrSize, qrSize);
  y += qrSize + 4;
  pen.kicker('AWB', x, y + 3);
  pen.text(data.awbGrouped, x, y, { size: 13, bold: true, mono: true, tracking: 0.14, width: w, align: 'right' });
  y += 20;

  pen.rect(x, y, w, 2, { fill: '#000' });
  y += 12;

  // ── Consignee ───────────────────────────────────────────────
  pen.text(data.toName, x, y, { size: 26, bold: true, width: w });
  y += 32;
  const addr = data.toAddressFull;
  pen.para(addr, x, y, w, { size: 12, lineGap: 4 });
  y += pen.paraHeight(addr, w, { size: 12, lineGap: 4 }) + 6;
  if (opts.showMobile) {
    pen.text(data.toPhone, x, y, { size: 11.5, mono: true });
    y += 16;
  }
  pen.text(data.toPincode, x, y, { size: 38, bold: true, mono: true, tracking: 0.04 });
  y += 46;

  pen.rect(x, y, w, 1, { fill: '#000' });
  y += 10;

  // ── Order and routing ───────────────────────────────────────
  pen.kicker('Order', x, y);
  pen.text(data.orderId, x, y + 12, { size: 10.5, bold: true, mono: true });
  pen.image(assets.orderBar, x, y + 26, 150, 24);
  if (opts.showRouting) {
    pen.kicker('Route · weight', x, y, { width: w, align: 'right' });
    pen.text(`${data.routeCode}`, x, y + 12, { size: 13, bold: true, width: w, align: 'right' });
    pen.text(`${data.weight} kg · ${data.unitCount} units`, x, y + 28, { size: 13, bold: true, width: w, align: 'right' });
  }
  y += 56;

  // ── Footer, measured up from the bottom ─────────────────────
  const retH = opts.showReturnAddress ? 24 : 0;
  const badgeH = opts.showBadges ? 22 : 0;
  const payH = 30;
  const footerTop = H - PAD - retH - badgeH - payH;

  if (opts.showProductName) {
    pen.kicker('Contents', x, y);
    pen.kicker(contentsSummary(data), x, y, { width: w, align: 'right' });
    const rows = Math.max(1, Math.floor((footerTop - y - 22) / 16));
    contents(pen, x, y + 14, w, data, { size: 11, max: rows });
  }

  // ── Payment ─────────────────────────────────────────────────
  pen.rect(x, footerTop, w, 2, { fill: '#000' });
  pen.text(data.payShort, x, footerTop + 10, { size: 14, bold: true, tracking: 0.12 });
  pen.text(
    data.payAmount,
    x,
    footerTop + 11,
    { size: 12, bold: true, width: w, align: 'right' },
  );

  // ── Badges: marks in a row, names run together beneath ──────
  if (opts.showBadges) {
    const by = footerTop + payH;
    badgeStrip(pen, x, by, { size: 14, gap: 14, labels: false });
    pen.text(BADGES.map((b) => b.label).join(' · '), x + BADGES.length * 28 + 6, by + 3, {
      size: 8,
      bold: true,
      tracking: 0.05,
      upper: true,
      width: w - BADGES.length * 28 - 6,
    });
  }

  if (opts.showReturnAddress) {
    pen.para(`Return to ${returnLine(data)}`, x, footerTop + payH + badgeH, w, { size: 9, lineGap: 1.5 });
  }
}
