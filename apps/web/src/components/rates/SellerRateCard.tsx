"use client";

/**
 * Seller-facing rate card.
 *
 * The admin `RateTable` is built for CRUD — click-to-expand rows, action
 * columns. A seller only ever reads, and what they actually want to know is
 * "what do I pay for a parcel of this weight". So each courier gets a card
 * with its slabs laid out as tiles: "Up to 1 kg → ₹75". That mirrors how the
 * booking engine picks a slab (smallest slab ≥ billed weight), so the number
 * on screen is the number that gets debited.
 */

import { CourierRateGroup, money, num } from "./types";
import { courierTheme } from "./RateTable";

interface SellerRateCardProps {
  rates: CourierRateGroup[];
  loading?: boolean;
  emptyText?: string;
}

/**
 * Rates are shown exactly as configured — the fixed freight, no GST applied.
 * The old "Include GST" toggle let the same row read two different numbers,
 * which made the card ambiguous; GST is added at booking and appears on the
 * invoice instead.
 */
export function SellerRateCard({
  rates,
  loading = false,
  emptyText = "No rates configured for your account yet. Contact support.",
}: SellerRateCardProps) {
  const fmt = (v: string | number) => money(v);

  return (
    <div className="w-full">
      {/* ── Section header ─────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-[14px]">
        <div>
          <div className="text-[15px] font-bold text-[#2F3A22] tracking-tight">
            Shipping Rate Card
          </div>
          <div className="text-[12px] text-[#8A9270] mt-[3px]">
            You are charged the smallest slab that covers your billed weight
          </div>
        </div>
      </div>

      {/* ── Loading ────────────────────────────────────────── */}
      {loading && (
        <div className="bg-white border border-[#E2D4B8] rounded-[14px] py-[52px] flex flex-col items-center gap-[10px]">
          <div className="w-8 h-8 rounded-full border-[3px] border-[#546B41]/20 border-t-[#546B41] animate-spin" />
          <span className="text-[12px] text-[#8A9270] font-medium">Loading your rates…</span>
        </div>
      )}

      {/* ── Empty ──────────────────────────────────────────── */}
      {!loading && rates.length === 0 && (
        <div className="bg-white border border-[#E2D4B8] rounded-[14px] py-[48px] flex flex-col items-center">
          <div className="w-[46px] h-[46px] rounded-full bg-[#EDF0E4] text-[#546B41] flex items-center justify-center mb-[10px] text-[20px] font-bold">
            ₹
          </div>
          <div className="text-[13.5px] font-semibold text-[#2F3A22]">No rates found</div>
          <div className="text-[12px] text-[#8A9270] mt-[3px]">{emptyText}</div>
        </div>
      )}

      {/* ── Courier cards ──────────────────────────────────── */}
      {!loading && rates.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-[14px]">
          {rates.map((group) => {
            const theme = courierTheme(group.courier_code, group.courier_name);
            const slabs = [...(group.slabs ?? [])].sort(
              (a, b) => num(a.weight_slab_kg) - num(b.weight_slab_kg),
            );
            const codFixed = num(group.cod_charge_fixed);
            const codPct = num(group.cod_charge_pct);
            /** Super Admin has the courier down platform-wide. */
            const down = group.courier_available === false;

            return (
              <div
                key={group.courier_id}
                className={`border rounded-[14px] overflow-hidden shadow-sm transition-colors ${
                  down
                    ? "bg-[#F6F2E8] border-[#E7E0CF] opacity-75"
                    : "bg-white border-[#E2D4B8] hover:border-[#D8CBAE]"
                }`}
              >
                {/* Courier header */}
                <div className="flex items-center gap-[11px] px-[16px] py-[12px] bg-[#FAF4E6] border-b border-[#EADFC8]">
                  <span
                    className="w-[34px] h-[34px] rounded-[9px] text-white flex items-center justify-center text-[12px] font-bold font-mono-nb shrink-0"
                    style={{ backgroundColor: down ? "#A59A7E" : theme.bg }}
                  >
                    {theme.code}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-[14px] font-bold truncate ${down ? "text-[#8A9270]" : "text-[#2F3A22]"}`}
                    >
                      {group.courier_name}
                    </div>
                    {down ? (
                      <div className="flex items-center gap-[5px] mt-[2px]">
                        <span className="w-[6px] h-[6px] rounded-full bg-[#B4623F] shrink-0" />
                        <span className="text-[11px] font-semibold text-[#B4623F]">
                          Courier service is down
                        </span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#8A9270] mt-[1px]">
                        {slabs.length} weight slab{slabs.length === 1 ? "" : "s"}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-[3px] shrink-0">
                    <span className="text-[9.5px] font-bold text-[#8A9270] uppercase tracking-wider">
                      COD Charges
                    </span>
                    <span className="text-[12px] font-mono-nb font-bold text-[#AE5A3E]">
                      {codFixed > 0 ? `₹${fmt(group.cod_charge_fixed)}` : "₹0"}
                      {codPct > 0 && (
                        <span className="text-[#8A9270] font-medium"> · {codPct}%</span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Slab tiles */}
                <div className="p-[14px]">
                  {slabs.length === 0 ? (
                    <div className="text-[12px] text-[#8A9270] py-[8px] text-center">
                      No weight slabs configured for this courier.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-[10px]">
                      {slabs.map((slab, i) => (
                        <div
                          key={slab.id ?? i}
                          className="rounded-[10px] border border-[#EADFC8] bg-[#FFFDF7] px-[10px] py-[10px] text-center"
                        >
                          <div className="text-[9.5px] font-bold text-[#A59A7E] uppercase tracking-wider">
                            Up to
                          </div>
                          <div className="text-[12px] font-semibold text-[#6B7556] font-mono-nb mt-[1px]">
                            {num(slab.weight_slab_kg).toFixed(2)} kg
                          </div>
                          <div className="text-[19px] font-bold text-[#546B41] font-mono-nb leading-tight mt-[5px]">
                            ₹{fmt(slab.fwd_rate)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
