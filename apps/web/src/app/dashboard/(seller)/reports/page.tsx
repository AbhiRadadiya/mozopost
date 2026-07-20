"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";

/* ── Brand palette ── */
const B = {
  olive:  "#546B41",
  deep:   "#2F3A22",
  sage:   "#99AD7A",
  tint:   "#EDF0E4",
  cream:  "#FFF8EC",
  sand:   "#EADFC8",
  warm:   "#B4623F",
  muted:  "#8A9270",
  border: "#E2D4B8",
};

/* ── Stat card ── */
function StatCard({ label, value, accent, bg, border }: { label: string; value: string | number; accent?: string; bg?: string; border?: string; }) {
  return (
    <div style={{ background: bg || "#fff", borderRadius: 16, padding: "20px 22px", border: `1px solid ${border || B.border}`, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: accent || B.muted, textTransform: "uppercase", letterSpacing: ".1em" }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 800, color: accent || B.deep, fontVariantNumeric: "tabular-nums", letterSpacing: "-.02em" }}>{value}</div>
    </div>
  );
}

/* ── Custom PieChart label ── */
function PieLabel({ cx, cy, midAngle, outerRadius, percent, name }: any) {
  const RADIAN = Math.PI / 180;
  const r = outerRadius + 28;
  const x = cx + r * Math.cos(-midAngle * RADIAN);
  const y = cy + r * Math.sin(-midAngle * RADIAN);
  if (percent < 0.04) return null;
  return (
    <text x={x} y={y} fill={B.deep} textAnchor={x > cx ? "start" : "end"} dominantBaseline="central" fontSize={11} fontWeight={600}>
      {`${name} ${(percent * 100).toFixed(0)}%`}
    </text>
  );
}

