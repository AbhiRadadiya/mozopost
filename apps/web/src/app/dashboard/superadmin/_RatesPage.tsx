"use client";

/**
 * Shared page body for Super Admin → Base Rate and Global Rate.
 * Both menus are identical except for the tier they read/write.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { PageHeader, Toast, ErrorBar } from "./_shared";
import { RateTable } from "@/components/rates/RateTable";
import { RateGroupModal, RateGroupPayload } from "@/components/rates/RateGroupModal";
import { CourierOption, CourierRateGroup, RateTier, TIER_LABEL } from "@/components/rates/types";

const SUBTITLE: Record<RateTier, string> = {
  base: "Floor pricing per courier — a seller rate can never be set below this",
  global: "Default selling rate per courier — what a seller pays until a custom rate is set",
};

export function SuperAdminRatesPage({ tier }: { tier: RateTier }) {
  const [rates, setRates] = useState<CourierRateGroup[]>([]);
  const [couriers, setCouriers] = useState<CourierOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CourierRateGroup | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ratesRes, couriersRes] = await Promise.all([
        api.get(`/super-admin/rates/${tier}`),
        api.get("/couriers"),
      ]);
      setRates(ratesRes.data.rates || []);
      setCouriers(couriersRes.data.couriers || []);
      setErr("");
    } catch (e) {
      setErr(apiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [tier]);

  useEffect(() => {
    load();
  }, [load]);

  const usedCourierIds = useMemo(() => rates.map((r) => r.courier_id), [rates]);
  const totalSlabs = useMemo(
    () => rates.reduce((sum, r) => sum + (r.slabs?.length ?? 0), 0),
    [rates],
  );

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(group: CourierRateGroup) {
    setEditing(group);
    setModalOpen(true);
  }

  async function handleSubmit(payload: RateGroupPayload) {
    setSubmitting(true);
    setErr("");
    try {
      if (editing) {
        await api.put(`/super-admin/rates/${tier}/${payload.courierId}`, payload);
        flash(`${TIER_LABEL[tier]} updated for ${editing.courier_name}`);
      } else {
        await api.post(`/super-admin/rates/${tier}`, payload);
        flash(`${TIER_LABEL[tier]} added`);
      }
      setModalOpen(false);
      await load();
    } catch (e) {
      setErr(apiErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(group: CourierRateGroup) {
    const ok = window.confirm(
      `Remove all ${TIER_LABEL[tier].toLowerCase()}s for ${group.courier_name}? ` +
        `${group.slabs.length} weight slab(s) will be deleted.`,
    );
    if (!ok) return;
    setErr("");
    try {
      await api.delete(`/super-admin/rates/${tier}/${group.courier_id}`);
      flash(`${TIER_LABEL[tier]}s removed for ${group.courier_name}`);
      await load();
    } catch (e) {
      setErr(apiErrorMessage(e));
    }
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        title={TIER_LABEL[tier]}
        subtitle={SUBTITLE[tier]}
        action={
          <button
            onClick={openCreate}
            className="bg-[#546B41] hover:bg-[#63794e] text-[#FFF8EC] text-[13px] font-semibold px-[18px] py-[10px] rounded-[8px] transition-colors cursor-pointer shrink-0"
          >
            + Add New
          </button>
        }
      />

      <Toast msg={toast} onClose={() => setToast("")} />
      <ErrorBar msg={err} onClose={() => setErr("")} />

      <div className="mb-4 flex items-center gap-2 text-[12px] text-[#8A9270]">
        <span className="font-semibold text-[#2F3A22]">{rates.length}</span> courier(s)
        <span className="text-[#D8CBAE]">·</span>
        <span className="font-semibold text-[#2F3A22]">{totalSlabs}</span> weight slab(s)
        <span className="text-[#D8CBAE]">·</span>
        <span>click a row to expand its slabs</span>
      </div>

      <RateTable
        rates={rates}
        loading={loading}
        onEdit={openEdit}
        onDelete={handleDelete}
        emptyText={`Use “+ Add New” to configure your first ${TIER_LABEL[tier].toLowerCase()}.`}
      />

      <RateGroupModal
        open={modalOpen}
        tier={tier}
        couriers={couriers}
        editing={editing}
        usedCourierIds={usedCourierIds}
        submitting={submitting}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
