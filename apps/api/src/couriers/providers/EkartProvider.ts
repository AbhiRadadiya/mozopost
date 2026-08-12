import axios from 'axios';
import {
  CourierProvider,
  ServiceabilityRequest,
  ServiceabilityResponse,
  ShipmentResponse,
  UnifiedOrderData,
  TrackResponse,
  Address,
} from '../core/CourierProvider';
import { env } from '../../config/env';

/**
 * Ekart (Elite) Logistics Adapter
 * Implements the unified CourierProvider interface against Ekart's Elite API
 * (app.elite.ekartlogistics.in), per OpenAPI spec v3.8.9.
 *
 * Auth: POST /integrations/v2/auth/token/{client_id} with { username, password }
 * returns { access_token, expires_in }. Token is cached and refreshed on expiry.
 */

const EKART_STATUS_MAP: Record<string, string> = {
  'Order Placed': 'booked',
  'Pickup Pending': 'booked',
  'Pickup Scheduled': 'booked',
  'Out for Pickup': 'picked',
  'Picked Up': 'picked',
  'In Transit': 'in_transit',
  'Out for Delivery': 'out_for_delivery',
  Delivered: 'delivered',
  Undelivered: 'exception',
  'Not Picked': 'exception',
  'Shipment Delayed': 'exception',
  'Not Serviceable': 'exception',
  Cancelled: 'cancelled',
  'Seller Cancelled': 'cancelled',
  'Pickup Cancelled': 'cancelled',
  'RTO Requested': 'rto',
  'Seller RTO Requested': 'rto',
  'RTO In Transit': 'rto_in_transit',
  'RTO Out for Delivery': 'rto_in_transit',
  'RTO Delivered': 'rto_delivered',
  'RTO Failed': 'exception',
  Lost: 'exception',
  Damaged: 'exception',
};

function mapStatus(s: string): string {
  return EKART_STATUS_MAP[s] || (s ? s.toLowerCase().replace(/\s+/g, '_') : 'unknown');
}

export class EkartProvider implements CourierProvider {
  public readonly providerCode = 'EKART';

  private baseUrl: string;
  private clientId: string;
  private username: string;
  private password: string;

  private token: string | null = null;
  private tokenExpiry = 0;
  private registeredWarehouses = new Set<string>();

  constructor() {
    const c = env.COURIERS.ekart as any;
    this.baseUrl = c.baseUrl || 'https://app.elite.ekartlogistics.in';
    this.clientId = c.clientId || '';
    this.username = c.username || '';
    this.password = c.password || '';
  }

  private async getToken(force = false): Promise<string> {
    const now = Date.now();
    if (!force && this.token && now < this.tokenExpiry) return this.token;

    const res = await axios.post(
      `${this.baseUrl}/integrations/v2/auth/token/${this.clientId}`,
      { username: this.username, password: this.password },
      { headers: { 'Content-Type': 'application/json' }, timeout: 15000 },
    );

    const token = res.data?.access_token;
    if (!token) throw new Error('Ekart auth failed: no access_token in response');
    const expiresIn = Number(res.data?.expires_in) || 3600;
    this.token = token;
    this.tokenExpiry = now + (expiresIn - 60) * 1000;
    return token;
  }

  private async authed<T = any>(
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    opts: { body?: any; params?: any; responseType?: any } = {},
  ): Promise<T> {
    const call = async () => {
      const token = await this.getToken();
      return axios.request<T>({
        method,
        url: `${this.baseUrl}${path}`,
        data: opts.body,
        params: opts.params,
        responseType: opts.responseType,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        timeout: 20000,
      });
    };
    try {
      return (await call()).data;
    } catch (err: any) {
      if (err.response?.status === 401) {
        await this.getToken(true);
        return (await call()).data;
      }
      throw err;
    }
  }

  async registerWarehouse(warehouseId: string, address: Address, sellerName: string): Promise<boolean> {
    try {
      const alias = warehouseId.replace(/[^a-zA-Z0-9_]/g, '_').substring(0, 50) || `WH_${address.pincode}`;
      
      if (this.registeredWarehouses.has(alias)) {
        return true;
      }

      const payload = {
        alias,
        phone: Number(String(address.phone).replace(/\D/g, '').slice(-10)) || 9999999999,
        address_line1: address.address_line1.substring(0, 100),
        address_line2: (address.address_line2 || '').substring(0, 100) || undefined,
        pincode: Number(address.pincode),
        city: address.city || 'Unknown',
        state: address.state || 'Unknown',
        country: address.country || 'India'
      };

      await this.authed('post', '/api/v2/address', { body: payload });
      console.log(`[EKART] Registered warehouse with alias: ${alias}`);
      this.registeredWarehouses.add(alias);
      return true;
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message;
      const desc = err.response?.data?.description || '';
      
      if (msg === 'SWIFT_MALFORMED_INPUT_EXCEPTION' && desc.includes('already used by the user')) {
        const alias = warehouseId.replace(/[^a-zA-Z0-9_]/g, '_').substring(0, 50) || `WH_${address.pincode}`;
        this.registeredWarehouses.add(alias);
        return true;
      }
      
      console.error('[EKART] Pre-register location failed:', err.response?.data || err.message);
      return false;
    }
  }

