import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { quoteFromSlabs, sortSlabs } from './pricing';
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
}

/**
 * Flat rate rows → one group per courier. COD is stored on every row but is
 * conceptually per-courier, so the lowest slab's value is authoritative.
 */
function groupByCourier(rows: (RateRecord & { source?: string })[]): CourierRateGroup[] {
  const byCourier = new Map<string, CourierRateGroup>();

  for (const row of sortSlabs(rows) as (RateRecord & { source?: string })[]) {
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

  return [...byCourier.values()].sort((a, b) => a.courier_name.localeCompare(b.courier_name));
}

/* ══════════════════════════════════════════════════════════════
   Validation
   ══════════════════════════════════════════════════════════════ */

const money = z.coerce.number().min(0, 'Rate cannot be negative').max(1_000_000);

const slabSchema = z.object({
  weightSlabKg: z.coerce.number().positive('Weight slab must be greater than 0').max(1000),
  fwdRate: money,
  addlRate: money.default(0),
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

    if (tier === 'global') await assertAboveBase(dto.courierId, dto.slabs);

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

    if (tier === 'global') await assertAboveBase(dto.courierId, dto.slabs);

    await replaceCourierRates(tier, dto);
    res.json({ message: 'Rates updated', courierId: dto.courierId });
  }),
);

/** DELETE /api/v1/super-admin/rates/:tier/:courierId */
superAdminRatesRouter.delete(
  '/:tier/:courierId',
  ah(async (req, res) => {
    const tier = parseTier(req.params.tier);
    await query(`DELETE FROM ${RATE_TABLE[tier]} WHERE courier_id = $1`, [req.params.courierId]);
    res.json({ message: 'Rates removed' });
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
