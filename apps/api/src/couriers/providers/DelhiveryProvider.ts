import axios from 'axios';
import { 
  CourierProvider, 
  ServiceabilityRequest, 
  ServiceabilityResponse, 
  ShipmentResponse, 
  UnifiedOrderData, 
  TrackResponse 
} from '../core/CourierProvider';
import { env } from '../../config/env';

export class DelhiveryProvider implements CourierProvider {
  public readonly providerCode = 'DELHIVERY';
  
  private apiKey: string;
  private baseUrl: string;

  constructor() {
    this.apiKey = env.COURIERS.delhivery.apiKey;
    this.baseUrl = env.COURIERS.delhivery.baseUrl || 'https://track.delhivery.com';
  }

  async checkServiceability(req: ServiceabilityRequest): Promise<ServiceabilityResponse> {
    try {
      const res = await axios.get(`${this.baseUrl}/c/api/pin-codes/json/?filter_codes=${req.delivery_pincode}`, {
        headers: { Authorization: `Token ${this.apiKey}` },
        timeout: 10000,
      });

      const data = res.data?.delivery_codes?.[0]?.postal_code;
      if (!data) {
        return { is_serviceable: false, error_message: 'Pincode not serviceable' };
      }

      // Check if it supports the requested payment mode
      if (req.payment_mode === 'COD' && data.cod !== 'Y') {
        return { is_serviceable: false, error_message: 'COD not available for this pincode' };
      }
      if (req.payment_mode === 'PREPAID' && data.pre_paid !== 'Y') {
        return { is_serviceable: false, error_message: 'Prepaid delivery not available for this pincode' };
      }

      return {
        is_serviceable: true,
        estimated_delivery_days: 4, // Default fallback if not provided
      };
    } catch (err: any) {
      console.error(`[DELHIVERY] Serviceability check failed:`, err.message);
      // If the API fails, we could fallback to true or false depending on business rules.
      // Returning false for strict validation.
      return { is_serviceable: false, error_message: 'Serviceability check failed via API' };
    }
  }

  async createShipment(order: UnifiedOrderData): Promise<ShipmentResponse> {
    const dataStr = JSON.stringify({
      shipments: [
        {
          name: order.delivery_address.name,
          add: order.delivery_address.address_line1,
          city: order.delivery_address.city,
          state: order.delivery_address.state,
          pin: order.delivery_address.pincode,
          phone: order.delivery_address.phone,
          order: order.order_id,
          payment_mode: order.payment_mode,
          cod_amount: order.cod_amount,
          total_amount: order.total_value,
          weight: order.dimensions.weight,
        },
      ],
      pickup_location: { 
        name: order.pickup_address.name,
        add: order.pickup_address.address_line1,
        city: order.pickup_address.city,
        pin: order.pickup_address.pincode,
        country: order.pickup_address.country || 'India',
        phone: order.pickup_address.phone
      },
    });

    const payload = new URLSearchParams({
      format: 'json',
      data: dataStr,
    }).toString();

    const doShip = async () => {
      const res = await axios.post(`${this.baseUrl}/api/cmu/create.json`, payload, {
        headers: { 
          Authorization: `Token ${this.apiKey}`, 
          'Content-Type': 'application/x-www-form-urlencoded' 
        },
        timeout: 15000,
      });
      console.log('[DELHIVERY RAW RESPONSE]', JSON.stringify(res.data, null, 2));
      return res;
    };

    try {
      let res = await doShip();
      let pkg = res.data?.packages?.[0];

      const getErrorString = () => {
        const remarks = pkg?.remarks ? (typeof pkg.remarks === 'string' ? pkg.remarks : JSON.stringify(pkg.remarks)) : '';
        return (pkg?.error || res.data?.rmk || remarks || '').toString().toLowerCase();
      };

      if ((!pkg || pkg.error || !pkg.waybill || pkg.status === 'Fail') && getErrorString().includes('clientwarehouse matching query does not exist')) {
        console.log(`[DELHIVERY] Auto-registering missing warehouse ${order.pickup_address.name}...`);
        
        const whPayload = {
          name: order.pickup_address.name,
          email: 'seller@mozopost.com',
          phone: order.pickup_address.phone || '9999999999',
          address: order.pickup_address.address_line1 || 'Warehouse',
          city: order.pickup_address.city || 'City',
          country: order.pickup_address.country || 'India',
          pin: order.pickup_address.pincode,
          return_address: order.pickup_address.address_line1 || 'Warehouse',
          return_pin: order.pickup_address.pincode,
          return_city: order.pickup_address.city || 'City',
          return_state: order.pickup_address.state || 'State',
          return_country: order.pickup_address.country || 'India'
        };

        try {
          const regRes = await axios.post(`${this.baseUrl}/api/backend/clientwarehouse/create/`, whPayload, {
            headers: { Authorization: `Token ${this.apiKey}`, 'Content-Type': 'application/json' },
            timeout: 15000,
          });
          console.log(`[DELHIVERY] Warehouse registration response:`, JSON.stringify(regRes.data, null, 2));
        } catch (regErr: any) {
          console.error(`[DELHIVERY] Auto-register warehouse failed:`, regErr.response?.data || regErr.message);
        }
        
        console.log(`[DELHIVERY] Retrying shipment...`);
        res = await doShip();
        pkg = res.data?.packages?.[0];
      }

      if (!pkg || pkg.error || !pkg.waybill || pkg.status === 'Fail') {
        return { success: false, error_message: getErrorString() || 'Delhivery booking failed' };
      }
      return { success: true, awb_number: pkg.waybill };
    } catch (err: any) {
      return { success: false, error_message: err.message };
    }
  }

