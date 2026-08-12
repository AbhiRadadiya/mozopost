/**
 * 7 — Brand band.
 *
 * A colour header, rounded panels and pill-shaped badges. This one wants a
 * colour laser or inkjet: on a direct-thermal printer the bands come out solid
 * black with the white type knocked out, which still reads but is not the
 * design. The settings screen says so beside the name.
 */
import { Pen } from './pen';
import { amountStyle, Assets, contents, contentsSummary, returnLine } from './blocks';
import { BADGES, LabelData, LabelOptions } from './types';

const ACCENT = '#c67139';
const CREAM = '#fbf1e2';
const OLIVE = '#7a8a5e';
const HAIR = '#d5cec6';
const PAD = 14;

export function drawBrandBand(
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
): void {
  const w = W - PAD * 2;

  // ── Colour header ───────────────────────────────────────────
  pen.rect(0, 0, W, 40, { fill: ACCENT });
  pen.text(data.courierName, PAD, 13, { size: 17, bold: true, color: '#fff', width: w - 90 });
  // The service pill is drawn only when there is a service to name — an empty
  // outlined capsule reads as a printing fault, not as an absent value.
  const tag = data.courierService.toUpperCase();
  if (tag) {
    pen.roundRect(W - PAD - 74, 11, 74, 18, 9, { stroke: '#fff', lineWidth: 1.5 });
    pen.text(tag, W - PAD - 74, 16, { size: 10, bold: true, tracking: 0.14, color: '#fff', width: 74, align: 'center' });
  }
  let y = 40;

  // ── AWB ─────────────────────────────────────────────────────
  y += 9;
  pen.kicker('AWB · Air waybill', PAD, y, { color: '#8a4a1f', opacity: 1 });
  y += 14;
  const qrSize = 52;
  const barW = opts.showQr && assets.qr ? w - qrSize - 8 : w;
  pen.image(assets.awbBar, PAD, y, barW, 52);
  if (opts.showQr) pen.image(assets.qr, W - PAD - qrSize, y, qrSize, qrSize);
  y += 56;
  pen.text(data.awbGrouped, PAD, y, { size: 14, bold: true, mono: true, tracking: 0.16, width: w, align: 'center' });
  y += 24;

  // ── Deliver to, on a cream panel ────────────────────────────
  const addr = data.toAddressFull;
  const addrH = pen.paraHeight(addr, w - 24, { size: 11.5, lineGap: 3 });
  const panelH = 52 + addrH + (opts.showMobile ? 16 : 0);
  pen.roundRect(PAD, y, w, panelH, 14, { fill: CREAM });
  pen.kicker('Deliver to', PAD + 12, y + 9, { color: '#8a4a1f', opacity: 1 });
  pen.text(data.toName, PAD + 12, y + 22, { size: 16, bold: true, width: w - 24 });
  pen.para(addr, PAD + 12, y + 44, w - 24, { size: 11.5, lineGap: 3 });
  if (opts.showMobile) pen.text(data.toPhone, PAD + 12, y + 48 + addrH, { size: 11, mono: true });
  y += panelH + 7;

  // ── Route and sort, in outlined pills ───────────────────────
  if (opts.showRouting) {
    const half = (w - 8) / 2;
    pen.roundRect(PAD, y, half, 40, 12, { stroke: HAIR });
    pen.kicker('Route', PAD + 10, y + 8);
    pen.text(data.routeCode, PAD + 10, y + 20, { size: 15, bold: true, width: half - 20 });
    pen.roundRect(PAD + half + 8, y, half, 40, 12, { stroke: HAIR });
    pen.kicker('Sort · weight', PAD + half + 18, y + 7);
    // Two short lines: a town name and a weight together overran this pill.
    pen.text(data.sortCode, PAD + half + 18, y + 17, { size: 11, bold: true, width: half - 20 });
    pen.text(`${data.weight} kg`, PAD + half + 18, y + 28, { size: 11, bold: true, width: half - 20 });
    y += 47;
  }

  // ── Order ───────────────────────────────────────────────────
  y += 8;
  pen.kicker('Order', PAD, y);
  pen.image(assets.orderBar, PAD, y + 13, w - 110, 32);
  pen.text(data.orderId, PAD, y + 48, { size: 10, mono: true, tracking: 0.1 });
  pen.kicker('Shipped', PAD, y, { width: w, align: 'right' });
  pen.text(data.date, PAD, y + 13, { size: 11, bold: true, width: w, align: 'right' });
  y += 64;

  // ── Footer, measured up from the bottom ─────────────────────
  const retH = opts.showReturnAddress ? 34 : 0;
  const badgeH = opts.showBadges ? 30 : 0;
  const payH = 34;
  const footerTop = H - PAD - retH - badgeH - payH;

  if (opts.showProductName) {
    pen.kicker(contentsSummary(data), PAD, y);
    pen.kicker('Seller pack', PAD, y, { width: w, align: 'right' });
    const rows = Math.max(1, Math.floor((footerTop - y - 22) / 17));
    contents(pen, PAD, y + 14, w, data, { max: rows });
  }

  // ── Payment, as an olive pill ───────────────────────────────
  pen.roundRect(PAD, footerTop, w, 30, 15, { fill: OLIVE });
  if (data.isCod) {
    pen.text('COLLECTABLE AMOUNT', PAD + 14, footerTop + 10, { size: 12, bold: true, tracking: 0.12, color: '#fff' });
    const amount = amountStyle(data, 15);
    pen.text(data.payAmount, W / 2, footerTop + 15 - amount.size * 0.6, {
      ...amount,
      color: '#fff',
      width: W / 2 - PAD - 14,
      align: 'right',
    });
  } else {
    pen.text('PREPAID', PAD + 14, footerTop + 10, { size: 12, bold: true, tracking: 0.12, color: '#fff' });
    pen.text('Nothing to collect', W / 2, footerTop + 10, {
      size: 11,
      bold: true,
      color: '#fff',
      width: W / 2 - PAD - 14,
      align: 'right',
    });
  }

  // ── Badges, as tinted pills ─────────────────────────────────
  if (opts.showBadges) {
    let bx = PAD;
    const by = footerTop + payH;
    for (const badge of BADGES) {
      // Measured, not estimated from the character count — the guess ran short
      // and every pill wrapped its own caption onto a second line.
      const style = { size: 8, bold: true, tracking: 0.05, upper: true };
      const textW = pen.widthOf(badge.label, style) + 2;
      const pillW = 22 + textW;
      if (bx + pillW > W - PAD) break;
      pen.roundRect(bx, by, pillW, 18, 9, { fill: '#eef0e6' });
      pen.icon(badge.path, bx + 6, by + 4, 10, '#556040');
      pen.text(badge.label, bx + 19, by + 6, {
        size: 8,
        bold: true,
        tracking: 0.05,
        upper: true,
        color: '#556040',
        width: textW,
      });
      bx += pillW + 6;
    }
  }

  if (opts.showReturnAddress) {
    const ry = footerTop + payH + badgeH;
    pen.kicker('Return to', PAD, ry);
    pen.para(returnLine(data), PAD, ry + 11, w, { size: 9.5, lineGap: 1.5 });
  }
}
