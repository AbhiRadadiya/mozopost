/**
 * Turning an order row into the values a template prints.
 *
 * Formatting happens once, here. A template places text and nothing else, so a
 * weight cannot come out with three decimals on one design and two on another,
 * and a date cannot read "11 Aug 2026" beside "2026-08-11" on the same batch.
 */
import { LabelData, LabelItem, LabelOptions } from './templates/types';

/** Rupee amounts, Indian grouping, no symbol — the templates print "Rs." */
const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * An AWB spaced into fours so a human can read it back over a phone.
 * Couriers format their own numbers differently, so this only groups digits and
 * leaves anything else — a prefix like "XB" — where it is.
 */
function groupAwb(awb: string): string {
  const trimmed = String(awb || '').trim();
  if (!trimmed) return 'NOT ASSIGNED';
  const match = trimmed.match(/^([A-Za-z]*)\s*([\d\s]+)$/);
  if (!match) return trimmed;
  const digits = match[2].replace(/\s/g, '');
  const grouped = digits.replace(/(.{4})/g, '$1 ').trim();
  return [match[1], grouped].filter(Boolean).join(' ');
}

export interface OrderRow {
  mozopost_order_id?: string | null;
  id?: string | null;
  awb_number?: string | null;
  courier_name?: string | null;
  created_at?: string | Date | null;
  billed_weight_kg?: string | number | null;
  dead_weight_kg?: string | number | null;
  payment_mode?: string | null;
  cod_amount?: string | number | null;
  declared_value?: string | number | null;
  num_pieces?: number | null;
  item_description?: string | null;
  consignee_name?: string | null;
  consignee_phone?: string | null;
  consignee_address1?: string | null;
  consignee_address2?: string | null;
  consignee_city?: string | null;
  consignee_state?: string | null;
  consignee_pincode?: string | null;
  warehouse_addr1?: string | null;
  warehouse_city?: string | null;
  warehouse_state?: string | null;
  warehouse_pincode?: string | null;
  warehouse_phone?: string | null;
}

export interface SellerRow {
  business_name?: string | null;
  gstin?: string | null;
  phone?: string | null;
  return_address?: string | null;
}

export interface SettingsRow {
  brand_name?: string | null;
  return_address?: string | null;
  show_brand_name?: boolean | null;
}

export interface ItemRow {
  name?: string | null;
  sku?: string | null;
  quantity?: number | null;
}

/**
 * The manifest.
 *
 * Line items exist for orders that came from a connected store; everything
 * placed by hand carries one free-text description and a piece count instead.
 * Both shapes end up as the same list so no template has to know the
 * difference.
 */
function buildItems(order: OrderRow, rows: ItemRow[]): LabelItem[] {
  if (rows.length) {
    return rows.map((r) => ({
      name: String(r.name || 'Item'),
      qty: Number(r.quantity) || 1,
      sku: r.sku ? String(r.sku) : undefined,
    }));
  }
  // Trimmed before the fallback: a description of nothing but spaces would
  // otherwise print as a blank contents line, which reads as a missing field
  // rather than as an unspecified one.
  const described = String(order.item_description ?? '').trim();
  return [{ name: described || 'Product', qty: Number(order.num_pieces) || 1 }];
}

/**
 * What goes in a template's amount slot.
 *
 * One rule for all eleven, so switching "Display order value" off cannot leave
 * the number showing on the two designs that inline their own payment block.
 * A COD parcel still says it is COD when the value is hidden — a rider who is
 * not told to collect will hand the parcel over for nothing.
 */
function payAmountText(isCod: boolean, amount: string, showOrderValue: boolean): string {
  if (!isCod) return 'DO NOT COLLECT CASH';
  return showOrderValue ? `Rs. ${amount}` : 'COLLECT ON DELIVERY';
}

