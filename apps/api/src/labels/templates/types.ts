/**
 * Everything a label template is allowed to know.
 *
 * The eleven templates differ only in how they arrange these values, never in
 * where they come from — so a template can be swapped without touching a single
 * query, and a new field is added once here rather than eleven times.
 *
 * Values arrive pre-formatted. A template places text; it does not decide how a
 * date reads or how many decimals a weight carries, because two templates
 * making that call separately is how the same shipment ends up printed two
 * different ways.
 */

/** One line of the contents manifest. */
export interface LabelItem {
  name: string;
  qty: number;
  sku?: string;
}

export interface LabelData {
  /** "Delhivery" — falls back to a neutral mark when no courier is assigned. */
  courierName: string;
  /** "Surface", "Express" — blank when the courier reports no service level. */
  courierService: string;

  /** Raw AWB, what the barcode and QR encode. */
  awb: string;
  /** The same AWB spaced for reading: "8912 3456 7890 12". */
  awbGrouped: string;

  orderId: string;

  /** "11 Aug 2026" */
  date: string;
  /** "11.08.2026" */
  dateNumeric: string;
  /** "11.08.26" */
  dateShort: string;

  /** "1.240" — kilograms, always three decimals. */
  weight: string;

  toName: string;
  /**
   * The delivery address as one string, already masked if the seller switched
   * "Display Customer's Address" off. Templates print what they are given
   * rather than re-deciding — a switch honoured by nine layouts and forgotten
   * by two is worse than no switch at all.
   */
  toAddressFull: string;
  toCity: string;
  toState: string;
  toPincode: string;
  /** Blank when "Display Customer's Mobile Number" is off. */
  toPhone: string;

  /**
   * Sortation hints.
   *
   * Couriers return their own route and sort codes, which we do not yet store.
   * Until then these are derived from the destination itself — real data a
   * human can sort by, rather than an invented code that could misroute a
   * parcel if a hub scanned it.
   */
  routeCode: string;
  sortCode: string;

  isCod: boolean;
  /** "1,248.00" — grouped, two decimals, no symbol. */
  codAmount: string;
  /** "CASH ON DELIVERY" or "PREPAID" — the payment state, always printed. */
  payLabel: string;
  /** The same thing where a template has no room: "COD" or "PREPAID". */
  payShort: string;
  /**
   * What goes in the amount slot: "Rs. 1,248.00", or the plain instruction when
   * there is nothing to collect, or empty when the seller chose not to print
   * order value at all.
   */
  payAmount: string;

  items: LabelItem[];
  unitCount: number;
  skuCount: number;

  /** What prints as the sender: the custom brand name, or the business name. */
  brandName: string;
  returnName: string;
  returnAddress: string;
  returnPhone: string;
  returnGstin: string;
}

/**
 * Blocks the seller can switch off.
 *
 * Every one of these is read by both the preview and the generator. A switch
 * that nothing honours is worse than no switch at all — the old screen had
 * three, and sellers turning them off changed nothing on the label.
 */
export interface LabelOptions {
  /** "Display order value in COD and Prepaid label" */
  showOrderValue: boolean;
  /** "Display Customer's Mobile Number in Label" */
  showMobile: boolean;
  /** "Display Customer's Address in Label" */
  showCustomerAddress: boolean;
  /** "Display Shipper Address" — the return / pickup block */
  showReturnAddress: boolean;
  /** "Hide Product Name in Label", stored inverted so the column reads true=show */
  showProductName: boolean;
  /** "Display QR code" */
  showQr: boolean;
  /** "Display routing / sort codes" */
  showRouting: boolean;
  /** "Display seller badges" */
  showBadges: boolean;
}

export type LabelPaper = '4x6' | '4x4' | 'A4';

/**
 * Paper sizes in PDF points, and the pixel canvas each template is drawn
 * against.
 *
 * Templates are authored in pixels — a 4x6in label is 400x600px, i.e. 100px to
 * the inch — and scaled to points at draw time. Keeping one number per paper
 * means the preview markup and the PDF drawing code use identical coordinates,
 * so they cannot drift apart the way two hand-built layouts do.
 */
