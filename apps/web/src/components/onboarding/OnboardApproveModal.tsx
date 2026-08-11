"use client";

/**
 * The Onboard & Approve modal, shared by two screens.
 *
 *   KYC & Onboarding      → mode="approve"  Reject / Hold / Activate & Onboard
 *   Sellers → Edit        → mode="edit"     Save Changes only
 *
 * Both modes render the same five steps against the same seller data, so the
 * terms an exec sets during approval are the terms they later edit — there is
 * one form, not two that can drift.
 *
 * The difference is what Save does. "approve" posts a KYC verdict, which the API
 * turns into `users.kyc_status` + `users.status`. "edit" posts to the terms-only
 * route instead, which never touches `users` — routing an edit through the KYC
 * route would force `status = 'active'` and silently un-suspend a suspended
 * seller the moment someone saved their payment cycle.
 */

import { useEffect, useState } from "react";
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
import { SellerWarehouses } from "./SellerWarehouses";
import { openAuthedFile, useAuthedFile } from "@/lib/authedFile";
import {
  IDENTIFIER_RULES,
  IdentifierKind,
  canonicalIdentifier,
  gstinPanMismatch,
  identifierError,
  maskIdentifier,
} from "@/lib/identifiers";

/**
 * Cycles an admin can pick during onboarding — the daily range D+1…D+7 first,
 * Weekly last. Must stay in step with SELECTABLE_PAYMENT_CYCLES on the API,
 * which rejects anything outside its own list.
 */
