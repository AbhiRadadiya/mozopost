"use client";

/**
 * Previews for templates 1–6.
 *
 * Each is a 400x600 canvas — the same pixel grid the PDF generator draws
 * against, at 100px to the inch — so a block that sits 12px from the edge here
 * sits 12px from the edge on the printed label.
 */

import { Bars, BadgeStrip, Contents, K, Mono, PayBar, PreviewProps, Qr, returnLine, summary } from "./shared";

const SHEET = "w-[400px] h-[600px] bg-white text-black overflow-hidden";

/** 1 — Carrier spine */
export function CarrierSpine({ data, opts }: PreviewProps) {
  return (
    <div className={`${SHEET} flex`}>
      <div className="w-[38px] border-r-2 border-black flex items-center justify-center shrink-0">
        <div
          className="font-bold text-[15px] tracking-[0.06em] whitespace-nowrap"
          style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
        >
          {data.courierName}
        </div>
      </div>
      <div className="flex-1 flex flex-col min-w-0">
        <div className="px-[12px] pt-[9px] pb-[8px] border-b border-black">
          <div className="flex justify-between">
            <K>AWB number</K>
            <K>{`${data.date} · ${data.weight} kg`}</K>
          </div>
          <div className="flex gap-[8px] mt-[5px]">
            <Bars h={56} className="flex-1" />
            {opts.showQr && <Qr size={56} />}
          </div>
          <Mono className="block text-[14px] font-semibold tracking-[0.16em] text-center mt-[4px]">
            {data.awbGrouped}
          </Mono>
        </div>

        <div className="px-[12px] py-[10px] border-b border-black">
          <div className="flex justify-between items-baseline">
            <K>Ship to</K>
            {opts.showRouting && <Mono className="text-[11px] font-bold">{data.routeCode}</Mono>}
          </div>
          <div className="font-bold text-[17px] leading-tight mt-[5px]">{data.toName}</div>
          <div className="text-[11.5px] leading-[1.5] mt-[3px]">{data.toAddressFull}</div>
          <div className="flex items-baseline gap-[14px] mt-[5px]">
            <Mono className="text-[18px] font-bold tracking-[0.08em]">{data.toPincode}</Mono>
            {opts.showMobile && <Mono className="text-[11px]">{data.toPhone}</Mono>}
          </div>
        </div>

        <div className="px-[12px] py-[9px] border-b border-black">
          <K>Order number</K>
          <Bars h={30} className="mt-[4px]" />
          <Mono className="block text-[10px] tracking-[0.1em] mt-[3px]">{data.orderId}</Mono>
        </div>

        {opts.showProductName && (
          <div className="px-[12px] py-[9px] border-b border-black flex-1 min-h-0">
            <div className="flex justify-between">
              <K>Contents</K>
              <K>{summary(data)}</K>
            </div>
            <div className="mt-[5px]">
              <Contents data={data} />
            </div>
          </div>
        )}
        {!opts.showProductName && <div className="flex-1" />}

        <PayBar data={data} />
        {opts.showBadges && (
          <div className="px-[12px] py-[6px] border-b border-black">
            <BadgeStrip />
          </div>
        )}
        {opts.showReturnAddress && (
          <div className="px-[12px] py-[7px]">
            <K>Return to</K>
            <div className="text-[9.5px] leading-[1.4] mt-[2px]">{returnLine(data)}</div>
          </div>
        )}
      </div>
    </div>
  );
}

