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
 * Delhivery B2C (Express) Logistics Adapter
 * Implements the unified CourierProvider interface against Delhivery's
 * last-mile B2C API (one.delhivery.com / track.delhivery.com).
 *
 * Auth: static API token in the `Authorization: Token <key>` header. The same
 * token works across all endpoints for a given environment (staging/prod).
 *
 * Reference: Delhivery Express B2C developer portal.
 * Endpoints implemented:
 *   - GET  /c/api/pin-codes/json/           serviceability
 *   - GET  /waybill/api/fetch/json/         fetch a waybill in advance
 *   - POST /api/cmu/create.json             order creation / manifestation
 *   - GET  /api/v1/packages/json/           tracking (StatusCode + scans)
 *   - POST /api/p/update                    NDR actions (defer / edit / re-attempt)
 *   - POST /api/p/edit                      cancel / edit order
 *   - GET  /api/p/packing_slip              packing slip / shipping label (JSON)
 *   - GET  /api/kinko/v1/invoice/charges/.json   shipping cost estimate
 *   - POST /fm/request/new/                 pickup request
 *   - POST /api/backend/clientwarehouse/create/  warehouse registration
 */

// Delhivery Status → our unified status
const DL_STATUS_MAP: Record<string, string> = {
  Manifested: 'booked',
  'In Transit': 'in_transit',
  Pending: 'exception',
  Dispatched: 'out_for_delivery',
  Delivered: 'delivered',
  RTO: 'rto',
  DTO: 'rto',
  Returned: 'rto_delivered',
  'Picked Up': 'picked',
  'Not Picked': 'exception',
  LOST: 'exception',
};

function mapStatus(dlStatus: string): string {
  return DL_STATUS_MAP[dlStatus] || (dlStatus ? dlStatus.toLowerCase().replace(/\s+/g, '_') : 'unknown');
}

export class DelhiveryProvider implements CourierProvider {
  public readonly providerCode = 'DELHIVERY';

  private apiKey: string;
  private baseUrl: string;
  private clientName: string;

  constructor() {
    this.apiKey = env.COURIERS.delhivery.apiKey;
    this.baseUrl = env.COURIERS.delhivery.baseUrl || 'https://track.delhivery.com';
    this.clientName = (env.COURIERS.delhivery as any).clientName || '';
  }

  private authHeaders(json = true) {
    return {
      Authorization: `Token ${this.apiKey}`,
      ...(json ? { 'Content-Type': 'application/json' } : {}),
      Accept: 'application/json',
    };
  }

  // ── serviceability ──────────────────────────────────────────────────
  async checkServiceability(req: ServiceabilityRequest): Promise<ServiceabilityResponse> {
    try {
      const res = await axios.get(`${this.baseUrl}/c/api/pin-codes/json/?filter_codes=${req.delivery_pincode}`, {
        headers: this.authHeaders(),
        timeout: 10000,
      });

      const data = res.data?.delivery_codes?.[0]?.postal_code;
      if (!data) {
        return { is_serviceable: false, error_message: 'Pincode not serviceable' };
      }
      if (req.payment_mode === 'COD' && data.cod !== 'Y') {
        return { is_serviceable: false, error_message: 'COD not available for this pincode' };
      }
      if (req.payment_mode === 'PREPAID' && data.pre_paid !== 'Y') {
        return { is_serviceable: false, error_message: 'Prepaid delivery not available for this pincode' };
      }
      return { is_serviceable: true, estimated_delivery_days: 4 };
    } catch (err: any) {
      console.error(`[DELHIVERY] Serviceability check failed:`, err.message);
      return { is_serviceable: false, error_message: 'Serviceability check failed via API' };
    }
  }

