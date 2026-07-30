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

const floorOf = (slab: SlabDraft, field: RateField): number =>
  field === "fwdRate" ? slab.floorFwd : slab.floorAddl;

/** A value is invalid while it is blank or under the base-rate floor. */
export function isBelowFloor(slab: SlabDraft, field: RateField): boolean {
  const raw = slab[field].trim();
  if (raw === "") return true;
  return num(raw) < floorOf(slab, field);
}

/** True when every enabled courier's rates are at or above their base rate. */
export function areDraftsValid(drafts: Record<string, CourierDraft>): boolean {
  return Object.values(drafts)
    .filter((d) => d.enabled && d.slabs.length > 0)
    .every((d) =>
      d.slabs.every((s) => !isBelowFloor(s, "fwdRate") && !isBelowFloor(s, "addlRate")),
    );
}

/** Base-rate floor for an arbitrary weight — same "nearest slab up" rule as booking. */
function floorFor(base: TierSlabs | null, weightKg: number): { fwd: number; addl: number } {
  if (!base || !base.slabs.length) return { fwd: 0, addl: 0 };
  const sorted = [...base.slabs].sort((a, b) => num(a.weight_slab_kg) - num(b.weight_slab_kg));
  const match = sorted.find((s) => num(s.weight_slab_kg) >= weightKg) ?? sorted[sorted.length - 1];
  return { fwd: num(match.fwd_rate), addl: num(match.addl_rate) };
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
    enabled: c.is_enabled,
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
}

export function CourierRateSetup({ sellerId, drafts, onDraftsChange }: Props) {
  const [couriers, setCouriers] = useState<CourierSetup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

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
        setExpanded(
          Object.fromEntries(list.filter((c) => c.is_enabled).map((c) => [c.courier_id, true])),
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

  const byId = useMemo(
    () => Object.fromEntries(couriers.map((c) => [c.courier_id, c])),
    [couriers],
  );

  function patch(courierId: string, patchObj: Partial<CourierDraft>) {
    onDraftsChange({ ...drafts, [courierId]: { ...drafts[courierId], ...patchObj } });
  }

  function patchSlab(courierId: string, index: number, patchObj: Partial<SlabDraft>) {
    const draft = drafts[courierId];
    if (!draft) return;
    patch(courierId, {
      slabs: draft.slabs.map((s, i) => (i === index ? { ...s, ...patchObj } : s)),
    });
  }

  /** Steps a rate by ₹1 and never goes under the base-rate floor. */
  function step(courierId: string, index: number, field: RateField, delta: number) {
    const slab = drafts[courierId]?.slabs[index];
    if (!slab) return;
    const floor = floorOf(slab, field);
    const next = Math.max(floor, Math.round((num(slab[field]) + delta) * 100) / 100);
    patchSlab(courierId, index, { [field]: next.toString() } as Partial<SlabDraft>);
  }

  /** Normalises "099" → "99" and snaps anything under the floor back up. */
  function commit(courierId: string, index: number, field: RateField) {
    const slab = drafts[courierId]?.slabs[index];
    if (!slab) return;
    const floor = floorOf(slab, field);
    const next = Math.max(floor, num(slab[field]));
    patchSlab(courierId, index, { [field]: next.toString() } as Partial<SlabDraft>);
  }

  function toggleCourier(courierId: string) {
    const draft = drafts[courierId];
    if (!draft) return;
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
      {couriers.map((c) => {
        const draft = drafts[c.courier_id];
        if (!draft) return null;
        const theme = courierTheme(c.courier_code, c.courier_name);
        const isOpen = Boolean(expanded[c.courier_id]) && draft.enabled;
        const hasRates = draft.slabs.length > 0;
        const hasError =
          draft.enabled &&
          draft.slabs.some((s) => isBelowFloor(s, "fwdRate") || isBelowFloor(s, "addlRate"));

        return (
          <div
            key={c.courier_id}
            className={`border rounded-[11px] p-[12px] transition-colors ${
              hasError
                ? "bg-white border-[#b4623f] shadow-sm"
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
                <div className="text-[13.5px] font-semibold text-[#2f3a22] truncate">
                  {c.courier_name}
                </div>
                <div
                  className={`text-[11px] mt-[1px] ${hasError ? "text-[#b4623f] font-semibold" : "text-[#8a9270]"}`}
                >
                  {hasError
                    ? "Rate is below the base rate — fix before activating"
                    : !hasRates
                      ? "No rates configured by Super Admin"
                      : c.seller
                        ? `Custom rate set · ${draft.slabs.length} slab(s)`
                        : `Global rate · ${draft.slabs.length} slab(s)`}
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
                title={draft.enabled ? "Disable this courier" : "Enable this courier"}
                className={`w-[42px] h-[24px] rounded-full p-[3px] cursor-pointer transition-colors relative shrink-0 ${
                  draft.enabled ? "bg-[#546b41]" : "bg-[#d8cbae]"
                }`}
              >
                <span
                  className={`absolute top-[3px] w-[18px] h-[18px] bg-white rounded-full transition-all ${
                    draft.enabled ? "left-[21px]" : "left-[3px]"
                  }`}
                />
              </div>
            </div>

            {draft.enabled && !hasRates && (
              <div className="mt-[10px] pt-[10px] border-t border-dashed border-[#e2d4b8] text-[11.5px] text-[#a9842e]">
                ⚠ Super Admin has not set a Global Rate for this courier — enable it once rates
                exist, otherwise bookings will fail.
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
                    {draft.slabs.map((slab, i) => (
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
                                  onClick={() => step(c.courier_id, i, field, -1)}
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
                                    patchSlab(c.courier_id, i, {
                                      [field]: e.target.value,
                                    } as Partial<SlabDraft>)
                                  }
                                  onBlur={() => commit(c.courier_id, i, field)}
                                  className={`w-full min-w-[54px] text-center font-mono-nb text-[13px] font-bold rounded-[6px] py-[3px] outline-none transition-colors ${
                                    invalid
                                      ? "text-[#b4623f] bg-[#fdf3ef] border border-[#b4623f]"
                                      : "text-[#546b41] bg-white border border-[#e2d4b8] focus:border-[#546b41]"
                                  }`}
                                />
                                <span
                                  onClick={() => step(c.courier_id, i, field, 1)}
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
export function buildSellerRatesPayload(drafts: Record<string, CourierDraft>) {
  return {
    couriers: Object.values(drafts)
      .filter((d) => d.enabled && d.slabs.length > 0)
      .map((d) => ({
        courierId: d.courierId,
        codChargeFixed: d.codChargeFixed,
        codChargePct: d.codChargePct,
        slabs: d.slabs.map((s) => ({
          weightSlabKg: s.weightSlabKg,
          // Never let a below-floor value leave the client; the API validates too.
          fwdRate: Math.max(s.floorFwd, num(s.fwdRate)),
          addlRate: Math.max(s.floorAddl, num(s.addlRate)),
        })),
      })),
  };
}
