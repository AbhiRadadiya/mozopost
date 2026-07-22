"use client";

import { useState, useRef, useEffect } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Modal } from "./ui/Modal";

export function AddMoneyModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [amount, setAmount]       = useState<string>("1000");
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState("");
  const payuFormRef               = useRef<HTMLFormElement>(null);
  const [payuData, setPayuData]   = useState<any>(null);
  const [payuUrl, setPayuUrl]     = useState<string>("");
  const [paymentStatus, setPaymentStatus] = useState<"input" | "loading" | "success" | "error">("input");

  const quickAmounts = [500, 1000, 2000, 5000];

  // Listen for message from the popup (when payment completes)
  useEffect(() => {
    const handleMessage = (e: MessageEvent) => {
      if (e.data === "payu_success") {
        setPaymentStatus("success");
      } else if (e.data === "payu_failure") {
        setPaymentStatus("error");
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  async function handleProceed() {
    const amt = parseFloat(amount);
    if (!amt || amt < 100) { setError("Minimum recharge amount is ₹100"); return; }
    if (amt > 100000) { setError("Maximum recharge amount is ₹1,00,000"); return; }
    setError("");
    setLoading(true);
    try {
      const { data } = await api.post("/payments/payu/initiate", { amount: amt });
      setPayuData(data.formData);
      setPayuUrl(data.payuUrl);
      setPaymentStatus("loading");
      // Wait for React to render the form, then submit it into the popup
      setTimeout(() => {
        const left = window.screen.width / 2 - 300;
        const top = window.screen.height / 2 - 350;
        window.open("", "payu_popup", `width=600,height=700,left=${left},top=${top}`);
        if (payuFormRef.current) payuFormRef.current.submit();
      }, 200);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      isOpen={open}
      onClose={() => {
        if (paymentStatus !== "loading") onClose();
      }}
      width={paymentStatus === "input" ? "460px" : "500px"}
      title={
        paymentStatus === "input" ? (
          <div className="flex gap-3 items-center">
            <div className="w-10 h-10 rounded-xl bg-[#546B41] flex items-center justify-center text-white shrink-0 shadow-sm">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="6" width="18" height="12" rx="2" />
                <path d="M7 12h.01M17 12h.01" />
              </svg>
            </div>
            <div>Add Money to Wallet</div>
          </div>
        ) : (
          <div className="flex justify-between items-center w-full">
            <span>Complete Payment</span>
            <button onClick={onClose} className="text-sm font-medium text-red-500 hover:text-red-700">Cancel</button>
          </div>
        )
      }
      subtitle={paymentStatus === "input" ? "Funds are added instantly after payment" : paymentStatus === "loading" ? "Please do not refresh the page" : ""}
    >
      <div className="space-y-5">
        {paymentStatus === "input" && (
          <>
            {/* Quick Select */}
            <div>
              <div className="text-[10px] font-bold text-[#8A9270] uppercase tracking-widest mb-2.5">Quick Select</div>
              <div className="grid grid-cols-4 gap-2.5">
                {quickAmounts.map((amt) => (
                  <button key={amt} onClick={() => setAmount(amt.toString())}
                    className={`py-2 rounded-lg text-sm font-semibold border transition-colors ${
                      amount === amt.toString()
                        ? "bg-[#EDF0E4] border-[#CBD7B5] text-[#546B41] shadow-sm"
                        : "bg-white border-[#EADFC8] text-[#6B7556] hover:bg-[#FFF8EC]"
                    }`}>
                    ₹{amt.toLocaleString("en-IN")}
                  </button>
                ))}
              </div>
            </div>

            {/* Divider */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-[#EADFC8]" />
              <div className="text-[10px] font-bold text-[#8A9270] uppercase tracking-widest">Or Enter Amount</div>
              <div className="flex-1 h-px bg-[#EADFC8]" />
            </div>

            {/* Enter Amount */}
            <div>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#546B41] font-bold">₹</span>
                <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-[#FFF8EC] border border-[#EADFC8] rounded-xl pl-8 pr-4 py-3 text-[#2F3A22] font-bold text-lg outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10 transition-all"
                />
              </div>
              <div className="flex justify-between mt-2 text-[10px] font-semibold text-[#8A9270]">
                <span>Min: ₹100</span>
                <span>Max: ₹1,00,000</span>
              </div>
            </div>

            {/* Error */}
            {error && (
              <div className="text-[12px] font-medium text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            {/* Submit */}
            <button onClick={handleProceed} disabled={loading}
              className="w-full py-3.5 rounded-xl bg-[#546B41] text-white font-semibold text-sm hover:bg-[#3C4E2D] transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-60">
              {loading ? (
                <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                  <path d="M12 2a10 10 0 0110 10" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
                </svg>
              )}
              {loading ? "Initiating..." : `Pay ₹${Number(amount || 0).toLocaleString("en-IN")}`}
            </button>
            
            {/* Footer */}
            <div className="text-center flex items-center justify-center gap-1.5 text-[10px] font-medium text-[#8A9270]">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0110 0v4" />
              </svg>
              256-bit SSL secured payments · PCI DSS compliant
            </div>
          </>
        )}

        {paymentStatus === "loading" && (
          <div className="w-full flex flex-col items-center justify-center bg-white rounded-lg border border-[#EADFC8]" style={{ height: "400px" }}>
            <svg className="animate-spin w-10 h-10 text-[#546B41] mb-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
              <path d="M12 2a10 10 0 0110 10" />
            </svg>
            <div className="text-[#2F3A22] font-semibold text-lg">Payment in Progress</div>
            <div className="text-[#8A9270] text-sm mt-2 max-w-[280px] text-center">
              Please complete the payment in the secure window that just opened. Do not close this modal.
            </div>
          </div>
        )}

        {paymentStatus === "error" && (
          <div className="w-full flex flex-col items-center justify-center bg-[#FEF2F2] rounded-lg border border-[#FECACA] p-8 text-center" style={{ minHeight: "400px" }}>
            <div className="w-16 h-16 rounded-full bg-[#FEE2E2] flex items-center justify-center text-[#DC2626] mb-5">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 8v4m0 4h.01" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-[#991B1B] mb-2">Payment Failed</h3>
            <p className="text-[#B91C1C] text-sm mb-6 max-w-[280px]">
              We couldn't process your payment. Your card has not been charged. Please try again.
            </p>
            <button onClick={() => setPaymentStatus("input")}
              className="px-6 py-2.5 rounded-xl bg-[#DC2626] text-white font-semibold text-sm hover:bg-[#B91C1C] transition-colors shadow-sm">
              Try Again
            </button>
          </div>
        )}

        {paymentStatus === "success" && (
          <div className="w-full flex flex-col items-center justify-center bg-[#F0FDF4] rounded-lg border border-[#BBF7D0] p-8 text-center" style={{ minHeight: "400px" }}>
            <div className="w-16 h-16 rounded-full bg-[#DCFCE7] flex items-center justify-center text-[#16A34A] mb-5">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
                <path d="M22 4L12 14.01l-3-3" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-[#14532D] mb-2">Payment Successful!</h3>
            <p className="text-[#166534] text-sm mb-6 max-w-[280px]">
              ₹{Number(amount).toLocaleString("en-IN")} has been added to your Mozopost wallet successfully.
            </p>
            <button onClick={() => { onClose(); window.location.reload(); }}
              className="px-6 py-2.5 rounded-xl bg-[#16A34A] text-white font-semibold text-sm hover:bg-[#15803D] transition-colors shadow-sm">
              Done
            </button>
          </div>
        )}

        {/* Hidden PayU form — auto-submitted into popup after API call */}
        {payuData && (
          <form ref={payuFormRef} target="payu_popup" method="POST" action={payuUrl} style={{ display: "none" }}>
            {Object.entries(payuData).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={String(v)} />
            ))}
          </form>
        )}
      </div>
    </Modal>
  );
}
