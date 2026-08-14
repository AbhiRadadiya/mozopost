"use client";
// Force TS server refresh

import { useEffect, useState, useCallback } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Snackbar, Alert } from "@mui/material";
import NewReturnDrawer from "./NewReturnDrawer";
import CourierPickupModal from "./CourierPickupModal";
import CancelReturnModal from "./CancelReturnModal";
import { Modal } from "@/components/ui/Modal";
import { FilterPopover, FilterState } from '@/components/FilterPopover';
import * as XLSX from 'xlsx';

interface ReturnRequest {
  id: string;
  return_id: string | null;
  status: string;
  return_reason: string;
  items:
    | Array<{
        name: string;
        sku?: string;
        quantity: number;
        unit_price: number;
      }>
    | string
    | null;
  pickup_address: string;
  pickup_pincode: string;
  pickup_city: string;
  pickup_state: string;
  courier_name: string | null;
  warehouse_name: string | null;
  consignee_name: string;
  consignee_phone: string;
  mozopost_order_id: string;
  shopify_order_id: string | null;
  pickup_charge: number | null;
  awb_number: string | null;
  created_at: string;
}

const TABS = [
  { label: "Return Requests", value: "draft" },
  { label: "Pickup Scheduled", value: "pickup_scheduled" },
  { label: "In-Transit", value: "in_transit" },
  { label: "Return Received", value: "received" },
  { label: "Cancelled", value: "cancelled" },
];

const STATUS_BADGE: Record<string, string> = {
  draft: "bg-[#FEF9C3] text-[#854D0E]",
  pickup_scheduled: "bg-[#D1FAE5] text-[#065F46]",
  in_transit: "bg-[#DBEAFE] text-[#1E40AF]",
  received: "bg-[#D1FAE5] text-[#065F46]",
  cancelled: "bg-[#FEE2E2] text-[#991B1B]",
};