  async checkServiceability(req: ServiceabilityRequest): Promise<ServiceabilityResponse> {
    try {
      const data = await this.authed('get', `/api/v2/serviceability/${req.delivery_pincode}`);
      console.log("data", data);
      const ok = data?.status === true || data?.status === 'Serviceable' || !!data?.details;
      if (!ok) return { is_serviceable: false, error_message: data?.remark || 'Pincode not serviceable' };
      return { is_serviceable: true, estimated_delivery_days: 3 };
    } catch (err: any) {
      console.error('[EKART] Serviceability failed:', err.message);
      return { is_serviceable: false, error_message: err.response?.data?.message || err.message };
    }
  }

  async createShipment(order: UnifiedOrderData): Promise<ShipmentResponse> {
    try {
      const isCod = order.payment_mode === 'COD';
      const isReverse = (order as any).is_reverse === true;

      const loc = (a: Address, type = 'Office') => ({
        location_type: type,
        address: a.address_line1 + (a.address_line2 ? `, ${a.address_line2}` : ''),
        city: a.city,
        state: a.state,
        country: a.country || 'India',
        name: a.name,
        phone: Number(String(a.phone).replace(/\D/g, '').slice(-10)) || 0,
        pin: Number(a.pincode) || 0,
      });

      const taxable = +(order.total_value / 1.18).toFixed(2);
      const taxValue = +(order.total_value - taxable).toFixed(2);

      const sellerAddr = isReverse ? order.delivery_address : order.pickup_address;
      const consigneeAddr = isReverse ? order.pickup_address : order.delivery_address;

      const pickupAlias = sellerAddr.name 
        ? sellerAddr.name.replace(/[^a-zA-Z0-9_]/g, '_').substring(0, 50) 
        : `WH_${sellerAddr.pincode}`;
      
      await this.registerWarehouse(pickupAlias, sellerAddr, sellerAddr.name).catch((e) => 
        console.error('[EKART] Pre-register warehouse failed, proceeding anyway', e)
      );

      const body: any = {
        seller_name: sellerAddr.name,
        seller_address: sellerAddr.address_line1,
        consignee_gst_amount: 0,
        order_number: order.order_id,
        invoice_number: (order as any).invoice_number || `INV-${order.order_id}`,
        invoice_date: (order as any).invoice_date || new Date().toISOString().slice(0, 10),
        consignee_name: consigneeAddr.name,
        products_desc: (order.items || []).map((i) => i.name).join(', ').slice(0, 200) || 'Order',
        payment_mode: isReverse ? 'Pickup' : isCod ? 'COD' : 'Prepaid',
        category_of_goods: (order as any).category_of_goods || 'General',
        total_amount: order.total_value,
        tax_value: taxValue,
        taxable_amount: taxable,
        commodity_value: String(taxable),
        cod_amount: isCod ? order.cod_amount : 0,
        quantity: order.items?.length || 1,
        weight: order.dimensions.weight || 500,
        length: order.dimensions.length || 10,
        height: order.dimensions.height || 10,
        width: order.dimensions.width || 10,
        drop_location: loc(order.delivery_address, 'Home'),
        pickup_location: { ...loc(order.pickup_address, 'Office'), name: pickupAlias },
        return_location: { ...loc(order.pickup_address, 'Office'), name: pickupAlias }
      };

      if ((order as any).seller_gst_tin) body.seller_gst_tin = (order as any).seller_gst_tin;
      if ((order.items?.[0] as any)?.hsn_code) body.hsn_code = (order.items?.[0] as any).hsn_code;
      if (isReverse) body.return_reason = (order as any).return_reason || 'Customer return';

      const data = await this.authed('put', '/api/v1/package/create', { body });

      const awb = data?.tracking_id || data?.wbn || data?.id || data?.data?.tracking_id;
      if (awb) {
        return {
          success: true,
          awb_number: String(awb),
          courier_order_id: order.order_id,
          label_url: `${this.baseUrl}/api/v1/package/label`,
        };
      }
      return { success: false, error_message: data?.message || data?.description || 'Ekart booking failed' };
    } catch (err: any) {
      console.error('[EKART] Create shipment failed response data:', JSON.stringify(err.response?.data, null, 2));
      const msg = err.response?.data?.message || err.response?.data?.description || err.message;
      console.error('[EKART] Create shipment failed:', msg);
      return { success: false, error_message: msg };
    }
  }

