"use client";

import { useState, useEffect, useRef } from "react";
import { Modal } from "@/components/ui/Modal";
import * as XLSX from "xlsx";
// Style-capable fork, used only to colour the failed-rows download. The
// community build of `xlsx` silently drops cell styles when writing.
import * as XLSXStyle from "xlsx-js-style";
import { api, apiErrorMessage } from "@/lib/api";
import { failedSheet, ImportFormat, ImportRow, parseSheet, toDto } from "./importFormats";

/** Big enough for a very large despatch, small enough not to hang the tab. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** The API refuses more than this in one request. */
const MAX_ROWS = 500;

export type WarehouseState = "loading" | "ready" | "empty" | "error";

/**
 * Why the upload button is unavailable, or empty when it is not.
 *
 * One place decides, so the button's own `disabled` and the message beside it
 * cannot disagree — a greyed-out button with no reason given is what sent a
 * seller looking for a bug that was not there.
 */
export function uploadBlockedReason(state: WarehouseState, selectedWarehouseId: string): string {
  if (state === "loading") return "Loading your pickup addresses…";
  if (state === "error") return "Could not load your pickup addresses";
  if (state === "empty") return "Add a pickup address before uploading orders";
  if (!selectedWarehouseId) return "Choose a pickup address above";
  return "";
}

interface ParsedRow {
  row: number;
  orderId: string;
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  weight: number;
  mode: string;
  cod: number;
  status: "valid" | "error";
  error?: string;
  /** Valid, but something was assumed — shown so the seller can check it. */
  warned?: boolean;
  dto?: any; // The payload to send
  /** The original values, used to rebuild the row in the failed-rows download. */
  source?: ImportRow;
}

