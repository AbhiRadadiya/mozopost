import axios from 'axios';
import { env } from '../../config/env';
import {
  CourierProvider,
  ServiceabilityRequest,
  ServiceabilityResponse,
  ShipmentResponse,
  UnifiedOrderData,
  TrackResponse,
  Address,
} from '../core/CourierProvider';

/**
 * XpressBees Logistics Adapter
 * Implements the unified CourierProvider interface against XpressBees'
 * shipment.xpressbees.com REST API (v2).
 *
 * Auth flow: POST /api/users/login with { email, password } returns a bearer
 * token. Tokens are cached in-process and refreshed on 401 or expiry.
 *
 * Reference: XpressBees Custom API (apidoc v1.1.5).
 */

interface XbCourierRate {
  id: string;
  name: string;
  freight_charges: number;
  cod_charges: number;
  total_charges: number;
  min_weight: number;
  chargeable_weight: number;
}

// XpressBees status_code → our unified status
const XB_STATUS_MAP: Record<string, string> = {
  PP: 'booked',            // Pending Pickup
  IT: 'in_transit',        // In Transit
  EX: 'exception',         // Exception (NDR)
  FD: 'out_for_delivery',  // Out For Delivery
  DL: 'delivered',         // Delivered
  RT: 'rto',               // RTO
  'RT-IT': 'rto_in_transit',
  'RT-DL': 'rto_delivered',
};

export class XpressbeesProvider implements CourierProvider {
  public readonly providerCode = 'XPRESSBEES';

  private baseUrl = 'https://shipment.xpressbees.com/api';
  private email: string;
  private password: string;

  private token: string | null = null;
  private tokenExpiry = 0; // epoch ms

  constructor() {
    this.email = env.COURIERS.xpressbees.email;
    this.password = env.COURIERS.xpressbees.password;
  }

  // ── auth ────────────────────────────────────────────────────────────
  private async getToken(force = false): Promise<string> {
    const now = Date.now();
    if (!force && this.token && now < this.tokenExpiry) return this.token;

    const res = await axios.post(
      `${this.baseUrl}/users/login`,
      { email: this.email, password: this.password },
      { headers: { 'Content-Type': 'application/json' }, timeout: 15000 },
    );

    // API returns { status, data: <token> } or { data: { token } } across versions.
    const token: string | undefined =
      res.data?.data?.token || res.data?.data || res.data?.token;
    if (!token) throw new Error('XpressBees login failed: no token in response');

    this.token = token;
    this.tokenExpiry = now + 6 * 60 * 60 * 1000; // cache 6h (tokens are long-lived)
    return token;
  }

  /** axios wrapper that injects the bearer token and retries once on 401. */
  private async authed<T = any>(
    method: 'get' | 'post',
    path: string,
    body?: any,
  ): Promise<T> {
    const call = async () => {
      const token = await this.getToken();
      return axios.request<T>({
        method,
        url: `${this.baseUrl}${path}`,
        data: body,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        timeout: 20000,
      });
    };
    try {
      const res = await call();
      return res.data;
    } catch (err: any) {
      if (err.response?.status === 401) {
        await this.getToken(true); // force refresh
        const res = await call();
        return res.data;
      }
      throw err;
    }
  }

  // ── serviceability + rate ───────────────────────────────────────────
  async checkServiceability(req: ServiceabilityRequest): Promise<ServiceabilityResponse> {
    try {
      const data = await this.authed('post', '/courier/serviceability', {
        origin: req.pickup_pincode,
        destination: req.delivery_pincode,
        payment_type: req.payment_mode === 'COD' ? 'cod' : 'prepaid',
        order_amount: '999',
        weight: String(req.weight || 500),
        length: '10',
        breadth: '10',
        height: '10',
      });

      const couriers: XbCourierRate[] = data?.data || [];
      if (data?.status && couriers.length > 0) {
        return { is_serviceable: true, estimated_delivery_days: 3 };
      }
      return { is_serviceable: false, error_message: data?.message || 'Not serviceable' };
    } catch (err: any) {
      console.error('[XPRESSBEES] Serviceability failed:', err.message);
      return { is_serviceable: false, error_message: err.message };
    }
  }

  /**
   * Fetch live freight + COD charges between two pincodes.
   * Used by the rate calculator / seller quote flow.
   */
  async getRates(
    origin: string,
    destination: string,
    paymentMode: 'PREPAID' | 'COD',
    orderAmount: number,
    weightGrams: number,
  ): Promise<XbCourierRate[]> {
    const data = await this.authed('post', '/courier/serviceability', {
      origin,
      destination,
      payment_type: paymentMode === 'COD' ? 'cod' : 'prepaid',
      order_amount: String(orderAmount),
      weight: String(weightGrams || 500),
      length: '10',
      breadth: '10',
      height: '10',
    });
    return data?.data || [];
  }

