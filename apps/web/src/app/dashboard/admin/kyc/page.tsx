"use client";

import { useCallback, useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import {
  OnboardApproveModal,
  OnboardSeller,
  StaffOption,
} from "@/components/onboarding/OnboardApproveModal";

export default function KycPage() {
  const [merchants, setMerchants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [activeTab, setActiveTab] = useState("Pending");
  const [modal, setModal] = useState<"approve" | "reject" | null>(null);
  const [selectedSeller, setSelectedSeller] = useState<OnboardSeller | null>(null);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  /** Super Admin → Global Settings → default_payment_cycle. */
  const [platformCycle, setPlatformCycle] = useState<string>("D2");
  const [selectableCycles, setSelectableCycles] = useState<any[]>([]);

  // Reject modal state
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);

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
      if (defaultsRes.data?.selectablePaymentCycles) {
        setSelectableCycles(defaultsRes.data.selectablePaymentCycles || []);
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

  const pending = merchants.filter((m) => m.kyc_status !== "rejected" && m.kyc_status !== "verified" && (["pending", "submitted", "pending_kyc"].includes(m.kyc_status) || m.status === "pending_kyc"));
  const approved = merchants.filter((m) => m.kyc_status === "verified");
  const rejected = merchants.filter((m) => m.kyc_status === "rejected");

  const displayList = activeTab === "Pending" ? pending : activeTab === "Approved" ? approved : rejected;

  async function handleReject() {
    if (!selectedSeller || rejecting) return;
    setRejecting(true);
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
      setRejecting(false);
    }
  }

  function openApproveModal(seller: OnboardSeller) {
    setSelectedSeller(seller);
    setError("");
    setModal("approve");
  }

  function openRejectModal(seller: OnboardSeller) {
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
      <OnboardApproveModal
        mode="approve"
        isOpen={modal === "approve"}
        seller={selectedSeller}
        staff={staff}
        platformCycle={platformCycle}
        selectableCycles={selectableCycles}
        onClose={() => setModal(null)}
        onSaved={load}
        onReject={() => setModal("reject")}
      />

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
              disabled={rejecting}
              className="border border-[#E2D4B8] bg-white rounded-[8px] px-[18px] py-[10px] text-[13px] text-[#6B7556] hover:border-[#D8CBAE] transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleReject}
              disabled={!rejectReason || rejecting}
              className="bg-[#B4623F] text-[#FFF8EC] rounded-[8px] px-[22px] py-[10px] text-[13px] font-semibold hover:bg-[#9A5132] transition-colors disabled:opacity-50"
            >
              {rejecting ? 'Rejecting…' : 'Confirm Reject'}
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
