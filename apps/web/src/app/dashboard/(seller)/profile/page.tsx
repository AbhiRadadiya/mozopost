"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, apiErrorMessage } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { Modal } from "@/components/ui/Modal";
import { SellerRateCard } from "@/components/rates/SellerRateCard";
import { CourierRateGroup } from "@/components/rates/types";
import { IDENTIFIER_RULES, identifierError, maskIdentifier } from "@/lib/identifiers";
import { useAuthedFile } from "@/lib/authedFile";
import { UPLOAD_ACCEPT, readUploadAsDataUrl } from "@/lib/uploads";

const PT = [
  { label: "Personal Details", icon: "⛢" },
  { label: "Warehouse", icon: "⌂" },
  { label: "GST", icon: "▤" },
  { label: "Bank Accounts", icon: "▢" },
  { label: "TPL Priorities", icon: "⛟" },
  { label: "Brand & Tracking Link", icon: "⚯" },
  { label: "API Setup", icon: "⚿" },
];

const KNOWN_TABS = [
  "Personal Details",
  "Warehouse",
  "GST",
  "Bank Accounts",
  "TPL Priorities",
  "Brand & Tracking Link",
  "API Setup",
];

/**
 * A KYC card is either a local preview of a file the seller just picked, or a
 * stored path that has to be fetched with their token — `useAuthedFile` handles
 * both, so these hold the stored value and the hook resolves it.
 */
