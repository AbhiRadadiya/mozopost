import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { quoteFromSlabs } from './pricing';
import {
  RateRecord,
  RateTier,
  RATE_TABLE,
  effectiveRatesAll,
  gstPercent,
  listTier,
  slabsForCourier,
} from './repository';

/* ══════════════════════════════════════════════════════════════
   Shared shapes
   ══════════════════════════════════════════════════════════════ */

export interface SlabDto {
  id?: string;
  weight_slab_kg: string;
  fwd_rate: string;
  addl_rate: string;
}

/** One courier's whole rate set — the unit the UI adds and edits. */
export interface CourierRateGroup {
  courier_id: string;
  courier_name: string;
  courier_code: string;
  cod_charge_fixed: string;
  cod_charge_pct: string;
  is_active: boolean;
  slabs: SlabDto[];
  /** Only present on seller-facing responses. */
  source?: 'seller' | 'global';
  /** Seller-facing: false when Super Admin has the courier down platform-wide. */
  courier_available?: boolean;
}

/**
 * Flat rate rows → one group per courier. COD is stored on every row but is
 * conceptually per-courier, so the lowest slab's value is authoritative.
 *
 * Courier order is whatever order the caller's query produced, and is preserved:
 * `listTier` sorts alphabetically, `effectiveRatesAll` sorts by the seller's own
 * courier priority. Previously this ran a global `sortSlabs` across every row
 * and then re-sorted the groups by name, which threw both orderings away — the
 * seller's rate card could not follow their priority list.
 *
 * Both callers already order slabs ascending within a courier, so the first row
 * seen for a courier is still its lowest slab; slabs are re-sorted here anyway
 * so the invariant does not depend on the caller.
 */
function groupByCourier(rows: (RateRecord & { source?: string })[]): CourierRateGroup[] {
  const byCourier = new Map<string, CourierRateGroup>();

  for (const row of rows) {
    let group = byCourier.get(row.courier_id);
    if (!group) {
      group = {
        courier_id: row.courier_id,
        courier_name: row.courier_name ?? '',
        courier_code: row.courier_code ?? '',
        cod_charge_fixed: row.cod_charge_fixed,
        cod_charge_pct: row.cod_charge_pct,
        is_active: row.is_active,
        slabs: [],
        ...(row.source ? { source: row.source as 'seller' | 'global' } : {}),
        ...(row.courier_available === undefined
          ? {}
          : { courier_available: row.courier_available }),
      };
      byCourier.set(row.courier_id, group);
    }
    group.slabs.push({
      id: row.id,
      weight_slab_kg: row.weight_slab_kg,
      fwd_rate: row.fwd_rate,
      addl_rate: row.addl_rate,
    });
  }

  for (const group of byCourier.values()) {
    group.slabs.sort((a, b) => Number(a.weight_slab_kg) - Number(b.weight_slab_kg));
  }

  return [...byCourier.values()];
}

/* ══════════════════════════════════════════════════════════════
   Validation
   ══════════════════════════════════════════════════════════════ */

const money = z.coerce.number().min(0, 'Rate cannot be negative').max(1_000_000);

/**
 * The per-block charge above the heaviest slab.
 *
 * Required and greater than zero. Anything heavier than every configured slab
 * is priced as that slab plus this rate for each additional half kilogram, so a
 * zero here hands the overweight portion away for free — a 5.4 kg parcel billed
 * at the 2.5 kg price, on every shipment, with nothing in any report to show
 * for it.
 */
const additionalRate = z.coerce
  .number({ required_error: 'Additional rate is required' })
  .positive('Additional rate must be greater than 0 — it prices anything above the heaviest slab')
  .max(1_000_000);

const slabSchema = z.object({
  weightSlabKg: z.coerce.number().positive('Weight slab must be greater than 0').max(1000),
  fwdRate: money,
  addlRate: additionalRate,
});

const rateGroupSchema = z.object({
  courierId: z.string().uuid('Select a courier'),
  codChargeFixed: money.default(0),
  codChargePct: z.coerce.number().min(0).max(100).default(0),
  slabs: z.array(slabSchema).min(1, 'At least one weight slab is required'),
});

