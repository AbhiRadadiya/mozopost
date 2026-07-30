"use client";

/**
 * Seller → Rate Card.
 *
 * Shows the rates this seller is actually charged: their own rate if a sales
 * exec set one during KYC approval, otherwise the platform Global Rate.
 */

import { useCallback, useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { SellerRateCard } from "@/components/rates/SellerRateCard";
import { CourierRateGroup } from "@/components/rates/types";

export default function SellerRateCardsPage() {
  const [rates, setRates] = useState<CourierRateGroup[]>([]);
  const [gstPercent, setGstPercent] = useState(18);
  const [includeGst, setIncludeGst] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/rates/my-rates");
      setRates(data.rates || []);
      if (typeof data.gstPercent === "number") setGstPercent(data.gstPercent);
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

  return (
    <div className="w-full animate-fade-in pb-20">
      <div className="mb-7">
        <h1 className="text-2xl font-bold tracking-tight text-[#2F3A22]">Shipping Rates</h1>
        <p className="text-[#8A9270] mt-1.5 text-[14px] max-w-2xl">
          Your freight and COD charges for every courier enabled on your account.
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      <SellerRateCard
        rates={rates}
        loading={loading}
        gstPercent={gstPercent}
        includeGst={includeGst}
        onIncludeGstChange={setIncludeGst}
        emptyText="No rates assigned to your account yet."
      />
    </div>
  );
}
