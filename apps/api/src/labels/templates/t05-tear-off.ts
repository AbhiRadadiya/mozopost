/**
 * 5 — Tear-off copy.
 *
 * A perforated stub at the base carries the order barcode and a one-line
 * summary. The seller keeps it as a despatch record and sticks the rest, which
 * is why the stub repeats the order number and the amount rather than sharing
 * the block above it — once torn, the two halves have to stand alone.
 */
import { Pen } from './pen';
import { Assets, badgeStrip, contents, contentsSummary, paymentBar, returnLine } from './blocks';
import { LabelData, LabelOptions } from './types';

const STUB = 62;

export function drawTearOff(
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
): void {
  // ── Header ──────────────────────────────────────────────────
  let y = 0;
  pen.text(data.courierName, 12, y + 8, { size: 14, bold: true, width: W - 190 });
  pen.text(
    [data.courierService, data.dateShort, `${data.weight} KG`].filter(Boolean).join(' · '),
    12,
    y + 10,
    { size: 9.5, bold: true, mono: true, upper: true, width: W - 24, align: 'right' },
  );
  y += 30;
  pen.hline(y, 0, W, { lineWidth: 2 });

  // ── AWB ─────────────────────────────────────────────────────
  y += 9;
  pen.kicker('AWB number', 12, y);
  y += 14;
  const qrSize = 56;
  const barW = opts.showQr && assets.qr ? W - 24 - qrSize - 8 : W - 24;
  pen.image(assets.awbBar, 12, y, barW, 56);
  if (opts.showQr) pen.image(assets.qr, W - 12 - qrSize, y, qrSize, qrSize);
  y += 60;
  pen.text(data.awbGrouped, 12, y, { size: 14, bold: true, mono: true, tracking: 0.16, width: W - 24, align: 'center' });
  y += 21;
  pen.hline(y, 0, W);

  // ── Ship to | Route ─────────────────────────────────────────
  const shipTop = y;
  const routeW = opts.showRouting ? 96 : 0;
  const shipW = W - routeW - 24;

  pen.kicker('Ship to', 12, y + 9);
  pen.text(data.toName, 12, y + 22, { size: 16, bold: true, width: shipW });
  const addr = data.toAddressFull;
  pen.para(addr, 12, y + 42, shipW, { size: 11, lineGap: 2 });
  const addrH = pen.paraHeight(addr, shipW, { size: 11, lineGap: 2 });
  pen.text(data.toPincode, 12, y + 46 + addrH, { size: 16, bold: true, mono: true });
  if (opts.showMobile) pen.text(data.toPhone, 12 + 74, y + 50 + addrH, { size: 10.5, mono: true });

  const shipH = Math.max(92, 56 + addrH + 22);
  if (opts.showRouting) {
    pen.vline(W - routeW, shipTop, shipTop + shipH);
    pen.kicker('Route', W - routeW, shipTop + shipH / 2 - 24, { width: routeW, align: 'center' });
    pen.text(data.routeCode, W - routeW, shipTop + shipH / 2 - 12, {
      size: 17,
      bold: true,
      width: routeW,
      align: 'center',
    });
    pen.text(data.sortCode, W - routeW, shipTop + shipH / 2 + 10, {
      size: 10,
      bold: true,
      mono: true,
      width: routeW,
      align: 'center',
    });
  }
  y = shipTop + shipH;
  pen.hline(y, 0, W);

  // ── Footer, measured up from the bottom ─────────────────────
  const badgeH = opts.showBadges ? 22 : 0;
  const payH = 34;
  const tearY = H - STUB;
  const footerTop = tearY - badgeH - payH;

  if (opts.showProductName) {
    pen.kicker('Contents', 12, y + 8);
    pen.kicker(contentsSummary(data), 12, y + 8, { width: W - 24, align: 'right' });
    const rows = Math.max(1, Math.floor((footerTop - y - 26) / 17));
    contents(pen, 12, y + 22, W - 24, data, { max: rows });
  }

  paymentBar(pen, 0, footerTop, W, payH, data);
  if (opts.showBadges) badgeStrip(pen, 12, footerTop + payH + 5, { size: 12, gap: 11 });

  // ── Perforation ─────────────────────────────────────────────
  const caption = 'Tear · seller copy';
  const capW = 92;
  pen.line(12, tearY, (W - capW) / 2 - 6, tearY, { lineWidth: 2, dash: 4 });
  pen.line((W + capW) / 2 + 6, tearY, W - 12, tearY, { lineWidth: 2, dash: 4 });
  pen.kicker(caption, (W - capW) / 2, tearY - 4, { width: capW, align: 'center' });

  // ── Stub ────────────────────────────────────────────────────
  const sy = tearY + 8;
  pen.image(assets.orderBar, 12, sy, 118, 26);
  pen.text(data.orderId, 12, sy + 28, { size: 8.5, mono: true, tracking: 0.06, width: 118 });

  const sx = 140;
  const sw = W - sx - 12;
  const summary = [data.returnName, data.toName, data.isCod ? `${data.payAmount} COD` : 'Prepaid']
    .filter(Boolean)
    .join(' · ');
  pen.text(summary, sx, sy, { size: 10, bold: true, width: sw });
  if (opts.showReturnAddress) {
    pen.para(`Return: ${returnLine(data)}`, sx, sy + 14, sw, { size: 8.5, lineGap: 1.5 });
  }
}
