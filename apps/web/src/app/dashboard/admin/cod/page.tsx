"use client";

import { useEffect, useState, useMemo } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";

interface Settlement {
  id: string;
  business_name: string;
  payment_cycle?: string;
  early_cod_fee_pct?: string | number;
  status: string;
  total_cod_amount: string;
  wallet_due: string;
  adjustments: string;
  credit_used: string;
  net_amount: string;
  created_at: string;
}

const fmtKpi = (n: number) => {
  if (n === 0) return "—";
  const a = Math.abs(n);
  let s;
  if (a >= 100000) s = "₹" + (a / 100000).toFixed(2).replace(/\.00$/, "") + "L";
  else if (a >= 1000) s = "₹" + (a / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  else s = "₹" + a.toFixed(0);
  return (n < 0 ? "−" : "") + s;
};

const fmtAmt = (n: number) => {
  if (n === 0) return "—";
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);
};

export default function CodSettlementsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [search, setSearch] = useState("");
  const [kpis, setKpis] = useState({ settled30d: 0 });

  // UTR Modal state
  const [activeBatch, setActiveBatch] = useState<Settlement | null>(null);
  const [utrValue, setUtrValue] = useState("");
  const [utrMode, setUtrMode] = useState("NEFT");
  const [settling, setSettling] = useState(false);

  const [activeTab, setActiveTab] = useState<"due" | "upcoming" | "history">("due");
  const [upcomingSellers, setUpcomingSellers] = useState<any[]>([]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      load(false);
    }, 400);
    return () => clearTimeout(delayDebounceFn);
  }, [search, activeTab]);

  useEffect(() => {
    const intervalId = setInterval(() => load(true), 15000);
    return () => clearInterval(intervalId);
  }, [search, activeTab]);

  async function load(isPolling = false) {
    if (!isPolling) setLoading(true);
    try {
      if (activeTab === "due") {
        const qs = new URLSearchParams();
        if (search) qs.append("search", search);
        qs.append("status", "pending");
        
        const { data } = await api.get(`/admin/cod?${qs.toString()}`);
        setSettlements(data.remittances || []);
        if (data.kpis) setKpis(data.kpis);
      } else if (activeTab === "history") {
        const qs = new URLSearchParams();
        if (search) qs.append("search", search);
        qs.append("status", "settled");
        
        const { data } = await api.get(`/admin/cod?${qs.toString()}`);
        setSettlements(data.remittances || []);
        if (data.kpis) setKpis(data.kpis);
      } else {
        const { data } = await api.get(`/admin/cod/upcoming`);
        setUpcomingSellers(data.sellers || []);
      }
    } catch (err) {
      if (!isPolling) setError(apiErrorMessage(err));
    } finally {
      if (!isPolling) setLoading(false);
    }
  }

  // Derived calculations
  const netFor = (c: Settlement) => {
    const gross = parseFloat(c.total_cod_amount || c.net_amount || "0");
    if (c.status === 'settled') {
      return parseFloat(c.net_amount || "0");
    }
    const pct = parseFloat(c.early_cod_fee_pct?.toString() || "0");
    const fee = gross * (pct / 100);
    return gross - fee;
  };

  const handleSettle = async () => {
    if (!activeBatch) return;
    setSettling(true);
    try {
      await api.patch(`/admin/cod/${activeBatch.id}/status`, {
        status: "settled",
        utrNumber: utrValue,
        paymentMode: utrMode,
        netAmount: netFor(activeBatch),
      });
      setSuccess(`Batch settled successfully!`);
      setActiveBatch(null);
      load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSettling(false);
    }
  };

  const pendingCOD = settlements.filter(s => s.status === 'pending');
  const settledCOD = settlements.filter(s => s.status === 'settled');

  // KPIs
  const pendingNetPayout = pendingCOD.reduce((sum, c) => sum + netFor(c), 0);
  const settled30d = kpis.settled30d;



  const handleConfirmSettle = async () => {
    if (!activeBatch || !utrValue) return;
    setSettling(true);
    setError("");
    setSuccess("");
    try {
      await api.patch(`/admin/cod/${activeBatch.id}/status`, {
        status: "settled",
        utrNumber: utrValue,
        paymentMode: utrMode,
        netAmount: netFor(activeBatch),
      });
      setSuccess(`${activeBatch.business_name} settled successfully!`);
      setActiveBatch(null);
      setUtrValue("");
      await load(true);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSettling(false);
    }
  };

  // UTR keypad logic
  const utrKeypad = ["UTR", "2026", "CITI", "HDFC", "0630", "N0", "8842", "1175"];
  const handleKeypad = (k: string) => setUtrValue(v => v + k);

  const C = { ink: "#2F3A22", accent: "#546B41", warn: "#CA8A04", danger: "#DC2626", border: "#E2D4B8" };

  return (
    <div className="animate-fade-up mx-auto pb-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#2F3A22]">COD Settlements</h1>
          <p className="text-[13px] text-[#8A9270] mt-1">
            Manage and settle seller COD remittances.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A9270]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="11" cy="11" r="8"/>
              <path d="M21 21l-4.35-4.35"/>
            </svg>
            <input
              type="text"
              placeholder="Search batches..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-4 py-2 text-sm border border-[#E2D4B8] rounded-xl bg-white outline-none focus:border-[#546B41] w-[260px] shadow-sm text-[#2F3A22] placeholder:text-[#8A9270]"
            />
          </div>
          <button
            onClick={() => load(false)}
            className="px-5 py-2 text-sm border border-[#E2D4B8] text-[#546B41] font-bold rounded-xl hover:bg-[#FAF4E6] transition-colors shadow-sm bg-white"
          >
            ↻ Refresh
          </button>
        </div>
      </div>

      {(error || success) && (
        <div className={`p-4 rounded-xl text-sm font-semibold border ${error ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]' : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'}`}>
          {error ? `⚠ ${error}` : `✓ ${success}`}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-[13px] mt-5">
        {[
          { label: "Pending net payout", value: fmtKpi(pendingNetPayout), sub: `${pendingCOD.length} batches to settle`, color: C.warn, accent: C.warn },
          { label: "Settled (30d)", value: fmtKpi(settled30d), sub: "historical", color: C.accent, accent: C.accent },
        ].map((k, i) => (
          <div key={i} className="bg-white border border-[#E2D4B8] rounded-[12px] p-4" style={{ borderTop: `2px solid ${k.accent}` }}>
            <div className="text-[11px] text-[#8A9270]">{k.label}</div>
            <div className="text-[22px] font-bold font-mono mt-2" style={{ color: k.color }}>{k.value}</div>
            <div className="text-[11px] text-[#8A9270] mt-1">{k.sub}</div>
          </div>
        ))}
      </div>



      {/* Tabs */}
      <div className="flex border-b border-[#E2D4B8] mb-4 gap-6 mt-6">
        <button
          onClick={() => setActiveTab("due")}
          className={`pb-2 text-[14px] font-bold transition-colors border-b-2 ${
            activeTab === "due" ? "border-[#546B41] text-[#2F3A22]" : "border-transparent text-[#8A9270] hover:text-[#2F3A22]"
          }`}
        >
          Due & Overdue
        </button>
        <button
          onClick={() => setActiveTab("upcoming")}
          className={`pb-2 text-[14px] font-bold transition-colors border-b-2 ${
            activeTab === "upcoming" ? "border-[#546B41] text-[#2F3A22]" : "border-transparent text-[#8A9270] hover:text-[#2F3A22]"
          }`}
        >
          Upcoming (Unbilled)
        </button>
        <button
          onClick={() => setActiveTab("history")}
          className={`pb-2 text-[14px] font-bold transition-colors border-b-2 ${
            activeTab === "history" ? "border-[#546B41] text-[#2F3A22]" : "border-transparent text-[#8A9270] hover:text-[#2F3A22]"
          }`}
        >
          History
        </button>
      </div>

      <div className="bg-white border border-[#E2D4B8] rounded-[14px] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          {activeTab === "upcoming" ? (
            <table className="w-full text-left">
              <thead>
                <tr className="bg-[#FAF4E6] border-b border-[#EADFC8] text-[10px] text-[#8A9270] uppercase tracking-wider">
                  <th className="px-5 py-3 font-semibold w-[30%]">Seller</th>
                  <th className="px-5 py-3 font-semibold text-right w-[15%]">Cycle</th>
                  <th className="px-5 py-3 font-semibold text-right w-[15%]">Early COD Fee %</th>
                  <th className="px-5 py-3 font-semibold text-right w-[15%]">Unremitted Orders</th>
                  <th className="px-5 py-3 font-semibold text-right w-[20%]">Total COD Collected</th>
                  <th className="px-5 py-3 font-semibold text-right w-[20%]">Next Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8D6]">
                {loading && upcomingSellers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-[#8A9270]">Loading sellers...</td>
                  </tr>
                ) : upcomingSellers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-[#8A9270]">No upcoming unbilled orders.</td>
                  </tr>
                ) : (
                  upcomingSellers.map((seller) => (
                    <tr key={seller.seller_id} className="text-[13px] hover:bg-[#FAF4E6]/30 transition-colors">
                      <td className="px-5 py-3">
                        <div className="font-semibold text-[#2F3A22]">{seller.business_name}</div>
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">
                        {seller.payment_cycle ? seller.payment_cycle.toUpperCase().replace('D', 'D+') : "D+2"}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">
                        {parseFloat(seller.early_cod_fee_pct || "0") > 0 ? `${parseFloat(seller.early_cod_fee_pct)}%` : "—"}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">
                        {seller.unremitted_orders}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">
                        {fmtAmt(parseFloat(seller.total_cod_collected))}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-[#8A9270]">
                        {seller.next_due_date ? new Date(seller.next_due_date).toLocaleDateString() : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="bg-[#FAF4E6] border-b border-[#EADFC8] text-[10px] text-[#8A9270] uppercase tracking-wider">
                  <th className="px-5 py-3 font-semibold w-[25%]">Seller</th>
                  <th className="px-5 py-3 font-semibold text-right w-[20%]">Gross COD</th>
                  <th className="px-5 py-3 font-semibold text-right w-[20%]">Net payout</th>
                  <th className="px-5 py-3 w-[11%]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8D6]">
                {loading && settlements.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-10 text-center text-sm text-[#8A9270]">Loading batches...</td>
                  </tr>
                ) : settlements.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-10 text-center text-sm text-[#8A9270]">No batches found.</td>
                  </tr>
                ) : (
                  settlements.map((c) => {
                    const gross = parseFloat(c.total_cod_amount || c.net_amount || "0");
                    const net = netFor(c);

                    return (
                      <tr key={c.id} className="text-[13px] hover:bg-[#FAF4E6]/30 transition-colors group">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-7 h-7 rounded-md bg-[#EDF0E4] text-[#546B41] flex items-center justify-center text-[10px] font-bold font-mono shrink-0">
                              {c.business_name.substring(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-[#2F3A22] truncate">{c.business_name}</div>
                              <div className="flex gap-2 items-center mt-0.5">
                                <div className="text-[10px] text-[#A59A7E] font-mono border border-[#EADFC8] px-1 rounded-sm bg-[#FAF4E6]">Cycle: {c.payment_cycle || 'D2'}</div>
                                {parseFloat(c.early_cod_fee_pct?.toString() || "0") > 0 && (
                                  <div className="text-[10px] text-[#C06038] font-mono border border-[#EACEC3] px-1 rounded-sm bg-[#FBF0EC]">Early Fee: {c.early_cod_fee_pct}%</div>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">
                          {fmtAmt(gross)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-bold text-[#546B41]">
                          {fmtAmt(net)}
                        </td>
                        <td className="px-5 py-3">
                          {c.status === 'settled' ? (
                            <span className="text-[11.5px] text-[#546B41] font-bold block text-center">✓ Paid</span>
                          ) : (
                            <button
                              onClick={() => {
                                setActiveBatch(c);
                                setUtrValue("");
                                setUtrMode("NEFT");
                              }}
                              className="w-full bg-[#546B41] text-[#FFF8EC] rounded-lg py-1.5 text-[12px] font-semibold hover:bg-[#63794E] transition-colors shadow-sm"
                            >
                              Settle
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Settle UTR Modal */}
      <Modal
        isOpen={!!activeBatch}
        onClose={() => setActiveBatch(null)}
        title=""
        width="420px"
        bodyClassName="p-0"
        customHeader={activeBatch ? (
          <div className="px-6 py-5 border-b border-[#EADFC8] bg-[#FAF4E6] flex items-start justify-between">
            <div>
              <div className="text-[16px] font-bold text-[#2F3A22]">Settle {activeBatch.business_name}</div>
              <div className="text-[12px] text-[#8A9270] mt-1 font-medium">Batch BAT-{activeBatch.id.substring(0, 4).toUpperCase()}</div>
            </div>
            <button
              onClick={() => setActiveBatch(null)}
              className="text-[#8A9270] hover:text-[#2F3A22] transition-colors p-1 -mr-1"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>
        ) : null}
      >
        {activeBatch && (() => {
          const gross = parseFloat(activeBatch.total_cod_amount || activeBatch.net_amount || "0");
          const net = netFor(activeBatch);

          const fee = gross - net;

          const breakdowns = [
            { label: "COD collected", value: fmtAmt(gross), color: C.ink, weight: 600 }
          ];

          if (fee > 0) {
            breakdowns.push({ label: `Early COD Fee (${activeBatch.early_cod_fee_pct}%)`, value: `-${fmtAmt(fee)}`, color: C.danger, weight: 500 });
          }

          return (
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <div className="text-[12px] text-[#8A9270] uppercase tracking-wider font-semibold mb-1">Net Payout</div>
                  <div className="text-[28px] font-bold font-mono text-[#546B41] leading-none">{fmtAmt(net)}</div>
                </div>
              </div>

              {/* Breakdown */}
              <div className="space-y-2.5 mb-6 bg-[#FAF4E6]/50 rounded-xl p-4 border border-[#F0E8D6]">
                {breakdowns.map((b, i) => (
                  <div key={i} className="flex justify-between items-center text-[13px]">
                    <span className="text-[#6B7556]">{b.label}</span>
                    <span className="font-mono" style={{ color: b.color, fontWeight: b.weight }}>{b.value}</span>
                  </div>
                ))}
              </div>

              <div className="mb-4">
                <div className="text-[12px] font-bold text-[#6B7556] mb-2">Payment Mode</div>
                <div className="flex gap-2">
                  {["NEFT", "IMPS", "RTGS"].map(m => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setUtrMode(m)}
                      className={`flex-1 py-2 text-[13px] rounded-lg border text-center transition-colors ${
                        utrMode === m 
                          ? "border-[#546B41] bg-[#EDF0E4] text-[#546B41] font-semibold" 
                          : "border-[#E2D4B8] bg-white text-[#6B7556] hover:bg-[#FAF4E6]"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mb-6">
                <div className="text-[12px] font-bold text-[#6B7556] mb-2">UTR Number</div>
                <div className="relative">
                  <input
                    type="text"
                    value={utrValue}
                    onChange={(e) => setUtrValue(e.target.value.toUpperCase())}
                    className="w-full px-4 py-3 text-sm font-bold font-mono tracking-widest border border-[#E2D4B8] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/20 uppercase"
                    placeholder="ENTER UTR..."
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1">
                    <button
                      type="button"
                      onClick={() => setUtrValue("")}
                      className="text-[10px] font-bold text-[#8A9270] bg-[#FAF4E6] px-2 py-1 rounded-md hover:text-[#2F3A22]"
                    >
                      CLEAR
                    </button>
                  </div>
                </div>
              </div>

              {/* Simulated Keypad for prototype fidelity */}
              <div className="grid grid-cols-4 gap-2 mb-6">
                {utrKeypad.map(k => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleKeypad(k)}
                    className="py-1.5 text-[11px] font-bold font-mono text-[#6B7556] bg-white border border-[#E2D4B8] rounded-md hover:bg-[#FAF4E6] hover:text-[#2F3A22] transition-colors shadow-sm"
                  >
                    {k}
                  </button>
                ))}
              </div>

              <button
                onClick={handleConfirmSettle}
                disabled={settling || !utrValue.trim()}
                className={`w-full py-3 text-[14px] font-bold rounded-[9px] transition-colors ${
                  utrValue.trim()
                    ? "bg-[#546B41] text-[#FFF8EC] hover:bg-[#435534] shadow-sm"
                    : "bg-[#EDF0E4] text-[#8A9270] cursor-not-allowed"
                }`}
              >
                {settling ? "Processing..." : utrValue.trim() ? `Confirm net payout · ${fmtAmt(netFor(activeBatch))}` : "Enter UTR to confirm"}
              </button>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