/** 2 — Waybill form */
export function WaybillForm({ data, opts }: PreviewProps) {
  return (
    <div className={`${SHEET} flex flex-col border-2 border-black`}>
      <div className="flex items-center justify-between px-[10px] py-[6px] border-b-2 border-black">
        <span className="font-bold text-[13px]">{data.courierName}</span>
        <Mono className="text-[9.5px] font-semibold tracking-[0.08em]">{`DOMESTIC · ${data.dateNumeric}`}</Mono>
      </div>

      <div className="px-[10px] py-[7px] border-b border-black">
        <K>01 — Airway bill no.</K>
        <div className="flex gap-[8px] mt-[4px]">
          <Bars h={52} className="flex-1" />
          {opts.showQr && <Qr size={52} />}
        </div>
        <Mono className="block text-[13px] font-semibold tracking-[0.16em] text-center mt-[3px]">
          {data.awbGrouped}
        </Mono>
      </div>

      <div className="flex border-b border-black">
        <div className="flex-1 px-[10px] py-[7px] border-r border-black min-w-0">
          <K>02 — Consignee</K>
          <div className="font-bold text-[14px] leading-tight mt-[4px]">{data.toName}</div>
          <div className="text-[10.5px] leading-[1.45] mt-[3px]">{data.toAddressFull}</div>
        </div>
        <div className="w-[118px] flex flex-col shrink-0">
          <div className="px-[9px] py-[7px] border-b border-black">
            <K>03 — PIN</K>
            <Mono className="block text-[16px] font-bold mt-[3px]">{data.toPincode}</Mono>
          </div>
          {opts.showMobile && (
            <div className="px-[9px] py-[7px] flex-1">
              <K>04 — Phone</K>
              <Mono className="block text-[10.5px] mt-[3px] break-all">{data.toPhone}</Mono>
            </div>
          )}
        </div>
      </div>

      <div className="flex border-b border-black">
        {opts.showRouting && (
          <>
            <div className="flex-1 px-[10px] py-[7px] border-r border-black">
              <K>05 — Route</K>
              <div className="font-bold text-[14px] mt-[4px]">{data.routeCode}</div>
            </div>
            <div className="flex-1 px-[10px] py-[7px] border-r border-black min-w-0">
              <K>06 — Sort</K>
              <div className="font-bold text-[14px] mt-[4px] truncate">{data.sortCode}</div>
            </div>
          </>
        )}
        <div className="w-[118px] px-[9px] py-[7px] shrink-0">
          <K>07 — Weight</K>
          <div className="font-bold text-[14px] mt-[4px]">{data.weight} kg</div>
        </div>
      </div>

      <div className="px-[10px] py-[7px] border-b border-black">
        <K>08 — Order reference</K>
        <div className="flex items-end gap-[10px] mt-[4px]">
          <Bars h={28} className="flex-1" />
          <Mono className="text-[10.5px] font-semibold tracking-[0.06em]">{data.orderId}</Mono>
        </div>
      </div>

      <div className="px-[10px] py-[7px] border-b border-black flex-1 min-h-0">
        {opts.showProductName && (
          <>
            <K>09 — Declared contents</K>
            <div className="mt-[5px]">
              <Contents data={data} />
            </div>
          </>
        )}
      </div>

      <div className="flex border-b border-black">
        <div className="flex-1 px-[10px] py-[7px] border-r border-black">
          <K>10 — Payment</K>
          <div className="font-bold text-[13px] mt-[4px]">{data.payLabel}</div>
        </div>
        <div className="w-[150px] px-[10px] py-[7px] bg-black text-white shrink-0">
          <div className="font-bold text-[8px] leading-none tracking-[0.1em] uppercase opacity-70">
            11 — {data.isCod ? "Collectable amount" : data.payShort}
          </div>
          <Mono className={`block font-bold mt-[3px] ${data.payAmount.startsWith("Rs.") ? "text-[16px]" : "text-[9px]"}`}>
            {data.payAmount}
          </Mono>
        </div>
      </div>

      <div className="flex">
        <div className="flex-1 px-[10px] py-[7px] border-r border-black min-w-0">
          {opts.showReturnAddress && (
            <>
              <K>12 — Return address</K>
              <div className="text-[9px] leading-[1.4] mt-[3px]">{returnLine(data)}</div>
            </>
          )}
        </div>
        {opts.showBadges && (
          <div className="w-[118px] px-[9px] py-[7px] shrink-0">
            <K>13 — Marks</K>
            <div className="mt-[5px]">
              <BadgeStrip size={14} gap={6} labels={false} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** 3 — Rules only */
export function RulesOnly({ data, opts }: PreviewProps) {
  return (
    <div className={`${SHEET} flex flex-col p-[18px] gap-[10px]`}>
      <div className="flex justify-between items-baseline">
        <span className="font-bold text-[12px] tracking-[0.04em]">{data.courierName}</span>
        <Mono className="text-[9.5px] uppercase">{data.date}</Mono>
      </div>
      <div>
        <div className="flex gap-[9px]">
          <Bars h={60} className="flex-1" />
          {opts.showQr && <Qr size={60} />}
        </div>
        <div className="flex justify-between items-baseline mt-[4px]">
          <K>AWB</K>
          <Mono className="text-[13px] font-semibold tracking-[0.14em]">{data.awbGrouped}</Mono>
        </div>
      </div>
      <div className="h-[2px] bg-black" />
      <div>
        <div className="font-bold text-[26px] leading-[1.05] tracking-[-0.02em]">{data.toName}</div>
        <div className="text-[12px] leading-[1.55] mt-[8px]">{data.toAddressFull}</div>
        {opts.showMobile && <Mono className="block text-[11.5px] mt-[6px]">{data.toPhone}</Mono>}
        <Mono className="block text-[38px] font-bold tracking-[0.04em] leading-none mt-[6px]">{data.toPincode}</Mono>
      </div>
      <div className="h-[1px] bg-black" />
      <div className="flex justify-between items-end">
        <div>
          <K>Order</K>
          <Mono className="block text-[10.5px] font-semibold mt-[3px]">{data.orderId}</Mono>
          <Bars h={24} className="w-[150px] mt-[4px]" />
        </div>
        {opts.showRouting && (
          <div className="text-right">
            <K className="text-right">Route · weight</K>
            <div className="font-bold text-[13px] leading-[1.35] mt-[3px]">
              {data.routeCode}
              <br />
              {data.weight} kg · {data.unitCount} units
            </div>
          </div>
        )}
      </div>
      <div className="flex-1 min-h-0">
        {opts.showProductName && (
          <>
            <div className="flex justify-between">
              <K>Contents</K>
              <K>{summary(data)}</K>
            </div>
            <div className="mt-[4px]">
              <Contents data={data} size={11} />
            </div>
          </>
        )}
      </div>
      <div className="h-[2px] bg-black" />
      <div className="flex justify-between items-baseline">
        <span className="font-bold text-[14px] tracking-[0.12em]">{data.payShort}</span>
        <span className="font-semibold text-[12px]">{data.payAmount}</span>
      </div>
      {opts.showBadges && <BadgeStrip size={14} gap={14} labels={false} />}
      {opts.showReturnAddress && (
        <div className="text-[9px] leading-[1.45]">Return to {returnLine(data)}</div>
      )}
    </div>
  );
}

/** 4 — Edge scan */
export function EdgeScan({ data, opts }: PreviewProps) {
  return (
    <div className={`${SHEET} flex`}>
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center justify-between px-[12px] py-[8px] border-b-2 border-black">
          <span className="font-bold text-[14px]">{data.courierName}</span>
          <Mono className="text-[9.5px] font-semibold uppercase">{data.dateShort}</Mono>
        </div>
        <div className="px-[12px] py-[12px] border-b border-black">
          <K>Ship to</K>
          <div className="font-bold text-[20px] leading-tight mt-[5px]">{data.toName}</div>
          <div className="text-[12px] leading-[1.55] mt-[5px]">{data.toAddressFull}</div>
          <Mono className="block text-[28px] font-bold tracking-[0.05em] leading-none mt-[6px]">
            {data.toPincode}
          </Mono>
          {opts.showMobile && <Mono className="block text-[11.5px] mt-[5px]">{data.toPhone}</Mono>}
        </div>
        {opts.showRouting && (
          <div className="flex border-b border-black">
            <div className="flex-1 px-[12px] py-[8px] border-r border-black">
              <K>Route</K>
              <div className="font-bold text-[16px] mt-[4px]">{data.routeCode}</div>
            </div>
            <div className="w-[120px] px-[12px] py-[8px] shrink-0">
              <K>Sort · weight</K>
              <div className="font-bold text-[10px] leading-[1.4] mt-[4px] truncate">{data.sortCode}</div>
              <div className="font-bold text-[10px] leading-[1.4]">{data.weight} kg</div>
            </div>
          </div>
        )}
        <div className="px-[12px] py-[9px] border-b border-black flex-1 min-h-0">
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
        <PayBar data={data} />
        {opts.showBadges && (
          <div className="px-[12px] py-[6px] border-b border-black">
            <BadgeStrip />
          </div>
        )}
        {opts.showReturnAddress && (
          <div className="px-[12px] py-[7px]">
            <K>Return to</K>
            <div className="text-[9.5px] leading-[1.4] mt-[2px]">{returnLine(data)}</div>
          </div>
        )}
      </div>

      <div className="w-[96px] shrink-0 border-l-2 border-black flex flex-col">
        {opts.showQr && (
          <div className="px-[8px] pt-[10px] pb-[8px] border-b border-black flex flex-col items-center gap-[4px]">
            <Qr size={78} />
            <K>Scan to track</K>
          </div>
        )}
        <div className="flex-1 px-[8px] py-[10px] border-b border-black flex gap-[6px] items-stretch">
          <div
            className="font-bold text-[7.5px] tracking-[0.14em] uppercase opacity-[0.62]"
            style={{ writingMode: "vertical-rl" }}
          >
            AWB
          </div>
          <div
            className="flex-1"
            style={{
              background:
                "repeating-linear-gradient(180deg,#000 0 2px,#fff 2px 4px,#000 4px 5px,#fff 5px 8px,#000 8px 11px,#fff 11px 12px,#000 12px 13px,#fff 13px 16px)",
            }}
          />
          <Mono className="text-[11px] font-semibold tracking-[0.1em]" style={{ writingMode: "vertical-rl" }}>
            {data.awbGrouped}
          </Mono>
        </div>
        <div className="h-[170px] px-[8px] py-[10px] flex gap-[6px] items-stretch">
          <div
            className="font-bold text-[7.5px] tracking-[0.14em] uppercase opacity-[0.62]"
            style={{ writingMode: "vertical-rl" }}
          >
            Order
          </div>
          <div
            className="flex-1"
            style={{
              background:
                "repeating-linear-gradient(180deg,#000 0 3px,#fff 3px 5px,#000 5px 6px,#fff 6px 9px,#000 9px 12px,#fff 12px 13px,#000 13px 15px,#fff 15px 19px)",
            }}
          />
          <Mono className="text-[9.5px] tracking-[0.08em]" style={{ writingMode: "vertical-rl" }}>
            {data.orderId}
          </Mono>
        </div>
      </div>
    </div>
  );
}

/** 5 — Tear-off copy */
export function TearOff({ data, opts }: PreviewProps) {
  return (
    <div className={`${SHEET} flex flex-col`}>
      <div className="flex items-center justify-between px-[12px] py-[8px] border-b-2 border-black">
        <span className="font-bold text-[14px]">{data.courierName}</span>
        <Mono className="text-[9.5px] font-semibold uppercase">{`${data.dateShort} · ${data.weight} KG`}</Mono>
      </div>

      <div className="px-[12px] py-[9px] border-b border-black">
        <K>AWB number</K>
        <div className="flex gap-[8px] mt-[5px]">
          <Bars h={56} className="flex-1" />
          {opts.showQr && <Qr size={56} />}
        </div>
        <Mono className="block text-[14px] font-semibold tracking-[0.16em] text-center mt-[4px]">
          {data.awbGrouped}
        </Mono>
      </div>

      <div className="flex border-b border-black">
        <div className="flex-1 px-[12px] py-[9px] border-r border-black min-w-0">
          <K>Ship to</K>
          <div className="font-bold text-[16px] leading-tight mt-[4px]">{data.toName}</div>
          <div className="text-[11px] leading-[1.45] mt-[3px]">{data.toAddressFull}</div>
          <div className="flex items-baseline gap-[12px] mt-[4px]">
            <Mono className="text-[16px] font-bold">{data.toPincode}</Mono>
            {opts.showMobile && <Mono className="text-[10.5px]">{data.toPhone}</Mono>}
          </div>
        </div>
        {opts.showRouting && (
          <div className="w-[96px] shrink-0 px-[10px] py-[9px] text-center flex flex-col justify-center">
            <K className="text-center">Route</K>
            <div className="font-bold text-[17px] mt-[4px]">{data.routeCode}</div>
            <Mono className="text-[10px] font-bold mt-[3px] truncate">{data.sortCode}</Mono>
          </div>
        )}
      </div>

      <div className="px-[12px] py-[8px] border-b border-black flex-1 min-h-0">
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

      <PayBar data={data} />
      {opts.showBadges && (
        <div className="px-[12px] py-[6px]">
          <BadgeStrip />
        </div>
      )}

      <div className="flex items-center gap-[8px] px-[12px] pb-[4px]">
        <div className="flex-1 border-t-2 border-dashed border-black" />
        <K>Tear · seller copy</K>
        <div className="flex-1 border-t-2 border-dashed border-black" />
      </div>
      <div className="flex items-center gap-[10px] px-[12px] pt-[4px] pb-[10px]">
        <div className="w-[118px] shrink-0">
          <Bars h={26} />
          <Mono className="block text-[8.5px] tracking-[0.06em] mt-[2px]">{data.orderId}</Mono>
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-[10px] leading-[1.3]">
            {[data.returnName, data.toName, data.isCod ? `${data.payAmount} COD` : "Prepaid"].join(" · ")}
          </div>
          {opts.showReturnAddress && (
            <div className="text-[8.5px] leading-[1.4] mt-[2px]">Return: {returnLine(data)}</div>
          )}
        </div>
      </div>
    </div>
  );
}

/** 6 — Classic thermal */
export function ClassicThermal({ data, opts }: PreviewProps) {
  return (
    <div className={`${SHEET} flex flex-col`}>
      <div className="flex items-center justify-between px-[12px] py-[8px] border-b-2 border-black">
        <span className="font-bold text-[17px] leading-none">{data.courierName}</span>
        <div className="text-right">
          <K className="text-right">Service</K>
          <div className="font-bold text-[10px] mt-[2px] uppercase">{data.payShort}</div>
        </div>
      </div>

      <div className="px-[12px] pt-[10px] pb-[8px] border-b border-black">
        <K>AWB number</K>
        <div className="flex gap-[8px] mt-[5px]">
          <Bars h={58} className="flex-1" />
          {opts.showQr && <Qr size={58} />}
        </div>
        <Mono className="block text-[14px] font-semibold tracking-[0.16em] text-center mt-[4px]">
          {data.awbGrouped}
        </Mono>
      </div>

      <div className="flex border-b border-black">
        <div className="flex-1 px-[12px] py-[9px] border-r border-black min-w-0">
          <K>Ship to</K>
          <div className="font-bold text-[15px] leading-tight mt-[4px]">{data.toName}</div>
          <div className="text-[11px] leading-[1.45] mt-[3px]">{data.toAddressFull}</div>
          <Mono className="block text-[13px] font-bold mt-[4px]">{data.toPincode}</Mono>
          {opts.showMobile && <Mono className="block text-[11px] mt-[2px]">{data.toPhone}</Mono>}
        </div>
        {opts.showRouting && (
          <div className="w-[104px] shrink-0 px-[8px] py-[9px] flex flex-col items-center justify-center text-center">
            <K>Route</K>
            <div className="font-bold text-[20px] mt-[5px]">{data.routeCode}</div>
            <Mono className="text-[10px] mt-[6px] pt-[5px] border-t border-black w-full truncate">
              SORT {data.sortCode}
            </Mono>
          </div>
        )}
      </div>

      <div className="flex border-b border-black">
        <div className="flex-1 px-[12px] py-[8px] border-r border-black">
          <K>Order number</K>
          <Bars h={30} className="mt-[4px]" />
          <Mono className="block text-[10px] tracking-[0.1em] mt-[3px]">{data.orderId}</Mono>
        </div>
        <div className="w-[104px] shrink-0 p-[8px] text-center">
          <K className="text-center">Ship date</K>
          <div className="font-semibold text-[11px] leading-[1.3] mt-[5px]">{data.date}</div>
          <K className="text-center mt-[7px]">Weight</K>
          <div className="font-semibold text-[11px] leading-[1.3] mt-[3px]">{data.weight} kg</div>
        </div>
      </div>

      <div className="px-[12px] py-[8px] border-b border-black flex-1 min-h-0">
        {opts.showProductName && (
          <>
            <div className="flex justify-between">
              <K>Contents</K>
              <K>{summary(data)}</K>
            </div>
            <div className="mt-[6px]">
              <Contents data={data} />
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-between px-[12px] py-[9px] bg-black text-white">
        <span className="font-bold text-[13px] leading-none tracking-[0.1em]">{data.payLabel}</span>
        <Mono className={`font-bold ${data.payAmount.startsWith("Rs.") ? "text-[15px]" : "text-[9px]"}`}>
          {data.payAmount}
        </Mono>
      </div>

      {opts.showBadges && (
        <div className="px-[12px] py-[7px] border-b border-black">
          <BadgeStrip size={13} gap={12} textSize={8} />
        </div>
      )}
      {opts.showReturnAddress && (
        <div className="px-[12px] py-[7px]">
          <K>Return to</K>
          <div className="text-[9.5px] leading-[1.4] mt-[3px]">{returnLine(data)}</div>
        </div>
      )}
    </div>
  );
}