export function BulkUploadModal({
  open,
  onClose,
  onSuccess
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [validated, setValidated] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [processing, setProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>("");
  /**
   * Whether a pickup address is available at all.
   *
   * Nothing can be uploaded without one, and a new seller has none. The upload
   * button was simply disabled with no explanation and the warehouse dropdown
   * was hidden when the list was empty, so there was nothing on screen saying
   * what was missing or where to go and fix it.
   */
  const [warehouseState, setWarehouseState] = useState<WarehouseState>("loading");
  const [fileError, setFileError] = useState("");
  /** Duplicate references found before upload, awaiting the seller's answer. */
  const [dupPrompt, setDupPrompt] = useState<{ refs: string[]; rows: number } | null>(null);
  const [summary, setSummary] = useState<{ uploaded: number; skipped: number; failed: number; total: number } | null>(null);
  /** Which layout the uploaded file turned out to be. */
  const [format, setFormat] = useState<ImportFormat | null>(null);

  useEffect(() => {
    if (open) {
      loadWarehouses();
      // Reset state
      setRows([]);
      setValidated(false);
      setDragActive(false);
      setFileError("");
      setDupPrompt(null);
      setSummary(null);
      setFormat(null);
      setWarehouseState("loading");
    }
  }, [open]);

  async function loadWarehouses() {
    setWarehouseState("loading");
    try {
      const { data } = await api.get("/warehouses");
      const list = data.warehouses ?? [];
      setWarehouses(list);
      if (list.length > 0) {
        // Their default pickup address if they have marked one, otherwise the
        // first — the same one the courier will be sent to.
        const preferred = list.find((w: any) => w.is_default) ?? list[0];
        setSelectedWarehouseId(preferred.id);
        setWarehouseState("ready");
      } else {
        setSelectedWarehouseId("");
        setWarehouseState("empty");
      }
    } catch {
      // Swallowed before, which left the button disabled and the screen silent.
      setWarehouseState("error");
    }
  }

  function handleFile(file: File) {
    setFileError("");
    // A previous run's counts belong to a previous file.
    setSummary(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError(`${file.name} is ${(file.size / 1024 / 1024).toFixed(1)}MB — the limit is 10MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setFileError("That file could not be read. Please try again.");
    reader.onload = (e) => {
      // A corrupt or non-spreadsheet file throws in here. Left unhandled the
      // modal simply did nothing, which reads as the upload button being broken.
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        // "Order Sheet" by name when the workbook has one, otherwise the first
        // sheet — a store export names its sheet whatever it likes.
        const sheetName =
          workbook.SheetNames.find((n) => n.trim().toLowerCase() === "order sheet") ?? workbook.SheetNames[0];
        const worksheet = sheetName ? workbook.Sheets[sheetName] : undefined;
        if (!worksheet) {
          setFileError("That file has no sheets in it.");
          return;
        }
        // Read as a raw grid: the mozopost sheet has a banner row above its
        // headers, which a keyed read would take for the header row.
        const grid = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: "" });
        if (!grid.length) {
          setFileError("That file has no rows in it.");
          return;
        }
        processSheet(grid);
      } catch {
        setFileError("That file could not be read as a CSV or Excel sheet.");
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function processSheet(grid: unknown[][]) {
    const result = parseSheet(grid);
    if (result.error) {
      setFileError(result.error);
      return;
    }
    if (!result.rows.length) {
      setFileError("That sheet has no order rows in it.");
      return;
    }
    if (result.rows.length > MAX_ROWS) {
      setFileError(
        `That file has ${result.rows.length} orders — the limit is ${MAX_ROWS} per upload. Please split it.`,
      );
      return;
    }

    // References repeated inside this one file, flagged the same way a repeat
    // of a past upload is.
    const seen = new Set<string>();
    const duplicated = new Set<string>();
    for (const row of result.rows) {
      if (row.orderId && seen.has(row.orderId)) duplicated.add(row.orderId);
      if (row.orderId) seen.add(row.orderId);
    }

    const parsed: ParsedRow[] = result.rows.map((row, index) => {
      const warnings = [...row.warnings];
      if (duplicated.has(row.orderId)) warnings.push("Duplicate order ID in this file");

      const dto = toDto(row, selectedWarehouseId);

      return {
        row: index + 1,
        orderId: row.orderId,
        name: row.name,
        phone: row.phone,
        address: row.address1,
        city: row.city,
        state: row.state,
        pincode: row.pincode,
        weight: row.weight,
        mode: row.mode,
        cod: dto.cod_amount,
        status: row.errors.length > 0 ? "error" : "valid",
        error: [...row.errors, ...warnings].join(", "),
        warned: row.errors.length === 0 && warnings.length > 0,
        dto,
        source: row,
      } as ParsedRow;
    });

    setFormat(result.format);
    setRows(parsed);
    setValidated(true);
  }

  const validRows = (): ParsedRow[] => rows.filter((r) => r.status === "valid");

  const blockedReason = uploadBlockedReason(warehouseState, selectedWarehouseId);

  async function startUpload() {
    const valid = validRows();
    if (!valid.length) return;

    setProcessing(true);
    setFileError("");
    try {
      const refs = valid.map((r) => r.orderId).filter(Boolean);
      const { data } = await api.post("/orders/bulk-upload/duplicates", { references: refs });
      const already: string[] = data.duplicates ?? [];
      const inFile = valid.filter((r) => r.error?.includes("Duplicate order ID in this file")).map((r) => r.orderId);
      const all = Array.from(new Set([...already, ...inFile]));

      if (all.length) {
        setDupPrompt({ refs: all, rows: valid.filter((r) => all.includes(r.orderId)).length });
        return;
      }
      await upload("skip");
    } catch (err) {
      setFileError(apiErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  }

  async function upload(onDuplicate: "skip" | "allow") {
    setDupPrompt(null);
    setProcessing(true);
    setFileError("");
    try {
      const valid = validRows();
      const orders = valid.map((r) => ({ ...r.dto, warehouse_id: selectedWarehouseId }));
      const { data } = await api.post("/orders/bulk-upload", { orders, on_duplicate: onDuplicate });

      setSummary({ uploaded: data.uploaded ?? 0, skipped: data.skipped ?? 0, failed: data.failed ?? 0, total: data.total ?? orders.length });

      // Anything that did not go in is handed back as a file the seller can
      // correct and re-upload, rather than a count they have to reconcile by
      // hand against a 500-row sheet.
      const rejected = (data.results ?? [])
        .map((res: any, i: number) => ({ res, row: valid[i] }))
        .filter((x: any) => x.res && !x.res.success);
      if (rejected.length) downloadFailed(rejected);

      // We removed onSuccess() from here because the backend now processes
      // orders in a background queue. We will instead trigger onSuccess()
      // when the user clicks 'Done' or 'Close'.
      /**
       * Closes itself when there is nothing left to say.
       *
       * A clean run needs no explanation, so the modal gets out of the way. A
       * run with skipped or rejected rows stays open: the counts and the
       * downloaded file are the only record of what did not go in, and closing
       * over them leaves the seller guessing which orders to chase.
       */
      // The batch has been accepted. Clearing the rows retires the upload
      // button, so a second click cannot post the same orders again. Done only
      // on success — a request that failed should stay retryable without
      // making the seller pick the file a second time.
      setRows([]);
      setValidated(false);

      const uploaded = data.uploaded ?? 0;
      const leftOver = (data.skipped ?? 0) + (data.failed ?? 0);
      if (leftOver === 0 && uploaded > 0) {
        setTimeout(() => {
          if (onSuccess) onSuccess();
          onClose();
        }, 1200);
      }
    } catch (err) {
      setFileError(apiErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  }

  /**
   * The rows that did not upload, as a spreadsheet with the reason beside each
   * one and the whole row shaded red.
   */
  function downloadFailed(rejected: { res: any; row: ParsedRow }[]) {
    const { header, body } = failedSheet(format ?? "shopify", rejected.map(({ res, row }) => ({
      reason: res.duplicate ? "Duplicate order ID — already uploaded" : res.error || "Rejected",
      orderId: row.orderId, name: row.name, phone: row.phone, address: row.address,
      city: row.city, state: row.state, pincode: row.pincode,
      mode: row.mode as "COD" | "Prepaid", cod: row.cod, weight: row.weight,
      items: row.source?.items ?? [], qty: row.source?.qty ?? 1,
    })));

    const ws = XLSXStyle.utils.aoa_to_sheet([header, ...body]);
    const RED = { fill: { fgColor: { rgb: "FFC7CE" } }, font: { color: { rgb: "9C0006" } } };
    const HEAD = { fill: { fgColor: { rgb: "9C0006" } }, font: { color: { rgb: "FFFFFF" }, bold: true } };
    for (let c = 0; c < header.length; c++) {
      const head = ws[XLSXStyle.utils.encode_cell({ r: 0, c })];
      if (head) head.s = HEAD;
      for (let r = 1; r <= body.length; r++) {
        const cell = ws[XLSXStyle.utils.encode_cell({ r, c })];
        if (cell) cell.s = c === 0 ? { ...RED, font: { ...RED.font, bold: true } } : RED;
      }
    }
    ws["!cols"] = header.map((h, i) => ({ wch: i === 0 ? 38 : Math.max(12, h.length + 2) }));

    const wb = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(wb, ws, "Failed");
    XLSXStyle.writeFile(wb, "mozopost_failed_orders.xlsx");
  }

  /**
   * The sample sheet.
   *
   * One sheet only, named "Order Sheet", with the same two header rows the
   * seller's own file has: a banner row grouping the columns, and the field
   * names beneath it. The columns are reproduced exactly — a sample whose
   * headings drift from the file sellers already fill in is a sample that
   * teaches them to build a file we then reject.
   *
   * Pickup Address Id and Courier ID are kept so an existing file still opens
   * cleanly, but nothing reads them: the pickup warehouse is chosen from the
   * dropdown above, and the courier is picked at Confirm Ship from the seller's
   * own priority list.
   */
  function downloadTemplate() {
    const groupRow = [
      "",
      "Pickup Details",
      "Buyer's Details",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "Order Details",
      "",
      "",
      "",
      "",
      "",
      "",
      "Package Details",
      "",
      "",
      "",
      "Courier Details",
    ];
    const fieldRow = [
      "*Order Id",
      "Pickup Address Id (Optional)",
      "*Buyer's Mobile No.",
      "*Buyer's First Name",
      "Buyer's Last Name (Optional)",
      "Email (Optional)",
      "*Shipping Complete Address",
      "Shipping Address Landmark (Optional)",
      "*Shipping Address Pincode",
      "*Shipping Address City",
      "*Shipping Address State",
      "*Shipping Address Country",
      "Billing Complete Address (Optional)",
      "Billing Landmark (Optional)",
      "Billing Pincode (Optional)",
      "Billing City (Optional)",
      "Billing State (Optional)",
      "Billing Country (Optional)",
      "*Product Name",
      "*Per Unit Price in INR (Inclusive of Tax)",
      "*Product Quantity",
      "*Master SKU",
      "*Payment Method (COD/Prepaid)",
      "*Partial COD (Yes/No)",
      "Paid Amount (Rs.)",
      "*Weight Of Shipment (kg)",
      "*Length (cm)",
      "*Breadth (cm)",
      "*Height (cm)",
      "Courier ID (Optional)",
    ];
    const exampleRow = [
      "Order1111",
      9642,
      9876543210,
      "Martin",
      "Jay",
      "martin@xyz.com",
      "XYZ lane",
      "B Block",
      110030,
      "Delhi",
      "Delhi",
      "India",
      "XYZ lane",
      "B Block",
      110030,
      "Delhi",
      "Delhi",
      "India",
      "BlackTshirt",
      1000,
      2,
      "T-shirt",
      "COD",
      "no",
      "",
      0.5,
      10,
      10,
      10,
      1,
    ];

    const ws = XLSXStyle.utils.aoa_to_sheet([groupRow, fieldRow, exampleRow]);

    // The banner spans the columns it groups, as it does in the seller's file.
    ws["!merges"] = [
      { s: { c: 1, r: 0 }, e: { c: 1, r: 0 } },
      { s: { c: 2, r: 0 }, e: { c: 17, r: 0 } },
      { s: { c: 18, r: 0 }, e: { c: 24, r: 0 } },
      { s: { c: 25, r: 0 }, e: { c: 28, r: 0 } },
      { s: { c: 29, r: 0 }, e: { c: 29, r: 0 } },
    ];
    ws["!cols"] = fieldRow.map((h) => ({ wch: Math.min(34, Math.max(14, String(h).length + 2)) }));

    const BANNER = { fill: { fgColor: { rgb: "2F3A22" } }, font: { color: { rgb: "FFFFFF" }, bold: true } };
    // Mandatory headings are marked with a leading asterisk in the file; they
    // are set apart here too so the difference survives a glance.
    const REQUIRED = { fill: { fgColor: { rgb: "EDF0E4" } }, font: { color: { rgb: "2F3A22" }, bold: true } };
    const OPTIONAL = { fill: { fgColor: { rgb: "FFF8EC" } }, font: { color: { rgb: "6B7556" } } };

    for (let c = 0; c < fieldRow.length; c++) {
      const top = ws[XLSXStyle.utils.encode_cell({ r: 0, c })];
      if (top) top.s = BANNER;
      const cell = ws[XLSXStyle.utils.encode_cell({ r: 1, c })];
      if (cell) cell.s = String(fieldRow[c]).startsWith("*") ? REQUIRED : OPTIONAL;
    }

    const wb = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(wb, ws, "Order Sheet");
    XLSXStyle.writeFile(wb, "mozopost_orders_template.xlsx");
  }

  if (!open) return null;

  /**
   * Asked in its own dialog, above the upload one.
   *
   * Creating a second parcel for an order that already shipped costs real
   * money, so the question is put where it cannot be scrolled past or mistaken
   * for one of the row warnings underneath it.
   */
  const duplicateDialog = (
    <Modal
      isOpen={!!dupPrompt}
      onClose={() => setDupPrompt(null)}
      width="520px"
      headerTheme="danger"
      title={`${dupPrompt?.rows ?? 0} order${dupPrompt?.rows === 1 ? "" : "s"} already exist`}
      subtitle="These order IDs have been uploaded before, or repeat inside this file."
      bodyClassName="p-[24px] bg-[#FFF8EC]"
      footer={
        <div className="flex flex-wrap justify-end gap-2.5 w-full">
          <button
            type="button"
            onClick={() => setDupPrompt(null)}
            disabled={processing}
            className="px-4 py-2.5 rounded-lg text-sm font-semibold text-[#8A9270] hover:text-[#2F3A22] transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => upload("allow")}
            disabled={processing}
            className="px-4 py-2.5 rounded-lg bg-white border border-[#E2D4B8] text-sm font-semibold text-[#2F3A22] hover:border-[#B4623F] hover:text-[#B4623F] transition-colors disabled:opacity-50"
          >
            {processing ? "Uploading..." : "Yes, upload duplicates too"}
          </button>
          <button
            type="button"
            onClick={() => upload("skip")}
            disabled={processing}
            className="px-4 py-2.5 rounded-lg bg-[#546B41] text-sm font-semibold text-[#FFF8EC] hover:bg-[#63794E] transition-colors disabled:opacity-50"
          >
            {processing ? "Uploading..." : "No, keep only one of each"}
          </button>
        </div>
      }
    >
      <div className="rounded-xl border border-[#EADFC8] bg-white px-4 py-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#8A9270]">Order IDs</div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(dupPrompt?.refs ?? []).slice(0, 12).map((ref) => (
            <span
              key={ref}
              className="px-2 py-1 rounded-md bg-[#FDF0F0] border border-[#F0C0C0] text-[12px] font-semibold text-[#9C2B2B]"
            >
              {ref}
            </span>
          ))}
          {(dupPrompt?.refs.length ?? 0) > 12 && (
            <span className="px-2 py-1 text-[12px] font-semibold text-[#8A9270]">
              +{(dupPrompt?.refs.length ?? 0) - 12} more
            </span>
          )}
        </div>
      </div>
      <div className="mt-3.5 text-[13px] leading-relaxed text-[#6B7556]">
        Uploading them again creates a <b className="text-[#2F3A22]">second parcel for the same order</b>. Choosing
        “keep only one of each” uploads the rest and hands the duplicates back as a file you can check.
      </div>
    </Modal>
  );

  return (
    <>
    {duplicateDialog}
    <Modal
      isOpen={open}
      onClose={onClose}
      width="900px"
      title={
        <div className="flex items-center gap-3">
          Bulk Upload
          <span className="px-2.5 py-1 bg-[#EDF0E4] text-[#546B41] text-[10px] font-bold uppercase tracking-widest rounded-full">
            CSV / EXCEL
          </span>
        </div>
      }
      subtitle="Upload multiple orders at once using Shopify export or our template."
      bodyClassName="bg-[#FFF8EC]"
      footer={
        <div className="flex justify-end gap-3 w-full">
          <button
            type="button"
            onClick={() => {
              if (onSuccess) onSuccess();
              onClose();
            }}
            className={
              summary
                ? "px-5 py-2.5 rounded-lg bg-[#546B41] text-sm font-semibold text-[#FFF8EC] hover:bg-[#63794E] transition-colors"
                : "px-5 py-2.5 rounded-lg border border-[#E2D4B8] bg-white text-sm font-semibold text-[#6B7556] hover:bg-[#FFF8EC] transition-colors"
            }
          >
            {summary ? "Done" : "Close"}
          </button>
          {validated && rows.filter((r) => r.status === "valid").length > 0 && (
            <div className="flex items-center gap-3">
              {/* Why the button cannot be pressed, beside the button itself —
                  a control that is greyed out with no reason given reads as a
                  fault in the page. */}
              {blockedReason && (
                <span className="text-[12.5px] font-medium text-[#9C2B2B]">{blockedReason}</span>
              )}
              <button
                onClick={startUpload}
                disabled={!!blockedReason || processing}
                title={blockedReason || undefined}
                className="px-5 py-2.5 bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] text-sm font-semibold rounded-lg hover:bg-[#E0E7CE] transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {processing ? "Processing..." : `Process ${rows.filter((r) => r.status === "valid").length} valid orders`}
              </button>
            </div>
          )}
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_350px] gap-6">
            {/* Left Column: Upload & Validation */}
            <div className="space-y-6">
              {/* Nothing can ship without a pickup address, so this says so
                  before the seller spends time on a file. */}
              {warehouseState === "empty" && (
                <div className="rounded-xl border border-[#E8C88A] bg-[#FDF6E7] px-4 py-3.5">
                  <div className="text-sm font-bold text-[#7A5B14]">Add a pickup address first</div>
                  <div className="mt-1.5 text-[13px] leading-relaxed text-[#6B7556]">
                    Orders need somewhere for the courier to collect from. You have not added one yet, so orders
                    cannot be uploaded.
                  </div>
                  <a
                    href="/dashboard/profile?tab=Warehouse"
                    className="inline-block mt-3 px-4 py-2 rounded-lg bg-[#546B41] text-xs font-semibold text-[#FFF8EC] hover:bg-[#63794E] transition-colors"
                  >
                    Add pickup address
                  </a>
                </div>
              )}

              {warehouseState === "error" && (
                <div className="rounded-xl border border-[#F0C0C0] bg-[#FDF0F0] px-4 py-3 text-sm font-medium text-[#9C2B2B]">
                  Could not load your pickup addresses.{" "}
                  <button type="button" onClick={loadWarehouses} className="underline font-semibold">
                    Try again
                  </button>
                </div>
              )}

              {fileError && (
                <div className="rounded-xl border border-[#F0C0C0] bg-[#FDF0F0] px-4 py-3 text-sm font-medium text-[#9C2B2B]">
                  {fileError}
                </div>
              )}

              {/* What actually happened, once the upload has run. */}
              {/* Which layout was recognised, so a seller who uploaded the
                  wrong file notices before processing it. */}
              {validated && format && (
                <div className="rounded-xl border border-[#EADFC8] bg-white px-4 py-2.5 text-[13px] text-[#6B7556]">
                  Read as <b className="text-[#2F3A22]">{format === "mozopost" ? "MozoPost order sheet" : "store export"}</b>
                  {" · "}
                  {rows.length} order{rows.length === 1 ? "" : "s"}
                </div>
              )}

              {summary && (
                <div className="rounded-xl border border-[#EADFC8] bg-white px-4 py-3">
                  <div className="text-sm font-bold text-[#2F3A22]">
                    {summary.uploaded} of {summary.total} orders uploaded
                  </div>
                  {(summary.skipped > 0 || summary.failed > 0) && (
                    <div className="mt-1.5 text-[13px] leading-relaxed text-[#6B7556]">
                      {summary.skipped > 0 && (
                        <div>
                          <b className="text-[#9C2B2B]">{summary.skipped} skipped</b> — duplicate order IDs already uploaded
                        </div>
                      )}
                      {summary.failed > 0 && (
                        <div>
                          <b className="text-[#9C2B2B]">{summary.failed} failed</b> — rejected by validation
                        </div>
                      )}
                      <div className="mt-1 text-[#8A9270]">
                        These rows have been downloaded as <b>mozopost_failed_orders.xlsx</b>, marked in red with the
                        reason beside each one. Correct them and upload again.
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="bg-white rounded-2xl shadow-sm border border-[#EADFC8] overflow-hidden">
                <div className="px-6 py-5 border-b border-[#EADFC8] bg-white flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <h2 className="text-sm font-bold text-[#2F3A22]">
                      Upload Orders
                    </h2>
                    {warehouses.length > 0 && (
                      <select 
                        value={selectedWarehouseId} 
                        onChange={e => setSelectedWarehouseId(e.target.value)}
                        className="bg-[#FFF8EC] border border-[#EADFC8] text-[#546B41] text-xs rounded px-2 py-1 outline-none font-semibold"
                      >
                        <option value="" disabled>Select Warehouse</option>
                        {warehouses.map(w => (
                          <option key={w.id} value={w.id}>{w.name}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input 
                      type="file" 
                      accept=".csv, .xlsx, .xls" 
                      className="hidden" 
                      ref={fileInputRef}
                      onChange={(e) => {
                        const picked = e.target.files?.[0];
                        // Cleared so picking the same file again still fires a
                        // change event — a seller who corrected the sheet and
                        // re-picked it otherwise saw nothing happen.
                        e.target.value = "";
                        if (picked) handleFile(picked);
                      }}
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] text-xs font-semibold rounded-lg hover:bg-[#E0E7CE] transition-colors shadow-sm flex items-center gap-1.5"
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      Select File
                    </button>
                    <button 
                      onClick={downloadTemplate}
                      className="px-4 py-2 bg-white border border-[#E2D4B8] text-[#6B7556] text-xs font-semibold rounded-lg hover:bg-[#FFF8EC] hover:text-[#2F3A22] transition-colors shadow-sm flex items-center gap-1.5"
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      >
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                      Template
                    </button>
                  </div>
                </div>

                {!validated && (
                  <div className="p-6">
                    <div
                      className={`border-2 border-dashed rounded-xl p-12 text-center transition-all cursor-pointer ${dragActive ? "border-[#546B41] bg-[#EDF0E4]" : "border-[#E2D4B8] bg-[#FFF8EC] hover:border-[#CBD7B5] hover:bg-[#F6EEDB]"}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragActive(false);
                        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                          handleFile(e.dataTransfer.files[0]);
                        }
                      }}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-sm mx-auto mb-4 border border-[#EADFC8]">
                        <svg
                          width="24"
                          height="24"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#546B41"
                          strokeWidth="2"
                        >
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="17 8 12 3 7 8" />
                          <line x1="12" y1="3" x2="12" y2="15" />
                        </svg>
                      </div>
                      <h3 className="text-base font-bold text-[#2F3A22] mb-1">
                        Drop CSV / Excel here or click to upload
                      </h3>
                      <p className="text-sm text-[#8A9270]">
                        Max 500 rows per file. Supports Shopify export format.
                      </p>
                    </div>
                  </div>
                )}

                {validated && (
                  <div className="p-6 animate-fade-in">
                    <div className="grid grid-cols-3 gap-4 mb-6">
                      <div className="bg-[#FFF8EC] p-4 rounded-xl border border-[#EADFC8]">
                        <div className="text-[10px] font-bold text-[#8A9270] uppercase tracking-widest mb-1">
                          Total Rows
                        </div>
                        <div className="text-2xl font-bold text-[#2F3A22] font-mono">
                          {rows.length}
                        </div>
                      </div>
                      <div className="bg-[#F0FDF4] p-4 rounded-xl border border-[#BBF7D0]">
                        <div className="text-[10px] font-bold text-[#166534] uppercase tracking-widest mb-1">
                          Valid Orders
                        </div>
                        <div className="text-2xl font-bold text-[#16A34A] font-mono">
                          {
                            rows.filter((r) => r.status === "valid")
                              .length
                          }
                        </div>
                      </div>
                      <div className="bg-[#FEF2F2] p-4 rounded-xl border border-[#FECACA]">
                        <div className="text-[10px] font-bold text-[#991B1B] uppercase tracking-widest mb-1">
                          Errors
                        </div>
                        <div className="text-2xl font-bold text-[#EF4444] font-mono">
                          {
                            rows.filter((r) => r.status === "error")
                              .length
                          }
                        </div>
                      </div>
                    </div>

                    <div className="border border-[#EADFC8] rounded-xl overflow-hidden mb-6 max-h-[400px] overflow-y-auto">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-[#FFF8EC] border-b border-[#EADFC8] sticky top-0 z-10">
                            <tr>
                              <th className="px-4 py-3 text-left text-[10px] font-bold text-[#8A9270] uppercase tracking-widest w-12">
                                #
                              </th>
                              <th className="px-4 py-3 text-left text-[10px] font-bold text-[#8A9270] uppercase tracking-widest">
                                Order ID
                              </th>
                              <th className="px-4 py-3 text-left text-[10px] font-bold text-[#8A9270] uppercase tracking-widest">
                                Name
                              </th>
                              <th className="px-4 py-3 text-left text-[10px] font-bold text-[#8A9270] uppercase tracking-widest">
                                Phone
                              </th>
                              <th className="px-4 py-3 text-left text-[10px] font-bold text-[#8A9270] uppercase tracking-widest">
                                Pincode
                              </th>
                              <th className="px-4 py-3 text-left text-[10px] font-bold text-[#8A9270] uppercase tracking-widest">
                                Status
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((r) => (
                              <tr
                                key={r.row}
                                className={`border-b border-[#F6EEDB] last:border-0 ${r.status === "error" ? "bg-[#FEF2F2]" : "hover:bg-[#FFF8EC]"} transition-colors`}
                              >
                                <td className="px-4 py-3.5 font-mono text-xs text-[#8A9270]">
                                  {r.row}
                                </td>
                                <td className="px-4 py-3.5 font-mono text-xs font-bold text-[#2F3A22]">
                                  {r.orderId}
                                </td>
                                <td className="px-4 py-3.5 text-xs font-medium text-[#2F3A22]">
                                  {r.name}
                                </td>
                                <td className="px-4 py-3.5 text-xs font-mono text-[#6B7556]">
                                  {r.phone}
                                </td>
                                <td className="px-4 py-3.5 font-mono text-xs text-[#6B7556]">
                                  {r.pincode}
                                </td>
                                <td className="px-4 py-3.5">
                                  {r.status === "valid" ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#D1FAE5] text-[#065F46]">
                                      ✓ Valid
                                    </span>
                                  ) : (
                                    <div>
                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#FECACA] text-[#991B1B]">
                                        Error
                                      </span>
                                      <div className="text-[10px] font-medium text-[#DC2626] mt-1">
                                        {r.error}
                                      </div>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: History & Actions */}
            <div className="space-y-6">
              <div className="bg-white rounded-2xl shadow-sm border border-[#EADFC8] overflow-hidden">
                <div className="px-6 py-5 border-b border-[#EADFC8] bg-white">
                  <h2 className="text-sm font-bold text-[#2F3A22]">
                    Instructions
                  </h2>
                </div>
                <div className="p-4 text-sm text-[#6B7556] leading-relaxed space-y-3">
                  <p>1. Export your orders from Shopify as CSV.</p>
                  <p>2. Drag and drop the CSV file here.</p>
                  <p>3. We will automatically map fields like Name, Shipping Address, and Weight.</p>
                  <p>4. Review any errors in red. Orders with missing phone numbers or invalid pincodes will be skipped.</p>
                  <p>5. Click <strong>Process valid orders</strong> to upload them.</p>
                </div>
              </div>
        </div>
      </div>
    </Modal>
    </>
  );
}
