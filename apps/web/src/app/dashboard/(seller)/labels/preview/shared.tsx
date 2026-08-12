"use client";

/**
 * The pieces every label preview is built from.
 *
 * The previews exist so a seller can see a template before committing to it,
 * which means they have to show the same fields, in the same places, that the
 * PDF draws — the old screen offered seven designs the generator could only
 * render three of, so four of them printed as something else entirely.
 *
 * Sample values only. A preview must never show a real customer's name or
 * address: this screen is open on a shared laptop far more often than a label
 * ever is.
 */

import { CSSProperties, ReactNode } from "react";

/** Everything a template places. Mirrors `LabelData` on the API. */
export interface PreviewData {
  courierName: string;
  courierService: string;
  awbGrouped: string;
  orderId: string;
  date: string;
  dateNumeric: string;
  dateShort: string;
  weight: string;
  toName: string;
  toAddressFull: string;
  toCity: string;
  toState: string;
  toPincode: string;
  toPhone: string;
  routeCode: string;
  sortCode: string;
  isCod: boolean;
  payLabel: string;
  payShort: string;
  payAmount: string;
  items: { name: string; qty: number }[];
  unitCount: number;
  skuCount: number;
  brandName: string;
  returnName: string;
  returnAddress: string;
  returnPhone: string;
  returnGstin: string;
}

/** Mirrors `LabelOptions` on the API — one flag per switchable block. */
export interface PreviewOptions {
  showOrderValue: boolean;
  showMobile: boolean;
  showCustomerAddress: boolean;
  showReturnAddress: boolean;
  showProductName: boolean;
  showQr: boolean;
  showRouting: boolean;
  showBadges: boolean;
}

export interface PreviewProps {
  data: PreviewData;
  opts: PreviewOptions;
}

/**
 * The sample shipment, with the sender details filled in from what the seller
 * has typed so those fields update as they edit.
 *
 * `senderName` is already resolved by the caller: the custom brand name when
 * that switch is on, the registered business name when it is off — the same
 * choice the generator makes, so the preview names the same sender the label
 * will.
 */
export function sampleData(
  senderName: string,
  returnAddress: string,
  opts: PreviewOptions,
): PreviewData {
  const brandName = senderName;
  const street = "402, Sunrise Residency, 14th Cross, HSR Layout Sector 6";
  const locality = "Bengaluru, Karnataka";
  return {
    courierName: "Delhivery",
    courierService: "",
    awbGrouped: "8912 3456 7890 1",
    orderId: "MP2608000517",
    date: "11 Aug 2026",
    dateNumeric: "11.08.2026",
    dateShort: "11.08.26",
    weight: "1.240",
    toName: "Ananya Sharma",
    toAddressFull: opts.showCustomerAddress ? `${street}, ${locality}` : locality,
    toCity: "Bengaluru",
    toState: "Karnataka",
    toPincode: "560102",
    toPhone: opts.showMobile ? "+91 98450 22147" : "",
    routeCode: "560102",
    sortCode: "BENGALURU",
    isCod: true,
    payLabel: "CASH ON DELIVERY",
    payShort: "COD",
    payAmount: opts.showOrderValue ? "Rs. 1,248.00" : "COLLECT ON DELIVERY",
    items: [
      { name: "Cold-Pressed Coconut Oil 500ml", qty: 2 },
      { name: "Beeswax Wrap Set, 3 pc", qty: 1 },
      { name: "Terracotta Planter, Small", qty: 1 },
    ],
    unitCount: 4,
    skuCount: 3,
    brandName: brandName || "Little Acre Goods",
    returnName: brandName || "Little Acre Goods",
    returnAddress: returnAddress || "Plot 22, Sarjapur Industrial Estate, Bengaluru 560099",
    returnPhone: "+91 80 4712 9900",
    returnGstin: "29AAFCL2201R1ZP",
  };
}

/** The small uppercase caption above nearly every block. */
export const K = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`font-bold text-[7.5px] leading-none tracking-[0.13em] uppercase opacity-[0.62] ${className}`}>
    {children}
  </div>
);

export const Mono = ({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  /** Needed for the rotated captions of template 4, which set `writingMode`. */
  style?: CSSProperties;
}) => (
  <span className={`font-mono ${className}`} style={style}>
    {children}
  </span>
);

