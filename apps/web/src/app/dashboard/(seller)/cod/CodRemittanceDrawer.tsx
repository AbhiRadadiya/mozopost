"use client";

import { useState, useEffect } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Drawer } from "@mui/material";

type OrderItem = {
  orderId: string;
  mozopost_order_id: string;
  awb_number: string;
  order_date: string;
  cod_collected: number;
};

export default function CodRemittanceDrawer({
  open,
  remittanceId,
  onClose,
}: {
  open: boolean;
  remittanceId: string | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [remittance, setRemittance] = useState<any>(null);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open && remittanceId) {
      loadData();
    } else {
      setRemittance(null);
      setOrders([]);
    }
  }, [open, remittanceId]);

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(`/cod/${remittanceId}`);
      setRemittance(data.remittance);
      setOrders(data.orders);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function formatDateShort(d: string | null) {
    if (!d) return "—";
    return new Date(d).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  return (
    <Drawer anchor="right" open={open} onClose={onClose}>
      <div className="h-full bg-white flex flex-col" style={{ width: "100vw", maxWidth: "42rem" }}>
        {/* Header */}
        <div className="flex items-center justify-between px-7 py-5 border-b border-[#E2D4B8] bg-[#FAF4E6] shrink-0">
          <div>
            <h2 className="text-[19px] font-bold text-[#2F3A22]">Remittance Details</h2>
            {remittance && (
              <p className="text-xs text-[#8A9270] font-mono mt-1">ID: {remittance.id}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white border border-[#E2D4B8] text-[#8A9270] hover:bg-[#F9F5EC] hover:text-[#2F3A22] flex items-center justify-center transition-colors shadow-sm"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm font-bold text-[#A84A3B]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <svg className="animate-spin w-6 h-6 text-[#546B41]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
                <path d="M12 2a10 10 0 0110 10" />
              </svg>
            </div>
          ) : remittance ? (() => {
            const totalCollected = Number(remittance.total_cod_amount);
            const netSettled     = Number(remittance.net_amount);
            const deductions     = +(totalCollected - netSettled).toFixed(2);
            const isSettled      = remittance.status === "settled";

            return (
              <>
                {/* Summary Cards */}
                <div className={`grid gap-4 ${deductions > 0 ? "grid-cols-3" : "grid-cols-2"}`}>
                  <div className="bg-[#FAF4E6] border border-[#E2D4B8] rounded-xl p-5 shadow-sm">
                    <div className="text-[11px] text-[#8A9270] uppercase tracking-widest font-bold">
                      COD Collected
                    </div>
                    <div className="text-[22px] font-bold font-mono text-[#2F3A22] mt-2">
                      ₹{totalCollected.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </div>
                  </div>

                  <div className="bg-white border border-[#E2D4B8] rounded-xl p-5 shadow-sm" style={{ borderTop: "3px solid #546B41" }}>
                    <div className="text-[11px] text-[#8A9270] uppercase tracking-widest font-bold">
                      Net Settled
                    </div>
                    <div className="text-[22px] font-bold font-mono text-[#546B41] mt-2">
                      ₹{netSettled.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </div>
                  </div>

                  {deductions > 0 && (
                    <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 shadow-sm">
                      <div className="text-[11px] text-[#991B1B] uppercase tracking-widest font-bold">
                        Deductions
                      </div>
                      <div className="text-[14px] text-[#8A9270] mt-1 leading-snug">
                        Cycle Charges {remittance.charge_pct != null ? `(${remittance.charge_pct}%)` : ""} & Platform Deductions
                      </div>
                      <div className="text-[22px] font-bold font-mono text-[#DC2626] mt-2">
                        -₹{deductions.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Status Info */}
                <div className="bg-white border border-[#E2D4B8] rounded-xl p-5 shadow-sm space-y-3.5 text-[13.5px]">
                  <div className="flex justify-between border-b border-dashed border-[#E2D4B8] pb-2.5">
                    <span className="text-[#8A9270] font-medium">Status</span>
                    <span className={`font-bold uppercase tracking-wider text-[11px] px-2 py-0.5 rounded-full ${isSettled ? "bg-[#ECFDF5] text-[#059669]" : "bg-[#FFFBEB] text-[#D97706]"}`}>
                      {remittance.status}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-dashed border-[#E2D4B8] pb-2.5">
                    <span className="text-[#8A9270] font-medium">Cycle</span>
                    <span className="font-bold text-[#2F3A22]">{remittance.payment_cycle || "—"}</span>
                  </div>
                  <div className="flex justify-between border-b border-dashed border-[#E2D4B8] pb-2.5">
                    <span className="text-[#8A9270] font-medium">Due Date</span>
                    <span className="font-bold text-[#2F3A22]">{formatDateShort(remittance.due_date)}</span>
                  </div>
                  <div className="flex justify-between border-b border-dashed border-[#E2D4B8] pb-2.5">
                    <span className="text-[#8A9270] font-medium">Settled At</span>
                    <span className="font-bold text-[#2F3A22]">{formatDateShort(remittance.settled_at)}</span>
                  </div>
                  <div className="flex justify-between pb-1">
                    <span className="text-[#8A9270] font-medium">Bank / UTR</span>
                    <span className="font-bold font-mono text-[#2F3A22]">{remittance.utr_number || "—"}</span>
                  </div>
                </div>

                {/* Orders Table */}
                <div>
                  <h3 className="text-[15px] font-bold text-[#2F3A22] mb-3">Order Breakdown ({orders.length})</h3>
                  <div className="bg-white border border-[#E2D4B8] rounded-xl shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm whitespace-nowrap">
                        <thead className="bg-[#FAF4E6] border-b border-[#E2D4B8]">
                          <tr>
                            <th className="px-5 py-3.5 text-left text-[10px] tracking-wider font-bold text-[#8A9270] uppercase">Order / AWB</th>
                            <th className="px-5 py-3.5 text-right text-[10px] tracking-wider font-bold text-[#8A9270] uppercase">COD Collected</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2D4B8]">
                          {orders.map((o) => (
                            <tr key={o.orderId || o.mozopost_order_id} className="hover:bg-[#FAF4E6]/50 transition-colors">
                              <td className="px-5 py-3.5">
                                <div className="font-bold text-[#2F3A22]">{o.mozopost_order_id}</div>
                                <div className="text-[11.5px] font-mono text-[#8A9270] mt-0.5">{o.awb_number || "—"}</div>
                              </td>
                              <td className="px-5 py-3.5 text-right font-mono font-semibold text-[#2F3A22]">
                                ₹{Number(o.cod_collected).toFixed(2)}
                              </td>
                            </tr>
                          ))}
                          {orders.length === 0 && (
                            <tr>
                              <td colSpan={2} className="px-5 py-10 text-center text-[13px] text-[#8A9270]">
                                No orders linked to this remittance.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* Deduction explanation for settled batches */}
                {isSettled && deductions > 0 && (
                  <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[12px] text-[#78350F]">
                    <div className="font-bold mb-1">Why is the net amount lower than collected?</div>
                    <p>
                      You are on a <strong>Billing Mode</strong> account. Your freight charges are billed on credit.
                      At the time of settlement, <strong>₹{deductions.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong> of
                      outstanding freight charges were recovered from this COD amount.
                    </p>
                  </div>
                )}
              </>
            );
          })() : null}
        </div>
      </div>
    </Drawer>
  );
}
