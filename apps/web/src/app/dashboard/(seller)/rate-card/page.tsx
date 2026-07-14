"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Alert } from "@mui/material";

interface RateCard {
  id: string;
  courier_id: string;
  zone_from: string;
  zone_to: string;
  min_weight_kg: string;
  max_weight_kg: string;
  base_rate: string;
  additional_rate_per_kg: string;
  cod_charge_fixed: string;
  cod_charge_pct: string;
  is_active: boolean;
  courier_name: string;
  courier_code: string;
}

const ZONE_LABELS: Record<string, string> = {
  ALL: "All Zones",
  LOCAL: "Local",
  ZONE_A: "Zone A (Regional)",
  ZONE_B: "Zone B (Metro)",
  ZONE_C: "Zone C (ROI)",
  ZONE_D: "Zone D (NE/J&K)",
  AIR: "Air Priority",
};

const COURIER_THEMES: Record<string, { bg: string; code: string }> = {
  ekart: { bg: "#546b41", code: "EK" },
  delhivery: { bg: "#3a7ca5", code: "DL" },
  shadowfax: { bg: "#a9842e", code: "SF" },
  xpressbees: { bg: "#7a6cf0", code: "XB" },
  bluedart: { bg: "#b4623f", code: "BD" },
  dtdc: { bg: "#ca8a04", code: "DT" },
  ecomexpress: { bg: "#0284c7", code: "EC" },
  amazon_shipping: { bg: "#e28743", code: "AM" },
};

function getCourierTheme(code: string, name: string) {
  const cleanCode = code.toLowerCase();
  if (COURIER_THEMES[cleanCode]) return COURIER_THEMES[cleanCode];
  
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();
  return { bg: "#8a9270", code: initials || "CR" };
}

export default function SellerRateCardsPage() {
  const [rateCards, setRateCards] = useState<RateCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/couriers/rate-cards");
      setRateCards(res.data.rateCards || []);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full animate-fade-in pb-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[#2F3A22]">Shipping Rates</h1>
          <p className="text-[#8A9270] mt-1.5 text-[15px] max-w-xl">
            View your assigned shipping rates and COD charges for various logistics partners across different delivery zones.
          </p>
        </div>
      </div>

      {error && (
        <Alert severity="error" className="mb-6" onClose={() => setError("")}>
          {error}
        </Alert>
      )}

      <div className="bg-white border border-[#EADFC8] rounded-xl overflow-hidden shadow-sm">
        <TableContainer>
          <Table sx={{ minWidth: 900, '& .MuiTableCell-root': { borderBottom: '1px solid #F6EEDB' } }} aria-label="rates table">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F6EEDB', '& th': { borderBottom: '1px solid #EADFC8', padding: '12px 16px', color: '#8A9270', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' } }}>
                <TableCell>Courier Partner</TableCell>
                <TableCell>Delivery Zone</TableCell>
                <TableCell>Base Rate (up to 500g)</TableCell>
                <TableCell>Addtl. Rate (per 500g)</TableCell>
                <TableCell>COD Charges</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5} sx={{ padding: '32px', textAlign: 'center', color: '#8A9270', fontSize: '14px' }}>
                    Loading rates...
                  </TableCell>
                </TableRow>
              ) : rateCards.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} sx={{ padding: '48px', textAlign: 'center', borderBottom: 'none' }}>
                    <div className="flex flex-col items-center justify-center">
                      <div className="w-12 h-12 rounded-full bg-[#EDF0E4] text-[#546B41] flex items-center justify-center mb-3 font-bold text-lg">
                        ₹
                      </div>
                      <p className="text-sm font-medium text-[#2F3A22] mb-1">No rates found</p>
                      <p className="text-xs text-[#8A9270]">You do not have any active rate cards assigned yet.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                rateCards.map((rate) => {
                  const theme = getCourierTheme(rate.courier_code, rate.courier_name);
                  const base = parseFloat(rate.base_rate);
                  const addl = parseFloat(rate.additional_rate_per_kg);
                  const codFixed = parseFloat(rate.cod_charge_fixed);
                  const codPct = parseFloat(rate.cod_charge_pct);

                  return (
                    <TableRow
                      key={rate.id}
                      hover
                      sx={{ 
                        '&:hover': { backgroundColor: '#FFF8EC' },
                        '& td': { padding: '16px', verticalAlign: 'middle' }
                      }}
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div
                            className="w-10 h-10 rounded flex items-center justify-center text-white font-bold text-sm shadow-sm"
                            style={{ backgroundColor: theme.bg }}
                          >
                            {theme.code}
                          </div>
                          <div>
                            <div className="font-semibold text-[#2F3A22] text-sm leading-tight">
                              {rate.courier_name}
                            </div>
                            <div className="text-[11px] text-[#8A9270] mt-0.5 uppercase tracking-wider font-mono">
                              {rate.courier_code}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="inline-flex flex-col gap-1">
                          <span className="inline-block px-2.5 py-1 bg-[#EDF0E4] text-[#546B41] border border-[#CBD7B5] rounded text-xs font-semibold whitespace-nowrap">
                            {ZONE_LABELS[rate.zone_to] || rate.zone_to}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold text-[#2F3A22] text-sm">
                          ₹{base.toFixed(2)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold text-[#2F3A22] text-sm">
                          ₹{addl.toFixed(2)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          {codFixed > 0 ? (
                            <span className="inline-block px-2 py-0.5 bg-[#FFF8EC] text-[#A9842E] border border-[#E2D4B8] rounded text-xs font-mono font-semibold">
                              Fixed: ₹{codFixed}
                            </span>
                          ) : null}
                          {codPct > 0 ? (
                            <span className="inline-block px-2 py-0.5 bg-[#F4F9F2] text-[#4A7D3C] border border-[#C6E2BA] rounded text-xs font-mono font-semibold">
                              {codPct}% of Order Value
                            </span>
                          ) : null}
                          {codFixed === 0 && codPct === 0 && (
                            <span className="text-xs text-[#8A9270] font-mono">No COD Charge</span>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </div>
    </div>
  );
}
