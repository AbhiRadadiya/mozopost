"use client";

/**
 * What the seller sees after a bulk ship run.
 *
 * Shipping is prepaid and processed order by order, so a run routinely ends
 * part-done: the wallet covers the first N orders at their own per-courier
 * rate and stops. Reporting that as one red line ("7 shipped, 3 failed:
 * Insufficient wallet balance…") left the seller with no idea which orders are
 * still sitting there, or how much money would clear them.
 *
 * So the outcome is split into three cases the seller can actually act on:
 *   • KYC not done   → nothing was priced; tell them to finish KYC / contact support
 *   • wallet short   → show exactly what is owed and offer a top-up for that amount
 *   • everything ok  → confirm and get out of the way
 */

import { Modal } from "@/components/ui/Modal";

export interface ShipResultRow {
  orderId: string;
  mozopost_order_id?: string;
  success: boolean;
  message: string;
  reason?: string;
  courier?: string;
  awb?: string;
  charged?: number;
  required?: number;
}

export interface ShipResultSummary {
  total: number;
  shipped: number;
  failed: number;
  totalCharged: number;
  walletBalance: number;
  shortfall: number;
  blocked?: "kyc";
}

const inr = (n: number) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const orderLabel = (r: ShipResultRow) => r.mozopost_order_id || r.orderId.slice(0, 8);

/**
 * Shown right after a top-up, carrying forward the orders the previous run
 * could not pay for.
 *
 * Without this the seller had to remember which orders were left, find them in
 * the table and re-select them by hand. The list is already known, so it is
 * handed straight back with a Ship button.
 *
 * How many actually go is decided by the BALANCE, not by the order count: the
 * wallet is walked down the list in the same sequence the API books them, and
 * whatever it covers ships. Requiring the full set to be funded meant a seller
 * who topped up for one order could not ship even that one — while the API,
 * left to itself, would happily have sent it.
 */
