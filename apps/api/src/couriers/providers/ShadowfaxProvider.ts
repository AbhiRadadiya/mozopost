import axios from 'axios';
import {
  CourierProvider,
  ServiceabilityRequest,
  ServiceabilityResponse,
  ShipmentResponse,
  UnifiedOrderData,
  TrackResponse,
} from '../core/CourierProvider';
import { env } from '../../config/env';

/**
 * Shadowfax B2C Logistics Adapter
 * Implements the unified CourierProvider interface against Shadowfax's Unified API.
 *
 * Auth: static API token in the `Authorization: Token <key>` header.
 *
 * Reference: https://sfxunifiedapi.docs.apiary.io/
 * Base URLs:
 *   Staging:    https://dale.staging.shadowfax.in/api
 *   Production: https://dale.shadowfax.in/api
 *
 * Endpoints implemented:
 *   - GET  /v1/clients/serviceability/       serviceability check
 *   - POST /v3/clients/orders/               order creation / AWB generation
 *   - GET  /v4/clients/orders/{awb}/track/   tracking by awb
 *   - POST /v3/clients/orders/cancel/        cancel shipment
 *   - POST /v3/clients/order_update/         NDR action (reattempt / RTO)
 */

const SF_STATUS_MAP: Record<string, string> = {
  'new':                          'booked',
  'assigned_for_seller_pickup':   'booked',
  'ofp':                          'booked',           // Out For Pickup
  'seller_initiated_delay':       'booked',
  'pickup_on_hold':               'booked',
  'pickup_not_attempted':         'exception',
  'seller_not_contactable':       'exception',

  'picked':                       'picked',
  'recd_at_rev_hub':              'picked',           // Received at Reverse Hub after pickup

  'item_manifested':              'in_transit',
  'bag_in_transit':               'in_transit',
  'bag_received':                 'in_transit',
  'bag_received_at_via':          'in_transit',
  'recd_at_fwd_dc':               'in_transit',
  'recd_at_fwd_hub':              'in_transit',
  'in_transit_return':            'rto_in_transit',

  'assigned_for_delivery':        'out_for_delivery',
  'ofd':                          'out_for_delivery',

  'delivered':                    'delivered',

  'nc':                           'ndr',              // Not Contactable
  'na':                           'ndr',              // Not Attempted
  'cid':                          'ndr',              // Customer Initiated Delay
  'reopen_ndr':                   'out_for_delivery', // NDR reattempt in progress
  'on_hold':                      'exception',

  'rts':                          'rto',
  'rts_in_process':               'rto_in_transit',
  'rts_ofd':                      'rto_in_transit',
  'rts_nd':                       'exception',
  'rts_d':                        'rto_delivered',

  'rto':                          'rto',
  'rto_d':                        'rto_delivered',

  'cancelled_by_seller':          'cancelled',
  'cancelled_by_customer':        'cancelled',

  'lost':                         'exception',
  'item_misrouted':               'exception',
  'pincode_updated':              'in_transit',
  'received_from_client_warehouse': 'picked',
};

function mapStatus(sfStatusId: string): string {
  const key = (sfStatusId || '').toLowerCase().trim();
  return SF_STATUS_MAP[key] ?? key;
}

export class ShadowfaxProvider implements CourierProvider {
  public readonly providerCode = 'SHADOWFAX';

  private apiKey: string;
  private baseUrl: string;

  constructor() {
    this.apiKey = env.COURIERS.shadowfax.apiKey;
    this.baseUrl = (env.COURIERS.shadowfax as any).baseUrl || 'https://dale.staging.shadowfax.in/api';
  }

