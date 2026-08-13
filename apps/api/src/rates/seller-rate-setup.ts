/**
 * Master Admin → KYC "Onboard & Approve" → ④ Courier Access & Seller Rate.
 *
 * A sales exec turns couriers on for one seller and sets that seller's rate
 * per weight slab. Prefill comes from the seller's existing override if any,
 * otherwise from the platform global rate. Every value is floored at the
 * base rate — a seller can be charged more than global, never less than base.
 *
 * Saving here also writes `merchant_courier_access`, which is what actually
 * grants the seller permission to ship with that courier.
 */
import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, withTransaction } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { quoteFromSlabs } from './pricing';
import { RateRecord, slabsForCourier, sellerSlabs } from './repository';

export const sellerRateSetupRouter = Router();
sellerRateSetupRouter.use(requireAuth, requireRole('master_admin', 'super_admin'));

interface TierSlabs {
  cod_charge_fixed: string;
  cod_charge_pct: string;
  slabs: { weight_slab_kg: string; fwd_rate: string; addl_rate: string }[];
}

function toTier(rows: RateRecord[]): TierSlabs | null {
  if (!rows.length) return null;
  return {
    cod_charge_fixed: rows[0].cod_charge_fixed,
    cod_charge_pct: rows[0].cod_charge_pct,
    slabs: rows.map((r) => ({
      weight_slab_kg: r.weight_slab_kg,
      fwd_rate: r.fwd_rate,
      addl_rate: r.addl_rate,
    })),
  };
}

/**
 * GET /api/v1/admin/seller-rates/:sellerId
 * Everything the KYC modal needs to render ④ in one call.
 */
sellerRateSetupRouter.get(
  '/:sellerId',
  ah(async (req, res) => {
    const { sellerId } = req.params;

    const seller = await queryOne<{ id: string; business_name: string }>(
      `SELECT id, business_name FROM sellers WHERE id = $1`,
      [sellerId],
    );
    if (!seller) throw new ApiError(404, 'Seller not found');

    const couriers = await query<{ id: string; name: string; code: string; is_enabled: boolean | null }>(
      `SELECT c.id, c.name, c.code, mca.is_enabled
         FROM couriers c
         LEFT JOIN merchant_courier_access mca
                ON mca.courier_id = c.id AND mca.seller_id = $1
        WHERE c.status = 'active'
        ORDER BY c.name ASC`,
      [sellerId],
    );

    const rows = await Promise.all(
      couriers.map(async (c) => {
        const [base, global, own] = await Promise.all([
          slabsForCourier('base', c.id),
          slabsForCourier('global', c.id),
          sellerSlabs(sellerId, c.id),
        ]);
        // Until Super Admin has published BOTH a base rate (the floor) and a
        // global rate (the default sell price), there is nothing to price this
        // courier against — the modal lists it but keeps the toggle locked off.
        const canEnable = base.length > 0 && global.length > 0;
        return {
          courier_id: c.id,
          courier_name: c.name,
          courier_code: c.code,
          is_enabled: c.is_enabled === true && canEnable,
          can_enable: canEnable,
          missing_tiers: [
            ...(base.length ? [] : ['base']),
            ...(global.length ? [] : ['global']),
          ],
          base: toTier(base),
          global: toTier(global),
          seller: toTier(own),
        };
      }),
    );

    res.json({ seller, couriers: rows });
  }),
);

/* ── Save ────────────────────────────────────────────────────── */

const money = z.coerce.number().min(0).max(1_000_000);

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

const saveSchema = z.object({
  couriers: z
    .array(
      z.object({
        courierId: z.string().uuid(),
        codChargeFixed: money.default(0),
        codChargePct: z.coerce.number().min(0).max(100).default(0),
        slabs: z
          .array(
            z.object({
              weightSlabKg: z.coerce.number().positive().max(1000),
              fwdRate: money,
              addlRate: additionalRate,
            }),
          )
          .min(1, 'Each enabled courier needs at least one weight slab'),
      }),
    )
    .default([]),
});