  async trackShipment(awb: string): Promise<TrackResponse> {
    try {
      const res = await axios.get(`${this.baseUrl}/api/v1/packages/json/?waybill=${awb}&verbose=1`, {
        headers: { Authorization: `Token ${this.apiKey}` },
        timeout: 15000,
      });

      const shipment = res.data?.ShipmentData?.[0]?.Shipment;
      if (!shipment) {
        throw new Error('No tracking data found');
      }

      const scans = shipment.Scans || [];
      const latestScan = scans.length > 0 ? scans[scans.length - 1].ScanDetail : null;

      return {
        awb_number: awb,
        current_status: shipment.Status?.Status || 'unknown',
        raw_status: latestScan?.ScanType || shipment.Status?.Status || 'unknown',
        location: latestScan?.ScannedLocation || '',
        timestamp: latestScan?.ScanDateTime || new Date().toISOString(),
      };
    } catch (err: any) {
      console.error(`[DELHIVERY] Tracking failed:`, err.message);
      return {
        awb_number: awb,
        current_status: 'unknown',
        raw_status: 'unknown',
        timestamp: new Date().toISOString(),
      };
    }
  }

  async cancelShipment(awb: string): Promise<boolean> {
    try {
      const res = await axios.post(`${this.baseUrl}/api/p/edit`, {
        waybill: awb,
        cancellation: true,
      }, {
        headers: { Authorization: `Token ${this.apiKey}`, 'Content-Type': 'application/json' },
      });
      return res.data?.status === true;
    } catch (err: any) {
      console.error(`[DELHIVERY] Cancellation failed:`, err.message);
      return false;
    }
  }

  async registerWarehouse(warehouseId: string, address: import('../core/CourierProvider').Address, sellerName: string): Promise<boolean> {
    const warehouseName = `MZP_${warehouseId.replace(/-/g, '')}`;
    
    const payload = {
      name: warehouseName,
      registered_name: sellerName.substring(0, 50),
      address: address.address_line1,
      pin: address.pincode,
      phone: address.phone,
      city: address.city,
      state: address.state,
      country: address.country || 'India',
      return_address: address.address_line1,
      return_pin: address.pincode,
      return_city: address.city,
      return_state: address.state,
      return_country: address.country || 'India'
    };

    try {
      const res = await axios.post(`${this.baseUrl}/api/backend/clientwarehouse/create/`, payload, {
        headers: { 
          Authorization: `Token ${this.apiKey}`, 
          'Content-Type': 'application/json' 
        },
        timeout: 10000,
      });

      console.log(`[DELHIVERY] Warehouse registered successfully: ${warehouseName}`, res.data);
      return res.data?.success || true; // Sometimes it just returns 200 without 'success'
    } catch (err: any) {
      console.error(`[DELHIVERY] Failed to register warehouse ${warehouseName}:`, err.response?.data || err.message);
      return false;
    }
  }
}
