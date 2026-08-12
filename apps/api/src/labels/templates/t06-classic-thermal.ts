/**
 * 6 — Classic thermal.
 *
 * The conventional ruled-cell label, black only. Nothing here relies on a grey
 * or a tint, because a direct-thermal head has no greys: it burns a dot or it
 * does not, and a design with a 20% fill behind text comes out as a smear.
 */
import { Pen } from './pen';
import { amountStyle, Assets, badgeStrip, contents, contentsSummary, returnLine } from './blocks';
import { LabelData, LabelOptions } from './types';

const SIDE = 104;

export function drawClassicThermal(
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
  pen.text(data.courierName, 12, y + 8, { size: 17, bold: true, width: splitX - 24 });
  pen.kicker('Service', 12, y + 6, { width: W - 24, align: 'right' });
  pen.text(
    [data.courierService, data.payShort].filter(Boolean).join(' · '),
    12,
    y + 17,
    { size: 10, bold: true, upper: true, width: W - 24, align: 'right' },
  );
  y += 34;
  pen.hline(y, 0, W, { lineWidth: 2 });

  // ── AWB ─────────────────────────────────────────────────────
  y += 10;
  pen.kicker('AWB number', 12, y);
  y += 14;
  const qrSize = 58;
  const barW = opts.showQr && assets.qr ? W - 24 - qrSize - 8 : W - 24;
  pen.image(assets.awbBar, 12, y, barW, 58);
  if (opts.showQr) pen.image(assets.qr, W - 12 - qrSize, y, qrSize, qrSize);
  y += 62;
  pen.text(data.awbGrouped, 12, y, { size: 14, bold: true, mono: true, tracking: 0.16, width: W - 24, align: 'center' });
  y += 20;
  pen.hline(y, 0, W);

  // ── Ship to | Route ─────────────────────────────────────────
  const shipTop = y;
  pen.kicker('Ship to', 12, y + 9);
  pen.text(data.toName, 12, y + 22, { size: 15, bold: true, width: splitX - 24 });
  const addr = data.toAddressFull;
  pen.para(addr, 12, y + 41, splitX - 24, { size: 11, lineGap: 2 });
  const addrH = pen.paraHeight(addr, splitX - 24, { size: 11, lineGap: 2 });
  pen.text(data.toPincode, 12, y + 45 + addrH, { size: 13, bold: true, mono: true });
  if (opts.showMobile) pen.text(data.toPhone, 12, y + 61 + addrH, { size: 11, mono: true });

  const shipH = Math.max(96, 70 + addrH + 22);
  if (opts.showRouting) {
    pen.vline(splitX, shipTop, shipTop + shipH);
    const cy = shipTop + shipH / 2;
    pen.kicker('Route', splitX, cy - 34, { width: SIDE, align: 'center' });
    pen.text(data.routeCode, splitX, cy - 22, { size: 20, bold: true, width: SIDE, align: 'center' });
    pen.hline(cy + 8, splitX + 8, W - 8);
    pen.text(`SORT ${data.sortCode}`, splitX, cy + 14, { size: 10, mono: true, width: SIDE, align: 'center' });
  }
  y = shipTop + shipH;
  pen.hline(y, 0, W);

  // ── Order | Date and weight ─────────────────────────────────
  pen.kicker('Order number', 12, y + 8);
  pen.image(assets.orderBar, 12, y + 21, splitX - 24, 30);
  pen.text(data.orderId, 12, y + 54, { size: 10, mono: true, tracking: 0.1, width: splitX - 24 });
  pen.vline(splitX, y, y + 72);
  pen.kicker('Ship date', splitX, y + 8, { width: SIDE, align: 'center' });
  pen.text(data.date, splitX, y + 20, { size: 11, bold: true, width: SIDE, align: 'center' });
  pen.kicker('Weight', splitX, y + 40, { width: SIDE, align: 'center' });
  pen.text(`${data.weight} kg`, splitX, y + 52, { size: 11, bold: true, width: SIDE, align: 'center' });
  y += 72;
  pen.hline(y, 0, W);

  // ── Footer, measured up from the bottom ─────────────────────
  const retH = opts.showReturnAddress ? 44 : 0;
  const badgeH = opts.showBadges ? 24 : 0;
  const payH = 38;
  const footerTop = H - retH - badgeH - payH;

  if (opts.showProductName) {
    pen.kicker('Contents', 12, y + 8);
    pen.kicker(contentsSummary(data), 12, y + 8, { width: W - 24, align: 'right' });
    const rows = Math.max(1, Math.floor((footerTop - y - 26) / 17));
    contents(pen, 12, y + 24, W - 24, data, { max: rows });
  }

  // A two-line payment bar: the state, then what that means for the rider.
  pen.rect(0, footerTop, W, payH, { fill: '#000' });
  pen.text(data.payLabel, 12, footerTop + 13, {
    size: 13,
    bold: true,
    tracking: 0.1,
    color: '#fff',
  });
  const amount = amountStyle(data, 15);
  pen.text(data.payAmount, W / 2, footerTop + 19 - amount.size * 0.6, {
    ...amount,
    color: '#fff',
    width: W / 2 - 12,
    align: 'right',
  });

  if (opts.showBadges) {
    badgeStrip(pen, 12, footerTop + payH + 6, { size: 13, gap: 12, textSize: 8 });
    pen.hline(footerTop + payH + badgeH, 0, W);
  }

  if (opts.showReturnAddress) {
    const ry = footerTop + payH + badgeH + 7;
    pen.kicker('Return to', 12, ry);
    pen.para(returnLine(data), 12, ry + 12, W - 24, { size: 9.5, lineGap: 1.5 });
  }
}