  // ── create shipment ─────────────────────────────────────────────────
  async createShipment(order: UnifiedOrderData): Promise<ShipmentResponse> {
    try {
      const isCod = order.payment_mode === 'COD';
      const isReverse = (order as any).is_reverse === true;

      const payload = {
        order_number: order.order_id,
        payment_type: isCod ? 'cod' : 'prepaid',
        order_amount: order.total_value,
        order_type: isReverse ? 'reverse' : 'forward',
        // COD collectable must be 0 for prepaid, ≤ order amount for COD
        collectable_amount: isCod ? order.cod_amount : 0,
        package_weight: order.dimensions.weight, // grams
        package_length: order.dimensions.length,
        package_breadth: order.dimensions.width,
        package_height: order.dimensions.height,
        request_auto_pickup: 'yes',
        consignee: {
          name: order.delivery_address.name,
          address: order.delivery_address.address_line1,
          address_2: order.delivery_address.address_line2 || '',
          city: order.delivery_address.city,
          state: order.delivery_address.state,
          pincode: order.delivery_address.pincode,
          phone: order.delivery_address.phone,
        },
        pickup: {
          warehouse_name: order.pickup_address.name,
          name: order.pickup_address.name,
          address: order.pickup_address.address_line1,
          address_2: order.pickup_address.address_line2 || '',
          city: order.pickup_address.city,
          state: order.pickup_address.state,
          pincode: order.pickup_address.pincode,
          phone: order.pickup_address.phone,
        },
        order_items: order.items.map((it) => ({
          name: it.name,
          qty: String(it.quantity),
          price: String(it.price),
          sku: it.sku,
        })),
      };

      const data = await this.authed('post', '/shipments2', payload);

      if (data?.status && data?.data?.awb_number) {
        return {
          success: true,
          awb_number: data.data.awb_number,
          courier_order_id: String(data.data.shipment_id || data.data.order_id || ''),
          label_url: data.data.label,
        };
      }
      return { success: false, error_message: data?.message || 'XpressBees booking failed' };
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message;
      console.error('[XPRESSBEES] Create shipment failed:', msg);
      return { success: false, error_message: msg };
    }
  }

  // ── track ───────────────────────────────────────────────────────────
  async trackShipment(awb: string): Promise<TrackResponse> {
    try {
      const data = await this.authed('get', `/shipments2/track/${awb}`);
      const d = data?.data;
      if (!data?.status || !d) throw new Error(data?.message || 'No tracking data');

      const history: any[] = d.history || [];
      const latest = history.length ? history[history.length - 1] : null;
      const code = latest?.status_code || '';

      return {
        awb_number: awb,
        current_status: XB_STATUS_MAP[code] || d.status || 'unknown',
        raw_status: latest?.message || d.status || 'unknown',
        location: latest?.location || '',
        timestamp: latest?.event_time || new Date().toISOString(),
      };
    } catch (err: any) {
      console.error('[XPRESSBEES] Tracking failed:', err.message);
      return {
        awb_number: awb,
        current_status: 'unknown',
        raw_status: 'unknown',
        timestamp: new Date().toISOString(),
      };
    }
  }

  /** Full scan history — used by the tracking timeline UI. */
  async trackHistory(awb: string): Promise<TrackResponse[]> {
    const data = await this.authed('get', `/shipments2/track/${awb}`);
    const history: any[] = data?.data?.history || [];
    return history.map((h) => ({
      awb_number: awb,
      current_status: XB_STATUS_MAP[h.status_code] || 'unknown',
      raw_status: h.message || '',
      location: h.location || '',
      timestamp: h.event_time || '',
    }));
  }

  // ── cancel ──────────────────────────────────────────────────────────
  async cancelShipment(awb: string): Promise<boolean> {
    try {
      const data = await this.authed('post', '/shipments2/cancel', { awb });
      return !!data?.status;
    } catch (err: any) {
      console.error('[XPRESSBEES] Cancel failed:', err.message);
      return false;
    }
  }

  // ── manifest (XpressBees-specific extra) ────────────────────────────
  /** Generate a manifest PDF for a batch of AWBs. Returns the PDF URL. */
  async generateManifest(awbs: string[]): Promise<string | null> {
    try {
      const data = await this.authed('post', '/shipments2/manifest', { awbs });
      return data?.status ? data.data : null;
    } catch (err: any) {
      console.error('[XPRESSBEES] Manifest failed:', err.message);
      return null;
    }
  }

  // ── NDR ─────────────────────────────────────────────────────────────
  /** Fetch open NDR shipments (courier exceptions). */
  async getNdrList(awbFilter?: string): Promise<any[]> {
    try {
      const path = awbFilter ? `/ndr?awb_number=${awbFilter}` : '/ndr';
      const data = await this.authed('get', path);
      return data?.status ? data.data : [];
    } catch (err: any) {
      console.error('[XPRESSBEES] NDR list failed:', err.message);
      return [];
    }
  }

  /**
   * Submit NDR actions. XpressBees supports: re-attempt, change_address,
   * change_phone. Up to 100 AWBs per request.
   */
  async submitNdrAction(
    actions: Array<{
      awb: string;
      action: 're-attempt' | 'change_address' | 'change_phone';
      action_data: Record<string, string>;
    }>,
  ): Promise<any[]> {
    try {
      const data = await this.authed('post', '/ndr/create', actions);
      return Array.isArray(data) ? data : data?.data || [];
    } catch (err: any) {
      console.error('[XPRESSBEES] NDR action failed:', err.message);
      throw err;
    }
  }

  // ── courier list ────────────────────────────────────────────────────
  async getCourierList(): Promise<Array<{ id: string; name: string }>> {
    try {
      const data = await this.authed('get', '/courier');
      return data?.status ? data.data : [];
    } catch (err: any) {
      console.error('[XPRESSBEES] Courier list failed:', err.message);
      return [];
    }
  }

  async actionNdr(awb: string, action: 'REATTEMPT' | 'RTO', instructions?: string): Promise<boolean> {
    try {
      console.log(`[Xpressbees] Actioning NDR for AWB: ${awb}, Action: ${action}`);
      const xbAction = action === 'REATTEMPT' ? 're-attempt' : 'return';
      
      const payload = [{
        awb: awb,
        action: xbAction,
        action_data: { remarks: instructions || '' }
      }];
      
      const data = await this.authed('post', '/ndr/create', payload);
      console.log(`[Xpressbees] NDR Action Response:`, data);
      
      return true; // Adjust based on actual API response format
    } catch (err: any) {
      console.error(`[Xpressbees] NDR Action Error for AWB ${awb}:`, err.message);
      return false;
    }
  }
}
