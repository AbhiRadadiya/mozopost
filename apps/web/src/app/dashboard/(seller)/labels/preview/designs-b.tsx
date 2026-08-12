"use client";

/**
 * Previews for templates 7–11.
 *
 * Two of these are colour designs and one is a 4x4in label; template 10 lays
 * several shipments out on an A4 sheet, so its preview shows two so the cut
 * line and the second card are visible rather than implied.
 */

import { BADGES, BadgeIcon, BadgeStrip, Bars, Contents, K, Mono, PayBar, PreviewData, PreviewProps, Qr, returnLine, summary } from "./shared";

const ACCENT = "#c67139";
const CREAM = "#fbf1e2";
const OLIVE = "#7a8a5e";
const HAIR = "#d5cec6";

const SHEET = "w-[400px] h-[600px] bg-white text-black overflow-hidden";

/** 7 — Brand band */
export function BrandBand({ data, opts }: PreviewProps) {
  return (
    <div className={`${SHEET} flex flex-col`}>
      <div className="flex items-center justify-between px-[14px] py-[11px]" style={{ background: ACCENT }}>
        <span className="font-bold text-[17px] tracking-[-0.02em] text-white">{data.courierName}</span>
      </div>

      <div className="px-[14px] pt-[9px]">
        <K className="opacity-100" >
          <span style={{ color: "#8a4a1f" }}>AWB · Air waybill</span>
        </K>
        <div className="flex gap-[8px] mt-[5px]">
          <Bars h={52} className="flex-1" />
          {opts.showQr && <Qr size={52} />}
        </div>
        <Mono className="block text-[14px] font-semibold tracking-[0.16em] text-center mt-[5px]">
          {data.awbGrouped}
        </Mono>
      </div>

      <div className="mx-[14px] mt-[10px] px-[12px] py-[9px] rounded-[14px]" style={{ background: CREAM }}>
        <K className="opacity-100">
          <span style={{ color: "#8a4a1f" }}>Deliver to</span>
        </K>
        <div className="font-bold text-[16px] leading-tight mt-[5px]">{data.toName}</div>
        <div className="text-[11.5px] leading-[1.5] mt-[4px]">
          {data.toAddressFull} — <b>{data.toPincode}</b>
        </div>
        {opts.showMobile && <Mono className="block text-[11px] mt-[5px]">{data.toPhone}</Mono>}
      </div>

      {opts.showRouting && (
        <div className="flex gap-[8px] mx-[14px] mt-[7px]">
          <div className="flex-1 px-[10px] py-[7px] rounded-[12px] border" style={{ borderColor: HAIR }}>
            <K>Route</K>
            <div className="font-bold text-[15px] mt-[4px]">{data.routeCode}</div>
          </div>
          <div className="flex-1 px-[10px] py-[7px] rounded-[12px] border min-w-0" style={{ borderColor: HAIR }}>
            <K>Sort · weight</K>
            <div className="font-bold text-[11px] mt-[4px] truncate">{data.sortCode}</div>
            <div className="font-bold text-[11px]">{data.weight} kg</div>
          </div>
        </div>
      )}

      <div className="flex items-end gap-[12px] px-[14px] pt-[8px]">
        <div className="flex-1 min-w-0">
          <K>Order</K>
          <Bars h={32} className="mt-[4px]" />
          <Mono className="block text-[10px] tracking-[0.1em] mt-[3px]">{data.orderId}</Mono>
        </div>
        <div className="text-right shrink-0">
          <K className="text-right">Shipped</K>
          <div className="font-semibold text-[11px] mt-[4px]">{data.date}</div>
        </div>
      </div>

      <div className="px-[14px] pt-[8px] flex-1 min-h-0">
        {opts.showProductName && (
          <>
            <div className="flex justify-between">
              <K>{summary(data)}</K>
              <K>Seller pack</K>
            </div>
            <div className="mt-[5px]">
              <Contents data={data} />
            </div>
          </>
        )}
      </div>

      <div
        className="flex items-center justify-between mx-[14px] px-[14px] py-[8px] rounded-full text-white"
        style={{ background: OLIVE }}
      >
        <span className="font-bold text-[12px] leading-none tracking-[0.12em]">
          {data.isCod ? "COLLECTABLE AMOUNT" : data.payShort}
        </span>
        <Mono className={`font-bold ${data.payAmount.startsWith("Rs.") ? "text-[17px]" : "text-[9px]"}`}>
          {data.payAmount}
        </Mono>
      </div>

      {opts.showBadges && (
        <div className="flex gap-[6px] px-[14px] pt-[8px] flex-wrap">
          {BADGES.map((b) => (
            <div
              key={b.key}
              className="flex items-center gap-[4px] px-[9px] py-[4px] rounded-full"
              style={{ background: "#eef0e6" }}
            >
              <BadgeIcon d={b.d} size={10} stroke="#556040" />
              <span
                className="font-bold text-[8px] leading-none tracking-[0.05em] uppercase whitespace-nowrap"
                style={{ color: "#556040" }}
              >
                {b.label}
              </span>
            </div>
          ))}
        </div>
      )}
      {opts.showReturnAddress && (
        <div className="px-[14px] pt-[7px] pb-[9px]">
          <K>Return to</K>
          <div className="text-[9.5px] leading-[1.4] mt-[2px]">{returnLine(data)}</div>
        </div>
      )}
    </div>
  );
}

