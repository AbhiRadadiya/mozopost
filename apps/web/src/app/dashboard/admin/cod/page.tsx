"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";

interface Settlement {
  id: string;
  business_name: string;
  payment_cycle?: string;
  billing_mode?: string;
  status: string;
  total_cod_amount: string;
  net_amount: string;
  due_date?: string;
  settled_at?: string;
  utr_number?: string;
  created_at: string;
}

interface CycleRequest {
  id: string;
  seller_id: string;
  business_name: string;
  seller_email: string;
  current_cycle: string;
  current_seller_cycle: string;
  requested_cycle: string;
  reason: string | null;
  status: string;
  admin_note: string | null;
  created_at: string;
}

const CYCLE_LABEL: Record<string, string> = {
  D1:"D+1", D2:"D+2", D3:"D+3", D4:"D+4", D5:"D+5", D6:"D+6", D7:"D+7", weekly:"Weekly",
};

const fmtKpi = (n: number) => {
  if (n === 0) return "—";
  const a = Math.abs(n);
  let s;
  if (a >= 100000) s = "₹" + (a / 100000).toFixed(2).replace(/\.00$/, "") + "L";
  else if (a >= 1000) s = "₹" + (a / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  else s = "₹" + a.toFixed(0);
  return (n < 0 ? "−" : "") + s;
};

const fmtAmt = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n);

