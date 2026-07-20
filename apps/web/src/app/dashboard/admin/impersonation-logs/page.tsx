"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";

interface ImpersonationLog {
  id: number;
  admin_email: string;
  admin_user_id: string;
  seller_id: string;
  business_name: string | null;
  created_at: string;
}

export default function ImpersonationLogsPage() {
  const [logs, setLogs] = useState<ImpersonationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadLogs();
  }, []);

  async function loadLogs() {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/impersonation-logs");
      setLogs(data.logs || []);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-[1200px] mx-auto w-full pb-10">
      {/* ── HEADER ── */}
      <div className="flex flex-col gap-1 mb-[28px]">
        <div className="flex items-center gap-3">
          <div className="w-[34px] h-[34px] rounded-[10px] bg-[#546B41] flex items-center justify-center text-white shadow-sm shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              <path d="M12 7v5l3 3" />
            </svg>
          </div>
          <h1 className="text-[24px] font-bold text-[#2F3A22] tracking-tight">Impersonation Logs</h1>
        </div>
        <p className="text-[13px] font-medium text-[#8A9270] ml-[46px]">
          Monitor and audit administrative access to seller accounts.
        </p>
      </div>

      {/* ── ERROR ── */}
      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[13px] px-[16px] py-[12px] rounded-[10px] mb-[24px] flex justify-between items-center">
          <div className="flex items-center gap-2">
            <span className="font-bold">Error:</span> {error}
          </div>
          <button onClick={() => setError("")} className="text-[#991B1B] hover:text-[#7F1D1D] opacity-70 hover:opacity-100">✕</button>
        </div>
      )}

      {/* ── LOGS TABLE ── */}
      <div className="bg-white border border-[#EADFC8] rounded-[16px] shadow-sm overflow-hidden flex flex-col min-h-[400px]">
        {/* Toolbar */}
        <div className="px-[20px] py-[16px] border-b border-[#EADFC8] bg-[#FBF8F3] flex justify-between items-center">
          <div className="text-[14px] font-bold text-[#546B41]">
            Recent Activity
          </div>
          <button onClick={loadLogs} disabled={loading} className="text-[12px] font-bold text-[#8A9270] hover:text-[#546B41] transition-colors flex items-center gap-1.5 disabled:opacity-50">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={loading ? "animate-spin" : ""}>
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 11-.59-9.28l5.67-3.27" />
            </svg>
            Refresh
          </button>
        </div>

        {/* Table Content */}
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white border-b border-[#EADFC8]">
                <th className="px-[20px] py-[14px] text-[11px] font-bold text-[#8A9270] uppercase tracking-wider">Timestamp</th>
                <th className="px-[20px] py-[14px] text-[11px] font-bold text-[#8A9270] uppercase tracking-wider">Admin User</th>
                <th className="px-[20px] py-[14px] text-[11px] font-bold text-[#8A9270] uppercase tracking-wider">Target Seller</th>
                <th className="px-[20px] py-[14px] text-[11px] font-bold text-[#8A9270] uppercase tracking-wider text-right">Event ID</th>
              </tr>
            </thead>
            <tbody>
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-[20px] py-[40px] text-center text-[13px] text-[#8A9270]">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <svg className="animate-spin w-[24px] h-[24px] text-[#CBD7B5]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                        <path d="M12 2a10 10 0 0110 10" />
                      </svg>
                      Loading logs...
                    </div>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-[20px] py-[40px] text-center text-[13px] text-[#8A9270]">
                    No impersonation logs found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="border-b border-[#F4EFE6] hover:bg-[#FBF8F3] transition-colors group">
                    <td className="px-[20px] py-[16px] text-[13px] text-[#2F3A22] whitespace-nowrap">
                      <div className="font-semibold">
                        {new Date(log.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </div>
                      <div className="text-[11px] text-[#8A9270] mt-0.5">
                        {new Date(log.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </div>
                    </td>
                    <td className="px-[20px] py-[16px]">
                      <div className="flex items-center gap-2.5">
                        <div className="w-[28px] h-[28px] rounded-full bg-[#EADFC8] text-[#546B41] flex items-center justify-center text-[11px] font-bold shrink-0">
                          {log.admin_email.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-[13px] font-bold text-[#2F3A22]">{log.admin_email}</div>
                          <div className="text-[11px] text-[#8A9270] font-mono mt-0.5" title={log.admin_user_id}>
                            {log.admin_user_id.split('-')[0]}...
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-[20px] py-[16px]">
                      <div className="flex flex-col">
                        <div className="text-[13px] font-bold text-[#546B41]">
                          {log.business_name || "Unknown Seller"}
                        </div>
                        <div className="text-[11px] text-[#8A9270] font-mono mt-0.5" title={log.seller_id}>
                          {log.seller_id.split('-')[0]}...
                        </div>
                      </div>
                    </td>
                    <td className="px-[20px] py-[16px] text-[12px] text-[#8A9270] font-mono text-right whitespace-nowrap">
                      #IMPLOG-{log.id}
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
