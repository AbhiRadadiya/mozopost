"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/store/auth";
import {
  BrandMark,
  SIDEBAR_ROW,
  SIDEBAR_WIDTH,
  SidebarBrand,
  SidebarIconSlot,
  SidebarLogout,
  SidebarNavIcon,
} from "@/components/layout/Sidebar";

/* ── Nav Structure ───────────────────────────────────────── */
const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      {
        href: "/dashboard/admin",
        label: "Dashboard",
        icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6",
      },
      {
        href: "/dashboard/admin/merchants",
        label: "Sellers",
        icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z",
      },
      {
        href: "/dashboard/admin/kyc",
        label: "KYC Verification",
        icon: "M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2",
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        href: "/dashboard/admin/ndr-mgmt",
        label: "NDR Management",
        icon: "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z",
      },
      {
        href: "/dashboard/admin/pickups-mgmt",
        label: "Pickup Mgmt",
        icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
      },
      {
        href: "/dashboard/admin/disputes",
        label: "Weight Disputes",
        icon: "M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3",
      },
      {
        href: "/dashboard/admin/tickets",
        label: "Support Tickets",
        icon: "M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9",
      },
      {
        href: "/dashboard/admin/couriers",
        label: "Couriers",
        icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
      },
    ],
  },
  {
    label: "Finance & Pricing",
    items: [
      {
        href: "/dashboard/admin/base-rate",
        label: "Base Rate",
        icon: "M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
      },
      {
        href: "/dashboard/admin/cod",
        label: "COD & Wallets",
        icon: "M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z",
      },
      {
        href: "/dashboard/admin/credit",
        label: "Credit Mgmt",
        icon: "M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z",
      },
    ],
  },
  {
    label: "Analytics",
    items: [
      {
        href: "/dashboard/admin/reports",
        label: "Analytics & P&L",
        icon: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
      },
    ],
  },
  {
    label: "System & Configuration",
    items: [
      // {
      //   href: "/dashboard/admin/translations",
      //   label: "Address Translation",
      //   icon: "M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.782 3 18.128",
      // },
      {
        href: "/dashboard/admin/referrals",
        label: "Referrals",
        icon: "M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1",
      },
      {
        href: "/dashboard/admin/smtp",
        label: "SMTP & Email",
        icon: "M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
      },
      {
        href: "/dashboard/admin/staff",
        label: "Staff Management",
        icon: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
      },
      {
        href: "/dashboard/admin/careers",
        label: "Job Applications",
        icon: "M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
      },
    ],
  },
];



/* NavIcon lives in components/layout/Sidebar so all three panels share it. */

/* ── Layout ──────────────────────────────────────────────── */
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading, fetchMe, logout } = useAuthStore();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);
  useEffect(() => {
    if (!loading && !user) router.replace("/login");
    if (!loading && user && user.role === "seller")
      router.replace("/dashboard");
    if (!loading && user && user.role === "super_admin")
      router.replace("/dashboard/superadmin");
  }, [loading, user, router]);

  if (loading || !user || user.role === "seller") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FFF8EC]">
        <div className="flex flex-col items-center gap-3">
          <BrandMark size={52} plate={false} />
          <div className="text-sm text-[#8A9270] font-medium animate-pulse-soft">
            Loading Admin Panel...
          </div>
        </div>
      </div>
    );
  }

  const navGroups = NAV_GROUPS;
  const W = collapsed ? SIDEBAR_WIDTH.collapsed : SIDEBAR_WIDTH.expanded;

  return (
    <div className="flex min-h-screen bg-[#FFF8EC]">
      {/* ── SIDEBAR ─────────────────────────────────────── */}
      <aside
        style={{
          width: W,
          minWidth: W,
          background: "linear-gradient(180deg, #5C7347, #4A5F37)",
          transition: "width 0.22s cubic-bezier(0.4,0,0.2,1)",
        }}
        className="sticky top-0 z-30 flex h-screen max-h-screen shrink-0 flex-col overflow-hidden text-white"
      >
        <SidebarBrand
          collapsed={collapsed}
          onToggle={() => setCollapsed(!collapsed)}
          label="Admin"
        />

        {/* ── Nav List (Scrollable Area) ── */}
        <nav className="custom-scrollbar min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
          {navGroups.map((group) => (
            <div key={group.label} className="mb-1">
              {collapsed && (
                <div className="mx-1 mt-1 border-t border-[rgba(255,255,255,0.15)] pb-1" />
              )}
              {group.items.map((item) => {
                const active =
                  pathname === item.href ||
                  (item.href !== "/dashboard/admin" &&
                    pathname.startsWith(item.href));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    className={`${SIDEBAR_ROW} group ${collapsed ? "justify-center" : ""} ${
                      active
                        ? "bg-[rgba(255,255,255,0.22)] font-bold text-white"
                        : "font-normal text-[rgba(255,255,255,0.85)] hover:bg-[rgba(255,255,255,0.14)] hover:text-white"
                    }`}
                  >
                    <SidebarIconSlot>
                      <span
                        className={`transition-colors ${active ? "text-white" : "text-[rgba(255,255,255,0.75)] group-hover:text-white"}`}
                      >
                        <SidebarNavIcon d={item.icon} />
                      </span>
                    </SidebarIconSlot>
                    {!collapsed && (
                      <span
                        className={`truncate text-[13.5px] leading-none ${active ? "font-bold text-white" : ""}`}
                      >
                        {item.label}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <SidebarLogout collapsed={collapsed} onLogout={logout} />
      </aside>

      {/* ── MAIN ────────────────────────────────────────── */}
      <main className="flex-1 min-w-0 overflow-x-hidden flex flex-col bg-[#FFF8EC]">
        {/* ── Top bar ── */}
        <header className="sticky top-0 z-20 flex items-center justify-between px-6 py-3 bg-[#FFF8EC] border-b border-[#EADFC8]">
          <div className="flex items-center gap-3">
            <div>
              <div className="text-sm font-bold text-[#2F3A22]">
                Admin Panel
              </div>
              <div className="text-xs text-[#8A9270] font-mono-nb">
                {new Date().toLocaleDateString("en-IN", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* User chip */}
            <div className="flex items-center gap-2 pl-3 border-l border-[#EADFC8]">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-sm"
                style={{
                  background:
                    "linear-gradient(135deg, #546B41 0%, #3C4E2D 100%)",
                }}
              >
                {(user.firstName || user.email || "A")[0].toUpperCase()}
              </div>
              <div className="hidden sm:block">
                <div className="text-xs font-bold text-[#2F3A22] leading-tight">
                  {user.firstName} {user.lastName}
                </div>
                <div className="text-[10px] text-[#8A9270] capitalize font-medium">
                  {user.role.replace("_", " ")}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* ── Page content ── */}
        <div className="flex-1 p-6">{children}</div>
      </main>
    </div>
  );
}