export function PendingShipModal({
  open,
  pending,
  walletBalance,
  creditAvailable = 0,
  shipping,
  onClose,
  onShip,
  onRecharge,
}: {
  open: boolean;
  pending: ShipResultRow[];
  walletBalance: number;
  /**
   * Unused credit room (`credit_limit - credit_outstanding`) for sellers on a
   * postpaid facility, 0 for everyone else. Booking spends wallet cash first and
   * then draws on this, so leaving it out made the modal tell a seller with
   * credit that they could ship fewer orders than the backend would actually
   * accept — sometimes "none of these yet" when every one would have gone.
   */
  creditAvailable?: number;
  shipping: boolean;
  onClose: () => void;
  onShip: (orderIds: string[]) => void;
  onRecharge: (amount: number) => void;
}) {
  if (!open || pending.length === 0) return null;

  const needed = pending.reduce((sum, r) => sum + (r.required ?? 0), 0);
  // What can actually be spent, matching `debitWalletOrCredit` on the server.
  const spendable = walletBalance + Math.max(0, creditAvailable);
  const short = Math.max(0, needed - spendable);

  // Walk the balance down the list exactly like the booking loop does, so the
  // count on the button is the count the seller will actually get.
  let remaining = spendable;
  const affordable = new Set<string>();
  for (const r of pending) {
    const cost = r.required ?? 0;
    if (cost > 0 && remaining >= cost) {
      remaining -= cost;
      affordable.add(r.orderId);
    }
  }
  const canShipCount = affordable.size;
  const allCovered = canShipCount === pending.length;
  const canShip = canShipCount > 0;

  return (
    <Modal
      title="Pending orders"
      isOpen={open}
      onClose={onClose}
      width="520px"
      customHeader={
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFC8]">
          <div>
            <h2 className="text-base font-bold text-[#2F3A22]">Ship pending orders</h2>
            <p className="text-xs text-[#8A9270] mt-0.5">
              {pending.length} order{pending.length > 1 ? "s" : ""} waiting from your last run
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8A9270] bg-white hover:bg-[#FFF8EC] hover:text-[#546B41] transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      }
      bodyClassName="p-0"
    >
      <div className="px-6 py-5 max-h-[58vh] overflow-y-auto">
        <div className="grid grid-cols-3 gap-[10px] mb-[15px]">
          {[
            { label: "Orders", value: String(pending.length) },
            { label: "Freight needed", value: inr(needed) },
            // Sellers on credit spend cash first, then credit — so show the
            // combined figure the booking will actually draw on, not just cash.
            creditAvailable > 0
              ? { label: "Wallet + credit", value: inr(spendable) }
              : { label: "Wallet balance", value: inr(walletBalance) },
          ].map((s) => (
            <div key={s.label} className="rounded-[10px] border border-[#EADFC8] bg-[#FFFDF7] px-[11px] py-[10px]">
              <div className="text-[9.5px] font-bold text-[#A59A7E] uppercase tracking-wider">{s.label}</div>
              <div className="text-[15px] font-bold font-mono-nb text-[#2F3A22] mt-[3px]">{s.value}</div>
            </div>
          ))}
        </div>

        {allCovered ? (
          <div className="rounded-[11px] border border-[#CBD7B5] bg-[#EDF0E4] px-[14px] py-[11px] mb-[15px]">
            <span className="text-[12.5px] font-semibold text-[#546B41]">
              ✓ Balance covers all {pending.length} order{pending.length > 1 ? "s" : ""} — ready to ship.
            </span>
          </div>
        ) : (
          <div className="rounded-[11px] border border-[#DDBBA8] bg-[#F1E2D8] px-[14px] py-[12px] mb-[15px] flex items-start justify-between gap-[12px] flex-wrap">
            <span className="text-[12.5px] text-[#8A5B44]">
              {canShip ? (
                <>
                  Balance covers <strong>{canShipCount}</strong> of {pending.length}. Add{" "}
                  <strong className="font-mono-nb">{inr(short)}</strong> for the rest.
                </>
              ) : (
                <>
                  Not enough for any of these yet — add{" "}
                  <strong className="font-mono-nb">{inr(short)}</strong>.
                </>
              )}
            </span>
            <button
              onClick={() => onRecharge(short)}
              className="shrink-0 px-[14px] py-[7px] rounded-[9px] bg-[#546B41] text-[12px] font-semibold text-white hover:bg-[#465A36] transition-colors cursor-pointer"
            >
              Add {inr(short)}
            </button>
          </div>
        )}

        <div className="rounded-[10px] border border-[#E2D4B8] bg-[#FFFDF7] divide-y divide-[#F0E8D6]">
          {pending.map((r) => {
            const ready = affordable.has(r.orderId);
            return (
              <div key={r.orderId} className="flex items-center gap-[10px] px-[12px] py-[9px]">
                <span className={ready ? "text-[#546B41] text-[13px]" : "text-[#C7BCA0] text-[13px]"}>
                  {ready ? "→" : "•"}
                </span>
                <span className="text-[12px] font-mono-nb font-semibold text-[#2F3A22]">{orderLabel(r)}</span>
                <span className={`text-[11.5px] flex-1 ${ready ? "text-[#546B41]" : "text-[#A59A7E]"}`}>
                  {ready ? "will ship now" : "waiting for balance"}
                </span>
                {r.required !== undefined && (
                  <span className={`text-[12px] font-mono-nb font-bold ${ready ? "text-[#546B41]" : "text-[#A59A7E]"}`}>
                    {inr(r.required)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex gap-3 px-6 py-4 border-t border-[#EADFC8] bg-[#FFF8EC] rounded-b-[16px]">
        <button
          onClick={onClose}
          className="flex-1 py-2.5 rounded-xl border border-[#E2D4B8] bg-white text-sm font-semibold text-[#6B7556] hover:bg-[#F9FAFC] transition-colors"
        >
          Later
        </button>
        <button
          onClick={() => onShip(pending.map((r) => r.orderId))}
          disabled={!canShip || shipping}
          title={canShip ? undefined : `Add ${inr(short)} to start shipping these`}
          className="flex-1 py-2.5 rounded-xl bg-[#546B41] text-sm font-semibold text-white hover:bg-[#465A36] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {shipping
            ? "Shipping…"
            : allCovered
              ? `Ship ${pending.length} order${pending.length > 1 ? "s" : ""}`
              : `Ship ${canShipCount} of ${pending.length}`}
        </button>
      </div>
    </Modal>
  );
}

export function ShipResultModal({
  open,
  results,
  summary,
  onClose,
  onRecharge,
}: {
  open: boolean;
  results: ShipResultRow[];
  summary: ShipResultSummary | null;
  onClose: () => void;
  /** Opens the wallet top-up prefilled with the shortfall. */
  onRecharge: (amount: number) => void;
}) {
  if (!open || !summary) return null;

  const shipped = results.filter((r) => r.success);
  const failed = results.filter((r) => !r.success);
  const walletShort = failed.filter((r) => r.reason === "wallet");
  const kycBlocked = summary.blocked === "kyc";
  const allGood = summary.failed === 0;

  return (
    <Modal
      title="Shipment Result"
      isOpen={open}
      onClose={onClose}
      width="560px"
      customHeader={
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFC8]">
          <div>
            <h2 className="text-base font-bold text-[#2F3A22]">
              {kycBlocked ? "Shipping not activated" : allGood ? "All orders shipped" : "Shipment result"}
            </h2>
            <p className="text-xs text-[#8A9270] mt-0.5">
              {kycBlocked
                ? `${summary.total} order${summary.total > 1 ? "s" : ""} could not be processed`
                : `${summary.shipped} of ${summary.total} shipped`}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8A9270] bg-white hover:bg-[#FFF8EC] hover:text-[#546B41] transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      }
      bodyClassName="p-0"
    >
      <div className="px-6 py-5 max-h-[62vh] overflow-y-auto">
        {/* ── KYC blocked ─────────────────────────────────────── */}
        {kycBlocked && (
          <div className="rounded-[12px] border border-[#E2D4B8] bg-[#FFF8EC] p-[16px]">
            <div className="flex items-start gap-[11px]">
              <span className="text-[20px] leading-none">🔒</span>
              <div>
                <div className="text-[13.5px] font-bold text-[#2F3A22]">KYC verification pending</div>
                <div className="text-[12.5px] text-[#6B7556] mt-[5px] leading-relaxed">
                  {failed[0]?.message ||
                    "Complete your KYC first. Contact support to get your account activated for shipping."}
                </div>
                <div className="text-[12px] text-[#8A9270] mt-[9px]">
                  Your {summary.total} order{summary.total > 1 ? "s stay" : " stays"} unprocessed until then —
                  nothing was charged.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Counters ────────────────────────────────────────── */}
        {!kycBlocked && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-[10px] mb-[16px]">
            {[
              { label: "Shipped", value: String(summary.shipped), tone: "good" },
              { label: "Not shipped", value: String(summary.failed), tone: summary.failed ? "bad" : "mute" },
              { label: "Debited", value: inr(summary.totalCharged), tone: "mute" },
              { label: "Wallet left", value: inr(summary.walletBalance), tone: "mute" },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-[10px] border border-[#EADFC8] bg-[#FFFDF7] px-[11px] py-[10px]"
              >
                <div className="text-[9.5px] font-bold text-[#A59A7E] uppercase tracking-wider">
                  {s.label}
                </div>
                <div
                  className={`text-[16px] font-bold font-mono-nb mt-[3px] ${
                    s.tone === "good" ? "text-[#546B41]" : s.tone === "bad" ? "text-[#B4623F]" : "text-[#2F3A22]"
                  }`}
                >
                  {s.value}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Wallet short — the actionable bit ───────────────── */}
        {!kycBlocked && walletShort.length > 0 && (
          <div className="rounded-[12px] border border-[#DDBBA8] bg-[#F1E2D8] p-[15px] mb-[16px]">
            <div className="flex items-start justify-between gap-[12px] flex-wrap">
              <div>
                <div className="text-[13px] font-bold text-[#B4623F]">
                  {summary.walletBalance <= 0 && summary.shipped === 0
                    ? "Your wallet is empty"
                    : "Wallet balance ran out"}
                </div>
                <div className="text-[12.5px] text-[#8A5B44] mt-[4px] leading-relaxed">
                  {walletShort.length} order{walletShort.length > 1 ? "s" : ""} could not be shipped. Add{" "}
                  <strong className="font-mono-nb">{inr(summary.shortfall)}</strong> to your wallet to clear{" "}
                  {walletShort.length > 1 ? "them" : "it"}.
                </div>
              </div>
              <button
                onClick={() => onRecharge(summary.shortfall)}
                className="shrink-0 px-[16px] py-[9px] rounded-[10px] bg-[#546B41] border border-[#546B41] text-[12.5px] font-semibold text-white hover:bg-[#465A36] transition-colors cursor-pointer"
              >
                Recharge {inr(summary.shortfall)}
              </button>
            </div>
          </div>
        )}

        {/* ── Shipped list ────────────────────────────────────── */}
        {shipped.length > 0 && (
          <div className="mb-[14px]">
            <div className="text-[11px] font-bold text-[#546B41] uppercase tracking-wider mb-[7px]">
              Shipped ({shipped.length})
            </div>
            <div className="rounded-[10px] border border-[#CBD7B5] bg-[#F7FAF2] divide-y divide-[#E4EBD6]">
              {shipped.map((r) => (
                <div key={r.orderId} className="flex items-center gap-[10px] px-[12px] py-[9px]">
                  <span className="text-[#546B41] text-[13px]">✓</span>
                  <span className="text-[12px] font-mono-nb font-semibold text-[#2F3A22] shrink-0">
                    {orderLabel(r)}
                  </span>
                  <span className="text-[11.5px] text-[#6B7556] truncate flex-1">
                    {r.courier}
                    {r.awb ? ` · ${r.awb}` : ""}
                  </span>
                  {r.charged !== undefined && (
                    <span className="text-[12px] font-mono-nb font-bold text-[#546B41] shrink-0">
                      {inr(r.charged)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Not shipped list ────────────────────────────────── */}
        {!kycBlocked && failed.length > 0 && (
          <div>
            <div className="text-[11px] font-bold text-[#B4623F] uppercase tracking-wider mb-[7px]">
              Not shipped ({failed.length})
            </div>
            <div className="rounded-[10px] border border-[#E2D4B8] bg-[#FFFDF7] divide-y divide-[#F0E8D6]">
              {failed.map((r) => (
                <div key={r.orderId} className="flex items-start gap-[10px] px-[12px] py-[9px]">
                  <span className="text-[#B4623F] text-[13px] leading-[1.3]">✕</span>
                  <span className="text-[12px] font-mono-nb font-semibold text-[#2F3A22] shrink-0">
                    {orderLabel(r)}
                  </span>
                  <span className="text-[11.5px] text-[#8A5B44] flex-1">{r.message}</span>
                </div>
              ))}
            </div>
            <div className="text-[11.5px] text-[#8A9270] mt-[9px]">
              These stay <strong>unprocessed</strong> — you can ship them again once the wallet is topped up.
            </div>
          </div>
        )}
      </div>

      {/* ── Footer ────────────────────────────────────────────── */}
      <div className="flex gap-3 px-6 py-4 border-t border-[#EADFC8] bg-[#FFF8EC] rounded-b-[16px]">
        {kycBlocked ? (
          <>
            <a
              href="/contact"
              className="flex-1 py-2.5 rounded-xl bg-[#546B41] text-sm font-semibold text-white text-center hover:bg-[#465A36] transition-colors"
            >
              Contact Support
            </a>
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-[#E2D4B8] bg-white text-sm font-semibold text-[#6B7556] hover:bg-[#F9FAFC] transition-colors"
            >
              Close
            </button>
          </>
        ) : (
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[#E2D4B8] bg-white text-sm font-semibold text-[#6B7556] hover:bg-[#F9FAFC] transition-colors"
          >
            Done
          </button>
        )}
      </div>
    </Modal>
  );
}