type RateGroupInput = z.infer<typeof rateGroupSchema>;

/** Rejects duplicate weight slabs before they hit the UNIQUE constraint. */
function assertUniqueSlabs(slabs: { weightSlabKg: number }[]): void {
  const seen = new Set<number>();
  for (const s of slabs) {
    if (seen.has(s.weightSlabKg)) {
      throw new ApiError(400, `Duplicate weight slab: ${s.weightSlabKg} kg`);
    }
    seen.add(s.weightSlabKg);
  }
}

function parseTier(raw: string): RateTier {
  if (raw === 'base' || raw === 'global') return raw;
  throw new ApiError(400, `Unknown rate tier '${raw}' — expected 'base' or 'global'`);
}

/**
 * A global (or seller) rate may never sit below the base rate for the same
 * weight. Base is priced with the same slab rule so a slab that exists only in
 * one tier still resolves to a sane floor.
 */
async function assertAboveBase(courierId: string, slabs: { weightSlabKg: number; fwdRate: number }[]) {
  const baseSlabs = await slabsForCourier('base', courierId);
  if (!baseSlabs.length) return; // no floor configured yet — nothing to enforce

  for (const s of slabs) {
    const floor = quoteFromSlabs(baseSlabs, s.weightSlabKg);
    if (floor && s.fwdRate < floor.freight) {
      throw new ApiError(
        422,
        `Rate for ${s.weightSlabKg} kg (₹${s.fwdRate.toFixed(2)}) is below the base rate of ₹${floor.freight.toFixed(2)}`,
      );
    }
  }
}

/**
 * The mirror of `assertAboveBase`, run when the BASE tier is written.
 *
 * Base is the floor, so raising it can strand prices that already sit above the
 * old floor and below the new one. Only the global write was ever checked, so a
 * base edit silently pushed the platform into selling below cost — and the
 * damage only surfaced later, when the next edit to that courier's global rates
 * failed validation on a slab the user had not touched.
 *
 * Every existing global and per-seller rate is re-priced against the proposed
 * base using the same "nearest slab up + 0.50 kg overflow" rule the booking
 * engine uses, and the write is refused if any of them would fall through the
 * new floor. Refusing is deliberate: the alternative is to quietly raise a
 * seller's agreed price, which is not a decision this endpoint gets to make.
 */
async function assertBaseFitsDependents(
  courierId: string,
  baseSlabs: { weightSlabKg: number; fwdRate: number; addlRate: number }[],
) {
  const asRows = baseSlabs.map((s) => ({
    weight_slab_kg: String(s.weightSlabKg),
    fwd_rate: String(s.fwdRate),
    addl_rate: String(s.addlRate),
    cod_charge_fixed: '0',
    cod_charge_pct: '0',
  }));

  const courier = await queryOne<{ name: string }>(`SELECT name FROM couriers WHERE id = $1`, [
    courierId,
  ]);
  const name = courier?.name ?? 'Courier';

  const conflicts: string[] = [];

  const globals = await query<{ weight_slab_kg: string; fwd_rate: string }>(
    `SELECT weight_slab_kg, fwd_rate FROM global_rates
      WHERE courier_id = $1 AND is_active = true ORDER BY weight_slab_kg`,
    [courierId],
  );
  for (const g of globals) {
    const floor = quoteFromSlabs(asRows, Number(g.weight_slab_kg));
    if (floor && Number(g.fwd_rate) < floor.freight) {
      conflicts.push(
        `Global Rate ${Number(g.weight_slab_kg)} kg is ₹${Number(g.fwd_rate).toFixed(2)}, new floor would be ₹${floor.freight.toFixed(2)}`,
      );
    }
  }

  const sellers = await query<{ business_name: string; weight_slab_kg: string; fwd_rate: string }>(
    `SELECT s.business_name, sr.weight_slab_kg, sr.fwd_rate
       FROM seller_rates sr
       JOIN sellers s ON s.id = sr.seller_id
      WHERE sr.courier_id = $1 AND sr.is_active = true
      ORDER BY s.business_name, sr.weight_slab_kg`,
    [courierId],
  );
  for (const r of sellers) {
    const floor = quoteFromSlabs(asRows, Number(r.weight_slab_kg));
    if (floor && Number(r.fwd_rate) < floor.freight) {
      conflicts.push(
        `${r.business_name} — ${Number(r.weight_slab_kg)} kg is ₹${Number(r.fwd_rate).toFixed(2)}, new floor would be ₹${floor.freight.toFixed(2)}`,
      );
    }
  }

  if (conflicts.length) {
    const shown = conflicts.slice(0, 6).join(' · ');
    const more = conflicts.length > 6 ? ` (+${conflicts.length - 6} more)` : '';
    throw new ApiError(
      422,
      `This Base Rate would push ${conflicts.length} existing rate(s) for ${name} below cost. ` +
        `Raise them first, or lower this base. ${shown}${more}`,
    );
  }
}

