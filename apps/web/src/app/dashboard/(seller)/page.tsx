"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";

/* ── Colour palettes ──────────────────────────────────────── */
const PAYMENT_COLORS: Record<string, string> = {
  COD: "#546B41",
  PREPAID: "#6F7E50",
  UPI: "#8A9270",
  CARD: "#A9842E",
  NET_BANKING: "#3C4E2D",
  WALLET: "#D8CBAE",
};

const STATUS_COLORS: Record<string, string> = {
  DELIVERED: "#546B41",
  OUT_FOR_DELIVERY: "#6F7E50",
  SHIPPED: "#4A5F37",
  BOOKED: "#7E8C5A",
  UNPROCESSED: "#D8CBAE",
  UNDELIVERED: "#D8CBAE",
  RTO_INITIATED: "#8A9270",
  RTO_IN_TRANSIT: "#A9842E",
  RTO_DELIVERED: "#C4782E",
  RTO: "#A9842E",
  CANCELLED: "#E2D4B8",
  FAILED: "#B4623F",
};

const FALLBACK_PALETTE = [
  "#546B41", "#6F7E50", "#A9842E", "#8A9270",
  "#4A5F37", "#D8CBAE", "#7E8C5A", "#B4623F",
];

/* ── Helpers ──────────────────────────────────────────────── */
function pct(num: number, denom: number): string {
  if (!denom) return "0.00%";
  return `${((num / denom) * 100).toFixed(2)}%`;
}

