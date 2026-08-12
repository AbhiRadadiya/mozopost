/**
 * Pieces that more than one template draws the same way.
 *
 * Kept here rather than copied into each file so a fix lands everywhere at
 * once — the contents manifest and the badge strip appear on nine of the eleven
 * designs, and eleven near-identical copies is how the last generator ended up
 * with three templates that behaved differently from the four beside them.
 *
 * Anything a design genuinely renders its own way stays in that template.
 */
import { Pen } from './pen';
import { BADGES, LabelData, LabelOptions } from './types';

export interface Assets {
  awbBar: Buffer | null;
  orderBar: Buffer | null;
  qr: Buffer | null;
}

/**
 * The contents manifest: one row per line item, quantity right-aligned.
 *
 * Returns the height used, because the block sits in the flexible middle of
 * most templates and what follows depends on where it ended.
 */
export function contents(
  pen: Pen,
  x: number,
  y: number,
  w: number,
  data: LabelData,
  opts: { size?: number; gap?: number; max?: number; rule?: boolean } = {},
): number {
  const size = opts.size ?? 10.5;
  const gap = opts.gap ?? 3;
  const rowH = size * 1.35 + gap;
  const max = opts.max ?? 6;

  let cursor = y;
  for (const item of data.items.slice(0, max)) {
    const qty = `x${item.qty}`;
    const qtyW = 26;
    pen.text(item.name, x, cursor, { size, width: w - qtyW - 6 });
    pen.text(qty, x + w - qtyW, cursor, { size, mono: true, bold: true, width: qtyW, align: 'right' });
    if (opts.rule) {
      pen.hline(cursor + size * 1.35, x, x + w, { lineWidth: 0.5, dash: 1.2, stroke: '#666' });
    }
    cursor += rowH;
  }

  // A manifest longer than the label can show says so, rather than silently
  // printing a partial packing list a warehouse might tick off as complete.
  const hidden = data.items.length - max;
  if (hidden > 0) {
    pen.text(`+ ${hidden} more item${hidden > 1 ? 's' : ''}`, x, cursor, {
      size: size - 1,
      opacity: 0.62,
      width: w,
    });
    cursor += rowH;
  }

  return cursor - y;
}

/** "4 units · 3 SKU" — the caption that sits opposite the Contents heading. */
export const contentsSummary = (data: LabelData): string =>
  `${data.unitCount} unit${data.unitCount === 1 ? '' : 's'} · ${data.skuCount} SKU`;

/**
 * The badge strip.
 *
 * `labels` off draws marks alone, which is what the denser templates do when
 * there is no room for words beside them.
 */
export function badgeStrip(
  pen: Pen,
  x: number,
  y: number,
  o: { size?: number; gap?: number; labels?: boolean; color?: string; textSize?: number } = {},
): number {
  const size = o.size ?? 12;
  const gap = o.gap ?? 11;
  const color = o.color ?? '#000';
  const textSize = o.textSize ?? 7.5;

  const style = { size: textSize, bold: true, tracking: 0.05, upper: true };

  let cursor = x;
  for (const badge of BADGES) {
    pen.icon(badge.path, cursor, y, size, color);
    cursor += size;
    if (o.labels !== false) {
      cursor += 4;
      pen.text(badge.label, cursor, y + size / 2 - textSize * 0.62, { ...style, color });
      // Measured rather than counted. A character-count estimate ran short on
      // the longer names, so each mark was drawn on top of the caption before
      // it — every badge strip on the label came out overlapping.
      cursor += pen.widthOf(badge.label, style) + 2;
    }
    cursor += gap;
  }
  return cursor - x;
}

/** The one-line sender credit at the foot of most templates. */
export function returnLine(data: LabelData): string {
  return [data.returnName, data.returnAddress, data.returnPhone, data.returnGstin && `GSTIN ${data.returnGstin}`]
    .filter(Boolean)
    .join(' · ');
}

/**
 * How to set whatever ended up in the amount slot.
 *
 * A figure ("Rs. 1,248.00") wants the monospaced face at full size so it reads
 * across a warehouse. An instruction ("COLLECT ON DELIVERY", "DO NOT COLLECT
 * CASH") is a sentence: at the same size and face it is half again as wide as
 * the cell holding it, wraps to a second line, and pushes the label off the
 * bottom of the page. Every template asks here rather than deciding for itself.
 */
export function amountStyle(
  data: LabelData,
  figureSize: number,
): { size: number; mono: boolean; bold: boolean } {
  const isFigure = data.payAmount.startsWith('Rs.');
  return isFigure
    ? { size: figureSize, mono: true, bold: true }
    : { size: Math.min(figureSize * 0.6, 9), mono: false, bold: true };
}

/**
 * The payment bar — reversed out of black on every template that has one.
 *
 * A COD label states the amount to collect; a prepaid label states plainly that
 * there is nothing to collect. Leaving prepaid blank is how a rider ends up
 * asking a customer for money that was already paid.
 */
export function paymentBar(
  pen: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  data: LabelData,
  o: { fill?: string; labelSize?: number; amountSize?: number } = {},
): void {
  const fill = o.fill ?? '#000';
  const labelSize = o.labelSize ?? 12;
  const amountSize = o.amountSize ?? 17;
  pen.rect(x, y, w, h, { fill });

  const pad = 12;
  const mid = y + h / 2;

  const style = amountStyle(data, amountSize);
  const caption = data.isCod ? 'COLLECTABLE AMOUNT' : data.payShort;

  // The figure claims what it needs; the caption gets the rest. Splitting the
  // bar down the middle instead let "COLLECTABLE AMOUNT" run under the number
  // on the narrower templates — the one place on a label where two overlapping
  // strings could cost a rider real money.
  const amountW = Math.min(pen.widthOf(data.payAmount, style) + 4, w - pad * 2);
  const slot = w - amountW - pad * 3;

  /**
   * Side by side when the caption fits beside the figure, stacked when it does
   * not. A cell barely wider than the amount left the caption a couple of
   * pixels to wrap into, which set it one letter per line down the edge of the
   * bar.
   */
  if (slot < 56) {
    pen.text(caption, x + pad, y + h * 0.22, {
      size: Math.min(labelSize, 8),
      bold: true,
      tracking: 0.1,
      color: '#fff',
      width: w - pad * 2,
    });
    pen.text(data.payAmount, x + pad, y + h * 0.52, {
      ...style,
      color: '#fff',
      width: w - pad * 2,
      align: 'right',
    });
    return;
  }

  let captionSize = labelSize;
  while (captionSize > 6 && pen.widthOf(caption, { size: captionSize, bold: true, tracking: 0.12 }) > slot - 4) {
    captionSize -= 0.5;
  }

  pen.text(caption, x + pad, mid - captionSize * 0.6, {
    size: captionSize,
    bold: true,
    tracking: 0.12,
    color: '#fff',
    width: slot,
  });

  pen.text(data.payAmount, x + w - pad - amountW, mid - style.size * 0.6, {
    ...style,
    color: '#fff',
    width: amountW,
    align: 'right',
  });
}

/**
 * Where the optional footer blocks start, measured up from the bottom edge.
 *
 * Templates draw their fixed header downward and their footer upward, letting
 * the contents manifest take whatever is left. Switching a footer block off
 * therefore gives that space back to the manifest instead of leaving a gap.
 */
export function footerHeight(opts: LabelOptions, o: { badges?: number; ret?: number } = {}): number {
  return (opts.showBadges ? o.badges ?? 24 : 0) + (opts.showReturnAddress ? o.ret ?? 40 : 0);
}
