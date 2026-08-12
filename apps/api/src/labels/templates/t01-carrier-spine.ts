/**
 * 1 — Carrier spine.
 *
 * The courier lockup is rotated onto a narrow left-hand rail, which buys the
 * rest of the label its full width. Blocks stack down from the top; the
 * payment bar, badges and sender credit stack up from the bottom; the contents
 * manifest takes whatever is left between them, so switching a footer block off
 * gives the manifest more room rather than leaving a hole.
 */
import { Pen } from './pen';
import { Assets, badgeStrip, contents, contentsSummary, paymentBar, returnLine } from './blocks';
import { LabelData, LabelOptions } from './types';

const SPINE = 38;
const PAD = 12;

export function drawCarrierSpine(
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
): void {
  const x = SPINE + PAD;
  const w = W - PAD - x;

  // ── Spine ───────────────────────────────────────────────────
  pen.vline(SPINE, 0, H, { lineWidth: 2 });
  const spineText = [data.courierName, data.courierService].filter(Boolean).join(' · ');
  // Starts at the foot of the rail and runs up it, centred in the full height.
  pen.rotatedText(spineText, SPINE / 2 - 8, H - 20, H - 40, 'up', { size: 15, bold: true, tracking: 0.06 });

  // ── AWB ─────────────────────────────────────────────────────
  let y = 9;
  pen.kicker('AWB number', x, y);
  pen.kicker(`${data.date} · ${data.weight} kg`, x, y, { width: w, align: 'right' });
  y += 14;

  const qrSize = 56;
  const barW = opts.showQr && assets.qr ? w - qrSize - 8 : w;
  pen.image(assets.awbBar, x, y, barW, qrSize);
  if (opts.showQr) pen.image(assets.qr, x + w - qrSize, y, qrSize, qrSize);
  y += qrSize + 4;

  pen.text(data.awbGrouped, x, y, { size: 14, bold: true, mono: true, tracking: 0.16, width: w, align: 'center' });
  y += 21;
  pen.hline(y, SPINE, W);

  // ── Ship to ─────────────────────────────────────────────────
  y += 10;
  pen.kicker('Ship to', x, y);
  if (opts.showRouting) {
    pen.text(data.routeCode, x, y - 1, { size: 11, bold: true, mono: true, width: w, align: 'right' });
  }
  y += 14;

  pen.text(data.toName, x, y, { size: 17, bold: true, width: w });
  y += 21;

  const addr = data.toAddressFull;
  pen.para(addr, x, y, w, { size: 11.5, lineGap: 3 });
  y += pen.paraHeight(addr, w, { size: 11.5, lineGap: 3 }) + 5;

  pen.text(data.toPincode, x, y, { size: 18, bold: true, mono: true, tracking: 0.08 });
  if (opts.showMobile) pen.text(data.toPhone, x + 78, y + 5, { size: 11, mono: true });
  y += 26;
  pen.hline(y, SPINE, W);

  // ── Order ───────────────────────────────────────────────────
  y += 9;
  pen.kicker('Order number', x, y);
  y += 13;
  pen.image(assets.orderBar, x, y, w, 30);
  y += 33;
  pen.text(data.orderId, x, y, { size: 10, mono: true, tracking: 0.1 });
  y += 18;
  pen.hline(y, SPINE, W);

  // ── Footer, measured up from the bottom edge ────────────────
  const retH = opts.showReturnAddress ? 44 : 0;
  const badgeH = opts.showBadges ? 24 : 0;
  const payH = 34;
  const footerTop = H - retH - badgeH - payH;

  if (opts.showProductName) {
    let cy = y + 9;
    pen.kicker('Contents', x, cy);
    pen.kicker(contentsSummary(data), x, cy, { width: w, align: 'right' });
    cy += 14;
    // Only as many rows as the gap before the payment bar can hold.
    const rows = Math.max(1, Math.floor((footerTop - cy - 6) / 17));
    contents(pen, x, cy, w, data, { max: rows });
  }

  paymentBar(pen, SPINE, footerTop, W - SPINE, payH, data);

  if (opts.showBadges) {
    badgeStrip(pen, x, footerTop + payH + 6, { size: 12, gap: 11 });
    pen.hline(footerTop + payH + badgeH, SPINE, W);
  }

  if (opts.showReturnAddress) {
    const ry = footerTop + payH + badgeH + 7;
    pen.kicker('Return to', x, ry);
    pen.para(returnLine(data), x, ry + 11, w, { size: 9.5, lineGap: 1.5 });
  }
}
