/**
 * 10 — A4 sheet.
 *
 * The only template that puts more than one shipment on a page, so it takes a
 * list where the others take a single label. Two per sheet leaves room for a
 * full address block; four squeezes the same fields down and drops the badge
 * captions.
 *
 * Cut lines are dashed and run edge to edge — an office guillotine needs to see
 * where to land, and a label trimmed a few millimetres into the barcode is a
 * parcel that has to be relabelled at the hub.
 */
import { Pen } from './pen';
import { amountStyle, Assets, badgeStrip, contents, paymentBar, returnLine } from './blocks';
import { LabelData, LabelOptions } from './types';

export interface SheetEntry {
  data: LabelData;
  assets: Assets;
}

const PAD = 24;

export function drawA4Sheet(
  pen: Pen,
  entries: SheetEntry[],
  opts: LabelOptions,
  perSheet: 2 | 4,
  sheetNo: number,
  sheetCount: number,
  W: number,
  H: number,
): void {
  const x = PAD;
  const w = W - PAD * 2;

  // ── Sheet header ────────────────────────────────────────────
  const first = entries[0]?.data;
  pen.kicker(`${first?.returnName ?? 'Manifest'} · manifest ${first?.date ?? ''}`, x, PAD);
  pen.kicker(`Sheet ${sheetNo} of ${sheetCount}`, x, PAD, { width: w, align: 'right' });

  const top = PAD + 20;
  const bottom = H - PAD;

  if (perSheet === 2) {
    const gap = 22;
    const cardH = (bottom - top - gap) / 2;
    entries.slice(0, 2).forEach((entry, i) => {
      const cy = top + i * (cardH + gap);
      pen.rect(x, cy, w, cardH);
      drawWideCard(pen, entry, opts, x, cy, w, cardH);
    });
    if (entries.length > 1) {
      const cutY = top + cardH + gap / 2;
      const capW = 70;
      pen.line(x, cutY, x + (w - capW) / 2 - 6, cutY, { lineWidth: 1.5, dash: 4, stroke: '#666' });
      pen.line(x + (w + capW) / 2 + 6, cutY, x + w, cutY, { lineWidth: 1.5, dash: 4, stroke: '#666' });
      pen.kicker('Cut here', x + (w - capW) / 2, cutY - 4, { width: capW, align: 'center' });
    }
    return;
  }

  // ── Four up ─────────────────────────────────────────────────
  const cellW = w / 2;
  const cellH = (bottom - top) / 2;
  pen.rect(x, top, w, bottom - top);
  pen.line(x + cellW, top, x + cellW, bottom, { lineWidth: 1.5, dash: 4 });
  pen.line(x, top + cellH, x + w, top + cellH, { lineWidth: 1.5, dash: 4 });

  entries.slice(0, 4).forEach((entry, i) => {
    const cx = x + (i % 2) * cellW;
    const cy = top + Math.floor(i / 2) * cellH;
    drawTightCard(pen, entry, opts, cx, cy, cellW, cellH);
  });
}

/** One of two labels on a sheet: address left, carrier data right. */
function drawWideCard(
  pen: Pen,
  { data, assets }: SheetEntry,
  opts: LabelOptions,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const RIGHT = 250;
  const splitX = x + w - RIGHT;

  pen.text(data.courierName, x + 14, y + 8, { size: 15, bold: true, width: w - 220 });
  if (data.courierService) {
    pen.text(`· ${data.courierService}`, x + 14 + data.courierName.length * 8.4, y + 11, { size: 11, opacity: 0.65 });
  }
  pen.text(`BOOKED ${data.dateNumeric} · ${data.weight} KG`, x + 14, y + 11, {
    size: 10,
    bold: true,
    mono: true,
    width: w - 28,
    align: 'right',
  });
  const bodyTop = y + 30;
  pen.hline(bodyTop, x, x + w, { lineWidth: 1.5 });
  pen.vline(splitX, bodyTop, y + h);

  // ── Left: who it goes to, and who sent it ───────────────────
  const leftW = splitX - x - 28;
  let ly = bodyTop + 12;
  pen.kicker('Deliver to', x + 14, ly);
  // The four-up card has carried this since the start; the two-up one had not,
  // so the routing switch changed nothing on a sheet set to two per page.
  if (opts.showRouting) {
    pen.text(`${data.routeCode} · ${data.sortCode}`, x + 14, ly - 1, {
      size: 11,
      bold: true,
      mono: true,
      width: leftW,
      align: 'right',
    });
  }
  ly += 14;
  pen.text(data.toName, x + 14, ly, { size: 17, bold: true, width: leftW });
  ly += 22;
  const addr = data.toAddressFull;
  pen.para(addr, x + 14, ly, leftW, { size: 12, lineGap: 3 });
  ly += pen.paraHeight(addr, leftW, { size: 12, lineGap: 3 }) + 5;
  pen.text(data.toPincode, x + 14, ly, { size: 15, bold: true, mono: true, tracking: 0.1 });
  if (opts.showMobile) pen.text(data.toPhone, x + 14 + 82, ly + 3, { size: 11, mono: true });
  ly += 24;

  if (opts.showReturnAddress) {
    pen.hline(ly, x + 14, splitX - 14, { dash: 2, stroke: '#666', lineWidth: 0.6 });
    pen.kicker('Return / seller', x + 14, ly + 10);
    pen.para(returnLine(data), x + 14, ly + 21, leftW, { size: 10, lineGap: 2 });
  }
  if (opts.showBadges) {
    // Sized to the left column, not the card: at 13/12/8 the strip ran a few
    // pixels past the divider and the last badge was clipped by the barcode
    // panel beside it.
    badgeStrip(pen, x + 14, y + h - 20, { size: 11, gap: 8, textSize: 7 });
  }

  // ── Right: the machine-readable half ────────────────────────
  const rx = splitX + 12;
  const rw = RIGHT - 24;
  let ry = bodyTop + 10;
  pen.kicker('AWB', rx, ry);
  ry += 13;
  const qrSize = 44;
  const barW = opts.showQr && assets.qr ? rw - qrSize - 7 : rw;
  pen.image(assets.awbBar, rx, ry, barW, 44);
  if (opts.showQr) pen.image(assets.qr, rx + rw - qrSize, ry, qrSize, qrSize);
  ry += 47;
  pen.text(data.awbGrouped, rx, ry, { size: 11.5, bold: true, mono: true, tracking: 0.12, width: rw, align: 'center' });
  ry += 18;
  pen.hline(ry, splitX, x + w);

  ry += 10;
  pen.kicker('Order', rx, ry);
  pen.image(assets.orderBar, rx, ry + 13, rw, 26);
  pen.text(data.orderId, rx, ry + 42, { size: 9.5, mono: true, tracking: 0.08, width: rw, align: 'center' });
  ry += 58;
  pen.hline(ry, splitX, x + w);

  const payH = 30;
  if (opts.showProductName) {
    pen.kicker(`Contents · ${data.unitCount} units`, rx, ry + 10);
    const rows = Math.max(1, Math.floor((y + h - payH - ry - 26) / 15));
    contents(pen, rx, ry + 24, rw, data, { size: 10, gap: 2, max: rows });
  }
  paymentBar(pen, splitX, y + h - payH, RIGHT, payH, data, { labelSize: 10, amountSize: 13 });
}

