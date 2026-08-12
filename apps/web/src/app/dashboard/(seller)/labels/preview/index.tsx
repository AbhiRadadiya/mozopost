"use client";

/**
 * Picking a preview for a template id.
 *
 * The ids, names and paper sizes come from the API — `GET /labels/settings`
 * returns the same list the generator draws from — so the screen cannot offer a
 * template the printer has never heard of. This file only maps an id to the
 * component that draws it.
 */

import { PreviewOptions, PreviewProps, sampleData } from "./shared";
import { CarrierSpine, ClassicThermal, EdgeScan, RulesOnly, TearOff, WaybillForm } from "./designs-a";
import { A4Sheet, Airy, BrandBand, Compact, ScanFirst } from "./designs-b";

export type { PreviewData, PreviewOptions } from "./shared";
export { sampleData } from "./shared";

export type LabelPaper = "4x6" | "4x4" | "A4";

/** What the API sends back alongside the settings row. */
export interface TemplateDef {
  id: number;
  name: string;
  desc: string;
  paper: LabelPaper;
  colour?: boolean;
}

/** The pixel canvas each paper is drawn on, matching the generator. */
export const CANVAS: Record<LabelPaper, { w: number; h: number; label: string }> = {
  "4x6": { w: 400, h: 600, label: "4 × 6 in" },
  "4x4": { w: 400, h: 400, label: "4 × 4 in" },
  A4: { w: 640, h: 905, label: "A4 sheet" },
};

const BY_ID: Record<number, (p: PreviewProps) => JSX.Element> = {
  1: CarrierSpine,
  2: WaybillForm,
  3: RulesOnly,
  4: EdgeScan,
  5: TearOff,
  6: ClassicThermal,
  7: BrandBand,
  8: Compact,
  9: Airy,
  10: A4Sheet,
  11: ScanFirst,
};

/**
 * A template at its natural size, ready to be scaled by the caller.
 *
 * Returns null for an id with no preview rather than falling back to a
 * different design — showing template 3 under template 8's name is exactly the
 * confusion this rebuild set out to remove.
 */
export function LabelPreview({
  templateId,
  senderName,
  returnAddress,
  opts,
}: {
  templateId: number;
  /** Already resolved: custom brand name, or the registered business name. */
  senderName: string;
  returnAddress: string;
  opts: PreviewOptions;
}): JSX.Element | null {
  const Design = BY_ID[templateId];
  if (!Design) return null;
  return <Design data={sampleData(senderName, returnAddress, opts)} opts={opts} />;
}
