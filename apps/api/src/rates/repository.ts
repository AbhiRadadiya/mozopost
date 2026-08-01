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

/**
 * SQL predicate: this courier can actually be priced, i.e. Super Admin has
 * published BOTH tiers for it — a base rate to floor it and a global rate to
 * sell it at. A courier missing either cannot be quoted, so it must not be
 * offered to a seller nor enabled in the KYC modal.
 *
 * Kept as one string so the seller rate card, the TPL Priorities list and the
 * registration grant all test the exact same rule and cannot drift apart.
 *
 * @param courierCol SQL expression for the courier id in the calling query.
 */
export const PRICEABLE = (courierCol: string): string => `(
  EXISTS (SELECT 1 FROM base_rates   b WHERE b.courier_id = ${courierCol} AND b.is_active = true)
  AND
  EXISTS (SELECT 1 FROM global_rates g WHERE g.courier_id = ${courierCol} AND g.is_active = true)
)`;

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
  /** Seller's priority for this courier — only set by effectiveRatesAll. */
  courier_priority?: number;
  /** False when Super Admin has taken the courier down platform-wide. */
  courier_available?: boolean;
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
 *
 * Which couriers a seller sees depends on whether their KYC is done, because the
 * two states answer different questions:
 *
 * BEFORE KYC — "what could I ship with?"
 *   The live set: every ACTIVE courier that Super Admin has published both a base
 *   and a global rate for. `merchant_courier_access` is deliberately ignored.
 *   Registration seeds those rows once, so reading them made the seller's default
 *   set freeze at their signup moment: a courier priced later, or taken down and
 *   brought back, never reached them and an admin had to grant it by hand.
 *
 * AFTER KYC — "what was I actually given?"
 *   Only what the Master Admin switched ON in "Courier Access & Seller Rate".
 *   A courier the sales exec left off is invisible — no rate card row, no global
 *   fallback. Here the access rows ARE the authority.
 *
 *   A courier Super Admin has since taken down platform-wide is not hidden from
 *   them: they were already granted it and may have been shipping on it, so it
 *   stays listed with `courier_available = false` and sorts to the bottom.
 *   Silently dropping it made a seller's main courier vanish with no explanation.
 *   Before KYC there is nothing to preserve, so a down courier is filtered out
 *   entirely — same as the admin's KYC modal, which only lists active couriers.
 *
 * Rows come back in the seller's own priority order (the drag-and-drop order in
 * My Profile → TPL Priorities), so the rate card reads top-down exactly like the
 * order couriers are actually tried in — with the down ones last. Pre-KYC rows
 * that have no access row yet fall back to the platform courier order.
 *
 * Columns are listed explicitly: seller_rates carries extra columns
 * (seller_id, set_by) that global_rates does not, so `r.*` would break the UNION.
 */
export async function effectiveRatesAll(sellerId: string): Promise<RateRecord[]> {
  const row = await queryOne<{ ok: boolean }>(
    `SELECT (u.kyc_status = 'verified') AS ok
       FROM sellers s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1`,
    [sellerId],
  );
  const verified = row?.ok === true;

  return query<RateRecord>(
    `SELECT r.id, r.courier_id, r.weight_slab_kg, r.fwd_rate, r.addl_rate,
            r.cod_charge_fixed, r.cod_charge_pct, r.is_active,
            c.name AS courier_name, c.code AS courier_code, 'seller' AS source,
            COALESCE(mca.priority, c.priority) AS courier_priority,
            (c.status = 'active') AS courier_available
       FROM seller_rates r
       JOIN couriers c ON c.id = r.courier_id
       LEFT JOIN merchant_courier_access mca
            ON mca.courier_id = r.courier_id AND mca.seller_id = $1
      WHERE r.seller_id = $1 AND r.is_active = true
        AND CASE WHEN $2::boolean
                 THEN mca.is_enabled IS TRUE
                 ELSE c.status = 'active' AND ${PRICEABLE('c.id')}
            END
     UNION ALL
     SELECT g.id, g.courier_id, g.weight_slab_kg, g.fwd_rate, g.addl_rate,
            g.cod_charge_fixed, g.cod_charge_pct, g.is_active,
            c.name AS courier_name, c.code AS courier_code, 'global' AS source,
            COALESCE(mca.priority, c.priority) AS courier_priority,
            (c.status = 'active') AS courier_available
       FROM global_rates g
       JOIN couriers c ON c.id = g.courier_id
       LEFT JOIN merchant_courier_access mca
            ON mca.courier_id = g.courier_id AND mca.seller_id = $1
      WHERE g.is_active = true
        AND CASE WHEN $2::boolean
                 THEN mca.is_enabled IS TRUE
                 ELSE c.status = 'active' AND ${PRICEABLE('c.id')}
            END
        AND NOT EXISTS (
          SELECT 1 FROM seller_rates sr
           WHERE sr.seller_id = $1 AND sr.courier_id = g.courier_id AND sr.is_active = true
        )
     ORDER BY courier_available DESC, courier_priority ASC, courier_name ASC, weight_slab_kg ASC`,
    [sellerId, verified],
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
