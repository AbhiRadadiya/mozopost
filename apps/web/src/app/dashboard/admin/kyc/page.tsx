"use client";

import { useCallback, useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import {
  CourierDraft,
  CourierRateSetup,
  SLAB_FILTER_ALL,
  areDraftsValid,
  buildSellerRatesPayload,
  slabsFor,
} from "./CourierRateSetup";

/**
 * Cycles an admin can pick during onboarding — the daily range D+1…D+7 first,
 * Weekly last. Must stay in step with SELECTABLE_PAYMENT_CYCLES on the API,
 * which rejects anything outside its own list.
 */
const PAYMENT_CYCLES = [
  { id: "D1", label: "D+1" },
  { id: "D2", label: "D+2" },
  { id: "D3", label: "D+3" },
  { id: "D4", label: "D+4" },
  { id: "D5", label: "D+5" },
  { id: "D6", label: "D+6" },
  { id: "D7", label: "D+7" },
  { id: "weekly", label: "Weekly" },
] as const;

/**
 * Every value the API accepts — now exactly the pills above. The legacy 'custom'
 * cycle used to be recognised here but never offered; migration 037 retired it
 * (no seller was on it), so pill list and accepted list are the same thing.
 */
const KNOWN_PAYMENT_CYCLES = PAYMENT_CYCLES.map((c) => c.id);

/**
 * How the seller pays for freight. Only Wallet is wired into booking today —
 * Billing is selectable-but-inert on purpose, so an exec cannot pick a mode
 * that would quietly behave like the other one.
 */
const BILLING_MODES = [
  {
    id: "wallet",
    label: "Wallet System",
    hint: "Prepaid — freight is debited from the wallet at booking. Shipping stops when the balance runs out.",
    active: true,
  },
  {
    id: "billing",
    label: "Billing (Postpaid)",
    hint: "Ship now, settle on the billing cycle. Not active yet — wallet rules still apply.",
    active: false,
  },
] as const;

/**
 * Which pill starts selected.
 *
 * A seller who has been through KYC has their own cycle on
 * `sellers.payment_cycle`. Until then it is NULL, and the platform default
 * (Super Admin → Global Settings) is pre-selected — so approving without
 * touching this step pins that default to the seller.
 */
function resolvePaymentCycle(
  sellerCycle: string | null | undefined,
  platformDefault: string,
): string {
  if (!sellerCycle) return platformDefault;
  const match = KNOWN_PAYMENT_CYCLES.find((c) => c.toLowerCase() === sellerCycle.toLowerCase());
  return match ?? platformDefault;
}

interface StaffOption {
  id: string;
  name: string;
  email: string;
}

export default function KycPage() {
  const [merchants, setMerchants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [activeTab, setActiveTab] = useState("Pending");
  const [modal, setModal] = useState<"approve" | "reject" | null>(null);
  const [selectedSeller, setSelectedSeller] = useState<any>(null);
  const [pendingAction, setPendingAction] = useState<"approve" | "reject" | "hold" | null>(null);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  /** Super Admin → Global Settings → default_payment_cycle. */
  const [platformCycle, setPlatformCycle] = useState<string>("D2");

  // Onboard & Approve modal state
  const [kycDocs, setKycDocs] = useState<Record<string, boolean>>({});
  /**
   * The cycle this seller will be onboarded on.
   *
   * ② always shows exactly what will be saved — the seller's own cycle if they
   * have one, otherwise the platform default from Super Admin → Global Settings.
   * Whatever is showing when Approve/Hold is pressed gets written to the seller,
   * so onboarding always ends with a concrete cycle on the account rather than
   * an implicit one.
   */
  const [paymentCycle, setPaymentCycle] = useState<string>("D2");
  const [billingMode, setBillingMode] = useState<string>("wallet");
  const [isPrime, setIsPrime] = useState<boolean>(false);
  const [accountManager, setAccountManager] = useState<string>("");
  const [salesManager, setSalesManager] = useState<string>("");
  const [rateDrafts, setRateDrafts] = useState<Record<string, CourierDraft>>({});
  /**
   * Global weight-slab filter for step ③. `SLAB_FILTER_ALL` keeps every slab;
   * a weight finalises just that one slab across all couriers.
   */
  const [slabFilter, setSlabFilter] = useState<string>(SLAB_FILTER_ALL);

  // Reject modal state
  const [rejectReason, setRejectReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: mData }, staffRes, defaultsRes] = await Promise.all([
        api.get("/admin/merchants"),
        api.get("/admin/staff").catch(() => ({ data: { staff: [] } })),
        api.get("/admin/platform-defaults").catch(() => ({ data: {} })),
      ]);
      setMerchants(mData.merchants || []);
      if (defaultsRes.data?.defaultPaymentCycle) {
        setPlatformCycle(defaultsRes.data.defaultPaymentCycle);
      }
      setStaff(
        (staffRes.data.staff || []).map((s: any) => ({
          id: s.id,
          name: [s.first_name, s.last_name].filter(Boolean).join(" ") || s.email,
          email: s.email,
        })),
      );
      setError("");
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pending = merchants.filter((m) => ["pending", "submitted", "pending_kyc"].includes(m.kyc_status) || m.status === "pending_kyc");
  const approved = merchants.filter((m) => m.kyc_status === "verified");
  const rejected = merchants.filter((m) => m.kyc_status === "rejected");

  const displayList = activeTab === "Pending" ? pending : activeTab === "Approved" ? approved : rejected;

  const enabledCourierCount = Object.values(rateDrafts).filter(
    (d) => d.enabled && slabsFor(d, slabFilter).length > 0,
  ).length;
  const allDocsVerified = Object.values(kycDocs).filter(Boolean).length === 4;
  /** False while any seller rate sits below its base-rate floor. */
  const ratesValid = areDraftsValid(rateDrafts, slabFilter);
  const canApprove = allDocsVerified && enabledCourierCount > 0 && ratesValid;

  async function handleApprove() {
    if (!selectedSeller || pendingAction) return;
    setPendingAction("approve");
    setError("");
    try {
      // 1. Seller rates + courier access (validated against base rates server-side)
      await api.post(
        `/admin/seller-rates/${selectedSeller.id}`,
        buildSellerRatesPayload(rateDrafts, slabFilter),
      );

      // 2. KYC verdict + commercial terms. `paymentCycle` is omitted unless the
      // exec actually picked one, so an untouched ② leaves the seller inheriting
      // the platform default instead of freezing today's default onto them.
      await api.patch(`/admin/merchants/${selectedSeller.id}/kyc`, {
        kycStatus: "verified",
        paymentCycle,
        billingMode,
        isPrime,
        accountManagerId: accountManager || null,
        salesManagerId: salesManager || null,
      });

      await load();
      setModal(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setPendingAction(null);
    }
  }

  async function handleReject() {
    if (!selectedSeller || pendingAction) return;
    setPendingAction("reject");
    setError("");
    try {
      await api.patch(`/admin/merchants/${selectedSeller.id}/kyc`, {
        kycStatus: "rejected",
        reason: rejectReason,
      });
      await load();
      setModal(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setPendingAction(null);
    }
  }

  /**
   * "Hold" keeps the application in review — kyc_status has no 'hold' value,
   * so it maps to 'submitted' and the commercial terms entered so far are saved.
   */
  async function handleHold() {
    if (!selectedSeller || pendingAction) return;
    setPendingAction("hold");
    setError("");
    try {
      await api.patch(`/admin/merchants/${selectedSeller.id}/kyc`, {
        kycStatus: "submitted",
        // Same rule as Approve — an untouched ② must not overwrite the seller's
        // "inherit the platform default" state.
        paymentCycle,
        billingMode,
        isPrime,
        accountManagerId: accountManager || null,
        salesManagerId: salesManager || null,
      });
      await load();
      setModal(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setPendingAction(null);
    }
  }

  function openApproveModal(seller: any) {
    setSelectedSeller(seller);
    setKycDocs({});
    setRateDrafts({});
    setSlabFilter(SLAB_FILTER_ALL);
    setPaymentCycle(resolvePaymentCycle(seller.payment_cycle, platformCycle));
    setBillingMode(seller.billing_mode === "billing" ? "billing" : "wallet");
    setIsPrime(seller.is_prime === true);
    setAccountManager(seller.account_manager_id || "");
    setSalesManager(seller.sales_manager_id || "");
    setError("");
    setModal("approve");
  }

  function openRejectModal(seller: any) {
    setSelectedSeller(seller);
    setRejectReason("");
    setError("");
    setModal("reject");
  }

  return (
    <>
      <div className="animate-fade-up pb-12">
        {/* ── Header ── */}
        <div className="mb-6">
          <div className="text-[24px] font-bold tracking-tight text-[#2F3A22]">KYC & Onboarding Approvals</div>
          <div className="text-[13px] text-[#8A9270] mt-1">Review documents before a seller can ship.</div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-[20px] mb-6 border-b border-[#EADFC8]">
          {[
            { label: "Pending", count: pending.length },
            { label: "Approved", count: approved.length },
            { label: "Rejected", count: rejected.length },
          ].map((t) => (
            <div 
              key={t.label}
              onClick={() => setActiveTab(t.label)}
              className={`flex items-center gap-[8px] pb-[12px] cursor-pointer text-[14px] font-semibold transition-colors ${
                activeTab === t.label 
                  ? "text-[#546B41] border-b-2 border-[#546B41]" 
                  : "text-[#8A9270] hover:text-[#546B41]"
              }`}
            >
              {t.label}
              <span className={`px-[6px] py-[2px] rounded-full text-[11px] font-bold font-mono-nb ${
                activeTab === t.label ? "bg-[#EDF0E4] text-[#546B41]" : "bg-[#FAF4E6] text-[#A59A7E]"
              }`}>
                {t.count}
              </span>
            </div>
          ))}
        </div>

        {error && (
          <div className="p-4 mb-6 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B] font-medium">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center text-[13px] font-mono-nb text-[#8A9270] animate-pulse-soft">
            Loading applications...
          </div>
        ) : displayList.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[#8A9270]">
            No applications found in this category.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
            {displayList.map((m) => {
              const appliedDate = m.created_at ? new Date(m.created_at) : new Date();
              const daysAgo = Math.floor((Date.now() - appliedDate.getTime()) / (1000 * 60 * 60 * 24));
              const appliedStr = daysAgo === 0 ? "today" : `${daysAgo}d ago`;
              const ownerStr = m.first_name || m.last_name ? `${m.first_name || ''} ${m.last_name || ''}`.trim() : m.email.split('@')[0];

              return (
                <div key={m.id} className="bg-white border border-[#E2D4B8] rounded-[14px] overflow-hidden shadow-sm">
                  {/* Card Header */}
                  <div className="p-[16px] px-[18px] flex items-center gap-[12px] border-b border-[#F0E8D6]">
                    <span className="w-[40px] h-[40px] rounded-[10px] bg-[#EDF0E4] text-[#546B41] flex items-center justify-center text-[13px] font-semibold font-mono-nb shrink-0">
                      {m.business_name.substring(0, 2).toUpperCase()}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-[14.5px] font-bold text-[#2F3A22] truncate">{m.business_name}</div>
                      <div className="text-[11.5px] text-[#8A9270] truncate">{ownerStr} · applied {appliedStr}</div>
                    </div>
                    {m.kyc_status === "verified" && (
                      <span className="px-[8px] py-[3px] rounded-[6px] bg-[#EDF0E4] text-[#546B41] border border-[#CBD7B5] text-[11px] font-bold">Approved</span>
                    )}
                    {m.kyc_status === "rejected" && (
                      <span className="px-[8px] py-[3px] rounded-[6px] bg-[#FEE2E2] text-[#991B1B] border border-[#F3C8C8] text-[11px] font-bold">Rejected</span>
                    )}
                    {(["pending", "submitted", "pending_kyc"].includes(m.kyc_status) || m.status === "pending_kyc") && (
                      <span className="px-[8px] py-[3px] rounded-[6px] bg-[#FFFBEB] text-[#D97706] border border-[#F3E1C8] text-[11px] font-bold">Pending</span>
                    )}
                  </div>

                  {/* Documents Grid */}
                  <div className="p-[14px] px-[18px] grid grid-cols-2 gap-[9px]">
                    {[
                      { label: "GSTIN", value: m.gstin || "awaiting", ok: !!m.gstin },
                      { label: "PAN", value: m.pan || "awaiting", ok: !!m.pan },
                      {
                        label: "Bank A/c",
                        value: m.bank_account_number || "awaiting",
                        ok: !!m.bank_account_number,
                      },
                      {
                        label: "Address",
                        value: m.company_address || "awaiting",
                        ok: !!m.company_address,
                      },
                    ].map((d, i) => (
                      <div key={i} className="flex items-center gap-[9px] bg-[#FAF4E6] border border-[#EADFC8] rounded-[8px] p-[9px] px-[11px]">
                        <span className={`text-[14px] flex items-center justify-center w-[16px] ${d.ok ? 'text-[#546B41]' : 'text-[#D97706]'}`}>
                          {d.ok ? '⛨' : '⚠'}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-[12px] font-medium text-[#2F3A22]">{d.label}</div>
                          <div className={`text-[10.5px] font-mono-nb truncate ${d.ok ? 'text-[#A59A7E]' : 'text-[#D97706]'}`}>
                            {d.value}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Actions */}
                  <div className="px-[18px] pb-[16px]">
                    {activeTab === "Pending" ? (
                      <div className="flex gap-[9px]">
                        <button 
                          onClick={() => openRejectModal(m)}
                          className="flex-1 text-center border border-[#E3C3B1] bg-white text-[#B4623F] rounded-[8px] py-[9px] text-[13px] font-semibold hover:bg-[#F6ECE4] transition-colors"
                        >
                          Reject
                        </button>
                        <button 
                          onClick={() => openApproveModal(m)}
                          className="flex-1 text-center bg-[#546B41] text-[#FFF8EC] rounded-[8px] py-[9px] text-[13px] font-semibold hover:bg-[#63794E] transition-colors"
                        >
                          Approve
                        </button>
                      </div>
                    ) : (
                      <div className="text-[12px] font-medium text-[#8A9270] italic">
                        Application was {activeTab.toLowerCase()} by an administrator.
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ===================== MODAL LAYER ===================== */}
      <Modal
        title=""
        isOpen={modal === "approve"}
        onClose={() => setModal(null)}
        width="600px"
        bodyClassName="p-0"
        customHeader={
          <div className="bg-gradient-to-br from-[#5C7347] to-[#4A5F37] px-[24px] py-[18px] flex items-center gap-[12px] text-[#fff8ec] shrink-0">
            <span className="w-[38px] h-[38px] rounded-[10px] flex items-center justify-center text-[13px] font-semibold font-mono-nb bg-white/20">
              {selectedSeller?.business_name?.substring(0, 2).toUpperCase()}
            </span>
            <div className="flex-1 min-w-0">
              <div className="text-[16px] font-bold truncate">Onboard & Approve — {selectedSeller?.business_name}</div>
              <div className="text-[12px] opacity-80 mt-[2px]">Complete every mandatory step before the merchant can go live</div>
            </div>

            {/* Prime Customer — seller-level flag, independent of the steps below */}
            <div
              onClick={() => setIsPrime(!isPrime)}
              title={isPrime ? "Prime Customer — on" : "Prime Customer — off"}
              className="flex items-center gap-[9px] shrink-0 cursor-pointer select-none rounded-[9px] bg-white/12 hover:bg-white/20 transition-colors px-[11px] py-[7px]"
            >
              <span className="text-[12px] font-semibold whitespace-nowrap">Prime Customer</span>
              <span
                className={`relative w-[36px] h-[20px] rounded-full transition-colors shrink-0 ${isPrime ? "bg-[#F0C24B]" : "bg-white/30"}`}
              >
                <span
                  className={`absolute top-[2px] left-[2px] w-[16px] h-[16px] bg-white rounded-full transition-transform ${isPrime ? "translate-x-[16px]" : "translate-x-0"}`}
                />
              </span>
            </div>

            <span onClick={() => setModal(null)} className="cursor-pointer text-[16px] opacity-85 hover:opacity-100 shrink-0">✕</span>
          </div>
        }
      >
        {/* progress checklist strip */}
        <div className="flex gap-[6px] px-[24px] py-[14px] border-b border-[#EADFC8] shrink-0 bg-[#FAF4E6] overflow-x-auto">
          {["KYC", "Cycle", "Billing", "Courier & Rate"].map((step, i) => {
            let done = false;
            if (step === "KYC") done = allDocsVerified;
            if (step === "Cycle") done = !!paymentCycle;
            if (step === "Billing") done = !!billingMode;
            if (step === "Courier & Rate") done = enabledCourierCount > 0;

            return (
              <div key={i} className={`flex items-center gap-[6px] px-[10px] py-[4px] rounded-[8px] text-[11px] font-semibold whitespace-nowrap transition-colors border ${done ? 'bg-[#546B41] text-white border-[#546B41]' : 'bg-white text-[#8A9270] border-[#EADFC8]'}`}>
                <span>{done ? '✓' : i + 1}</span>{step}
              </div>
            );
          })}
        </div>

        <div className="px-[24px] py-[20px] overflow-y-auto">
          {error && (
            <div className="mb-[16px] rounded-[8px] bg-[#F1E2D8] border border-[#DDBBA8] px-[12px] py-[9px] text-[12.5px] font-medium text-[#B4623F]">
              ⚠ {error}
            </div>
          )}

          {/* 1. KYC verification */}
          <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mb-[10px]">① KYC Verification</div>
          <div className="grid grid-cols-2 gap-[9px]">
            {[
              { id: "gstin", label: "GSTIN", value: selectedSeller?.gstin || "Not provided" },
              { id: "pan", label: "PAN", value: selectedSeller?.pan ? `PAN: ${selectedSeller.pan}` : "Not provided" },
              { id: "bank", label: "Bank A/c", value: selectedSeller?.bank_account_number ? `A/C: ${selectedSeller.bank_account_number}` : "Not provided" },
              { id: "address", label: "Address", value: selectedSeller?.company_address || "Not provided" }
            ].map(doc => {
              const ok = !!kycDocs[doc.id];
              return (
                <div key={doc.id} onClick={() => setKycDocs(prev => ({...prev, [doc.id]: !ok}))} className={`flex items-center gap-[9px] p-[9px] px-[11px] rounded-[8px] border cursor-pointer transition-colors ${ok ? 'bg-white border-[#546b41] shadow-[0_2px_8px_rgba(84,107,65,0.12)]' : 'bg-[#faf4e6] border-[#eadfc8] hover:border-[#d8cbae]'}`}>
                  <span className={`w-[18px] h-[18px] rounded-full border flex items-center justify-center text-[10px] font-bold ${ok ? 'bg-[#546b41] border-[#546b41] text-white' : 'border-[#d8cbae] text-transparent'}`}>✓</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-[12.5px] font-semibold text-[#2f3a22]">{doc.label}</div>
                    <div className={`text-[10.5px] font-mono-nb truncate ${ok ? 'text-[#8a9270]' : 'text-[#a59a7e]'}`}>{doc.value}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 2. Payment cycle */}
          <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mt-[22px] mb-[4px]">② Payment / Settlement Cycle</div>
          <div className="text-[11.5px] text-[#8a9270] mb-[10px]">
            {selectedSeller?.payment_cycle ? (
              <>This seller already has their own cycle. Changing it saves against this seller only.</>
            ) : (
              <>
                Pre-selected from the platform default (Super Admin → Global Settings). Whatever is
                selected here is what gets saved on this seller when you Approve — pick a different
                one if this seller has asked for it.
              </>
            )}
          </div>
          <div className="flex gap-[8px] flex-wrap">
            {PAYMENT_CYCLES.map(c => {
              const active = paymentCycle === c.id;
              const isPlatformDefault = c.id === platformCycle;
              return (
                <div
                  key={c.id}
                  onClick={() => setPaymentCycle(c.id)}
                  title={isPlatformDefault ? "Platform default" : `Set ${c.label} for this seller`}
                  className={`flex items-center gap-[6px] px-[14px] py-[8px] rounded-[8px] text-[13px] font-semibold cursor-pointer border transition-colors ${active ? 'bg-[#546b41] text-white border-[#546b41]' : 'bg-[#faf4e6] text-[#6b7556] border-[#eadfc8] hover:bg-[#f2e6c4]'}`}
                >
                  {c.label}
                  {isPlatformDefault && (
                    <span className={`text-[9px] font-bold uppercase tracking-wider ${active ? 'text-white/70' : 'text-[#a59a7e]'}`}>
                      default
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* 3. Courier access & seller rate */}
          {/* 3. Billing system */}
          <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mt-[22px] mb-[4px]">③ Billing System</div>
          <div className="text-[11.5px] text-[#8a9270] mb-[10px]">
            How this seller pays for freight. Saved against this seller only.
          </div>
          <div className="flex flex-col gap-[8px]">
            {BILLING_MODES.map((m) => {
              const active = billingMode === m.id;
              return (
                <div
                  key={m.id}
                  onClick={() => m.active && setBillingMode(m.id)}
                  title={m.active ? m.hint : "Not available yet"}
                  className={`flex items-start gap-[10px] px-[14px] py-[11px] rounded-[10px] border transition-colors ${
                    !m.active
                      ? "bg-[#f6f2e8] border-[#e7e0cf] opacity-60 cursor-not-allowed"
                      : active
                        ? "bg-[#edf0e4] border-[#546b41] cursor-pointer"
                        : "bg-[#faf4e6] border-[#eadfc8] hover:bg-[#f2e6c4] cursor-pointer"
                  }`}
                >
                  <span
                    className={`mt-[2px] w-[16px] h-[16px] rounded-full border-[2px] shrink-0 flex items-center justify-center ${
                      active ? "border-[#546b41]" : "border-[#c7bca0]"
                    }`}
                  >
                    {active && <span className="w-[8px] h-[8px] rounded-full bg-[#546b41]" />}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-[7px]">
                      <span className={`text-[13px] font-semibold ${active ? "text-[#2f3a22]" : "text-[#6b7556]"}`}>
                        {m.label}
                      </span>
                      {!m.active && (
                        <span className="text-[9px] font-bold uppercase tracking-wider text-[#a59a7e] bg-white border border-[#e2d4b8] rounded-[5px] px-[5px] py-[2px]">
                          coming soon
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#8a9270] mt-[2px]">{m.hint}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 4. Courier access & seller rate */}
          <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mt-[22px] mb-[4px]">④ Courier Access &amp; Seller Rate</div>
          <div className="text-[11.5px] text-[#8a9270] mb-[10px]">
            Rates prefill from the Global Rate. You can raise them, never below the Base Rate —
            check <span className="font-semibold text-[#546b41]">Base Rate</span> in the sidebar for
            the floor. COD charges are set by Super Admin.
          </div>
          <CourierRateSetup
            sellerId={modal === "approve" ? (selectedSeller?.id ?? null) : null}
            drafts={rateDrafts}
            onDraftsChange={setRateDrafts}
            slabFilter={slabFilter}
            onSlabFilterChange={setSlabFilter}
          />

          {/* 5. Assign managers */}
          <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mt-[22px] mb-[10px]">
            ⑤ Assign Managers{" "}
            <span className="text-[#a59a7e] font-normal normal-case tracking-normal">(optional)</span>
          </div>
          <div className="grid grid-cols-2 gap-[12px]">
            {(
              [
                { label: "Account Manager", value: accountManager, set: setAccountManager },
                { label: "Sales Manager", value: salesManager, set: setSalesManager },
              ] as const
            ).map((field) => (
              <div key={field.label}>
                <div className="text-[11.5px] text-[#8a9270] mb-[6px]">{field.label}</div>
                <select
                  value={field.value}
                  onChange={(e) => field.set(e.target.value)}
                  className="w-full bg-white border border-[#E2D4B8] rounded-[8px] px-[12px] py-[8px] text-[13px] text-[#2f3a22] outline-none focus:border-[#546B41] cursor-pointer"
                >
                  <option value="">Not assigned</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.email}
                    </option>
                  ))}
                </select>
                {staff.length === 0 && (
                  <div className="text-[10.5px] text-[#a9842e] mt-[4px]">
                    No staff accounts yet — add them under Staff.
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* admin controls footer */}
        <div className="p-[14px] px-[24px] border-t border-[#EADFC8] flex gap-[10px] shrink-0 bg-white items-center">
          <button
            type="button"
            onClick={() => setModal("reject")}
            disabled={pendingAction !== null}
            className="border border-[#e3c3b1] bg-white text-[#b4623f] rounded-[9px] px-[16px] py-[12px] text-[13px] font-semibold cursor-pointer hover:bg-[#f6ece4] text-center w-[80px] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Reject
          </button>
          <button
            type="button"
            onClick={handleHold}
            disabled={pendingAction !== null}
            title="Keep in review and save the terms entered so far"
            className="border border-[#e6d6a8] bg-white text-[#a9842e] rounded-[9px] px-[16px] py-[12px] text-[13px] font-semibold cursor-pointer hover:bg-[#f7efda] text-center w-[80px] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {pendingAction === "hold" ? "…" : "Hold"}
          </button>
          <button
            type="button"
            onClick={handleApprove}
            disabled={!canApprove || pendingAction !== null}
            title={
              !allDocsVerified
                ? "Verify all 4 KYC documents first"
                : enabledCourierCount === 0
                  ? "Enable at least one courier with rates"
                  : !ratesValid
                    ? "A seller rate is below its base rate — fix the red fields"
                    : "Activate this seller"
            }
            className={`flex-1 text-center rounded-[9px] px-[16px] py-[12px] text-[13px] font-semibold transition-colors ${
              canApprove && pendingAction === null
                ? "bg-[#546b41] text-white cursor-pointer hover:bg-[#4a5f37]"
                : "bg-[#e9e2d1] text-[#b5af9f] cursor-not-allowed"
            }`}
          >
            {pendingAction === "approve"
              ? "Activating…"
              : !ratesValid
                ? "Fix rates below base rate"
                : `Activate & Onboard Seller${enabledCourierCount ? ` (${enabledCourierCount} courier${enabledCourierCount > 1 ? "s" : ""})` : ""}`}
          </button>
        </div>
      </Modal>

      <Modal
        isOpen={modal === "reject"}
        onClose={() => setModal(null)}
        title="Reject Application"
        subtitle={selectedSeller?.business_name}
        headerTheme="danger"
        width="460px"
        footer={
          <>
            <button 
              onClick={() => setModal(null)}
              disabled={pendingAction !== null}
              className="border border-[#E2D4B8] bg-white rounded-[8px] px-[18px] py-[10px] text-[13px] text-[#6B7556] hover:border-[#D8CBAE] transition-colors"
            >
              Cancel
            </button>
            <button 
              onClick={handleReject}
              disabled={!rejectReason || pendingAction !== null}
              className="bg-[#B4623F] text-[#FFF8EC] rounded-[8px] px-[22px] py-[10px] text-[13px] font-semibold hover:bg-[#9A5132] transition-colors disabled:opacity-50"
            >
              {pendingAction === 'reject' ? 'Rejecting…' : 'Confirm Reject'}
            </button>
          </>
        }
      >
        <div className="text-[13px] text-[#6B7556] mb-[20px]">
          Please provide a reason for rejecting this application. This will be visible to the seller.
        </div>

        <div>
          <div className="text-[12px] text-[#8A9270] mb-[6px]">Rejection Reason</div>
          <textarea 
            rows={3}
            className="w-full bg-white border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[13px] outline-none focus:border-[#B4623F]" 
            placeholder="e.g. GSTIN mismatch with business name..."
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
        </div>
      </Modal>
    </>
  );
}
