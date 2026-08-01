"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, apiErrorMessage } from "@/lib/api";
import Link from "next/link";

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

export default function SellerWalletLedgerPage() {
  const { sellerId } = useParams();
  const router = useRouter();
  
  const [txns, setTxns] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [businessName, setBusinessName] = useState("");

  useEffect(() => {
    if (!sellerId) return;
    load();
  }, [sellerId]);

  async function load() {
    setLoading(true);
    try {
      const { data } = await api.get(`/admin/wallet-transactions/${sellerId}`);
      setTxns(data.transactions);
      if (data.transactions.length > 0) {
        setBusinessName(data.transactions[0].business_name);
      }
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-fade-up mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => router.back()}
          className="w-10 h-10 flex items-center justify-center rounded-full bg-white border border-[#E5E8EF] text-[#475569] hover:bg-[#F8F9FB] transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
        </button>
        <div>
          <h1 className="text-2xl font-bold text-[#2F3A22]">
            {businessName ? `${businessName} - Wallet Ledger` : "Wallet Ledger"}
          </h1>
          <p className="text-sm text-[#546B41] mt-1">
            Complete history of wallet transactions for this merchant.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Ledger Table */}
      <div className="bg-white rounded-2xl border border-[#E5E8EF] shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-sm text-[#94A3B8] animate-pulse">
            Loading ledger...
          </div>
        ) : txns.length === 0 ? (
          <div className="py-20 text-center">
            <div className="text-4xl mb-3">📜</div>
            <div className="text-base font-bold text-[#2F3A22]">
              No transactions found
            </div>
            <div className="text-sm text-[#546B41] mt-1">
              This merchant has not had any wallet activity yet.
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#F4F6F0]">
                <tr>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-[#546B41] uppercase tracking-wider border-b border-[#E5E8EF]">
                    Date & Time
                  </th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-[#546B41] uppercase tracking-wider border-b border-[#E5E8EF]">
                    Type
                  </th>
                  <th className="px-6 py-4 text-left text-xs font-semibold text-[#546B41] uppercase tracking-wider border-b border-[#E5E8EF]">
                    Description
                  </th>
                  <th className="px-6 py-4 text-right text-xs font-semibold text-[#546B41] uppercase tracking-wider border-b border-[#E5E8EF]">
                    Amount
                  </th>
                  <th className="px-6 py-4 text-right text-xs font-semibold text-[#546B41] uppercase tracking-wider border-b border-[#E5E8EF]">
                    Balance After
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {txns.map((t) => {
                  const isCredit = t.type === "credit" || parseFloat(t.amount) > 0;
                  return (
                    <tr key={t.id} className="hover:bg-[#F8F9FB] transition-colors">
                      <td className="px-6 py-4 text-sm text-[#475569] whitespace-nowrap">
                        {new Date(t.created_at).toLocaleString('en-IN', {
                          day: '2-digit', month: 'short', year: 'numeric',
                          hour: '2-digit', minute: '2-digit'
                        })}
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider ${
                          isCredit ? 'bg-[#EDF0E4] text-[#546B41]' : 'bg-[#FEE2E2] text-[#991B1B]'
                        }`}>
                          {t.type}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-[#0F172A]">
                        {t.description}
                      </td>
                      <td className={`px-6 py-4 text-sm font-bold font-mono text-right ${isCredit ? 'text-[#546B41]' : 'text-[#DC2626]'}`}>
                        {isCredit ? '+' : '-'}₹{Math.abs(parseFloat(t.amount)).toFixed(2)}
                      </td>
                      <td className="px-6 py-4 text-sm font-mono text-[#0F172A] text-right">
                        ₹{parseFloat(t.balance_after).toFixed(2)}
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
  );
}
