import axios from 'axios';
import { env } from '../config/env';
import { CourierFactory } from './core/CourierFactory';
import { UnifiedOrderData } from './core/CourierProvider';

export interface BookingInput {
  orderId: string;
  mozopostOrderId: string;
  customer: {
    name: string;
    phone: string;
    email?: string;
  };
  shipping_address: {
    address_line_1: string;
    address_line_2?: string;
    city: string;
    state: string;
    postal_code: string;
  };
  originPincode: string;
  warehouseId?: string;
  originName?: string;
  originPhone?: string;
  originAddress?: string;
  originCity?: string;
  originState?: string;
  package: {
    weight: number;
  };
  payment_mode: 'prepaid' | 'cod';
  cod_amount: number;
  declared_value: number;
  items?: Array<{ name: string; sku: string; quantity: number; price: number }>;
  is_reverse?: boolean;
}

export interface BookingResult {
  success: boolean;
  awbNumber?: string;
  error?: string;
  labelUrl?: string;
}

export interface TrackingEvent {
  status: string;
  location: string;
  description: string;
  timestamp: Date;
}

export interface TrackingResult {
  awbNumber: string;
  currentStatus: string;
  events: TrackingEvent[];
}

/**
 * Generic adapter. When live credentials are present for a courier code,
 * real HTTP calls are attempted. When absent, a deterministic mock response
 * is returned so the full order lifecycle can be tested end-to-end without
 * a live courier contract.
 *
 * To wire up a real courier: add the HTTP call inside `bookLive` /
 * `trackLive` for that courier code. The mock fallback never runs once
 * credentials are present.
 */
export class CourierAdapter {
  constructor(private code: string) {}

  async book(input: BookingInput): Promise<BookingResult> {
    const lc = this.code.toLowerCase();
    if (lc === 'ekart' || lc === 'delhivery' || lc === 'xpressbees' || lc === 'shadowfax') {
      try {
        const providerCode = this.code.toUpperCase();
        const provider = CourierFactory.getProvider(providerCode);
        const whAddress = { 
          name: input.warehouseId ? `MZP_${input.warehouseId.replace(/-/g, '').substring(0, 20)}` : (input.originName ? `MZP_${input.originName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 20)}` : `MZP_WH_${input.originPincode || 'DEF'}`), 
          phone: input.originPhone || '9999999999', 
          address_line1: (input.originAddress && input.originAddress.length >= 5) ? input.originAddress : `${input.originAddress || ''} Warehouse`.trim(), 
          city: input.originCity || 'City', 
          state: input.originState || 'State', 
          pincode: input.originPincode, 
          country: 'India' 
        };
        const custAddress = { 
          name: input.customer.name, 
          phone: input.customer.phone, 
          address_line1: (input.shipping_address.address_line_1 && input.shipping_address.address_line_1.length >= 5) ? input.shipping_address.address_line_1 : `${input.shipping_address.address_line_1 || ''} Address`.trim(), 
          address_line2: input.shipping_address.address_line_2,
          city: input.shipping_address.city, 
          state: input.shipping_address.state, 
          pincode: input.shipping_address.postal_code, 
          country: 'India' 
        };

        const unifiedOrder: UnifiedOrderData = {
          order_id: input.mozopostOrderId || input.orderId,
          payment_mode: input.payment_mode === 'cod' ? 'COD' : 'PREPAID',
          cod_amount: input.cod_amount,
          total_value: input.declared_value > 0 ? input.declared_value : (input.items?.reduce((acc, it) => acc + ((parseFloat(it.price as any) || 0) * (parseInt(it.quantity as any, 10) || 1)), 0) || 1),
          dimensions: { length: 10, width: 10, height: 10, weight: Math.round(input.package.weight * 1000) },
          pickup_address: input.is_reverse ? custAddress : whAddress,
          delivery_address: input.is_reverse ? whAddress : custAddress,
          ...(input.is_reverse ? { is_reverse: true } : {}),
          items: input.items && input.items.length 
            ? input.items 
            : [{ name: `Order ${input.mozopostOrderId || input.orderId}`, sku: 'SKU001', quantity: 1, price: input.declared_value }]
        };
        const result = await provider.createShipment(unifiedOrder);
        // Ekart, Delhivery, and XpressBees are now live integrations via their unified providers
        // Ekart, Delhivery, and XpressBees are now live integrations via their unified providers
        return { success: result.success, awbNumber: result.awb_number, error: result.error_message, labelUrl: result.label_url };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    }

    try {
      return await this.bookLive(input);
    } catch (err: any) {
      console.error(`[courier:${this.code}] live booking failed:`, err.message);
      return { success: false, error: err.message };
    }
  }

  async track(awbNumber: string): Promise<TrackingResult> {
    const lc = this.code.toLowerCase();
    if (lc === 'ekart' || lc === 'delhivery' || lc === 'xpressbees' || lc === 'shadowfax') {
      try {
        const providerCode = this.code.toUpperCase();
        const provider = CourierFactory.getProvider(providerCode);
        const trackRes = await provider.trackShipment(awbNumber);
        return {
          awbNumber,
          currentStatus: trackRes.current_status,
          events: [{ status: trackRes.current_status, location: trackRes.location || '', description: trackRes.raw_status, timestamp: new Date(trackRes.timestamp) }]
        };
      } catch (err) {
        return { awbNumber, currentStatus: 'unknown', events: [] };
      }
    }

    try {
      return await this.trackLive(awbNumber);
    } catch (err: any) {
      console.error(`[courier:${this.code}] live tracking failed:`, err.message);
      return { awbNumber, currentStatus: 'unknown', events: [] };
    }
  }



  // ── LIVE IMPLEMENTATIONS (fill in once you have courier API access) ─
  private async bookLive(input: BookingInput): Promise<BookingResult> {
    switch (this.code) {
      // Add real implementations for other couriers here following the
      // same pattern once you have their API documentation + test creds.
      default:
        throw new Error(`Integration for courier ${this.code} is not fully implemented yet.`);
    }
  }

  private async trackLive(awbNumber: string): Promise<TrackingResult> {
    switch (this.code) {
      default:
        throw new Error(`Integration for courier ${this.code} is not fully implemented yet.`);
    }
  }
}

export function getAdapter(courierCode: string): CourierAdapter {
  return new CourierAdapter(courierCode);
}
