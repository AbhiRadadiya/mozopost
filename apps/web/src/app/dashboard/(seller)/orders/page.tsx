'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, apiErrorMessage } from '@/lib/api';
import { ShipResultModal, PendingShipModal, ShipResultRow, ShipResultSummary } from './ShipResultModal';
import { AddMoneyModal } from '@/components/AddMoneyModal';
import { notifyWalletChanged } from '@/lib/wallet-events';
import { Snackbar, Alert, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import { Field, Input } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { BulkUploadModal } from './BulkUploadModal';
import { FilterPopover, FilterState } from '@/components/FilterPopover';
import * as XLSX from 'xlsx';

/* ─────────────────────────────────────────────────────────
   Types
   ───────────────────────────────────────────────────────── */
interface Courier {
  id: string; name: string; code: string;
  is_enabled: boolean;
}
interface FraudFlag { type: 'error' | 'warning'; code: string; message: string; }
interface FraudResult {
  score: number; band: 'safe' | 'medium_risk' | 'high_risk' | 'fraud_alert';
  flags: FraudFlag[]; serviceable: boolean; recommendation: string[];
}

/* ─────────────────────────────────────────────────────────
   Constants
   ───────────────────────────────────────────────────────── */
const STATUS_TABS = [
  { key: 'unprocessed',      label: 'New (Unprocessed)', dot: '#F59E0B' },
  { key: 'booked',           label: 'Ready to Ship',     dot: '#6366F1' },
  { key: 'in_transit',       label: 'In Transit',        dot: '#3B82F6' },
  { key: 'out_for_delivery', label: 'Out for Delivery',  dot: '#8B5CF6' },
  { key: 'delivered',        label: 'Delivered',         dot: '#10B981' },
  { key: 'rto',              label: 'RTO',               dot: '#EF4444' },
  { key: 'cancelled',        label: 'Cancelled',         dot: '#94A3B8' },
  { key: 'all',              label: 'All Orders',        dot: '#334155' },
];

/* Tabs where shipment hasn't happened yet → hide AWB/Courier/Status/Freight, show Ship btn */
const PRE_SHIP_TABS = new Set(['unprocessed']);
const PRE_SHIP_STATUSES = new Set(['unprocessed', 'failed']);

const STATUS_BADGE: Record<string, { classes: string; label: string }> = {
  delivered:        { classes: 'bg-[#D1FAE5] text-[#065F46]',  label: 'Delivered' },
  in_transit:       { classes: 'bg-[#DBEAFE] text-[#1E40AF]',  label: 'In Transit' },
  out_for_delivery: { classes: 'bg-[#E0E7FF] text-[#3730A3]',  label: 'Out for Delivery' },
  booked:           { classes: 'bg-[#EEF2FF] text-[#4338CA]',  label: 'Booked' },
  picked:           { classes: 'bg-[#E0F2FE] text-[#0369A1]',  label: 'Picked Up' },
  unprocessed:      { classes: 'bg-[#FEF3C7] text-[#92400E]',  label: 'New (Unprocessed)' },
  rto_initiated:    { classes: 'bg-[#FEE2E2] text-[#991B1B]',  label: 'RTO Initiated' },
  rto_in_transit:   { classes: 'bg-[#FEE2E2] text-[#991B1B]',  label: 'RTO In Transit' },
  rto_delivered:    { classes: 'bg-[#FEE2E2] text-[#991B1B]',  label: 'RTO Delivered' },
  failed:           { classes: 'bg-[#FEF2F2] text-[#991B1B]',  label: 'Failed' },
  cancelled:        { classes: 'bg-[#F1F5F9] text-[#64748B]',  label: 'Cancelled' },
  lost:             { classes: 'bg-[#F1F5F9] text-[#475569]',  label: 'Lost' },
};

const PAYMENT_BADGE: Record<string, string> = {
  prepaid: 'bg-[#D1FAE5] text-[#065F46]',
  cod:     'bg-[#FEF3C7] text-[#92400E]',
};

const FRAUD_BAND: Record<string, { ring: string; text: string; label: string }> = {
  safe:        { ring: '#10B981', text: '#065F46', label: 'Safe' },
  medium_risk: { ring: '#F59E0B', text: '#92400E', label: 'Medium Risk' },
  high_risk:   { ring: '#EF4444', text: '#991B1B', label: 'High Risk' },
  fraud_alert: { ring: '#7C3AED', text: '#4C1D95', label: 'Fraud Alert' },
};

const emptyForm = {
  order_reference: '',
  payment_mode: 'PREPAID' as 'PREPAID' | 'COD',
  cod_amount: 0,
  declared_value: 0,
  total_discount: 0,
  items: [{ name: '', sku: '', quantity: 1, unit_price: 0, tax_rate: 0, hsn_code: '' }],
  customer: { name: '', email: '', phone: '' },
  shipping_address: { address_line_1: '', address_line_2: '', city: '', state: '', postal_code: '' },
  package: { weight: '', length: '', width: '', height: '' },
  shipping: { courier_id: '' },
  warehouse_id: '',
};

/* ─────────────────────────────────────────────────────────
   Shared input components
   ───────────────────────────────────────────────────────── */
function ProInput(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; required?: boolean }) {
  const { label, required, ...rest } = props;
  return (
    <div>
      <label className="block text-xs font-semibold text-[#6B7556] mb-1.5" style={{ letterSpacing: '0.03em' }}>
        {label}{required && <span className="text-[#EF4444] ml-0.5">*</span>}
      </label>
      <input {...rest}
        className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none transition-all focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10 placeholder:text-[#B3B596]"
      />
    </div>
  );
}
function ProSelect({ label, required, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; required?: boolean }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[#6B7556] mb-1.5" style={{ letterSpacing: '0.03em' }}>
        {label}{required && <span className="text-[#EF4444] ml-0.5">*</span>}
      </label>
      <select {...rest}
        className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none transition-all focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10"
      >
        {children}
      </select>
    </div>
  );
}

const formatWeight = (weight: number | string) => {
  const kg = Number(weight);

  if (!Number.isFinite(kg)) return "0 g";

  if (kg < 1) {
    return `${Math.round(kg * 1000)} g`;
  }

  return `${kg} kg`;
};

/* ─────────────────────────────────────────────────────────
   Ship / Schedule Pickup Modal
   ───────────────────────────────────────────────────────── */
function ShipModal({
  open, orderIds, onClose, onSuccess, couriers, onResult
}: {
  open: boolean; orderIds: string[]; onClose: () => void; onSuccess: () => void; couriers: Courier[];
  /** Hands the run's outcome to the page, which renders ShipResultModal. */
  onResult: (results: ShipResultRow[], summary: ShipResultSummary) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleShip() {
    setError(''); setSubmitting(true);
    try {
      const { data } = await api.post('/orders/bulk-book', { orderIds });
      // Freight just came out of the wallet — tell the header pill, which is on
      // every page and otherwise keeps showing the pre-shipment balance.
      notifyWalletChanged();
      // Every outcome — all-shipped, part-shipped, KYC-blocked — goes to the
      // result modal. It is the only place that can show which orders are still
      // waiting and what a top-up would cost.
      onSuccess();
      onClose();
      onResult(data.results || [], data.summary);
    } catch (err) { setError(apiErrorMessage(err)); }
    finally { setSubmitting(false); }
  }

  if (!open) return null;

  return (
      <Modal
        title="Confirm Bulk Shipment"
        isOpen={open}
        onClose={onClose}
        width="450px"
        customHeader={
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFC8]">
            <div>
              <h2 className="text-base font-bold text-[#2F3A22]">Confirm Shipment</h2>
              <p className="text-xs text-[#8A9270] mt-0.5">
                {orderIds.length} order{orderIds.length > 1 ? 's' : ''} selected
              </p>
            </div>
            <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8A9270] hover:bg-[#FFF8EC] hover:text-[#546B41] transition-colors">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>
        }
        bodyClassName="p-0"
      >
        <div className="p-6">
          <p className="text-[14px] text-[#4A553C] mb-6">
            Do you really want to ship <strong>{orderIds.length}</strong> order{orderIds.length > 1 ? 's' : ''}? 
            Courier allocation will be automatically determined based on your priority settings. Pickup date and time will be handled by the respective courier partners.
          </p>

          {error && (
            <div className="flex items-start gap-3 p-4 mb-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm font-medium text-[#991B1B]">
              <svg className="shrink-0 mt-0.5" width="16" height="16" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" /></svg>
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-[#EADFC8] bg-[#FFF8EC] rounded-b-[16px]">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-[#E2D4B8] bg-white text-sm font-semibold text-[#6B7556] hover:bg-[#F9FAFC] transition-colors">
            Cancel
          </button>
          <button
            onClick={handleShip}
            disabled={submitting}
            className="flex-1 py-2.5 rounded-xl bg-[#EDF0E4] border border-[#CBD7B5] text-sm font-semibold text-[#546B41] hover:bg-[#E0E7CE] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {submitting ? (
              <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" strokeOpacity="0.25" /><path d="M12 2a10 10 0 0110 10" /></svg>
            ) : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 13l4 4L19 7" /></svg>}
            {submitting ? 'Confirming...' : 'Confirm'}
          </button>
        </div>
      </Modal>
  );
}

/* ─────────────────────────────────────────────────────────
   Cancel Shipment Modal
   ───────────────────────────────────────────────────────── */
function CancelShipModal({
  open, orderIds, onClose, onSuccess
}: {
  open: boolean; orderIds: string[]; onClose: () => void; onSuccess: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function handleCancel() {
    setError(''); setSubmitting(true);
    try {
      const { data } = await api.post('/orders/bulk-cancel', { orderIds });
      // Cancelling refunds freight back to the wallet — refresh the header pill.
      notifyWalletChanged();

      const successful = data.results.filter((r: any) => r.success).length;
      const failed = data.results.length - successful;
      
      if (failed > 0) {
        const failedMessages = data.results
          .filter((r: any) => !r.success)
          .map((r: any) => r.message)
          .join(' | ');
        setError(`${successful} cancelled, ${failed} failed: ${failedMessages}`);
      } else {
        setSuccess(`Successfully cancelled ${successful} shipment(s) and refunded wallet!`);
        setTimeout(() => { onSuccess(); onClose(); setSuccess(''); }, 1800);
      }
    } catch (err) { setError(apiErrorMessage(err)); }
    finally { setSubmitting(false); }
  }

  if (!open) return null;

  return (
      <Modal
        title="Confirm Shipment Cancellation"
        isOpen={open}
        onClose={onClose}
        width="450px"
        customHeader={
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFC8]">
            <div>
              <h2 className="text-base font-bold text-[#2F3A22]">Cancel Shipment</h2>
              <p className="text-xs text-[#8A9270] mt-0.5">
                {orderIds.length} order{orderIds.length > 1 ? 's' : ''} selected
              </p>
            </div>
            <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8A9270] hover:bg-[#FFF8EC] hover:text-[#546B41] transition-colors">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>
        }
        bodyClassName="p-0"
      >
        <div className="p-6">
          <p className="text-[14px] text-[#4A553C] mb-6">
            Are you sure you want to cancel <strong>{orderIds.length}</strong> shipment{orderIds.length > 1 ? 's' : ''}?
            The courier will be notified to cancel the pickup, and the freight charges will be immediately refunded to your wallet.
          </p>

          {error && (
            <div className="flex items-start gap-3 p-4 mb-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm font-medium text-[#991B1B]">
              <svg className="shrink-0 mt-0.5" width="16" height="16" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" /></svg>
              {error}
            </div>
          )}
          {success && (
            <div className="flex items-center gap-3 p-4 mb-4 rounded-xl bg-[#D1FAE5] border border-[#6EE7B7] text-sm font-medium text-[#065F46]">
              <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>
              {success}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-[#EADFC8] bg-[#FFF8EC] rounded-b-[16px]">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-[#E2D4B8] bg-white text-sm font-semibold text-[#6B7556] hover:bg-[#F9FAFC] transition-colors">
            Close
          </button>
          <button
            onClick={handleCancel}
            disabled={submitting}
            className="flex-1 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {submitting ? (
              <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" strokeOpacity="0.25" /><path d="M12 2a10 10 0 0110 10" /></svg>
            ) : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6 6 18M6 6l12 12" /></svg>}
            {submitting ? 'Cancelling...' : 'Confirm Cancel'}
          </button>
        </div>
      </Modal>
  );
}

/* ─────────────────────────────────────────────────────────
   Add Order Drawer
   ───────────────────────────────────────────────────────── */
function AddOrderDrawer({ open, onClose, onSuccess, couriers, editOrderId }: {
  open: boolean; onClose: () => void; onSuccess: () => void; couriers: Courier[]; editOrderId?: string | null;
}) {
  const [form, setForm] = useState(emptyForm);
  const [fraud, setFraud] = useState<FraudResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fetching, setFetching] = useState(false);
  
  // Setup MUI Toast State
  const [toast, setToast] = useState<{ open: boolean, message: string, severity: 'success' | 'error' | 'info' | 'warning' }>({
    open: false,
    message: '',
    severity: 'info'
  });

  const handleToastClose = () => {
    setToast(prev => ({ ...prev, open: false }));
  };

  function set(k: keyof typeof form, v: any) { setForm(p => ({ ...p, [k]: v })); }
  function setCustomer(k: string, v: any) { setForm(p => ({ ...p, customer: { ...p.customer, [k]: v } })); }
  function setShippingAddress(k: string, v: any) { setForm(p => ({ ...p, shipping_address: { ...p.shipping_address, [k]: v } })); }
  function setPackage(k: string, v: any) { setForm(p => ({ ...p, package: { ...p.package, [k]: v } })); }
  function setShippingInfo(k: string, v: any) { setForm(p => ({ ...p, shipping: { ...p.shipping, [k]: v } })); }

  useEffect(() => {
    if (!form.customer.phone || form.customer.phone.length < 10) { setFraud(null); return; }
    const t = setTimeout(async () => {
      setChecking(true);
      try {
        const { data } = await api.post('/orders/fraud-check', {
          mobile: form.customer.phone, address: form.shipping_address.address_line_1,
          city: form.shipping_address.city, state: form.shipping_address.state,
          pincode: form.shipping_address.postal_code, paymentMode: form.payment_mode.toLowerCase(), codAmount: form.cod_amount,
        });
        setFraud(data);
      } catch { /* advisory */ }
      finally { setChecking(false); }
    }, 600);
    return () => clearTimeout(t);
  }, [form.customer.phone, form.shipping_address.address_line_1, form.shipping_address.city, form.shipping_address.state, form.shipping_address.postal_code, form.payment_mode, form.cod_amount]);

  // Fetch order details if editing
  useEffect(() => {
    if (open && editOrderId) {
      setFetching(true);
      api.get(`/orders/${editOrderId}`).then(({ data }) => {
        const o = data.order;
        setForm({
          order_reference: o.seller_order_id || '',
          payment_mode: (o.payment_mode || 'PREPAID').toUpperCase() as any,
          cod_amount: Number(o.cod_amount) || 0,
          declared_value: Number(o.declared_value) || 0,
          total_discount: Number(o.total_discount) || 0,
          items: (o.items && o.items.length > 0) ? o.items.map((i: any) => ({
            name: i.name, sku: i.sku, quantity: Number(i.quantity) || 1, unit_price: Number(i.unit_price) || 0, tax_rate: Number(i.tax_rate) || 0, hsn_code: i.hsn_code || ''
          })) : emptyForm.items,
          customer: { name: o.consignee_name || '', email: o.consignee_email || '', phone: o.consignee_phone || '' },
          shipping_address: { address_line_1: o.consignee_address1 || '', address_line_2: o.consignee_address2 || '', city: o.consignee_city || '', state: o.consignee_state || '', postal_code: o.consignee_pincode || '' },
          package: { weight: o.dead_weight_kg || '', length: o.length_cm || '', width: o.width_cm || '', height: o.height_cm || '' },
          shipping: { courier_id: o.courier_id || '' },
          warehouse_id: o.warehouse_id || '',
        });
      }).catch(err => {
        setToast({ open: true, message: 'Failed to fetch order details', severity: 'error' });
      }).finally(() => {
        setFetching(false);
      });
    } else if (open && !editOrderId) {
      setForm(emptyForm);
      setFraud(null);
    }
  }, [open, editOrderId]);

  function calcVolWeight() {
    const l = parseFloat(form.package.length)||0, w = parseFloat(form.package.width)||0, h = parseFloat(form.package.height)||0;
    return l && w && h ? (l * w * h) / 5000 : 0;
  }

  function calcSubtotal() {
    return form.items.reduce((acc, item) => acc + (Number(item.unit_price) || 0) * (Number(item.quantity) || 0), 0);
  }

  function calcTotalTax() {
    return form.items.reduce((acc, item) => {
      const price = Number(item.unit_price) || 0;
      const qty = Number(item.quantity) || 0;
      const tax = Number(item.tax_rate) || 0;
      return acc + (price * qty * tax / 100);
    }, 0);
  }

  function calcTotalAmount() {
    return Math.max(0, calcSubtotal() - (Number(form.total_discount) || 0) + calcTotalTax());
  }

  async function handleSubmit() {
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        payment_mode: form.payment_mode,
        cod_amount: form.payment_mode === 'COD' ? Number(form.cod_amount) : 0,
        declared_value: calcTotalAmount(),
        total_discount: Number(form.total_discount) || 0,
        items: form.items.map(item => ({
          ...item,
          quantity: Number(item.quantity) || 1,
          unit_price: Number(item.unit_price) || 0,
          tax_rate: Number(item.tax_rate) || 0,
        })),
        package: {
          weight: Number(form.package.weight),
          length: form.package.length ? Number(form.package.length) : undefined,
          width:  form.package.width  ? Number(form.package.width)  : undefined,
          height: form.package.height ? Number(form.package.height) : undefined,
        },
        shipping: {
          courier_id: form.shipping.courier_id || null,
        }
      };

      if (editOrderId) {
        await api.put(`/orders/${editOrderId}`, payload);
        setToast({ open: true, message: `Order successfully updated!`, severity: 'success' });
      } else {
        const { data } = await api.post('/orders', payload);
        setToast({ open: true, message: `Order ${data.order.mozopost_order_id} successfully created!`, severity: 'success' });
      }
      
      setForm(emptyForm); setFraud(null);
      onSuccess();
      setTimeout(() => { onClose(); }, 1500);
    } catch (err: any) { 
      // Handle array of validation errors or standard string error
      const msg = err.response?.data?.errors 
        ? err.response.data.errors.map((e: any) => e.message || e.msg).join(', ')
        : apiErrorMessage(err);
      
      setToast({ open: true, message: msg, severity: 'error' });
    }
    finally { setSubmitting(false); }
  }

  const band = fraud ? FRAUD_BAND[fraud.band] : null;

  return (
    <>
      <div className={`fixed inset-0 z-40 bg-black/30 backdrop-blur-sm transition-opacity duration-300 ${open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`} onClick={onClose} />
      <div className={`fixed right-0 top-0 z-50 h-full w-full max-w-2xl bg-[#FAFAFA] shadow-2xl transition-transform duration-300 ease-out flex flex-col ${open ? 'translate-x-0' : 'translate-x-full'}`}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#EADFC8] bg-white shrink-0">
          <div>
            <h2 className="text-base font-bold text-[#2F3A22]">{editOrderId ? 'Edit Order' : 'Create New Order'}</h2>
            <p className="text-xs text-[#8A9270] mt-0.5">{editOrderId ? 'Update shipment details' : 'Fill in the shipment details below'}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8A9270] hover:bg-[#FFF8EC] hover:text-[#546B41] transition-colors">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>

        {fetching ? (
          <div className="flex-1 flex items-center justify-center">
            <svg className="animate-spin w-8 h-8 text-[#546B41]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" strokeOpacity="0.25" /><path d="M12 2a10 10 0 0110 10" /></svg>
          </div>
        ) : (
          <>
            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Step 1 */}
          <div className="bg-white p-5 rounded-xl border border-[#EADFC8]">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-6 h-6 rounded-full bg-[#EDF0E4] border border-[#CBD7B5] flex items-center justify-center text-[#546B41] text-xs font-bold">1</div>
              <h3 className="text-sm font-bold text-[#2F3A22]">Customer & Address</h3>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <ProInput label="Full Name" required placeholder="Rahul Sharma" value={form.customer.name} onChange={e => setCustomer('name', e.target.value)} />
              <ProInput label="Mobile Number" required placeholder="9876543210" maxLength={10} value={form.customer.phone} onChange={e => setCustomer('phone', e.target.value.replace(/\D/g, ''))} />
            </div>
            <div className="mt-4">
              <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Delivery Address <span className="text-[#EF4444]">*</span></label>
              <textarea rows={2} placeholder="House No, Street, Locality..."
                className="w-full border border-[#E2D4B8] rounded-lg px-3 py-2.5 text-sm text-[#2F3A22] bg-white outline-none resize-none transition-all focus:border-[#546B41] focus:ring-2 focus:ring-[#546B41]/10 placeholder:text-[#B3B596]"
                value={form.shipping_address.address_line_1} onChange={e => setShippingAddress('address_line_1', e.target.value)} />
            </div>
            <div className="grid grid-cols-3 gap-4 mt-4">
              <ProInput label="City" required placeholder="Mumbai" value={form.shipping_address.city} onChange={e => setShippingAddress('city', e.target.value)} />
              <ProInput label="State" required placeholder="Maharashtra" value={form.shipping_address.state} onChange={e => setShippingAddress('state', e.target.value)} />
              <ProInput label="Pincode" required placeholder="400001" maxLength={6} value={form.shipping_address.postal_code} onChange={e => setShippingAddress('postal_code', e.target.value.replace(/\D/g, ''))} />
            </div>
          </div>

          {/* Fraud */}
          {(checking || fraud) && (
            <div className={`rounded-xl border p-4 ${band ? 'border-current/20' : 'border-[#EADFC8]'} bg-white`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={band?.ring || '#8A9270'} strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                  <span className="text-xs font-semibold text-[#6B7556]">Risk Check</span>
                  {checking && <span className="text-[10px] text-[#8A9270] animate-pulse-soft">Checking...</span>}
                </div>
                {fraud && (
                  <div className="flex items-center gap-2">
                    <span className="font-mono-nb text-lg font-bold" style={{ color: band?.ring }}>{fraud.score}</span>
                    <span className="text-[10px] text-[#8A9270]">/100</span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full border" style={{ borderColor: band?.ring, background: `${band?.ring}10`, color: band?.text }}>{band?.label}</span>
                  </div>
                )}
              </div>
              {fraud?.flags && fraud.flags.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {fraud.flags.map((f, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs">
                      <span className={`mt-0.5 w-1.5 h-1.5 rounded-full shrink-0 ${f.type === 'error' ? 'bg-[#EF4444]' : 'bg-[#F59E0B]'}`} />
                      <span className="text-[#6B7556]">{f.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Step 2: Product Details */}
          <div className="bg-white p-5 rounded-xl border border-[#EADFC8]">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-6 h-6 rounded-full bg-[#EDF0E4] border border-[#CBD7B5] flex items-center justify-center text-[#546B41] text-xs font-bold">2</div>
              <h3 className="text-sm font-bold text-[#2F3A22]">Product Details</h3>
            </div>
            
            <div className="space-y-4">
              {form.items.map((item, idx) => (
                <div key={idx} className="p-4 border border-[#E2D4B8] rounded-lg relative bg-[#F9FAFC]">
                  {form.items.length > 1 && (
                    <button type="button" onClick={() => set('items', form.items.filter((_, i) => i !== idx))}
                      className="absolute top-4 right-4 w-8 h-8 rounded border border-[#FECACA] bg-[#FEF2F2] flex items-center justify-center text-[#991B1B] hover:bg-[#FEE2E2] transition-colors">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
                    </button>
                  )}
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className={form.items.length > 1 ? "md:pr-10" : ""}>
                      <ProInput label="Product Name" required placeholder="Select product or enter name" value={item.name} 
                        onChange={e => {
                          const newItems = [...form.items];
                          newItems[idx].name = e.target.value;
                          set('items', newItems);
                        }} />
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4 mt-4">
                    <ProInput label="Unit Price" required type="number" placeholder="Enter unit price" value={item.unit_price || ''} 
                      onChange={e => {
                        const newItems = [...form.items];
                        newItems[idx].unit_price = e.target.value as any;
                        set('items', newItems);
                      }} />
                    <ProInput label="Quantity" required type="number" placeholder="Enter quantity" value={item.quantity || ''} 
                      onChange={e => {
                        const newItems = [...form.items];
                        newItems[idx].quantity = e.target.value as any;
                        set('items', newItems);
                      }} />
                    <ProInput label="Tax Rate (in %)" type="number" placeholder="Enter tax rate" value={item.tax_rate || ''} 
                      onChange={e => {
                        const newItems = [...form.items];
                        newItems[idx].tax_rate = e.target.value as any;
                        set('items', newItems);
                      }} />
                    <ProInput label="HSN Code" placeholder="Enter HSN code" value={item.hsn_code} 
                      onChange={e => {
                        const newItems = [...form.items];
                        newItems[idx].hsn_code = e.target.value;
                        set('items', newItems);
                      }} />
                    <ProInput label="SKU ID" placeholder="Enter SKU ID" value={item.sku} 
                      onChange={e => {
                        const newItems = [...form.items];
                        newItems[idx].sku = e.target.value;
                        set('items', newItems);
                      }} />
                  </div>
                </div>
              ))}
              
              <div>
                <button type="button" onClick={() => set('items', [...form.items, { name: '', sku: '', quantity: 1, unit_price: 0, tax_rate: 0, hsn_code: '' }])}
                  className="px-4 py-2 text-xs font-semibold text-[#546B41] bg-white border border-[#CBD7B5] rounded flex items-center gap-2 hover:bg-[#F9FAFC] transition-colors">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg>
                  ADD ANOTHER PRODUCT
                </button>
              </div>
              
              <div className="pt-4 border-t border-[#E2D4B8]">
                <ProInput label="Total Discount" type="number" placeholder="Enter total discount" value={form.total_discount || ''} onChange={e => set('total_discount', e.target.value)} />
              </div>
              
              <div className="mt-6 bg-[#F9FAFC] rounded-xl border border-[#E2D4B8] p-4 text-sm">
                <div className="text-[10px] font-bold text-[#8A9270] tracking-widest mb-3 uppercase">Breakdown</div>
                <div className="space-y-2 text-[#4A553C]">
                  <div className="flex justify-between"><span>Subtotal</span><span>₹{calcSubtotal().toFixed(2)}</span></div>
                  <div className="flex justify-between text-[#991B1B]"><span>Total Discount</span><span>-₹{(Number(form.total_discount) || 0).toFixed(2)}</span></div>
                  <div className="flex justify-between"><span>Total Tax</span><span>₹{calcTotalTax().toFixed(2)}</span></div>
                </div>
                <div className="border-t border-[#E2D4B8] mt-3 pt-3 flex justify-between font-bold text-[#2F3A22] text-base">
                  <span>Total Amount</span><span>₹{calcTotalAmount().toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Step 3 */}
          <div className="bg-white p-5 rounded-xl border border-[#EADFC8]">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-6 h-6 rounded-full bg-[#EDF0E4] border border-[#CBD7B5] flex items-center justify-center text-[#546B41] text-xs font-bold">3</div>
              <h3 className="text-sm font-bold text-[#2F3A22]">Package & Payment Details</h3>
            </div>
            
            <div className="mb-6 pb-6 border-b border-[#E2D4B8]">
              <label className="block text-xs font-semibold text-[#6B7556] mb-1.5">Payment Method <span className="text-[#EF4444]">*</span></label>
              <div className="flex rounded-lg border border-[#E2D4B8] overflow-hidden w-full bg-[#F9FAFC]">
                {['PREPAID','COD'].map(mode => (
                  <button key={mode} type="button" onClick={() => set('payment_mode', mode as any)}
                    className={`flex-1 py-2.5 text-sm font-semibold transition-colors ${form.payment_mode === mode ? 'bg-white shadow-[0_1px_3px_rgba(0,0,0,0.1)] border border-[#E2D4B8] text-[#2F3A22] rounded-md m-1' : 'bg-transparent text-[#8A9270] hover:text-[#546B41] m-1'}`}>
                    <div className="flex items-center justify-center gap-2">
                      {mode === 'PREPAID' ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 100 4h4a2 2 0 110 4H8m4-10v12"/></svg> : null}
                      {mode === 'PREPAID' ? 'Prepaid' : 'Cash on Delivery'}
                    </div>
                  </button>
                ))}
              </div>
            </div>
            {form.payment_mode === 'COD' && (
              <div className="mb-6 pb-6 border-b border-[#E2D4B8]">
                <ProInput label="COD Amount (₹)" required type="number" value={form.cod_amount} onChange={e => set('cod_amount', e.target.value)} />
              </div>
            )}
            <div className="grid grid-cols-4 gap-3">
              <ProInput label="Weight (kg)" required type="number" step="0.01" placeholder="0.50" value={form.package.weight} onChange={e => setPackage('weight', e.target.value)} />
              <ProInput label="Length (cm)" type="number" placeholder="10" value={form.package.length} onChange={e => setPackage('length', e.target.value)} />
              <ProInput label="Width (cm)" type="number" placeholder="10" value={form.package.width} onChange={e => setPackage('width', e.target.value)} />
              <ProInput label="Height (cm)" type="number" placeholder="10" value={form.package.height} onChange={e => setPackage('height', e.target.value)} />
            </div>
            {calcVolWeight() > 0 && (
              <div className="mt-3 flex items-center gap-2 text-xs text-[#546B41] bg-[#EDF0E4] border border-[#CBD7B5] rounded-lg px-3 py-2">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>
                Volumetric: <strong className="font-mono-nb">{calcVolWeight().toFixed(3)} kg</strong> — billed at the higher of dead/vol weight
              </div>
            )}
          </div>
        </div>
          </>
        )}

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#EADFC8] bg-white flex gap-3 shrink-0">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-lg border border-[#E2D4B8] bg-white text-sm font-semibold text-[#6B7556] hover:bg-[#F9FAFC] transition-colors">Cancel</button>
          <button type="button" onClick={handleSubmit} disabled={submitting}
            className="flex-1 py-2.5 rounded-lg bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] text-sm font-semibold hover:bg-[#E0E7CE] transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
            {submitting ? <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" strokeOpacity="0.25" /><path d="M12 2a10 10 0 0110 10" /></svg> : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 13l4 4L19 7" /></svg>}
            {submitting ? 'Creating...' : 'Create Order'}
          </button>
        </div>
      </div>

      {/* MUI Snackbar for Validation and API Errors */}
      <Snackbar 
        open={toast.open} 
        autoHideDuration={6000} 
        onClose={handleToastClose}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Alert onClose={handleToastClose} severity={toast.severity} variant="filled" sx={{ width: '100%', fontSize: '14px', alignItems: 'center' }}>
          {toast.message}
        </Alert>
      </Snackbar>
    </>
  );
}

/* ─────────────────────────────────────────────────────────
   Main Orders Page
   ───────────────────────────────────────────────────────── */
export default function OrdersPage() {
  const searchParams = useSearchParams();
  const [orders, setOrders]     = useState<any[]>([]);
  const [meta, setMeta]         = useState<any>(null);
  const [status, setStatus]     = useState(() => searchParams.get('tab') || 'unprocessed');
  const [search, setSearch]     = useState('');
  const [searchMode, setSearchMode] = useState('order_id');
  const [filters, setFilters] = useState<FilterState>({ startDate: '', endDate: '', courierId: '', paymentMode: '' });
  const [page, setPage]         = useState(1);
  const [limit, setLimit]       = useState(50);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editOrderId, setEditOrderId] = useState<string | null>(null);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [shipModal, setShipModal] = useState<{ open: boolean; ids: string[] }>({ open: false, ids: [] });
  /** Outcome of the last bulk ship run — drives the result modal. */
  const [shipResult, setShipResult] = useState<{
    results: ShipResultRow[];
    summary: ShipResultSummary | null;
  }>({ results: [], summary: null });
  /** Wallet top-up, prefilled with whatever the last run fell short by. */
  const [rechargeAmount, setRechargeAmount] = useState<number | null>(null);
  /**
   * Orders the last run could not pay for. Held across the top-up so they can
   * be shipped straight from the modal instead of hunting them down again.
   */
  const [pendingShip, setPendingShip] = useState<ShipResultRow[]>([]);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [pendingBalance, setPendingBalance] = useState(0);
  /** Unused credit room, so the modal counts what booking can really spend. */
  const [pendingCredit, setPendingCredit] = useState(0);
  const [retryShipping, setRetryShipping] = useState(false);

  /** Re-opens the pending list with a fresh wallet balance after a top-up. */
  /**
   * Bring back the pending-orders modal after a recharge — but only if the last
   * run actually left orders unshipped. Nothing pending means nothing to reopen.
   */
  async function reopenPending() {
    if (!pendingShip.length) return;
    try {
      const [walletRes, creditRes] = await Promise.all([
        api.get('/wallet'),
        // A seller without a facility gets 404/empty here; that just means no
        // credit room, not an error worth surfacing.
        api.get('/credit').catch(() => ({ data: null })),
      ]);
      setPendingBalance(Number(walletRes.data?.wallet?.balance ?? 0));
      setPendingCredit(Number(creditRes.data?.creditFacility?.availableCredit ?? 0));
    } catch {
      setPendingBalance(0);
      setPendingCredit(0);
    }
    setPendingOpen(true);
  }

  /** Ships the carried-over orders and swaps back to the result modal. */
  async function shipPending(orderIds: string[]) {
    setRetryShipping(true);
    try {
      const { data } = await api.post('/orders/bulk-book', { orderIds });
      notifyWalletChanged();
      setPendingOpen(false);
      setPendingShip([]);
      load();
      setSelected([]);
      setShipResult({ results: data.results || [], summary: data.summary });
    } catch (err) {
      console.error('Retry ship failed:', err);
    } finally {
      setRetryShipping(false);
    }
  }
  const [cancelModal, setCancelModal] = useState<{ open: boolean; ids: string[] }>({ open: false, ids: [] });
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    api.get('/couriers').then(r => setCouriers(r.data.couriers?.filter((c: Courier) => c.is_enabled !== false) || []));
  }, []);

  useEffect(() => { load(); }, [status, page, limit, filters.courierId, filters.paymentMode]);

  async function load() {
    setLoading(true); setError('');
    try {
      const params: any = { limit, page };
      
      if (status === 'unprocessed') params.status = 'unprocessed,failed';
      else if (status === 'in_transit') params.status = 'picked,in_transit';
      else if (status === 'rto') params.status = 'rto_initiated,rto_in_transit,rto_delivered';
      if (status !== 'all') params.status = status;

      if (search) {
        params.search = search;
        params.searchMode = searchMode;
      }
      if (filters.courierId) params.courierId = filters.courierId;
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;
      if (filters.paymentMode) params.paymentMode = filters.paymentMode;

      const { data } = await api.get('/orders', { params });
      setOrders(data.data); setMeta(data.meta);
      
      // Refresh counts real-time when list updates
      api.get('/orders/counts').then(r => setCounts(r.data.counts || {}));
    } catch (err: any) {
      setError(apiErrorMessage(err));
    }
    finally { setLoading(false); }
  }

const handleExport = async () => {
  try {
    const params: any = {};

    // Status filter
    if (status === "unprocessed") {
      params.status = "unprocessed,failed";
    } else if (status === "in_transit") {
      params.status = "picked,in_transit";
    } else if (status === "rto") {
      params.status = "rto_initiated,rto_in_transit,rto_delivered";
    } else if (status !== "all") {
      params.status = status;
    }

    // Search
    if (search) {
      params.search = search;
      params.searchMode = searchMode;
    }

    // Filters
    if (filters.courierId) {
      params.courierId = filters.courierId;
    }

    if (filters.startDate) {
      params.startDate = filters.startDate;
    }

    if (filters.endDate) {
      params.endDate = filters.endDate;
    }

    if (filters.paymentMode) {
      params.paymentMode = filters.paymentMode;
    }

    params.export = "true";

    const { data } = await api.get("/orders", {
      params,
    });

    if (!data.data || data.data.length === 0) {
      alert("No data to export");
      return;
    }

    // =====================================================
    // CONVERT API DATA TO IMPORT TEMPLATE FORMAT
    // =====================================================

    const rows = data.data.map((o: any) => {
      // Split consignee name into first and last name
      const fullName = (o.consignee_name || "").trim();

      const nameParts = fullName
        ? fullName.split(/\s+/)
        : [];

      const firstName = nameParts[0] || "";

      const lastName =
        nameParts.length > 1
          ? nameParts.slice(1).join(" ")
          : "";

      return {
        // 1
        "*Order Id":
          o.seller_order_id ||
          o.mozopost_order_id ||
          "",

        // 2
        "Pickup Address Id (Optional)":
          o.warehouse_id || "",

        // 3
        "*Buyer's Mobile No.":
          o.consignee_phone || "",

        // 4
        "*Buyer's First Name":
          firstName,

        // 5
        "Buyer's Last Name (Optional)":
          lastName,

        // 6
        "Email (Optional)":
          o.consignee_email || "",

        // 7
        "*Shipping Complete Address":
          [
            o.consignee_address1,
            o.consignee_address2,
          ]
            .filter(Boolean)
            .join(", "),

        // 8
        "Shipping Address Landmark (Optional)":
          "",

        // 9
        "*Shipping Address Pincode":
          o.consignee_pincode || "",

        // 10
        "*Shipping Address City":
          o.consignee_city || "",

        // 11
        "*Shipping Address State":
          o.consignee_state || "",

        // 12
        "*Shipping Address Country":
          "India",

        // 13
        "Billing Complete Address (Optional)":
          "",

        // 14
        "Billing Landmark (Optional)":
          "",

        // 15
        "Billing Pincode (Optional)":
          "",

        // 16
        "Billing City (Optional)":
          "",

        // 17
        "Billing State (Optional)":
          "",

        // 18
        "Billing Country (Optional)":
          "",

        // 19
        "*Product Name":
          o.item_description || "",

        // 20
        "*Per Unit Price in INR (Inclusive of Tax)":
          Number(o.declared_value || 0),

        // 21
        "*Product Quantity":
          Number(o.num_pieces || 1),

        // 22
        "*Master SKU":
          "",

        // 23
        "*Payment Method (COD/Prepaid)":
          o.payment_mode
            ? String(o.payment_mode).toUpperCase()
            : "",

        // 24
        "*Partial COD (Yes/No)":
          "No",

        // 25
        "Paid Amount (Rs.)":
          o.payment_mode?.toLowerCase() === "prepaid"
            ? Number(o.declared_value || 0)
            : 0,

        // 26
        "*Weight Of Shipment (kg)":
          Number(o.dead_weight_kg || 0),

        // 27
        "*Length (cm)":
          o.length_cm !== null &&
          o.length_cm !== undefined
            ? Number(o.length_cm)
            : "",

        // 28
        "*Breadth (cm)":
          o.width_cm !== null &&
          o.width_cm !== undefined
            ? Number(o.width_cm)
            : "",

        // 29
        "*Height (cm)":
          o.height_cm !== null &&
          o.height_cm !== undefined
            ? Number(o.height_cm)
            : "",

        // 30
        "Courier ID (Optional)":
          o.courier_id || "",
      };
    });

    // =====================================================
    // CREATE WORKSHEET
    // =====================================================

    const ws = XLSX.utils.json_to_sheet(rows);

    // =====================================================
    // COLUMN WIDTHS
    // =====================================================

    ws["!cols"] = [
      { wch: 20 }, // Order Id
      { wch: 25 }, // Pickup Address Id
      { wch: 22 }, // Buyer's Mobile
      { wch: 22 }, // First Name
      { wch: 28 }, // Last Name
      { wch: 30 }, // Email
      { wch: 40 }, // Shipping Address
      { wch: 32 }, // Shipping Landmark
      { wch: 25 }, // Shipping Pincode
      { wch: 22 }, // Shipping City
      { wch: 25 }, // Shipping State
      { wch: 22 }, // Shipping Country
      { wch: 40 }, // Billing Address
      { wch: 32 }, // Billing Landmark
      { wch: 25 }, // Billing Pincode
      { wch: 22 }, // Billing City
      { wch: 25 }, // Billing State
      { wch: 22 }, // Billing Country
      { wch: 40 }, // Product Name
      { wch: 35 }, // Price
      { wch: 20 }, // Quantity
      { wch: 22 }, // SKU
      { wch: 30 }, // Payment Method
      { wch: 25 }, // Partial COD
      { wch: 20 }, // Paid Amount
      { wch: 25 }, // Weight
      { wch: 18 }, // Length
      { wch: 18 }, // Breadth
      { wch: 18 }, // Height
      { wch: 25 }, // Courier ID
    ];

    // =====================================================
    // CREATE WORKBOOK
    // =====================================================

    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      wb,
      ws,
      "Order Sheet"
    );

    // =====================================================
    // DOWNLOAD XLSX
    // =====================================================

    XLSX.writeFile(
      wb,
      `Orders_Export_${new Date()
        .toISOString()
        .split("T")[0]}.xlsx`,
      {
        bookType: "xlsx",
      }
    );
  } catch (err) {
    console.error("Export failed:", err);
    alert("Export failed");
  }
};

  function toggleSelect(id: string) {
    setSelected(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  }
  function toggleAll() {
    setSelected(p => p.length === orders.length ? [] : orders.map(o => o.id));
  }

  /* Determine if current tab is pre-ship (hides AWB/Courier/Status/Freight) */
  const isPreShipTab = PRE_SHIP_TABS.has(status);

  /* Which selected orders are shippable */
  const shippableSelected = selected.filter(id => {
    const o = orders.find(x => x.id === id);
    return o && PRE_SHIP_STATUSES.has(o.status);
  });

  /* Which selected orders are cancelable (booked) */
  const cancelableSelected = selected.filter(id => {
    const o = orders.find(x => x.id === id);
    return o && o.status === 'booked';
  });

  function openBulkShip() {
    if (shippableSelected.length === 0) return;
    setShipModal({ open: true, ids: shippableSelected });
  }
  function openSingleShip(id: string) {
    setShipModal({ open: true, ids: [id] });
  }
  function openBulkCancel() {
    if (cancelableSelected.length === 0) return;
    setCancelModal({ open: true, ids: cancelableSelected });
  }

  return (
    <>
      <ShipModal
        open={shipModal.open}
        orderIds={shipModal.ids}
        onClose={() => setShipModal({ open: false, ids: [] })}
        onSuccess={() => { load(); setSelected([]); }}
        couriers={couriers}
        onResult={(results, summary) => setShipResult({ results, summary })}
      />
      <ShipResultModal
        open={!!shipResult.summary}
        results={shipResult.results}
        summary={shipResult.summary}
        onClose={() => setShipResult({ results: [], summary: null })}
        onRecharge={(amount) => {
          // Carry the unpaid orders across the top-up so they come back ready to ship.
          setPendingShip(shipResult.results.filter((r) => !r.success && r.reason === 'wallet'));
          setShipResult({ results: [], summary: null });
          setRechargeAmount(amount);
        }}
      />
      <PendingShipModal
        open={pendingOpen}
        pending={pendingShip}
        walletBalance={pendingBalance}
        creditAvailable={pendingCredit}
        shipping={retryShipping}
        onClose={() => { setPendingOpen(false); setPendingShip([]); }}
        onShip={shipPending}
        onRecharge={(amount) => { setPendingOpen(false); setRechargeAmount(amount); }}
      />
      <AddMoneyModal
        open={rechargeAmount !== null}
        initialAmount={rechargeAmount ?? undefined}
        onClose={() => { setRechargeAmount(null); load(); reopenPending(); }}
      />
      <CancelShipModal
        open={cancelModal.open}
        orderIds={cancelModal.ids}
        onClose={() => setCancelModal({ open: false, ids: [] })}
        onSuccess={() => { load(); setSelected([]); }}
      />
      <AddOrderDrawer
        open={drawerOpen}
        onClose={() => { setDrawerOpen(false); setEditOrderId(null); }}
        onSuccess={() => load()}
        couriers={couriers}
        editOrderId={editOrderId}
      />
      <BulkUploadModal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        onSuccess={() => load()}
      />

      <div className="animate-fade-up space-y-5">
        {/* ── Page Header ── */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#2F3A22] tracking-tight">
              Self-Ship Orders <span className="text-sm font-normal text-[#8A9270] ml-1">({meta?.total || orders.length} Orders)</span>
            </h1>
            <p className="text-sm text-[#8A9270] mt-1">Manage all your self-ship orders from here.</p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => { setEditOrderId(null); setDrawerOpen(true); }}
              className="bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] rounded-lg px-4 py-2 text-xs font-medium hover:bg-[#E0E7CE] transition-colors shadow-sm cursor-pointer"
            >
              + Create Order
            </button>
            <button
              onClick={() => setBulkModalOpen(true)}
              className="bg-white border border-[#CBD7B5] text-[#546B41] rounded-lg px-4 py-2 text-xs font-medium hover:bg-[#F9FAFC] transition-colors shadow-sm cursor-pointer"
            >
              Import Orders
            </button>
          </div>
        </div>

        {/* ── Tab Bar ── */}
        <div className="flex items-center gap-1 border-b border-[#EADFC8] overflow-x-auto pt-1">
          {STATUS_TABS.map((tab) => {
            const isActive = status === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => { setStatus(tab.key); setPage(1); setSelected([]); }}
                className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium whitespace-nowrap transition-colors border-b-2 -mb-px cursor-pointer ${
                  isActive
                    ? 'border-[#546B41] text-[#546B41] font-semibold'
                    : 'border-transparent text-[#8A9270] hover:text-[#2F3A22]'
                }`}
              >
                {tab.label}
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono-nb border ${
                    isActive
                      ? 'bg-[#EDF0E4] text-[#546B41] border-[#CBD7B5]'
                      : 'bg-[#FFF8EC] text-[#8A9270] border-[#E2D4B8]'
                  }`}
                >
                  {counts[tab.key] !== undefined ? counts[tab.key] : (status === tab.key ? (meta?.total || orders.length) : '0')}
                </span>
              </button>
            );
          })}
        </div>

        {/* ── Search & Filter Controls ── */}
        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={searchMode}
            onChange={(e) => setSearchMode(e.target.value)}
            className="bg-white border border-[#E2D4B8] rounded-lg px-3.5 py-2.5 text-xs font-semibold text-[#6B7556] shadow-sm cursor-pointer outline-none focus:border-[#546B41]"
          >
            <option value="order_id">{status === 'unprocessed' ? 'Order ID' : 'Order ID / AWB'}</option>
            <option value="user_name">Customer Name</option>
            <option value="user_phone">Customer Phone</option>
          </select>
          
          {status !== 'unprocessed' && (
            <select
              value={filters.courierId}
              onChange={(e) => {
                setPage(1);
                setFilters(prev => ({ ...prev, courierId: e.target.value }));
              }}
              className="bg-white border border-[#E2D4B8] rounded-lg px-3.5 py-2.5 text-xs font-semibold text-[#6B7556] shadow-sm cursor-pointer outline-none focus:border-[#546B41] max-w-[140px]"
            >
              <option value="">All Couriers</option>
              {couriers.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}

          <select
            value={filters.paymentMode}
            onChange={(e) => {
              setPage(1);
              setFilters(prev => ({ ...prev, paymentMode: e.target.value }));
            }}
            className="bg-white border border-[#E2D4B8] rounded-lg px-3.5 py-2.5 text-xs font-semibold text-[#6B7556] shadow-sm cursor-pointer outline-none focus:border-[#546B41]"
          >
            <option value="">All Payment Modes</option>
            <option value="prepaid">Prepaid</option>
            <option value="cod">COD</option>
          </select>

          <div className="flex-1 max-w-xs relative">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder={
                searchMode === 'user_name' 
                  ? "⌕ Search by Customer Name..." 
                  : searchMode === 'user_phone' 
                    ? "⌕ Search by Customer Phone..." 
                    : (status === 'unprocessed' ? "⌕ Search by Order ID..." : "⌕ Search by Order ID, AWB...")
              }
              className="w-full bg-white border border-[#E2D4B8] rounded-lg px-3.5 py-2 text-xs text-[#2F3A22] placeholder-[#B3B596] outline-none shadow-sm focus:border-[#546B41]"
            />
          </div>
          <div className="ml-auto flex items-center gap-2.5">
            <FilterPopover 
              couriers={couriers as any} 
              filters={filters} 
              setFilters={setFilters} 
              onApply={() => { setPage(1); load(); }} 
              hideCourier={true}
            />
          </div>
        </div>

        {/* ── Multi-Selection Bulk Action Toolbar ── */}
        {selected.length > 0 && (
          <div className="flex items-center gap-4 bg-[#EDF0E4] border border-[#CBD7B5] rounded-xl p-3 px-4 shadow-sm animate-fade-up">
            <span className="text-xs font-semibold text-[#546B41] font-mono-nb">
              {selected.length} selected
            </span>
            <div className="flex items-center gap-2">
              {status !== 'unprocessed' && (
                <button
                  onClick={async () => {
                    if (selected.length === 0) return;
                    try {
                      const orderIds = selected.join(',');
                      const res = await api.get(`/labels/generate?orderIds=${orderIds}`, { responseType: 'blob' });
                      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
                      window.open(url, '_blank');
                    } catch (err) {
                      alert(apiErrorMessage(err));
                    }
                  }}
                  className="bg-white border border-[#E2D4B8] hover:border-[#546B41] text-[#2F3A22] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                >
                  ⎙ Print Labels
                </button>
              )}
              {shippableSelected.length > 0 && (
                <button
                  onClick={openBulkShip}
                  className="bg-white border border-[#E2D4B8] hover:border-[#546B41] text-[#546B41] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                >
                  ✓ Confirm Ship ({shippableSelected.length})
                </button>
              )}
              {cancelableSelected.length > 0 && (
                <button
                  onClick={openBulkCancel}
                  className="bg-white border border-[#E2D4B8] hover:border-[#991B1B] text-[#991B1B] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                >
                  ✕ Cancel Shipments ({cancelableSelected.length})
                </button>
              )}
              <button
                onClick={handleExport}
                className="bg-white border border-[#E2D4B8] hover:border-[#546B41] text-[#2F3A22] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              >
                ↧ Export
              </button>
            </div>
            <button
              onClick={() => setSelected([])}
              className="ml-auto text-xs text-[#8A9270] hover:text-[#B4623F] transition-colors cursor-pointer"
            >
              Clear selection
            </button>
          </div>
        )}

        {/* ── Error Banner ── */}
        {error && (
          <div className="flex items-center gap-3 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm font-medium text-[#991B1B]">
            <span>⚠️</span> {error}
          </div>
        )}

        {/* ── Orders Table Container ── */}
        <div className="bg-white border border-[#EADFC8] rounded-xl overflow-hidden shadow-sm">
          <TableContainer>
            <Table sx={{ minWidth: 900, '& .MuiTableCell-root': { borderBottom: '1px solid #F6EEDB' } }} aria-label="orders table">
              <TableHead>
                <TableRow sx={{ backgroundColor: '#F6EEDB', '& th': { borderBottom: '1px solid #EADFC8', padding: '12px 16px', color: '#8A9270', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' } }}>
                  <TableCell padding="checkbox" sx={{ width: '40px' }}>
                    <input
                      type="checkbox"
                      checked={selected.length === orders.length && orders.length > 0}
                      onChange={toggleAll}
                      className="w-4 h-4 rounded border-[#E2D4B8] accent-[#546B41] cursor-pointer"
                    />
                  </TableCell>
                  <TableCell>Order ID</TableCell>
                  <TableCell>Payment</TableCell>
                  <TableCell>Items</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Created At</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} sx={{ padding: '32px', textAlign: 'center', color: '#8A9270', fontSize: '14px' }}>
                      Loading orders...
                    </TableCell>
                  </TableRow>
                ) : orders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} sx={{ padding: '48px', textAlign: 'center', borderBottom: 'none' }}>
                      <div className="flex flex-col items-center justify-center">
                        <div className="w-12 h-12 rounded-full bg-[#EDF0E4] text-[#546B41] flex items-center justify-center mb-3 font-bold text-lg">
                          ▤
                        </div>
                        <p className="text-sm font-medium text-[#2F3A22] mb-1">No orders found</p>
                        <p className="text-xs text-[#8A9270] mb-4">Get started by creating your first self-ship order.</p>
                        <button
                          onClick={() => { setEditOrderId(null); setDrawerOpen(true); }}
                          className="bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] rounded-lg px-4 py-2 text-xs font-semibold hover:bg-[#E0E7CE] transition-colors shadow-sm cursor-pointer"
                        >
                          + Create Order
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  orders.map((o) => {
                    const isSelected = selected.includes(o.id);
                    const s = STATUS_BADGE[o.status] || { classes: 'bg-[#EDF0E4] text-[#546B41]', label: o.status };
                    const payClass = PAYMENT_BADGE[o.payment_mode] || 'bg-[#F3ECD8] text-[#A9842E]';

                    return (
                      <TableRow
                        key={o.id}
                        hover
                        sx={{ 
                          backgroundColor: isSelected ? '#FFF8EC' : 'inherit',
                          '&:hover': { backgroundColor: '#FFF8EC' },
                          '& td': { padding: '16px', verticalAlign: 'top' }
                        }}
                      >
                        <TableCell padding="checkbox">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(o.id)}
                            className="w-4 h-4 rounded border-[#E2D4B8] accent-[#546B41] cursor-pointer mt-0.5"
                          />
                        </TableCell>
                        <TableCell>
                          <div className="font-mono-nb font-semibold text-[#2F3A22] text-xs">#{o.mozopost_order_id}</div>
                        </TableCell>
                        <TableCell>
                          <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded border ${payClass}`}>
                            {o.payment_mode?.toUpperCase()}
                          </span>
                          <div className="text-[11px] text-[#8A9270] mt-2 flex items-center gap-4">
                            <span className="font-mono-nb text-[#A9842E] font-semibold">₹{parseFloat(o.cod_amount || 0).toFixed(0)}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                         <div
                           className="text-[#2F3A22] text-xs font-medium leading-relaxed truncate max-w-[200px]"
                           title={`${o.consignee_name}'s Order Shipment Items`}
                         >
                           {o.item_description}'s Order Shipment Items
                         </div>
                       
                         <div className="text-[11px] text-[#8A9270] font-mono-nb mt-1.5">
                           Qty: 1 · {formatWeight(o.dead_weight_kg)}
                         </div>
                       </TableCell>
                        <TableCell>
                          <span className={`inline-block text-[10px] font-semibold font-mono-nb px-2 py-0.5 rounded-full border ${s.classes}`}>
                            {s.label}
                          </span>
                          <div className="text-[11px] text-[#8A9270] mt-1.5">
                            {new Date(o.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </div>
                          {!isPreShipTab && o.courier_name && (
                            <div className="text-[11px] text-[#546B41] font-mono-nb mt-1 font-medium">
                              {o.courier_name}
                            </div>
                          )}
                          {!isPreShipTab && o.awb_number && (
                            <div className="text-[11px] text-[#8A9270] font-mono-nb mt-0.5">
                              {o.awb_number}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-[#2F3A22] text-xs">{o.consignee_name}</div>
                          <div className="text-[11px] text-[#8A9270] font-mono-nb mt-0.5">{o.consignee_phone}</div>
                          <div className="text-[11px] text-[#8A9270] mt-0.5 truncate max-w-[120px]">{o.consignee_city}, {o.consignee_state}</div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs text-[#6B7556] font-mono-nb">
                            {new Date(o.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}
                          </div>
                        </TableCell>
                        <TableCell align="right">
                          {o.status === 'unprocessed' ? (
                            <button
                              onClick={() => {
                                setEditOrderId(o.id);
                                setDrawerOpen(true);
                              }}
                              className="text-xs font-semibold text-[#546B41] hover:text-[#2F3A22] transition-colors border border-[#CBD7B5] hover:border-[#546B41] bg-white rounded-md px-3 py-1.5"
                            >
                              Edit
                            </button>
                          ) : (
                            <button
                              onClick={async () => {
                                try {
                                  const res = await api.get(`/labels/generate?orderIds=${o.id}`, { responseType: 'blob' });
                                  const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
                                  window.open(url, '_blank');
                                } catch (err) {
                                  alert(apiErrorMessage(err));
                                }
                              }}
                              className="text-xs font-semibold text-[#2F3A22] hover:text-[#546B41] transition-colors border border-[#E2D4B8] hover:border-[#546B41] bg-white rounded-md px-3 py-1.5 whitespace-nowrap"
                            >
                              ⎙ Print Label
                            </button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>

          {/* Pagination */}
          {meta && meta.total > 0 && (
            <div className="flex items-center justify-between px-5 py-3.5 border-t border-[#EADFC8] bg-[#FFF8EC]">
              <div className="flex items-center gap-4">
                <span className="text-xs text-[#8A9270]">
                  Page {meta.page} of {meta.totalPages} · {meta.total} total orders
                </span>
                <div className="flex items-center gap-2 text-xs text-[#2F3A22]">
                  <span>View:</span>
                  <select
                    value={limit}
                    onChange={(e) => {
                      setLimit(Number(e.target.value));
                      setPage(1); // Reset to first page on limit change
                    }}
                    className="border border-[#E2D4B8] rounded px-2 py-1 bg-white text-xs outline-none focus:border-[#546B41] cursor-pointer"
                  >
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={500}>500</option>
                  </select>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-[#E2D4B8] bg-white text-[#2F3A22] hover:bg-[#EDF0E4] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  ← Prev
                </button>
                <button
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-[#E2D4B8] bg-white text-[#2F3A22] hover:bg-[#EDF0E4] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