export default function ReportsPage() {
  const [shipments, setShipments] = useState<any>(null);
  const [wallet, setWallet]       = useState<any>(null);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState("");

  useEffect(() => {
    async function load() {
      try {
        const [s, w] = await Promise.all([
          api.get("/reports/shipments"),
          api.get("/reports/wallet"),
        ]);
        setShipments(s.data);
        setWallet(w.data);
      } catch (err) {
        setError(apiErrorMessage(err));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading)
    return (
      <div style={{ padding: 48, textAlign: "center", color: B.muted, fontSize: 14 }}>
        Loading reports...
      </div>
    );
  if (error)
    return (
      <div style={{ padding: 16, borderRadius: 12, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 13, display: "flex", alignItems: "center", gap: 10 }}>
        ⚠️ {error}
      </div>
    );

  const s  = shipments?.summary;
  const w  = wallet?.summary;

  /* Monthly wallet chart — chronological order */
  const monthlyData = (wallet?.monthly || []).slice(0, 6).reverse();

  /* Delivery breakdown for PieChart */
  const delivered    = s?.delivered ?? 0;
  const rto          = s?.rto ?? 0;
  const total        = s?.total ?? 0;
  const inProgress   = Math.max(0, total - delivered - rto);
  const pieData = [
    { name: "Delivered", value: delivered,  color: B.olive },
    { name: "RTO",       value: rto,        color: B.warm },
    { name: "In Transit",value: inProgress, color: B.sage },
  ].filter(d => d.value > 0);

  /* Courier bar chart */
  const courierData = (shipments?.byCourier || []).map((c: any) => ({
    name: c.courier_name,
    Orders: c.orders,
    Delivered: c.delivered,
  }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      {/* ── Header ── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: B.deep, letterSpacing: "-.03em", margin: 0 }}>Reports &amp; Analytics</h1>
          <p style={{ fontSize: 13, color: B.muted, marginTop: 4 }}>Key metrics and performance insights for your shipments.</p>
        </div>
        <button style={{ display: "flex", alignItems: "center", gap: 7, padding: "8px 16px", background: "#fff", border: `1px solid ${B.border}`, borderRadius: 9, fontSize: 12, fontWeight: 600, color: B.deep, cursor: "pointer" }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 5v14M5 12l7 7 7-7"/></svg>
          Export Report
        </button>
      </div>

      {/* ── Shipment Overview KPIs ── */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: B.muted, textTransform: "uppercase", letterSpacing: ".1em", marginBottom: 14 }}>Shipment Overview</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 14 }}>
          <StatCard label="Total Orders"    value={s?.total ?? "—"}                  bg={B.deep}  border={B.deep}  accent="#fff" />
          <StatCard label="Delivered"       value={s?.delivered ?? "—"}              bg={B.tint}  border={B.sand}  accent={B.olive} />
          <StatCard label="RTO"             value={s?.rto ?? "—"}                    bg="#FEF2F2" border="#FECACA" accent="#B91C1C" />
          <StatCard label="Delivery Rate"   value={`${s?.delivery_rate ?? "—"}%`}    bg="#fff"    border={B.border} accent={B.olive} />
          <StatCard label="RTO Rate"        value={`${s?.rto_rate ?? "—"}%`}         bg="#FFF8F2" border="#F3C8C8" accent={B.warm} />
          <StatCard label="Total Freight"   value={`₹${s?.total_freight?.toFixed(0) ?? "—"}`} />
          <StatCard label="COD Volume"      value={`₹${s?.total_cod?.toFixed(0) ?? "—"}`} />
          <StatCard label="NDR"             value={s?.ndr ?? "—"}                    bg={B.cream} border={B.sand}  accent={B.deep} />
        </div>
      </div>

      {/* ── Charts Row 1: Trend + Donut ── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: 20 }}>
        {/* Shipment Trend Line Chart */}
        <div style={{ background: "#fff", borderRadius: 16, border: `1px solid ${B.border}`, overflow: "hidden" }}>
          <div style={{ padding: "16px 20px", borderBottom: `1px solid ${B.sand}`, background: B.cream }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: B.deep }}>Monthly Wallet Activity</div>
          </div>
          <div style={{ padding: "20px", height: 260 }}>
            {monthlyData.length === 0 ? (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: B.muted, fontSize: 13 }}>No data yet</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={B.sand} />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: B.muted }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: B.muted }} dx={-10} />
                  <Tooltip
                    cursor={{ fill: B.tint }}
                    contentStyle={{ borderRadius: 10, border: `1px solid ${B.border}`, fontSize: 12 }}
                  />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 11, paddingTop: 10 }} />
                  <Bar dataKey="credits" name="Credits (₹)" fill={B.olive}  radius={[5, 5, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="debits"  name="Debits (₹)"  fill={B.warm}   radius={[5, 5, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Delivery Breakdown Donut */}
        <div style={{ background: "#fff", borderRadius: 16, border: `1px solid ${B.border}`, overflow: "hidden" }}>
          <div style={{ padding: "16px 20px", borderBottom: `1px solid ${B.sand}`, background: B.cream }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: B.deep }}>Delivery Breakdown</div>
          </div>
          <div style={{ padding: 20, height: 260, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {pieData.length === 0 ? (
              <div style={{ color: B.muted, fontSize: 13 }}>No data yet</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%" cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                    dataKey="value"
                    labelLine={false}
                    label={PieLabel}
                  >
                    {pieData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 10, border: `1px solid ${B.border}`, fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          {/* Legend */}
          <div style={{ borderTop: `1px solid ${B.sand}`, padding: "12px 20px", display: "flex", gap: 16, flexWrap: "wrap" }}>
            {pieData.map(d => (
              <div key={d.name} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: B.deep }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: d.color, flexShrink: 0 }} />
                <span style={{ fontWeight: 600 }}>{d.name}</span>
                <span style={{ color: B.muted }}>({d.value})</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Charts Row 2: Courier bar chart + Wallet Summary ── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        {/* Courier Performance */}
        <div style={{ background: "#fff", borderRadius: 16, border: `1px solid ${B.border}`, overflow: "hidden" }}>
          <div style={{ padding: "16px 20px", borderBottom: `1px solid ${B.sand}`, background: B.cream }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: B.deep }}>Courier Performance</div>
          </div>
          {courierData.length > 0 ? (
            <div style={{ padding: 20, height: 240 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={courierData} layout="vertical" margin={{ top: 0, right: 20, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={B.sand} />
                  <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: B.muted }} />
                  <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: B.deep }} width={80} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: `1px solid ${B.border}`, fontSize: 12 }} />
                  <Bar dataKey="Orders"    fill={B.sand}  radius={[0, 4, 4, 0]} maxBarSize={14} />
                  <Bar dataKey="Delivered" fill={B.olive} radius={[0, 4, 4, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: B.cream }}>
                    {["Courier","Orders","Delivered","Freight ₹"].map(h => (
                      <th key={h} style={{ padding: "10px 18px", textAlign: "left", fontSize: 10, fontWeight: 700, color: B.muted, textTransform: "uppercase", letterSpacing: ".08em", borderBottom: `1px solid ${B.sand}` }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr><td colSpan={4} style={{ padding: "32px 18px", textAlign: "center", color: B.muted, fontSize: 13 }}>No data available yet</td></tr>
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Wallet Summary */}
        <div style={{ background: "#fff", borderRadius: 16, border: `1px solid ${B.border}`, overflow: "hidden" }}>
          <div style={{ padding: "16px 20px", borderBottom: `1px solid ${B.sand}`, background: B.cream }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: B.deep }}>Wallet Summary</div>
          </div>
          <div style={{ padding: 20 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <div style={{ background: B.tint, border: `1px solid ${B.sand}`, borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: B.olive, textTransform: "uppercase", letterSpacing: ".1em", marginBottom: 6 }}>Total Credits</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: B.olive }}>₹{w?.total_credits?.toFixed(0) ?? "—"}</div>
              </div>
              <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#B91C1C", textTransform: "uppercase", letterSpacing: ".1em", marginBottom: 6 }}>Total Debits</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#991B1B" }}>₹{w?.total_debits?.toFixed(0) ?? "—"}</div>
              </div>
              <div style={{ background: B.cream, border: `1px solid ${B.sand}`, borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: B.muted, textTransform: "uppercase", letterSpacing: ".1em", marginBottom: 6 }}>Refunds</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: B.deep }}>₹{w?.total_refunds?.toFixed(0) ?? "—"}</div>
              </div>
              <div style={{ background: B.cream, border: `1px solid ${B.sand}`, borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: B.muted, textTransform: "uppercase", letterSpacing: ".1em", marginBottom: 6 }}>Transactions</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: B.deep }}>{w?.total_transactions ?? "—"}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
