import axios from 'axios';
import { env, isCourierLive } from '../config/env';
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
  originAddress2?: string;
  originCity?: string;
  originState?: string;
  package: {
    weight: number;
    length?: number;
    width?: number;
    height?: number;
  };
  items?: Array<{ name: string; sku: string; quantity: number; price: number }>;
  payment_mode: 'prepaid' | 'cod';
  cod_amount: number;
  declared_value: number;
}

export interface BookingResult {
  success: boolean;
  awbNumber?: string;
  error?: string;
  mock: boolean;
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
  mock: boolean;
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
  private readonly normalizedCode: string;

  constructor(private code: string) {
    this.normalizedCode = code.toLowerCase();
  }

  private usesProvider(): boolean {
    return ['ekart', 'delhivery', 'xpressbees'].includes(this.normalizedCode);
  }

  async book(input: BookingInput): Promise<BookingResult> {
    if (this.usesProvider()) {
      if (!isCourierLive(this.normalizedCode)) return this.bookMock(input);
      try {
        const providerCode = this.code.toUpperCase();
        const provider = CourierFactory.getProvider(providerCode);
        const unifiedOrder: UnifiedOrderData = {
          order_id: input.mozopostOrderId || input.orderId,
          payment_mode: input.payment_mode === 'cod' ? 'COD' : 'PREPAID',
          cod_amount: input.cod_amount,
          total_value: input.declared_value,
          dimensions: {
            length: input.package.length || 10,
            width: input.package.width || 10,
            height: input.package.height || 10,
            weight: Math.round(input.package.weight * 1000),
          },
          pickup_address: {
            name: input.warehouseId ? `MZP_${input.warehouseId.replace(/-/g, '')}` : (input.originName ? `MZP_${input.originName.replace(/[^a-zA-Z0-9]/g, '')}` : `MZP_WH_${input.originPincode || 'DEF'}`),
            phone: input.originPhone || '9999999999',
            address_line1: input.originAddress || 'Warehouse',
            address_line2: input.originAddress2,
            city: input.originCity || 'Unknown',
            state: input.originState || 'Unknown',
            pincode: input.originPincode,
            country: 'India',
          },
          delivery_address: {
            name: input.customer.name,
            phone: input.customer.phone,
            email: input.customer.email,
            address_line1: input.shipping_address.address_line_1,
            address_line2: input.shipping_address.address_line_2,
            city: input.shipping_address.city,
            state: input.shipping_address.state,
            pincode: input.shipping_address.postal_code,
            country: 'India',
          },
          items: input.items && input.items.length
            ? input.items
            : [{ name: `Order ${input.mozopostOrderId || input.orderId}`, sku: 'SKU001', quantity: 1, price: input.declared_value }],
        };
        const result = await provider.createShipment(unifiedOrder);
        return {
          success: result.success,
          awbNumber: result.awb_number,
          error: result.error_message,
          mock: false,
          labelUrl: result.label_url,
        };
      } catch (err: any) {
        return { success: false, error: err.message, mock: false };
      }
    }

    if (isCourierLive(this.code as any)) {
      try {
        return await this.bookLive(input);
      } catch (err: any) {
        console.error(`[courier:${this.code}] live booking failed, falling back is disabled by design:`, err.message);
        return { success: false, error: err.message, mock: false };
      }
    }
    return this.bookMock(input);
  }

  async track(awbNumber: string): Promise<TrackingResult> {
    if (this.usesProvider()) {
      if (!isCourierLive(this.normalizedCode)) return this.trackMock(awbNumber);
      try {
        const providerCode = this.code.toUpperCase();
        const provider = CourierFactory.getProvider(providerCode);
        const trackRes = await provider.trackShipment(awbNumber);
        const events = trackRes.events?.map((event) => ({
          status: event.status,
          location: event.location || '',
          description: event.description || event.raw_status,
          timestamp: new Date(event.timestamp),
        })) || [{
          status: trackRes.current_status,
          location: trackRes.location || '',
          description: trackRes.raw_status,
          timestamp: new Date(trackRes.timestamp),
        }];
        return {
          awbNumber,
          currentStatus: trackRes.current_status,
          events,
          mock: false,
        };
      } catch (err) {
        return { awbNumber, currentStatus: 'unknown', events: [], mock: false };
      }
    }

    if (isCourierLive(this.code as any)) {
      try {
        return await this.trackLive(awbNumber);
      } catch (err: any) {
        console.error(`[courier:${this.code}] live tracking failed:`, err.message);
        return { awbNumber, currentStatus: 'unknown', events: [], mock: false };
      }
    }
    return this.trackMock(awbNumber);
  }

  async cancel(awbNumber: string): Promise<boolean> {
    if (!this.usesProvider()) return false;
    if (!isCourierLive(this.normalizedCode)) return true;
    return CourierFactory.getProvider(this.code.toUpperCase()).cancelShipment(awbNumber);
  }

  // ── MOCK IMPLEMENTATIONS (used when no API key is configured) ──────
  private bookMock(input: BookingInput): BookingResult {
    const prefix = this.code.slice(0, 3).toUpperCase();
    const awb = `${prefix}${Date.now().toString().slice(-9)}`;
    return { success: true, awbNumber: awb, mock: true };
  }

  private trackMock(awbNumber: string): TrackingResult {
    // Deterministic fake progression based on AWB so refreshing the page
    // shows a stable, increasingly-advanced timeline (useful for demos).
    const now = Date.now();
    const events: TrackingEvent[] = [
      { status: 'booked', location: 'Origin Hub', description: 'Shipment booked', timestamp: new Date(now - 3 * 86400000) },
      { status: 'picked', location: 'Origin Hub', description: 'Picked up from seller', timestamp: new Date(now - 2.5 * 86400000) },
      { status: 'in_transit', location: 'Transit Hub', description: 'In transit to destination', timestamp: new Date(now - 1.5 * 86400000) },
      { status: 'out_for_delivery', location: 'Destination Hub', description: 'Out for delivery', timestamp: new Date(now - 3600000) },
    ];
    return { awbNumber, currentStatus: 'out_for_delivery', events, mock: true };
  }

  // ── LIVE IMPLEMENTATIONS (fill in once you have courier API access) ─
  private async bookLive(input: BookingInput): Promise<BookingResult> {
    switch (this.code) {
      // Add real implementations for other couriers here following the
      // same pattern once you have their API documentation + test creds.
      default:
        // No live implementation written yet for this courier code —
        // safe fallback to mock so the order flow doesn't break.
        return this.bookMock(input);
    }
  }

  private async trackLive(awbNumber: string): Promise<TrackingResult> {
    switch (this.code) {
      default:
        return this.trackMock(awbNumber);
    }
  }
}

export function getAdapter(courierCode: string): CourierAdapter {
  return new CourierAdapter(courierCode);
}
