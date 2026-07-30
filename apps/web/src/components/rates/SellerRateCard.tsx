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

import { CourierRateGroup, applyGst, money, num } from "./types";
import { courierTheme } from "./RateTable";

interface SellerRateCardProps {
  rates: CourierRateGroup[];
  loading?: boolean;
  gstPercent: number;
  includeGst: boolean;
  onIncludeGstChange: (next: boolean) => void;
  emptyText?: string;
}

export function SellerRateCard({
  rates,
  loading = false,
  gstPercent,
  includeGst,
  onIncludeGstChange,
  emptyText = "No rates configured for your account yet. Contact support.",
}: SellerRateCardProps) {
  const fmt = (v: string | number) => money(applyGst(v, gstPercent, includeGst));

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

        <button
          type="button"
          onClick={() => onIncludeGstChange(!includeGst)}
          className={`flex items-center gap-[9px] rounded-[9px] border px-[12px] py-[8px] transition-colors cursor-pointer shrink-0 ${
            includeGst
              ? "bg-[#EDF0E4] border-[#CBD7B5]"
              : "bg-white border-[#E2D4B8] hover:border-[#D8CBAE]"
          }`}
        >
          <span
            className={`relative w-[34px] h-[20px] rounded-full transition-colors shrink-0 ${
              includeGst ? "bg-[#546B41]" : "bg-[#D8CBAE]"
            }`}
          >
            <span
              className={`absolute top-[2px] left-[2px] w-[16px] h-[16px] bg-white rounded-full transition-transform ${
                includeGst ? "translate-x-[14px]" : "translate-x-0"
              }`}
            />
          </span>
          <span
            className={`text-[12px] font-semibold whitespace-nowrap ${
              includeGst ? "text-[#546B41]" : "text-[#6B7556]"
            }`}
          >
            Include {gstPercent}% GST
          </span>
        </button>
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

            return (
              <div
                key={group.courier_id}
                className="bg-white border border-[#E2D4B8] rounded-[14px] overflow-hidden shadow-sm hover:border-[#D8CBAE] transition-colors"
              >
                {/* Courier header */}
                <div className="flex items-center gap-[11px] px-[16px] py-[12px] bg-[#FAF4E6] border-b border-[#EADFC8]">
                  <span
                    className="w-[34px] h-[34px] rounded-[9px] text-white flex items-center justify-center text-[12px] font-bold font-mono-nb shrink-0"
                    style={{ backgroundColor: theme.bg }}
                  >
                    {theme.code}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold text-[#2F3A22] truncate">
                      {group.courier_name}
                    </div>
                    <div className="text-[11px] text-[#8A9270] mt-[1px]">
                      {slabs.length} weight slab{slabs.length === 1 ? "" : "s"}
                    </div>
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