/**
 * A weight ladder where a heavier slab costs less than a lighter one is almost
 * always a typo, and it silently breaks pricing: "nearest slab up" then quotes a
 * 2 kg parcel cheaper than a 1 kg one, and the floor for heavy parcels collapses
 * to the low value. Caught at entry instead of surfacing as a strange quote.
 */
const TIER_LABEL: Record<RateTier, string> = { base: 'Base Rate', global: 'Global Rate' };

function assertLadderRises(slabs: { weightSlabKg: number; fwdRate: number }[], tier: RateTier) {
  const sorted = [...slabs].sort((a, b) => a.weightSlabKg - b.weightSlabKg);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (curr.fwdRate < prev.fwdRate) {
      throw new ApiError(
        422,
        `${TIER_LABEL[tier]}: ${curr.weightSlabKg} kg (₹${curr.fwdRate.toFixed(2)}) cannot cost less ` +
          `than ${prev.weightSlabKg} kg (₹${prev.fwdRate.toFixed(2)}) — a heavier parcel must never be cheaper.`,
      );
    }
  }
}

/**
 * Replaces a courier's entire slab set in one tier.
 * Rows are always written active — a courier is switched off platform-wide from
 * Super Admin → Courier Status, so a second per-rate toggle would be redundant.
 */
