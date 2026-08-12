/**
 * 4 — Edge scan.
 *
 * Both barcodes are turned onto a right-hand margin, which hands the whole
 * width of the label to the address. Rotating them is not decoration: a rail
 * scanner sweeping a conveyor reads a vertical code on a passing parcel far
 * more reliably than a horizontal one.
 */
import { Pen } from './pen';
import { Assets, badgeStrip, contents, contentsSummary, paymentBar, returnLine } from './blocks';
import { LabelData, LabelOptions } from './types';

const RAIL = 96;

export function drawEdgeScan(
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
): void {
  const mainW = W - RAIL;
  const railX = mainW;

  // ══ Right rail ══════════════════════════════════════════════
  pen.vline(railX, 0, H, { lineWidth: 2 });

  let ry = 0;
  if (opts.showQr && assets.qr) {
    pen.image(assets.qr, railX + (RAIL - 78) / 2, 10, 78, 78);
    pen.kicker('Scan to track', railX, 92, { width: RAIL, align: 'center' });
    ry = 106;
    pen.hline(ry, railX, W);
  }

  // The two rails split what is left: the AWB gets the larger share because it
  // is the code a courier hub actually scans.
  const remaining = H - ry;
  const awbH = Math.round(remaining * 0.55);
  const orderH = remaining - awbH;

  pen.rotatedText('AWB', railX + 14, ry + 10, awbH - 20, 'down', {
    size: 7.5,
    bold: true,
    tracking: 0.14,
    upper: true,
    opacity: 0.62,
  });
  pen.rotatedImage(assets.awbBar, railX + 62, ry + 10, awbH - 20, 40);
  pen.rotatedText(data.awbGrouped, railX + 76, ry + 10, awbH - 20, 'down', {
    size: 11,
    bold: true,
    mono: true,
    tracking: 0.1,
  });
  pen.hline(ry + awbH, railX, W);

  pen.rotatedText('Order', railX + 14, ry + awbH + 10, orderH - 20, 'down', {
    size: 7.5,
    bold: true,
    tracking: 0.14,
    upper: true,
    opacity: 0.62,
  });
  pen.rotatedImage(assets.orderBar, railX + 58, ry + awbH + 10, orderH - 20, 32);
  pen.rotatedText(data.orderId, railX + 74, ry + awbH + 10, orderH - 20, 'down', {
    size: 9.5,
    mono: true,
    tracking: 0.08,
  });

  // ══ Main column ═════════════════════════════════════════════
  let y = 0;
  pen.text(data.courierName, 12, y + 8, { size: 14, bold: true, width: mainW - 130 });
  pen.text([data.courierService, data.dateShort].filter(Boolean).join(' · '), 12, y + 10, {
    size: 9.5,
    bold: true,
    mono: true,
    upper: true,
    width: mainW - 24,
    align: 'right',
  });
  y += 30;
  pen.hline(y, 0, railX, { lineWidth: 2 });

  // ── Ship to, at full width ──────────────────────────────────
  y += 12;
  pen.kicker('Ship to', 12, y);
  y += 13;
  pen.text(data.toName, 12, y, { size: 20, bold: true, width: mainW - 24 });
  y += 25;
  const addr = data.toAddressFull;
  pen.para(addr, 12, y, mainW - 24, { size: 12, lineGap: 4 });
  y += pen.paraHeight(addr, mainW - 24, { size: 12, lineGap: 4 }) + 6;
  pen.text(data.toPincode, 12, y, { size: 28, bold: true, mono: true, tracking: 0.05 });
  y += 34;
  if (opts.showMobile) {
    pen.text(data.toPhone, 12, y, { size: 11.5, mono: true });
    y += 17;
  }
  y += 5;
  pen.hline(y, 0, railX);

  // ── Route and weight ────────────────────────────────────────
  if (opts.showRouting) {
    pen.kicker('Route', 12, y + 8);
    pen.text(data.routeCode, 12, y + 20, { size: 16, bold: true, width: mainW - 132 });
    pen.vline(mainW - 120, y, y + 40);
    pen.kicker('Sort · weight', mainW - 108, y + 6);
    // Two short lines rather than one long one: a town name and a weight set on
    // the same line overran this cell and wrapped into the rule below it.
    pen.text(data.sortCode, mainW - 108, y + 17, { size: 10, bold: true, width: 100 });
    pen.text(`${data.weight} kg`, mainW - 108, y + 28, { size: 10, bold: true, width: 100 });
    y += 40;
    pen.hline(y, 0, railX);
  }

  // ── Footer, measured up from the bottom ─────────────────────
  const retH = opts.showReturnAddress ? 42 : 0;
  const badgeH = opts.showBadges ? 24 : 0;
  const payH = 34;
  const footerTop = H - retH - badgeH - payH;

  if (opts.showProductName) {
    pen.kicker('Contents', 12, y + 9);
    pen.kicker(contentsSummary(data), 12, y + 9, { width: mainW - 24, align: 'right' });
    const rows = Math.max(1, Math.floor((footerTop - y - 28) / 17));
    contents(pen, 12, y + 23, mainW - 24, data, { max: rows });
  }

  paymentBar(pen, 0, footerTop, mainW, payH, data);

  if (opts.showBadges) {
    // Smaller than the other 4x6 designs on purpose: the scan rail takes 96px
    // off this label's width, and the standard strip ran its last badge under
    // the divider.
    badgeStrip(pen, 12, footerTop + payH + 7, { size: 11, gap: 6, textSize: 6.5 });
    pen.hline(footerTop + payH + badgeH, 0, railX);
  }

  if (opts.showReturnAddress) {
    const y2 = footerTop + payH + badgeH + 7;
    pen.kicker('Return to', 12, y2);
    pen.para(returnLine(data), 12, y2 + 11, mainW - 24, { size: 9.5, lineGap: 1.5 });
  }
}
