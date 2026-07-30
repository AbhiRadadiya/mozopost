"use client";

/**
 * Courier row + expandable weight slabs.
 *
 * One table serves all three surfaces:
 *   Super Admin  → Base Rate / Global Rate  (onEdit + onDelete passed)
 *   Master Admin → Base Rate                (read-only, no handlers)
 *   Seller       → Shipping Rate Card       (read-only + GST toggle)
 *
 * Every column here — FWD, Add., COD Charges, COD % — is configured by Super
 * Admin only; Master Admin and sellers just read it.
 */

import { Fragment, useState } from "react";
import { CourierRateGroup, applyGst, money, num } from "./types";

const COURIER_THEMES: Record<string, { bg: string; code: string }> = {
  ekart: { bg: "#546b41", code: "EK" },
  delhivery: { bg: "#3a7ca5", code: "DL" },
  shadowfax: { bg: "#a9842e", code: "SF" },
  xpressbees: { bg: "#7a6cf0", code: "XB" },
  bluedart: { bg: "#b4623f", code: "BD" },
  dtdc: { bg: "#ca8a04", code: "DT" },
  ecomexpress: { bg: "#0284c7", code: "EC" },
  amazon_shipping: { bg: "#e28743", code: "AM" },
};

export function courierTheme(code: string, name: string) {
  const key = (code || "").toLowerCase();
  if (COURIER_THEMES[key]) return COURIER_THEMES[key];
  const initials = (name || "")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();
  return { bg: "#8a9270", code: initials || "CR" };
}

interface RateTableProps {
  rates: CourierRateGroup[];
  loading?: boolean;
  /** Pass to show an Edit button per courier. Omit for a read-only table. */
  onEdit?: (group: CourierRateGroup) => void;
  /** Pass to show a Delete button per courier. */
  onDelete?: (group: CourierRateGroup) => void;
  /** GST % applied to displayed rates when `includeGst` is true. */
  gstPercent?: number;
  includeGst?: boolean;
  emptyText?: string;
}

export function RateTable({
  rates,
  loading = false,
  onEdit,
  onDelete,
  gstPercent = 0,
  includeGst = false,
  emptyText = "No rates configured yet.",
}: RateTableProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const showActions = Boolean(onEdit || onDelete);
  const colCount = 4 + (showActions ? 1 : 0);

  const toggle = (id: string) => setOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  const fmt = (v: string | number) => money(applyGst(v, gstPercent, includeGst));

  return (
    <div className="bg-white border border-[#E2D4B8] rounded-[14px] shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[640px]">
          <thead>
            <tr className="bg-[#FAF4E6] border-b border-[#EADFC8] text-[10.5px] text-[#8A9270] uppercase font-bold tracking-wider">
              <th className="py-3 px-5">Courier</th>
              <th className="py-3 px-4 text-center">Weight Slabs</th>
              <th className="py-3 px-4 text-right">COD Charges</th>
              <th className="py-3 px-4 text-right">COD %</th>
              {showActions && <th className="py-3 px-5 text-center w-[110px]">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0E8D6]">
            {loading && (
              <tr>
                <td colSpan={colCount} className="py-16 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <div className="w-7 h-7 rounded-full border-[3px] border-[#546B41]/20 border-t-[#546B41] animate-spin" />
                    <span className="text-xs text-[#8A9270] font-medium">Loading rates…</span>
                  </div>
                </td>
              </tr>
            )}

            {!loading && rates.length === 0 && (
              <tr>
                <td colSpan={colCount} className="py-14 text-center">
                  <div className="flex flex-col items-center">
                    <div className="w-11 h-11 rounded-full bg-[#EDF0E4] text-[#546B41] flex items-center justify-center mb-2.5 font-bold text-lg">
                      ₹
                    </div>
                    <p className="text-[13px] font-semibold text-[#2F3A22]">No rates found</p>
                    <p className="text-[11.5px] text-[#8A9270] mt-0.5">{emptyText}</p>
                  </div>
                </td>
              </tr>
            )}

            {!loading &&
              rates.map((group) => {
                const theme = courierTheme(group.courier_code, group.courier_name);
                const expanded = Boolean(open[group.courier_id]);
                const slabs = group.slabs ?? [];

                return (
                  <Fragment key={group.courier_id}>
                    <tr
                      onClick={() => toggle(group.courier_id)}
                      className="text-[13px] text-[#2F3A22] hover:bg-[#FAF4E6] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-5 font-semibold">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`text-[#8A9270] text-[10px] transition-transform shrink-0 ${expanded ? "rotate-90" : ""}`}
                          >
                            ▶
                          </span>
                          <span
                            className="w-[26px] h-[26px] rounded-md text-white flex items-center justify-center text-[10px] font-bold font-mono-nb shrink-0"
                            style={{ backgroundColor: theme.bg }}
                          >
                            {theme.code}
                          </span>
                          <span className="truncate">{group.courier_name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-mono-nb text-[#6B7556]">
                        {slabs.length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nb">
                        {num(group.cod_charge_fixed) > 0 ? `₹${fmt(group.cod_charge_fixed)}` : "₹0"}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nb text-[#6B7556]">
                        {num(group.cod_charge_pct)}%
                      </td>
                      {showActions && (
                        <td
                          className="py-3 px-5 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-center gap-1.5">
                            {onEdit && (
                              <button
                                onClick={() => onEdit(group)}
                                title="Edit rates"
                                className="rounded-md border border-[#E2D4B8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#546B41] hover:bg-[#EDF0E4] transition-colors cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                            {onDelete && (
                              <button
                                onClick={() => onDelete(group)}
                                title="Remove all rates for this courier"
                                className="rounded-md border border-[#DDBBA8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#B4623F] hover:bg-[#F1E2D8] transition-colors cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>

                    {expanded && (
                      <tr className="bg-[#FFFDF7]">
                        <td colSpan={colCount} className="px-5 py-3">
                          {slabs.length === 0 ? (
                            <div className="text-[12px] text-[#8A9270] py-2">
                              No weight slabs configured for this courier.
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse min-w-[420px]">
                                <thead>
                                  <tr className="text-[10px] text-[#8A9270] uppercase font-bold tracking-wider">
                                    <th className="py-2 pr-4">Weight Slab</th>
                                    <th className="py-2 pr-4 text-right">FWD Rate</th>
                                    <th className="py-2 pr-4 text-right">Add. Rate / 0.50 kg</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#F5EEDD]">
                                  {slabs.map((slab, i) => (
                                    <tr key={slab.id ?? i} className="text-[12.5px] text-[#2F3A22]">
                                      <td className="py-2 pr-4 font-mono-nb">
                                        {num(slab.weight_slab_kg).toFixed(2)} kg
                                      </td>
                                      <td className="py-2 pr-4 text-right font-mono-nb font-semibold">
                                        ₹{fmt(slab.fwd_rate)}
                                      </td>
                                      <td className="py-2 pr-4 text-right font-mono-nb text-[#6B7556]">
                                        ₹{fmt(slab.addl_rate)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
