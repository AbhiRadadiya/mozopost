"use client";

/**
 * Shared sidebar pieces for all three panels (Seller, Master Admin, Super Admin).
 *
 * These used to be copy-pasted into each layout and had drifted apart — the
 * collapsed state lost the logo, the collapse chevron rendered filled black,
 * and the Logout button used a different gap/padding/icon-width than the nav
 * items so its label never lined up with them.
 *
 * Geometry contract — every row in the sidebar must use:
 *     px-3   gap-3   icon inside <SidebarIconSlot>  (w-5, centred)
 * which puts every label at the same x offset: 12 + 20 + 12 = 44px.
 * `SIDEBAR_ROW` below encodes it — use it for nav links too.
 */

import React from "react";

/** Shared row geometry so nav links, help links and Logout all align. */
export const SIDEBAR_ROW =
  "flex items-center gap-3 rounded-[9px] px-3 py-2.5 transition-colors duration-150";

export const SIDEBAR_WIDTH = { collapsed: "68px", expanded: "236px" } as const;

/** Fixed-width icon column — keeps every label at the same x offset. */
export function SidebarIconSlot({ children }: { children: React.ReactNode }) {
  return <span className="flex w-5 shrink-0 items-center justify-center">{children}</span>;
}

/**
 * The Mozopost logo mark.
 *
 * The mark's bars are green, so on the green sidebar it needs the cream plate
 * behind it (`plate`). On the cream loading screens the plate would disappear
 * into the page, so those pass `plate={false}` and show the mark on its own.
 */
export function BrandMark({
  size = 34,
  plate = true,
}: {
  size?: number;
  plate?: boolean;
}) {
  const markWidth = plate ? Math.round(size * 0.62) : size;

  const img = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo-mark.png"
      alt="Mozopost"
      className="h-auto object-contain"
      style={{ width: markWidth }}
    />
  );

  if (!plate) return img;

  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-[9px] bg-[#FFF8EC] shadow-sm"
      style={{ width: size, height: size }}
    >
      {img}
    </span>
  );
}

/**
 * Brand header. Collapsed shows the "MP" mark which doubles as the expand
 * button, so the sidebar never loses its branding and there is only ever one
 * control in the 68px rail.
 */
export function SidebarBrand({
  collapsed,
  onToggle,
  label,
}: {
  collapsed: boolean;
  onToggle: () => void;
  /** Panel name shown under the logo — "Admin", "Super Admin". Omit for Seller. */
  label?: string;
}) {
  return (
    <div
      className={`flex shrink-0 items-center border-b border-[rgba(255,255,255,0.2)] px-3 ${
        collapsed ? "justify-center" : "justify-between gap-2"
      }`}
      style={{ minHeight: 62 }}
    >
      {collapsed ? (
        <button
          onClick={onToggle}
          title="Expand sidebar"
          aria-label="Expand sidebar"
          className="shrink-0 cursor-pointer bg-transparent transition-transform hover:scale-105"
        >
          <BrandMark size={34} />
        </button>
      ) : (
        <>
          <div className="flex min-w-0 flex-col gap-[3px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-cream.png"
              alt="Mozopost"
              className="h-[26px] w-auto object-contain drop-shadow-sm"
            />
            {label && (
              <span className="truncate text-[9.5px] font-bold uppercase tracking-[0.14em] text-[rgba(255,255,255,0.7)]">
                {label}
              </span>
            )}
          </div>
          {/* `bg-*` is explicit because globals.css gives every <button> the
              cream page background — without it the chevron sits on cream. */}
          <button
            onClick={onToggle}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md bg-[rgba(255,255,255,0.12)] text-[rgba(255,255,255,0.9)] transition-colors hover:bg-[rgba(255,255,255,0.24)] hover:text-white"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}

/** Pinned footer action. Same geometry as a nav row so the label lines up. */
export function SidebarLogout({
  collapsed,
  onLogout,
  /** Set false when another bordered footer block already sits above it. */
  divider = true,
}: {
  collapsed: boolean;
  onLogout: () => void;
  divider?: boolean;
}) {
  return (
    <div
      className={`shrink-0 px-2.5 pb-2.5 ${divider ? "border-t border-[rgba(255,255,255,0.2)] pt-2.5" : "pt-0.5"}`}
    >
      <button
        onClick={onLogout}
        title={collapsed ? "Logout" : undefined}
        className={`${SIDEBAR_ROW} w-full cursor-pointer bg-transparent text-white hover:bg-[rgba(255,255,255,0.18)] active:bg-[rgba(255,255,255,0.25)] ${
          collapsed ? "justify-center" : ""
        }`}
      >
        <SidebarIconSlot>
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
        </SidebarIconSlot>
        {!collapsed && (
          <span className="text-[13.5px] font-semibold tracking-wide">Logout</span>
        )}
      </button>
    </div>
  );
}

/** Multi-path outline icon used by every nav item. */
export function SidebarNavIcon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {d
        .split("M")
        .filter(Boolean)
        .map((seg, i) => (
          <path key={i} d={`M${seg}`} />
        ))}
    </svg>
  );
}
