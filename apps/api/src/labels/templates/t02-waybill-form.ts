/**
 * 2 — Waybill form.
 *
 * Every field sits in its own ruled cell under a numbered caption, the way a
 * carrier's own manifest reads. The numbering is fixed rather than computed:
 * a warehouse that learns "11 is the amount to collect" should find it in the
 * same place whether or not the seller switched the badges off.
 */
import { Pen } from './pen';
import { Assets, badgeStrip, contents, paymentBar, returnLine } from './blocks';
import { LabelData, LabelOptions } from './types';

export function drawWaybillForm(
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
): void {
  pen.rect(0, 0, W, H, { lineWidth: 2 });

  const RIGHT = 118;
  const splitX = W - RIGHT;

  // ── Header ──────────────────────────────────────────────────
  let y = 0;
  pen.text(data.courierName, 10, y + 7, { size: 13, bold: true, width: 200 });
  pen.text(`DOMESTIC · ${data.dateNumeric}`, 10, y + 9, {
    size: 9.5,
    bold: true,
    mono: true,
    tracking: 0.08,
    width: W - 20,
    align: 'right',
  });
  y += 25;
  pen.hline(y, 0, W, { lineWidth: 2 });

  // ── 01 Airway bill ──────────────────────────────────────────
  y += 7;
  pen.kicker('01 — Airway bill no.', 10, y);
  y += 13;
  const qrSize = 52;
  const barW = opts.showQr && assets.qr ? W - 20 - qrSize - 8 : W - 20;
  pen.image(assets.awbBar, 10, y, barW, 52);
  if (opts.showQr) pen.image(assets.qr, W - 10 - qrSize, y, qrSize, qrSize);
  y += 55;
  pen.text(data.awbGrouped, 10, y, { size: 13, bold: true, mono: true, tracking: 0.16, width: W - 20, align: 'center' });
  y += 20;
  pen.hline(y, 0, W);

  // ── 02 Consignee | 03 PIN | 04 Phone ────────────────────────
  const consigneeTop = y;
  pen.kicker('02 — Consignee', 10, y + 7);
  pen.text(data.toName, 10, y + 20, { size: 14, bold: true, width: splitX - 20 });
  pen.para(data.toAddressFull, 10, y + 39, splitX - 20, { size: 10.5, lineGap: 2 });

  pen.kicker('03 — PIN', splitX + 9, y + 7);
  pen.text(data.toPincode, splitX + 9, y + 18, { size: 16, bold: true, mono: true });
  pen.hline(y + 42, splitX, W);
  if (opts.showMobile) {
    pen.kicker('04 — Phone', splitX + 9, y + 49);
    pen.para(data.toPhone, splitX + 9, y + 60, RIGHT - 18, { size: 10.5, mono: true });
  }
  y += 92;
  pen.vline(splitX, consigneeTop, y);
  pen.hline(y, 0, W);

  // ── 05 Route | 06 Sort | 07 Weight ──────────────────────────
  const third = splitX / 2;
  if (opts.showRouting) {
    pen.kicker('05 — Route', 10, y + 7);
    pen.text(data.routeCode, 10, y + 19, { size: 14, bold: true, width: third - 20 });
    pen.kicker('06 — Sort', third + 10, y + 7);
    pen.text(data.sortCode, third + 10, y + 19, { size: 14, bold: true, width: third - 20 });
    pen.vline(third, y, y + 44);
    pen.vline(splitX, y, y + 44);
  }
  pen.kicker('07 — Weight', splitX + 9, y + 7);
  pen.text(`${data.weight} kg`, splitX + 9, y + 19, { size: 14, bold: true, width: RIGHT - 18 });
  y += 44;
  pen.hline(y, 0, W);

  // ── 08 Order reference ──────────────────────────────────────
  y += 7;
  pen.kicker('08 — Order reference', 10, y);
  y += 13;
  pen.image(assets.orderBar, 10, y, W - 20 - 110, 28);
  pen.text(data.orderId, W - 10 - 110, y + 16, {
    size: 10.5,
    bold: true,
    mono: true,
    tracking: 0.06,
    width: 110,
    align: 'right',
  });
  y += 35;
  pen.hline(y, 0, W);

  // ── Footer stack, measured up from the bottom ───────────────
  const markH = opts.showBadges || opts.showReturnAddress ? 48 : 0;
  const payH = 44;
  const footerTop = H - markH - payH;

  // ── 09 Declared contents ────────────────────────────────────
  if (opts.showProductName) {
    pen.kicker('09 — Declared contents', 10, y + 7);
    const rows = Math.max(1, Math.floor((footerTop - y - 26) / 17));
    contents(pen, 10, y + 20, W - 20, data, { max: rows, rule: true });
  }

  // ── 10 Payment | 11 Collectable amount ──────────────────────
  pen.hline(footerTop, 0, W);
  const amtW = 150;
  pen.kicker('10 — Payment', 10, footerTop + 7);
  pen.text(data.payLabel, 10, footerTop + 19, {
    size: 13,
    bold: true,
    width: W - amtW - 20,
  });
  pen.vline(W - amtW, footerTop, footerTop + payH);
  paymentBar(pen, W - amtW, footerTop, amtW, payH, data, { labelSize: 7.5, amountSize: 15 });

  if (!markH) return;
  const my = footerTop + payH;
  pen.hline(my, 0, W);

  // ── 12 Return address | 13 Marks ────────────────────────────
  if (opts.showReturnAddress) {
    pen.kicker('12 — Return address', 10, my + 7);
    pen.para(returnLine(data), 10, my + 18, (opts.showBadges ? splitX : W) - 20, { size: 9, lineGap: 1.5 });
  }
  if (opts.showBadges) {
    if (opts.showReturnAddress) pen.vline(splitX, my, H);
    pen.kicker('13 — Marks', splitX + 9, my + 7);
    badgeStrip(pen, splitX + 9, my + 20, { size: 14, gap: 6, labels: false });
  }
}
