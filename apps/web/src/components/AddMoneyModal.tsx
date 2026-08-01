"use client";

import { useState, useEffect, useCallback } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Modal } from "./ui/Modal";
import { notifyWalletChanged } from "@/lib/wallet-events";

/* ── Extend window to accept Razorpay SDK ── */
declare global {
  interface Window {
    Razorpay: any;
  }
}

export function AddMoneyModal({
  open,
  onClose,
  initialAmount,
}: {
  open: boolean;
  onClose: () => void;
  /** Prefills the box — used when a bulk ship run reports a shortfall. */
  initialAmount?: number;
}) {
  const [amount, setAmount] = useState<string>("1000");

  // Re-seed each time the modal opens so a new shortfall replaces the old one.
  useEffect(() => {
    if (!open) return;
    const seed = Math.max(100, Math.ceil(initialAmount ?? 1000));
    setAmount(String(seed));
  }, [open, initialAmount]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<
    "input" | "processing" | "success" | "error"
  >("input");

  const quickAmounts = [500, 1000, 2000, 5000];

  /* ── Load Razorpay Checkout JS SDK once ── */
  const loadRazorpay = useCallback((): Promise<boolean> => {
    return new Promise((resolve) => {
      if (window.Razorpay) { resolve(true); return; }
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }, []);

  /* ── Reset state whenever modal is opened ── */
  useEffect(() => {
    if (open) {
      setPaymentStatus("input");
      setError("");
      setAmount("1000");
    }
  }, [open]);

  async function handleProceed() {
    const amt = parseFloat(amount);
    if (!amt || amt < 100) { setError("Minimum recharge amount is ₹100"); return; }
    if (amt > 100000) { setError("Maximum recharge amount is ₹1,00,000"); return; }
    setError("");
    setLoading(true);

    try {
      // Step 1: Load SDK
      const sdkLoaded = await loadRazorpay();
      if (!sdkLoaded) {
        setError("Payment SDK failed to load. Check your internet connection and try again.");
        setLoading(false);
        return;
      }

      // Step 2: Create a Razorpay order on our backend
      const { data } = await api.post("/payments/razorpay/create-order", { amount: amt });
      setLoading(false);
      setPaymentStatus("processing");

      // Step 3: Open Razorpay Checkout modal
      const options = {
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        name: "Mozopost",
        description: "Wallet Recharge",
        image: "/logo.png",
        order_id: data.orderId,
        prefill: {
          name: data.prefill?.name || "",
          email: data.prefill?.email || "",
          contact: data.prefill?.contact || "",
        },
        theme: {
          color: "#546B41",
        },
        modal: {
          backdropclose: false,
          escape: false,
          ondismiss: () => {
            // User closed the Razorpay modal without completing payment
            setPaymentStatus("error");
          },
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          // Step 4: Verify signature on our backend & credit wallet
          try {
            await api.post("/payments/razorpay/verify", {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            setPaymentStatus("success");
          } catch (verifyErr) {
            console.error("Verify error:", verifyErr);
            setPaymentStatus("error");
          }
        },
      };

      const rzp = new window.Razorpay(options);

      // Catch payment errors from Razorpay (e.g. card declined)
      rzp.on("payment.failed", (response: any) => {
        console.error("Payment failed:", response.error);
        setPaymentStatus("error");
      });

      rzp.open();
    } catch (err) {
      setError(apiErrorMessage(err));
      setLoading(false);
      setPaymentStatus("input");
    }
  }

  return (
    <Modal
      isOpen={open}
      onClose={() => {
        if (paymentStatus !== "processing") onClose();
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
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#546B41] flex items-center justify-center text-white shrink-0 shadow-sm">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="6" width="18" height="12" rx="2" />
                <path d="M7 12h.01M17 12h.01" />
              </svg>
            </div>
            <div>Mozopost Wallet</div>
          </div>
        )
      }
      subtitle={
        paymentStatus === "input"
          ? "Funds are added instantly after payment"
          : paymentStatus === "processing"
          ? "Complete the secure payment in the Razorpay window"
          : ""
      }
    >
      <div className="space-y-5">
        {/* ── INPUT STATE ── */}
        {paymentStatus === "input" && (
          <>
            {/* Quick Select */}
            <div>
              <div className="text-[10px] font-bold text-[#8A9270] uppercase tracking-widest mb-2.5">Quick Select</div>
              <div className="grid grid-cols-4 gap-2.5">
                {quickAmounts.map((amt) => (
                  <button
                    key={amt}
                    onClick={() => setAmount(amt.toString())}
                    className={`py-2 rounded-lg text-sm font-semibold border transition-colors ${
                      amount === amt.toString()
                        ? "bg-[#EDF0E4] border-[#CBD7B5] text-[#546B41] shadow-sm"
                        : "bg-white border-[#EADFC8] text-[#6B7556] hover:bg-[#FFF8EC]"
                    }`}
                  >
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
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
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
            <button
              onClick={handleProceed}
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-[#546B41] text-white font-semibold text-sm hover:bg-[#3C4E2D] transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-60"
            >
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
              Secured by Razorpay · 256-bit SSL · PCI DSS compliant
            </div>
          </>
        )}

        {/* ── PROCESSING STATE ── */}
        {paymentStatus === "processing" && (
          <div
            className="w-full flex flex-col items-center justify-center bg-white rounded-xl border border-[#EADFC8] p-8 text-center"
            style={{ minHeight: "380px" }}
          >
            {/* Animated ring */}
            <div className="relative w-20 h-20 mb-6">
              <svg className="animate-spin w-20 h-20 text-[#546B41]" viewBox="0 0 80 80" fill="none">
                <circle cx="40" cy="40" r="34" stroke="currentColor" strokeWidth="4" strokeOpacity="0.15" />
                <path
                  d="M40 6a34 34 0 0 1 34 34"
                  stroke="#546B41"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#546B41" strokeWidth="1.5">
                  <rect x="3" y="6" width="18" height="12" rx="2" />
                  <path d="M7 12h.01M17 12h.01" />
                </svg>
              </div>
            </div>
            <div className="text-[#2F3A22] font-bold text-xl mb-2">Payment in Progress</div>
            <div className="text-[#8A9270] text-sm max-w-[280px] leading-relaxed">
              Complete the secure payment in the Razorpay window. This modal will update automatically.
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-[11px] text-[#8A9270]">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0110 0v4" />
              </svg>
              Secured by Razorpay
            </div>
          </div>
        )}

        {/* ── ERROR STATE ── */}
        {paymentStatus === "error" && (
          <div
            className="w-full flex flex-col items-center justify-center bg-[#FEF2F2] rounded-xl border border-[#FECACA] p-8 text-center"
            style={{ minHeight: "380px" }}
          >
            <div className="w-20 h-20 rounded-full bg-[#FEE2E2] flex items-center justify-center text-[#DC2626] mb-5 shadow-sm">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="M15 9l-6 6M9 9l6 6" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-[#991B1B] mb-2">Payment Failed</h3>
            <p className="text-[#B91C1C] text-sm mb-7 max-w-[280px] leading-relaxed">
              We couldn&apos;t process your payment. Your account has not been charged. Please try again.
            </p>
            <button
              onClick={() => setPaymentStatus("input")}
              className="px-8 py-3 rounded-xl bg-[#DC2626] text-white font-semibold text-sm hover:bg-[#B91C1C] active:bg-[#991B1B] transition-colors shadow-sm"
            >
              Try Again
            </button>
            <button
              onClick={onClose}
              className="mt-3 text-sm text-[#DC2626] hover:text-[#991B1B] font-medium transition-colors"
            >
              Cancel
            </button>
          </div>
        )}

        {/* ── SUCCESS STATE ── */}
        {paymentStatus === "success" && (
          <div
            className="w-full flex flex-col items-center justify-center bg-[#F0FDF4] rounded-xl border border-[#BBF7D0] p-8 text-center"
            style={{ minHeight: "380px" }}
          >
            {/* Animated checkmark */}
            <div className="w-20 h-20 rounded-full bg-[#DCFCE7] flex items-center justify-center text-[#16A34A] mb-5 shadow-sm">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <path d="M22 4 12 14.01l-3-3" />
              </svg>
            </div>
            <h3 className="text-xl font-bold text-[#14532D] mb-2">Payment Successful!</h3>
            <p className="text-[#166534] text-sm mb-1 font-semibold text-lg">
              ₹{Number(amount).toLocaleString("en-IN")}
            </p>
            <p className="text-[#166534] text-sm mb-7 max-w-[280px]">
              has been added to your Mozopost wallet.
            </p>
            <button
              // No `window.location.reload()` here any more. The reload wiped
              // the orders page's React state before it could reopen the
              // pending-ship modal, so after topping up to cover the orders
              // that failed on balance the seller landed on a blank order list
              // and had to hunt for them again. `notifyWalletChanged()` refreshes
              // the header pill (the only thing the reload was really buying us)
              // and `onClose()` lets the caller decide what happens next.
              onClick={() => { notifyWalletChanged(); onClose(); }}
              className="px-8 py-3 rounded-xl bg-[#16A34A] text-white font-semibold text-sm hover:bg-[#15803D] active:bg-[#166534] transition-colors shadow-sm"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
