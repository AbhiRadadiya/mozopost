"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";

const STATUS_STYLE: Record<string, string> = {
  rto_initiated: "bg-[#FEF9C3] text-[#854D0E]",
  rto_in_transit: "bg-[#DBEAFE] text-[#1E40AF]",
  rto_delivered: "bg-[#D1FAE5] text-[#065F46]",
};

/** Compute from/to ISO strings from a preset key */
function getDateRange(preset: string): { from: string; to: string } | null {
  const now = new Date();
  if (preset === 'all') return null;
  if (preset === 'this_month') {
    const from = new Date(now.getFullYear(), now.getMonth(), 1);
    const to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    return { from: from.toISOString(), to: to.toISOString() };
  }
  if (preset === 'last_30') {
    const from = new Date(now);
    from.setDate(from.getDate() - 30);
    return { from: from.toISOString(), to: now.toISOString() };
  }
  if (preset === 'last_7') {
    const from = new Date(now);
    from.setDate(from.getDate() - 7);
    return { from: from.toISOString(), to: now.toISOString() };
  }
  if (preset === 'last_90') {
    const from = new Date(now);
    from.setDate(from.getDate() - 90);
    return { from: from.toISOString(), to: now.toISOString() };
  }
  return null;
}

export default function RtoMgmtPage() {
  const [rtos, setRtos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters
  const [preset, setPreset] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo]     = useState('');

  const buildParams = () => {
    const params: Record<string, string> = {};
    if (preset === 'custom') {
      if (customFrom) params.from = new Date(customFrom).toISOString();
      if (customTo)   params.to   = new Date(customTo + 'T23:59:59').toISOString();
    } else {
      const range = getDateRange(preset);
      if (range) { params.from = range.from; params.to = range.to; }
    }
    return params;
  };

  useEffect(() => {
    setLoading(true);
    const params = buildParams();
    api
      .get("/admin/rtos", { params })
      .then((res) => setRtos(res.data.rtos || []))
      .catch((err) => setError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, customFrom, customTo]);

  const exportToCSV = () => {
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const rows: (string | number)[][] = [];

    rows.push(["RTO Management Export"]);
    rows.push([`Generated: ${new Date().toLocaleString()}`]);
    rows.push([]);

    rows.push(["Order ID", "Merchant", "Courier", "Route", "COD", "RTO Charge", "Status", "Date"]);
    rtos.forEach((rto) => {
      rows.push([
        rto.id,
        rto.merchant,
        rto.courier,
        rto.route,
        `₹${rto.cod}`,
        `₹${rto.charge}`,
        rto.status.replace(/_/g, " ").toUpperCase(),
        rto.date,
      ]);
    });

    const csvContent = rows
      .map((e) =>
        e
          .map((v) =>
            typeof v === "string" ? `"${v.replace(/"/g, '""')}"` : v
          )
          .join(",")
      )
      .join("\n");

    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `rto_export_${ts}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };



  return (
    <div className="animate-fade-up  mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">RTO Management</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Track and manage return-to-origin shipments.
          </p>
        </div>
        <div className="flex gap-2.5 items-center flex-wrap">
          {/* Date Preset */}
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            className="px-3.5 py-2 text-[13px] font-bold border border-[#E2D4B8] rounded-lg bg-white outline-none focus:border-[#546B41] text-[#2F3A22] shadow-sm cursor-pointer"
          >
            <option value="all">All Time</option>
            <option value="this_month">This Month</option>
            <option value="last_7">Last 7 Days</option>
            <option value="last_30">Last 30 Days</option>
            <option value="last_90">Last 90 Days</option>
            <option value="custom">Custom Range</option>
          </select>

          {/* Custom date pickers */}
          {preset === 'custom' && (
            <>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="px-3 py-2 text-[13px] font-bold border border-[#E2D4B8] rounded-lg bg-white outline-none focus:border-[#546B41] text-[#2F3A22] shadow-sm"
              />
              <span className="text-[#8A9270] font-bold text-xs">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="px-3 py-2 text-[13px] font-bold border border-[#E2D4B8] rounded-lg bg-white outline-none focus:border-[#546B41] text-[#2F3A22] shadow-sm"
              />
            </>
          )}

          <button
            onClick={exportToCSV}
            disabled={loading || rtos.length === 0}
            className="px-4 py-2 text-[13px] font-semibold bg-[#F4F6F9] text-[#475569] rounded-lg hover:bg-[#E5E8EF] transition-colors border border-[#E5E8EF] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            ⬇ Export Report
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#E5E8EF] shadow-sm">
          <div className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-widest mb-2">
            Initiated
          </div>
          <div className="text-2xl font-bold text-[#854D0E] font-mono">
            {rtos.filter((r) => r.status === "rto_initiated").length}
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-[#E5E8EF] shadow-sm">
          <div className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-widest mb-2">
            In Transit to WH
          </div>
          <div className="text-2xl font-bold text-[#1E40AF] font-mono">
            {rtos.filter((r) => r.status === "rto_in_transit").length}
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-[#E5E8EF] shadow-sm">
          <div className="text-[10px] font-bold text-[#94A3B8] uppercase tracking-widest mb-2">
            Received at WH
          </div>
          <div className="text-2xl font-bold text-[#065F46] font-mono">
            {rtos.filter((r) => r.status === "rto_delivered").length}
          </div>
        </div>
      </div>

      {/* RTO Table */}
      <div className="bg-white rounded-2xl border border-[#E5E8EF] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E8EF] bg-[#F8F9FB]">
          <h2 className="text-sm font-bold text-[#0F172A]">RTO Tracking</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#E5E8EF] bg-[#F8F9FB]">
                <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Order ID
                </th>
                <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Merchant
                </th>
                <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Route
                </th>
                <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Courier
                </th>
                <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  COD
                </th>
                <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  RTO Charge
                </th>
                <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Status
                </th>
                <th className="px-5 py-3.5 text-left text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  Date
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-[#64748B] text-sm">
                    Loading RTOs...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-red-500 text-sm">
                    {error}
                  </td>
                </tr>
              ) : rtos.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-[#64748B] text-sm">
                    No RTO records found.
                  </td>
                </tr>
              ) : (
                rtos.map((rto) => (
                  <tr
                    key={rto.id}
                    className="border-b border-[#E5E8EF] hover:bg-[#F8F9FB] transition-colors"
                  >
                    <td className="px-5 py-3.5 text-sm font-bold text-[#0F172A]">
                      {rto.id}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[#475569]">
                      {rto.merchant}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[#64748B]">
                      {rto.route}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[#475569]">
                      {rto.courier}
                    </td>
                    <td className="px-5 py-3.5 text-sm font-mono text-[#0F172A]">
                      ₹{parseFloat(rto.cod).toFixed(2)}
                    </td>
                    <td className="px-5 py-3.5 text-sm font-mono text-[#0F172A]">
                      ₹{parseFloat(rto.charge).toFixed(2)}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider ${
                          STATUS_STYLE[rto.status] || "bg-gray-100 text-gray-800"
                        }`}
                      >
                        {rto.status.replace("rto_", "").replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[#64748B]">
                      {rto.date}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
