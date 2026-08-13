"use client";

/**
 * KYC → Onboard & Approve → ④ Courier Access & Seller Rate.
 *
 * Toggling a courier on grants that seller access AND opens its weight slabs.
 * Each slab is prefilled from the seller's existing rate if one was set before,
 * otherwise from the platform Global Rate.
 *
 * A rate may be raised freely but NEVER set below the Base Rate for that slab.
 * The input turns red the moment it drops under the floor, snaps back up on
 * blur, and "Activate & Onboard Seller" stays disabled while anything is red.
 *
 * COD Charges / COD % are configured by Super Admin only — shown here read-only
 * and saved through unchanged.
 */

import { useEffect, useMemo, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { num } from "@/components/rates/types";
import { courierTheme } from "@/components/rates/RateTable";

interface TierSlabs {
  cod_charge_fixed: string;
  cod_charge_pct: string;
  slabs: { weight_slab_kg: string; fwd_rate: string; addl_rate: string }[];
}

interface CourierSetup {
  courier_id: string;
  courier_name: string;
  courier_code: string;
  is_enabled: boolean;
  /** False until Super Admin has published BOTH a base and a global rate. */
  can_enable: boolean;
  /** Which tiers are still missing, e.g. ["base", "global"]. */
  missing_tiers: string[];
  base: TierSlabs | null;
  global: TierSlabs | null;
  seller: TierSlabs | null;
}

export interface SlabDraft {
  weightSlabKg: number;
  /** Raw input text so the exec can type freely; validated live against the floor. */
  fwdRate: string;
  addlRate: string;
  /** Base-rate floor for this slab. 0 when Super Admin set no base rate. */
  floorFwd: number;
  floorAddl: number;
}

export interface CourierDraft {
  courierId: string;
  enabled: boolean;
  /** Read-only — owned by Super Admin, passed straight through on save. */
  codChargeFixed: number;
  codChargePct: number;
  slabs: SlabDraft[];
}

type RateField = "fwdRate" | "addlRate";

/** Dropdown sentinel: show and save every slab, i.e. no filter. */
export const SLAB_FILTER_ALL = "all";

/** Weight keyed as a string so it round-trips through a <select> value. */
const slabKey = (weightKg: number): string => String(weightKg);

/**
 * The slabs a courier actually shows and saves under the current filter.
 *
 * With a specific weight picked, one slab is finalised across every courier —
 * that single row is what reaches `seller_rates`, and it is all the seller sees
 * after verification. "All" keeps the courier's full slab set.
 */
export function slabsFor(draft: CourierDraft, filter: string): SlabDraft[] {
  if (filter === SLAB_FILTER_ALL) return draft.slabs;
  return draft.slabs.filter((s) => slabKey(s.weightSlabKg) === filter);
}

const floorOf = (slab: SlabDraft, field: RateField): number =>
  field === "fwdRate" ? slab.floorFwd : slab.floorAddl;

/** A value is invalid while it is blank or under the base-rate floor. */
export function isBelowFloor(slab: SlabDraft, field: RateField): boolean {
  const raw = slab[field].trim();
  if (raw === "") return true;
  const value = num(raw);
  /**
   * The additional rate is never allowed to be zero, floor or no floor.
   *
   * It prices every half kilogram above the heaviest slab, so a zero carries
   * the overweight portion for free — and the floor cannot be relied on to
   * catch it, because a courier with no base rate configured has a floor of
   * zero itself.
   */
  if (field === "addlRate" && !(value > 0)) return true;
  return value < floorOf(slab, field);
}

/**
 * True when every enabled courier's rates are at or above their base rate.
 * Only the slabs in play under `filter` are checked — a hidden slab is not
 * saved, so it must not block the Approve button either.
 */
export function areDraftsValid(
  drafts: Record<string, CourierDraft>,
  filter: string = SLAB_FILTER_ALL,
): boolean {
  return Object.values(drafts)
    .filter((d) => d.enabled)
    .every((d) => {
      const slabs = slabsFor(d, filter);
      if (!slabs.length) return false;
      return slabs.every((s) => !isBelowFloor(s, "fwdRate") && !isBelowFloor(s, "addlRate"));
    });
}

/**
 * Base-rate floor for an arbitrary weight. Mirrors the server's
 * `quoteFromSlabs` exactly — nearest slab UP, and past the largest slab an
 * extra `addl_rate` per 0.50 kg block. A simpler "take the largest slab" rule
 * would under-report the floor for a heavy weight, so the exec could type a
 * value the client accepted and the API then rejected with a 422.
 */
const ADDL_BLOCK_KG = 0.5;

function floorFor(base: TierSlabs | null, weightKg: number): { fwd: number; addl: number } {
  if (!base || !base.slabs.length) return { fwd: 0, addl: 0 };
  const sorted = [...base.slabs].sort((a, b) => num(a.weight_slab_kg) - num(b.weight_slab_kg));
  const weight = Math.max(0, weightKg);

  const matched = sorted.find((s) => num(s.weight_slab_kg) >= weight);
  if (matched) return { fwd: num(matched.fwd_rate), addl: num(matched.addl_rate) };

  const largest = sorted[sorted.length - 1];
  const addl = num(largest.addl_rate);
  const blocks = Math.ceil((weight - num(largest.weight_slab_kg)) / ADDL_BLOCK_KG);
  return { fwd: num(largest.fwd_rate) + blocks * addl, addl };
}

/** Prefill for a weight that a tier has no exact row for — nearest slab up. */
function tierValueAt(tier: TierSlabs | null, weightKg: number): { fwd: number; addl: number } | null {
  if (!tier || !tier.slabs.length) return null;
  const sorted = [...tier.slabs].sort((a, b) => num(a.weight_slab_kg) - num(b.weight_slab_kg));
  const match = sorted.find((s) => num(s.weight_slab_kg) >= weightKg) ?? sorted[sorted.length - 1];
  return { fwd: num(match.fwd_rate), addl: num(match.addl_rate) };
}

/**
 * The weights the dropdown offers.
 *
 * Mostly the global tier — that is the sell-price ladder the exec works from,
 * with base only supplying the floor. The seller's own saved weights are added
 * too: a seller finalised on 0.75 kg must still show 0.75 kg after Super Admin
 * reshuffles the global ladder, otherwise reopening their setup would silently
 * fall back to "All slabs" with no option matching what they are actually on.
 */
function slabOptionsFor(couriers: CourierSetup[]): number[] {
  const seen = new Set<number>();
  for (const c of couriers) {
    for (const s of c.global?.slabs ?? []) seen.add(num(s.weight_slab_kg));
    for (const s of c.seller?.slabs ?? []) seen.add(num(s.weight_slab_kg));
  }
  return [...seen].sort((a, b) => a - b);
}

/**
 * Which weight the filter should start on, read back from what is stored.
 *
 * Approving with a weight picked writes exactly ONE slab per courier to
 * `seller_rates`. Reopening that seller must show that same weight selected —
 * defaulting to "All slabs" claimed the seller was on their full ladder when
 * they were really on a single finalised slab, and any later save would have
 * been made against the wrong set.
 *
 * Only couriers the seller currently HAS are considered. Turning a courier off
 * leaves its old `seller_rates` rows in place — the save route only clears the
 * couriers in its payload — so a courier dropped back when it had a full ladder
 * still has four rows sitting there. Counting those made every seller look like
 * they were on "All slabs" no matter what was picked at KYC.
 *
 * Falls back to "All slabs" unless every courier in play is on one and the same
 * weight, since that is the only case a single pill can describe honestly.
 */
function deriveSlabFilter(couriers: CourierSetup[]): string {
  const inPlay = couriers.filter(
    (c) => c.is_enabled && c.can_enable && (c.seller?.slabs.length ?? 0) > 0,
  );
  if (!inPlay.length) return SLAB_FILTER_ALL;

  const weights = new Set<number>();
  for (const c of inPlay) {
    const slabs = c.seller!.slabs;
    if (slabs.length !== 1) return SLAB_FILTER_ALL;
    weights.add(num(slabs[0].weight_slab_kg));
  }
  return weights.size === 1 ? slabKey([...weights][0]) : SLAB_FILTER_ALL;
}

/**
 * Guarantees every enabled courier has a row at `weightKg`, so picking a slab
 * shows and prices it for ALL couriers — not just the ones whose global ladder
 * happens to contain that exact weight. A synthesised row prefills from the
 * seller's own rate, else global, else base, and is floored at base.
 */
function ensureSlab(
  draft: CourierDraft,
  setup: CourierSetup | undefined,
  weightKg: number,
): CourierDraft {
  if (draft.slabs.some((s) => s.weightSlabKg === weightKg)) return draft;

  const floor = floorFor(setup?.base ?? null, weightKg);
  const source =
    tierValueAt(setup?.seller ?? null, weightKg) ??
    tierValueAt(setup?.global ?? null, weightKg) ??
    tierValueAt(setup?.base ?? null, weightKg) ?? { fwd: floor.fwd, addl: floor.addl };

  const row: SlabDraft = {
    weightSlabKg: weightKg,
    fwdRate: Math.max(source.fwd, floor.fwd).toString(),
    addlRate: Math.max(source.addl, floor.addl).toString(),
    floorFwd: floor.fwd,
    floorAddl: floor.addl,
  };
  return {
    ...draft,
    slabs: [...draft.slabs, row].sort((a, b) => a.weightSlabKg - b.weightSlabKg),
  };
}

/** Prefill order: the seller's own rate, else global, else the base rate. */
function buildDraft(c: CourierSetup): CourierDraft {
  const source = c.seller ?? c.global ?? c.base;
  const slabs = (source?.slabs ?? []).map((s) => {
    const weightSlabKg = num(s.weight_slab_kg);
    const floor = floorFor(c.base, weightSlabKg);
    return {
      weightSlabKg,
      fwdRate: Math.max(num(s.fwd_rate), floor.fwd).toString(),
      addlRate: Math.max(num(s.addl_rate), floor.addl).toString(),
      floorFwd: floor.fwd,
      floorAddl: floor.addl,
    };
  });

  return {
    courierId: c.courier_id,
    // A courier with no base/global rate can never start on, whatever the
    // access row says — the API refuses to save it anyway.
    enabled: c.is_enabled && c.can_enable,
    codChargeFixed: num(source?.cod_charge_fixed),
    codChargePct: num(source?.cod_charge_pct),
    slabs: slabs.sort((a, b) => a.weightSlabKg - b.weightSlabKg),
  };
}

interface Props {
  sellerId: string | null;
  /** Lifted so the parent can save on "Activate & Onboard Seller". */
  drafts: Record<string, CourierDraft>;
  onDraftsChange: (next: Record<string, CourierDraft>) => void;
  /** `SLAB_FILTER_ALL` or a weight key — lifted so the parent saves the same set. */
  slabFilter: string;
  onSlabFilterChange: (next: string) => void;
}

export function CourierRateSetup({
  sellerId,
  drafts,
  onDraftsChange,
  slabFilter,
  onSlabFilterChange,
}: Props) {
  const [couriers, setCouriers] = useState<CourierSetup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const slabOptions = useMemo(() => slabOptionsFor(couriers), [couriers]);

  useEffect(() => {
    if (!sellerId) return;
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await api.get(`/admin/seller-rates/${sellerId}`);
        if (cancelled) return;
        const list: CourierSetup[] = data.couriers || [];
        setCouriers(list);

        const next: Record<string, CourierDraft> = {};
        for (const c of list) next[c.courier_id] = buildDraft(c);
        onDraftsChange(next);
        // Show the slab this seller is actually on, not a blanket "All slabs".
        // The parent clears the filter when the modal opens, and this lands
        // after that, so the stored value is what the exec ends up looking at.
        onSlabFilterChange(deriveSlabFilter(list));
        setExpanded(
          Object.fromEntries(
            list.filter((c) => c.is_enabled && c.can_enable).map((c) => [c.courier_id, true]),
          ),
        );
      } catch (err) {
        if (!cancelled) setError(apiErrorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // onDraftsChange is a stable setter from the parent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sellerId]);

  /**
   * Picking a weight must show it for EVERY courier, even one whose global
   * ladder has no row at that exact weight — otherwise the exec could not price
   * it there. Synthesise the missing rows once, when the filter changes.
   */
  function selectSlab(next: string) {
    onSlabFilterChange(next);
    if (next === SLAB_FILTER_ALL) return;
    const weightKg = Number(next);
    if (!Number.isFinite(weightKg)) return;

    const byCourier = Object.fromEntries(couriers.map((c) => [c.courier_id, c]));
    let changed = false;
    const patched: Record<string, CourierDraft> = {};
    for (const [id, draft] of Object.entries(drafts)) {
      const grown = ensureSlab(draft, byCourier[id], weightKg);
      if (grown !== draft) changed = true;
      patched[id] = grown;
    }
    if (changed) onDraftsChange(patched);
  }

  const byId = useMemo(
    () => Object.fromEntries(couriers.map((c) => [c.courier_id, c])),
    [couriers],
  );

  function patch(courierId: string, patchObj: Partial<CourierDraft>) {
    onDraftsChange({ ...drafts, [courierId]: { ...drafts[courierId], ...patchObj } });
  }

  // Slabs are addressed by WEIGHT, not by position. The filter renders a subset,
  // so a row's index on screen no longer matches its index in `draft.slabs` —
  // keying by weight keeps edits landing on the right row either way.
  function patchSlab(courierId: string, weightKg: number, patchObj: Partial<SlabDraft>) {
    const draft = drafts[courierId];
    if (!draft) return;
    patch(courierId, {
      slabs: draft.slabs.map((s) => (s.weightSlabKg === weightKg ? { ...s, ...patchObj } : s)),
    });
  }

  const slabAt = (courierId: string, weightKg: number): SlabDraft | undefined =>
    drafts[courierId]?.slabs.find((s) => s.weightSlabKg === weightKg);

  /** Steps a rate by ₹1 and never goes under the base-rate floor. */
  function step(courierId: string, weightKg: number, field: RateField, delta: number) {
    const slab = slabAt(courierId, weightKg);
    if (!slab) return;
    const floor = floorOf(slab, field);
    const next = Math.max(floor, Math.round((num(slab[field]) + delta) * 100) / 100);
    patchSlab(courierId, weightKg, { [field]: next.toString() } as Partial<SlabDraft>);
  }

  /** Normalises "099" → "99" and snaps anything under the floor back up. */
  function commit(courierId: string, weightKg: number, field: RateField) {
    const slab = slabAt(courierId, weightKg);
    if (!slab) return;
    const floor = floorOf(slab, field);
    const next = Math.max(floor, num(slab[field]));
    patchSlab(courierId, weightKg, { [field]: next.toString() } as Partial<SlabDraft>);
  }

  function toggleCourier(courierId: string) {
    const draft = drafts[courierId];
    if (!draft) return;
    // Locked until Super Admin publishes the base + global rate for it.
    if (!byId[courierId]?.can_enable) return;
    const enabled = !draft.enabled;
    patch(courierId, { enabled });
    setExpanded((prev) => ({ ...prev, [courierId]: enabled }));
  }

  function resetToGlobal(courierId: string) {
    const setup = byId[courierId];
    if (!setup) return;
    const fresh = buildDraft({ ...setup, seller: null });
    patch(courierId, { ...fresh, enabled: drafts[courierId]?.enabled ?? true });
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-6 text-[12.5px] text-[#8A9270]">
        <div className="w-4 h-4 rounded-full border-2 border-[#546B41]/25 border-t-[#546B41] animate-spin" />
        Loading courier rates…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg bg-[#F1E2D8] border border-[#DDBBA8] px-3 py-2 text-[12.5px] font-medium text-[#B4623F]">
        ⚠ {error}
      </div>
    );
  }

  if (!couriers.length) {
    return (
      <div className="rounded-lg bg-[#FAF4E6] border border-[#EADFC8] px-3 py-3 text-[12.5px] text-[#8A9270]">
        No active couriers. Ask Super Admin to activate couriers and configure Base / Global Rates
        first.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[10px]">
      {/* Global slab filter — pick one weight and price it across every courier */}
      {slabOptions.length > 0 && (
        <div className="flex flex-wrap items-center gap-[10px] bg-[#faf4e6] border border-[#eadfc8] rounded-[10px] px-[13px] py-[10px]">
          <span className="text-[11.5px] font-semibold text-[#6b7556] shrink-0">Weight slab</span>
          <select
            value={slabFilter}
            onChange={(e) => selectSlab(e.target.value)}
            className="nb-input cursor-pointer text-[12.5px] font-semibold py-[5px] px-[9px] min-w-[130px]"
          >
            <option value={SLAB_FILTER_ALL}>All slabs</option>
            {slabOptions.map((w) => (
              <option key={w} value={slabKey(w)}>
                {w} kg
              </option>
            ))}
          </select>
          <span className="text-[11px] text-[#8a9270] leading-snug">
            {slabFilter === SLAB_FILTER_ALL
              ? "Every courier's full slab ladder is shown and saved."
              : `Only the ${slabFilter} kg slab is shown for each courier — and only that slab is saved for this seller.`}
          </span>
        </div>
      )}

      {couriers.map((c) => {
        const draft = drafts[c.courier_id];
        if (!draft) return null;
        const theme = courierTheme(c.courier_code, c.courier_name);
        const visible = slabsFor(draft, slabFilter);
        const isOpen = Boolean(expanded[c.courier_id]) && draft.enabled;
        const hasRates = visible.length > 0;
        /** Super Admin has not published base + global yet — toggle stays off. */
        const locked = !c.can_enable;
        const hasError =
          draft.enabled &&
          visible.some((s) => isBelowFloor(s, "fwdRate") || isBelowFloor(s, "addlRate"));

        return (
          <div
            key={c.courier_id}
            className={`border rounded-[11px] p-[12px] transition-colors ${
              hasError
                ? "bg-white border-[#b4623f] shadow-sm"
                : locked
                  ? "bg-[#f6f2e8] border-[#e7e0cf] opacity-70"
                  : draft.enabled
                    ? "bg-white border-[#546b41] shadow-sm"
                    : "bg-[#faf4e6] border-[#eadfc8]"
            }`}
          >
            <div className="flex items-center gap-[11px]">
              <span
                className="w-[32px] h-[32px] rounded-[8px] text-white flex items-center justify-center text-[11px] font-bold font-mono-nb shrink-0"
                style={{ backgroundColor: theme.bg }}
              >
                {theme.code}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-[6px]">
                  <span className="text-[13.5px] font-semibold text-[#2f3a22] truncate">
                    {c.courier_name}
                  </span>
                  {locked && (
                    <span className="text-[9px] font-bold uppercase tracking-wider text-[#a59a7e] bg-white border border-[#e2d4b8] rounded-[5px] px-[5px] py-[2px] shrink-0">
                      🔒 locked
                    </span>
                  )}
                </div>
                <div
                  className={`text-[11px] mt-[1px] ${hasError ? "text-[#b4623f] font-semibold" : "text-[#8a9270]"}`}
                >
                  {hasError
                    ? "Rate is below the base rate — fix before activating"
                    : locked
                      ? `Super Admin has not set the ${c.missing_tiers.join(" & ")} rate`
                      : c.seller
                        ? `Custom rate set · ${visible.length} slab(s)`
                        : `Global rate · ${visible.length} slab(s)`}
                </div>
              </div>

              {draft.enabled && hasRates && (
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((prev) => ({ ...prev, [c.courier_id]: !prev[c.courier_id] }))
                  }
                  className="text-[11px] font-semibold text-[#546b41] border border-[#cbd7b5] bg-[#edf0e4] rounded-md px-2 py-1 hover:bg-[#e0e7ce] transition-colors cursor-pointer"
                >
                  {isOpen ? "▲ Hide rates" : "▼ Set rates"}
                </button>
              )}

              <div
                onClick={() => toggleCourier(c.courier_id)}
                aria-disabled={locked}
                title={
                  locked
                    ? `Cannot be enabled — Super Admin has not set the ${c.missing_tiers.join(" & ")} rate for ${c.courier_name}`
                    : draft.enabled
                      ? "Disable this courier"
                      : "Enable this courier"
                }
                className={`w-[42px] h-[24px] rounded-full p-[3px] transition-colors relative shrink-0 ${
                  locked
                    ? "bg-[#e0d8c6] cursor-not-allowed"
                    : draft.enabled
                      ? "bg-[#546b41] cursor-pointer"
                      : "bg-[#d8cbae] cursor-pointer"
                }`}
              >
                <span
                  className={`absolute top-[3px] w-[18px] h-[18px] rounded-full transition-all ${
                    locked ? "bg-[#f3eee2]" : "bg-white"
                  } ${draft.enabled ? "left-[21px]" : "left-[3px]"}`}
                />
              </div>
            </div>

            {locked && (
              <div className="mt-[10px] pt-[10px] border-t border-dashed border-[#e2d4b8] text-[11.5px] text-[#a9842e]">
                🔒 Set this courier&apos;s {c.missing_tiers.join(" and ")} rate in Super Admin →{" "}
                {c.missing_tiers.includes("base") ? "Base Rate" : "Global Rate"} first. Until then it
                cannot be given to any seller.
              </div>
            )}

            {isOpen && hasRates && (
              <div className="mt-[12px] pt-[12px] border-t border-dashed border-[#e2d4b8]">
                <div className="flex items-center justify-between mb-[8px]">
                  <span className="text-[11px] font-bold text-[#8a9270] uppercase tracking-wider">
                    Seller rate per weight slab
                  </span>
                  <button
                    type="button"
                    onClick={() => resetToGlobal(c.courier_id)}
                    className="bg-transparent text-[11px] font-semibold text-[#8a9270] underline hover:text-[#546b41] cursor-pointer"
                  >
                    Reset to global
                  </button>
                </div>

                <div className="border border-[#e2d4b8] rounded-[9px] overflow-hidden">
                  <div className="grid grid-cols-[64px_1fr_1fr] gap-2 bg-[#faf4e6] border-b border-[#eadfc8] px-[10px] py-[6px] text-[10px] font-bold text-[#8a9270] uppercase tracking-wider">
                    <span>Slab</span>
                    <span>FWD ₹</span>
                    <span>Add. ₹ / 0.50 kg</span>
                  </div>
                  <div className="divide-y divide-[#f0e8d6]">
                    {visible.map((slab) => (
                      <div
                        key={slab.weightSlabKg}
                        className="grid grid-cols-[64px_1fr_1fr] gap-2 px-[10px] py-[8px] items-start"
                      >
                        <span className="text-[12px] font-mono-nb font-semibold text-[#2f3a22] pt-[5px]">
                          {slab.weightSlabKg} kg
                        </span>

                        {(["fwdRate", "addlRate"] as const).map((field) => {
                          const floor = floorOf(slab, field);
                          const invalid = isBelowFloor(slab, field);
                          const atFloor = !invalid && num(slab[field]) <= floor;
                          return (
                            <div key={field} className="flex flex-col gap-[3px]">
                              <div className="flex items-center gap-[5px]">
                                <span
                                  onClick={() => step(c.courier_id, slab.weightSlabKg, field, -1)}
                                  className={`w-[22px] h-[22px] rounded-[6px] border flex items-center justify-center text-[14px] select-none transition-colors ${
                                    atFloor
                                      ? "border-[#eadfc8] text-[#d8cbae] cursor-not-allowed"
                                      : "border-[#e2d4b8] text-[#6b7556] hover:border-[#d8cbae] cursor-pointer"
                                  }`}
                                  title={
                                    atFloor ? `Base rate floor is ₹${floor.toFixed(2)}` : "Decrease"
                                  }
                                >
                                  −
                                </span>
                                <input
                                  type="number"
                                  min={floor}
                                  step="0.01"
                                  value={slab[field]}
                                  onChange={(e) =>
                                    patchSlab(c.courier_id, slab.weightSlabKg, {
                                      [field]: e.target.value,
                                    } as Partial<SlabDraft>)
                                  }
                                  onBlur={() => commit(c.courier_id, slab.weightSlabKg, field)}
                                  className={`w-full min-w-[54px] text-center font-mono-nb text-[13px] font-bold rounded-[6px] py-[3px] outline-none transition-colors ${
                                    invalid
                                      ? "text-[#b4623f] bg-[#fdf3ef] border border-[#b4623f]"
                                      : "text-[#546b41] bg-white border border-[#e2d4b8] focus:border-[#546b41]"
                                  }`}
                                />
                                <span
                                  onClick={() => step(c.courier_id, slab.weightSlabKg, field, 1)}
                                  className="w-[22px] h-[22px] rounded-[6px] border border-[#e2d4b8] flex items-center justify-center text-[14px] cursor-pointer text-[#6b7556] hover:border-[#d8cbae] select-none"
                                  title="Increase"
                                >
                                  +
                                </span>
                              </div>
                              <span
                                className={`text-[10px] font-mono-nb ${
                                  invalid
                                    ? "text-[#b4623f] font-bold"
                                    : atFloor
                                      ? "text-[#a9842e]"
                                      : "text-[#a59a7e]"
                                }`}
                              >
                                {invalid
                                  ? `min ₹${floor.toFixed(2)}`
                                  : `base ₹${floor.toFixed(2)}${atFloor ? " (floor)" : ""}`}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>

                {/* COD is Super Admin territory — shown for reference, not editable. */}
                <div className="grid grid-cols-2 gap-[10px] mt-[10px]">
                  <div className="bg-[#faf4e6] border border-[#eadfc8] rounded-[7px] px-[10px] py-[7px]">
                    <div className="text-[10.5px] font-bold text-[#8a9270] uppercase tracking-wider">
                      COD Charges
                    </div>
                    <div className="text-[13px] font-mono-nb font-bold text-[#2f3a22] mt-[2px]">
                      ₹{draft.codChargeFixed.toFixed(2)}
                    </div>
                  </div>
                  <div className="bg-[#faf4e6] border border-[#eadfc8] rounded-[7px] px-[10px] py-[7px]">
                    <div className="text-[10.5px] font-bold text-[#8a9270] uppercase tracking-wider">
                      COD %
                    </div>
                    <div className="text-[13px] font-mono-nb font-bold text-[#2f3a22] mt-[2px]">
                      {draft.codChargePct}%
                    </div>
                  </div>
                </div>
                <div className="text-[10.5px] text-[#8a9270] mt-[5px]">
                  COD charges are set by Super Admin and apply as-is.
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Turns the drafts into the POST /admin/seller-rates/:sellerId body. */
/**
 * What actually reaches `seller_rates`. With a weight picked in the slab filter,
 * ONE slab is finalised per courier and nothing else is written — that single
 * row is the whole rate card the seller sees after verification.
 */
export function buildSellerRatesPayload(
  drafts: Record<string, CourierDraft>,
  filter: string = SLAB_FILTER_ALL,
) {
  return {
    couriers: Object.values(drafts)
      .filter((d) => d.enabled)
      .map((d) => ({ draft: d, slabs: slabsFor(d, filter) }))
      .filter(({ slabs }) => slabs.length > 0)
      .map(({ draft, slabs }) => ({
        courierId: draft.courierId,
        codChargeFixed: draft.codChargeFixed,
        codChargePct: draft.codChargePct,
        slabs: slabs.map((s) => ({
          weightSlabKg: s.weightSlabKg,
          // Never let a below-floor value leave the client; the API validates too.
          fwdRate: Math.max(s.floorFwd, num(s.fwdRate)),
          addlRate: Math.max(s.floorAddl, num(s.addlRate)),
        })),
      })),
  };
}
