"use client";

import { useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";

export default function CancelReturnModal({
  open,
  returnIds,
  onClose,
  onSuccess,
}: {
  open: boolean;
  returnIds: string[];
  onClose: () => void;
  onSuccess: (msg: string) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  async function handleCancel() {
    setSubmitting(true);
    setError("");
    try {
      const { data } = await api.post("/returns/bulk-cancel", { ids: returnIds });
      onSuccess(data.message);
    } catch (err) {
      setError(apiErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 border border-[#EADFC8] overflow-hidden">
        <div className="p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#FEF2F2] flex items-center justify-center mx-auto">
            <svg className="w-6 h-6 text-[#EF4444]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          
          <div>
            <h3 className="text-lg font-bold text-[#2F3A22]">Cancel Return{returnIds.length > 1 ? "s" : ""}</h3>
            <p className="text-sm text-[#8A9270] mt-1">
              Are you sure you want to cancel {returnIds.length} return request{returnIds.length > 1 ? "s" : ""}?
              If a courier was already scheduled, the pickup charge will be refunded to your wallet.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FEE2E2] text-sm text-[#991B1B] font-medium text-left">
              {error}
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={onClose}
              disabled={submitting}
              className="flex-1 py-2.5 text-sm font-bold border border-[#EADFC8] text-[#8A9270] rounded-xl hover:bg-[#FAF7F2] transition-colors disabled:opacity-50"
            >
              KEEP IT
            </button>
            <button
              onClick={handleCancel}
              disabled={submitting}
              className="flex-1 py-2.5 bg-[#EF4444] text-white text-sm font-bold rounded-xl hover:bg-[#DC2626] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {submitting ? (
                <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
                  <path d="M12 2a10 10 0 0110 10" />
                </svg>
              ) : "YES, CANCEL"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
