/**
 * Slab-based freight maths, shared by the booking engine and every
 * rate-preview surface (Super Admin, Master Admin, Seller, KYC).
 *
 * Rule (confirmed with product):
 *   - Pick the SMALLEST configured slab that is >= billed weight.
 *     2.3 kg with slabs 1 / 2 / 2.5 / 5  →  2.5 kg slab, charged as-is.
 *   - If the weight exceeds every configured slab, fall back to the LARGEST
 *     slab and add `addl_rate` for each additional 0.50 kg block.
 *   - `addl_rate` is therefore only ever used above the largest slab.
 */

/** Additional freight is charged per this many kg above the largest slab. */
export const ADDL_BLOCK_KG = 0.5;

/** A single rate row as stored in base_rates / global_rates / seller_rates. */
export interface RateRow {
  weight_slab_kg: string | number;
  fwd_rate: string | number;
  addl_rate: string | number;
  cod_charge_fixed: string | number;
  cod_charge_pct: string | number;
}

export interface SlabQuote {
  /** The slab that was matched, in kg. */
  slabKg: number;
  /** Freight before COD charges. */
  freight: number;
  /** 0.50 kg blocks charged above the largest slab (0 for a normal match). */
  extraBlocks: number;
  /** True when the weight exceeded every configured slab. */
  overflowed: boolean;
  codChargeFixed: number;
  codChargePct: number;
}

const num = (v: string | number | null | undefined): number =>
  typeof v === 'number' ? v : parseFloat(v ?? '0') || 0;

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Ascending by slab weight. Returns a new array — input is not mutated. */
export function sortSlabs<T extends RateRow>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => num(a.weight_slab_kg) - num(b.weight_slab_kg));
}

/**
 * Prices `weightKg` against a courier's configured slabs.
 * Returns null when the courier has no usable slab rows.
 */
export function quoteFromSlabs(rows: readonly RateRow[], weightKg: number): SlabQuote | null {
  const slabs = sortSlabs(rows);
  if (!slabs.length) return null;

  const weight = Math.max(0, num(weightKg));

  const matched = slabs.find((r) => num(r.weight_slab_kg) >= weight);
  if (matched) {
    return {
      slabKg: num(matched.weight_slab_kg),
      freight: round2(num(matched.fwd_rate)),
      extraBlocks: 0,
      overflowed: false,
      codChargeFixed: num(matched.cod_charge_fixed),
      codChargePct: num(matched.cod_charge_pct),
    };
  }

  // Heavier than every slab — largest slab + per-0.50 kg increments.
  const largest = slabs[slabs.length - 1];
  const slabKg = num(largest.weight_slab_kg);
  const extraBlocks = Math.ceil((weight - slabKg) / ADDL_BLOCK_KG);

  return {
    slabKg,
    freight: round2(num(largest.fwd_rate) + extraBlocks * num(largest.addl_rate)),
    extraBlocks,
    overflowed: true,
    codChargeFixed: num(largest.cod_charge_fixed),
    codChargePct: num(largest.cod_charge_pct),
  };
}

/**
 * COD handling fee for a quote. Prepaid orders are always 0.
 * Charge is "whichever is higher" — flat fee or a % of the COD amount.
 */
export function codChargeFor(
  quote: Pick<SlabQuote, 'codChargeFixed' | 'codChargePct'>,
  paymentMode: 'prepaid' | 'cod',
  codAmount: number,
): number {
  if (paymentMode !== 'cod') return 0;
  const pctPart = (num(codAmount) * quote.codChargePct) / 100;
  return round2(Math.max(quote.codChargeFixed, pctPart));
}

/** Adds GST on top of an amount. `gstPct` of 18 → +18%. */
export function withGst(amount: number, gstPct: number): number {
  return round2(num(amount) * (1 + num(gstPct) / 100));
}