  private authHeaders() {
    return {
      Authorization: `Token ${this.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  // ── serviceability ─────────────────────────────────────────────────────────
  async checkServiceability(req: ServiceabilityRequest): Promise<ServiceabilityResponse> {
    try {
      // Endpoint: GET /v1/clients/serviceability/?service=customer_delivery&pincodes=XXXXX
      const res = await axios.get(`${this.baseUrl}/v1/clients/serviceability/`, {
        params: {
          service: 'customer_delivery',
          pincodes: req.delivery_pincode,
        },
        headers: this.authHeaders(),
        timeout: 10000,
      });

      const data = res.data;
      if (!Array.isArray(data) || data.length === 0) {
        return { is_serviceable: false, error_message: 'Pincode not serviceable by Shadowfax' };
      }

      // Check if it's COD serviceable
      // The array usually looks like: [{ code: 110009, services: ["Regular", "Surface"] }]
      // It doesn't explicitly return COD in the sample, but standard is to return is_serviceable=true.
      return { is_serviceable: true, estimated_delivery_days: 4 };
    } catch (err: any) {
      console.error(`[SHADOWFAX] Serviceability check failed:`, err.response?.data || err.message);
      return { is_serviceable: false, error_message: 'Shadowfax serviceability check failed' };
    }
  }

  // ── order creation / AWB generation ────────────────────────────────────────
  async createShipment(order: UnifiedOrderData): Promise<ShipmentResponse> {
    // Endpoint: POST /v3/clients/orders/
    
    // Convert weight from grams to grams/kg. 
    // Wait, docs said weight is "actual_weight - Weight of the Product (in gms)"
    const actualWeightGrams = Math.round(order.dimensions.weight);
    const volumeWeightGrams = Math.round((order.dimensions.length * order.dimensions.width * order.dimensions.height * 1000) / 5000);

    const isReverse = (order as any).is_reverse === true;
    const pickupAddr  = isReverse ? order.delivery_address : order.pickup_address;
    const deliverAddr = isReverse ? order.pickup_address   : order.delivery_address;
    const rtoAddr = pickupAddr; // We use pickup address as RTO address

    const payload = {
      order_type: "warehouse", // or marketplace depending on account type, warehouse is standard for 3pl
      order_details: {
        client_order_id: order.order_id,
        actual_weight: actualWeightGrams,
        volumetric_weight: volumeWeightGrams,
        product_value: order.total_value,
        payment_mode: order.payment_mode === 'COD' ? 'cod' : 'prepaid',
        cod_amount: order.payment_mode === 'COD' ? order.cod_amount : 0,
        total_amount: order.total_value,
        order_service: "regular"
      },
      customer_details: {
        name: deliverAddr.name,
        contact: deliverAddr.phone,
        address_line_1: [deliverAddr.address_line1, deliverAddr.address_line2].filter(Boolean).join(', '),
        city: deliverAddr.city,
        state: deliverAddr.state,
        pincode: deliverAddr.pincode
      },
      pickup_details: {
        name: pickupAddr.name,
        contact: pickupAddr.phone,
        address_line_1: [pickupAddr.address_line1, pickupAddr.address_line2].filter(Boolean).join(', '),
        city: pickupAddr.city,
        state: pickupAddr.state,
        pincode: pickupAddr.pincode
      },
      rto_details: {
        name: rtoAddr.name,
        contact: rtoAddr.phone,
        address_line_1: [rtoAddr.address_line1, rtoAddr.address_line2].filter(Boolean).join(', '),
        city: rtoAddr.city,
        state: rtoAddr.state,
        pincode: rtoAddr.pincode
      },
      product_details: order.items && order.items.length > 0 ? order.items.map(it => ({
        sku_name: it.name,
        price: it.price
      })) : [{ sku_name: "Items", price: order.total_value }]
    };

    try {
      const res = await axios.post(`${this.baseUrl}/v3/clients/orders/`, payload, {
        headers: this.authHeaders(),
        timeout: 20000,
      });

      const data = res.data;
      if (data.message === 'Success' && data.data && data.data.awb_number) {
        return {
          success: true,
          awb_number: data.data.awb_number,
          courier_order_id: data.data.id?.toString() || data.data.awb_number,
          label_url: undefined, // Shadowfax API does not return label URL in order creation. Use generate AWB / PDF endpoint if required.
        };
      }
      return { success: false, error_message: JSON.stringify(data) };
    } catch (err: any) {
      console.error('[SHADOWFAX] createShipment failed response data:', JSON.stringify(err.response?.data, null, 2));
      const errMsg = err.response?.data?.message || err.response?.data?.errors || err.message;
      console.error('[SHADOWFAX] createShipment error:', errMsg);
      return { success: false, error_message: typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg) };
    }
  }

  // ── tracking ───────────────────────────────────────────────────────────────
  async trackShipment(awb: string): Promise<TrackResponse> {
    try {
      // GET /v4/clients/orders/{awb_number}/track/
      const res = await axios.get(`${this.baseUrl}/v4/clients/orders/${awb}/track/`, {
        headers: this.authHeaders(),
        timeout: 15000,
      });

      const data = res.data;
      const orderDetails = data.order_details || {};
      const trackingDetails = data.tracking_details || [];

      const sfStatusId = orderDetails.status || '';
      const statusLabel = orderDetails.status_display || sfStatusId;

      const latestScan = trackingDetails.length ? trackingDetails[0] : null;

      return {
        awb_number: awb,
        current_status: mapStatus(sfStatusId),
        raw_status: statusLabel,
        location: latestScan?.location || '',
        timestamp: latestScan?.date || new Date().toISOString(),
      };
    } catch (err: any) {
      console.error(`[SHADOWFAX] Tracking failed for AWB ${awb}:`, err.response?.data || err.message);
      return {
        awb_number: awb,
        current_status: 'unknown',
        raw_status: 'unknown',
        timestamp: new Date().toISOString(),
      };
    }
  }

  // ── cancellation ───────────────────────────────────────────────────────────
  async cancelShipment(awb: string): Promise<boolean> {
    try {
      // POST /v3/clients/orders/cancel/
      const res = await axios.post(
        `${this.baseUrl}/v3/clients/orders/cancel/`,
        { 
          request_id: awb,
          cancel_remarks: 'Seller initiated cancellation' 
        },
        { headers: this.authHeaders(), timeout: 15000 },
      );
      
      const status = res.status;
      // 200 = Success, 304 = Queued for cancellation
      return status === 200 || status === 304;
    } catch (err: any) {
      console.error(`[SHADOWFAX] Cancel failed for AWB ${awb}:`, err.response?.data || err.message);
      return false;
    }
  }

  // ── NDR action ─────────────────────────────────────────────────────────────
  async actionNdr(awb: string, action: 'REATTEMPT' | 'RTO', instructions?: string): Promise<boolean> {
    try {
      // POST /v3/clients/order_update/
      // Requires: awb_numbers, status_update { status: "reopen_ndr" | "rto" }
      const sfAction = action === 'REATTEMPT' ? 'reopen_ndr' : 'rto';

      const payload = {
        awb_numbers: [awb],
        status_update: {
          status: sfAction
        }
      };

      const res = await axios.post(`${this.baseUrl}/v3/clients/order_update/`, payload, { 
        headers: this.authHeaders(), 
        timeout: 15000 
      });

      return res.status === 200 || res.status === 201;
    } catch (err: any) {
      console.error(`[SHADOWFAX] NDR action failed for AWB ${awb}:`, err.response?.data || err.message);
      return false;
    }
  }
}