/** One of four labels on a sheet: the same fields, tighter. */
function drawTightCard(
  pen: Pen,
  { data, assets }: SheetEntry,
  opts: LabelOptions,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const px = x + 10;
  const pw = w - 20;
  let cy = y + 10;

  pen.text(data.courierName, px, cy, { size: 11, bold: true, width: pw - 90 });
  pen.text([data.courierService, `${data.weight}KG`].filter(Boolean).join(' · '), px, cy + 2, {
    size: 7.5,
    bold: true,
    mono: true,
    upper: true,
    width: pw,
    align: 'right',
  });
  cy += 16;
  pen.hline(cy, px, px + pw, { lineWidth: 1.5 });

  cy += 6;
  const qrSize = 42;
  const barW = opts.showQr && assets.qr ? pw - qrSize - 5 : pw;
  pen.image(assets.awbBar, px, cy, barW, 32);
  if (opts.showQr) pen.image(assets.qr, px + pw - qrSize, cy, qrSize, qrSize);
  cy += 34;
  pen.text(data.awbGrouped, px, cy, { size: 9.5, bold: true, mono: true, tracking: 0.1, width: barW, align: 'center' });
  cy += 16;

  pen.hline(cy, px, px + pw);
  cy += 5;
  pen.kicker('Ship to', px, cy);
  cy += 11;
  pen.text(data.toName, px, cy, { size: 12, bold: true, width: pw });
  cy += 15;
  const addr = data.toAddressFull;
  pen.para(addr, px, cy, pw, { size: 8.5, lineGap: 1.5 });
  cy += pen.paraHeight(addr, pw, { size: 8.5, lineGap: 1.5 }) + 3;
  pen.text(data.toPincode, px, cy, { size: 13, bold: true, mono: true });
  if (opts.showMobile) pen.text(data.toPhone, px + 64, cy + 3, { size: 8, mono: true });
  cy += 19;

  pen.hline(cy, px, px + pw);
  cy += 5;
  pen.image(assets.orderBar, px, cy, pw - 60, 18);
  pen.text(data.orderId, px, cy + 20, { size: 7.5, mono: true, tracking: 0.06, width: pw - 60 });
  if (opts.showRouting) {
    pen.text(`${data.routeCode}\n${data.sortCode}`, px, cy, {
      size: 8,
      bold: true,
      mono: true,
      width: pw,
      align: 'right',
      lineGap: 1,
    });
  }
  cy += 32;

  // ── Footer, measured up from the cell's bottom edge ─────────
  const retH = opts.showReturnAddress ? 16 : 0;
  const badgeH = opts.showBadges ? 14 : 0;
  const payH = 18;
  const footerTop = y + h - 10 - retH - badgeH - payH;

  if (opts.showProductName) {
    pen.hline(cy, px, px + pw);
    pen.kicker(`Contents · ${data.unitCount} units`, px, cy + 5);
    const rows = Math.max(1, Math.floor((footerTop - cy - 18) / 12));
    contents(pen, px, cy + 16, pw, data, { size: 8, gap: 1.5, max: rows });
  }

  pen.rect(px, footerTop, pw, payH, { fill: '#000' });
  pen.text(data.isCod ? 'COLLECTABLE AMOUNT' : data.payShort, px + 7, footerTop + 6, {
    size: 7.5,
    bold: true,
    tracking: 0.1,
    color: '#fff',
  });
  const amount = amountStyle(data, 11);
  pen.text(data.payAmount, px + pw / 2, footerTop + 9 - amount.size * 0.55, {
    ...amount,
    color: '#fff',
    width: pw / 2 - 7,
    align: 'right',
  });

  if (opts.showBadges) badgeStrip(pen, px, footerTop + payH + 3, { size: 11, gap: 7, labels: false });
  if (opts.showReturnAddress) {
    pen.text(`Return: ${returnLine(data)}`, px, footerTop + payH + badgeH + 2, { size: 7, width: pw });
  }
}