  async trackShipment(awb: string): Promise<TrackResponse> {
    try {
      const data = await this.authed('get', `/api/v1/track/${awb}`);
      const track = data?.track;
      if (!track) throw new Error('No tracking data');
      return {
        awb_number: awb,
        current_status: mapStatus(track.status),
        raw_status: track.desc || track.status || 'unknown',
        location: track.location || '',
        timestamp: track.ctime ? new Date(track.ctime).toISOString() : new Date().toISOString(),
      };
    } catch (err: any) {
      console.error('[EKART] Tracking failed:', err.message);
      return { awb_number: awb, current_status: 'unknown', raw_status: 'unknown', timestamp: new Date().toISOString() };
    }
  }

  async trackHistory(awb: string): Promise<{ status: string; ndrStatus?: string; attempts?: number; ndrActions?: string[]; scans: TrackResponse[] }> {
    const data = await this.authed('get', `/api/v1/track/${awb}`);
    const track = data?.track || {};
    const scans = (track.details || []).map((d: any) => ({
      awb_number: awb,
      current_status: mapStatus(d.status),
      raw_status: d.desc || d.status || '',
      location: d.location || '',
      timestamp: d.ctime ? new Date(d.ctime).toISOString() : '',
    }));
    return { status: mapStatus(track.status), ndrStatus: track.ndrStatus, attempts: track.attempts, ndrActions: track.ndrActions, scans };
  }

  async cancelShipment(awb: string): Promise<boolean> {
    try {
      const data = await this.authed('delete', '/api/v1/package/cancel', { params: { tracking_id: awb } });
      return data?.status === true || data?.success === true || data?.statusCode === 200;
    } catch (err: any) {
      console.error('[EKART] Cancel failed:', err.message);
      return false;
    }
  }

  async submitNdrAction(
    awb: string,
    action: 'Re-Attempt' | 'RTO',
    opts: { date?: number; phone?: string; address?: string } = {},
  ): Promise<{ success: boolean; message?: string }> {
    try {
      const body: any = { wbn: awb, action };
      if (action === 'Re-Attempt') {
        body.date = opts.date ?? Date.now() + 24 * 60 * 60 * 1000;
        if (opts.phone) body.phone = opts.phone;
        if (opts.address) body.address = opts.address;
      }
      const data = await this.authed('post', '/api/v2/package/ndr', { body });
      return { success: data?.status === true || data?.statusCode === 200 || !!data?.success, message: data?.message };
    } catch (err: any) {
      console.error('[EKART] NDR action failed:', err.message);
      return { success: false, message: err.response?.data?.message || err.message };
    }
  }

  async getLabel(awbs: string[]): Promise<Buffer | null> {
    try {
      const data = await this.authed<ArrayBuffer>('post', '/api/v1/package/label', {
        body: { ids: awbs.slice(0, 100) },
        responseType: 'arraybuffer',
      });
      return Buffer.from(data);
    } catch (err: any) {
      console.error('[EKART] Label download failed:', err.message);
      return null;
    }
  }

  async getEstimate(
    pickupPincode: string,
    dropPincode: string,
    grams: number,
    invoiceAmount: number,
    isCod: boolean,
    dims?: { length: number; height: number; width: number },
  ): Promise<{ total: number; shippingCharge: number; codCharge: number; billingWeight: number; zone: string } | null> {
    try {
      const data = await this.authed('post', '/data/pricing/estimate', {
        body: {
          pickupPincode,
          dropPincode,
          invoiceAmount,
          weight: grams,
          length: dims?.length ?? 10,
          height: dims?.height ?? 10,
          width: dims?.width ?? 10,
          serviceType: 'Forward',
          codAmount: isCod ? invoiceAmount : 0,
        },
      });
      const r = Array.isArray(data) ? data[0] : data;
      return {
        total: r?.total ?? 0,
        shippingCharge: r?.shippingCharge ?? 0,
        codCharge: r?.codCharge ?? 0,
        billingWeight: r?.billingWeight ?? 0,
        zone: r?.zone ?? '',
      };
    } catch (err: any) {
      console.error('[EKART] Estimate failed:', err.message);
      return null;
    }
  }

  async actionNdr(awb: string, action: 'REATTEMPT' | 'RTO', instructions?: string): Promise<boolean> {
    try {
      console.log(`[Ekart] Actioning NDR for AWB: ${awb}, Action: ${action}`);

      // Adjust endpoint depending on Ekart's specific NDR action API
      const payload = {
        tracking_id: awb,
        action: action === 'REATTEMPT' ? 'REATTEMPT' : 'RTO',
        remarks: instructions || (action === 'REATTEMPT' ? 'Customer wants delivery' : 'Return requested')
      };

      const res = await this.authed('post', '/v1/ndr/action', { body: payload });

      console.log(`[Ekart] NDR Action Response:`, res);
      return true; // We assume authed throws if it fails
    } catch (err: any) {
      console.error(`[Ekart] NDR Action Error for AWB ${awb}:`, err.response?.data || err.message);
      return false;
    }
  }
}