/**
 * POST /api/v1/admin/seller-rates/:sellerId
 *
 * Body lists ONLY the couriers the seller should have access to. Couriers
 * omitted from the list are disabled for this seller (their historical rates
 * are kept, just not usable).
 */
sellerRateSetupRouter.post(
  '/:sellerId',
  ah(async (req: AuthedRequest, res) => {
    const { sellerId } = req.params;
    const dto = saveSchema.parse(req.body);

    const seller = await queryOne(`SELECT id FROM sellers WHERE id = $1`, [sellerId]);
    if (!seller) throw new ApiError(404, 'Seller not found');

    // Validate every rate against its base-rate floor before writing anything.
    for (const c of dto.couriers) {
      const seen = new Set<number>();
      for (const s of c.slabs) {
        if (seen.has(s.weightSlabKg)) {
          throw new ApiError(400, `Duplicate weight slab ${s.weightSlabKg} kg for one courier`);
        }
        seen.add(s.weightSlabKg);
      }

      const courierName =
        (await queryOne<{ name: string }>(`SELECT name FROM couriers WHERE id = $1`, [c.courierId]))
          ?.name ?? 'Courier';

      // A courier can only be granted once Super Admin has published both tiers.
      // Without a base rate there is no floor to validate against, so the old
      // `continue` here let a sales exec save any price at all — including below
      // cost. Without a global rate there is no default to prefill from.
      const [baseSlabs, globalSlabs] = await Promise.all([
        slabsForCourier('base', c.courierId),
        slabsForCourier('global', c.courierId),
      ]);
      const missing = [
        ...(baseSlabs.length ? [] : ['base rate']),
        ...(globalSlabs.length ? [] : ['global rate']),
      ];
      if (missing.length) {
        throw new ApiError(
          422,
          `${courierName} cannot be enabled yet — Super Admin has not set its ${missing.join(' and ')}.`,
        );
      }

      for (const s of c.slabs) {
        const floor = quoteFromSlabs(baseSlabs, s.weightSlabKg);
        if (floor && s.fwdRate < floor.freight) {
          throw new ApiError(
            422,
            `${courierName} ${s.weightSlabKg} kg: ₹${s.fwdRate.toFixed(2)} is below the base rate of ₹${floor.freight.toFixed(2)}`,
          );
        }
      }
    }

    const enabledIds = dto.couriers.map((c) => c.courierId);

    await withTransaction(async (client) => {
      for (const [index, c] of dto.couriers.entries()) {
        await client.query(`DELETE FROM seller_rates WHERE seller_id = $1 AND courier_id = $2`, [
          sellerId,
          c.courierId,
        ]);

        for (const slab of c.slabs) {
          await client.query(
            `INSERT INTO seller_rates
               (seller_id, courier_id, weight_slab_kg, fwd_rate, addl_rate,
                cod_charge_fixed, cod_charge_pct, is_active, set_by, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,NOW())`,
            [
              sellerId,
              c.courierId,
              slab.weightSlabKg,
              slab.fwdRate,
              slab.addlRate,
              c.codChargeFixed,
              c.codChargePct,
              req.user!.sub,
            ],
          );
        }

        // Grant access. Priority follows the order they appear in the payload
        // (lowest number wins during auto-allocation).
        await client.query(
          `INSERT INTO merchant_courier_access (seller_id, courier_id, is_enabled, priority)
           VALUES ($1,$2,true,$3)
           ON CONFLICT (seller_id, courier_id)
           DO UPDATE SET is_enabled = true, priority = EXCLUDED.priority`,
          [sellerId, c.courierId, index + 1],
        );
      }

      // Anything not in the payload loses access.
      if (enabledIds.length) {
        await client.query(
          `UPDATE merchant_courier_access SET is_enabled = false
            WHERE seller_id = $1 AND courier_id <> ALL($2::uuid[])`,
          [sellerId, enabledIds],
        );
      } else {
        await client.query(
          `UPDATE merchant_courier_access SET is_enabled = false WHERE seller_id = $1`,
          [sellerId],
        );
      }
    });

    res.json({
      message: `Rates saved for ${dto.couriers.length} courier(s)`,
      couriersEnabled: enabledIds.length,
    });
  }),
);
