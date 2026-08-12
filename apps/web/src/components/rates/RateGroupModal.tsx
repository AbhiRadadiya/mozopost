"use client";

/**
 * Add / Edit a courier's rates (Super Admin only).
 *
 * One submit writes N rows — one per weight slab. `+ Add More` appends a slab
 * row; the first row is always present. Courier list comes from /couriers.
 * On the Global Rate tier the API additionally rejects any rate that falls
 * below the configured Base Rate.
 */

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { CourierOption, CourierRateGroup, RateTier, TIER_LABEL, num } from "./types";

interface SlabDraft {
  weightSlabKg: string;
  fwdRate: string;
  addlRate: string;
}

export interface RateGroupPayload {
  courierId: string;
  codChargeFixed: number;
  codChargePct: number;
  slabs: { weightSlabKg: number; fwdRate: number; addlRate: number }[];
}

const emptySlab = (): SlabDraft => ({ weightSlabKg: "", fwdRate: "", addlRate: "" });

interface RateGroupModalProps {
  open: boolean;
  tier: RateTier;
  couriers: CourierOption[];
  /** null → create mode; a group → edit mode (courier locked). */
  editing: CourierRateGroup | null;
  /** Courier ids that already have rates in this tier (hidden in create mode). */
  usedCourierIds?: string[];
  submitting?: boolean;
  onClose: () => void;
  onSubmit: (payload: RateGroupPayload) => void;
}