async function replaceCourierRates(tier: RateTier, dto: RateGroupInput): Promise<void> {
  const table = RATE_TABLE[tier];
  await withTransaction(async (client) => {
    await client.query(`DELETE FROM ${table} WHERE courier_id = $1`, [dto.courierId]);
    for (const slab of dto.slabs) {
      await client.query(
        `INSERT INTO ${table}
           (courier_id, weight_slab_kg, fwd_rate, addl_rate, cod_charge_fixed, cod_charge_pct, is_active, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,true,NOW())`,
        [
          dto.courierId,
          slab.weightSlabKg,
          slab.fwdRate,
          slab.addlRate,
          dto.codChargeFixed,
          dto.codChargePct,
        ],
      );
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   SUPER ADMIN — full CRUD on Base Rate + Global Rate
   ══════════════════════════════════════════════════════════════ */
export const superAdminRatesRouter = Router();
superAdminRatesRouter.use(requireAuth, requireRole('super_admin'));

/** GET /api/v1/super-admin/rates/:tier — grouped by courier. */
superAdminRatesRouter.get(
  '/:tier',
  ah(async (req, res) => {
    const tier = parseTier(req.params.tier);
    res.json({ tier, rates: groupByCourier(await listTier(tier)) });
  }),
);

/**
 * POST /api/v1/super-admin/rates/:tier — add a courier's rates.
 * One submit creates N rows (one per weight slab).
 */
superAdminRatesRouter.post(
  '/:tier',
  ah(async (req, res) => {
    const tier = parseTier(req.params.tier);
    const dto = rateGroupSchema.parse(req.body);
    assertUniqueSlabs(dto.slabs);

    const courier = await queryOne(`SELECT id FROM couriers WHERE id = $1`, [dto.courierId]);
    if (!courier) throw new ApiError(404, 'Courier not found');

    const existing = await query(`SELECT id FROM ${RATE_TABLE[tier]} WHERE courier_id = $1`, [
      dto.courierId,
    ]);
    if (existing.length) {
      throw new ApiError(
        409,
        'This courier already has rates configured here — use Edit to change them.',
      );
    }

    assertLadderRises(dto.slabs, tier);
    if (tier === 'global') await assertAboveBase(dto.courierId, dto.slabs);
    // Base is the floor — raising it must not strand a global or seller rate below cost.
    if (tier === 'base') await assertBaseFitsDependents(dto.courierId, dto.slabs);

    await replaceCourierRates(tier, dto);
    res.status(201).json({ message: 'Rates added', courierId: dto.courierId });
  }),
);

/**
 * PUT /api/v1/super-admin/rates/:tier/:courierId — replace that courier's
 * slab set. Slabs can be added or removed in the same call.
 */
superAdminRatesRouter.put(
  '/:tier/:courierId',
  ah(async (req, res) => {
    const tier = parseTier(req.params.tier);
    const dto = rateGroupSchema.parse({ ...req.body, courierId: req.params.courierId });
    assertUniqueSlabs(dto.slabs);

    const existing = await query(`SELECT id FROM ${RATE_TABLE[tier]} WHERE courier_id = $1`, [
      dto.courierId,
    ]);
    if (!existing.length) throw new ApiError(404, 'No rates configured for this courier');

    assertLadderRises(dto.slabs, tier);
    if (tier === 'global') await assertAboveBase(dto.courierId, dto.slabs);
    // Base is the floor — raising it must not strand a global or seller rate below cost.
    if (tier === 'base') await assertBaseFitsDependents(dto.courierId, dto.slabs);

    await replaceCourierRates(tier, dto);
    res.json({ message: 'Rates updated', courierId: dto.courierId });
  }),
);

/**
 * DELETE /api/v1/super-admin/rates/:tier/:courierId — REMOVED ON PURPOSE.
 *
 * Rates may be edited, never deleted. Deleting a courier's `base_rates` wiped
 * the floor that `assertAboveBase` checks, and that guard short-circuits when
 * no base slabs exist ("no floor configured yet") — so one delete re-opened
 * every protection on the tier above it. A ₹70-cost courier could then be sold
 * at ₹1 with nothing rejecting the write.
 *
 * Kept as an explicit 405 rather than dropping the route, so an older UI build
 * still calling it gets a clear reason instead of a confusing 404.
 */
superAdminRatesRouter.delete(
  '/:tier/:courierId',
  ah(async (_req, _res) => {
    throw new ApiError(
      405,
      'Rates cannot be deleted — edit the slabs instead. Removing a tier would drop the price floor that protects the tiers above it.',
    );
  }),
);

/* ══════════════════════════════════════════════════════════════
   MASTER ADMIN — read-only Base Rate
   Sales execs need the floor visible so they know how low a seller
   rate may go during KYC. Writes stay with Super Admin.
   ══════════════════════════════════════════════════════════════ */
export const adminRatesRouter = Router();
adminRatesRouter.use(requireAuth, requireRole('master_admin', 'super_admin'));

/** GET /api/v1/admin/base-rates — display only, no writes exposed. */
adminRatesRouter.get(
  '/',
  ah(async (_req, res) => {
    res.json({
      rates: groupByCourier(await listTier('base')),
      gstPercent: await gstPercent(),
    });
  }),
);

/* ══════════════════════════════════════════════════════════════
   SELLER — the rates they are actually charged
   ══════════════════════════════════════════════════════════════ */
export const sellerRatesRouter = Router();
sellerRatesRouter.use(requireAuth, requireRole('seller'));

/**
 * GET /api/v1/rates/my-rates
 * A brand-new seller sees global rates. Once a sales exec sets rates during
 * KYC approval, those override the global ones per courier.
 */
sellerRatesRouter.get(
  '/my-rates',
  ah(async (req: AuthedRequest, res) => {
    if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller account');
    const rows = await effectiveRatesAll(req.user!.sellerId);
    res.json({
      rates: groupByCourier(rows as (RateRecord & { source?: string })[]),
      gstPercent: await gstPercent(),
    });
  }),
);
