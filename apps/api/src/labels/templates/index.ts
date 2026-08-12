/**
 * Picking a template and drawing it.
 *
 * One place decides which of the eleven draw functions runs, so the generator
 * never grows a chain of `if (templateId === n)` branches — the shape that let
 * the last version ship four templates the PDF had no implementation for, which
 * silently fell through to a fallback that looked nothing like the preview.
 *
 * A template id with no draw function is a programming error, not a runtime
 * possibility: the settings route rejects anything outside 1–11 and the column
 * carries a CHECK constraint saying the same.
 */
import { Pen } from './pen';
import { Assets } from './blocks';
import { LabelData, LabelOptions, PAPER, templateById } from './types';

import { drawCarrierSpine } from './t01-carrier-spine';
import { drawWaybillForm } from './t02-waybill-form';
import { drawRulesOnly } from './t03-rules-only';
import { drawEdgeScan } from './t04-edge-scan';
import { drawTearOff } from './t05-tear-off';
import { drawClassicThermal } from './t06-classic-thermal';
import { drawBrandBand } from './t07-brand-band';
import { drawCompact } from './t08-compact';
import { drawAiry } from './t09-airy';
import { drawScanFirst } from './t11-scan-first';

export * from './types';
export { Pen } from './pen';
export type { Assets } from './blocks';
export { drawA4Sheet } from './t10-a4-sheet';
export type { SheetEntry } from './t10-a4-sheet';

type DrawFn = (
  pen: Pen,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
  W: number,
  H: number,
) => void;

/**
 * Template 10 is absent on purpose: it lays out several shipments on one sheet,
 * so it takes a list rather than a single label and is called directly by the
 * generator.
 */
const SINGLE: Record<number, DrawFn> = {
  1: drawCarrierSpine,
  2: drawWaybillForm,
  3: drawRulesOnly,
  4: drawEdgeScan,
  5: drawTearOff,
  6: drawClassicThermal,
  7: drawBrandBand,
  8: drawCompact,
  9: drawAiry,
  11: drawScanFirst,
};

export const isSheetTemplate = (templateId: number): boolean => templateId === 10;

/** Draws one label onto the current page. */
export function drawLabel(
  pen: Pen,
  templateId: number,
  data: LabelData,
  opts: LabelOptions,
  assets: Assets,
): void {
  const def = templateById(templateId);
  const paper = PAPER[def.paper];
  const draw = SINGLE[def.id] ?? SINGLE[1];
  draw(pen, data, opts, assets, paper.px, paper.pyh);
}