/**
 * A stand-in for the barcode.
 *
 * The real one is generated from the AWB at print time; a preview only has to
 * show that a barcode of about this size lands here, so a repeating gradient
 * costs nothing and cannot be mistaken for a scannable code.
 */
export const Bars = ({ h = 56, className = "" }: { h?: number; className?: string }) => (
  <div
    className={className}
    style={{
      height: h,
      background:
        "repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 4px,#000 4px 5px,#fff 5px 8px,#000 8px 11px,#fff 11px 12px,#000 12px 13px,#fff 13px 16px,#000 16px 18px,#fff 18px 21px,#000 21px 24px,#fff 24px 25px)",
    }}
  />
);

export const Qr = ({ size = 56 }: { size?: number }) => (
  <div
    className="shrink-0"
    style={{
      width: size,
      height: size,
      background: "repeating-conic-gradient(#000 0% 25%, #fff 0% 50%)",
      backgroundSize: `${Math.max(4, size / 7)}px ${Math.max(4, size / 7)}px`,
      border: "2px solid #000",
    }}
  />
);

/** The four badges, drawn from the same 24x24 paths the PDF strokes. */
export const BADGES = [
  {
    key: "eco",
    label: "Eco-friendly",
    d: ["M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z", "M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"],
  },
  {
    key: "cruelty_free",
    label: "Cruelty-free",
    d: ["M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"],
  },
  {
    key: "fragile",
    label: "Fragile",
    d: ["m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z", "M12 9v4", "M12 17h.01"],
  },
  {
    key: "made_in_india",
    label: "Made in India",
    d: ["M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z", "M4 22v-7"],
  },
];

export const BadgeIcon = ({ d, size = 12, stroke = "#000" }: { d: string[]; size?: number; stroke?: string }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={stroke}
    strokeWidth="2.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="shrink-0"
  >
    {d.map((path, i) => (
      <path key={i} d={path} />
    ))}
  </svg>
);

export const BadgeStrip = ({
  size = 12,
  labels = true,
  gap = 11,
  stroke = "#000",
  textSize = 7.5,
}: {
  size?: number;
  labels?: boolean;
  gap?: number;
  stroke?: string;
  textSize?: number;
}) => (
  <div className="flex items-center" style={{ gap }}>
    {BADGES.map((b) => (
      <div key={b.key} className="flex items-center gap-[4px]">
        <BadgeIcon d={b.d} size={size} stroke={stroke} />
        {labels && (
          <span
            className="font-bold leading-none tracking-[0.05em] uppercase whitespace-nowrap"
            style={{ fontSize: textSize, color: stroke }}
          >
            {b.label}
          </span>
        )}
      </div>
    ))}
  </div>
);

/** The contents manifest: name left, quantity right. */
export const Contents = ({
  data,
  size = 10.5,
  gap = 3,
}: {
  data: PreviewData;
  size?: number;
  gap?: number;
}) => (
  <div className="flex flex-col" style={{ gap }}>
    {data.items.map((item, i) => (
      <div key={i} className="flex justify-between gap-[8px]" style={{ fontSize: size, lineHeight: 1.35 }}>
        <span className="truncate">{item.name}</span>
        <Mono className="font-semibold shrink-0">x{item.qty}</Mono>
      </div>
    ))}
  </div>
);

export const summary = (d: PreviewData) => `${d.unitCount} units · ${d.skuCount} SKU`;

export const returnLine = (d: PreviewData) =>
  [d.returnName, d.returnAddress, d.returnPhone, d.returnGstin && `GSTIN ${d.returnGstin}`]
    .filter(Boolean)
    .join(" · ");

/** The reversed-out payment bar shared by most designs. */
export const PayBar = ({ data, className = "" }: { data: PreviewData; className?: string }) => (
  <div className={`flex items-center justify-between bg-black text-white px-[12px] py-[9px] ${className}`}>
    <span className="font-bold text-[11px] leading-none tracking-[0.12em]">
      {data.isCod ? "COLLECTABLE AMOUNT" : data.payShort}
    </span>
    <Mono className={`font-bold shrink-0 ${data.payAmount.startsWith("Rs.") ? "text-[16px]" : "text-[9px]"}`}>
      {data.payAmount}
    </Mono>
  </div>
);
