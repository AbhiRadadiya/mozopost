"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import Link from "next/link";

interface CreditFacility {
  id: string;
  seller_id: string;
  business_name: string;
  email: string;
  credit_limit: string;
  wallet_balance: string;
  credit_outstanding: string;
  available_credit: string;
  utilization_pct: string;
  status: string;
  billing_cycle: string;
  auto_block_at_limit: boolean;
}
interface Stats {
  total_merchants_with_credit: string;
  total_credit_limit: number;
  total_outstanding: number;
  total_available: number;
}
interface Merchant {
  id: string;
  business_name: string;
  email: string;
}

interface WalletTransaction {
  id: string;
  business_name: string;
  type: string;
  amount: string;
  balance_before: string;
  balance_after: string;
  description: string;
  created_at: string;
}

export default function AdminCreditPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [facilities, setFacilities] = useState<CreditFacility[]>([]);
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [assignForm, setAssignForm] = useState({
    sellerId: "",
    creditLimit: "",
    billingCycle: "D2",
    autoBlockAtLimit: true,
    alertThresholdPct: 80,
  });
  const [assigning, setAssigning] = useState(false);
  const [recoverFacilityId, setRecoverFacilityId] = useState("");
  const [codAmount, setCodAmount] = useState("");
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const [statsRes, facilitiesRes, merchantsRes] = await Promise.all([
        api.get("/admin/credit/stats"),
        api.get("/admin/credit"),
        api.get("/admin/merchants"),
      ]);
      setStats(statsRes.data.stats);
      setFacilities(facilitiesRes.data.creditFacilities);
      setMerchants(merchantsRes.data.merchants);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    setAssigning(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.post("/admin/credit/assign", {
        sellerId: assignForm.sellerId,
        creditLimit: parseFloat(assignForm.creditLimit),
        billingCycle: assignForm.billingCycle,
        autoBlockAtLimit: assignForm.autoBlockAtLimit,
        alertThresholdPct: assignForm.alertThresholdPct,
      });
      setMessage(data.message);
      setAssignForm({
        sellerId: "",
        creditLimit: "",
        billingCycle: "D2",
        autoBlockAtLimit: true,
        alertThresholdPct: 80,
      });
      load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setAssigning(false);
    }
  }

  async function handleRecover(e: React.FormEvent) {
    e.preventDefault();
    setRecovering(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.post(
        `/admin/credit/${recoverFacilityId}/recover-from-cod`,
        { codSettlementAmount: parseFloat(codAmount) },
      );
      setMessage(
        `Recovered ₹${data.recovered.toFixed(2)} · Released ₹${data.releasedToMerchant.toFixed(2)} to merchant`,
      );
      setCodAmount("");
      setRecoverFacilityId("");
      load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setRecovering(false);
    }
  }

  const utilizationPct =
    stats && stats.total_credit_limit > 0
      ? Math.round((stats.total_outstanding / stats.total_credit_limit) * 100)
      : 0;

  return (
    <div className="animate-fade-up  mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#2F3A22]">
          Credit / Wallet Management
        </h1>
        <p className="text-sm text-[#546B41] mt-1">
          Manage merchant credit facilities and view detailed wallet ledgers.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}
      {message && (
        <div className="p-4 rounded-xl bg-[#EDF0E4] border border-[#CBD7B5] text-sm text-[#546B41]">
          ✓ {message}
        </div>
      )}

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-[#F4F6F0] p-5 rounded-2xl border border-[#CBD7B5] shadow-sm">
            <div className="text-[10px] font-bold text-[#546B41] uppercase tracking-widest mb-2">
              Total Credit Limit
            </div>
            <div className="text-2xl font-bold text-[#2F3A22] font-mono">
              ₹{stats.total_credit_limit.toFixed(0)}
            </div>
          </div>
          <div className="bg-[#F4F6F0] p-5 rounded-2xl border border-[#CBD7B5] shadow-sm">
            <div className="text-[10px] font-bold text-[#546B41] uppercase tracking-widest mb-2">
              Total Outstanding
            </div>
            <div className="text-2xl font-bold text-[#2F3A22] font-mono">
              ₹{stats.total_outstanding.toFixed(0)}
            </div>
          </div>
          <div className="bg-[#F4F6F0] p-5 rounded-2xl border border-[#CBD7B5] shadow-sm">
            <div className="text-[10px] font-bold text-[#546B41] uppercase tracking-widest mb-2">
              Available Credit
            </div>
            <div className="text-2xl font-bold text-[#2F3A22] font-mono">
              ₹{stats.total_available.toFixed(0)}
            </div>
          </div>
          <div className="bg-[#F4F6F0] p-5 rounded-2xl border border-[#CBD7B5] shadow-sm">
            <div className="text-[10px] font-bold text-[#546B41] uppercase tracking-widest mb-2">
              Platform Utilization
            </div>
            <div className="text-2xl font-bold text-[#2F3A22] font-mono">
              {utilizationPct}%
            </div>
          </div>
        </div>
      )}

      {/* Forms Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Assign Credit */}
        <div className="bg-white rounded-2xl border border-[#E5E8EF] shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8EF] bg-[#F4F6F0]">
            <h2 className="text-sm font-bold text-[#2F3A22]">
              💳 Assign / Update Credit Facility
            </h2>
          </div>
          <form onSubmit={handleAssign} className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#546B41] mb-1.5 uppercase tracking-wide">
                Merchant *
              </label>
              <select
                required
                value={assignForm.sellerId}
                onChange={(e) =>
                  setAssignForm((p) => ({ ...p, sellerId: e.target.value }))
                }
                className="w-full px-3 py-2.5 text-sm border border-[#CBD7B5] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/20"
              >
                <option value="">Select merchant...</option>
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.business_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#546B41] mb-1.5 uppercase tracking-wide">
                  Credit Limit (₹) *
                </label>
                <input
                  type="number"
                  required
                  value={assignForm.creditLimit}
                  onChange={(e) =>
                    setAssignForm((p) => ({
                      ...p,
                      creditLimit: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2.5 text-sm border border-[#CBD7B5] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#546B41] mb-1.5 uppercase tracking-wide">
                  Billing Cycle
                </label>
                <select
                  value={assignForm.billingCycle}
                  onChange={(e) =>
                    setAssignForm((p) => ({
                      ...p,
                      billingCycle: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2.5 text-sm border border-[#CBD7B5] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/20"
                >
                  <option value="daily">Daily</option>
                  <option value="D1">D+1</option>
                  <option value="D2">D+2</option>
                  <option value="weekly">Weekly</option>
                  <option value="fortnightly">Fortnightly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#F4F6F0] border border-[#CBD7B5]">
              <div>
                <div className="text-sm font-semibold text-[#2F3A22]">
                  Auto-block at limit
                </div>
                <div className="text-xs text-[#546B41]">
                  Block new orders when credit exhausted
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setAssignForm((p) => ({
                    ...p,
                    autoBlockAtLimit: !p.autoBlockAtLimit,
                  }))
                }
                className={`w-10 h-6 rounded-full relative transition-colors border-2 ${assignForm.autoBlockAtLimit ? "bg-[#546B41] border-[#546B41]" : "bg-[#CBD7B5] border-[#CBD7B5]"}`}
              >
                <span
                  className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all shadow ${assignForm.autoBlockAtLimit ? "left-4" : "left-0.5"}`}
                />
              </button>
            </div>
            <button
              type="submit"
              disabled={assigning}
              className="w-full py-2.5 bg-[#546B41] text-white text-sm font-semibold rounded-xl hover:bg-[#2F3A22] transition-colors disabled:opacity-50"
            >
              {assigning ? "Saving..." : "💳 Assign / Update Credit"}
            </button>
          </form>
        </div>

        {/* COD Recovery */}
        <div className="bg-white rounded-2xl border border-[#E5E8EF] shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8EF] bg-[#F4F6F0]">
            <h2 className="text-sm font-bold text-[#2F3A22]">
              ♻ Auto COD Recovery
            </h2>
          </div>
          <form onSubmit={handleRecover} className="p-6 space-y-4">
            <div className="p-4 rounded-xl bg-[#EDF0E4] border border-[#CBD7B5] text-xs text-[#2F3A22]">
              <div className="font-bold mb-1 text-[#546B41]">How it works:</div>
              When a COD settlement arrives, the system first recovers the
              outstanding credit balance, then releases the remainder to the
              merchant's wallet.
              <div className="font-mono mt-2 bg-white border border-[#CBD7B5] px-2 py-1 rounded text-[11px] text-[#546B41]">
                Outstanding: ₹500 · COD: ₹2,000 → Recover ₹500 · Release ₹1,500
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#546B41] mb-1.5 uppercase tracking-wide">
                Merchant Credit Facility *
              </label>
              <select
                required
                value={recoverFacilityId}
                onChange={(e) => setRecoverFacilityId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-[#CBD7B5] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/20"
              >
                <option value="">Select merchant...</option>
                {facilities
                  .filter((f) => parseFloat(f.credit_outstanding) > 0)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.business_name} — outstanding ₹
                      {parseFloat(f.credit_outstanding).toFixed(2)}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#546B41] mb-1.5 uppercase tracking-wide">
                COD Settlement Amount (₹) *
              </label>
              <input
                type="number"
                required
                value={codAmount}
                onChange={(e) => setCodAmount(e.target.value)}
                placeholder="Total COD received"
                className="w-full px-3 py-2.5 text-sm border border-[#CBD7B5] rounded-xl bg-white text-[#2F3A22] outline-none focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/20 placeholder:text-[#94A3B8]"
              />
            </div>
            <button
              type="submit"
              disabled={recovering}
              className="w-full py-2.5 bg-[#546B41] text-white text-sm font-semibold rounded-xl hover:bg-[#2F3A22] transition-colors disabled:opacity-50"
            >
              {recovering ? "Processing..." : "♻ Recover & Release"}
            </button>
          </form>
        </div>
      </div>

      {/* Credit Utilization Table */}
      <div>
        <h2 className="text-base font-bold text-[#2F3A22] mb-4">
          Credit Utilization Dashboard
        </h2>
        <div className="bg-white rounded-2xl border border-[#E5E8EF] shadow-sm overflow-hidden">
          {loading ? (
            <div className="py-16 text-center text-sm text-[#94A3B8] animate-pulse">
              Loading facilities...
            </div>
          ) : facilities.length === 0 ? (
            <div className="py-16 text-center">
              <div className="text-3xl mb-3">💳</div>
              <div className="text-sm font-semibold text-[#2F3A22]">
                No credit facilities assigned yet
              </div>
              <div className="text-xs text-[#546B41] mt-1">
                Use the form above to assign credit to a merchant.
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#E5E8EF] bg-[#F4F6F0]">
                    <th className="px-4 py-3 text-left text-[11px] font-semibold text-[#546B41] uppercase tracking-wider">
                      Merchant
                    </th>
                    <th className="px-4 py-3 text-left text-[11px] font-semibold text-[#546B41] uppercase tracking-wider">
                      Wallet Bal
                    </th>
                    <th className="px-4 py-3 text-left text-[11px] font-semibold text-[#546B41] uppercase tracking-wider">
                      Credit Limit
                    </th>
                    <th className="px-4 py-3 text-left text-[11px] font-semibold text-[#546B41] uppercase tracking-wider">
                      Used Credit
                    </th>
                    <th className="px-4 py-3 text-left text-[11px] font-semibold text-[#546B41] uppercase tracking-wider">
                      Available
                    </th>
                    <th className="px-4 py-3 text-left text-[11px] font-semibold text-[#546B41] uppercase tracking-wider">
                      Utilization
                    </th>
                    <th className="px-4 py-3 text-left text-[11px] font-semibold text-[#546B41] uppercase tracking-wider">
                      Cycle
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {facilities.map((f) => {
                    const utilPct = parseFloat(f.utilization_pct);
                    return (
                      <tr
                        key={f.id}
                        className="hover:bg-[#F4F6F0] transition-colors"
                      >
                        <td className="px-4 py-3">
                          <Link 
                            href={`/dashboard/admin/credit/${f.seller_id}`}
                            className="text-sm font-semibold text-[#546B41] hover:text-[#2F3A22] hover:underline transition-colors focus:outline-none"
                          >
                            {f.business_name}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-sm font-mono text-[#2F3A22]">
                          ₹{parseFloat(f.wallet_balance).toFixed(0)}
                        </td>
                        <td className="px-4 py-3 text-sm font-mono text-[#2F3A22]">
                          ₹{parseFloat(f.credit_limit).toFixed(0)}
                        </td>
                        <td className="px-4 py-3 text-sm font-bold font-mono text-[#546B41]">
                          ₹{parseFloat(f.credit_outstanding).toFixed(0)}
                        </td>
                        <td className="px-4 py-3 text-sm font-bold font-mono text-[#2F3A22]">
                          ₹{parseFloat(f.available_credit).toFixed(0)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 bg-[#CBD7B5] rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#546B41]"
                                style={{ width: `${Math.min(100, utilPct)}%` }}
                              />
                            </div>
                            <span className="text-xs font-bold text-[#546B41]">
                              {utilPct.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm font-mono text-[#546B41]">
                          {f.billing_cycle}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