export function buildLabelData(
  order: OrderRow,
  seller: SellerRow,
  settings: SettingsRow,
  itemRows: ItemRow[] = [],
  opts?: LabelOptions,
): LabelData {
  const created = order.created_at ? new Date(order.created_at) : new Date();
  const d = created.getDate();
  const m = created.getMonth();
  const yFull = created.getFullYear();

  const items = buildItems(order, itemRows);
  const unitCount = items.reduce((sum, i) => sum + i.qty, 0);

  const businessName = String(seller.business_name || 'MOZOPOST');
  /**
   * The custom brand name replaces the registered name when the seller set one
   * and did not switch it off.
   *
   * `!== false` rather than a plain truthiness test, matching every other
   * switch: a missing column means "not turned off", not "turned off". Reading
   * it the other way made the brand name depend on whether the caller happened
   * to select that column.
   */
  const brandName =
    settings.show_brand_name !== false && settings.brand_name
      ? String(settings.brand_name)
      : businessName;

  const city = String(order.consignee_city || '');
  const pincode = String(order.consignee_pincode || '');

  const isCod = String(order.payment_mode || '').toLowerCase() === 'cod';
  const codAmount = money.format(Number(order.cod_amount) || 0);

  /**
   * The delivery address, assembled once.
   *
   * With "Display Customer's Address" off the street lines drop out and the
   * town, state and pincode stay: the parcel still has to reach the right hub,
   * and a label with no locality at all is one the courier cannot sort, let
   * alone deliver.
   */
  /**
   * The second address line is dropped when it repeats the first.
   *
   * Plenty of orders arrive with both columns holding the same text — a store
   * integration filling line 2 from line 1, or a seller pasting the whole
   * address into both boxes. Printed as-is it doubles the address block, which
   * pushes the pincode down and can cost the label a line it needed.
   */
  const line1 = String(order.consignee_address1 || '').trim();
  const line2 = String(order.consignee_address2 || '').trim();
  const street = [line1, line2.toLowerCase() === line1.toLowerCase() ? '' : line2]
    .filter(Boolean)
    .join(', ');
  const locality = [city, order.consignee_state].filter(Boolean).join(', ');
  const showAddress = opts?.showCustomerAddress !== false;
  const toAddressFull = [showAddress ? street : '', locality].filter(Boolean).join(', ');

  return {
    courierName: String(order.courier_name || 'MOZOPOST'),
    // Couriers do not report a service level to us yet. Left blank rather than
    // guessed — "SURFACE" printed on an express consignment is a false claim on
    // a shipping document, and templates simply omit the token when it is empty.
    courierService: '',

    awb: String(order.awb_number || ''),
    awbGrouped: groupAwb(String(order.awb_number || '')),
    orderId: String(order.mozopost_order_id || order.id || '').toUpperCase(),

    date: `${pad2(d)} ${MONTHS[m]} ${yFull}`,
    dateNumeric: `${pad2(d)}.${pad2(m + 1)}.${yFull}`,
    dateShort: `${pad2(d)}.${pad2(m + 1)}.${String(yFull).slice(2)}`,

    weight: (Number(order.billed_weight_kg ?? order.dead_weight_kg ?? 0) || 0).toFixed(3),

    toName: String(order.consignee_name || ''),
    toAddressFull,
    toCity: city,
    toState: String(order.consignee_state || ''),
    toPincode: pincode,
    // Blank rather than absent, so a template that prints it unconditionally
    // renders nothing instead of the word "undefined".
    toPhone: opts?.showMobile === false ? '' : String(order.consignee_phone || ''),

    /**
     * Sortation.
     *
     * Couriers return their own route and sort codes; we do not store them yet,
     * so these carry the destination itself. The pincode is what an Indian
     * sorting hub routes on, which makes it the honest thing to print under
     * "Route" — an invented three-letter code could send a parcel to the wrong
     * hub if a scanner ever trusted it.
     */
    routeCode: pincode,
    sortCode: city.toUpperCase().slice(0, 12),

    isCod,
    codAmount,
    payLabel: isCod ? 'CASH ON DELIVERY' : 'PREPAID',
    payShort: isCod ? 'COD' : 'PREPAID',
    payAmount: payAmountText(isCod, codAmount, opts?.showOrderValue !== false),

    items,
    unitCount,
    skuCount: items.length,

    brandName,
    /**
     * The sender, as printed.
     *
     * This is the brand name, not the registered business name — the courier
     * lockup owns the header on every design, so "Return to …" is the only
     * place a seller's own name appears. Taking the business name here meant
     * "Use custom brand name" changed nothing anybody could see on ten of the
     * eleven templates.
     */
    returnName: brandName,
    returnAddress:
      String(settings.return_address || '') ||
      String(seller.return_address || '') ||
      [order.warehouse_addr1, order.warehouse_city, order.warehouse_state, order.warehouse_pincode]
        .filter(Boolean)
        .join(', ') ||
      'Not configured',
    returnPhone: String(order.warehouse_phone || seller.phone || ''),
    returnGstin: String(seller.gstin || ''),
  };
}

/**
 * The switches, read off a settings row with sane defaults for a missing one.
 *
 * Everything defaults to on: a seller who has never opened the settings screen
 * should get a complete label, not one quietly missing its return address.
 * `hide_product_name` is the one column stored inverted, because that is how
 * the checkbox reads on screen.
 */
export function buildLabelOptions(settings: Record<string, unknown>): LabelOptions {
  const on = (key: string): boolean => settings[key] !== false;
  return {
    showOrderValue: on('show_order_value'),
    showMobile: on('show_mobile'),
    showCustomerAddress: on('show_customer_address'),
    showReturnAddress: on('show_return_addr'),
    showProductName: settings.hide_product_name !== true,
    showQr: on('show_qr'),
    showRouting: on('show_routing'),
    showBadges: on('show_badges'),
  };
}