/* ── Bulk Ship Return Modal ── */
function BulkShipReturnModal({
  open, returnIds, onClose, onSuccess
}: {
  open: boolean; returnIds: string[]; onClose: () => void; onSuccess: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [couriers, setCouriers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (open && returnIds.length > 0) {
      setLoading(true);
      setError("");
      api.post("/returns/bulk-courier-options", { returnIds })
        .then((res) => setCouriers(res.data.couriers))
        .catch(() => setError("Failed to fetch courier options"))
        .finally(() => setLoading(false));
    }
  }, [open, returnIds]);

  async function handleShip(courierId: string) {
    setError(""); setSubmitting(true);
    try {
      const { data } = await api.post("/returns/bulk-book", { returnIds, courierId });
      
      const successful = data.results.filter((r: any) => r.success).length;
      const failed = data.results.length - successful;
      
      if (failed > 0) {
        const failedMessages = data.results
          .filter((r: any) => !r.success)
          .map((r: any) => r.message)
          .join(" | ");
        setError(`${successful} shipped, ${failed} failed: ${failedMessages}`);
      } else {
        setSuccess(`Successfully scheduled pickup for ${successful} return(s)!`);
        setTimeout(() => { onSuccess(); onClose(); setSuccess(""); }, 1800);
      }
    } catch (err) { setError(apiErrorMessage(err)); }
    finally { setSubmitting(false); }
  }

  if (!open) return null;

  return (
    <Modal
      title="Confirm Bulk Return Shipment"
      isOpen={open}
      onClose={onClose}
      width="450px"
      customHeader={
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFC8]">
          <div>
            <h2 className="text-base font-bold text-[#2F3A22]">Confirm Return Shipment</h2>
            <p className="text-xs text-[#8A9270] mt-0.5">
              {returnIds.length} return{returnIds.length > 1 ? "s" : ""} selected
            </p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8A9270] hover:bg-[#FFF8EC] hover:text-[#546B41] transition-colors">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
      }
      bodyClassName="p-0"
    >
      <div className="p-6">
        {error && (
          <div className="flex items-start gap-3 p-4 mb-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm font-medium text-[#991B1B]">
            <svg className="shrink-0 mt-0.5" width="16" height="16" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" /></svg>
            {error}
          </div>
        )}
        {success ? (
          <div className="flex items-center gap-3 p-4 rounded-xl bg-[#D1FAE5] border border-[#6EE7B7] text-sm font-medium text-[#065F46]">
            <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>
            {success}
          </div>
        ) : loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3 text-[#8A9270]">
            <svg className="animate-spin w-6 h-6 text-[#546B41]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10" strokeOpacity="0.2" /><path d="M12 2a10 10 0 0110 10" /></svg>
            <p className="text-sm font-medium">Fetching bulk rates...</p>
          </div>
        ) : couriers.length === 0 ? (
          <div className="py-8 text-center px-4 bg-[#FFF8EC] rounded-xl border border-[#EADFC8]">
            <p className="text-sm font-semibold text-[#6B7556] mb-1">No serviceable couriers found</p>
            <p className="text-xs text-[#8A9270]">There are no active couriers that can service all the selected return routes.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {couriers.map((c) => (
              <div key={c.courierId} className="p-5 flex items-center justify-between border border-[#EADFC8] rounded-[16px] hover:border-[#CBD7B5] hover:bg-[#F9FAFC] transition-colors">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full border border-[#EADFC8] bg-white flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5 text-[#8A9270]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" /></svg>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#2F3A22] leading-tight">{c.courierName}</p>
                    <p className="text-[13px] text-[#8A9270] mt-0.5">{c.courierCode.toLowerCase()}</p>
                  </div>
                </div>
                <div className="flex items-center gap-6">
                  <div className="text-right">
                    <p className="text-sm font-bold text-[#2F3A22] leading-tight">₹{c.totalRateWithGst}</p>
                    <p className="text-[10px] text-[#8A9270] uppercase tracking-wide mt-0.5 font-medium">total incl. GST</p>
                  </div>
                  <button
                    onClick={() => handleShip(c.courierId)}
                    disabled={submitting}
                    className="px-5 py-2.5 bg-[#546B41] text-white text-[13px] font-bold rounded-xl hover:bg-[#2F3A22] transition-colors disabled:opacity-50"
                  >
                    PICKUP
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function ReturnsPage() {
  const [activeTab, setActiveTab] = useState("draft");
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterState>({ startDate: '', endDate: '', courierId: '', paymentMode: '' });
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<any>(null);
  const [couriers, setCouriers] = useState<any[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bulkShipModal, setBulkShipModal] = useState<{ open: boolean; ids: string[] }>({ open: false, ids: [] });
  const [courierModalReturn, setCourierModalReturn] =
    useState<ReturnRequest | null>(null);
  const [cancelModal, setCancelModal] = useState<{
    open: boolean;
    ids: string[];
  }>({ open: false, ids: [] });
  const [selected, setSelected] = useState<string[]>([]);
  const [toast, setToast] = useState<{
    open: boolean;
    message: string;
    severity: "success" | "error";
  }>({
    open: false,
    message: "",
    severity: "success",
  });

  const cancelableSelectedCount = (sel: string[]) => {
    return sel.filter((id) => {
      const r = returns.find((x) => x.id === id);
      return r && (r.status === "draft" || r.status === "pickup_scheduled");
    }).length;
  };

  useEffect(() => {
    api.get('/couriers').then(r => setCouriers(r.data.couriers?.filter((c: any) => c.is_enabled !== false) || []));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setSelected([]);
    try {
      const params: any = { status: activeTab, limit: 20, page };
      if (search) params.search = search;
      if (filters.courierId) params.courierId = filters.courierId;
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;
      
      const { data } = await api.get(`/returns`, { params });
      setReturns(data.returns);
      if (data.meta) setMeta(data.meta);
    } catch (err) {
      setToast({
        open: true,
        message: apiErrorMessage(err),
        severity: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [activeTab, page, search, filters]);

  const handleExport = async () => {
    try {
      const params: any = { status: activeTab };
      if (search) params.search = search;
      if (filters.courierId) params.courierId = filters.courierId;
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;
      params.export = 'true';
      
      const { data } = await api.get('/returns', { params });
      if (!data.data || data.data.length === 0) {
        alert('No data to export');
        return;
      }
      
      const rows = data.data.map((o: any) => ({
        'Return ID': o.return_id,
        'Order ID': o.shopify_order_id || o.mozopost_order_id,
        'AWB Number': o.awb_number || '',
        'Courier': o.courier_name || '',
        'Status': o.status,
        'Date': new Date(o.created_at).toLocaleDateString(),
        'Customer Name': o.consignee_name,
        'Customer Phone': o.consignee_phone,
        'Reason': o.return_reason,
      }));
      
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Returns");
      XLSX.writeFile(wb, `Returns_Export_${new Date().toISOString().split('T')[0]}.csv`, { bookType: 'csv' });
    } catch (err) {
      alert('Export failed');
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <div className="flex flex-col gap-5">
        {/* Page Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-[#2F3A22]">Returns</h1>
            <p className="text-sm text-[#8A9270] mt-0.5">
              Manage return requests and pickup schedules.
            </p>
          </div>
          <button
            onClick={() => setDrawerOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-[#546B41] text-white text-sm font-semibold rounded-lg hover:bg-[#2F3A22] transition-colors shadow-sm"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2.5}
                d="M12 4v16m8-8H4"
              />
            </svg>
            RETURN
          </button>
        </div>

        {/* Main Card */}
        <div className="bg-white rounded-2xl border border-[#EADFC8] shadow-sm overflow-hidden">
          {/* Tab Bar */}
          <div className="flex items-center justify-between border-b border-[#EADFC8] bg-[#F6F3ED]">
            <div className="flex overflow-x-auto">
              {TABS.map((tab) => (
                <button
                  key={tab.value}
                  onClick={() => setActiveTab(tab.value)}
                  className={`flex-shrink-0 flex items-center gap-2 px-5 py-3.5 text-sm font-semibold transition-colors border-b-2 whitespace-nowrap ${
                    activeTab === tab.value
                      ? "border-[#546B41] text-[#546B41] bg-[#EBE7DF]"
                      : "border-transparent text-[#8A9270] hover:text-[#2F3A22] hover:bg-[#EBE7DF]"
                  }`}
                >
                  {tab.label}
                  {activeTab === tab.value && returns.length > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#546B41] text-white rounded-full leading-none">
                      {returns.length}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 px-4 py-2">
              <div className="relative">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && load()}
                  type="text"
                  placeholder="Search..."
                  className="bg-white border border-[#EADFC8] rounded-lg pl-8 pr-3 py-1.5 text-sm outline-none focus:border-[#546B41] w-48"
                />
                <span className="absolute left-2.5 top-1.5 text-[#8A9270]">⌕</span>
              </div>
              <FilterPopover 
                couriers={couriers} 
                filters={filters} 
                setFilters={setFilters} 
                onApply={() => { setPage(1); load(); }} 
              />
            </div>
          </div>

          {/* Inline Action Bar */}
          {selected.length > 0 && (
            <div className="flex items-center gap-4 bg-[#EDF0E4] border-b border-[#CBD7B5] p-3 px-4 shadow-sm animate-fade-up">
              <span className="text-xs font-semibold text-[#546B41] font-mono">
                {selected.length} selected
              </span>
              <div className="flex items-center gap-2">
                {(() => {
                  const shippableSelected = selected.filter((id) => {
                    const r = returns.find((x) => x.id === id);
                    return r && r.status === "draft";
                  });
                  if (shippableSelected.length > 0) {
                    return (
                      <button
                        onClick={() => setBulkShipModal({ open: true, ids: shippableSelected })}
                        className="bg-[#546B41] text-white rounded-lg px-3 py-1.5 text-xs font-bold hover:bg-[#2F3A22] transition-colors shadow-sm flex items-center gap-1.5"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        Ship Returns ({shippableSelected.length})
                      </button>
                    );
                  }
                  return null;
                })()}

                <button
                  onClick={() =>
                    alert("Label printing for returns is coming soon.")
                  }
                  className="bg-white border border-[#E2D4B8] hover:border-[#546B41] text-[#2F3A22] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <svg
                    className="w-3.5 h-3.5 text-[#546B41]"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
                    />
                  </svg>
                  Print Labels
                </button>
                <button
                  onClick={() => {
                    const cancelable = selected.filter((id) => {
                      const r = returns.find((x) => x.id === id);
                      return (
                        r &&
                        (r.status === "draft" ||
                          r.status === "pickup_scheduled")
                      );
                    });
                    if (cancelable.length === 0) {
                      setToast({
                        open: true,
                        message:
                          "Selected returns cannot be cancelled (already dispatched/received).",
                        severity: "error",
                      });
                      return;
                    }
                    setCancelModal({ open: true, ids: cancelable });
                  }}
                  className="bg-white border border-[#E2D4B8] hover:border-[#991B1B] text-[#991B1B] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                >
                  ✕ Cancel Returns ({cancelableSelectedCount(selected)})
                </button>
                <button
                  onClick={handleExport}
                  className="bg-white border border-[#EADFC8] hover:border-[#546B41] text-[#2F3A22] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors shadow-sm flex items-center gap-1.5"
                >
                  ↧ Export
                </button>
              </div>
              <button
                onClick={() => setSelected([])}
                className="ml-auto text-xs text-[#8A9270] hover:text-[#B4623F] transition-colors cursor-pointer"
              >
                Clear selection
              </button>
            </div>
          )}

          {/* Table */}
          {loading ? (
            <div className="py-20 flex items-center justify-center gap-3">
              <svg
                className="animate-spin w-5 h-5 text-[#546B41]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
                <path d="M12 2a10 10 0 0110 10" />
              </svg>
              <span className="text-sm text-[#8A9270]">Loading returns...</span>
            </div>
          ) : returns.length === 0 ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#F6F3ED] border border-[#EADFC8] flex items-center justify-center">
                <svg
                  className="w-6 h-6 text-[#8A9270]"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6"
                  />
                </svg>
              </div>
              <div>
                <p className="text-sm font-semibold text-[#2F3A22]">
                  No returns found
                </p>
                <p className="text-xs text-[#8A9270] mt-1">
                  {activeTab === "draft"
                    ? "Click + RETURN to create a new return request."
                    : "No returns in this status yet."}
                </p>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto relative pb-5">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#FAF7F2] border-b border-[#EADFC8]">
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={
                          returns.length > 0 &&
                          selected.length === returns.length
                        }
                        onChange={() =>
                          setSelected((p) =>
                            p.length === returns.length
                              ? []
                              : returns.map((r) => r.id),
                          )
                        }
                        className="w-4 h-4 text-[#546B41] bg-white border-[#EADFC8] rounded focus:ring-[#546B41]/20 accent-[#546B41]"
                      />
                    </th>
                    {[
                      "Return ID",
                      "Customer",
                      "Items",
                      "Return Reason",
                      "Value",
                      "Drop Warehouse",
                      "Status",
                      "Action",
                    ].map((h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-left text-xs font-semibold text-[#8A9270] uppercase tracking-wide"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F5F0E8]">
                  {returns.map((r) => {
                    const parsedItems: Array<{
                      name: string;
                      sku?: string;
                      quantity: number;
                      unit_price: number;
                    }> = Array.isArray(r.items)
                      ? r.items
                      : typeof r.items === "string"
                        ? (JSON.parse(r.items) as Array<{
                            name: string;
                            sku?: string;
                            quantity: number;
                            unit_price: number;
                          }>)
                        : [];
                    const totalAmount = parsedItems.reduce(
                      (s, i) => s + i.quantity * Number(i.unit_price),
                      0,
                    );
                    const itemSummary = parsedItems
                      .map((i) => `${i.name} ×${i.quantity}`)
                      .join(", ");
                    return (
                      <tr
                        key={r.id}
                        className="hover:bg-[#FAF7F2] transition-colors"
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selected.includes(r.id)}
                            onChange={() =>
                              setSelected((p) =>
                                p.includes(r.id)
                                  ? p.filter((x) => x !== r.id)
                                  : [...p, r.id],
                              )
                            }
                            className="w-4 h-4 text-[#546B41] bg-white border-[#EADFC8] rounded focus:ring-[#546B41]/20 accent-[#546B41]"
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-bold text-[#546B41]">
                          {r.return_id ?? r.id.slice(0, 8).toUpperCase()}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#2F3A22] text-sm">
                            {r.consignee_name}
                          </div>
                          <div className="text-xs text-[#8A9270]">
                            {r.consignee_phone}
                          </div>
                          <div className="text-[11px] text-[#B0A890]">
                            {r.shopify_order_id || r.mozopost_order_id}
                          </div>
                        </td>
                        <td className="px-4 py-3 max-w-[180px]">
                          <div className="text-xs text-[#475569] truncate">
                            {itemSummary}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-[#2F3A22]">
                          {r.return_reason}
                        </td>
                        <td className="px-4 py-3 font-mono text-sm font-bold text-[#2F3A22]">
                          ₹{totalAmount.toFixed(0)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#475569]">
                          {r.warehouse_name || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${STATUS_BADGE[r.status] || "bg-[#F1F5F9] text-[#475569]"}`}
                          >
                            {r.status.replace(/_/g, " ")}
                          </span>
                          {r.status !== 'draft' && (r.courier_name || r.awb_number) && (
                            <div className="mt-1.5 flex flex-col">
                              {r.courier_name && (
                                <span className="text-[11px] font-bold text-[#546B41]">{r.courier_name}</span>
                              )}
                              {r.awb_number && (
                                <span className="text-[10px] font-mono text-[#8A9270] tracking-wider">{r.awb_number}</span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {r.status === 'draft' ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setCourierModalReturn(r);
                              }}
                              className="px-3 py-1.5 text-xs font-bold bg-[#546B41] text-white rounded-lg hover:bg-[#2F3A22] transition-colors shadow-sm"
                            >
                              SHIP
                            </button>
                          ) : (
                            <span className="text-xs text-[#8A9270] italic">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* New Return Drawer */}
      <NewReturnDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onDraftCreated={() => load()}
        onCreated={(msg) => {
          setDrawerOpen(false);
          setToast({
            open: true,
            message: msg || "Return request created!",
            severity: "success",
          });
          load();
        }}
      />

      {/* Assign Courier Modal for draft returns from table */}
      {courierModalReturn && (
        <CourierPickupModal
          returnRequest={courierModalReturn}
          onClose={() => setCourierModalReturn(null)}
          onAssigned={() => {
            setCourierModalReturn(null);
            setToast({
              open: true,
              message: "Courier assigned & pickup scheduled!",
              severity: "success",
            });
            load();
          }}
        />
      )}

      {/* Bulk Ship Modal */}
      <BulkShipReturnModal
        open={bulkShipModal.open}
        returnIds={bulkShipModal.ids}
        onClose={() => setBulkShipModal({ open: false, ids: [] })}
        onSuccess={() => {
          setBulkShipModal({ open: false, ids: [] });
          load();
        }}
      />

      <CancelReturnModal
        open={cancelModal.open}
        returnIds={cancelModal.ids}
        onClose={() => setCancelModal({ open: false, ids: [] })}
        onSuccess={(msg) => {
          setCancelModal({ open: false, ids: [] });
          setToast({ open: true, message: msg, severity: "success" });
          load();
        }}
      />

      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast((p) => ({ ...p, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity={toast.severity}
          onClose={() => setToast((p) => ({ ...p, open: false }))}
          sx={{ width: "100%" }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </>
  );
}
