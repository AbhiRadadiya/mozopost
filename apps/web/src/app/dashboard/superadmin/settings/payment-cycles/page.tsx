"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";

interface PaymentCycle {
  id: string;
  name: string;
  display_name: string;
  charge_pct: string;
  settlement_days: number;
}

export default function PaymentCyclesPage() {
  const [cycles, setCycles] = useState<PaymentCycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [activeCycle, setActiveCycle] = useState<Partial<PaymentCycle> | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const { data } = await api.get("/super-admin/payment-cycles");
      setCycles(data.payment_cycles || []);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCycle) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      if (isEditing && activeCycle.id) {
        await api.put(`/super-admin/payment-cycles/${activeCycle.id}`, {
          displayName: activeCycle.display_name,
          chargePct: parseFloat(String(activeCycle.charge_pct || "0")),
          settlementDays: parseInt(String(activeCycle.settlement_days || "0"), 10),
        });
        setSuccess("Cycle updated successfully.");
      } else {
        await api.post(`/super-admin/payment-cycles`, {
          name: activeCycle.name,
          displayName: activeCycle.display_name,
          chargePct: parseFloat(String(activeCycle.charge_pct || "0")),
          settlementDays: parseInt(String(activeCycle.settlement_days || "0"), 10),
        });
        setSuccess("Cycle created successfully.");
      }
      setActiveCycle(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this payment cycle? It may break existing sellers mapped to it.")) return;
    try {
      await api.delete(`/super-admin/payment-cycles/${id}`);
      setSuccess("Cycle deleted.");
      await load();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  return (
    <div className="animate-fade-up pb-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#2F3A22]">Payment Cycles</h1>
          <p className="text-[13px] text-[#8A9270] mt-1">Manage global payment cycles and their charges.</p>
        </div>
        <button
          onClick={() => {
            setIsEditing(false);
            setActiveCycle({ name: "", display_name: "", charge_pct: "0", settlement_days: 2 });
          }}
          className="flex items-center gap-[6px] px-[16px] py-[9px] bg-[#2F3A22] text-white text-[13px] font-bold rounded-[8px] hover:bg-[#435231] transition-all shadow-sm active:scale-95"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-[14px] h-[14px]">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          Add Cycle
        </button>
      </div>

      {(error || success) && (
        <div className={`p-4 rounded-xl text-sm font-semibold border ${error ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]" : "bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]"}`}>
          {error ? `⚠ ${error}` : `✓ ${success}`}
        </div>
      )}

      <div className="bg-white border border-[#E2D4B8] rounded-[14px] overflow-hidden shadow-sm">
        <table className="w-full text-left">
          <thead>
            <tr className="bg-[#FAF4E6] border-b border-[#EADFC8] text-[10px] text-[#8A9270] uppercase tracking-wider">
              <th className="px-5 py-3 font-semibold">Code Name</th>
              <th className="px-5 py-3 font-semibold">Display Name</th>
              <th className="px-5 py-3 font-semibold text-right">Settlement Days</th>
              <th className="px-5 py-3 font-semibold text-right">Cycle Charge %</th>
              <th className="px-5 py-3 w-[10%]"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0E8D6]">
            {loading ? (
              <tr><td colSpan={5} className="px-5 py-10 text-center text-sm text-[#8A9270]">Loading...</td></tr>
            ) : cycles.length === 0 ? (
              <tr><td colSpan={5} className="px-5 py-10 text-center text-sm text-[#8A9270]">No payment cycles configured.</td></tr>
            ) : (
              cycles.map((c) => (
                <tr key={c.id} className="text-[13px] hover:bg-[#FAF4E6]/30 transition-colors">
                  <td className="px-5 py-[14px] font-mono font-semibold text-[#2F3A22]">{c.name}</td>
                  <td className="px-5 py-[14px] font-semibold text-[#2F3A22]">{c.display_name}</td>
                  <td className="px-5 py-[14px] text-right font-mono font-semibold text-[#2F3A22]">{c.settlement_days} Days</td>
                  <td className="px-5 py-[14px] text-right font-mono font-semibold text-[#2F3A22]">{parseFloat(c.charge_pct)}%</td>
                  <td className="px-5 py-[14px]">
                    <div className="flex items-center justify-end gap-[12px]">
                      <button
                        onClick={() => { setIsEditing(true); setActiveCycle(c); }}
                        className="text-[#8A9270] hover:text-[#546B41] transition-colors"
                        title="Edit Cycle"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-[18px] h-[18px]">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487zm0 0L19.5 7.125" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleDelete(c.id)}
                        className="text-[#8A9270] hover:text-[#DC2626] transition-colors"
                        title="Delete Cycle"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-[18px] h-[18px]">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal isOpen={!!activeCycle} onClose={() => !saving && setActiveCycle(null)} title={isEditing ? "Edit Cycle" : "Add Cycle"}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-[#8A9270] uppercase mb-1">Code Name (Unique identifier)</label>
            <input
              type="text"
              required
              disabled={isEditing}
              value={activeCycle?.name || ""}
              onChange={e => setActiveCycle({ ...activeCycle, name: e.target.value })}
              className="w-full px-3 py-2 text-[14px] font-mono border border-[#E2D4B8] rounded-xl focus:border-[#546B41] outline-none disabled:bg-gray-100"
              placeholder="e.g. D2"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#8A9270] uppercase mb-1">Display Name</label>
            <input
              type="text"
              required
              value={activeCycle?.display_name || ""}
              onChange={e => setActiveCycle({ ...activeCycle, display_name: e.target.value })}
              className="w-full px-3 py-2 text-[14px] border border-[#E2D4B8] rounded-xl focus:border-[#546B41] outline-none"
              placeholder="e.g. D+2 (Next Day)"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#8A9270] uppercase mb-1">Settlement Days</label>
              <input
                type="number"
                required
                min={0}
                value={activeCycle?.settlement_days || ""}
                onChange={e => setActiveCycle({ ...activeCycle, settlement_days: parseInt(e.target.value, 10) })}
                className="w-full px-3 py-2 text-[14px] border border-[#E2D4B8] rounded-xl focus:border-[#546B41] outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#8A9270] uppercase mb-1">Charge % (Deducted from COD)</label>
              <input
                type="number"
                step="0.01"
                required
                min={0}
                value={activeCycle?.charge_pct || ""}
                onChange={e => setActiveCycle({ ...activeCycle, charge_pct: e.target.value })}
                className="w-full px-3 py-2 text-[14px] border border-[#E2D4B8] rounded-xl focus:border-[#546B41] outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 mt-6">
            <button
              type="button"
              onClick={() => setActiveCycle(null)}
              disabled={saving}
              className="px-4 py-2 text-[13px] font-bold text-[#8A9270] hover:bg-[#FAF4E6] rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2 text-[13px] font-bold text-white bg-[#546B41] hover:bg-[#3D522B] rounded-lg transition-colors disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Cycle"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
