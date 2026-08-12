"use client";

import { useState, useEffect, useRef } from "react";
import { Modal } from "@/components/ui/Modal";
import * as XLSX from "xlsx";
import { api, apiErrorMessage } from "@/lib/api";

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
  dto?: any; // The payload to send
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

  useEffect(() => {
    if (open) {
      loadWarehouses();
      // Reset state
      setRows([]);
      setValidated(false);
      setDragActive(false);
    }
  }, [open]);

  async function loadWarehouses() {
    try {
      const { data } = await api.get("/warehouses");
      setWarehouses(data.warehouses || []);
      if (data.warehouses?.length > 0) {
        setSelectedWarehouseId(data.warehouses[0].id);
      }
    } catch (err) {
      console.error(err);
    }
  }

  function handleFile(file: File) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const data = new Uint8Array(e.target?.result as ArrayBuffer);
      const workbook = XLSX.read(data, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const json = XLSX.utils.sheet_to_json(worksheet);

      processShopifyData(json);
    };
    reader.readAsArrayBuffer(file);
  }

  /**
   * One line of the order's contents, read from whichever column the file uses.
   *
   * Shopify exports name it "Lineitem name"; our own template asks for "Product
   * Name". Without this the product never reached the database at all, so every
   * shipping label printed "Product" in place of what was actually in the box.
   */
  function lineItemLabel(row: any): string {
    const name = String(
      row["Lineitem name"] ?? row["Product Name"] ?? row["Item Name"] ?? row["Product"] ?? "",
    ).trim();
    if (!name) return "";
    const qty = parseInt(String(row["Lineitem quantity"] ?? row["Quantity"] ?? row["Qty"] ?? ""), 10);
    return qty > 1 ? `${name} x${qty}` : name;
  }

  function processShopifyData(data: any[]) {
    const grouped = new Map();
    // Group by Name (Order ID) to handle multiple line items
    data.forEach((r) => {
      const name = r["Name"] || r["Order ID"] || r["order_reference"];
      if (!name) return;
      if (!grouped.has(name)) {
        grouped.set(name, { ...r, __items: [lineItemLabel(r)].filter(Boolean) });
      } else {
        const existing = grouped.get(name);
        const w1 = parseFloat(existing["Weight"] || existing["weight"] || 0);
        const w2 = parseFloat(r["Weight"] || r["weight"] || 0);
        existing["Weight"] = w1 + w2;
        // Every line of a multi-row Shopify order, not just the first.
        const line = lineItemLabel(r);
        if (line) existing.__items.push(line);
      }
    });

    const uniqueRows = Array.from(grouped.values());

    const parsed: ParsedRow[] = uniqueRows.map((row, index) => {
      const orderId = String(row["Name"] || row["Order Name"] || row["order_reference"] || `ROW-${index+1}`);
      const customerName = String(row["Shipping Name"] || row["Billing Name"] || row["Customer Name"] || "");
      let phone = String(row["Shipping Phone"] || row["Phone"] || row["Billing Phone"] || "");
      // Clean phone number
      phone = phone.replace(/[^0-9]/g, "");
      if (phone.length === 12 && phone.startsWith("91")) phone = phone.substring(2);
      if (phone.length === 11 && phone.startsWith("0")) phone = phone.substring(1);

      const email = String(row["Email"] || "");
      const address1 = String(row["Shipping Address1"] || row["Shipping Street"] || "");
      const address2 = String(row["Shipping Address2"] || "");
      const city = String(row["Shipping City"] || "");
      const state = String(row["Shipping Province"] || row["Shipping State"] || "");
      let zip = String(row["Shipping Zip"] || row["Shipping Pincode"] || "");
      zip = zip.replace(/\s+/g, "");

      const finStatus = String(row["Financial Status"] || "").toLowerCase();
      const isPaid = finStatus === "paid";
      const paymentMode = isPaid ? "Prepaid" : "COD";

      const total = parseFloat(row["Total"] || row["Subtotal"] || row["Lineitem price"] || 0);
      let weight = parseFloat(row["Weight"] || row["weight"] || 0);
      if (isNaN(weight) || weight <= 0) weight = 0.5;

      const dto = {
        order_reference: orderId,
        payment_mode: paymentMode,
        cod_amount: paymentMode === "COD" ? total : 0,
        declared_value: total || 1,
        warehouse_id: selectedWarehouseId,
        customer: {
          name: customerName,
          phone: phone,
          email: email,
        },
        shipping_address: {
          address_line_1: address1,
          address_line_2: address2,
          city: city,
          state: state,
          postal_code: zip,
        },
        package: {
          weight: weight,
        },
        /**
         * What is in the box, which the API records as the order's item
         * description — the field every label template prints.
         *
         * Sent here rather than as structured `items` on purpose: the API
         * recomputes the declared value from item unit prices, and our template
         * has no price column, so an order uploaded with product names would
         * declare a value of zero. This carries the names without touching a
         * single money field.
         */
        notes: (row.__items ?? []).join(", ").substring(0, 500) || undefined,
      };

      const errors = [];
      if (!dto.customer.name || dto.customer.name.length < 2) errors.push("Invalid Name");
      if (!dto.customer.phone || dto.customer.phone.length < 10) errors.push("Invalid Phone");
      if (!dto.shipping_address.address_line_1 || dto.shipping_address.address_line_1.length < 4) errors.push("Invalid Address");
      if (!dto.shipping_address.city) errors.push("Missing City");
      if (!dto.shipping_address.state) errors.push("Missing State");
      if (!dto.shipping_address.postal_code || dto.shipping_address.postal_code.length !== 6) errors.push("Invalid Pincode");

      return {
        row: index + 1,
        orderId: dto.order_reference,
        name: dto.customer.name,
        phone: dto.customer.phone,
        address: dto.shipping_address.address_line_1,
        city: dto.shipping_address.city,
        state: dto.shipping_address.state,
        pincode: dto.shipping_address.postal_code,
        weight: dto.package.weight,
        mode: dto.payment_mode,
        cod: dto.cod_amount,
        status: errors.length > 0 ? "error" : "valid",
        error: errors.join(", "),
        dto,
      };
    });

    setRows(parsed);
    setValidated(true);
  }

  async function processValidOrders() {
    const validDtos = rows.filter((r) => r.status === "valid").map((r) => ({ ...r.dto, warehouse_id: selectedWarehouseId }));
    if (validDtos.length === 0) return;

    setProcessing(true);
    try {
      const { data } = await api.post("/orders/bulk-upload", { orders: validDtos });
      alert(data.message);
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      alert(apiErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  }

  function downloadTemplate() {
    const template = [
      {
        "Name": "#1001",
        "Shipping Name": "Rahul Sharma",
        "Shipping Phone": "9876543210",
        "Email": "rahul@example.com",
        "Shipping Address1": "204 MG Road",
        "Shipping Address2": "Apt 4B",
        "Shipping City": "Bengaluru",
        "Shipping Province": "Karnataka",
        "Shipping Zip": "560001",
        "Financial Status": "pending",
        "Product Name": "Cold-Pressed Coconut Oil 500ml",
        "Quantity": "2",
        "Total": "650.00",
        "Weight": "0.5"
      }
    ];
    const ws = XLSX.utils.json_to_sheet(template);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Orders");
    XLSX.writeFile(wb, "mozopost_orders_template.xlsx");
  }

  if (!open) return null;

  return (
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
            onClick={onClose}
            className="px-5 py-2.5 rounded-lg border border-[#E2D4B8] bg-white text-sm font-semibold text-[#6B7556] hover:bg-[#FFF8EC] transition-colors"
          >
            Close
          </button>
          {validated && rows.filter((r) => r.status === "valid").length > 0 && (
            <button 
              onClick={processValidOrders}
              disabled={processing || !selectedWarehouseId}
              className="px-5 py-2.5 bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] text-sm font-semibold rounded-lg hover:bg-[#E0E7CE] transition-colors shadow-sm disabled:opacity-50"
            >
              {processing ? "Processing..." : `Process ${rows.filter((r) => r.status === "valid").length} valid orders`}
            </button>
          )}
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_350px] gap-6">
            {/* Left Column: Upload & Validation */}
            <div className="space-y-6">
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
                        if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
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
  );
}
