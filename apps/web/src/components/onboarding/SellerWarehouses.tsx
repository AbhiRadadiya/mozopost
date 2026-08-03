"use client";

/**
 * Onboard & Approve → ② Pickup Warehouses.
 *
 * Shows the pickup addresses the seller added from My Profile, and lets a sales
 * exec correct any field on them — a wrong pincode or a missing contact number
 * stalls the pickup, and the exec is the one on the call.
 *
 * Deliberately edit-only. Creating and removing a pickup address stays with the
 * seller: a warehouse the platform invented is one the seller never agreed to
 * ship from, and deleting one changes where their live orders get collected.
 *
 * Saves on its own endpoint rather than waiting for the modal's Save, because a
 * warehouse is its own row — holding it in draft state would lose the edit if
 * the exec closed the modal to check something.
 */

import { useCallback, useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";

export interface Warehouse {
  id: string;
  name: string;
  contact_name: string | null;
  contact_phone: string | null;
  address_line1: string;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
}

interface FormState {
  name: string;
  contactName: string;
  contactPhone: string;
  addressLine1: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

const toForm = (w: Warehouse): FormState => ({
  name: w.name,
  contactName: w.contact_name || "",
  contactPhone: w.contact_phone || "",
  addressLine1: w.address_line1,
  city: w.city,
  state: w.state,
  pincode: w.pincode,
  isDefault: w.is_default,
});

const FORM_FIELDS = [
  { key: "name", label: "Warehouse name", placeholder: "e.g. Main Godown", full: true },
  { key: "contactName", label: "Contact person", placeholder: "e.g. Rahul Desai", full: false },
  { key: "contactPhone", label: "Contact phone", placeholder: "e.g. 9825011223", full: false },
  { key: "addressLine1", label: "Address", placeholder: "Street / building", full: true },
  { key: "city", label: "City", placeholder: "e.g. Surat", full: false },
  { key: "state", label: "State", placeholder: "e.g. Gujarat", full: false },
  { key: "pincode", label: "Pincode", placeholder: "6 digits", full: false },
] as const;

interface Props {
  sellerId: string | null;
  /** Lets the parent light up its progress step without re-fetching. */
  onCountChange?: (count: number) => void;
}

export function SellerWarehouses({ sellerId, onCountChange }: Props) {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  /** Id of the warehouse being edited, or null when the list is just showing. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);

  const load = useCallback(
    async (id: string) => {
      setLoading(true);
      setError("");
      try {
        const { data } = await api.get(`/admin/merchants/${id}/warehouses`);
        const list: Warehouse[] = data.warehouses || [];
        setWarehouses(list);
        onCountChange?.(list.length);
      } catch (err) {
        setError(apiErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [onCountChange],
  );

  useEffect(() => {
    if (!sellerId) {
      setWarehouses([]);
      setEditingId(null);
      setForm(null);
      return;
    }
    load(sellerId);
  }, [sellerId, load]);

  function openEdit(w: Warehouse) {
    setForm(toForm(w));
    setEditingId(w.id);
    setError("");
  }

  function cancel() {
    setEditingId(null);
    setForm(null);
  }

  async function submit() {
    if (!sellerId || !form || !editingId || saving) return;
    setSaving(true);
    setError("");
    try {
      await api.patch(`/admin/merchants/${sellerId}/warehouses/${editingId}`, {
        name: form.name,
        contactName: form.contactName || null,
        contactPhone: form.contactPhone || null,
        addressLine1: form.addressLine1,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
        isDefault: form.isDefault,
      });
      cancel();
      await load(sellerId);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const badPin = !!form && form.pincode.trim() !== "" && !/^\d{6}$/.test(form.pincode.trim());
  const formValid =
    !!form &&
    !!form.name.trim() &&
    !!form.addressLine1.trim() &&
    !!form.city.trim() &&
    !!form.state.trim() &&
    /^\d{6}$/.test(form.pincode.trim());

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-4 text-[12.5px] text-[#8A9270]">
        <div className="w-4 h-4 rounded-full border-2 border-[#546B41]/25 border-t-[#546B41] animate-spin" />
        Loading warehouses…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[10px]">
      {error && (
        <div className="rounded-[8px] bg-[#F1E2D8] border border-[#DDBBA8] px-[12px] py-[9px] text-[12.5px] font-medium text-[#B4623F]">
          ⚠ {error}
        </div>
      )}

      {warehouses.length === 0 && (
        <div className="rounded-[10px] bg-[#FFFBEB] border border-[#F3E1C8] px-[13px] py-[11px] text-[12px] text-[#a9842e]">
          The seller has not added a pickup warehouse yet. They add it from My Profile → Warehouse
          Addresses — until then they cannot book a shipment.
        </div>
      )}

      {warehouses.map((w) =>
        editingId === w.id && form ? (
          <div
            key={w.id}
            className="bg-[#faf4e6] border border-[#546b41] rounded-[11px] p-[13px] flex flex-col gap-[10px]"
          >
            <div className="text-[11px] font-bold text-[#546b41] uppercase tracking-wider">
              Editing “{w.name}”
            </div>

            <div className="grid grid-cols-2 gap-[10px]">
              {FORM_FIELDS.map((f) => {
                const flagged = f.key === "pincode" && badPin;
                return (
                  <div key={f.key} className={f.full ? "col-span-2" : undefined}>
                    <div className="text-[11.5px] text-[#8a9270] mb-[5px]">{f.label}</div>
                    <input
                      type="text"
                      value={form[f.key]}
                      placeholder={f.placeholder}
                      onChange={(e) =>
                        setForm((p) => (p ? { ...p, [f.key]: e.target.value } : p))
                      }
                      className={`w-full bg-white border rounded-[8px] px-[12px] py-[8px] text-[13px] text-[#2f3a22] outline-none transition-colors ${
                        flagged
                          ? "border-[#b4623f] bg-[#fdf3ef] focus:border-[#b4623f]"
                          : "border-[#E2D4B8] focus:border-[#546B41]"
                      }`}
                    />
                    {flagged && (
                      <div className="text-[10.5px] text-[#b4623f] mt-[4px]">
                        Pincode must be exactly 6 digits
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div
              onClick={() => setForm((p) => (p ? { ...p, isDefault: !p.isDefault } : p))}
              className="flex items-center gap-[9px] cursor-pointer select-none w-fit"
            >
              <span
                className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center text-[11px] font-bold transition-colors ${
                  form.isDefault
                    ? "bg-[#546b41] border-[#546b41] text-white"
                    : "bg-white border-[#d8cbae] text-transparent"
                }`}
              >
                ✓
              </span>
              <span className="text-[12px] text-[#6b7556]">
                Default pickup — used when an order names no warehouse
              </span>
            </div>

            <div className="flex gap-[8px] justify-end">
              <button
                type="button"
                onClick={cancel}
                disabled={saving}
                className="border border-[#E2D4B8] bg-white text-[#6B7556] rounded-[8px] px-[14px] py-[8px] text-[12.5px] font-semibold cursor-pointer hover:border-[#D8CBAE] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={!formValid || saving}
                className={`rounded-[8px] px-[16px] py-[8px] text-[12.5px] font-semibold transition-colors ${
                  formValid && !saving
                    ? "bg-[#546b41] text-white cursor-pointer hover:bg-[#4a5f37]"
                    : "bg-[#e9e2d1] text-[#b5af9f] cursor-not-allowed"
                }`}
              >
                {saving ? "Saving…" : "Save warehouse"}
              </button>
            </div>
          </div>
        ) : (
          <div
            key={w.id}
            className="flex items-start gap-[11px] bg-white border border-[#E2D4B8] rounded-[10px] px-[13px] py-[11px]"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-[7px]">
                <span className="text-[13px] font-semibold text-[#2f3a22] truncate">{w.name}</span>
                {w.is_default && (
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[#546b41] bg-[#EDF0E4] border border-[#CBD7B5] rounded-[5px] px-[5px] py-[2px] shrink-0">
                    default
                  </span>
                )}
              </div>
              <div className="text-[11.5px] text-[#8a9270] mt-[3px] leading-snug">
                {w.address_line1}, {w.city}, {w.state} — {w.pincode}
              </div>
              {(w.contact_name || w.contact_phone) && (
                <div className="text-[11px] text-[#a59a7e] mt-[2px] font-mono-nb">
                  {[w.contact_name, w.contact_phone].filter(Boolean).join(" · ")}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => openEdit(w)}
              disabled={editingId !== null}
              className="shrink-0 text-[11px] font-semibold text-[#546b41] border border-[#cbd7b5] bg-[#edf0e4] rounded-md px-2 py-1 hover:bg-[#e0e7ce] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Edit
            </button>
          </div>
        ),
      )}
    </div>
  );
}
