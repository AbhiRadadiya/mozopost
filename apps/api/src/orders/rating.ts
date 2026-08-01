import { query, queryOne } from '../db/pool';
import { CourierFactory } from '../couriers/core/CourierFactory';
import { quoteFromSlabs, codChargeFor, splitGst } from '../rates/pricing';
import { effectiveRates, slabsForCourier, gstPercent } from '../rates/repository';

export interface RateInput {
  courierId: string;
  sellerId: string;
  weightKg: number;
  paymentMode: 'prepaid' | 'cod';
  codAmount: number;
}

export interface RateResult {
  courierId: string;
  courierName: string;
  courierCode: string;
  /** Freight for the matched slab (before COD charges). */
  baseFreight: number;
  codCharge: number;
  /** Platform margin: what the seller pays minus the base (cost) rate. */
  marginApplied: number;
  totalFreight: number;
  /** GST percentage the inclusive rate already carries (from global_settings). */
  gstPct: number;
  /** The tax sitting inside `totalFreight` — reported on the invoice, never added. */
  gstAmount: number;
  /** `totalFreight` minus the tax it already contains. */
  taxableValue: number;
  /**
   * Final amount deducted from the seller wallet. Rates are entered GST-inclusive,
   * so this equals `totalFreight` — the field is kept because the wallet debit,
   * refunds and `orders.total_freight_with_gst` are all wired to it.
   */
  totalFreightWithGst: number;
  /** Which slab priced this shipment, and where the rate came from. */
  slabKg: number;
  rateSource: 'seller' | 'global';
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Prices one courier for one shipment.
 *
 * Rate resolution: the seller's own `seller_rates` (set during KYC) win;
 * otherwise the platform `global_rates` apply. `base_rates` is never charged —
 * it is the floor used to compute margin and to validate seller rates.
 *
 * Returns null when the courier is inactive or has no configured slabs.
 */
export async function calculateRate(input: RateInput): Promise<RateResult | null> {
  const courier = await queryOne<{ id: string; name: string; code: string }>(
    `SELECT id, name, code FROM couriers WHERE id = $1 AND status = 'active'`,
    [input.courierId],
  );
  if (!courier) return null;

  const { source, slabs } = await effectiveRates(input.sellerId, input.courierId);
  const quote = quoteFromSlabs(slabs, input.weightKg);
  if (!quote) return null;

  const codCharge = codChargeFor(quote, input.paymentMode, input.codAmount);

  // Margin = seller price − our cost, priced on the same weight.
  const baseSlabs = await slabsForCourier('base', input.courierId);
  const baseQuote = quoteFromSlabs(baseSlabs, input.weightKg);
  const marginApplied = baseQuote ? round2(quote.freight - baseQuote.freight) : 0;

  // Rates are configured GST-INCLUSIVE: what Super Admin types is what the
  // seller is shown and what leaves their wallet. Nothing is added on top —
  // the tax is only split back out so invoices can report it.
  const gst = await gstPercent();
  const payable = round2(quote.freight + codCharge);
  const { taxable, tax } = splitGst(payable, gst);

  return {
    courierId: courier.id,
    courierName: courier.name,
    courierCode: courier.code,
    baseFreight: quote.freight,
    codCharge,
    marginApplied,
    totalFreight: payable,
    gstPct: gst,
    gstAmount: tax,
    taxableValue: taxable,
    totalFreightWithGst: payable,
    slabKg: quote.slabKg,
    rateSource: source,
  };
}

/** Picks the highest-priority serviceable courier for this seller + destination. */
export async function autoAllocateCourier(
  sellerId: string,
  originPincode: string,
  destPincode: string,
  weightKg: number,
  paymentMode: 'prepaid' | 'cod',
  codAmount: number,
): Promise<RateResult | null> {
  const enabledCouriers = await query<{ courier_id: string; priority: number; code: string }>(
    `SELECT mca.courier_id, mca.priority, c.code FROM merchant_courier_access mca
      JOIN couriers c ON c.id = mca.courier_id
     WHERE mca.seller_id = $1 AND mca.is_enabled = true AND c.status = 'active'`,
    [sellerId],
  );
  if (!enabledCouriers.length) return null;

  const courierPriorityMap = new Map(enabledCouriers.map((c) => [c.courier_id, c.priority || 0]));

  const serviceableResults = await Promise.all(
    enabledCouriers.map(async (c) => {
      try {
        const provider = CourierFactory.getProvider(c.code);
        const res = await provider.checkServiceability({
          pickup_pincode: originPincode,
          delivery_pincode: destPincode,
          payment_mode: paymentMode === 'cod' ? 'COD' : 'PREPAID',
          weight: weightKg * 1000,
        });
        return res.is_serviceable ? c.courier_id : null;
      } catch (err: unknown) {
        console.error(
          `[auto-allocate] serviceability failed for ${c.code}:`,
          err instanceof Error ? err.message : err,
        );
        return null;
      }
    }),
  );

  const serviceableCourierIds = serviceableResults.filter((id): id is string => Boolean(id));
  if (!serviceableCourierIds.length) return null;

  const rates: (RateResult & { priority: number })[] = [];
  for (const cid of serviceableCourierIds) {
    const rate = await calculateRate({
      courierId: cid,
      sellerId,
      weightKg,
      paymentMode,
      codAmount,
    });
    if (rate) rates.push({ ...rate, priority: courierPriorityMap.get(cid) ?? 0 });
  }
  if (!rates.length) return null;

  // Lowest priority number wins; cheapest breaks a tie.
  rates.sort((a, b) =>
    b.priority !== a.priority ? a.priority - b.priority : a.totalFreight - b.totalFreight,
  );
  return rates[0];
}
