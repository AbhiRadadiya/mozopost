"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Snackbar, Alert } from "@mui/material";
import SingleReturnForm from "./SingleReturnForm";

/* ── Types ──────────────────────────────────────────────── */
interface EligibleOrder {
  id: string;
  mozopost_order_id: string;
  shopify_order_id: string | null;
  consignee_name: string;
  consignee_phone: string;
  consignee_email: string;
  consignee_address1: string;
  consignee_address2: string | null;
  consignee_city: string;
  consignee_state: string;
  consignee_pincode: string;
  created_at: string;
  items: Array<{ id: string; name: string; sku: string; quantity: number; unit_price: number }>;
}

interface Warehouse {
  id: string;
  name: string;
  address_line1: string;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
}

interface ReturnItem {
  name: string;
  sku: string;
  quantity: number;
  unit_price: number;
  maxQty: number;
  toReturn: number;
}

interface CourierOption {
  courierId: string;
  courierName: string;
  courierCode: string;
  rate: number;
  rateWithGst: number;
}

const RETURN_REASONS = [
  "Damaged in transit",
  "Wrong item delivered",
  "Customer changed mind",
  "Product defective",
  "Size / fit issue",
  "Other",
];

/* ── Drawer Component ───────────────────────────────────── */
export default function NewReturnDrawer({
  open,
  onClose,
  onCreated,
  onDraftCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (msg?: string) => void;
  onDraftCreated?: () => void;
}) {
  const [step, setStep] = useState(1);
  const [activeTab, setActiveTab] = useState("Existing Order");
  const [search, setSearch] = useState("");
  const [orders, setOrders] = useState<EligibleOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<EligibleOrder | null>(null);
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);
  const [returnReason, setReturnReason] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupPincode, setPickupPincode] = useState("");
  const [pickupCity, setPickupCity] = useState("");
  const [pickupState, setPickupState] = useState("");
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [couriers, setCouriers] = useState<CourierOption[]>([]);
  const [loadingCouriers, setLoadingCouriers] = useState(false);
  const [showCourierStep, setShowCourierStep] = useState(false);
  const [createdReturnId, setCreatedReturnId] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: "success" | "error" | "info" }>({
    open: false, message: "", severity: "info",
  });

  // Load orders on open / search change
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(fetchOrders, search ? 400 : 0);
    return () => clearTimeout(timer);
  }, [open, search]);

  // Load warehouses when reaching step 4 or Single Order tab
  useEffect(() => {
    if ((step === 4 || activeTab === "Single Order") && warehouses.length === 0) {
      fetchWarehouses();
    }
  }, [step, activeTab]);

  // Reset on close
  useEffect(() => {
    if (!open) {
      setTimeout(resetAll, 300);
    }
  }, [open]);

  function resetAll() {
    setStep(1); setSearch(""); setSelectedOrder(null);
    setReturnItems([]); setReturnReason("");
    setPickupAddress(""); setPickupPincode(""); setPickupCity(""); setPickupState("");
    setSelectedWarehouseId(""); setCouriers([]);
    setCreatedReturnId(null); setShowCourierStep(false);
  }

  async function fetchOrders() {
    setLoadingOrders(true);
    try {
      const { data } = await api.get(`/returns/eligible-orders${search ? `?search=${encodeURIComponent(search)}` : ""}`);
      setOrders(data.orders);
    } catch (_) { setOrders([]); }
    finally { setLoadingOrders(false); }
  }

  async function fetchWarehouses() {
    try {
      const { data } = await api.get("/warehouses");
      setWarehouses(data.warehouses);
      const def = data.warehouses.find((w: Warehouse) => w.is_default);
      if (def) setSelectedWarehouseId(def.id);
    } catch (_) {}
  }

  function selectOrder(order: EligibleOrder) {
    setSelectedOrder(order);
    setReturnItems(
      order.items.map((i) => ({
        name: i.name, sku: i.sku || "", quantity: i.quantity,
        unit_price: i.unit_price, maxQty: i.quantity, toReturn: 0,
      }))
    );
    setPickupAddress(`${order.consignee_address1}${order.consignee_address2 ? ", " + order.consignee_address2 : ""}`);
    setPickupPincode(order.consignee_pincode);
    setPickupCity(order.consignee_city);
    setPickupState(order.consignee_state);
    setStep(2);
  }

  function adjustQty(idx: number, delta: number) {
    setReturnItems((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], toReturn: Math.max(0, Math.min(next[idx].maxQty, next[idx].toReturn + delta)) };
      return next;
    });
  }

  async function handleCreateReturn() {
    const itemsToReturn = returnItems.filter((i) => i.toReturn > 0).map((i) => ({
      name: i.name, sku: i.sku, quantity: i.toReturn, unit_price: i.unit_price,
    }));

    if (itemsToReturn.length === 0) {
      setToast({ open: true, message: "Please select at least one item to return.", severity: "error" });
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post("/returns", {
        orderId: selectedOrder!.id, returnReason,
        items: itemsToReturn, pickupAddress, pickupPincode, pickupCity, pickupState,
        warehouseId: selectedWarehouseId,
      });

      setCreatedReturnId(data.returnRequest.id);
      setStep(5);
      setShowCourierStep(true);
      if (onDraftCreated) onDraftCreated();

      // Fetch courier options
      const warehouse = warehouses.find((w) => w.id === selectedWarehouseId);
      if (warehouse) {
        setLoadingCouriers(true);
        try {
          const res = await api.get(
            `/returns/courier-options?pickupPincode=${pickupPincode}&warehousePincode=${warehouse.pincode}&weightKg=0.5`
          );
          setCouriers(res.data.couriers);
        } catch (_) { setCouriers([]); }
        finally { setLoadingCouriers(false); }
      }
    } catch (err) {
      setToast({ open: true, message: apiErrorMessage(err), severity: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  async function assignCourier(c: CourierOption) {
    if (!createdReturnId) return;
    setAssigning(c.courierId);
    try {
      await api.patch(`/returns/${createdReturnId}/assign-courier`, {
        courierId: c.courierId, pickupCharge: c.rateWithGst,
      });
      onCreated("Pickup scheduled with " + c.courierName + "!");
    } catch (err) {
      setToast({ open: true, message: apiErrorMessage(err), severity: "error" });
      setAssigning(null);
    }
  }

  const canProceedStep2 = returnItems.some((i) => i.toReturn > 0) && returnReason.length > 0;
  const canProceedStep3 = pickupAddress.trim().length > 5 && pickupPincode.length === 6;
  const canProceedStep4 = !!selectedWarehouseId;
  const selectedItemCount = returnItems.reduce((s, i) => s + i.toReturn, 0);
  const orderLabel = selectedOrder
    ? `${selectedItemCount} Item${selectedItemCount !== 1 ? "s" : ""} | ${new Date(selectedOrder.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}`
    : "Return Order";

  const STEP_TITLE: Record<number, string> = {
    1: "Return Order", 2: "Select items to return",
    3: "Confirm pickup details", 4: "Select return destination", 5: "Select courier",
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/30 backdrop-blur-sm transition-opacity duration-300 ${open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
        onClick={onClose}
      />

      {/* Slide-in Drawer — full height, right side, max-w-2xl (matches Orders module) */}
      <div className={`fixed right-0 top-0 z-50 h-full w-full max-w-2xl bg-[#FAFAFA] shadow-2xl transition-transform duration-300 ease-out flex flex-col ${open ? "translate-x-0" : "translate-x-full"}`}>

        {/* ── Header ── */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFC8] bg-white shrink-0">
          <div className="flex items-center gap-3">
            {step > 1 && step < 5 && (
              <button
                onClick={() => setStep((s) => s - 1)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8A9270] hover:bg-[#FFF8EC] hover:text-[#546B41] transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
              </button>
            )}
            <div>
              <h2 className="text-base font-bold text-[#2F3A22]">
                {activeTab === "Single Order" ? "Create Return Request" : step === 1 ? "Return Order" : step === 5 ? "Select Courier" : orderLabel}
              </h2>
              <p className="text-xs text-[#8A9270] mt-0.5">
                {activeTab === "Single Order" ? "Fill in the details for a manual return" : STEP_TITLE[step]}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8A9270] hover:bg-[#FFF8EC] hover:text-[#546B41] transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* ── Tab Bar (only steps 1-4) ── */}
        {step < 5 && (
          <div className="flex border-b border-[#EADFC8] bg-white shrink-0">
            {["Existing Order", "Single Order"].map((t) => (
              <button
                key={t}
                onClick={() => setActiveTab(t)}
                className={`px-5 py-3 text-sm font-semibold border-b-2 transition-colors ${
                  activeTab === t
                    ? "border-[#546B41] text-[#546B41]"
                    : "border-transparent text-[#B0A890] hover:text-[#546B41]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}

        {/* ── Scrollable Body ── */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          {/* ── Single Order Tab Content ── */}
          {activeTab === "Single Order" && step < 5 && (
            <SingleReturnForm 
              warehouses={warehouses}
              onReturnCreated={(returnId, pickupPincode, warehouseId) => {
                setCreatedReturnId(returnId);
                setPickupPincode(pickupPincode);
                setSelectedWarehouseId(warehouseId);
                setStep(5);
                setShowCourierStep(true);
                if (onDraftCreated) onDraftCreated();
                // Fetch courier options
                const warehouse = warehouses.find((w) => w.id === warehouseId);
                if (warehouse) {
                  setLoadingCouriers(true);
                  api.get(`/returns/courier-options?pickupPincode=${pickupPincode}&warehousePincode=${warehouse.pincode}&weightKg=0.5`)
                    .then((res) => setCouriers(res.data.couriers))
                    .catch(() => setCouriers([]))
                    .finally(() => setLoadingCouriers(false));
                }
              }}
            />
          )}

          {/* ── Existing Order Wizard (Steps 1-4) ── */}
          {activeTab === "Existing Order" && step === 1 && (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-bold text-[#2F3A22]">Search an order</p>
                <p className="text-xs text-[#8A9270] mt-0.5">Search using customer or order details to process a return</p>
              </div>

              <div className="relative">
                <svg className="absolute left-3.5 top-3 w-4 h-4 text-[#B0A890]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  type="text"
                  placeholder="Search by Order ID, customer name..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 text-sm border border-[#EADFC8] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10 placeholder:text-[#B0A890]"
                />
              </div>

              {loadingOrders ? (
                <div className="flex items-center justify-center gap-2 py-12">
                  <svg className="animate-spin w-5 h-5 text-[#546B41]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
                    <path d="M12 2a10 10 0 0110 10" />
                  </svg>
                  <span className="text-sm text-[#8A9270]">Searching orders...</span>
                </div>
              ) : orders.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#8A9270]">
                  {search ? "No orders found matching your search." : "No eligible orders found for return."}
                </div>
              ) : (
                <div className="divide-y divide-[#F5F0E8] rounded-xl border border-[#EADFC8] bg-white overflow-hidden">
                  {orders.map((order) => (
                    <div key={order.id} className="flex items-center gap-4 px-4 py-4 hover:bg-[#FAF7F2] transition-colors">
                      <div className="w-32 shrink-0 text-xs font-bold text-[#2F3A22] font-mono truncate">
                        #{order.shopify_order_id || order.mozopost_order_id}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-[#546B41] truncate">{order.consignee_name}</div>
                        <div className="text-xs text-[#8A9270]">{order.consignee_phone}</div>
                      </div>
                      <div className="text-xs text-[#8A9270] shrink-0">
                        {order.items.length} item{order.items.length !== 1 ? "s" : ""}
                      </div>
                      <button
                        onClick={() => selectOrder(order)}
                        className="px-3 py-1.5 text-xs font-bold border border-[#EADFC8] text-[#546B41] rounded-lg hover:bg-[#EDF0E4] hover:border-[#CBD7B5] transition-colors shrink-0"
                      >
                        SELECT
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "Existing Order" && step === 2 && selectedOrder && (
            <div className="space-y-6">
              <div>
                <p className="text-sm font-bold text-[#2F3A22]">Select items to return</p>
                <p className="text-xs text-[#8A9270] mt-0.5">Adjust quantities and provide a reason for the return</p>
              </div>

              <div className="p-4 bg-[#FAF7F2] rounded-xl border border-[#EADFC8] flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-[#2F3A22]">Order #{selectedOrder.shopify_order_id || selectedOrder.mozopost_order_id}</div>
                  <div className="text-xs text-[#8A9270] mt-0.5">{selectedOrder.consignee_name} · {selectedOrder.consignee_phone}</div>
                </div>
                <button 
                  onClick={() => setStep(1)} 
                  className="px-3 py-1.5 text-xs font-bold bg-white border border-[#EADFC8] text-[#546B41] rounded-lg hover:bg-[#EDF0E4] hover:border-[#CBD7B5] transition-colors"
                >
                  CHANGE
                </button>
              </div>

              <div className="rounded-xl border border-[#EADFC8] overflow-hidden bg-white">
                <div className="grid grid-cols-[1fr_80px_100px] px-4 py-2.5 bg-[#FAF7F2] border-b border-[#EADFC8]">
                  <span className="text-xs font-semibold text-[#8A9270] uppercase tracking-wide">Item</span>
                  <span className="text-xs font-semibold text-[#8A9270] uppercase tracking-wide text-center">Qty</span>
                  <span className="text-xs font-semibold text-[#8A9270] uppercase tracking-wide text-center">To Return</span>
                </div>
                {returnItems.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_80px_100px] items-center px-4 py-4 border-b border-[#F5F0E8] last:border-0">
                    <div>
                      <div className="text-sm font-semibold text-[#2F3A22] leading-snug truncate" title={item.name}>{item.name}</div>
                      <div className="text-xs text-[#B0A890] mt-0.5">
                        SKU: {item.sku || "—"} · ₹{item.unit_price.toFixed(2)}
                      </div>
                    </div>
                    <div className="text-center text-sm font-mono text-[#475569]">{item.quantity}</div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        onClick={() => adjustQty(idx, -1)}
                        className="w-7 h-7 flex items-center justify-center rounded-full border border-[#EADFC8] text-[#8A9270] hover:bg-[#FAF7F2] hover:border-[#CBD7B5] transition-colors"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M20 12H4" />
                        </svg>
                      </button>
                      <span className={`text-sm font-bold w-5 text-center ${item.toReturn > 0 ? "text-[#546B41]" : "text-[#B0A890]"}`}>{item.toReturn}</span>
                      <button
                        onClick={() => adjustQty(idx, 1)}
                        className="w-7 h-7 flex items-center justify-center rounded-full border border-[#EADFC8] text-[#8A9270] hover:bg-[#FAF7F2] hover:border-[#CBD7B5] transition-colors"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-semibold text-[#2F3A22]">
                  Return reason <span className="text-red-500">*</span>
                </label>
                <select
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm border border-[#EADFC8] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10 appearance-none"
                  style={{ backgroundImage: "url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%236b7280' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e\")", backgroundPosition: "right 0.75rem center", backgroundRepeat: "no-repeat", backgroundSize: "1.2em" }}
                >
                  <option value="">Select return reason</option>
                  {RETURN_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>
          )}

          {activeTab === "Existing Order" && step === 3 && selectedOrder && (
            <div className="space-y-5">
              <div>
                <p className="text-sm font-bold text-[#2F3A22]">Confirm pickup details</p>
                <p className="text-xs text-[#8A9270] mt-0.5">Review the customer's details for the pickup</p>
              </div>
              <div className="space-y-4 bg-white rounded-xl border border-[#EADFC8] p-5">
                <div>
                  <label className="text-xs text-[#8A9270] font-semibold uppercase tracking-wide">Street Address <span className="text-red-500">*</span></label>
                  <textarea
                    value={pickupAddress}
                    onChange={(e) => setPickupAddress(e.target.value)}
                    rows={2}
                    className="w-full mt-2 px-4 py-2.5 text-sm border border-[#EADFC8] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10 resize-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-[#8A9270] font-semibold uppercase tracking-wide">Pincode <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      maxLength={6}
                      value={pickupPincode}
                      onChange={(e) => setPickupPincode(e.target.value)}
                      className="w-full mt-2 px-4 py-2.5 text-sm border border-[#EADFC8] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#8A9270] font-semibold uppercase tracking-wide">City <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={pickupCity}
                      onChange={(e) => setPickupCity(e.target.value)}
                      className="w-full mt-2 px-4 py-2.5 text-sm border border-[#EADFC8] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#8A9270] font-semibold uppercase tracking-wide">State <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={pickupState}
                      onChange={(e) => setPickupState(e.target.value)}
                      className="w-full mt-2 px-4 py-2.5 text-sm border border-[#EADFC8] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#8A9270] font-semibold uppercase tracking-wide">Country</label>
                    <div className="mt-2 px-4 py-2.5 text-sm border border-[#EADFC8] rounded-xl bg-[#FAF7F2] text-[#8A9270]">India</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "Existing Order" && step === 4 && selectedOrder && (
            <div className="space-y-5">
              <div>
                <p className="text-sm font-bold text-[#2F3A22]">Select return destination</p>
                <p className="text-xs text-[#8A9270] mt-0.5">Choose the warehouse where the returned items should be dropped</p>
              </div>
              <div className="bg-white rounded-xl border border-[#EADFC8] p-5 space-y-3">
                <label className="text-xs text-[#8A9270] font-semibold uppercase tracking-wide">
                  Drop Warehouse <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedWarehouseId}
                  onChange={(e) => setSelectedWarehouseId(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm border border-[#EADFC8] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10 appearance-none"
                  style={{ backgroundImage: "url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%236b7280' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e\")", backgroundPosition: "right 0.75rem center", backgroundRepeat: "no-repeat", backgroundSize: "1.2em" }}
                >
                  <option value="">Select warehouse...</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} — {w.address_line1}, {w.city}
                    </option>
                  ))}
                </select>

                {selectedWarehouseId && (() => {
                  const w = warehouses.find((wh) => wh.id === selectedWarehouseId);
                  if (!w) return null;
                  return (
                    <div className="p-3 rounded-xl bg-[#F6F3ED] border border-[#EADFC8] text-xs text-[#2F3A22] space-y-0.5">
                      <div className="font-semibold text-[#546B41]">{w.name}</div>
                      <div>{w.address_line1}, {w.city}, {w.state} — {w.pincode}</div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* ── Step 5: Courier Selection ── */}
          {step === 5 && (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-bold text-[#2F3A22]">Select courier for pickup</p>
                <p className="text-xs text-[#8A9270] mt-0.5">Pickup pincode: {pickupPincode}</p>
              </div>

              {loadingCouriers ? (
                <div className="flex items-center justify-center gap-2 py-12">
                  <svg className="animate-spin w-5 h-5 text-[#546B41]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
                    <path d="M12 2a10 10 0 0110 10" />
                  </svg>
                  <span className="text-sm text-[#8A9270]">Checking courier availability...</span>
                </div>
              ) : couriers.length === 0 ? (
                <div className="rounded-xl border border-[#EADFC8] bg-white p-8 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#F6F3ED] border border-[#EADFC8] flex items-center justify-center mx-auto mb-3">
                    <svg className="w-5 h-5 text-[#B0A890]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                    </svg>
                  </div>
                  <p className="text-sm font-semibold text-[#2F3A22]">No couriers available at this pincode</p>
                  <p className="text-xs text-[#8A9270] mt-1">Your return has been saved as a draft. Assign a courier anytime from the Returns list.</p>
                  <button
                    onClick={() => onCreated("Return saved as draft. Assign courier from the Returns list.")}
                    className="mt-4 px-4 py-2 bg-[#546B41] text-white text-sm font-semibold rounded-xl hover:bg-[#2F3A22] transition-colors"
                  >
                    OK, Got it
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {couriers.map((c) => (
                    <div
                      key={c.courierId}
                      className="flex items-center justify-between p-4 rounded-xl border border-[#EADFC8] bg-white hover:border-[#CBD7B5] hover:bg-[#FAF7F2] transition-all"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#F6F3ED] border border-[#EADFC8] flex items-center justify-center">
                          <svg className="w-5 h-5 text-[#546B41]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                          </svg>
                        </div>
                        <div>
                          <div className="text-sm font-bold text-[#2F3A22]">{c.courierName}</div>
                          <div className="text-xs text-[#8A9270]">{c.courierCode}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <div className="text-base font-bold text-[#2F3A22] font-mono">₹{c.rateWithGst}</div>
                          <div className="text-[10px] text-[#B0A890]">incl. GST</div>
                        </div>
                        <button
                          onClick={() => assignCourier(c)}
                          disabled={!!assigning}
                          className="px-4 py-2 bg-[#546B41] text-white text-xs font-bold rounded-lg hover:bg-[#2F3A22] transition-colors disabled:opacity-50 min-w-[80px]"
                        >
                          {assigning === c.courierId ? (
                            <svg className="animate-spin w-4 h-4 mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
                              <path d="M12 2a10 10 0 0110 10" />
                            </svg>
                          ) : "PICKUP"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Footer ── */}
        {step < 5 && (
          <div className="px-6 py-4 border-t border-[#EADFC8] bg-white shrink-0">
            {step === 1 && (
              <p className="text-xs text-[#B0A890] text-center">Select an order to begin the return process</p>
            )}
            {step === 2 && (
              <button
                onClick={() => setStep(3)}
                disabled={!canProceedStep2}
                className="w-full py-3 bg-[#546B41] text-white text-sm font-bold rounded-xl hover:bg-[#2F3A22] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                NEXT
              </button>
            )}
            {step === 3 && (
              <button
                onClick={() => setStep(4)}
                disabled={!canProceedStep3}
                className="w-full py-3 bg-[#546B41] text-white text-sm font-bold rounded-xl hover:bg-[#2F3A22] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                NEXT
              </button>
            )}
            {step === 4 && (
              <button
                onClick={handleCreateReturn}
                disabled={!canProceedStep4 || submitting}
                className="w-full py-3 bg-[#546B41] text-white text-sm font-bold rounded-xl hover:bg-[#2F3A22] transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
                      <path d="M12 2a10 10 0 0110 10" />
                    </svg>
                    Creating...
                  </>
                ) : "CREATE RETURN"}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Toast */}
      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast((p) => ({ ...p, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert severity={toast.severity} onClose={() => setToast((p) => ({ ...p, open: false }))} sx={{ width: "100%" }}>
          {toast.message}
        </Alert>
      </Snackbar>
    </>
  );
}
