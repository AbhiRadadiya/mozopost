/**
 * Data access for the three rate tiers.
 *
 *   base_rates    floor / cost price   — a seller rate may never go below this
 *   global_rates  default sell price   — what a seller without an override pays
 *   seller_rates  per-seller override  — written by the KYC "Onboard & Approve"
 *
 * All three share an identical column shape, so one row type serves all.
 */
import { query, queryOne } from '../db/pool';
import { RateRow } from './pricing';

export type RateTier = 'base' | 'global';

export const RATE_TABLE: Record<RateTier, string> = {
  base: 'base_rates',
  global: 'global_rates',
};

export interface RateRecord extends RateRow {
  id: string;
  courier_id: string;
  weight_slab_kg: string;
  fwd_rate: string;
  addl_rate: string;
  cod_charge_fixed: string;
  cod_charge_pct: string;
  is_active: boolean;
  courier_name?: string;
  courier_code?: string;
}

/** Every row of a tier, newest courier first, slabs ascending. */
export async function listTier(tier: RateTier): Promise<RateRecord[]> {
  return query<RateRecord>(
    `SELECT r.*, c.name AS courier_name, c.code AS courier_code
       FROM ${RATE_TABLE[tier]} r
       JOIN couriers c ON c.id = r.courier_id
      ORDER BY c.name ASC, r.weight_slab_kg ASC`,
  );
}

/** All slabs a courier has in a tier (ascending). */
export async function slabsForCourier(tier: RateTier, courierId: string): Promise<RateRecord[]> {
  return query<RateRecord>(
    `SELECT * FROM ${RATE_TABLE[tier]}
      WHERE courier_id = $1 AND is_active = true
      ORDER BY weight_slab_kg ASC`,
    [courierId],
  );
}

/** A seller's own overrides for one courier (ascending). Empty when none set. */
export async function sellerSlabs(sellerId: string, courierId: string): Promise<RateRecord[]> {
  return query<RateRecord>(
    `SELECT * FROM seller_rates
      WHERE seller_id = $1 AND courier_id = $2 AND is_active = true
      ORDER BY weight_slab_kg ASC`,
    [sellerId, courierId],
  );
}

export interface EffectiveRates {
  /** 'seller' when the seller has their own override, otherwise 'global'. */
  source: 'seller' | 'global';
  slabs: RateRecord[];
}

/**
 * The rates a seller is actually charged: their override if one exists,
 * otherwise the platform global rate.
 */
export async function effectiveRates(sellerId: string, courierId: string): Promise<EffectiveRates> {
  const own = await sellerSlabs(sellerId, courierId);
  if (own.length) return { source: 'seller', slabs: own };
  return { source: 'global', slabs: await slabsForCourier('global', courierId) };
}

/**
 * Same as effectiveRates but for every courier at once — used by rate-card views.
 * Columns are listed explicitly: seller_rates carries extra columns
 * (seller_id, set_by) that global_rates does not, so `r.*` would break the UNION.
 */
export async function effectiveRatesAll(sellerId: string): Promise<RateRecord[]> {
  return query<RateRecord>(
    `SELECT r.id, r.courier_id, r.weight_slab_kg, r.fwd_rate, r.addl_rate,
            r.cod_charge_fixed, r.cod_charge_pct, r.is_active,
            c.name AS courier_name, c.code AS courier_code, 'seller' AS source
       FROM seller_rates r
       JOIN couriers c ON c.id = r.courier_id
      WHERE r.seller_id = $1 AND r.is_active = true
     UNION ALL
     SELECT g.id, g.courier_id, g.weight_slab_kg, g.fwd_rate, g.addl_rate,
            g.cod_charge_fixed, g.cod_charge_pct, g.is_active,
            c.name AS courier_name, c.code AS courier_code, 'global' AS source
       FROM global_rates g
       JOIN couriers c ON c.id = g.courier_id
      WHERE g.is_active = true
        AND NOT EXISTS (
          SELECT 1 FROM seller_rates sr
           WHERE sr.seller_id = $1 AND sr.courier_id = g.courier_id AND sr.is_active = true
        )
     ORDER BY courier_name ASC, weight_slab_kg ASC`,
    [sellerId],
  );
}

/** GST percentage from global_settings (defaults to 18). */
export async function gstPercent(): Promise<number> {
  const row = await queryOne<{ value: unknown }>(
    `SELECT value FROM global_settings WHERE key = 'gst_rate'`,
  );
  const parsed = Number(row?.value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 18;
}