  /** Fetch a fresh waybill in advance (optional; order creation auto-generates otherwise). */
  async fetchWaybill(): Promise<string | null> {
    if (!this.clientName) return null;
    try {
      const res = await axios.get(`${this.baseUrl}/waybill/api/fetch/json/?cl=${encodeURIComponent(this.clientName)}`, {
        headers: this.authHeaders(),
        timeout: 10000,
      });
      // API returns the waybill as a bare quoted string or { waybill }
      const wb = typeof res.data === 'string' ? res.data.replace(/"/g, '') : res.data?.waybill;
      return wb || null;
    } catch (err: any) {
      console.error('[DELHIVERY] Fetch waybill failed:', err.message);
      return null;
    }
  }

  // ── order creation / manifestation ──────────────────────────────────
  async createShipment(order: UnifiedOrderData): Promise<ShipmentResponse> {
    const isReverse = (order as any).is_reverse === true;
    const paymentMode = isReverse ? 'Pickup' : order.payment_mode === 'COD' ? 'COD' : 'Prepaid';

    const shipmentAddress = isReverse ? order.pickup_address : order.delivery_address;
    const warehouseAddress = isReverse ? order.delivery_address : order.pickup_address;

    const buildData = () => JSON.stringify({
      shipments: [
        {
          name: shipmentAddress.name,
          add: shipmentAddress.address_line1,
          add2: shipmentAddress.address_line2 || '',
          city: shipmentAddress.city,
          state: shipmentAddress.state,
          pin: shipmentAddress.pincode,
          country: shipmentAddress.country || 'India',
          phone: shipmentAddress.phone,
          order: `${order.order_id}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
          payment_mode: paymentMode,
          cod_amount: order.payment_mode === 'COD' ? order.cod_amount : 0,
          total_amount: order.total_value,
          weight: order.dimensions.weight,
          shipment_width: order.dimensions.width,
          shipment_height: order.dimensions.height,
          shipment_length: order.dimensions.length,
          quantity: order.items?.length || 1,
          products_desc: (order.items || []).map((i) => i.name).join(', ').slice(0, 200) || 'Order',
          hsn_code: (order.items?.[0] as any)?.hsn_code || '',
          seller_gst_tin: (order as any).seller_gst_tin || '',
          return_direction: isReverse ? 'RTO' : undefined,
        },
      ],
      pickup_location: {
        name: warehouseAddress.name.startsWith('MZP_') ? warehouseAddress.name : `MZP_${warehouseAddress.name.replace(/-/g, '')}`,
        add: warehouseAddress.address_line1,
        city: warehouseAddress.city,
        state: warehouseAddress.state,
        pin: warehouseAddress.pincode,
        country: warehouseAddress.country || 'India',
        phone: warehouseAddress.phone,
      },
    });

    const doShip = async () => {
      const payload = new URLSearchParams({ format: 'json', data: buildData() }).toString();
      const res = await axios.post(`${this.baseUrl}/api/cmu/create.json`, payload, {
        headers: { Authorization: `Token ${this.apiKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 15000,
      });
      return res;
    };

    try {
      let res = await doShip();
      let pkg = res.data?.packages?.[0];

      const getErrorString = () => {
        const remarks = pkg?.remarks ? (typeof pkg.remarks === 'string' ? pkg.remarks : JSON.stringify(pkg.remarks)) : '';
        return (pkg?.error || remarks || res.data?.rmk || '').toString().toLowerCase();
      };

      // Delhivery aggregator model: auto-register the warehouse on first use.
      if ((!pkg || pkg.error || !pkg.waybill || pkg.status === 'Fail') && getErrorString().includes('clientwarehouse matching query does not exist')) {
        console.log(`[DELHIVERY] Auto-registering missing warehouse ${warehouseAddress.name}...`);
        await this.registerWarehouse(warehouseAddress.name, warehouseAddress, warehouseAddress.name).catch((e) =>
          console.error('[DELHIVERY] Auto-register failed:', e.message),
        );
        res = await doShip();
        pkg = res.data?.packages?.[0];
      }

      if (!pkg || pkg.error || !pkg.waybill || pkg.status === 'Fail') {
        return { success: false, error_message: getErrorString() || 'Delhivery booking failed' };
      }
      return {
        success: true,
        awb_number: pkg.waybill,
        courier_order_id: order.order_id,
        // packing slip endpoint doubles as the shipping-label source
        label_url: `${this.baseUrl}/api/p/packing_slip?wbns=${pkg.waybill}`,
      };
    } catch (err: any) {
      console.error('[DELHIVERY] Create shipment failed response data:', JSON.stringify(err.response?.data, null, 2));
      const errMsg = err.response?.data?.rmk || err.response?.data?.error || err.message;
      console.error('[DELHIVERY] Create shipment error:', errMsg);
      return { success: false, error_message: errMsg };
    }
  }

  // ── tracking ────────────────────────────────────────────────────────
  async trackShipment(awb: string): Promise<TrackResponse> {
    try {
      const res = await axios.get(`${this.baseUrl}/api/v1/packages/json/?waybill=${awb}&verbose=2`, {
        headers: this.authHeaders(),
        timeout: 15000,
      });

      const shipment = res.data?.ShipmentData?.[0]?.Shipment;
      if (!shipment) throw new Error('No tracking data found');

      const scans = shipment.Scans || [];
      const latest = scans.length ? scans[scans.length - 1].ScanDetail : null;
      const dlStatus = shipment.Status?.Status || '';

      return {
        awb_number: awb,
        current_status: mapStatus(dlStatus),
        raw_status: latest?.Instructions || latest?.ScanType || dlStatus || 'unknown',
        location: latest?.ScannedLocation || '',
        timestamp: latest?.ScanDateTime || shipment.Status?.StatusDateTime || new Date().toISOString(),
      };
    } catch (err: any) {
      console.error(`[DELHIVERY] Tracking failed:`, err.message);
      return { awb_number: awb, current_status: 'unknown', raw_status: 'unknown', timestamp: new Date().toISOString() };
    }
  }

  /** Full scan history + StatusCode (needed to know which NDR actions are allowed). */
  async trackHistory(awb: string): Promise<{ statusCode: string; scans: TrackResponse[] }> {
    const res = await axios.get(`${this.baseUrl}/api/v1/packages/json/?waybill=${awb}&verbose=2`, {
      headers: this.authHeaders(),
      timeout: 15000,
    });
    const shipment = res.data?.ShipmentData?.[0]?.Shipment;
    const scans = (shipment?.Scans || []).map((s: any) => ({
      awb_number: awb,
      current_status: mapStatus(s.ScanDetail?.Scan || ''),
      raw_status: s.ScanDetail?.Instructions || s.ScanDetail?.ScanType || '',
      location: s.ScanDetail?.ScannedLocation || '',
      timestamp: s.ScanDetail?.ScanDateTime || '',
    }));
    return { statusCode: shipment?.Status?.StatusCode || '', scans };
  }

  // ── NDR actions (asynchronous package action API) ───────────────────
  /**
   * Take an NDR action on a pending package.
   *   act = 'DEFER_DLV'    → { deferred_date: 'YYYY-MM-DD' }
   *   act = 'EDIT_DETAILS' → { name?, phone?, add? }
   *   act = 'RE-ATTEMPT'   → {}
   * Asynchronous: always returns a UPL id to poll via getNdrStatus().
   */
  async submitNdrAction(
    awb: string,
    act: 'DEFER_DLV' | 'EDIT_DETAILS' | 'RE-ATTEMPT',
    data: Record<string, string> = {},
  ): Promise<{ uplId?: string; success: boolean; message?: string }> {
    try {
      const res = await axios.post(
        `${this.baseUrl}/api/p/update`,
        { data: [{ waybill: awb, act, ...data }] },
        { headers: this.authHeaders(), timeout: 15000 },
      );
      const uplId = res.data?.upl_id || res.data?.request_id || res.data?.UPL;
      return { success: !!uplId, uplId, message: res.data?.message };
    } catch (err: any) {
      console.error('[DELHIVERY] NDR action failed:', err.message);
      return { success: false, message: err.response?.data?.message || err.message };
    }
  }

  /** Poll the status of a previously submitted NDR action by its UPL id. */
  async getNdrStatus(uplId: string): Promise<any> {
    try {
      const res = await axios.get(`${this.baseUrl}/api/cmu/get_bulk_upl?UPL=${uplId}`, {
        headers: this.authHeaders(),
        timeout: 15000,
      });
      return res.data;
    } catch (err: any) {
      console.error('[DELHIVERY] NDR status check failed:', err.message);
      return null;
    }
  }

  // ── cancel ──────────────────────────────────────────────────────────
  async cancelShipment(awb: string): Promise<boolean> {
    try {
      const res = await axios.post(
        `${this.baseUrl}/api/p/edit`,
        { waybill: awb, cancellation: true },
        { headers: this.authHeaders() },
      );
      return res.data?.status === true;
    } catch (err: any) {
      console.error(`[DELHIVERY] Cancellation failed:`, err.message);
      return false;
    }
  }

  // ── packing slip / shipping label ───────────────────────────────────
  /** Returns the packing-slip JSON for a waybill (client renders it to a label). */
  async getPackingSlip(awb: string): Promise<any> {
    try {
      const res = await axios.get(`${this.baseUrl}/api/p/packing_slip?wbns=${awb}&pdf=true`, {
        headers: this.authHeaders(),
        timeout: 15000,
      });
      return res.data;
    } catch (err: any) {
      console.error('[DELHIVERY] Packing slip failed:', err.message);
      return null;
    }
  }

  // ── shipping cost estimate (invoice API) ────────────────────────────
  /**
   * Approximate shipping charge between two pincodes.
   * md = mode ('E' express / 'S' surface), cgm = chargeable grams, ss = status.
   */
  async getShippingCost(
    originPin: string,
    destPin: string,
    grams: number,
    mode: 'E' | 'S' = 'S',
    paymentMode: 'Pre-paid' | 'COD' = 'Pre-paid',
  ): Promise<{ total: number; gross: number } | null> {
    try {
      const res = await axios.get(`${this.baseUrl}/api/kinko/v1/invoice/charges/.json`, {
        headers: this.authHeaders(),
        params: { md: mode, cgm: grams, o_pin: originPin, d_pin: destPin, ss: 'Delivered', pt: paymentMode },
        timeout: 15000,
      });
      const row = Array.isArray(res.data) ? res.data[0] : res.data;
      return { total: row?.total_amount ?? 0, gross: row?.gross_amount ?? 0 };
    } catch (err: any) {
      console.error('[DELHIVERY] Shipping cost failed:', err.message);
      return null;
    }
  }

  // ── pickup request ──────────────────────────────────────────────────
  /** Schedule a pickup for a warehouse. Returns Delhivery's pickup_id. */
  async createPickupRequest(
    warehouseName: string,
    pickupDate: string, // YYYY-MM-DD
    pickupTime: string, // HH:MM:SS
    quantity: number,
  ): Promise<string | null> {
    try {
      const res = await axios.post(
        `${this.baseUrl}/fm/request/new/`,
        { pickup_location: warehouseName, pickup_date: pickupDate, pickup_time: pickupTime, expected_package_count: quantity },
        { headers: this.authHeaders(), timeout: 15000 },
      );
      return res.data?.pickup_id ? String(res.data.pickup_id) : null;
    } catch (err: any) {
      console.error('[DELHIVERY] Pickup request failed:', err.response?.data || err.message);
      return null;
    }
  }

  // ── warehouse registration ──────────────────────────────────────────
  async registerWarehouse(warehouseId: string, address: Address, sellerName: string): Promise<boolean> {
    // Accept either a raw warehouse id or an already-formatted name.
    const warehouseName = warehouseId.startsWith('MZP_') ? warehouseId : `MZP_${warehouseId.replace(/-/g, '')}`;

    const payload = {
      name: warehouseName,
      registered_name: sellerName.substring(0, 50),
      email: 'seller@mozopost.com',
      phone: address.phone || '9999999999',
      address: address.address_line1,
      city: address.city,
      state: address.state,
      country: address.country || 'India',
      pin: address.pincode,
      return_address: address.address_line1,
      return_pin: address.pincode,
      return_city: address.city,
      return_state: address.state,
      return_country: address.country || 'India',
    };

    try {
      const res = await axios.post(`${this.baseUrl}/api/backend/clientwarehouse/create/`, payload, {
        headers: this.authHeaders(),
        timeout: 10000,
      });
      console.log(`[DELHIVERY] Warehouse registered: ${warehouseName}`, res.data);
      return res.data?.success ?? true;
    } catch (err: any) {
      console.error(`[DELHIVERY] Failed to register warehouse ${warehouseName}:`, err.response?.data || err.message);
      return false;
    }
  }

  async actionNdr(awb: string, action: 'REATTEMPT' | 'RTO', instructions?: string): Promise<boolean> {
    try {
      console.log(`[Delhivery] Actioning NDR for AWB: ${awb}, Action: ${action}`);
      
      // Delhivery API documentation for NDR action typically uses the /api/p/edit endpoint
      // Adjust this according to the precise Delhivery/Aggregator API structure in use.
      const payload = {
        waybill: awb,
        action: action === 'REATTEMPT' ? 'Reattempt' : 'Return',
        instructions: instructions || (action === 'REATTEMPT' ? 'Customer wants re-attempt' : 'Customer refused')
      };

      const res = await axios.post(`${this.baseUrl}/api/p/edit/`, payload, {
        headers: {
          'Authorization': `Token ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      });

      console.log(`[Delhivery] NDR Action Response:`, res.data);
      return res.data?.status === 'Success' || res.data?.status === true || res.status === 200;
    } catch (err: any) {
      console.error(`[Delhivery] NDR Action Error for AWB ${awb}:`, err.response?.data || err.message);
      return false; // Or throw to let caller handle
    }
  }
}
