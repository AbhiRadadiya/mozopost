"use client";
// Force TS server refresh

import { useEffect, useState, useCallback } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Snackbar, Alert } from "@mui/material";
import NewReturnDrawer from "./NewReturnDrawer";
import CourierPickupModal from "./CourierPickupModal";
import CancelReturnModal from "./CancelReturnModal";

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

export default function ReturnsPage() {
  const [activeTab, setActiveTab] = useState("draft");
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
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

  const load = useCallback(async () => {
    setLoading(true);
    setSelected([]);
    try {
      const { data } = await api.get(`/returns?status=${activeTab}`);
      setReturns(data.returns);
    } catch (err) {
      setToast({
        open: true,
        message: apiErrorMessage(err),
        severity: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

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
          <div className="flex overflow-x-auto border-b border-[#EADFC8]">
            {TABS.map((tab) => (
              <button
                key={tab.value}
                onClick={() => setActiveTab(tab.value)}
                className={`flex-shrink-0 flex items-center gap-2 px-5 py-3.5 text-sm font-semibold transition-colors border-b-2 whitespace-nowrap ${
                  activeTab === tab.value
                    ? "border-[#546B41] text-[#546B41] bg-[#F6F3ED]"
                    : "border-transparent text-[#8A9270] hover:text-[#2F3A22] hover:bg-[#FAF7F2]"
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

          {/* Inline Action Bar */}
          {selected.length > 0 && (
            <div className="flex items-center gap-4 bg-[#EDF0E4] border-b border-[#CBD7B5] p-3 px-4 shadow-sm animate-fade-up">
              <span className="text-xs font-semibold text-[#546B41] font-mono">
                {selected.length} selected
              </span>
              <div className="flex items-center gap-2">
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
                  onClick={() => alert("Exporting selected returns...")}
                  className="bg-white border border-[#E2D4B8] hover:border-[#546B41] text-[#2F3A22] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5"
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
