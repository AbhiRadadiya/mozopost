"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Snackbar, Alert } from "@mui/material";

interface ReturnRequest {
  id: string;
  return_id: string | null;
  pickup_pincode: string;
  pickup_city: string;
}

interface CourierOption {
  courierId: string;
  courierName: string;
  courierCode: string;
  rate: number;
  rateWithGst: number;
}

export default function CourierPickupModal({
  returnRequest,
  onClose,
  onAssigned,
}: {
  returnRequest: ReturnRequest;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const [couriers, setCouriers] = useState<CourierOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: "success" | "error" }>({
    open: false, message: "", severity: "error",
  });

  useEffect(() => {
    async function fetchCouriers() {
      setLoading(true);
      try {
        // Fetch seller's warehouses to get warehouse pincode
        const { data: wData } = await api.get("/warehouses");
        const warehouses: Array<{ id: string; pincode: string }> = wData.warehouses;
        const warehouse = warehouses[0];
        if (!warehouse) { setCouriers([]); setLoading(false); return; }

        const res = await api.get(
          `/returns/courier-options?pickupPincode=${returnRequest.pickup_pincode}&warehousePincode=${warehouse.pincode}&weightKg=0.5`
        );
        setCouriers(res.data.couriers);
      } catch (err) {
        setToast({ open: true, message: apiErrorMessage(err), severity: "error" });
      } finally {
        setLoading(false);
      }
    }
    fetchCouriers();
  }, [returnRequest]);

  async function assign(c: CourierOption) {
    setAssigning(c.courierId);
    try {
      await api.patch(`/returns/${returnRequest.id}/assign-courier`, {
        courierId: c.courierId,
        pickupCharge: c.rateWithGst,
      });
      onAssigned();
    } catch (err) {
      setToast({ open: true, message: apiErrorMessage(err), severity: "error" });
      setAssigning(null);
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 border border-[#EADFC8] overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFC8] bg-[#FAF7F2]">
            <div>
              <h2 className="text-base font-bold text-[#2F3A22]">Assign Pickup Courier</h2>
              <p className="text-xs text-[#8A9270] mt-0.5">
                {returnRequest.return_id ?? returnRequest.id.slice(0, 8).toUpperCase()} · Pickup from {returnRequest.pickup_city} ({returnRequest.pickup_pincode})
              </p>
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

          {/* Body */}
          <div className="p-5 space-y-3 max-h-96 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-10">
                <svg className="animate-spin w-5 h-5 text-[#546B41]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
                  <path d="M12 2a10 10 0 0110 10" />
                </svg>
                <span className="text-sm text-[#8A9270]">Checking courier availability...</span>
              </div>
            ) : couriers.length === 0 ? (
              <div className="py-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#F6F3ED] border border-[#EADFC8] flex items-center justify-center mx-auto mb-3">
                  <svg className="w-5 h-5 text-[#B0A890]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                  </svg>
                </div>
                <p className="text-sm font-semibold text-[#2F3A22]">No couriers available at this pincode</p>
                <p className="text-xs text-[#8A9270] mt-1">Try again later or enable more couriers in your settings.</p>
              </div>
            ) : (
              couriers.map((c) => (
                <div
                  key={c.courierId}
                  className="flex items-center justify-between p-4 rounded-xl border border-[#EADFC8] bg-white hover:border-[#CBD7B5] hover:bg-[#FAF7F2] transition-all"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#F6F3ED] border border-[#EADFC8] flex items-center justify-center">
                      <svg className="w-4 h-4 text-[#546B41]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
                      onClick={() => assign(c)}
                      disabled={!!assigning}
                      className="px-4 py-2 bg-[#546B41] text-white text-xs font-bold rounded-lg hover:bg-[#2F3A22] transition-colors disabled:opacity-50 min-w-[80px] flex items-center justify-center"
                    >
                      {assigning === c.courierId ? (
                        <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
                          <path d="M12 2a10 10 0 0110 10" />
                        </svg>
                      ) : "PICKUP"}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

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