export const PAYMENT_CYCLES = [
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
export function resolvePaymentCycle(
  sellerCycle: string | null | undefined,
  platformDefault: string,
): string {
  if (!sellerCycle) return platformDefault;
  const match = KNOWN_PAYMENT_CYCLES.find((c) => c.toLowerCase() === sellerCycle.toLowerCase());
  return match ?? platformDefault;
}

export interface StaffOption {
  id: string;
  name: string;
  email: string;
}

/**
 * Step ① — the seller's own business details, editable in place.
 *
 * These were four read-only labels with a tick box beside each, so an exec could
 * "verify" a GSTIN that was blank and nothing could be corrected without leaving
 * the modal. They are inputs now, prefilled from the seller and saved with the
 * rest of the form.
 */
const PROFILE_FIELDS = [
  { key: "businessName", label: "Company Name", placeholder: "e.g. Trendy Threads" },
  { key: "phone", label: "Phone Number", placeholder: "e.g. 9825011223", kind: "phone" },
  { key: "email", label: "Email (login)", placeholder: "e.g. founder@trendy.in" },
  /**
   * Optional. Plenty of small sellers are below the GST registration threshold
   * and simply do not have one — requiring it would make them unonboardable.
   */
  {
    key: "gstin",
    label: "GSTIN Number",
    placeholder: "e.g. 24ABCDE1234F1Z5",
    kind: "gstin",
    optional: true,
  },
  /**
   * `docs` are the card images the seller uploaded for this field, each shown
   * behind its own eye icon. Named explicitly rather than by position — PAN has
   * a single image, and calling it "front" would be a lie.
   */
  {
    key: "pan",
    label: "PAN Card",
    placeholder: "e.g. ABCDE1234F",
    kind: "pan",
    docs: [{ column: "pan_front_url", side: "card" }],
  },
  {
    key: "aadhaarNumber",
    label: "Aadhaar Card",
    placeholder: "1234 5678 9012",
    kind: "aadhaar",
    docs: [
      { column: "aadhaar_front_url", side: "front" },
      { column: "aadhaar_back_url", side: "back" },
    ],
  },
  { key: "bankAccountName", label: "Bank A/c Holder", placeholder: "Name as per bank" },
  {
    key: "bankAccountNumber",
    label: "Bank A/c Number",
    placeholder: "e.g. 50100123456789",
    kind: "bankAccount",
  },
  { key: "bankIfsc", label: "Bank IFSC", placeholder: "e.g. HDFC0001234", kind: "ifsc" },
  /**
   * Optional, and usually already answered: verifying a GSTIN pulls the address
   * the GST portal holds, which prefills this. A seller without GST types it
   * themselves, and either way it should not block activation.
   */
  {
    key: "companyAddress",
    label: "Company Address",
    placeholder: "Street, city, state, pincode",
    full: true,
    optional: true,
  },
] as const;

/** The format rule for a field, when it has one. Free text has none. */
const kindOf = (f: (typeof PROFILE_FIELDS)[number]): IdentifierKind | null =>
  "kind" in f ? (f.kind as IdentifierKind) : null;

type ProfileKey = (typeof PROFILE_FIELDS)[number]["key"];
type ProfileState = Record<ProfileKey, string>;

const EMPTY_PROFILE: ProfileState = {
  businessName: "",
  phone: "",
  email: "",
  gstin: "",
  pan: "",
  aadhaarNumber: "",
  bankAccountName: "",
  bankAccountNumber: "",
  bankIfsc: "",
  companyAddress: "",
};

/**
 * The seller fields this modal reads. Both `GET /admin/merchants` (Sellers list)
 * and the KYC list return all of them, so either page can pass a row straight in.
 */
export interface OnboardSeller {
  id: string;
  business_name: string;
  email?: string | null;
  phone?: string | null;
  gstin?: string | null;
  pan?: string | null;
  aadhaar_number?: string | null;
  /** Uploaded by the seller in My Profile → KYC Documents; viewed behind the eye icon. */
  aadhaar_front_url?: string | null;
  aadhaar_back_url?: string | null;
  pan_front_url?: string | null;
  bank_account_name?: string | null;
  bank_account_number?: string | null;
  bank_ifsc?: string | null;
  company_address?: string | null;
  /** Pulled from the GST portal when the seller verified their GSTIN. */
  gst_address?: string | null;
  gst_verified?: boolean | null;
  payment_cycle?: string | null;
  billing_mode?: string | null;
  is_prime?: boolean | null;
  account_manager_id?: string | null;
  sales_manager_id?: string | null;
  kyc_status?: string | null;
}

export type OnboardMode = "approve" | "edit";

interface Props {
  mode: OnboardMode;
  isOpen: boolean;
  seller: OnboardSeller | null;
  staff: StaffOption[];
  /** Super Admin → Global Settings → default_payment_cycle. */
  platformCycle: string;
  onClose: () => void;
  /** Refresh the parent list after a successful save. */
  onSaved: () => void | Promise<void>;
  /** Approve mode only — hands over to the parent's reject modal. Omit to hide the button. */
  onReject?: () => void;
}

export function OnboardApproveModal({
  mode,
  isOpen,
  seller,
  staff,
  platformCycle,
  onClose,
  onSaved,
  onReject,
}: Props) {
  const [pendingAction, setPendingAction] = useState<"approve" | "hold" | "save" | null>(null);
  const [error, setError] = useState("");

  const [profile, setProfile] = useState<ProfileState>(EMPTY_PROFILE);
  /**
   * What ① looked like when the modal opened.
   *
   * Edit only sends the fields that actually changed. Sellers onboarded before
   * these formats were enforced have values that no longer validate — someone
   * opening the modal to change a courier rate should not be blocked by a GSTIN
   * they never touched, and re-sending it would just bounce off the API.
   */
  const [initialProfile, setInitialProfile] = useState<ProfileState>(EMPTY_PROFILE);
  /** Which uploaded KYC card is open in the viewer, or null. */
  const [viewingDoc, setViewingDoc] = useState<{ title: string; url: string } | null>(null);
  /** Lifted out of SellerWarehouses so the progress strip can show the step done. */
  const [warehouseCount, setWarehouseCount] = useState(0);
  const [paymentCycle, setPaymentCycle] = useState<string>("D2");
  const [billingMode, setBillingMode] = useState<string>("wallet");
  const [isPrime, setIsPrime] = useState<boolean>(false);
  const [accountManager, setAccountManager] = useState<string>("");
  const [salesManager, setSalesManager] = useState<string>("");
  const [rateDrafts, setRateDrafts] = useState<Record<string, CourierDraft>>({});
  /**
   * Global weight-slab filter for step ④. `SLAB_FILTER_ALL` keeps every slab;
   * a weight finalises just that one slab across all couriers.
   */
  const [slabFilter, setSlabFilter] = useState<string>(SLAB_FILTER_ALL);

  /**
   * Every field is seeded from the seller each time the modal opens, so Edit
   * always shows what is actually stored rather than the last seller viewed.
   * `CourierRateSetup` fills `rateDrafts` itself once it has fetched the rates.
   */
  useEffect(() => {
    if (!isOpen || !seller) return;
    const loaded: ProfileState = {
      businessName: seller.business_name || "",
      phone: seller.phone || "",
      email: seller.email || "",
      gstin: seller.gstin || "",
      pan: seller.pan || "",
      aadhaarNumber: maskIdentifier("aadhaar", seller.aadhaar_number || ""),
      bankAccountName: seller.bank_account_name || "",
      bankAccountNumber: seller.bank_account_number || "",
      bankIfsc: seller.bank_ifsc || "",
      // The GST portal's address stands in when the seller never typed one of
      // their own — verifying a GSTIN fetches it into `gst_address`, and the exec
      // would otherwise stare at a blank box for an address the platform already
      // has. Saving keeps whatever is showing, so accepting it is just Save.
      companyAddress: seller.company_address || seller.gst_address || "",
    };
    setProfile(loaded);
    setInitialProfile(loaded);
    setViewingDoc(null);
    setWarehouseCount(0);
    setRateDrafts({});
    setSlabFilter(SLAB_FILTER_ALL);
    setPaymentCycle(resolvePaymentCycle(seller.payment_cycle, platformCycle));
    setBillingMode(seller.billing_mode === "billing" ? "billing" : "wallet");
    setIsPrime(seller.is_prime === true);
    setAccountManager(seller.account_manager_id || "");
    setSalesManager(seller.sales_manager_id || "");
    setError("");
  }, [isOpen, seller, platformCycle]);

  const enabledCourierCount = Object.values(rateDrafts).filter(
    (d) => d.enabled && slabsFor(d, slabFilter).length > 0,
  ).length;
  /** False while any seller rate sits below its base-rate floor. */
  const ratesValid = areDraftsValid(rateDrafts, slabFilter);

  /**
   * Which details are still blank. Approving needs all four — a seller cannot go
   * live without a GSTIN, PAN, settlement account and address. Edit is not gated
   * on them: someone opening it to change a courier rate should not be blocked by
   * a field that was already empty, and the inputs are right there to fix.
   */
  // Optional fields are shown and saved, they just do not hold up activation.
  const isOptional = (f: (typeof PROFILE_FIELDS)[number]) => "optional" in f && f.optional;
  const missingDetails = PROFILE_FIELDS.filter(
    (f) => !isOptional(f) && !profile[f.key].trim(),
  ).map((f) => f.label);
  const detailsComplete = missingDetails.length === 0;

  /**
   * Format errors per field, from the same table the API validates against — so
   * a value the exec can type is a value the API will accept. Blank is not an
   * error here; that is what `missingDetails` covers.
   */
  const fieldErrors: Partial<Record<ProfileKey, string>> = {};
  for (const f of PROFILE_FIELDS) {
    const kind = kindOf(f);
    const err = kind ? identifierError(kind, profile[f.key]) : null;
    if (err) fieldErrors[f.key] = err;
  }
  if (profile.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(profile.email.trim())) {
    fieldErrors.email = "Enter a valid email address";
  }

  /** Fields the exec actually touched — the only ones Edit sends. */
  const changedKeys = (Object.keys(profile) as ProfileKey[]).filter(
    (k) => profile[k] !== initialProfile[k],
  );

  /**
   * Approve checks every field: activation is the quality gate, and a seller
   * cannot go live on a malformed GSTIN. Edit only checks what was edited, so
   * pre-existing bad data is flagged in red but never traps the exec.
   */
  const blockingErrors =
    mode === "approve"
      ? Object.keys(fieldErrors)
      : changedKeys.filter((k) => fieldErrors[k]);
  const formatsValid = blockingErrors.length === 0;

  /** Advisory only — see gstinPanMismatch. Never blocks a save. */
  const panMismatch = gstinPanMismatch(profile.gstin, profile.pan);

  /**
   * Warehouses are not part of the gate. Only the seller can add one, so
   * blocking approval on it would leave an exec with nothing they could do —
   * the step still shows red in the strip and warns in ②, which is the honest
   * signal without being a dead end.
   */
  const canSave =
    enabledCourierCount > 0 && ratesValid && formatsValid && (mode === "edit" || detailsComplete);

  /** The rates + access payload both modes save. */
  async function saveRates(sellerId: string) {
    await api.post(`/admin/seller-rates/${sellerId}`, buildSellerRatesPayload(rateDrafts, slabFilter));
  }

  /**
   * Seller details + commercial terms. Sent by every action, including Hold —
   * a correction typed into ① must survive being put back into review.
   */
  function savePayload() {
    /** Each ① field in the one shape the API stores. */
    const value: Record<ProfileKey, string | null> = {
      businessName: profile.businessName.trim() || null,
      phone: canonicalIdentifier("phone", profile.phone) || null,
      email: profile.email.trim() || null,
      gstin: canonicalIdentifier("gstin", profile.gstin) || null,
      pan: canonicalIdentifier("pan", profile.pan) || null,
      // Sent as bare digits; the input groups them only for reading.
      aadhaarNumber: canonicalIdentifier("aadhaar", profile.aadhaarNumber) || null,
      bankAccountName: profile.bankAccountName.trim() || null,
      bankAccountNumber: canonicalIdentifier("bankAccount", profile.bankAccountNumber) || null,
      bankIfsc: canonicalIdentifier("ifsc", profile.bankIfsc) || null,
      companyAddress: profile.companyAddress.trim() || null,
    };

    /**
     * Approve writes the whole of ① — that is the moment the account's details
     * are committed. Edit sends only what changed: the API treats an omitted
     * field as "leave it alone", so an untouched legacy value that no longer
     * validates cannot fail a save it has nothing to do with.
     */
    const details =
      mode === "approve" ? value : Object.fromEntries(changedKeys.map((k) => [k, value[k]]));

    return {
      ...details,
      paymentCycle,
      billingMode,
      isPrime,
      accountManagerId: accountManager || null,
      salesManagerId: salesManager || null,
    };
  }

  async function run(action: "approve" | "hold" | "save", work: (sellerId: string) => Promise<void>) {
    if (!seller || pendingAction) return;
    setPendingAction(action);
    setError("");
    try {
      await work(seller.id);
      await onSaved();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setPendingAction(null);
    }
  }

  const handleApprove = () =>
    run("approve", async (id) => {
      // Rates first — the API validates them against the base-rate floor, so a
      // rejected rate must not leave behind a verified seller.
      await saveRates(id);
      await api.patch(`/admin/merchants/${id}/kyc`, {
        kycStatus: "verified",
        ...savePayload(),
      });
    });

  /**
   * "Hold" keeps the application in review — kyc_status has no 'hold' value,
   * so it maps to 'submitted' and the terms entered so far are saved.
   */
  const handleHold = () =>
    run("hold", async (id) => {
      await api.patch(`/admin/merchants/${id}/kyc`, {
        kycStatus: "submitted",
        ...savePayload(),
      });
    });

  /** Edit mode — rates + terms only. The KYC verdict and `users.status` are left alone. */
  const handleSave = () =>
    run("save", async (id) => {
      await saveRates(id);
      await api.patch(`/admin/merchants/${id}/terms`, savePayload());
    });

  const busy = pendingAction !== null;
  const isEdit = mode === "edit";

  return (
    <>
    <Modal
      title=""
      isOpen={isOpen}
      onClose={onClose}
      width="600px"
      bodyClassName="p-0"
      customHeader={
        <div className="bg-gradient-to-br from-[#5C7347] to-[#4A5F37] px-[24px] py-[18px] flex items-center gap-[12px] text-[#fff8ec] shrink-0">
          <span className="w-[38px] h-[38px] rounded-[10px] flex items-center justify-center text-[13px] font-semibold font-mono-nb bg-white/20">
            {seller?.business_name?.substring(0, 2).toUpperCase()}
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-[16px] font-bold truncate">
              {isEdit ? "Edit Onboarding" : "Onboard & Approve"} — {seller?.business_name}
            </div>
            <div className="text-[12px] opacity-80 mt-[2px]">
              {isEdit
                ? "Change this seller's details, terms, couriers and rates"
                : "Complete every mandatory step before the merchant can go live"}
            </div>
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

          <span
            onClick={onClose}
            className="cursor-pointer text-[16px] opacity-85 hover:opacity-100 shrink-0"
          >
            ✕
          </span>
        </div>
      }
      footer={
        isEdit ? (
          <>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="border border-[#E2D4B8] bg-white text-[#6B7556] rounded-[9px] px-[18px] py-[11px] text-[13px] font-semibold cursor-pointer hover:border-[#D8CBAE] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!canSave || busy}
              title={
                enabledCourierCount === 0
                  ? "Enable at least one courier with rates"
                  : !ratesValid
                    ? "A seller rate is below its base rate — fix the red fields"
                    : "Save this seller's terms, couriers and rates"
              }
              className={`rounded-[9px] px-[20px] py-[11px] text-[13px] font-semibold transition-colors ${
                canSave && !busy
                  ? "bg-[#546b41] text-white cursor-pointer hover:bg-[#4a5f37]"
                  : "bg-[#e9e2d1] text-[#b5af9f] cursor-not-allowed"
              }`}
            >
              {pendingAction === "save"
                ? "Saving…"
                : !ratesValid
                  ? "Fix rates below base rate"
                  : "Save Changes"}
            </button>
          </>
        ) : (
          <div className="flex gap-[10px] items-center w-full">
            {onReject && (
              <button
                type="button"
                onClick={onReject}
                disabled={busy}
                className="border border-[#e3c3b1] bg-white text-[#b4623f] rounded-[9px] px-[16px] py-[12px] text-[13px] font-semibold cursor-pointer hover:bg-[#f6ece4] text-center w-[80px] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Reject
              </button>
            )}
            <button
              type="button"
              onClick={handleHold}
              disabled={busy}
              title="Keep in review and save the terms entered so far"
              className="border border-[#e6d6a8] bg-white text-[#a9842e] rounded-[9px] px-[16px] py-[12px] text-[13px] font-semibold cursor-pointer hover:bg-[#f7efda] text-center w-[80px] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pendingAction === "hold" ? "…" : "Hold"}
            </button>
            <button
              type="button"
              onClick={handleApprove}
              disabled={!canSave || busy}
              title={
                !detailsComplete
                  ? `Fill in ${missingDetails.join(", ")} first`
                  : !formatsValid
                    ? fieldErrors[blockingErrors[0] as ProfileKey]
                    : enabledCourierCount === 0
                      ? "Enable at least one courier with rates"
                      : !ratesValid
                        ? "A seller rate is below its base rate — fix the red fields"
                        : warehouseCount === 0
                          ? "Activate — note the seller still has no pickup warehouse"
                          : "Activate this seller"
              }
              className={`flex-1 text-center rounded-[9px] px-[16px] py-[12px] text-[13px] font-semibold transition-colors ${
                canSave && !busy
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
        )
      }
    >
      {/* progress checklist strip */}
      <div className="flex gap-[6px] px-[24px] py-[14px] border-b border-[#EADFC8] shrink-0 bg-[#FAF4E6] overflow-x-auto">
        {["Details", "Warehouse", "Cycle", "Billing", "Courier & Rate"].map((step, i) => {
          let done = false;
          if (step === "Details") done = detailsComplete && formatsValid;
          if (step === "Warehouse") done = warehouseCount > 0;
          if (step === "Cycle") done = !!paymentCycle;
          if (step === "Billing") done = !!billingMode;
          if (step === "Courier & Rate") done = enabledCourierCount > 0;

          return (
            <div
              key={i}
              className={`flex items-center gap-[6px] px-[10px] py-[4px] rounded-[8px] text-[11px] font-semibold whitespace-nowrap transition-colors border ${done ? "bg-[#546B41] text-white border-[#546B41]" : "bg-white text-[#8A9270] border-[#EADFC8]"}`}
            >
              <span>{done ? "✓" : i + 1}</span>
              {step}
            </div>
          );
        })}
      </div>

      <div className="px-[24px] py-[20px]">
        {error && (
          <div className="mb-[16px] rounded-[8px] bg-[#F1E2D8] border border-[#DDBBA8] px-[12px] py-[9px] text-[12.5px] font-medium text-[#B4623F]">
            ⚠ {error}
          </div>
        )}

        {/* ① Seller details */}
        <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mb-[4px]">
          ① Seller Details
        </div>
        <div className="text-[11.5px] text-[#8a9270] mb-[10px]">
          Prefilled from the seller&apos;s account. Correct anything wrong or missing here — it saves
          with the rest of this form.
          {!isEdit && " Fields marked * are required to activate; GSTIN and address are not."}
        </div>
        <div className="grid grid-cols-2 gap-[10px]">
          {PROFILE_FIELDS.map((f) => {
            const value = profile[f.key];
            const kind = kindOf(f);
            const blank = !value.trim();
            /** Only nag about a blank field where it actually blocks the action. */
            const flagged = blank && !isEdit && !isOptional(f);
            const formatError = fieldErrors[f.key];
            /** Red and blocking, or amber and advisory — see blockingErrors. */
            const blocks = blockingErrors.includes(f.key);
            const invalid = flagged || blocks;
            /** Cards the seller uploaded for this field, if any reached the server. */
            const docs = ("docs" in f ? f.docs : [])
              .map((d) => ({
                column: d.column,
                url: (seller?.[d.column as keyof OnboardSeller] as string | null) || "",
                side: d.side,
                title: `${f.label} — ${d.side}`,
              }))
              .filter((d) => !!d.url);

            const inputClass = `w-full bg-white border rounded-[8px] px-[12px] py-[8px] text-[13px] text-[#2f3a22] outline-none transition-colors ${
              invalid
                ? "border-[#b4623f] bg-[#fdf3ef] focus:border-[#b4623f]"
                : "border-[#E2D4B8] focus:border-[#546B41]"
            }`;

            return (
              <div key={f.key} className={"full" in f && f.full ? "col-span-2" : undefined}>
                <div className="text-[11.5px] text-[#8a9270] mb-[5px]">
                  {f.label}
                  {!isEdit && !isOptional(f) && <span className="text-[#b4623f] ml-[3px]">*</span>}
                  {isOptional(f) && (
                    <span className="text-[#a59a7e] ml-[4px]">(optional)</span>
                  )}
                </div>

                <div className="flex items-center gap-[6px]">
                  {f.key === "companyAddress" ? (
                    <textarea
                      rows={2}
                      value={value}
                      placeholder={f.placeholder}
                      onChange={(e) => setProfile((p) => ({ ...p, [f.key]: e.target.value }))}
                      className={`${inputClass} resize-y`}
                    />
                  ) : (
                    <input
                      type={f.key === "email" ? "email" : "text"}
                      value={value}
                      placeholder={f.placeholder}
                      maxLength={kind ? IDENTIFIER_RULES[kind].maxLength : undefined}
                      onChange={(e) =>
                        setProfile((p) => ({
                          ...p,
                          // The mask keeps the field in the one shape the API
                          // accepts, so an exec cannot type something the save
                          // will bounce.
                          [f.key]: kind ? maskIdentifier(kind, e.target.value) : e.target.value,
                        }))
                      }
                      className={`${inputClass} ${kind ? "font-mono-nb" : ""}`}
                    />
                  )}

                  {/* Eye icon — opens the card the seller uploaded for this field. */}
                  {docs.map((d) => (
                    <button
                      key={d.column}
                      type="button"
                      onClick={() => setViewingDoc({ title: d.title, url: d.url })}
                      title={`View ${d.title}`}
                      className="shrink-0 h-[34px] rounded-[8px] border border-[#cbd7b5] bg-[#edf0e4] text-[#546b41] text-[12px] font-semibold px-[8px] cursor-pointer hover:bg-[#e0e7ce] transition-colors flex items-center gap-[4px]"
                    >
                      <span className="text-[13px]">◉</span>
                      {docs.length > 1 && <span className="text-[10px]">{d.side}</span>}
                    </button>
                  ))}
                </div>

                {formatError && (
                  <div
                    className={`text-[10.5px] mt-[4px] ${blocks ? "text-[#b4623f]" : "text-[#a9842e]"}`}
                  >
                    {formatError}
                    {!blocks && " — stored before this format was enforced. Fix it here, or leave it and it stays as-is."}
                  </div>
                )}
                {f.key === "pan" && !formatError && panMismatch && (
                  <div className="text-[10.5px] text-[#a9842e] mt-[4px]">
                    This PAN does not match the one inside the GSTIN — check both belong to the same
                    business.
                  </div>
                )}
                {"docs" in f && docs.length === 0 && (
                  <div className="text-[10.5px] text-[#a59a7e] mt-[4px]">
                    No card uploaded — the seller adds it from My Profile.
                  </div>
                )}
                {f.key === "email" && value.trim().toLowerCase() !== (seller?.email || "").toLowerCase() && (
                  <div className="text-[10.5px] text-[#a9842e] mt-[4px]">
                    This is the seller&apos;s login — they will sign in with the new address.
                  </div>
                )}
                {f.key === "companyAddress" &&
                  !seller?.company_address &&
                  !!seller?.gst_address &&
                  value.trim() === (seller?.gst_address || "").trim() && (
                    <div className="text-[10.5px] text-[#8a9270] mt-[4px]">
                      From the GST portal{seller?.gst_verified ? " (verified)" : ""} — save to keep
                      it, or type a different address.
                    </div>
                  )}
                {f.key === "gstin" && value.trim() !== (seller?.gstin || "") && (
                  <div className="text-[10.5px] text-[#a9842e] mt-[4px]">
                    Changing the GSTIN clears its verification — the seller re-verifies from My
                    Profile.
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* ② Pickup warehouses */}
        <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mt-[22px] mb-[4px]">
          ② Pickup Warehouses
        </div>
        <div className="text-[11.5px] text-[#8a9270] mb-[10px]">
          What the seller added in My Profile. You can correct any field on one — adding and
          removing a pickup address stays with the seller.
        </div>
        <SellerWarehouses
          sellerId={isOpen ? (seller?.id ?? null) : null}
          onCountChange={setWarehouseCount}
        />

        {/* ② Payment cycle */}
        <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mt-[22px] mb-[4px]">
          ③ Payment / Settlement Cycle
        </div>
        <div className="text-[11.5px] text-[#8a9270] mb-[10px]">
          {seller?.payment_cycle ? (
            <>This seller already has their own cycle. Changing it saves against this seller only.</>
          ) : (
            <>
              Pre-selected from the platform default (Super Admin → Global Settings). Whatever is
              selected here is what gets saved on this seller when you save — pick a different one if
              this seller has asked for it.
            </>
          )}
        </div>
        <div className="flex gap-[8px] flex-wrap">
          {PAYMENT_CYCLES.map((c) => {
            const active = paymentCycle === c.id;
            const isPlatformDefault = c.id === platformCycle;
            return (
              <div
                key={c.id}
                onClick={() => setPaymentCycle(c.id)}
                title={isPlatformDefault ? "Platform default" : `Set ${c.label} for this seller`}
                className={`flex items-center gap-[6px] px-[14px] py-[8px] rounded-[8px] text-[13px] font-semibold cursor-pointer border transition-colors ${active ? "bg-[#546b41] text-white border-[#546b41]" : "bg-[#faf4e6] text-[#6b7556] border-[#eadfc8] hover:bg-[#f2e6c4]"}`}
              >
                {c.label}
                {isPlatformDefault && (
                  <span
                    className={`text-[9px] font-bold uppercase tracking-wider ${active ? "text-white/70" : "text-[#a59a7e]"}`}
                  >
                    default
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* ③ Billing system */}
        <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mt-[22px] mb-[4px]">
          ④ Billing System
        </div>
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
                    <span
                      className={`text-[13px] font-semibold ${active ? "text-[#2f3a22]" : "text-[#6b7556]"}`}
                    >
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

        {/* ④ Courier access & seller rate */}
        <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mt-[22px] mb-[4px]">
          ⑤ Courier Access &amp; Seller Rate
        </div>
        <div className="text-[11.5px] text-[#8a9270] mb-[10px]">
          Rates prefill from this seller&apos;s own rate if one is set, otherwise the Global Rate. You
          can raise them, never below the Base Rate — check{" "}
          <span className="font-semibold text-[#546b41]">Base Rate</span> in the sidebar for the
          floor. COD charges are set by Super Admin.
        </div>
        <CourierRateSetup
          sellerId={isOpen ? (seller?.id ?? null) : null}
          drafts={rateDrafts}
          onDraftsChange={setRateDrafts}
          slabFilter={slabFilter}
          onSlabFilterChange={setSlabFilter}
        />

        {/* ⑤ Assign managers */}
        <div className="text-[12px] text-[#546b41] uppercase tracking-[.5px] font-bold mt-[22px] mb-[10px]">
          ⑥ Assign Managers{" "}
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
    </Modal>

    {/*
      KYC card viewer. The image is fetched with the admin's token and shown from
      an object URL — there is no public link to this document, and opening it is
      recorded against the admin in document_access_log.
    */}
    <Modal
      isOpen={!!viewingDoc}
      onClose={() => setViewingDoc(null)}
      title={viewingDoc?.title ?? ""}
      subtitle="Uploaded by the seller"
      width="620px"
      footer={
        <>
          <button
            type="button"
            onClick={() => viewingDoc && openAuthedFile(viewingDoc.url)}
            className="border border-[#E2D4B8] bg-white text-[#6B7556] rounded-[8px] px-[16px] py-[9px] text-[12.5px] font-semibold cursor-pointer hover:border-[#D8CBAE] transition-colors"
          >
            Open in new tab
          </button>
          <button
            type="button"
            onClick={() => setViewingDoc(null)}
            className="bg-[#546b41] text-white rounded-[8px] px-[18px] py-[9px] text-[12.5px] font-semibold cursor-pointer hover:bg-[#4a5f37] transition-colors"
          >
            Close
          </button>
        </>
      }
    >
      {viewingDoc && <DocumentPreview title={viewingDoc.title} storedPath={viewingDoc.url} />}
    </Modal>
    </>
  );
}

/**
 * Renders a stored document. Kept separate so the hook that fetches it runs per
 * open rather than for every field in the form.
 */
function DocumentPreview({ title, storedPath }: { title: string; storedPath: string }) {
  const url = useAuthedFile(storedPath);

  if (!url) {
    return (
      <div className="flex items-center justify-center gap-2 h-[220px] rounded-[8px] border border-[#E2D4B8] bg-[#FAF4E6] text-[12.5px] text-[#8A9270]">
        <div className="w-4 h-4 rounded-full border-2 border-[#546B41]/25 border-t-[#546B41] animate-spin" />
        Loading document…
      </div>
    );
  }

  /* eslint-disable-next-line @next/next/no-img-element */
  return (
    <img
      src={url}
      alt={title}
      className="w-full max-h-[62vh] object-contain rounded-[8px] border border-[#E2D4B8] bg-[#FAF4E6]"
    />
  );
}