/** 8 — Compact (4x4) */
export function Compact({ data, opts }: PreviewProps) {
  return (
    <div className="w-[400px] h-[400px] bg-white text-black overflow-hidden flex flex-col">
      <div className="flex items-center justify-between px-[10px] py-[5px] border-b-[1.5px] border-black">
        <span className="font-bold text-[12px]">{data.courierName}</span>
        <Mono className="text-[9px] font-semibold uppercase">{`${data.dateShort} · ${data.weight}KG`}</Mono>
      </div>

      <div className="flex border-b border-black">
        <div className="flex-1 px-[10px] py-[6px] border-r border-black min-w-0">
          <K>AWB</K>
          <div className="flex gap-[6px] mt-[3px]">
            <Bars h={38} className="flex-1" />
            {opts.showQr && <Qr size={38} />}
          </div>
          <Mono className="block text-[11px] font-semibold tracking-[0.12em] mt-[3px]">{data.awbGrouped}</Mono>
        </div>
        {opts.showRouting && (
          <div className="w-[92px] shrink-0 px-[8px] py-[6px] text-center flex flex-col justify-center">
            <K className="text-center">Route</K>
            <div className="font-bold text-[18px] mt-[3px]">{data.routeCode}</div>
            <Mono className="text-[9px] font-bold mt-[3px] truncate">{data.sortCode}</Mono>
          </div>
        )}
      </div>

      <div className="flex flex-1 min-h-0 border-b border-black">
        <div className="flex-1 px-[10px] py-[6px] border-r border-black min-w-0">
          <K>To</K>
          <div className="font-bold text-[13px] leading-tight mt-[3px]">{data.toName}</div>
          <div className="text-[9.5px] leading-[1.35] mt-[2px]">{data.toAddressFull}</div>
          <div className="flex items-baseline gap-[8px] mt-[3px]">
            <Mono className="text-[11.5px] font-bold">{data.toPincode}</Mono>
            {opts.showMobile && <Mono className="text-[9.5px]">{data.toPhone}</Mono>}
          </div>
          {opts.showReturnAddress && (
            <div className="mt-[5px] pt-[5px] border-t border-dashed border-black/40">
              <K>From</K>
              <div className="text-[8.5px] leading-[1.35] mt-[2px]">{returnLine(data)}</div>
            </div>
          )}
        </div>
        {opts.showProductName && (
          <div className="w-[92px] shrink-0 px-[8px] py-[6px]">
            <K>Contents</K>
            <div className="mt-[3px]">
              <Contents data={data} size={8} gap={1} />
            </div>
            <Mono className="block text-[8.5px] mt-[4px] pt-[4px] border-t border-black/25">
              {data.unitCount} units / {data.skuCount} SKU
            </Mono>
          </div>
        )}
      </div>

      <div className="flex items-stretch border-b border-black">
        <div className="flex-1 px-[10px] py-[5px] border-r border-black min-w-0">
          <K>Order no.</K>
          <Bars h={18} className="mt-[3px]" />
          <Mono className="block text-[8.5px] tracking-[0.08em] mt-[2px]">{data.orderId}</Mono>
        </div>
        <div className="w-[132px] shrink-0 bg-black text-white flex flex-col items-center justify-center px-[6px]">
          <span className="font-bold text-[8.5px] leading-none tracking-[0.12em] text-center">
            {data.isCod ? "COLLECTABLE AMOUNT" : data.payShort}
          </span>
          <Mono className={`font-bold mt-[3px] ${data.payAmount.startsWith("Rs.") ? "text-[14px]" : "text-[8px]"}`}>
            {data.payAmount}
          </Mono>
        </div>
      </div>

      {opts.showBadges && (
        <div className="px-[10px] py-[5px]">
          <BadgeStrip size={12} gap={10} labels={false} />
        </div>
      )}
    </div>
  );
}

