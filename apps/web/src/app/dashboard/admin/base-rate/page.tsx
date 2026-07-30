"use client";

/**
 * Master Admin → Base Rate (read-only).
 *
 * Base rates are the platform floor, owned by Super Admin. Sales execs need
 * them visible here because during KYC → Onboard & Approve a seller rate can
 * be raised freely but never set below these numbers.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { RateTable } from "@/components/rates/RateTable";
import { CourierRateGroup } from "@/components/rates/types";

export default function AdminBaseRatePage() {
  const [rates, setRates] = useState<CourierRateGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/base-rates");
      setRates(data.rates || []);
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

  const totalSlabs = useMemo(
    () => rates.reduce((sum, r) => sum + (r.slabs?.length ?? 0), 0),
    [rates],
  );

  return (
    <div className="animate-fade-up space-y-5">
      {error && (
        <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      <div>
        <h1 className="text-2xl font-bold text-[#2F3A22] tracking-tight">Base Rate</h1>
        <p className="text-sm text-[#8A9270] mt-1">
          Platform floor pricing per courier. A seller rate can never be set below these.
        </p>
      </div>

      <div className="rounded-xl bg-[#FAF4E6] border border-[#EADFC8] px-4 py-3 text-[12.5px] text-[#6B7556]">
        View only — base rates are configured by Super Admin. Use these numbers as the minimum when
        setting a seller&rsquo;s rate in{" "}
        <span className="font-semibold text-[#2F3A22]">
          KYC &rarr; Onboard &amp; Approve &rarr; Courier Access &amp; Seller Rate
        </span>
        .
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="bg-white border border-[#E2D4B8] rounded-xl p-4 shadow-sm">
          <div className="text-[11px] text-[#8A9270] font-medium uppercase tracking-wider">
            Couriers with base rates
          </div>
          <div className="text-[22px] font-bold mt-2 font-mono-nb text-[#2F3A22]">
            {loading ? "…" : rates.length}
          </div>
        </div>
        <div className="bg-white border border-[#E2D4B8] rounded-xl p-4 shadow-sm">
          <div className="text-[11px] text-[#8A9270] font-medium uppercase tracking-wider">
            Weight slabs configured
          </div>
          <div className="text-[22px] font-bold mt-2 font-mono-nb text-[#546B41]">
            {loading ? "…" : totalSlabs}
          </div>
        </div>
      </div>

      <RateTable
        rates={rates}
        loading={loading}
        emptyText="Super Admin has not configured any base rates yet."
      />
    </div>
  );
}
