/**
 * Reading an uploaded order sheet, in either layout we accept.
 *
 * Two files arrive in practice and both have to keep working:
 *
 *   mozopost  the current template — one header row, one row per order, and a
 *             Product Name column
 *   shopify   a store export — one header row, one row per *line item*, so a
 *             three-product order arrives as three rows carrying a share of the
 *             weight each
 *
 * The layout is detected from the headers rather than asked for, because a
 * seller uploading their store's export should not have to know which of the
 * two it is. Everything comes out as the same `ImportRow`, so the screen and
 * the upload payload never branch on format.
 */

/** The mozopost sheet groups its columns under a banner row above the headers. */
const MOZOPOST_BANNERS = ["pickup details", "buyer s details", "order details", "package details"];

/**
 * A header reduced to something comparable.
 *
 * Sheets carry decoration the eye ignores and a string comparison does not: a
 * leading `*` for mandatory, a trailing "(Optional)", a unit in brackets, and
 * inconsistent spacing around apostrophes. All of it is stripped so
 * "*Buyer's Mobile No." and "Buyers Mobile No" are the same key.
 */
export const canon = (header: unknown): string =>
  String(header ?? "")
    .toLowerCase()
    .replace(/\(optional\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export type ImportFormat = "mozopost" | "shopify";

export interface ImportItem {
  name: string;
  quantity: number;
  sku?: string;
  unitPrice: number;
}

/** One order, however many sheet rows it was spread across. */
export interface ImportRow {
  orderId: string;
  name: string;
  phone: string;
  email: string;
  address1: string;
  address2: string;
  city: string;
  state: string;
  pincode: string;
  weight: number;
  /** True when the sheet gave no usable weight and a default was assumed. */
  weightGuessed: boolean;
  length?: number;
  width?: number;
  height?: number;
  mode: "COD" | "Prepaid";
  /** Order value, in rupees. */
  total: number;
  items: ImportItem[];
  /** Total units across every line. */
  qty: number;
  /** Blocking — the row will not upload. */
  errors: string[];
  /** Non-blocking — says what was assumed so the seller can check it. */
  warnings: string[];
}

export interface ParseResult {
  format: ImportFormat;
  rows: ImportRow[];
  /** Set when the sheet could not be read at all. */
  error?: string;
}

/**
 * A number out of a spreadsheet cell.
 *
 * Exports routinely carry grouping commas and a currency symbol — "₹1,650.00" —
 * and `parseFloat` stops at the first comma, reading that as 1. On a COD row
 * this is the amount a rider is told to collect, so the formatting is stripped
 * rather than trusted.
 */
export function num(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  const cleaned = String(value ?? "").replace(/[^0-9.\-]/g, "");
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : NaN;
}

const text = (value: unknown): string => String(value ?? "").trim();

/** An Indian mobile, with the country code or a leading zero taken off. */
function cleanPhone(raw: unknown): string {
  let phone = text(raw).replace(/[^0-9]/g, "");
  if (phone.length === 12 && phone.startsWith("91")) phone = phone.slice(2);
  if (phone.length === 11 && phone.startsWith("0")) phone = phone.slice(1);
  return phone;
}

/**
 * Which layout this is, and which row the headers are on.
 *
 * The mozopost sheet puts a banner row above its headers, so its headers are on
 * the second row; a store export puts them on the first. Both are found by
 * looking for columns only that layout has, rather than by counting rows —
 * a sheet with an extra blank line at the top should still be read.
 */
export function detectFormat(grid: unknown[][]): { format: ImportFormat; headerRow: number } | null {
  for (let r = 0; r < Math.min(grid.length, 6); r++) {
    const keys = (grid[r] ?? []).map(canon);
    if (!keys.some(Boolean)) continue;

    // Mozopost: mandatory columns no store export has.
    if (keys.includes("order id") && keys.some((k) => k.startsWith("buyer s mobile"))) {
      return { format: "mozopost", headerRow: r };
    }
    // Shopify and similar: the shipping block is the giveaway.
    if (keys.includes("shipping name") || keys.includes("shipping zip") || keys.includes("shipping address1")) {
      return { format: "shopify", headerRow: r };
    }
    // A banner row means the headers are on the next one; keep looking.
    if (MOZOPOST_BANNERS.some((b) => keys.includes(b))) continue;
  }
  return null;
}

/** Row values keyed by canonical header. */
function toRecord(headers: string[], row: unknown[]): Record<string, unknown> {
  const record: Record<string, unknown> = {};
  headers.forEach((key, i) => {
    if (key) record[key] = row[i];
  });
  return record;
}

/** The first of these keys the row actually has. */
const pick = (record: Record<string, unknown>, ...keys: string[]): unknown => {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return value;
  }
  return "";
};

/** A weight the courier will accept, or a flag saying we guessed. */
function resolveWeight(raw: unknown): { weight: number; guessed: boolean } {
  const parsed = num(raw);
  return parsed > 0 ? { weight: parsed, guessed: false } : { weight: 0.5, guessed: true };
}

/**
 * Payment states that mean the money is already with the seller.
 *
 * Only "paid" used to count, so a store export marked `refunded` or `voided`
 * became a COD order for the full amount — a rider asking a customer for money
 * that had already been returned to them.
 */
const SETTLED = ["paid", "partially_paid", "refunded", "partially_refunded", "voided", "prepaid"];

function readMozopostRow(record: Record<string, unknown>): ImportRow {
  const errors: string[] = [];
  const warnings: string[] = [];

  const first = text(pick(record, "buyer s first name"));
  const last = text(pick(record, "buyer s last name"));
  const quantity = Math.max(1, Math.floor(num(pick(record, "product quantity"))) || 1);
  const unitPrice = num(pick(record, "per unit price in inr inclusive of tax")) || 0;
  const productName = text(pick(record, "product name"));
  const sku = text(pick(record, "master sku"));

  const modeRaw = text(pick(record, "payment method cod prepaid")).toLowerCase();
  const mode: "COD" | "Prepaid" = modeRaw === "prepaid" ? "Prepaid" : "COD";
  if (modeRaw && modeRaw !== "cod" && modeRaw !== "prepaid") {
    errors.push(`Payment Method must be COD or Prepaid, not "${text(pick(record, "payment method cod prepaid"))}"`);
  }

  /**
   * Partial COD is refused rather than approximated.
   *
   * The order carries one amount to collect, with nowhere to record that part
   * of it was already paid. Guessing the remainder would put a number on a
   * label that nothing else in the system agrees with, so the row is rejected
   * and the seller told why.
   */
  const partial = text(pick(record, "partial cod yes no")).toLowerCase();
  if (partial === "yes" || partial === "y" || partial === "true") {
    errors.push("Partial COD is not supported — please create this order manually");
  }

  const { weight, guessed } = resolveWeight(pick(record, "weight of shipment kg"));
  const length = num(pick(record, "length cm"));
  const width = num(pick(record, "breadth cm", "width cm"));
  const height = num(pick(record, "height cm"));

  return {
    orderId: text(pick(record, "order id")),
    name: [first, last].filter(Boolean).join(" "),
    phone: cleanPhone(pick(record, "buyer s mobile no")),
    email: text(pick(record, "email")),
    // Landmark, country and the billing block are read from the sheet but not
    // stored: the orders table has no column for them yet.
    address1: text(pick(record, "shipping complete address")),
    address2: "",
    city: text(pick(record, "shipping address city")),
    state: text(pick(record, "shipping address state")),
    pincode: text(pick(record, "shipping address pincode")).replace(/\s+/g, ""),
    weight,
    weightGuessed: guessed,
    length: length > 0 ? length : undefined,
    width: width > 0 ? width : undefined,
    height: height > 0 ? height : undefined,
    mode,
    total: unitPrice * quantity,
    items: productName ? [{ name: productName, quantity, sku: sku || undefined, unitPrice }] : [],
    qty: quantity,
    errors,
    warnings,
  };
}

function readShopifyRow(record: Record<string, unknown>): ImportRow {
  const quantity = Math.max(1, Math.floor(num(pick(record, "lineitem quantity", "quantity", "qty"))) || 1);
  const productName = text(pick(record, "lineitem name", "product name", "item name", "product"));
  const finStatus = text(pick(record, "financial status", "payment mode")).toLowerCase();
  const { weight, guessed } = resolveWeight(pick(record, "weight"));

  return {
    orderId: text(pick(record, "name", "order name", "order id", "order reference")),
    name: text(pick(record, "shipping name", "billing name", "customer name")),
    phone: cleanPhone(pick(record, "shipping phone", "phone", "billing phone")),
    email: text(pick(record, "email")),
    address1: text(pick(record, "shipping address1", "shipping street")),
    address2: text(pick(record, "shipping address2")),
    city: text(pick(record, "shipping city")),
    state: text(pick(record, "shipping province", "shipping state")),
    pincode: text(pick(record, "shipping zip", "shipping pincode")).replace(/\s+/g, ""),
    weight,
    weightGuessed: guessed,
    mode: SETTLED.includes(finStatus) ? "Prepaid" : "COD",
    total: num(pick(record, "total", "subtotal", "lineitem price")) || 0,
    items: productName ? [{ name: productName, quantity, unitPrice: 0 }] : [],
    qty: quantity,
    errors: [],
    warnings: [],
  };
}

/**
 * Folds the rows of one order together.
 *
 * How the weight combines depends on the layout, and getting it wrong is a
 * billing error either way. A store export repeats the order across one row per
 * line item and splits the weight between them, so those add up. The mozopost
 * sheet states the weight of the whole shipment on every row of that order, so
 * those must not — summing a repeated figure would bill a 0.5 kg parcel as
 * 1.5 kg.
 */
function merge(into: ImportRow, next: ImportRow, format: ImportFormat): void {
  into.weight = format === "shopify" ? into.weight + next.weight : Math.max(into.weight, next.weight);
  into.weightGuessed = into.weightGuessed && next.weightGuessed;
  into.items.push(...next.items);
  into.qty += next.qty;
  if (format === "mozopost") into.total += next.total;
  into.errors.push(...next.errors.filter((e) => !into.errors.includes(e)));
}

/** Rules every row has to pass whichever sheet it came from. */
function validate(row: ImportRow): void {
  if (!row.orderId) row.errors.push("Missing Order Id");
  if (row.orderId.length > 30) row.errors.push("Order Id is longer than 30 characters");
  if (!row.name || row.name.length < 2) row.errors.push("Invalid Name");
  if (!/^[6-9]\d{9}$/.test(row.phone)) row.errors.push("Invalid Phone — must be 10 digits starting 6-9");
  if (!row.address1 || row.address1.length < 5) row.errors.push("Invalid Address");
  if (!row.city) row.errors.push("Missing City");
  if (!row.state) row.errors.push("Missing State");
  if (!/^\d{6}$/.test(row.pincode)) row.errors.push("Invalid Pincode");
  if (row.weight > 30) row.errors.push("Weight is over the 30 kg limit");

  if (row.weightGuessed) row.warnings.push("Weight missing — assumed 0.5 kg");
  if (row.mode === "COD" && !(row.total > 0)) row.warnings.push("COD amount is 0");
  if (!row.items.length) row.warnings.push("No product name — label will print “Product”");
}

/**
 * Reads a sheet into orders.
 *
 * `grid` is the raw cell grid, not objects: the mozopost layout has a banner
 * row above its headers, which a keyed read would mistake for the header row
 * and turn every column name into "__EMPTY_4".
 */
export function parseSheet(grid: unknown[][]): ParseResult {
  const found = detectFormat(grid);
  if (!found) {
    return {
      format: "mozopost",
      rows: [],
      error:
        "Could not recognise the columns in that file. Please download the sample sheet and use its headings.",
    };
  }

  const { format, headerRow } = found;
  const headers = (grid[headerRow] ?? []).map(canon);
  const read = format === "mozopost" ? readMozopostRow : readShopifyRow;

  const byOrder = new Map<string, ImportRow>();
  const anonymous: ImportRow[] = [];

  for (let r = headerRow + 1; r < grid.length; r++) {
    const cells = grid[r] ?? [];
    const filled = cells.filter((cell) => String(cell ?? "").trim()).length;

    /**
     * Notes are not orders.
     *
     * The sheet carries an instructions block below the data — "1. Mentioned
     * data sample is just for reference…" — written across the first column
     * with the rest of the row empty. Read as orders those became seven failed
     * rows on every upload, each complaining that the instruction text was not
     * a valid pincode.
     *
     * An order needs an id, a phone, an address, a pincode, a town and a state
     * to be worth uploading, so three filled cells is well below anything real
     * while still leaving a half-filled row visible for the seller to correct.
     */
    if (filled < 3) continue;

    const row = read(toRecord(headers, cells));
    // Rows with no reference cannot be folded together — two blank ids are not
    // the same order — so each stands alone and fails validation on its own.
    if (!row.orderId) {
      anonymous.push(row);
      continue;
    }
    const existing = byOrder.get(row.orderId);
    if (existing) merge(existing, row, format);
    else byOrder.set(row.orderId, row);
  }

  const rows = [...byOrder.values(), ...anonymous];
  for (const row of rows) validate(row);
  return { format, rows };
}

/** The payload the bulk-upload endpoint expects for one order. */
export interface OrderDto {
  order_reference: string;
  payment_mode: "COD" | "Prepaid";
  cod_amount: number;
  declared_value: number;
  warehouse_id: string;
  customer: { name: string; phone: string; email: string };
  shipping_address: {
    address_line_1: string;
    address_line_2: string;
    city: string;
    state: string;
    postal_code: string;
  };
  package: { weight: number; length?: number; width?: number; height?: number };
  notes?: string;
  num_pieces: number;
  items?: { name: string; quantity: number }[];
}

/**
 * A parsed row as the upload endpoint wants it.
 *
 * Kept beside the parser rather than in the screen so the shape the API is
 * actually sent is the shape that gets tested — a payload assembled inside a
 * component can only be checked by hand, which is how a field ends up quietly
 * dropped between the sheet and the database.
 */
export function toDto(row: ImportRow, warehouseId: string): OrderDto {
  const contents = row.items
    .map((item) => (item.quantity > 1 ? `${item.name} x${item.quantity}` : item.name))
    .join(", ")
    .substring(0, 500);

  return {
    order_reference: row.orderId,
    payment_mode: row.mode,
    cod_amount: row.mode === "COD" ? row.total : 0,
    // Never zero: a parcel with no declared value is one no courier will insure
    // and some will refuse outright.
    declared_value: row.total || 1,
    warehouse_id: warehouseId,
    customer: { name: row.name, phone: row.phone, email: row.email },
    shipping_address: {
      address_line_1: row.address1,
      address_line_2: row.address2,
      city: row.city,
      state: row.state,
      postal_code: row.pincode,
    },
    package: {
      weight: row.weight,
      ...(row.length ? { length: row.length } : {}),
      ...(row.width ? { width: row.width } : {}),
      ...(row.height ? { height: row.height } : {}),
    },
    notes: contents || undefined,
    num_pieces: row.qty > 0 ? row.qty : 1,
    items: row.items.length
      ? row.items.map((item) => ({ name: item.name.substring(0, 500), quantity: item.quantity }))
      : undefined,
  };
}

/** One rejected order, as the upload endpoint reported it. */
export interface RejectedRow {
  reason: string;
  orderId: string;
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  mode: "COD" | "Prepaid";
  cod: number;
  weight: number;
  items: ImportItem[];
  qty: number;
}

/**
 * The failed-rows sheet, in the layout the seller uploaded.
 *
 * They correct this file and upload it again, so a mozopost sheet handed back
 * with store-export headings would fail on the second attempt for a reason
 * that has nothing to do with what they fixed. The reason goes in the first
 * column, where it is read before anything else.
 */
export function failedSheet(format: ImportFormat, rows: RejectedRow[]): { header: string[]; body: unknown[][] } {
  if (format === "mozopost") {
    return {
      header: [
        "Reason", "*Order Id", "*Buyer's Mobile No.", "*Buyer's First Name",
        "*Shipping Complete Address", "*Shipping Address Pincode", "*Shipping Address City",
        "*Shipping Address State", "*Product Name", "*Product Quantity",
        "*Payment Method (COD/Prepaid)", "*Weight Of Shipment (kg)",
      ],
      body: rows.map((r) => [
        r.reason, r.orderId, r.phone, r.name, r.address, r.pincode, r.city, r.state,
        r.items.map((i) => i.name).join(", "), r.qty, r.mode, r.weight,
      ]),
    };
  }
  return {
    header: [
      "Reason", "Name", "Shipping Name", "Shipping Phone", "Shipping Address1",
      "Shipping City", "Shipping Province", "Shipping Zip", "Financial Status", "Total", "Weight",
    ],
    body: rows.map((r) => [
      r.reason, r.orderId, r.name, r.phone, r.address, r.city, r.state, r.pincode,
      r.mode === "COD" ? "pending" : "paid", r.cod, r.weight,
    ]),
  };
}