export function RateGroupModal({
  open,
  tier,
  couriers,
  editing,
  usedCourierIds = [],
  submitting = false,
  onClose,
  onSubmit,
}: RateGroupModalProps) {
  const [courierId, setCourierId] = useState("");
  const [codFixed, setCodFixed] = useState("0");
  const [codPct, setCodPct] = useState("0");
  const [slabs, setSlabs] = useState<SlabDraft[]>([emptySlab()]);
  const [formError, setFormError] = useState("");

  // Reset / prefill whenever the modal opens.
  useEffect(() => {
    if (!open) return;
    setFormError("");

    if (editing) {
      setCourierId(editing.courier_id);
      setCodFixed(num(editing.cod_charge_fixed).toString());
      setCodPct(num(editing.cod_charge_pct).toString());
      setSlabs(
        editing.slabs.length
          ? editing.slabs.map((s) => ({
              weightSlabKg: num(s.weight_slab_kg).toString(),
              fwdRate: num(s.fwd_rate).toString(),
              addlRate: num(s.addl_rate).toString(),
            }))
          : [emptySlab()],
      );
      return;
    }

    setCourierId("");
    setCodFixed("0");
    setCodPct("0");
    setSlabs([emptySlab()]);
  }, [open, editing]);

  const availableCouriers = editing
    ? couriers.filter((c) => c.id === editing.courier_id)
    : couriers.filter((c) => !usedCourierIds.includes(c.id));

  function patchSlab(index: number, patch: Partial<SlabDraft>) {
    setSlabs((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }

  function addSlab() {
    setSlabs((prev) => [...prev, emptySlab()]);
  }

  function removeSlab(index: number) {
    setSlabs((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== index)));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");

    if (!courierId) {
      setFormError("Please select a courier.");
      return;
    }

    const parsed = slabs.map((s) => ({
      weightSlabKg: num(s.weightSlabKg),
      fwdRate: num(s.fwdRate),
      addlRate: num(s.addlRate),
    }));

    if (parsed.some((s) => s.weightSlabKg <= 0)) {
      setFormError("Every weight slab must be greater than 0 kg.");
      return;
    }
    const weights = parsed.map((s) => s.weightSlabKg);
    if (new Set(weights).size !== weights.length) {
      setFormError("Two slabs have the same weight — each slab must be unique.");
      return;
    }
    if (parsed.some((s) => s.fwdRate < 0 || s.addlRate < 0)) {
      setFormError("Rates cannot be negative.");
      return;
    }
    /**
     * The additional rate prices every half kilogram above the heaviest slab.
     * Left at zero, an overweight parcel is carried for the heaviest slab's
     * price no matter how heavy it gets, and nothing in any report looks wrong.
     */
    if (parsed.some((s) => !(s.addlRate > 0))) {
      setFormError(
        "Additional rate must be greater than 0 — it prices every extra 0.5 kg above the heaviest slab.",
      );
      return;
    }

    onSubmit({
      courierId,
      codChargeFixed: num(codFixed),
      codChargePct: num(codPct),
      slabs: parsed.sort((a, b) => a.weightSlabKg - b.weightSlabKg),
    });
  }

  const label = TIER_LABEL[tier];

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      width="620px"
      title={editing ? `Edit ${label}` : `Add ${label}`}
      subtitle={
        editing
          ? `${editing.courier_name} · ${editing.slabs.length} weight slab(s)`
          : "Pick a courier, then add one row per weight slab"
      }
      footer={
        <div className="flex gap-3 w-full">
          <button
            type="submit"
            form="rate-group-form"
            disabled={submitting}
            className="flex-1 py-2.5 bg-[#546B41] text-white text-sm font-semibold rounded-xl hover:bg-[#3F5131] transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting && (
              <div className="w-4 h-4 rounded-full border-2 border-white/25 border-t-white animate-spin" />
            )}
            {editing ? "Save changes" : "Add rate"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2.5 bg-white border border-[#E2D4B8] text-[#6B7556] text-sm font-semibold rounded-xl hover:bg-[#FAF4E6] transition-colors disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      }
    >
      <form id="rate-group-form" onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-lg bg-[#F1E2D8] border border-[#DDBBA8] px-3 py-2 text-[12.5px] font-medium text-[#B4623F]">
            ⚠ {formError}
          </div>
        )}

        {/* Courier */}
        <div>
          <label className="block text-[11px] font-semibold text-[#8A9270] uppercase tracking-wider mb-1.5">
            Courier <span className="text-[#B4623F]">*</span>
          </label>
          {editing ? (
            <div className="bg-[#FAF4E6] border border-[#E2D4B8] rounded-lg px-3 py-2 text-sm text-[#6B7556] font-medium font-mono-nb">
              {editing.courier_name}
            </div>
          ) : (
            <select
              required
              value={courierId}
              onChange={(e) => setCourierId(e.target.value)}
              className="w-full bg-[#FAF4E6] border border-[#E2D4B8] rounded-lg px-3 py-2 text-sm text-[#2F3A22] outline-none focus:border-[#546B41] font-medium cursor-pointer"
            >
              <option value="">Select courier…</option>
              {availableCouriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {!editing && availableCouriers.length === 0 && (
            <div className="mt-1.5 text-[11.5px] text-[#A9842E]">
              Every active courier already has {label.toLowerCase()}s — use Edit instead.
            </div>
          )}
        </div>

        {/* Weight slabs */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[11px] font-semibold text-[#8A9270] uppercase tracking-wider">
              Weight Slabs <span className="text-[#B4623F]">*</span>
            </label>
            <button
              type="button"
              onClick={addSlab}
              className="text-[11.5px] font-semibold text-[#546B41] border border-[#CBD7B5] bg-[#EDF0E4] rounded-md px-2.5 py-1 hover:bg-[#E0E7CE] transition-colors cursor-pointer"
            >
              + Add More
            </button>
          </div>

          <div className="border border-[#E2D4B8] rounded-xl overflow-hidden">
            <div className="grid grid-cols-[1fr_1fr_1fr_34px] gap-2 bg-[#FAF4E6] border-b border-[#EADFC8] px-3 py-2 text-[10px] font-bold text-[#8A9270] uppercase tracking-wider">
              <span>Weight (kg)</span>
              <span>FWD Rate ₹</span>
              <span>Add. ₹ / 0.50 kg</span>
              <span />
            </div>
            <div className="divide-y divide-[#F0E8D6]">
              {slabs.map((slab, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_1fr_34px] gap-2 px-3 py-2 items-center">
                  <input
                    type="number"
                    required
                    min="0.001"
                    step="0.001"
                    placeholder="1.00"
                    value={slab.weightSlabKg}
                    onChange={(e) => patchSlab(i, { weightSlabKg: e.target.value })}
                    className="w-full bg-white border border-[#E2D4B8] rounded-lg px-2.5 py-1.5 text-[13px] text-[#2F3A22] font-mono-nb outline-none focus:border-[#546B41]"
                  />
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    placeholder="70.00"
                    value={slab.fwdRate}
                    onChange={(e) => patchSlab(i, { fwdRate: e.target.value })}
                    className="w-full bg-white border border-[#E2D4B8] rounded-lg px-2.5 py-1.5 text-[13px] text-[#2F3A22] font-mono-nb outline-none focus:border-[#546B41]"
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    placeholder="35.00"
                    title="Charged for every extra 0.5 kg above the heaviest slab"
                    value={slab.addlRate}
                    onChange={(e) => patchSlab(i, { addlRate: e.target.value })}
                    className="w-full bg-white border border-[#E2D4B8] rounded-lg px-2.5 py-1.5 text-[13px] text-[#2F3A22] font-mono-nb outline-none focus:border-[#546B41]"
                  />
                  <button
                    type="button"
                    onClick={() => removeSlab(i)}
                    disabled={slabs.length === 1}
                    title={slabs.length === 1 ? "At least one slab is required" : "Remove slab"}
                    className="w-[26px] h-[26px] rounded-md border border-[#E2D4B8] bg-white text-[#B4623F] text-[13px] flex items-center justify-center hover:bg-[#F1E2D8] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-1.5 text-[11px] text-[#8A9270]">
            A shipment is charged the smallest slab that is ≥ its billed weight. Add. Rate is used
            only when the weight exceeds the largest slab (per 0.50 kg).
          </div>
        </div>

        {/* COD */}
        <div className="grid grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[11px] font-semibold text-[#8A9270] uppercase tracking-wider mb-1.5">
              COD Charges ₹
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={codFixed}
              onChange={(e) => setCodFixed(e.target.value)}
              className="w-full bg-[#FAF4E6] border border-[#E2D4B8] rounded-lg px-3 py-2 text-sm text-[#2F3A22] font-mono-nb outline-none focus:border-[#546B41]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#8A9270] uppercase tracking-wider mb-1.5">
              COD %
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={codPct}
              onChange={(e) => setCodPct(e.target.value)}
              className="w-full bg-[#FAF4E6] border border-[#E2D4B8] rounded-lg px-3 py-2 text-sm text-[#2F3A22] font-mono-nb outline-none focus:border-[#546B41]"
            />
          </div>
        </div>
        <div className="text-[11px] text-[#8A9270] -mt-1.5">
          COD fee charged is whichever is higher — the flat amount or the percentage of COD value.
          These values flow through to Master Admin and every seller as-is.
        </div>
      </form>
    </Modal>
  );
}