function fmtCurrency(n: number): string {
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

/* ── Empty-state donut placeholder ───────────────────────── */
const NO_DATA_DONUT = [{ label: "NO DATA", value: 1, color: "#EADFC8" }];

/* ── Shared card style ────────────────────────────────────── */
const cardStyle: React.CSSProperties = {
  background: "#FFFFFF",
  border: "1px solid #E2D4B8",
  borderRadius: "12px",
  padding: "20px",
};

/* ── Stat card component ──────────────────────────────────── */
function StatCard({
  label,
  value,
  subLabel,
  subValue,
  accent,
  icon,
}: {
  label: string;
  value: string | number;
  subLabel?: string;
  subValue?: string | number;
  accent: string;
  icon?: string;
}) {
  return (
    <div
      style={{
        background: "#FFFFFF",
        border: "1px solid #E2D4B8",
        borderRadius: "12px",
        padding: "16px 18px",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        {icon && (
          <span
            style={{
              fontSize: "16px",
              background: accent + "22",
              color: accent,
              borderRadius: "8px",
              width: 30,
              height: 30,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            {icon}
          </span>
        )}
        <span style={{ fontSize: "13px", color: "#8A9270", fontWeight: 500 }}>
          {label}
        </span>
      </div>
      <div
        style={{ fontSize: "22px", fontWeight: 700, color: "#2F3A22", lineHeight: 1.2 }}
      >
        {value}
      </div>
      {subLabel && (
        <div style={{ fontSize: "12px", color: "#8A9270" }}>
          {subLabel}:{" "}
          <span style={{ color: "#546B41", fontWeight: 600 }}>{subValue}</span>
        </div>
      )}
    </div>
  );
}

/* ── Donut legend ─────────────────────────────────────────── */
function DonutLegend({
  items,
  emptyMsg,
}: {
  items: { label: string; value: number; color: string }[];
  emptyMsg: string;
}) {
  if (!items.length)
    return <div style={{ fontSize: "14px", color: "#8A9270" }}>{emptyMsg}</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: 0 }}>
      {items.map((g, i) => (
        <div
          key={i}
          style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", color: "#6B7556" }}
        >
          <span
            style={{
              width: "11px",
              height: "11px",
              borderRadius: "3px",
              background: g.color,
              flexShrink: 0,
            }}
          />
          <span style={{ whiteSpace: "nowrap" }}>
            {g.label}{" "}
            <span style={{ color: "#8A9270", fontFamily: "'IBM Plex Mono', monospace" }}>
              ({g.value})
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

/* ── Donut chart card ─────────────────────────────────────── */
function DonutCard({
  title,
  items,
  emptyMsg,
  cellPrefix,
}: {
  title: string;
  items: { label: string; value: number; color: string }[];
  emptyMsg: string;
  cellPrefix: string;
}) {
  const hasData = items.length > 0;
  const pieData = hasData ? items : NO_DATA_DONUT;

  return (
    <div style={cardStyle}>
      <div style={{ fontSize: "18px", fontWeight: 600, color: "#2F3A22" }}>{title}</div>
      <div style={{ display: "flex", alignItems: "center", gap: "18px", marginTop: "18px" }}>
        <div style={{ width: "148px", height: "148px", flexShrink: 0 }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                cx="50%"
                cy="50%"
                innerRadius={38}
                outerRadius={62}
                paddingAngle={pieData.length > 1 ? 3 : 0}
                dataKey="value"
                nameKey="label"
                stroke="none"
              >
                {pieData.map((entry, i) => (
                  <Cell key={`${cellPrefix}-${i}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                formatter={(val: any) => [val, "Orders"]}
                contentStyle={{
                  background: "#FFF8EC",
                  borderRadius: "8px",
                  border: "1px solid #EADFC8",
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "#2F3A22",
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <DonutLegend items={items} emptyMsg={emptyMsg} />
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
export default function DashboardHome() {
  const [stats, setStats] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [days, setDays] = useState(30);

  useEffect(() => {
    load();
  }, [days]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [statsRes, analyticsRes] = await Promise.all([
        api.get("/orders/stats"),
        api.get("/reports/analytics", { params: { days } }),
      ]);
      setStats(statsRes.data);
      setAnalytics(analyticsRes.data);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  /* ── Loading skeleton ─────────────────────────────────── */
  if (loading) {
    return (
      <div className="space-y-6 animate-fade-up">
        <div className="flex items-center justify-between">
          <div>
            <div className="skeleton h-6 w-48 mb-2" />
            <div className="skeleton h-4 w-32" />
          </div>
          <div className="skeleton h-9 w-28 rounded-lg" />
        </div>
        <div className="grid grid-cols-5 gap-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="skeleton h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="skeleton h-64 rounded-xl" />
          <div className="skeleton h-64 rounded-xl" />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div className="skeleton h-52 rounded-xl" />
          <div className="skeleton h-52 rounded-xl" />
          <div className="skeleton h-52 rounded-xl" />
        </div>
      </div>
    );
  }

  /* ── Computed values — always from real API, default 0 ── */
  const total = Number(stats?.total ?? 0);
  const delivered = Number(stats?.delivered ?? 0);
  const inTransit = Number(stats?.in_transit ?? 0);
  const rto = Number(stats?.rto ?? 0);
  const totalFreight = Number(stats?.total_freight ?? 0);
  const totalCod = Number(stats?.total_cod ?? 0);

  const deliveryRate = pct(delivered, total);
  const inTransitRate = pct(inTransit, total);
  const rtoRate = pct(rto, total);

/* ── Chart data — format date for UI ───────────────────── */
const chartData = (analytics?.daily ?? []).map((d: any) => {
  const date = new Date(d.day);

  return {
    day: date.toLocaleDateString("en-IN", {
      weekday: "long",
      timeZone: "Asia/Kolkata",
    }),
    Orders: Number(d.orders ?? 0),
    GMV: Number(d.freight ?? 0),
  };
});

  /* ── State table — from API or empty ───────────────────── */
  const stateRows = (analytics?.topStates ?? []).map((s: any, idx: number) => ({
    n: idx + 1,
    state: s.state || "Unknown",
    share: `${Number(s.share ?? 0).toFixed(2)}%`,
    del: `${Number(s.del ?? 0).toFixed(2)}%`,
    rto: `${Number(s.rto ?? 0).toFixed(2)}%`,
  }));

  /* ── Donut data — from API or empty ────────────────────── */
  const paymentDonutItems = (analytics?.byPaymentMode ?? []).map(
    (p: any, idx: number) => {
      const key = String(p.label).toUpperCase();
      return {
        label: key,
        value: Number(p.value),
        color: PAYMENT_COLORS[key] ?? FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length],
      };
    }
  );

  const statusDonutItems = (analytics?.byStatus ?? []).map(
    (s: any, idx: number) => {
      const key = String(s.label).toUpperCase();
      return {
        label: key,
        value: Number(s.value),
        color: STATUS_COLORS[key] ?? FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length],
      };
    }
  );

  // Confirmation status: split by confirmed (non-cancelled/failed) vs others
  const confirmedCount = total - Number(stats?.cancelled ?? 0) - Number(stats?.unprocessed ?? 0);
  const confirmationDonutItems =
    total > 0
      ? [
          {
            label: "CONFIRMED",
            value: Math.max(0, confirmedCount),
            color: "#546B41",
          },
          ...(Number(stats?.cancelled ?? 0) > 0
            ? [{ label: "CANCELLED", value: Number(stats.cancelled), color: "#E2D4B8" }]
            : []),
          ...(Number(stats?.unprocessed ?? 0) > 0
            ? [{ label: "UNPROCESSED", value: Number(stats.unprocessed), color: "#D8CBAE" }]
            : []),
        ].filter((i) => i.value > 0)
      : [];

  /* ═══════════════════════════════════════════════════════ */
  return (
    <div className="space-y-6 animate-fade-up">
      {/* Error banner */}
      {error && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm font-medium text-[#991B1B]">
          <span>⚠️</span> {error}
        </div>
      )}

      {/* Page header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-[#2F3A22] tracking-tight">
            Analytics
          </h1>
          <p className="text-[15px] text-[#8A9270] mt-1">
            Get detailed insights about your store.
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex gap-3.5 items-end flex-wrap">
        <div className="ml-auto flex gap-3 items-end">
          <div>
            <div className="text-[13px] text-[#8A9270] mb-1.5 font-medium">
              Date Range ({days}d)
            </div>
            <div className="flex bg-white border border-[#E2D4B8] rounded-lg overflow-hidden shadow-sm">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  onClick={() => setDays(d)}
                  className={`px-3 py-1.5 text-sm font-mono-nb transition-colors ${
                    days === d
                      ? "bg-[#546B41] text-[#FFF8EC]"
                      : "text-[#8A9270] hover:bg-[#FFF8EC]"
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 5 Stat Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <StatCard
          label="Total Orders"
          value={total.toLocaleString("en-IN")}
          subLabel="Failed to Sync"
          subValue="0"
          accent="#546B41"
          icon="▤"
        />
        <StatCard
          label="GMV"
          value={fmtCurrency(totalCod)}
          // subLabel="COD Collected"
          // subValue={fmtCurrency(totalCod)}
          accent="#6F7E50"
          icon="₹"
        />
        <StatCard
          label="In Transit %"
          value={inTransitRate}
          subLabel="Orders In Transit"
          subValue={inTransit.toLocaleString("en-IN")}
          accent="#7E8C5A"
          icon="⛟"
        />
        <StatCard
          label="Delivery %"
          value={deliveryRate}
          subLabel="Orders Delivered"
          subValue={delivered.toLocaleString("en-IN")}
          accent="#546B41"
          icon="✓"
        />
        <StatCard
          label="RTO %"
          value={rtoRate}
          subLabel="Orders RTO"
          subValue={rto.toLocaleString("en-IN")}
          accent="#A9842E"
          icon="↺"
        />
      </div>

      {/* Charts & State Table Row */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4">
        {/* Orders & GMV Chart */}
        <div style={cardStyle}>
          <div style={{ fontSize: "18px", fontWeight: 600, color: "#2F3A22" }}>
            Orders &amp; GMV
          </div>
          <div style={{ fontSize: "14px", color: "#8A9270", marginTop: "2px" }}>
            Growth and Revenue Analysis (Last {days} days)
          </div>

          {chartData.length === 0 ? (
            <div
              style={{
                height: "288px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#8A9270",
                fontSize: "15px",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <span style={{ fontSize: "36px", opacity: 0.3 }}>📦</span>
              <span>No order data for this period</span>
              <span style={{ fontSize: "13px" }}>
                Create your first order to see analytics
              </span>
            </div>
          ) : (
            <div className="h-72 mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={chartData}
                  margin={{ top: 20, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#EADFC8"
                  />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 13, fill: "#8A9270", fontFamily: "IBM Plex Mono" }}
                    dy={10}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 13, fill: "#8A9270", fontFamily: "IBM Plex Mono" }}
                    dx={-10}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      border: "1px solid #E2D4B8",
                      background: "#FFF8EC",
                      fontFamily: "IBM Plex Mono",
                    }}
                    labelStyle={{ color: "#6B7556", fontWeight: "bold" }}
                  />
                  <Bar dataKey="GMV" fill="#546B41" radius={[3, 3, 0, 0]} barSize={36} />
                  <Line
                    type="monotone"
                    dataKey="Orders"
                    stroke="#2F3A22"
                    strokeWidth={2.5}
                    dot={{ fill: "#2F3A22", r: 4 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}

          <div style={{ display: "flex", gap: "18px", marginTop: "8px", fontSize: "14px", color: "#8A9270" }}>
            <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ width: "10px", height: "10px", borderRadius: "2px", background: "#2F3A22" }} />
              Orders
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ width: "10px", height: "10px", borderRadius: "2px", background: "#546B41" }} />
              GMV (Freight)
            </span>
          </div>
        </div>

        {/* Delivery by State */}
        <div style={cardStyle}>
          <div style={{ fontSize: "18px", fontWeight: 600, color: "#2F3A22" }}>
            Delivery by State
          </div>

          {stateRows.length === 0 ? (
            <div
              style={{
                marginTop: "20px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "column",
                gap: "8px",
                color: "#8A9270",
                fontSize: "15px",
                minHeight: "200px",
              }}
            >
              <span style={{ fontSize: "36px", opacity: 0.3 }}>🗺️</span>
              <span>No state data yet</span>
              <span style={{ fontSize: "13px" }}>
                Ship orders to see delivery by state
              </span>
            </div>
          ) : (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "24px 1fr 80px 80px 80px",
                  gap: "6px",
                  marginTop: "16px",
                  fontSize: "12px",
                  color: "#8A9270",
                  textTransform: "uppercase",
                  letterSpacing: ".5px",
                  padding: "0 4px 8px",
                  borderBottom: "1px solid #EADFC8",
                }}
              >
                <div>#</div>
                <div>STATE</div>
                <div>SHARE</div>
                <div>DEL%</div>
                <div>RTO%</div>
              </div>
              {stateRows.map((s: any) => (
                <div
                  key={s.n}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "24px 1fr 80px 80px 80px",
                    gap: "6px",
                    alignItems: "center",
                    padding: "9px 4px",
                    borderBottom: "1px solid #F6EEDB",
                    fontSize: "14px",
                  }}
                >
                  <div style={{ color: "#8A9270", fontFamily: "'IBM Plex Mono', monospace" }}>
                    {s.n}
                  </div>
                  <div style={{ color: "#2F3A22", fontWeight: 500 }}>{s.state}</div>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", color: "#2F3A22" }}>
                    {s.share}
                  </div>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", color: "#546B41", fontWeight: 600 }}>
                    {s.del}
                  </div>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", color: "#A9842E", fontWeight: 600 }}>
                    {s.rto}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {/* 3 Donut Charts */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: "16px",
          marginTop: "18px",
        }}
      >
        <DonutCard
          title="Orders by Payment Mode"
          items={paymentDonutItems}
          emptyMsg="No payment data yet"
          cellPrefix="pay"
        />
        <DonutCard
          title="Orders by Confirmation Status"
          items={confirmationDonutItems}
          emptyMsg="No confirmation data yet"
          cellPrefix="conf"
        />
        <DonutCard
          title="Confirmed Orders by Order Status"
          items={statusDonutItems}
          emptyMsg="No status data yet"
          cellPrefix="stat"
        />
      </div>
    </div>
  );
}
