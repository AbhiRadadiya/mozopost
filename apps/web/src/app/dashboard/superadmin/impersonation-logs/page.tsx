"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";

interface ImpersonationEvent {
  id: string;
  method: string;
  endpoint: string;
  module: string;
  details: any;
  timestamp: string;
}

interface ImpersonationSeller {
  sellerId: string;
  businessName: string;
  events: ImpersonationEvent[];
}

interface ImpersonationAdminLog {
  email: string;
  name: string;
  sellers: ImpersonationSeller[];
}

export default function ImpersonationLogsPage() {
  const [logs, setLogs] = useState<ImpersonationAdminLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  
  // State for expanded rows
  const [expandedAdmins, setExpandedAdmins] = useState<Record<string, boolean>>({});
  const [expandedSellers, setExpandedSellers] = useState<Record<string, boolean>>({});
  const [expandedEvents, setExpandedEvents] = useState<Record<string, boolean>>({});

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

  const toggleAdmin = (email: string) => {
    setExpandedAdmins(prev => ({ ...prev, [email]: !prev[email] }));
  };
  
  const toggleSeller = (sellerKey: string) => {
    setExpandedSellers(prev => ({ ...prev, [sellerKey]: !prev[sellerKey] }));
  };

  const toggleEvent = (eventId: string) => {
    setExpandedEvents(prev => ({ ...prev, [eventId]: !prev[eventId] }));
  };

  const getMethodColor = (method: string) => {
    switch(method.toUpperCase()) {
      case 'GET': return 'bg-[#DBEAFE] text-[#1E40AF]';
      case 'POST': return 'bg-[#D1FAE5] text-[#065F46]';
      case 'PUT': 
      case 'PATCH': return 'bg-[#FEF9C3] text-[#854D0E]';
      case 'DELETE': return 'bg-[#FEE2E2] text-[#991B1B]';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  return (
    <div className="mx-auto w-full pb-10">
      {/* ── HEADER ── */}
      <div className="flex flex-col gap-1 mb-[28px]">
        <div className="flex items-center gap-3">
          <div className="w-[34px] h-[34px] rounded-[10px] bg-[#546B41] flex items-center justify-center text-white shadow-sm shrink-0">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              <path d="M12 7v5l3 3" />
            </svg>
          </div>
          <h1 className="text-[24px] font-bold text-[#2F3A22] tracking-tight">
            Impersonation Logs
          </h1>
        </div>
        <p className="text-[13px] font-medium text-[#8A9270] ml-[46px]">
          Monitor and audit precise administrative actions taken inside seller accounts.
        </p>
      </div>

      {/* ── ERROR ── */}
      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[13px] px-[16px] py-[12px] rounded-[10px] mb-[24px] flex justify-between items-center">
          <div className="flex items-center gap-2">
            <span className="font-bold">Error:</span> {error}
          </div>
          <button
            onClick={() => setError("")}
            className="text-[#991B1B] hover:text-[#7F1D1D] opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* ── LOGS ACCORDION ── */}
      <div className="bg-white border border-[#EADFC8] rounded-[16px] shadow-sm flex flex-col min-h-[400px]">
        {/* Toolbar */}
        <div className="px-[20px] py-[16px] border-b border-[#EADFC8] bg-[#FBF8F3] flex justify-between items-center rounded-t-[16px]">
          <div className="text-[14px] font-bold text-[#546B41]">
            Detailed Activity Audit
          </div>
          <button
            onClick={loadLogs}
            disabled={loading}
            className="text-[12px] font-bold text-[#8A9270] hover:text-[#546B41] transition-colors flex items-center gap-1.5 disabled:opacity-50"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={loading ? "animate-spin" : ""}
            >
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 11-.59-9.28l5.67-3.27" />
            </svg>
            Refresh
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 p-4">
          {loading && logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-[40px] text-[13px] text-[#8A9270]">
              <svg
                className="animate-spin w-[24px] h-[24px] text-[#CBD7B5]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                <path d="M12 2a10 10 0 0110 10" />
              </svg>
              Loading detailed audit logs...
            </div>
          ) : logs.length === 0 ? (
            <div className="text-center py-[40px] text-[13px] text-[#8A9270]">
              No impersonation activity recorded.
            </div>
          ) : (
            <div className="space-y-4">
              {logs.map((adminLog) => {
                const totalEvents = adminLog.sellers.reduce((acc, s) => acc + s.events.length, 0);
                const isAdminExpanded = expandedAdmins[adminLog.email];
                
                return (
                  <div key={adminLog.email} className="border border-[#EADFC8] rounded-xl overflow-hidden shadow-sm">
                    {/* Admin Header */}
                    <div 
                      onClick={() => toggleAdmin(adminLog.email)}
                      className="bg-[#EDF0E4] px-4 py-3 flex items-center justify-between cursor-pointer hover:bg-[#E5E9DA] transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-[#546B41] text-white flex items-center justify-center font-bold text-sm">
                          {adminLog.email.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-[14px] font-bold text-[#2F3A22]">{adminLog.name || "Admin"}</div>
                          <div className="text-[12px] text-[#546B41] opacity-80">{adminLog.email}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-[12px] font-semibold text-[#546B41] bg-white/50 px-2.5 py-1 rounded-full">
                          {adminLog.sellers.length} Sellers • {totalEvents} Events
                        </div>
                        <svg className={`w-5 h-5 text-[#546B41] transition-transform ${isAdminExpanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                      </div>
                    </div>
                    
                    {/* Sellers List */}
                    {isAdminExpanded && (
                      <div className="divide-y divide-[#F4EFE6] bg-white">
                        {adminLog.sellers.map((seller) => {
                          const sellerKey = `${adminLog.email}-${seller.sellerId}`;
                          const isSellerExpanded = expandedSellers[sellerKey];
                          
                          return (
                            <div key={sellerKey} className="pl-6">
                              <div 
                                onClick={() => toggleSeller(sellerKey)}
                                className="px-4 py-3 flex items-center justify-between cursor-pointer hover:bg-[#FBF8F3] transition-colors border-l-2 border-[#CBD7B5]"
                              >
                                <div className="flex items-center gap-2">
                                  <svg className="w-4 h-4 text-[#8A9270]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"></path></svg>
                                  <span className="text-[13px] font-bold text-[#435534]">{seller.businessName || "Unknown Seller"}</span>
                                  <span className="text-[11px] text-[#8A9270] font-mono ml-2">ID: {seller.sellerId.split("-")[0]}</span>
                                </div>
                                <div className="flex items-center gap-4">
                                  <div className="text-[11px] font-bold text-[#8A9270] bg-[#FBF8F3] px-2 py-0.5 rounded-full border border-[#EADFC8]">
                                    {seller.events.length} Events
                                  </div>
                                  <svg className={`w-4 h-4 text-[#8A9270] transition-transform ${isSellerExpanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                                </div>
                              </div>
                              
                              {/* Events List */}
                              {isSellerExpanded && (
                                <div className="bg-[#FAFAFA] border-l-2 border-[#EADFC8] ml-2 mb-2 rounded-r-lg overflow-hidden">
                                  {seller.events.map((event) => {
                                    const isEventExpanded = expandedEvents[event.id];
                                    return (
                                      <div key={event.id} className="border-b border-gray-100 last:border-0">
                                        <div 
                                          onClick={() => toggleEvent(event.id)}
                                          className="px-4 py-2.5 flex items-center justify-between cursor-pointer hover:bg-white transition-colors"
                                        >
                                          <div className="flex items-center gap-3">
                                            <div className="text-[11px] text-gray-400 font-mono w-16">
                                              {new Date(event.timestamp).toLocaleTimeString("en-US", { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                            </div>
                                            <div className={`px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wider ${getMethodColor(event.method)}`}>
                                              {event.method}
                                            </div>
                                            <div className="text-[12px] font-mono text-[#2F3A22]">
                                              {event.endpoint}
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-3">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                                              {event.module}
                                            </div>
                                            <svg className={`w-3.5 h-3.5 text-gray-400 transition-transform ${isEventExpanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                                          </div>
                                        </div>
                                        
                                        {/* Event Payload Details */}
                                        {isEventExpanded && (
                                          <div className="px-4 pb-3 pt-1 bg-white border-t border-gray-50">
                                            <div className="bg-[#1E1E1E] rounded-md p-3 overflow-x-auto">
                                              <pre className="text-[11px] font-mono text-green-400 m-0">
                                                {JSON.stringify(event.details, null, 2)}
                                              </pre>
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