export const PAPER: Record<LabelPaper, { w: number; h: number; px: number; pyh: number; scale: number; label: string }> = {
  // 4 x 6 in → 288 x 432 pt, drawn on 400 x 600 px
  '4x6': { w: 288, h: 432, px: 400, pyh: 600, scale: 0.72, label: '4 × 6 in' },
  // 4 x 4 in → 288 x 288 pt, drawn on 400 x 400 px
  '4x4': { w: 288, h: 288, px: 400, pyh: 400, scale: 0.72, label: '4 × 4 in' },
  // A4 → 595.28 x 841.89 pt, drawn on 640 x 905 px
  'A4': { w: 595.28, h: 841.89, px: 640, pyh: 905, scale: 0.9302, label: 'A4 sheet' },
};

export interface TemplateDef {
  id: number;
  name: string;
  desc: string;
  paper: LabelPaper;
  /** True where the design relies on colour and will look flat on a thermal printer. */
  colour?: boolean;
}

/**
 * The eleven templates, numbered as they appear on the settings screen.
 *
 * Order and numbering are part of the contract: `label_settings.template_id`
 * holds one of these ids, so renumbering would silently repoint every seller at
 * a different design.
 */
export const TEMPLATES: TemplateDef[] = [
  { id: 1,  paper: '4x6', name: 'Carrier spine',      desc: 'Courier name runs up the left edge, freeing the full width for content' },
  { id: 2,  paper: '4x6', name: 'Waybill form',       desc: 'Every field boxed and captioned, like a carrier manifest' },
  { id: 3,  paper: '4x6', name: 'Rules only',         desc: 'No boxes, no fills — hierarchy carried by type size and hairlines' },
  { id: 4,  paper: '4x6', name: 'Edge scan',          desc: 'Both barcodes rotated onto the right margin, address gets full width' },
  { id: 5,  paper: '4x6', name: 'Tear-off copy',      desc: 'Perforated seller stub at the base — keep it, stick the rest' },
  { id: 6,  paper: '4x6', name: 'Classic thermal',    desc: 'Black only, every field in its own ruled cell' },
  { id: 7,  paper: '4x6', name: 'Brand band',         desc: 'Colour header and rounded blocks — needs a colour printer', colour: true },
  { id: 8,  paper: '4x4', name: 'Compact',            desc: 'Everything at maximum density on a smaller label' },
  { id: 9,  paper: '4x6', name: 'Airy, seller-forward', desc: 'Generous spacing, badges get real space — needs a colour printer', colour: true },
  { id: 10, paper: 'A4',  name: 'A4 sheet',           desc: 'Office printer — 2 or 4 labels per sheet with cut lines' },
  { id: 11, paper: '4x6', name: 'Scan-first',         desc: 'Barcode owns the top third, generic courier lockup' },
];

export const templateById = (id: unknown): TemplateDef =>
  TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];

/** Templates drawn for a given paper — what the settings screen offers. */
export const templatesForPaper = (paper: LabelPaper): TemplateDef[] =>
  TEMPLATES.filter((t) => t.paper === paper);

/**
 * The four badges printed under the seller's name.
 *
 * Vector, not uploaded images: they print crisply at any size, cost no storage,
 * need no per-seller upload, and cannot be a broken file on the one batch that
 * mattered. Paths are 24x24 viewBox, shared by the preview and the PDF so both
 * draw exactly the same mark.
 */
export interface BadgeDef {
  key: string;
  label: string;
  /** SVG path data on a 24x24 viewBox, stroked (not filled). */
  path: string;
}

export const BADGES: BadgeDef[] = [
  {
    key: 'eco',
    label: 'Eco-friendly',
    path: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12',
  },
  {
    key: 'cruelty_free',
    label: 'Cruelty-free',
    path: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z',
  },
  {
    key: 'fragile',
    label: 'Fragile',
    path: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z M12 9v4 M12 17h.01',
  },
  {
    key: 'made_in_india',
    label: 'Made in India',
    path: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z M4 22v-7',
  },
];