function KycPreview({ value, alt }: { value: string; alt: string }) {
  const url = useAuthedFile(value);
  if (!url) return null;
  /* eslint-disable-next-line @next/next/no-img-element */
  return <img src={url} alt={alt} className="w-full h-[90px] object-cover rounded-[6px]" />;
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, fetchMe } = useAuthStore();
  /**
   * The open tab, which the URL can name.
   *
   * `?tab=Warehouse` lands straight on the pickup addresses, so a screen that
   * cannot proceed without one — bulk upload, for instance — can send the
   * seller to the exact place that fixes it rather than to a page where they
   * have to go looking.
   */
  const [profileTab, setProfileTab] = useState(() => {
    if (typeof window === "undefined") return "Personal Details";
    const asked = new URLSearchParams(window.location.search).get("tab");
    return asked && KNOWN_TABS.includes(asked) ? asked : "Personal Details";
  });
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // Personal details form state
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");

  /**
   * True once Master Admin has verified this seller. The identity fields the
   * verification was about become read-only — the API refuses the change either
   * way, so showing them as editable would only lead to a 403 on save.
   */
  const [kycLocked, setKycLocked] = useState(false);

  const [gstVerified, setGstVerified] = useState(false);
  const [verifyingGst, setVerifyingGst] = useState(false);
  const [gstDetails, setGstDetails] = useState<any>(null);

  // KYC Documents state (Issue #13)
  const [aadhaarNumber, setAadhaarNumber] = useState("");
  const [aadhaarFront, setAadhaarFront] = useState<File | null>(null);
  const [aadhaarBack, setAadhaarBack]   = useState<File | null>(null);
  const [aadhaarFrontPreview, setAadhaarFrontPreview] = useState("");
  const [aadhaarBackPreview, setAadhaarBackPreview]   = useState("");
  const [panFront, setPanFront] = useState<File | null>(null);
  const [panFrontPreview, setPanFrontPreview] = useState("");

  // Bank Accounts form state
  const [bankAccountName, setBankAccountName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");

  /** Read-only settlement terms resolved by the API (own cycle or platform default). */
  const [settlement, setSettlement] = useState<{
    payment_cycle_label: string;
    is_platform_default: boolean;
  } | null>(null);

  // TPL Priorities state
  /**
   * Couriers the Master Admin granted this seller, in the seller's own order.
   * `is_available` is false when Super Admin has the courier down platform-wide —
   * those stay listed but sort last and cannot be reordered.
   */
  const [tplList, setTplList] = useState<{ id: string, name: string, is_available: boolean }[]>([]);
  const [draggedItemIndex, setDraggedItemIndex] = useState<number | null>(null);

  // Warehouse Addresses state
  const [addresses, setAddresses] = useState<any[]>([]);
  const [showWarehouseModal, setShowWarehouseModal] = useState(false);
  const [editingWarehouseId, setEditingWarehouseId] = useState<string | null>(null);
  const [newWarehouse, setNewWarehouse] = useState({
    name: "", contact_name: "", contact_phone: "",
    address_line1: "", city: "", state: "", pincode: "", is_default: false
  });

  // Brand Settings state
  const [brandForm, setBrandForm] = useState({
    customUrl: "",
    brandName: "",
    accentColor: "#546B41",
  });

  // API Token state
  const [apiToken, setApiToken] = useState<string | null>(null);

  // TPL Rate Card state — shows the seller's own rate if a sales exec set one
  // during KYC, otherwise the platform Global Rate.
  const [showRateCard, setShowRateCard] = useState(false);
  const [rateCards, setRateCards] = useState<CourierRateGroup[]>([]);
  const [rateCardLoaded, setRateCardLoaded] = useState(false);
  const [rateCardLoading, setRateCardLoading] = useState(false);

  async function loadRateCards() {
    if (rateCardLoaded) { setShowRateCard(prev => !prev); return; }
    setRateCardLoading(true);
    try {
      const { data } = await api.get('/rates/my-rates');
      setRateCards(data.rates || []);
      setRateCardLoaded(true);
      setShowRateCard(true);
    } catch (err) {
      console.error('Failed to load rate cards:', err);
    } finally {
      setRateCardLoading(false);
    }
  }

  useEffect(() => {
    fetchMe();
    loadSettings();
  }, [fetchMe]);

  async function loadSettings() {
    setFetching(true);
    try {
      const [res, wRes] = await Promise.all([
        api.get<any>("/settings"),
        api.get<any>("/warehouses"),
      ]);
      const data = res.data;
      if (data?.profile) {
        setCompanyName(data.profile.business_name || "");
        setEmail(data.profile.email || "");
        setPhone(data.profile.phone_number || "");
        setGstin(data.profile.gstin || "");
        setPan(data.profile.pan || "");
        // KYC Documents. These read back now — the number and the uploaded cards
        // used to vanish on reload because nothing here ever loaded them.
        setAadhaarNumber(maskIdentifier("aadhaar", data.profile.aadhaar_number || ""));
        setAadhaarFrontPreview(data.profile.aadhaar_front_url || "");
        setAadhaarBackPreview(data.profile.aadhaar_back_url || "");
        setPanFrontPreview(data.profile.pan_front_url || "");
        setKycLocked(!!data.profile.kyc_locked);
        setGstVerified(data.profile.gst_verified || false);
        setGstDetails({
          gst_trade_name: data.profile.gst_trade_name || "",
          gst_constitution: data.profile.gst_constitution || "",
          gst_status: data.profile.gst_status || "",
          gst_address: data.profile.gst_address || "",
        });
      }
      if (data?.settlement) {
        setSettlement({
          payment_cycle_label: data.settlement.payment_cycle_label,
          is_platform_default: !!data.settlement.is_platform_default,
        });
      }
      if (data?.billing) {
        setBankAccountName(data.billing.bank_account_name || "");
        setBankAccountNumber(data.billing.bank_account_number || "");
        setBankIfsc(data.billing.bank_ifsc || "");
      }
      if (data?.couriers && Array.isArray(data.couriers)) {
        setTplList(
          data.couriers.map((c: any) => ({
            id: c.id,
            name: c.name,
            is_available: c.is_available !== false,
          }))
        );
      }
      setAddresses(wRes.data.warehouses || []);
    } catch (err) {
      console.error("Failed to load settings:", err);
    } finally {
      setFetching(false);
    }
  }

  async function handleSaveProfile() {
    setLoading(true);
    setError("");
    setSaved(false);
    try {
      // Upload KYC docs if new files were selected.
      //
      // POST /upload takes { name, data } with data as a base64 data URL. This
      // used to send multipart FormData, which nothing on the server parses — so
      // req.body arrived empty and every upload came back 400, taking the whole
      // save down with it the moment a seller picked a file.
      const uploadFile = async (file: File | null) => {
        if (!file) return undefined;
        // Throws with the reason if the file is the wrong type or too big, which
        // the surrounding catch turns into the form's error banner.
        const data64 = await readUploadAsDataUrl(file);
        const { data } = await api.post("/upload", { name: file.name, data: data64 });
        return data?.url as string | undefined;
      };
      const [aadhaarFrontUrl, aadhaarBackUrl, panFrontUrl] = await Promise.all([
        uploadFile(aadhaarFront),
        uploadFile(aadhaarBack),
        uploadFile(panFront),
      ]);
      await api.patch("/settings/profile", {
        business_name: companyName,
        phone_number: phone,
        gstin,
        // One PAN, one field. The KYC section used to bind a second `panNumber`
        // input to the same column, so whichever of the two was sent last won
        // and an edit in the other silently disappeared.
        pan,
        aadhaar_number: aadhaarNumber || undefined,
        ...(aadhaarFrontUrl ? { aadhaar_front_url: aadhaarFrontUrl } : {}),
        ...(aadhaarBackUrl  ? { aadhaar_back_url:  aadhaarBackUrl  } : {}),
        ...(panFrontUrl ? { pan_front_url: panFrontUrl } : {}),
      });
      // Swap the local blob previews for the stored URLs so a later save does
      // not think these are fresh files and re-upload them.
      if (aadhaarFrontUrl) { setAadhaarFront(null); setAadhaarFrontPreview(aadhaarFrontUrl); }
      if (aadhaarBackUrl)  { setAadhaarBack(null);  setAadhaarBackPreview(aadhaarBackUrl); }
      if (panFrontUrl)     { setPanFront(null);     setPanFrontPreview(panFrontUrl); }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyGst() {
    if (!gstin) return;
    setVerifyingGst(true);
    try {
      const { data } = await api.post('/settings/verify-gst', { gstin });
      setGstVerified(true);
      setGstDetails(data.gstDetails);
    } catch (err) {
      alert(apiErrorMessage(err));
      setGstVerified(false);
    } finally {
      setVerifyingGst(false);
    }
  }

  async function handleSaveBilling() {
    setLoading(true);
    setError("");
    setSaved(false);
    try {
      await api.patch("/settings/billing", {
        bank_account_name: bankAccountName,
        bank_account_number: bankAccountNumber,
        bank_ifsc: bankIfsc,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveCouriers() {
    setLoading(true);
    setError("");
    setSaved(false);
    try {
      const priorities = tplList.map((c, idx) => ({ courier_id: c.id, priority: idx + 1 }));
      await api.patch("/settings/couriers", { priorities });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveWarehouse() {
    try {
      setLoading(true);
      if (editingWarehouseId) {
        await api.patch(`/warehouses/${editingWarehouseId}`, newWarehouse);
      } else {
        await api.post("/warehouses", newWarehouse);
      }
      await loadSettings();
      setShowWarehouseModal(false);
      setEditingWarehouseId(null);
      setNewWarehouse({ name: "", contact_name: "", contact_phone: "", address_line1: "", city: "", state: "", pincode: "", is_default: false });
    } catch (err) {
      alert(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function setWarehouseDefault(id: string) {
    try {
      setLoading(true);
      await api.patch(`/warehouses/${id}`, { is_default: true });
      await loadSettings();
    } catch (err) {
      alert(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function removeAddress(id: string) {
    if (confirm("Are you sure you want to delete this warehouse?")) {
      try {
        setLoading(true);
        await api.delete(`/warehouses/${id}`);
        await loadSettings();
      } catch (err) {
        alert(apiErrorMessage(err));
      } finally {
        setLoading(false);
      }
    }
  }

  /** Couriers that are down cannot be reordered and keep their stored priority. */
  const liveTplCount = tplList.filter((t) => t.is_available).length;

  // Reordering only. Which couriers appear here is set by the Master Admin
  // during KYC (Courier Access & Seller Rate) — the API ignores any is_enabled
  // a seller sends, so the payload carries priority alone. Down couriers are
  // left out so they drop back into their old slot once they are back up.
  async function autoSaveTpl(newList: { id: string; name: string; is_available: boolean }[]) {
    try {
      const priorities = newList
        .filter((c) => c.is_available)
        .map((c, idx) => ({ courier_id: c.id, priority: idx + 1 }));
      await api.patch("/settings/couriers", { priorities });
    } catch (err) {
      console.error("Failed to auto-save couriers:", err);
    }
  }

  function handleDragStart(index: number) {
    if (!tplList[index]?.is_available) return;
    setDraggedItemIndex(index);
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
  }

  function handleDrop(e: React.DragEvent, index: number) {
    e.preventDefault();
    if (draggedItemIndex === null || draggedItemIndex === index) return;
    // Down couriers always sit below the live ones — no dropping into their zone.
    if (index >= liveTplCount || !tplList[draggedItemIndex]?.is_available) {
      setDraggedItemIndex(null);
      return;
    }
    const newList = [...tplList];
    const draggedItem = newList[draggedItemIndex];
    newList.splice(draggedItemIndex, 1);
    newList.splice(index, 0, draggedItem);
    setTplList(newList);
    setDraggedItemIndex(null);
    autoSaveTpl(newList);
  }

  function handleDragEnd() {
    setDraggedItemIndex(null);
  }

  // Note: sellers cannot add or remove couriers here — the courier list comes
  // from what Master Admin enabled for this account during KYC. Sellers only
  // reorder priority and toggle couriers on/off.

  function generateApiToken() {
    const token = "mp_live_" + Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
    setApiToken(token);
  }

  const isPersonalTab = profileTab === "Personal Details";
  const isWarehouseTab = profileTab === "Warehouse";
  const isGstTab = profileTab === "GST";
  const isBankTab = profileTab === "Bank Accounts";
  const isTplTab = profileTab === "TPL Priorities";
  const isBrandTab = profileTab === "Brand & Tracking Link";
  const isApiTab = profileTab === "API Setup";
  const isOtherProfileTab = !KNOWN_TABS.includes(profileTab);


  /**
   * Format problems across the whole form, from the same table the API checks
   * against. Saving with one of these would come back a 400 from the server, so
   * the buttons stay disabled and the offending field says why.
   */
  /**
   * Scoped per button, not to the whole form. The bank tab and the profile tab
   * save through different endpoints, so a malformed GSTIN must not hold the
   * bank details hostage — it would block a field the request never carries.
   */
  const profileErrors = [
    identifierError("phone", phone),
    identifierError("gstin", gstin),
    identifierError("pan", pan),
    identifierError("aadhaar", aadhaarNumber),
  ].filter(Boolean) as string[];
  const billingErrors = [
    identifierError("bankAccount", bankAccountNumber),
    identifierError("ifsc", bankIfsc),
  ].filter(Boolean) as string[];

  /** Which set the header's Save Changes answers to depends on the open tab. */
  const activeErrors = isBankTab ? billingErrors : isTplTab ? [] : profileErrors;

  return (
    <div>
      {/* ── HEADER ── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-[12px]">
          <button
            onClick={() => router.push("/dashboard")}
            className="text-[#8A9270] hover:text-[#2F3A22] text-[18px] cursor-pointer"
          >
            ←
          </button>
          <div className="text-[24px] font-bold tracking-[-0.4px] text-[#2F3A22]">
            Profile
          </div>
        </div>
        <div className="flex items-center gap-[12px]">
          {saved && (
            <span className="text-[12px] color-[#546B41] font-semibold">
              ✓ Saved!
            </span>
          )}
          <button
            onClick={isBankTab ? handleSaveBilling : isTplTab ? handleSaveCouriers : handleSaveProfile}
            disabled={loading || activeErrors.length > 0 || (kycLocked && (isBankTab || isPersonalTab || isGstTab))}
            title={
              kycLocked && (isBankTab || isPersonalTab || isGstTab)
                ? "These details are locked after KYC verification"
                : activeErrors[0] || "Save your changes"
            }
            className="bg-[#546B41] hover:bg-[#455835] text-[#FFF8EC] rounded-[8px] px-[18px] py-[9px] text-[13px] font-semibold cursor-pointer disabled:opacity-60 flex items-center gap-[6px]"
          >
            <span>⛁</span>
            <span>{loading ? "Saving..." : "Save Changes"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-[16px] bg-[#FEF2F2] border border-[#FECACA] rounded-[10px] p-[12px_16px] text-[#991B1B] text-[13px]">
          ⚠️ {error}
        </div>
      )}

      {/* ── TABS BAR ── */}
      <div className="flex gap-[6px] mt-[22px] border-b border-[#EADFC8] flex-wrap">
        {PT.map((p) => {
          const isActive = p.label === profileTab;
          return (
            <button
              key={p.label}
              onClick={() => setProfileTab(p.label)}
              className={`px-[14px] py-[11px] text-[13px] cursor-pointer flex items-center gap-[7px] border-b-2 whitespace-nowrap ${
                isActive
                  ? "border-[#546B41] text-[#546B41] font-medium"
                  : "border-transparent text-[#8A9270] font-normal hover:text-[#2F3A22]"
              }`}
            >
              <span>{p.icon}</span>
              <span>{p.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── PERSONAL DETAILS TAB ── */}
      {isPersonalTab && (
        <div className="bg-white border border-[#E2D4B8] rounded-[14px] p-[28px] mt-[22px] max-w-[1000px]">
          <div className="text-[18px] font-semibold text-[#2F3A22]">Personal Information</div>
          <div className="text-[13px] text-[#8A9270] mt-[4px]">Manage your personal details</div>

          {kycLocked && (
            <div className="mt-[16px] rounded-[10px] bg-[#EDF0E4] border border-[#CBD7B5] px-[14px] py-[11px] flex gap-[10px]">
              <span className="text-[15px] leading-none mt-[1px]">🔒</span>
              <div className="text-[12.5px] text-[#546B41] leading-[1.6]">
                <span className="font-semibold">Your KYC is verified.</span> Company name, phone,
                GSTIN, PAN, Aadhaar and company address are locked — these are the details that were
                checked against your documents. Something wrong? Contact support and an
                administrator will update it for you.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px] mt-[24px]">
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">Company name</label>
              <input
                type="text"
                value={companyName}
                disabled={kycLocked}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">Email</label>
              <input
                type="email"
                value={email}
                disabled
                className="w-full bg-[#F6EEDB] border border-[#EADFC8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#8A9270] outline-none cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">Phone Number</label>
              <input
                type="text"
                value={phone}
                disabled={kycLocked}
                maxLength={IDENTIFIER_RULES.phone.maxLength}
                onChange={(e) => setPhone(maskIdentifier("phone", e.target.value))}
                className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] font-mono outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
              />
              {identifierError("phone", phone) && (
                <div className="text-[11px] text-[#B4623F] mt-[5px]">
                  {identifierError("phone", phone)}
                </div>
              )}
            </div>
          </div>

          {/* ── KYC Documents (Issue #13) ── */}
          <div className="mt-[28px] pt-[24px] border-t border-[#EADFC8]">
            <div className="text-[15px] font-semibold text-[#2F3A22]">KYC Documents <span className="text-[12px] font-normal text-[#8A9270]">(optional)</span></div>
            <div className="text-[12px] text-[#8A9270] mt-[3px]">Your documents are encrypted and stored securely.</div>

            {/* Aadhaar */}
            <div className="mt-[20px]">
              <div className="text-[13px] font-semibold text-[#2F3A22] mb-[12px]">Aadhaar Card</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
                <div>
                  <label className="block text-[12px] text-[#6B7556] mb-[8px]">Aadhaar Number</label>
                  <input
                    type="text"
                    maxLength={IDENTIFIER_RULES.aadhaar.maxLength}
                    placeholder="1234 5678 9012"
                    value={aadhaarNumber}
                    disabled={kycLocked}
                    onChange={(e) => setAadhaarNumber(maskIdentifier("aadhaar", e.target.value))}
                    className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] font-mono outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
                  />
                  {identifierError("aadhaar", aadhaarNumber) && (
                    <div className="text-[11px] text-[#B4623F] mt-[5px]">
                      {identifierError("aadhaar", aadhaarNumber)}
                    </div>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-[14px] mt-[14px]">
                {/* Aadhaar Front */}
                <div>
                  <label className="block text-[12px] text-[#6B7556] mb-[8px]">Front Side *</label>
                  <label className={`flex flex-col items-center justify-center gap-[8px] border-2 border-dashed rounded-[10px] p-[16px] cursor-pointer transition-colors ${ aadhaarFrontPreview ? 'border-[#546B41] bg-[#EDF0E4]' : 'border-[#D8CBAE] bg-[#FFF8EC] hover:border-[#546B41]' }`}>
                    {aadhaarFrontPreview ? (
                      <KycPreview value={aadhaarFrontPreview} alt="Aadhaar Front" />
                    ) : (
                      <>
                        <span className="text-[22px]">📄</span>
                        <span className="text-[11px] text-[#8A9270] text-center">Click to upload<br/>JPG, JPEG or PNG<br/>up to 2MB</span>
                      </>
                    )}
                    <input type="file" accept={UPLOAD_ACCEPT} disabled={kycLocked} className="hidden" onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) { setAadhaarFront(f); setAadhaarFrontPreview(URL.createObjectURL(f)); }
                    }} />
                  </label>
                </div>
                {/* Aadhaar Back */}
                <div>
                  <label className="block text-[12px] text-[#6B7556] mb-[8px]">Back Side *</label>
                  <label className={`flex flex-col items-center justify-center gap-[8px] border-2 border-dashed rounded-[10px] p-[16px] cursor-pointer transition-colors ${ aadhaarBackPreview ? 'border-[#546B41] bg-[#EDF0E4]' : 'border-[#D8CBAE] bg-[#FFF8EC] hover:border-[#546B41]' }`}>
                    {aadhaarBackPreview ? (
                      <KycPreview value={aadhaarBackPreview} alt="Aadhaar Back" />
                    ) : (
                      <>
                        <span className="text-[22px]">📄</span>
                        <span className="text-[11px] text-[#8A9270] text-center">Click to upload<br/>JPG, JPEG or PNG<br/>up to 2MB</span>
                      </>
                    )}
                    <input type="file" accept={UPLOAD_ACCEPT} disabled={kycLocked} className="hidden" onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) { setAadhaarBack(f); setAadhaarBackPreview(URL.createObjectURL(f)); }
                    }} />
                  </label>
                </div>
              </div>
            </div>

            {/* PAN */}
            <div className="mt-[24px]">
              <div className="text-[13px] font-semibold text-[#2F3A22] mb-[12px]">PAN Card</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
                <div>
                  <label className="block text-[12px] text-[#6B7556] mb-[8px]">PAN Number</label>
                  <input
                    type="text"
                    maxLength={IDENTIFIER_RULES.pan.maxLength}
                    placeholder="ABCDE1234F"
                    value={pan}
                    disabled={kycLocked}
                    onChange={(e) => setPan(maskIdentifier("pan", e.target.value))}
                    className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] font-mono uppercase outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
                  />
                  {identifierError("pan", pan) && (
                    <div className="text-[11px] text-[#B4623F] mt-[5px]">
                      {identifierError("pan", pan)}
                    </div>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-[14px] mt-[14px]">
                {/* PAN Front */}
                <div>
                  <label className="block text-[12px] text-[#6B7556] mb-[8px]">Front Side *</label>
                  <label className={`flex flex-col items-center justify-center gap-[8px] border-2 border-dashed rounded-[10px] p-[16px] cursor-pointer transition-colors ${ panFrontPreview ? 'border-[#546B41] bg-[#EDF0E4]' : 'border-[#D8CBAE] bg-[#FFF8EC] hover:border-[#546B41]' }`}>
                    {panFrontPreview ? (
                      <KycPreview value={panFrontPreview} alt="PAN Front" />
                    ) : (
                      <>
                        <span className="text-[22px]">🪪</span>
                        <span className="text-[11px] text-[#8A9270] text-center">Click to upload<br/>JPG, JPEG or PNG<br/>up to 2MB</span>
                      </>
                    )}
                    <input type="file" accept={UPLOAD_ACCEPT} disabled={kycLocked} className="hidden" onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) { setPanFront(f); setPanFrontPreview(URL.createObjectURL(f)); }
                    }} />
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── WAREHOUSE TAB ── */}
      {isWarehouseTab && (
        <div className="bg-white border border-[#E2D4B8] border-t-[3px] border-t-[#546B41] rounded-[14px] p-[24px] mt-[22px]">
          <div className="flex items-center justify-between">
            <div className="text-[16px] font-semibold text-[#2F3A22]">
              ⌂ Warehouses <span className="text-[#8A9270] font-normal text-[13px]">({addresses.length})</span>
            </div>
            <button
              onClick={() => setShowWarehouseModal(true)}
              className="bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] rounded-[8px] px-[16px] py-[9px] text-[13px] font-medium hover:bg-[#E0E7CE] cursor-pointer"
            >
              + Add New Warehouse
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px] mt-[18px]">
            {addresses.map((a) => (
              <div key={a.id} className="bg-[#FFF8EC] border border-[#E2D4B8] rounded-[12px] p-[18px] relative">
                {a.is_default && (
                  <span className="absolute top-[16px] right-[16px] text-[10px] text-[#546B41] bg-[#EDF0E4] border border-[#CBD7B5] rounded-[5px] px-[9px] py-[3px] font-semibold">
                    ✓ Default
                  </span>
                )}
                <div className="text-[15px] font-semibold text-[#2F3A22]">{a.name}</div>
                <div className="text-[12px] text-[#6B7556] mt-[12px] leading-[1.6]">⌖ {a.address_line1}, {a.city}, {a.state} - {a.pincode}</div>
                <div className="text-[12px] text-[#8A9270] mt-[10px]">⛢ {a.contact_name || "N/A"}</div>
                <div className="text-[12px] text-[#8A9270] font-mono mt-[5px]">✆ {a.contact_phone || "N/A"}</div>
                <button
                  onClick={() => setWarehouseDefault(a.id)}
                  disabled={a.is_default || loading}
                  className="flex items-center gap-[9px] mt-[14px] text-[12px] text-[#6B7556] cursor-pointer select-none disabled:opacity-50"
                >
                  <span className={`w-[16px] h-[16px] rounded-[4px] border border-[#CBD7B5] flex items-center justify-center text-[10px] text-[#546B41] shrink-0 ${a.is_default ? 'bg-[#EDF0E4]' : 'bg-white'}`}>
                    {a.is_default ? "✓" : ""}
                  </span>
                  <span>{a.is_default ? "Default Warehouse" : "Set as Default"}</span>
                </button>
                <div className="border-t border-[#EADFC8] mt-[14px] pt-[12px] flex justify-end gap-[18px]">
                  <button onClick={() => {
                    setEditingWarehouseId(a.id);
                    setNewWarehouse({
                      name: a.name || "",
                      contact_name: a.contact_name || "",
                      contact_phone: a.contact_phone || "",
                      address_line1: a.address_line1 || "",
                      city: a.city || "",
                      state: a.state || "",
                      pincode: a.pincode || "",
                      is_default: a.is_default || false
                    });
                    setShowWarehouseModal(true);
                  }} className="text-[#8A9270] cursor-pointer hover:text-[#546B41] transition-colors flex items-center justify-center p-1 rounded-md hover:bg-[#EDF0E4]" title="Edit Warehouse">
                    <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path>
                    </svg>
                  </button>
                  <button onClick={() => removeAddress(a.id)} className="text-red-600 cursor-pointer hover:text-red-700 transition-colors flex items-center justify-center p-1 rounded-md hover:bg-red-50" title="Delete Warehouse">
                    <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 6h18"></path>
                      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
                      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
                    </svg>
                  </button>
                </div>
              </div>
            ))}
            {addresses.length === 0 && (
              <div className="col-span-2 text-center py-8 text-[13px] text-[#8A9270]">
                No warehouses found. Please add a warehouse to fulfill orders.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── GST TAB ── */}
      {isGstTab && (
        <div className="bg-white border border-[#E2D4B8] rounded-[14px] p-[28px] mt-[22px] max-w-[1000px]">
          <div className="text-[18px] font-semibold text-[#2F3A22]">GST Identification</div>
          <div className="text-[13px] text-[#8A9270] mt-[4px]">Configure your GSTIN for billing compliance</div>

          {kycLocked && (
            <div className="mt-[16px] rounded-[10px] bg-[#EDF0E4] border border-[#CBD7B5] px-[14px] py-[11px] flex gap-[10px]">
              <span className="text-[15px] leading-none mt-[1px]">🔒</span>
              <div className="text-[12.5px] text-[#546B41] leading-[1.6]">
                <span className="font-semibold">Locked after KYC verification.</span> Your GSTIN was
                checked during onboarding, so it can only be changed by an administrator. Contact
                support if it needs correcting.
              </div>
            </div>
          )}
          <div className="mt-[24px] max-w-md">
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">GSTIN Number</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. 24AAAAA0000A1Z5"
                  value={gstin}
                  disabled={kycLocked}
                  maxLength={IDENTIFIER_RULES.gstin.maxLength}
                  onChange={(e) => { setGstin(maskIdentifier("gstin", e.target.value)); setGstVerified(false); }}
                  className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] font-mono outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
                />
                <button
                  onClick={handleVerifyGst}
                  // A malformed GSTIN would be sent to Appyflow and come back as
                  // a paid failure, so the button waits for a valid 15-char one.
                  disabled={
                    verifyingGst || !gstin || gstVerified || !!identifierError("gstin", gstin)
                  }
                  title={identifierError("gstin", gstin) || "Verify this GSTIN with the GST portal"}
                  className="bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] rounded-[8px] px-4 font-semibold text-xs hover:bg-[#E0E7CE] transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  {verifyingGst ? "Verifying..." : gstVerified ? "Verified ✓" : "Verify GST"}
                </button>
              </div>
              {identifierError("gstin", gstin) && (
                <div className="text-[11px] text-[#B4623F] mt-[5px]">
                  {identifierError("gstin", gstin)}
                </div>
              )}
            </div>
          </div>

          {gstVerified && gstDetails && (
            <div className="mt-[24px] p-5 rounded-[12px] border border-[#CBD7B5] bg-[#F9FBF6] animate-fade-in">
              <h4 className="text-xs font-bold text-[#546B41] mb-4 uppercase tracking-wider flex items-center gap-2">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12" /></svg>
                GST Verified Details
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-y-4 gap-x-8">
                <div>
                  <div className="text-[11px] text-[#8A9270] uppercase font-bold">Trade Name</div>
                  <div className="text-[13px] font-semibold text-[#2F3A22] mt-1">{gstDetails.gst_trade_name}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8A9270] uppercase font-bold">Constitution</div>
                  <div className="text-[13px] font-semibold text-[#2F3A22] mt-1">{gstDetails.gst_constitution}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8A9270] uppercase font-bold">Status</div>
                  <div className="mt-1">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#D1FAE5] text-[#065F46]">{gstDetails.gst_status}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#8A9270] uppercase font-bold">Registered Address</div>
                  <div className="text-[13px] font-medium text-[#2F3A22] mt-1 leading-relaxed">{gstDetails.gst_address}</div>
                </div>
              </div>
            </div>
          )}

          <button
            onClick={handleSaveProfile}
            disabled={loading || kycLocked || profileErrors.length > 0}
            title={kycLocked ? "Locked after KYC verification — raise a support ticket to change it" : profileErrors[0] || "Save GST & tax details"}
            className="mt-[24px] inline-block bg-[#546B41] hover:bg-[#455835] text-[#FFF8EC] rounded-[8px] px-[22px] py-[11px] text-[13px] font-semibold cursor-pointer disabled:opacity-60"
          >
            {loading ? "Saving..." : "Save GST & Tax Details"}
          </button>
        </div>
      )}

      {/* ── BANK ACCOUNTS TAB ── */}
      {isBankTab && (
        <div className="bg-white border border-[#E2D4B8] rounded-[14px] p-[28px] mt-[22px] max-w-[1000px]">
          <div className="text-[18px] font-semibold text-[#2F3A22]">Bank Account Details</div>
          <div className="text-[13px] text-[#8A9270] mt-[4px]">Configure remittance bank details for COD payouts</div>

          {kycLocked && (
            <div className="mt-[16px] rounded-[10px] bg-[#FFFBEB] border border-[#F3E1C8] px-[14px] py-[12px] flex gap-[10px] items-start">
              <span className="text-[15px] leading-none mt-[1px]">🔒</span>
              <div className="flex-1">
                <div className="text-[12.5px] text-[#a9842e] leading-[1.6]">
                  <span className="font-semibold">Locked after KYC verification.</span> Your COD
                  remittance is paid into this account, so it can only be changed by an
                  administrator once verified — that is what stops anyone who gets into your account
                  from redirecting your payouts.
                </div>
                <button
                  type="button"
                  onClick={() => router.push("/dashboard/tickets?topic=bank_account_change")}
                  className="mt-[10px] bg-white border border-[#E6D6A8] text-[#a9842e] rounded-[8px] px-[14px] py-[8px] text-[12.5px] font-semibold cursor-pointer hover:bg-[#F7EFDA] transition-colors"
                >
                  Request a change
                </button>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px] mt-[24px]">
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">Account Holder Name</label>
              <input
                type="text"
                placeholder="Name on bank account"
                value={bankAccountName}
                disabled={kycLocked}
                onChange={(e) => setBankAccountName(e.target.value)}
                className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">Account Number</label>
              <input
                type="text"
                placeholder="Bank account number"
                value={bankAccountNumber}
                disabled={kycLocked}
                maxLength={IDENTIFIER_RULES.bankAccount.maxLength}
                onChange={(e) => setBankAccountNumber(maskIdentifier("bankAccount", e.target.value))}
                className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] font-mono outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
              />
              {identifierError("bankAccount", bankAccountNumber) && (
                <div className="text-[11px] text-[#B4623F] mt-[5px]">
                  {identifierError("bankAccount", bankAccountNumber)}
                </div>
              )}
            </div>
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">IFSC Code</label>
              <input
                type="text"
                placeholder="e.g. SBIN0001234"
                value={bankIfsc}
                disabled={kycLocked}
                maxLength={IDENTIFIER_RULES.ifsc.maxLength}
                onChange={(e) => setBankIfsc(maskIdentifier("ifsc", e.target.value))}
                className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] font-mono uppercase outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
              />
              {identifierError("ifsc", bankIfsc) && (
                <div className="text-[11px] text-[#B4623F] mt-[5px]">
                  {identifierError("ifsc", bankIfsc)}
                </div>
              )}
            </div>
          </div>
          <button
            onClick={handleSaveBilling}
            disabled={loading || kycLocked || billingErrors.length > 0}
            title={kycLocked ? "Locked after KYC verification — raise a support ticket to change it" : billingErrors[0] || "Save bank account details"}
            className="mt-[24px] inline-block bg-[#546B41] hover:bg-[#455835] text-[#FFF8EC] rounded-[8px] px-[22px] py-[11px] text-[13px] font-semibold cursor-pointer disabled:opacity-60"
          >
            {loading ? "Saving..." : "Save Bank Account Details"}
          </button>

          {/* Settlement cycle — set by Mozopost, read-only for the seller. */}
          {settlement && (
            <div className="mt-[26px] pt-[22px] border-t border-[#EADFC8]">
              <div className="text-[13px] font-semibold text-[#2F3A22]">Settlement Cycle</div>
              <div className="text-[12px] text-[#8A9270] mt-[3px]">
                How soon your COD collections are released to this bank account.
              </div>
              <div className="mt-[12px] flex flex-wrap items-center gap-[10px]">
                <span className="inline-flex items-center gap-[8px] bg-[#EDF0E4] border border-[#CBD7B5] rounded-[9px] px-[14px] py-[9px]">
                  <span className="text-[#546B41]">⏱</span>
                  <span className="text-[14px] font-bold text-[#2F3A22] font-mono-nb">
                    {settlement.payment_cycle_label}
                  </span>
                </span>
                {settlement.is_platform_default && (
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#A59A7E] bg-white border border-[#E2D4B8] rounded-[6px] px-[8px] py-[4px]">
                    Standard
                  </span>
                )}
              </div>
              <div className="text-[11.5px] text-[#8A9270] mt-[10px]">
                {settlement.is_platform_default
                  ? "You are on the standard cycle. Contact your account manager to negotiate a faster one."
                  : "This cycle was agreed for your account. Contact your account manager to change it."}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── TPL PRIORITIES TAB (MANAGED SWAP/WRAP SYSTEM) ── */}
      {isTplTab && (
        <div className="w-full">
          <div className="mt-[22px] w-full">
            {/* Forward TPL Priorities */}
            <div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-[17px] font-bold text-[#2F3A22] tracking-tight">TPL Priorities</div>
                  <div className="text-[12.5px] text-[#8A9270] mt-[4px]">
                    Drag to reorder — the courier at the top is tried first, then the next
                  </div>
                </div>
                <button
                  onClick={loadRateCards}
                  disabled={rateCardLoading}
                  className="inline-flex items-center gap-[8px] bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] rounded-[8px] px-[16px] py-[9px] text-[13px] font-semibold hover:bg-[#E0E7CE] cursor-pointer disabled:opacity-60 shrink-0"
                >
                  {rateCardLoading ? (
                    <svg className="animate-spin w-[14px] h-[14px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" strokeOpacity="0.25" /><path d="M12 2a10 10 0 0110 10" /></svg>
                  ) : (
                    <span className="text-[10px]">{showRateCard ? "▲" : "▼"}</span>
                  )}
                  {showRateCard ? "Hide Shipping Rates" : "View Shipping Rates"}
                </button>
              </div>

              {/* Shipping Rate Card — seller's own rate if set at KYC, else Global Rate */}
              {showRateCard && (
                <div className="mt-[18px] pt-[18px] border-t border-[#EADFC8]">
                  <SellerRateCard rates={rateCards} />
                </div>
              )}

              {/* ── Courier priority order ── */}
              <div className="mt-[22px] pt-[18px] border-t border-[#EADFC8]">
                <div className="text-[13px] font-bold text-[#2F3A22] mb-[3px]">Priority Order</div>
                <div className="text-[11.5px] text-[#8A9270] mb-[12px]">
                  Drag to reorder. Position 1 is tried first for every shipment.
                </div>
              </div>
              <div className="border border-[#EADFC8] rounded-[12px] p-[14px] flex flex-col gap-[10px] bg-white text-left">
                {tplList.map((t, index) => {
                  const down = !t.is_available;
                  return (
                    <div
                      key={t.id}
                      draggable={!down}
                      onDragStart={() => handleDragStart(index)}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, index)}
                      onDragEnd={handleDragEnd}
                      className={`group flex items-center gap-[12px] border rounded-[10px] px-[14px] py-[11px] transition-all ${
                        down
                          ? "border-[#E7E0CF] bg-[#F6F2E8] opacity-70 cursor-not-allowed"
                          : draggedItemIndex === index
                            ? "border-[#546B41] shadow-md opacity-75 bg-white cursor-grabbing"
                            : "border-[#E2D4B8] bg-[#FFF8EC] hover:border-[#D8CBAE] cursor-grab active:cursor-grabbing"
                      }`}
                    >
                      <span
                        className={`text-[15px] select-none leading-none transition-colors ${
                          down ? "text-[#DCD3C0]" : "text-[#C7BCA0] group-hover:text-[#8A9270]"
                        }`}
                        title={down ? "Cannot be reordered while the service is down" : "Drag to reorder"}
                      >
                        {down ? "⏻" : "⠿"}
                      </span>
                      <span
                        className={`w-[26px] h-[26px] rounded-[7px] flex items-center justify-center text-[12.5px] font-bold font-mono-nb shrink-0 ${
                          down ? "bg-[#E2D4B8] text-[#A59A7E]" : "bg-[#546B41] text-[#FFF8EC]"
                        }`}
                      >
                        {down ? "–" : index + 1}
                      </span>
                      <span
                        className={`text-[13.5px] font-semibold tracking-[0.2px] truncate ${
                          down ? "text-[#A0A88D]" : "text-[#2F3A22]"
                        }`}
                      >
                        {t.name}
                      </span>

                      {down ? (
                        <span className="ml-auto flex items-center gap-[6px] shrink-0">
                          <span className="w-[6px] h-[6px] rounded-full bg-[#B4623F]" />
                          <span className="text-[11px] font-semibold text-[#B4623F]">
                            Courier service is down
                          </span>
                        </span>
                      ) : (
                        index === 0 && (
                          <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-[#546B41] bg-[#EDF0E4] border border-[#CBD7B5] rounded-[5px] px-[6px] py-[2px] shrink-0">
                            First choice
                          </span>
                        )
                      )}
                    </div>
                  );
                })}
                {tplList.length === 0 && (
                  <div className="py-[26px] text-center">
                    <div className="text-[12.5px] font-semibold text-[#2F3A22]">No couriers assigned</div>
                    <div className="text-[11.5px] text-[#8A9270] mt-[3px]">
                      Your account manager enables couriers during onboarding.
                    </div>
                  </div>
                )}
              </div>
            </div>

          </div>

        </div>
      )}

      {/* ── BRAND & TRACKING LINK TAB ── */}
      {isBrandTab && (
        <div className="bg-white border border-[#E2D4B8] rounded-[14px] p-[28px] mt-[22px] max-w-[1000px]">
          <div className="text-[18px] font-semibold text-[#2F3A22]">Brand &amp; Tracking Link</div>
          <div className="text-[13px] text-[#8A9270] mt-[4px]">Customize your white-label tracking page.</div>
          <div className="bg-[#EDF0E4] border border-[#CBD7B5] rounded-[10px] p-[13px_16px] mt-[18px] text-[12px] text-[#6B7556] font-mono">
            ⚯ Tracking Link — configure custom URL name to generate link
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px] mt-[20px]">
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">Custom URL Name *</label>
              <input
                type="text"
                placeholder="e.g. mybrand"
                value={brandForm.customUrl}
                onChange={(e) => setBrandForm((f) => ({ ...f, customUrl: e.target.value }))}
                className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
              />
              <div className="text-[11px] text-[#8A9270] mt-[6px] font-mono">
                https://www.mozopost.live/{brandForm.customUrl || "yourbrand"}/track
              </div>
            </div>
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">Brand Name *</label>
              <input
                type="text"
                placeholder="Your brand name"
                value={brandForm.brandName}
                onChange={(e) => setBrandForm((f) => ({ ...f, brandName: e.target.value }))}
                className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] text-[#2F3A22] outline-none disabled:bg-[#F1EDE1] disabled:text-[#8A9270] disabled:cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">Logo</label>
              <div
                onClick={() => alert("Upload logo")}
                className="w-[80px] h-[80px] border border-dashed border-[#D8CBAE] rounded-[10px] flex flex-col items-center justify-center gap-[4px] text-[#8A9270] text-[11px] cursor-pointer hover:border-[#546B41] hover:text-[#546B41]"
              >
                <span>↥</span>
                <span>Upload logo</span>
              </div>
            </div>
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[8px]">Brand / accent color</label>
              <div className="flex items-center gap-[10px]">
                <span className="w-[38px] h-[38px] rounded-[8px] border border-[#E2D4B8] shrink-0" style={{ background: brandForm.accentColor }}></span>
                <input
                  type="text"
                  value={brandForm.accentColor}
                  onChange={(e) => setBrandForm((f) => ({ ...f, accentColor: e.target.value }))}
                  className="flex-1 bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[11px] text-[14px] font-mono text-[#2F3A22] outline-none"
                />
              </div>
            </div>
          </div>
          <button
            onClick={() => alert("Save Brand Settings")}
            className="mt-[22px] inline-block bg-[#546B41] hover:bg-[#455835] text-[#FFF8EC] rounded-[8px] px-[22px] py-[11px] text-[13px] font-semibold cursor-pointer"
          >
            Save Brand Settings
          </button>
        </div>
      )}

      {/* ── API SETUP TAB ── */}
      {isApiTab && (
        <div className="mt-[22px] flex flex-col gap-[16px] max-w-[1000px]">
          <div className="bg-white border border-[#E2D4B8] rounded-[14px] p-[28px]">
            <div className="flex items-center gap-[12px]">
              <span className="w-[40px] h-[40px] rounded-[10px] bg-[#EDF0E4] text-[#546B41] flex items-center justify-center text-[17px] font-bold">
                ⚿
              </span>
              <div>
                <h3 className="text-[16px] font-semibold text-[#2F3A22]">API Token</h3>
                <p className="text-[12px] text-[#8A9270]">Authenticate your MozoPost API requests</p>
              </div>
            </div>
            <div className="border border-[#EADFC8] rounded-[12px] p-[40px] mt-[20px] text-center bg-[#FFF8EC]/40">
              <div className="w-[60px] h-[60px] rounded-full bg-[#EDF0E4] text-[#546B41] flex items-center justify-center text-[24px] mx-auto">
                ⚿
              </div>
              <h4 className="text-[16px] font-semibold text-[#2F3A22] mt-[16px]">
                {apiToken ? "Your Active API Token" : "No API token yet"}
              </h4>
              <p className="text-[12px] text-[#8A9270] mt-[6px] max-w-[380px] mx-auto leading-[1.6]">
                {apiToken
                  ? "Keep your API token secure and never share it in publicly accessible code repositories."
                  : "Generate an API token to authenticate your MozoPost API requests. Keep your token secure and never share it publicly."}
              </p>
              {apiToken && (
                <div className="mt-[14px] bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] p-[12px] font-mono text-[12px] text-[#546B41] font-bold break-all max-w-[500px] mx-auto">
                  {apiToken}
                </div>
              )}
              <button
                onClick={generateApiToken}
                className="mt-[18px] inline-block bg-[#546B41] hover:bg-[#455835] text-[#FFF8EC] rounded-[9px] px-[24px] py-[11px] text-[14px] font-semibold cursor-pointer"
              >
                ⚿ {apiToken ? "Regenerate API Token" : "Generate API Token"}
              </button>
            </div>
            <button
              onClick={() => alert("Viewing API Documentation...")}
              className="border-t border-[#EADFC8] mt-[20px] pt-[16px] text-[13px] text-[#546B41] font-semibold cursor-pointer hover:underline block text-left"
            >
              ▤ View API Documentation ↗
            </button>
          </div>

          <div className="bg-white border border-[#E2D4B8] rounded-[14px] p-[24px] flex items-center gap-[12px]">
            <span className="w-[40px] h-[40px] rounded-[10px] bg-[#EDF0E4] text-[#6F7E50] flex items-center justify-center text-[17px] font-bold">
              ⊕
            </span>
            <div>
              <div className="text-[15px] font-semibold text-[#2F3A22]">Webhooks</div>
              <div className="text-[12px] text-[#8A9270]">Receive real-time order status updates via HTTP</div>
            </div>
          </div>
        </div>
      )}

      {/* ── OTHER TABS PLACEHOLDER ── */}
      {isOtherProfileTab && (
        <div className="bg-white border border-[#E2D4B8] rounded-[14px] p-[60px] mt-[22px] text-center text-[#B3B596] text-[14px]">
          {profileTab} — configure your {profileTab} details here.
        </div>
      )}

      {/* ── ADD WAREHOUSE MODAL ── */}
      <Modal
        isOpen={showWarehouseModal}
        onClose={() => {
          setShowWarehouseModal(false);
          setEditingWarehouseId(null);
          setNewWarehouse({ name: "", contact_name: "", contact_phone: "", address_line1: "", city: "", state: "", pincode: "", is_default: false });
        }}
        title={editingWarehouseId ? "Edit Warehouse" : "Add New Warehouse"}
        width="500px"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-[12px] text-[#6B7556] mb-[6px]">Warehouse Name *</label>
              <input type="text" value={newWarehouse.name} onChange={(e) => setNewWarehouse({...newWarehouse, name: e.target.value})} className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[14px] outline-none" placeholder="e.g. Surat Primary Hub" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] text-[#6B7556] mb-[6px]">Contact Name</label>
                <input type="text" value={newWarehouse.contact_name} onChange={(e) => setNewWarehouse({...newWarehouse, contact_name: e.target.value})} className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[14px] outline-none" />
              </div>
              <div>
                <label className="block text-[12px] text-[#6B7556] mb-[6px]">Contact Phone</label>
                <input type="text" value={newWarehouse.contact_phone} onChange={(e) => setNewWarehouse({...newWarehouse, contact_phone: e.target.value})} className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[14px] outline-none" />
              </div>
            </div>
            <div>
              <label className="block text-[12px] text-[#6B7556] mb-[6px]">Address Line 1 *</label>
              <input type="text" value={newWarehouse.address_line1} onChange={(e) => setNewWarehouse({...newWarehouse, address_line1: e.target.value})} className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[14px] outline-none" />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-[12px] text-[#6B7556] mb-[6px]">City *</label>
                <input type="text" value={newWarehouse.city} onChange={(e) => setNewWarehouse({...newWarehouse, city: e.target.value})} className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[14px] outline-none" />
              </div>
              <div>
                <label className="block text-[12px] text-[#6B7556] mb-[6px]">State *</label>
                <input type="text" value={newWarehouse.state} onChange={(e) => setNewWarehouse({...newWarehouse, state: e.target.value})} className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[14px] outline-none" />
              </div>
              <div>
                <label className="block text-[12px] text-[#6B7556] mb-[6px]">Pincode *</label>
                <input type="text" value={newWarehouse.pincode} onChange={(e) => setNewWarehouse({...newWarehouse, pincode: e.target.value})} className="w-full bg-[#FFF8EC] border border-[#E2D4B8] rounded-[8px] px-[14px] py-[10px] text-[14px] outline-none" />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <input type="checkbox" id="is_default_wh" checked={newWarehouse.is_default} onChange={(e) => setNewWarehouse({...newWarehouse, is_default: e.target.checked})} className="accent-[#546B41] cursor-pointer" />
              <label htmlFor="is_default_wh" className="text-[13px] text-[#2F3A22] cursor-pointer">Set as default warehouse</label>
            </div>
            <div className="flex gap-[12px] pt-[8px]">
              <button
                onClick={() => {
                  setShowWarehouseModal(false);
                  setEditingWarehouseId(null);
                  setNewWarehouse({ name: "", contact_name: "", contact_phone: "", address_line1: "", city: "", state: "", pincode: "", is_default: false });
                }}
                className="flex-1 py-[12px] border border-[#EADFC8] text-[#8A9270] text-[14px] font-bold rounded-[8px] hover:bg-[#FAF7F2] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveWarehouse}
                disabled={loading}
                className="flex-1 py-[12px] bg-[#546B41] text-white text-[14px] font-bold rounded-[8px] hover:bg-[#3E522D] transition-colors cursor-pointer disabled:opacity-50"
              >
                {loading ? "Saving..." : "Save Warehouse"}
              </button>
            </div>
          </div>
      </Modal>
    </div>
  );
}