function BillingModeBadge({ mode }: { mode?: string }) {
  const isBilling = mode === "billing";
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border ${
      isBilling
        ? "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]"
        : "bg-[#EDF0E4] text-[#546B41] border-[#CBD7B5]"
    }`}>
      <span className={`w-1 h-1 rounded-full ${isBilling ? "bg-[#F59E0B]" : "bg-[#546B41]"}`} />
      {isBilling ? "Billing" : "Wallet"}
    </span>
  );
}

export default function CodSettlementsPage() {
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState("");
  const [success, setSuccess]   = useState("");

  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [search, setSearch]     = useState("");
  const [kpis, setKpis]         = useState({ settled30d: 0, totalPending: 0, pendingCount: 0 });

  // UTR Modal state
  const [activeBatch, setActiveBatch] = useState<Settlement | null>(null);
  const [utrValue, setUtrValue] = useState("");
  const [utrMode, setUtrMode]   = useState("NEFT");
  const [settling, setSettling] = useState(false);

  const [activeTab, setActiveTab] = useState<"due" | "upcoming" | "history" | "cycle-requests">("due");
  const [upcomingSellers, setUpcomingSellers] = useState<any[]>([]);

  // Cycle Requests state
  const [cycleRequests, setCycleRequests] = useState<CycleRequest[]>([]);
  const [reviewId, setReviewId]     = useState<string | null>(null);
  const [reviewAction, setReviewAction] = useState<"approved"|"rejected">("approved");
  const [reviewNote, setReviewNote] = useState("");
  const [reviewing, setReviewing]   = useState(false);

  useEffect(() => {
    const t = setTimeout(() => load(false), 400);
    return () => clearTimeout(t);
  }, [search, activeTab]);

  useEffect(() => {
    const t = setInterval(() => load(true), 15000);
    return () => clearInterval(t);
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
      } else if (activeTab === "upcoming") {
        const { data } = await api.get(`/admin/cod/upcoming`);
        setUpcomingSellers(data.sellers || []);
      } else if (activeTab === "cycle-requests") {
        const { data } = await api.get(`/admin/cod/cycle-requests`);
        setCycleRequests(data.requests || []);
      }
    } catch (err) {
      if (!isPolling) setError(apiErrorMessage(err));
    } finally {
      if (!isPolling) setLoading(false);
    }
  }

  // Net is computed on the backend (cron sets it to gross - cycle charge).
  // Settlement adds freight deduction for billing mode on the backend, 
  // but frontend can just show the cron-computed net_amount for pending batches.
  const netFor = (c: Settlement) => {
    return parseFloat(c.net_amount || c.total_cod_amount || "0");
  };

  const handleConfirmSettle = async () => {
    if (!activeBatch || !utrValue) return;
    setSettling(true);
    setError(""); setSuccess("");
    try {
      await api.patch(`/admin/cod/${activeBatch.id}/status`, {
        status: "settled",
        utrNumber: utrValue,
        paymentMode: utrMode,
        // netAmount is auto-computed on the backend based on billing_mode
      });
      setSuccess(`${activeBatch.business_name} settled successfully! Orders marked as released.`);
      setActiveBatch(null);
      setUtrValue("");
      await load(true);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSettling(false);
    }
  };

  const handleReviewRequest = async () => {
    if (!reviewId) return;
    setReviewing(true);
    setError(""); setSuccess("");
    try {
      await api.patch(`/admin/cod/cycle-requests/${reviewId}`, {
        action: reviewAction,
        adminNote: reviewNote || undefined,
      });
      setSuccess(`Request ${reviewAction} successfully.`);
      setReviewId(null);
      setReviewNote("");
      await load(false);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setReviewing(false);
    }
  };

  const pendingCOD = settlements.filter(s => s.status === "pending");
  const pendingNetPayout = pendingCOD.reduce((sum, c) => sum + netFor(c), 0);
  const pendingCycleReqCount = cycleRequests.filter(r => r.status === "pending").length;


  const C = { ink: "#2F3A22", accent: "#546B41", warn: "#CA8A04", danger: "#DC2626", border: "#E2D4B8" };

  return (
    <div className="animate-fade-up mx-auto pb-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#2F3A22]">COD Settlements</h1>
          <p className="text-[13px] text-[#8A9270] mt-1">Manage and settle seller COD remittances.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8A9270]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
            </svg>
            <input
              type="text" placeholder="Search batches..." value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-4 py-2 text-sm border border-[#E2D4B8] rounded-xl bg-white outline-none focus:border-[#546B41] w-[260px] shadow-sm text-[#2F3A22] placeholder:text-[#8A9270]"
            />
          </div>
          <button onClick={() => load(false)} className="px-5 py-2 text-sm border border-[#E2D4B8] text-[#546B41] font-bold rounded-xl hover:bg-[#FAF4E6] transition-colors shadow-sm bg-white">
            ↻ Refresh
          </button>
        </div>
      </div>

      {(error || success) && (
        <div className={`p-4 rounded-xl text-sm font-semibold border ${error ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]" : "bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]"}`}>
          {error ? `⚠ ${error}` : `✓ ${success}`}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-5">
        {[
          { label: "Pending net payout", value: fmtKpi(pendingNetPayout), sub: `${pendingCOD.length} batches to settle`, color: C.warn, accent: C.warn },
          { label: "Settled (30d)",       value: fmtKpi(kpis.settled30d), sub: "historical",              color: C.accent, accent: C.accent },
          { label: "Cycle Requests",      value: String(pendingCycleReqCount || "—"), sub: "pending approval", color: pendingCycleReqCount > 0 ? "#7C3AED" : "#8A9270", accent: pendingCycleReqCount > 0 ? "#7C3AED" : C.border },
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
        {(["due","upcoming","history","cycle-requests"] as const).map(tab => {
          const labels: Record<string, string> = {
            due: "Due & Overdue",
            upcoming: "Upcoming (Unbilled)",
            history: "History",
            "cycle-requests": `Cycle Requests${pendingCycleReqCount > 0 ? ` (${pendingCycleReqCount})` : ""}`,
          };
          return (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`pb-2 text-[14px] font-bold transition-colors border-b-2 ${
                activeTab === tab ? "border-[#546B41] text-[#2F3A22]" : "border-transparent text-[#8A9270] hover:text-[#2F3A22]"
              }`}
            >
              {labels[tab]}
            </button>
          );
        })}
      </div>

      <div className="bg-white border border-[#E2D4B8] rounded-[14px] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">

          {/* ── UPCOMING TAB ── */}
          {activeTab === "upcoming" && (
            <table className="w-full text-left">
              <thead>
                <tr className="bg-[#FAF4E6] border-b border-[#EADFC8] text-[10px] text-[#8A9270] uppercase tracking-wider">
                  <th className="px-5 py-3 font-semibold w-[28%]">Seller</th>
                  <th className="px-5 py-3 font-semibold">Billing</th>
                  <th className="px-5 py-3 font-semibold text-right">Cycle</th>
                  <th className="px-5 py-3 font-semibold text-right">Cycle Charge %</th>
                  <th className="px-5 py-3 font-semibold text-right">Wallet Balance (Debt)</th>
                  <th className="px-5 py-3 font-semibold text-right">Unremitted Orders</th>
                  <th className="px-5 py-3 font-semibold text-right">Total COD</th>
                  <th className="px-5 py-3 font-semibold text-right">Next Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8D6]">
                {loading && upcomingSellers.length === 0 ? (
                  <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-[#8A9270]">Loading sellers...</td></tr>
                ) : upcomingSellers.length === 0 ? (
                  <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-[#8A9270]">No upcoming unbilled orders.</td></tr>
                ) : (
                  upcomingSellers.map((seller) => (
                    <tr key={seller.seller_id} className="text-[13px] hover:bg-[#FAF4E6]/30 transition-colors">
                      <td className="px-5 py-3 font-semibold text-[#2F3A22]">{seller.business_name}</td>
                      <td className="px-5 py-3"><BillingModeBadge mode={seller.billing_mode} /></td>
                      <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">
                        {CYCLE_LABEL[seller.payment_cycle] || seller.payment_cycle || "D+2"}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">
                        {parseFloat(seller.cycle_charge_pct || "0") > 0 ? `${parseFloat(seller.cycle_charge_pct)}%` : "—"}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {seller.billing_mode === "billing" ? (
                          parseFloat(seller.wallet_balance || "0") < 0 ? (
                            <span className="text-[#DC2626] font-mono font-semibold text-[12px] bg-[#FEF2F2] px-2 py-0.5 rounded-full">
                              Debt: {fmtAmt(Math.abs(parseFloat(seller.wallet_balance || "0")))}
                            </span>
                          ) : (
                            <span className="text-[#059669] font-mono font-semibold text-[12px]">
                              {fmtAmt(parseFloat(seller.wallet_balance || "0"))}
                            </span>
                          )
                        ) : (
                          <span className="text-[#8A9270] text-[11px] font-mono">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">{seller.unremitted_orders}</td>
                      <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">{fmtAmt(parseFloat(seller.total_cod_collected))}</td>
                      <td className="px-5 py-3 text-right font-mono text-[#8A9270]">
                        {seller.next_due_date ? new Date(seller.next_due_date).toLocaleDateString("en-IN", { day:"2-digit", month:"short", year:"numeric" }) : "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {/* ── CYCLE REQUESTS TAB ── */}
          {activeTab === "cycle-requests" && (
            <table className="w-full text-left">
              <thead>
                <tr className="bg-[#FAF4E6] border-b border-[#EADFC8] text-[10px] text-[#8A9270] uppercase tracking-wider">
                  <th className="px-5 py-3 font-semibold w-[25%]">Seller</th>
                  <th className="px-5 py-3 font-semibold">Cycle Change</th>
                  <th className="px-5 py-3 font-semibold">Reason</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Requested On</th>
                  <th className="px-5 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8D6]">
                {loading && cycleRequests.length === 0 ? (
                  <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-[#8A9270]">Loading requests...</td></tr>
                ) : cycleRequests.length === 0 ? (
                  <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-[#8A9270]">No cycle change requests yet.</td></tr>
                ) : (
                  cycleRequests.map((req) => (
                    <tr key={req.id} className="text-[13px] hover:bg-[#FAF4E6]/30 transition-colors">
                      <td className="px-5 py-3">
                        <div className="font-semibold text-[#2F3A22]">{req.business_name}</div>
                        <div className="text-[11px] text-[#8A9270]">{req.seller_email}</div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2 font-mono text-[13px]">
                          <span className="px-2 py-0.5 rounded bg-[#FAF4E6] border border-[#E2D4B8] text-[#546B41] font-bold">
                            {CYCLE_LABEL[req.current_cycle] || req.current_cycle}
                          </span>
                          <span className="text-[#8A9270]">→</span>
                          <span className="px-2 py-0.5 rounded bg-[#EDE9FE] border border-[#DDD6FE] text-[#7C3AED] font-bold">
                            {CYCLE_LABEL[req.requested_cycle] || req.requested_cycle}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-[#6B7556] max-w-[200px]">
                        <div className="truncate">{req.reason || "—"}</div>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                          req.status === "pending"  ? "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]" :
                          req.status === "approved" ? "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]" :
                          "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
                        }`}>
                          {req.status}
                        </span>
                        {req.admin_note && (
                          <div className="text-[10px] text-[#8A9270] mt-0.5 italic">Note: {req.admin_note}</div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-[#8A9270] text-xs">
                        {new Date(req.created_at).toLocaleDateString("en-IN", { day:"2-digit", month:"short", year:"numeric" })}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {req.status === "pending" ? (
                          <div className="flex gap-2 justify-end">
                            <button
                              onClick={() => { setReviewId(req.id); setReviewAction("approved"); setReviewNote(""); }}
                              className="px-3 py-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[11px] font-bold hover:bg-[#D1FAE5] transition-colors"
                            >
                              ✓ Approve
                            </button>
                            <button
                              onClick={() => { setReviewId(req.id); setReviewAction("rejected"); setReviewNote(""); }}
                              className="px-3 py-1.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[11px] font-bold hover:bg-[#FEE2E2] transition-colors"
                            >
                              ✕ Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#8A9270]">Reviewed</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {/* ── DUE / HISTORY TAB ── */}
          {(activeTab === "due" || activeTab === "history") && (
            <table className="w-full text-left">
              <thead>
                <tr className="bg-[#FAF4E6] border-b border-[#EADFC8] text-[10px] text-[#8A9270] uppercase tracking-wider">
                  <th className="px-5 py-3 font-semibold w-[28%]">Seller</th>
                  <th className="px-5 py-3 font-semibold">Billing</th>
                  <th className="px-5 py-3 font-semibold text-right">Gross COD</th>
                  <th className="px-5 py-3 font-semibold text-right">Net Payout</th>
                  <th className="px-5 py-3 font-semibold text-right">Due Date</th>
                  <th className="px-5 py-3 w-[11%]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8D6]">
                {loading && settlements.length === 0 ? (
                  <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-[#8A9270]">Loading batches...</td></tr>
                ) : settlements.length === 0 ? (
                  <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-[#8A9270]">No batches found.</td></tr>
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
                              <div className="text-[10px] text-[#A59A7E] font-mono border border-[#EADFC8] px-1 rounded-sm bg-[#FAF4E6] inline-block mt-0.5">
                                {CYCLE_LABEL[c.payment_cycle || "D2"] || c.payment_cycle}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3"><BillingModeBadge mode={c.billing_mode} /></td>
                        <td className="px-5 py-3 text-right font-mono font-semibold text-[#2F3A22]">{fmtAmt(gross)}</td>
                        <td className="px-5 py-3 text-right font-mono font-bold text-[#546B41]">{fmtAmt(net)}</td>
                        <td className="px-5 py-3 text-right font-mono text-[#8A9270] text-xs">
                          {c.due_date ? new Date(c.due_date).toLocaleDateString("en-IN", { day:"2-digit", month:"short", year:"numeric" }) : "—"}
                        </td>
                        <td className="px-5 py-3">
                          {c.status === "settled" ? (
                            <div className="text-center">
                              <span className="text-[11.5px] text-[#546B41] font-bold">✓ Paid</span>
                              {c.utr_number && <div className="text-[9px] text-[#8A9270] font-mono mt-0.5">{c.utr_number}</div>}
                            </div>
                          ) : (
                            <button
                              onClick={() => { setActiveBatch(c); setUtrValue(""); setUtrMode("NEFT"); }}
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
              <div className="flex items-center gap-2 mt-1">
                <div className="text-[12px] text-[#8A9270] font-medium">BAT-{activeBatch.id.substring(0, 4).toUpperCase()}</div>
                <BillingModeBadge mode={activeBatch.billing_mode} />
              </div>
            </div>
            <button onClick={() => setActiveBatch(null)} className="text-[#8A9270] hover:text-[#2F3A22] transition-colors p-1 -mr-1">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        ) : null}
      >
        {activeBatch && (() => {
          const gross = parseFloat(activeBatch.total_cod_amount || activeBatch.net_amount || "0");
          const isBilling = activeBatch.billing_mode === "billing";

          return (
            <div className="p-6">
              {/* Gross COD Amount */}
              <div className="flex items-center justify-between mb-5">
                <div>
                  <div className="text-[12px] text-[#8A9270] uppercase tracking-wider font-semibold mb-1">Gross COD Amount</div>
                  <div className="text-[28px] font-bold font-mono text-[#2F3A22] leading-none">{fmtAmt(gross)}</div>
                </div>
                <div className="text-right">
                  <div className="text-[12px] text-[#8A9270] uppercase tracking-wider font-semibold mb-1">Cycle Charge & Deductions</div>
                  <div className="text-[16px] font-bold font-mono text-[#DC2626] leading-none">-{fmtAmt(gross - parseFloat(activeBatch.net_amount || "0"))}</div>
                </div>
              </div>

              {/* Billing mode info */}
              {isBilling ? (
                <div className="mb-5 p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[12px] text-[#78350F]">
                  <div className="font-bold text-[#B45309] mb-1">🏦 Billing Mode Seller</div>
                  This seller ships on credit. Outstanding freight debt (negative wallet balance) will be
                  <strong> automatically deducted</strong> from the COD amount at time of settlement.
                  The exact net payout is computed by the system.
                </div>
              ) : (
                <div className="mb-5 p-3.5 rounded-xl bg-[#EDF0E4] border border-[#CBD7B5] text-[12px] text-[#2F3A22]">
                  <div className="font-bold text-[#546B41] mb-1">👛 Wallet Mode Seller</div>
                  Full gross COD amount will be transferred. No deductions apply.
                </div>
              )}

              {/* Release notice */}
              <div className="mb-5 p-3 rounded-lg bg-[#F0F4FB] border border-[#C7D7F4] text-[11px] text-[#1E40AF] font-medium flex items-center gap-2">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M9 12l2 2 4-4M12 2a10 10 0 100 20A10 10 0 0012 2z"/></svg>
                All linked orders will be marked <strong>cod_released = true</strong> — preventing future double-payout.
              </div>

              <div className="mb-4">
                <div className="text-[12px] font-bold text-[#6B7556] mb-2">Payment Mode</div>
                <div className="flex gap-2">
                  {["NEFT", "IMPS", "RTGS"].map(m => (
                    <button key={m} type="button" onClick={() => setUtrMode(m)}
                      className={`flex-1 py-2 text-[13px] rounded-lg border text-center transition-colors ${
                        utrMode === m ? "border-[#546B41] bg-[#EDF0E4] text-[#546B41] font-semibold" : "border-[#E2D4B8] bg-white text-[#6B7556] hover:bg-[#FAF4E6]"
                      }`}
                    >{m}</button>
                  ))}
                </div>
              </div>

              <div className="mb-6">
                <div className="text-[12px] font-bold text-[#6B7556] mb-2">UTR Number</div>
                <div className="relative">
                  <input
                    type="text" value={utrValue}
                    onChange={(e) => setUtrValue(e.target.value.toUpperCase())}
                    className="w-full px-4 py-3 text-sm font-bold font-mono tracking-widest border border-[#E2D4B8] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/20 uppercase"
                    placeholder="ENTER UTR..."
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1">
                    <button type="button" onClick={() => setUtrValue("")}
                      className="text-[10px] font-bold text-[#8A9270] bg-[#FAF4E6] px-2 py-1 rounded-md hover:text-[#2F3A22]"
                    >CLEAR</button>
                  </div>
                </div>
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
                {settling ? "Processing..." : utrValue.trim() ? (isBilling ? "Confirm Settle (Net auto-computed)" : `Confirm net payout · ${fmtAmt(parseFloat(activeBatch.net_amount || "0"))}`) : "Enter UTR to confirm"}
              </button>
            </div>
          );
        })()}
      </Modal>

      {/* Cycle Request Review Modal */}
      <Modal
        isOpen={!!reviewId}
        onClose={() => setReviewId(null)}
        title={reviewAction === "approved" ? "Approve Cycle Change" : "Reject Cycle Change"}
        width="380px"
      >
        {reviewId && (
          <div className="space-y-4 py-2">
            {reviewAction === "approved" ? (
              <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-sm text-[#065F46]">
                Approving this request will immediately update the seller's payment cycle.
                The seller will be notified.
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
                The seller will be notified that their request was declined.
              </div>
            )}
            <div>
              <label className="block text-[11px] font-bold text-[#8A9270] uppercase tracking-wider mb-1.5">
                Admin Note (optional)
              </label>
              <textarea
                value={reviewNote}
                onChange={e => setReviewNote(e.target.value)}
                rows={3}
                placeholder={reviewAction === "approved" ? "Any note for the seller..." : "Reason for rejection..."}
                className="w-full px-3 py-2 bg-white border border-[#E2D4B8] rounded-lg text-sm text-[#2F3A22] outline-none focus:border-[#546B41] resize-none"
              />
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setReviewId(null)}
                className="flex-1 py-2.5 rounded-lg border border-[#E2D4B8] text-sm font-bold text-[#6B7556] hover:bg-[#FAF4E6] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleReviewRequest}
                disabled={reviewing}
                className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-colors ${
                  reviewAction === "approved"
                    ? "bg-[#546B41] text-white hover:bg-[#3E5230]"
                    : "bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                }`}
              >
                {reviewing ? "Processing..." : reviewAction === "approved" ? "✓ Confirm Approve" : "✕ Confirm Reject"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
