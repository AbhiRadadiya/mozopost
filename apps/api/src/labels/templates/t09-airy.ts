/**
 * 9 — Airy, seller-forward.
 *
 * Generous spacing, and the badges get a panel of their own captioned with the
 * seller's name — this is the design for a brand that wants the parcel to look
 * like part of the product. Colour, so it wants a colour printer; the settings
 * screen says so beside the name.
 */
import { Pen } from './pen';
import { amountStyle, Assets, contents, contentsSummary, returnLine } from './blocks';
import { BADGES, LabelData, LabelOptions } from './types';

const ACCENT = '#c67139';
const CREAM = '#fbf1e2';
const OLIVE = '#7a8a5e';
const HAIR = '#d9d5d1';
const PAD = 16;

export function drawAiry(
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
): void {
  const w = W - PAD * 2;

  // ── Carrier and date ────────────────────────────────────────
  let y = PAD;
  pen.kicker('Carrier', PAD, y);
  pen.text(data.courierName, PAD, y + 12, { size: 14, bold: true, width: w - 110 });
  pen.kicker('Ship date', PAD, y, { width: w, align: 'right' });
  pen.text(data.date, PAD, y + 12, { size: 12, bold: true, width: w, align: 'right' });
  y += 40;

  // ── AWB ─────────────────────────────────────────────────────
  const qrSize = 66;
  const barW = opts.showQr && assets.qr ? w - qrSize - 9 : w;
  pen.image(assets.awbBar, PAD, y, barW, qrSize);
  if (opts.showQr) pen.image(assets.qr, W - PAD - qrSize, y, qrSize, qrSize);
  y += qrSize + 5;
  pen.kicker('AWB', PAD, y + 3);
  pen.text(data.awbGrouped, PAD, y, { size: 13.5, bold: true, mono: true, tracking: 0.14, width: w, align: 'right' });
  y += 22;

  pen.hline(y, PAD, W - PAD, { stroke: HAIR });
  y += 12;

  // ── Ship to ─────────────────────────────────────────────────
  pen.kicker('Ship to', PAD, y);
  // Set opposite the caption rather than in a cell of its own: this design has
  // no ruled boxes to put one in, and a sorter still needs the destination
  // code. Without it the routing switch did nothing at all on this template.
  if (opts.showRouting) {
    pen.text(data.routeCode, PAD, y - 1, { size: 11, bold: true, mono: true, width: w, align: 'right' });
  }
  y += 14;
  pen.text(data.toName, PAD, y, { size: 22, bold: true, width: w });
  y += 28;
  const addr = data.toAddressFull;
  pen.para(addr, PAD, y, w, { size: 12, lineGap: 5, color: '#3a3735' });
  y += pen.paraHeight(addr, w, { size: 12, lineGap: 5 }) + 4;
  // Drawn on its own line, like every other template. It used to be
  // interpolated into the address string, and disappeared from this design
  // alone when that string moved to the data layer — a label with no pincode
  // is one a sorting hub cannot route.
  pen.text(data.toPincode, PAD, y, { size: 16, bold: true, mono: true, tracking: 0.06 });
  if (opts.showMobile) {
    pen.text(data.toPhone, PAD + 82, y + 3, { size: 11.5, mono: true, color: '#3a3735' });
  }
  y += 24;

  // ── Order, and the payment panel beside it ──────────────────
  const panelW = 120;
  pen.kicker('Order', PAD, y);
  pen.text(data.orderId, PAD, y + 12, { size: 11, bold: true, mono: true });
  pen.image(assets.orderBar, PAD, y + 27, w - panelW - 10, 26);

  pen.roundRect(W - PAD - panelW, y, panelW, 54, 14, { fill: data.isCod ? ACCENT : OLIVE });
  pen.text(data.payShort, W - PAD - panelW + 12, y + 12, {
    size: 8,
    bold: true,
    tracking: 0.14,
    color: '#fff',
  });
  const amount = amountStyle(data, 13);
  pen.text(data.payAmount, W - PAD - panelW + 12, y + 26, {
    ...amount,
    color: '#fff',
    width: panelW - 24,
    lineGap: 1,
  });
  y += 64;

  pen.hline(y, PAD, W - PAD, { stroke: HAIR });
  y += 10;

  // ── Footer, measured up from the bottom ─────────────────────
  const retH = opts.showReturnAddress ? 26 : 0;
  const badgeH = opts.showBadges ? 82 : 0;
  const footerTop = H - PAD - retH - badgeH;

  if (opts.showProductName) {
    pen.kicker('Contents', PAD, y);
    pen.kicker(`${data.unitCount} units · ${data.weight} kg`, PAD, y, { width: w, align: 'right' });
    const rows = Math.max(1, Math.floor((footerTop - y - 24) / 17));
    contents(pen, PAD, y + 14, w, data, { size: 11, gap: 4, max: rows });
  }

  // ── Badge panel ─────────────────────────────────────────────
  if (opts.showBadges) {
    pen.roundRect(PAD, footerTop, w, 74, 16, { fill: CREAM });
    pen.kicker(`${data.brandName} promises`, PAD + 12, footerTop + 11, { color: '#8a4a1f', opacity: 1 });

    const cell = (w - 24) / BADGES.length;
    BADGES.forEach((badge, i) => {
      const cx = PAD + 12 + i * cell;
      pen.icon(badge.path, cx + cell / 2 - 11, footerTop + 30, 22, ACCENT);
      pen.text(badge.label, cx, footerTop + 57, {
        size: 8,
        bold: true,
        tracking: 0.04,
        upper: true,
        color: '#8a4a1f',
        width: cell,
        align: 'center',
      });
    });
  }

  if (opts.showReturnAddress) {
    pen.para(`Return to ${returnLine(data)}`, PAD, footerTop + badgeH, w, {
      size: 9,
      lineGap: 1.5,
      color: '#6b6663',
    });
  }
}