/** 9 — Airy, seller-forward */
export function Airy({ data, opts }: PreviewProps) {
  return (
    <div className={`${SHEET} flex flex-col p-[16px] gap-[9px]`}>
      <div className="flex items-center justify-between">
        <div>
          <K>Carrier</K>
          <div className="font-bold text-[14px] mt-[4px]">{data.courierName}</div>
        </div>
        <div className="text-right">
          <K className="text-right">Ship date</K>
          <div className="font-semibold text-[12px] mt-[4px]">{data.date}</div>
        </div>
      </div>

      <div>
        <div className="flex gap-[9px]">
          <Bars h={66} className="flex-1" />
          {opts.showQr && <Qr size={66} />}
        </div>
        <div className="flex justify-between items-baseline mt-[5px]">
          <K>AWB</K>
          <Mono className="text-[13.5px] font-semibold tracking-[0.14em]">{data.awbGrouped}</Mono>
        </div>
      </div>

      <div className="h-[1px]" style={{ background: "rgba(32,30,29,.15)" }} />

      <div>
        <div className="flex justify-between items-baseline">
          <K>Ship to</K>
          {opts.showRouting && <Mono className="text-[11px] font-bold">{data.routeCode}</Mono>}
        </div>
        <div className="font-bold text-[22px] leading-[1.15] mt-[6px]">{data.toName}</div>
        <div className="text-[12px] leading-[1.6] mt-[6px]" style={{ color: "#3a3735" }}>
          {data.toAddressFull} <b>{data.toPincode}</b>
        </div>
        {opts.showMobile && (
          <Mono className="block text-[11.5px] mt-[6px]" style={{ color: "#3a3735" }}>
            {data.toPhone}
          </Mono>
        )}
      </div>

      <div className="flex gap-[10px]">
        <div className="flex-1 min-w-0">
          <K>Order</K>
          <Mono className="block text-[11px] font-semibold mt-[4px]">{data.orderId}</Mono>
          <Bars h={26} className="mt-[4px]" />
        </div>
        <div
          className="w-[120px] shrink-0 px-[10px] py-[8px] rounded-[14px] text-white flex flex-col justify-center"
          style={{ background: data.isCod ? ACCENT : OLIVE }}
        >
          <div className="font-bold text-[8px] leading-none tracking-[0.14em]">{data.payShort}</div>
          <Mono className={`font-semibold mt-[4px] ${data.payAmount.startsWith("Rs.") ? "text-[13px]" : "text-[8px]"}`}>
            {data.payAmount}
          </Mono>
        </div>
      </div>

      <div className="h-[1px]" style={{ background: "rgba(32,30,29,.15)" }} />

      <div className="flex-1 min-h-0">
        {opts.showProductName && (
          <>
            <div className="flex justify-between">
              <K>Contents</K>
              <K>{`${data.unitCount} units · ${data.weight} kg`}</K>
            </div>
            <div className="mt-[6px]">
              <Contents data={data} size={11} gap={4} />
            </div>
          </>
        )}
      </div>

      {opts.showBadges && (
        <div className="px-[12px] py-[11px] rounded-[16px]" style={{ background: CREAM }}>
          <K className="opacity-100">
            <span style={{ color: "#8a4a1f" }}>{data.brandName} promises</span>
          </K>
          <div className="flex mt-[9px]">
            {BADGES.map((b) => (
              <div key={b.key} className="flex-1 flex flex-col items-center gap-[5px] text-center">
                <BadgeIcon d={b.d} size={22} stroke={ACCENT} />
                <span
                  className="font-semibold text-[8px] leading-[1.25] uppercase tracking-[0.04em]"
                  style={{ color: "#8a4a1f" }}
                >
                  {b.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {opts.showReturnAddress && (
        <div className="text-[9px] leading-[1.45]" style={{ color: "#6b6663" }}>
          Return to {returnLine(data)}
        </div>
      )}
    </div>
  );
}

/** One label on the A4 sheet: address left, machine-readable half right. */
function SheetCard({ data, opts }: PreviewProps) {
  return (
    <div className="flex-1 border border-black flex flex-col min-h-0">
      <div className="flex items-center justify-between px-[14px] py-[8px] border-b-[1.5px] border-black">
        <span className="font-bold text-[15px]">{data.courierName}</span>
        <Mono className="text-[10px] font-semibold">{`BOOKED ${data.dateNumeric} · ${data.weight} KG`}</Mono>
      </div>
      <div className="flex flex-1 min-h-0">
        <div className="flex-1 px-[14px] py-[12px] border-r border-black flex flex-col min-w-0">
          <div className="flex justify-between items-baseline">
            <K>Deliver to</K>
            {opts.showRouting && (
              <Mono className="text-[11px] font-bold">{data.routeCode} · {data.sortCode}</Mono>
            )}
          </div>
          <div className="font-bold text-[17px] leading-tight mt-[5px]">{data.toName}</div>
          <div className="text-[12px] leading-[1.5] mt-[4px]">{data.toAddressFull}</div>
          <div className="flex items-baseline gap-[12px] mt-[5px]">
            <Mono className="text-[15px] font-bold tracking-[0.1em]">{data.toPincode}</Mono>
            {opts.showMobile && <Mono className="text-[11px]">{data.toPhone}</Mono>}
          </div>
          {opts.showReturnAddress && (
            <div className="mt-[12px] pt-[10px] border-t border-dashed border-black/40">
              <K>Return / seller</K>
              <div className="text-[10px] leading-[1.45] mt-[3px]">{returnLine(data)}</div>
            </div>
          )}
          {opts.showBadges && (
            <div className="mt-auto pt-[10px]">
              <BadgeStrip size={13} gap={12} textSize={8} />
            </div>
          )}
        </div>
        <div className="w-[250px] shrink-0 flex flex-col">
          <div className="px-[12px] py-[10px] border-b border-black">
            <K>AWB</K>
            <div className="flex gap-[7px] mt-[4px]">
              <Bars h={44} className="flex-1" />
              {opts.showQr && <Qr size={44} />}
            </div>
            <Mono className="block text-[11.5px] font-semibold tracking-[0.12em] text-center mt-[3px]">
              {data.awbGrouped}
            </Mono>
          </div>
          <div className="px-[12px] py-[10px] border-b border-black">
            <K>Order</K>
            <Bars h={26} className="mt-[4px]" />
            <Mono className="block text-[9.5px] tracking-[0.08em] text-center mt-[3px]">{data.orderId}</Mono>
          </div>
          <div className="px-[12px] py-[10px] border-b border-black flex-1 min-h-0">
            {opts.showProductName && (
              <>
                <K>{`Contents · ${data.unitCount} units`}</K>
                <div className="mt-[4px]">
                  <Contents data={data} size={10} gap={2} />
                </div>
              </>
            )}
          </div>
          <PayBar data={data} />
        </div>
      </div>
    </div>
  );
}

/** 10 — A4 sheet */
export function A4Sheet({ data, opts }: PreviewProps) {
  return (
    <div className="w-[640px] h-[905px] bg-white text-black overflow-hidden p-[24px] flex flex-col">
      <div className="flex justify-between items-baseline pb-[10px]">
        <K>{`${data.returnName} · manifest ${data.date}`}</K>
        <K>Sheet 1 of 1</K>
      </div>
      <div className="flex-1 flex flex-col min-h-0">
        <SheetCard data={data} opts={opts} />
        <div className="flex items-center gap-[10px] py-[11px]">
          <div className="flex-1 border-t-[1.5px] border-dashed border-black/45" />
          <K>Cut here</K>
          <div className="flex-1 border-t-[1.5px] border-dashed border-black/45" />
        </div>
        <SheetCard data={data} opts={opts} />
      </div>
    </div>
  );
}

/** 11 — Scan-first */
export function ScanFirst({ data, opts }: PreviewProps) {
  return (
    <div className={`${SHEET} flex flex-col`}>
      <div className="px-[14px] pt-[11px] pb-[9px] bg-black text-white">
        <div className="flex justify-between items-baseline">
          <span className="font-bold text-[7.5px] tracking-[0.16em] opacity-75">AWB — SCAN THIS</span>
          <span className="font-bold text-[9px] tracking-[0.12em] uppercase">{data.courierName}</span>
        </div>
        <div className="mt-[7px] p-[6px] bg-white flex gap-[6px]">
          <Bars h={54} className="flex-1" />
          {opts.showQr && <Qr size={54} />}
        </div>
        <Mono className="block text-[15px] font-bold tracking-[0.18em] text-center mt-[6px]">
          {data.awbGrouped}
        </Mono>
      </div>

      <div className="flex items-stretch border-b border-black">
        <div className="flex-1 px-[14px] py-[10px] border-r border-black">
          <K>Carrier</K>
          <div className="font-bold text-[13px] mt-[4px]">{data.courierName}</div>
        </div>
        {opts.showRouting && (
          <div className="w-[118px] shrink-0 px-[12px] py-[10px] text-center">
            <K className="text-center">Route</K>
            <div className="font-bold text-[15px] mt-[4px]">{data.routeCode}</div>
          </div>
        )}
      </div>

      <div className="px-[14px] py-[9px] border-b border-black">
        <K>Ship to</K>
        <div className="font-bold text-[19px] leading-tight mt-[4px]">{data.toName}</div>
        <div className="text-[12px] leading-[1.5] mt-[4px]">{data.toAddressFull}</div>
        <div className="flex items-baseline gap-[14px] mt-[6px]">
          <Mono className="text-[19px] font-bold tracking-[0.1em]">{data.toPincode}</Mono>
          {opts.showMobile && <Mono className="text-[11.5px]">{data.toPhone}</Mono>}
        </div>
      </div>

      <div className="flex border-b border-black">
        <div className="flex-1 px-[14px] py-[9px] border-r border-black">
          <K>Order number</K>
          <Bars h={34} className="mt-[4px]" />
          <Mono className="block text-[10.5px] tracking-[0.1em] mt-[3px]">{data.orderId}</Mono>
        </div>
        <div className="w-[118px] shrink-0 px-[12px] py-[9px] text-center flex flex-col justify-center">
          <K className="text-center">Weight · date</K>
          <div className="font-semibold text-[11px] leading-[1.4] mt-[4px]">
            {data.weight} kg
            <br />
            {data.date}
          </div>
        </div>
      </div>

      <div className="px-[14px] py-[8px] border-b border-black flex-1 min-h-0">
        {opts.showProductName && (
          <>
            <div className="flex justify-between">
              <K>Contents</K>
              <K>{summary(data)}</K>
            </div>
            <div className="mt-[5px]">
              <Contents data={data} />
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-between px-[14px] py-[8px] border-b border-black">
        <div className="font-bold text-[13px] leading-none tracking-[0.1em] px-[12px] py-[5px] border-[2.5px] border-black rounded-full">
          {data.payShort}
        </div>
        <div className="text-right">
          <K className="text-right">{data.isCod ? "Collectable amount" : "Nothing to collect"}</K>
          <Mono className={`block font-bold mt-[2px] ${data.payAmount.startsWith("Rs.") ? "text-[20px]" : "text-[10px]"}`}>
            {data.payAmount}
          </Mono>
        </div>
      </div>

      {(opts.showReturnAddress || opts.showBadges) && (
        <div className="flex items-center justify-between gap-[12px] px-[14px] py-[8px]">
          {opts.showReturnAddress && (
            <div className="text-[9px] leading-[1.45] min-w-0">Return to {returnLine(data)}</div>
          )}
          {opts.showBadges && (
            <div className="shrink-0">
              <BadgeStrip size={15} gap={7} labels={false} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export type { PreviewData };
