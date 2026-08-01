import { useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";

interface Warehouse {
  id: string;
  name: string;
  address_line1: string;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
}

interface SingleReturnFormProps {
  warehouses: Warehouse[];
  onReturnCreated: (returnId: string, pickupPincode: string, warehouseId: string) => void;
}

const emptyForm = {
  customer: { name: "", phone: "", email: "" },
  pickupAddress: { address: "", city: "", state: "", pincode: "" },
  items: [{ name: "", sku: "", quantity: 1, unit_price: 0, tax_rate: 0, hsn_code: "" }],
  package: { weight: "", length: "", width: "", height: "" },
  warehouse_id: "",
  returnReason: "",
};

export default function SingleReturnForm({ warehouses, onReturnCreated }: SingleReturnFormProps) {
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function setCustomer(k: string, v: any) { setForm((p) => ({ ...p, customer: { ...p.customer, [k]: v } })); }
  function setPickupAddress(k: string, v: any) { setForm((p) => ({ ...p, pickupAddress: { ...p.pickupAddress, [k]: v } })); }
  function setPackage(k: string, v: any) { setForm((p) => ({ ...p, package: { ...p.package, [k]: v } })); }

  function handleAddItem() {
    setForm((p) => ({
      ...p,
      items: [...p.items, { name: "", sku: "", quantity: 1, unit_price: 0, tax_rate: 0, hsn_code: "" }],
    }));
  }

  function handleRemoveItem(idx: number) {
    if (form.items.length <= 1) return;
    setForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }));
  }

  function handleItemChange(idx: number, k: string, v: any) {
    const next = [...form.items];
    next[idx] = { ...next[idx], [k]: v };
    setForm((p) => ({ ...p, items: next }));
  }

  async function handleSubmit() {
    setError("");
    if (!form.warehouse_id) return setError("Please select a delivery warehouse.");
    if (!form.returnReason) return setError("Please select a return reason.");
    
    setSubmitting(true);
    try {
      const payload = {
        returnReason: form.returnReason,
        items: form.items.map((i) => ({
          name: i.name,
          sku: i.sku,
          quantity: Number(i.quantity) || 1,
          unit_price: Number(i.unit_price) || 0,
          tax_rate: Number(i.tax_rate) || 0,
          hsn_code: i.hsn_code,
        })),
        pickupAddress: form.pickupAddress.address,
        pickupPincode: form.pickupAddress.pincode,
        pickupCity: form.pickupAddress.city,
        pickupState: form.pickupAddress.state,
        warehouseId: form.warehouse_id,
        customerName: form.customer.name,
        customerPhone: form.customer.phone,
        customerEmail: form.customer.email,
        deadWeightKg: Number(form.package.weight) || 0.5,
        lengthCm: Number(form.package.length) || undefined,
        widthCm: Number(form.package.width) || undefined,
        heightCm: Number(form.package.height) || undefined,
      };

      const { data } = await api.post("/returns", payload);
      onReturnCreated(data.returnRequest.id, form.pickupAddress.pincode, form.warehouse_id);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* ── Customer & Pickup Address ── */}
      <div className="bg-white p-5 rounded-xl border border-[#EADFC8]">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-6 h-6 rounded-full bg-[#EDF0E4] border border-[#CBD7B5] flex items-center justify-center text-[#546B41] text-xs font-bold">1</div>
          <h3 className="text-sm font-bold text-[#2F3A22]">Customer (Pickup Location)</h3>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Full Name *</label>
            <input required placeholder="Rahul Sharma" value={form.customer.name} onChange={(e) => setCustomer("name", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Mobile Number *</label>
            <input required placeholder="9876543210" maxLength={10} value={form.customer.phone} onChange={(e) => setCustomer("phone", e.target.value.replace(/\D/g, ""))} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
          </div>
        </div>
        <div className="mt-4">
          <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Email (Optional)</label>
          <input placeholder="rahul@example.com" value={form.customer.email} onChange={(e) => setCustomer("email", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
        </div>
        <div className="mt-4">
          <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Pickup Address *</label>
          <textarea rows={2} placeholder="House No, Street, Locality..." className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none resize-none focus:border-[#546B41]" value={form.pickupAddress.address} onChange={(e) => setPickupAddress("address", e.target.value)} />
        </div>
        <div className="grid grid-cols-3 gap-4 mt-4">
          <div>
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">City *</label>
            <input required placeholder="Mumbai" value={form.pickupAddress.city} onChange={(e) => setPickupAddress("city", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">State *</label>
            <input required placeholder="Maharashtra" value={form.pickupAddress.state} onChange={(e) => setPickupAddress("state", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Pincode *</label>
            <input required placeholder="400001" maxLength={6} value={form.pickupAddress.pincode} onChange={(e) => setPickupAddress("pincode", e.target.value.replace(/\D/g, ""))} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
          </div>
        </div>
      </div>

      {/* ── Destination Warehouse ── */}
      <div className="bg-white p-5 rounded-xl border border-[#EADFC8]">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-6 h-6 rounded-full bg-[#EDF0E4] border border-[#CBD7B5] flex items-center justify-center text-[#546B41] text-xs font-bold">2</div>
          <h3 className="text-sm font-bold text-[#2F3A22]">Delivery Destination</h3>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Return to Warehouse *</label>
          <select value={form.warehouse_id} onChange={(e) => setForm({ ...form, warehouse_id: e.target.value })} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]">
            <option value="">Select Warehouse</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>{w.name} ({w.pincode})</option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Product Details ── */}
      <div className="bg-white p-5 rounded-xl border border-[#EADFC8]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-[#EDF0E4] border border-[#CBD7B5] flex items-center justify-center text-[#546B41] text-xs font-bold">3</div>
            <h3 className="text-sm font-bold text-[#2F3A22]">Return Product Details</h3>
          </div>
          <button onClick={handleAddItem} className="text-xs font-bold text-[#546B41] bg-[#EDF0E4] px-3 py-1.5 rounded-lg hover:bg-[#E0E7CE] transition-colors">+ ADD ITEM</button>
        </div>

        {form.items.map((item, idx) => (
          <div key={idx} className="p-4 bg-[#FAF7F2] rounded-xl border border-[#EADFC8] mb-4 relative">
            {form.items.length > 1 && (
              <button onClick={() => handleRemoveItem(idx)} className="absolute top-3 right-3 text-[#EF4444] hover:bg-[#FEE2E2] p-1 rounded-md transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Product Name *</label>
                <input required placeholder="T-Shirt" value={item.name} onChange={(e) => handleItemChange(idx, "name", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">SKU</label>
                <input placeholder="SKU-123" value={item.sku} onChange={(e) => handleItemChange(idx, "sku", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4 mt-3">
              <div>
                <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Qty *</label>
                <input required type="number" min="1" value={item.quantity || ""} onChange={(e) => handleItemChange(idx, "quantity", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Unit Price (₹) *</label>
                <input required type="number" min="0" step="0.01" value={item.unit_price || ""} onChange={(e) => handleItemChange(idx, "unit_price", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Tax Rate (%)</label>
                <input type="number" min="0" max="100" value={item.tax_rate || ""} onChange={(e) => handleItemChange(idx, "tax_rate", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Return Reason & Package Details ── */}
      <div className="bg-white p-5 rounded-xl border border-[#EADFC8]">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-6 h-6 rounded-full bg-[#EDF0E4] border border-[#CBD7B5] flex items-center justify-center text-[#546B41] text-xs font-bold">4</div>
          <h3 className="text-sm font-bold text-[#2F3A22]">Package & Other Details</h3>
        </div>
        <div className="grid grid-cols-4 gap-4">
          <div className="col-span-4 sm:col-span-2 md:col-span-1">
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Return Reason *</label>
            <select value={form.returnReason} onChange={(e) => setForm({ ...form, returnReason: e.target.value })} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]">
              <option value="">Select Reason</option>
              <option value="Damaged in transit">Damaged in transit</option>
              <option value="Wrong item delivered">Wrong item delivered</option>
              <option value="Customer changed mind">Customer changed mind</option>
              <option value="Product defective">Product defective</option>
              <option value="Size / fit issue">Size / fit issue</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="col-span-4 sm:col-span-2 md:col-span-1">
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Weight (kg) *</label>
            <input required type="number" step="0.01" min="0.01" placeholder="0.5" value={form.package.weight} onChange={(e) => setPackage("weight", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
          </div>
          <div className="col-span-4 sm:col-span-2 md:col-span-1">
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Length (cm)</label>
            <input type="number" step="1" min="1" placeholder="10" value={form.package.length} onChange={(e) => setPackage("length", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
          </div>
          <div className="col-span-4 sm:col-span-2 md:col-span-1">
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Width (cm)</label>
            <input type="number" step="1" min="1" placeholder="10" value={form.package.width} onChange={(e) => setPackage("width", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
          </div>
          <div className="col-span-4 sm:col-span-2 md:col-span-1">
            <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Height (cm)</label>
            <input type="number" step="1" min="1" placeholder="10" value={form.package.height} onChange={(e) => setPackage("height", e.target.value)} className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none focus:border-[#546B41]" />
          </div>
        </div>
      </div>

      {error && <div className="p-3 bg-[#FEF2F2] border border-[#FCA5A5] text-[#991B1B] text-sm font-medium rounded-lg">{error}</div>}

      <div className="pt-2 pb-6">
        <button
          onClick={handleSubmit}
          disabled={submitting}
          className="w-full bg-[#546B41] text-white py-3.5 rounded-xl font-bold text-sm shadow-md hover:bg-[#2F3A22] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {submitting ? "Creating Return..." : "Create Return Request"}
        </button>
      </div>
    </div>
  );
}
