import { 
  CourierProvider, 
  ServiceabilityRequest, 
  ServiceabilityResponse, 
  ShipmentResponse, 
  UnifiedOrderData, 
  TrackResponse 
} from '../core/CourierProvider';

/**
 * Ekart Logistics Adapter
 * Implements the Unified CourierProvider Interface using Ekart's API Schema.
 * NOTE: Currently using a MOCK implementation as per approval.
 */
export class EkartProvider implements CourierProvider {
  public readonly providerCode = 'EKART';

  // In a real implementation, you would inject API credentials (Merchant Code, API Key) via constructor or env.
  constructor(private apiKey: string = 'MOCK_KEY', private merchantCode: string = 'MOCK_MERCHANT') {}

  async checkServiceability(req: ServiceabilityRequest): Promise<ServiceabilityResponse> {
    // MOCK IMPLEMENTATION
    // Ekart Serviceability API typically accepts pin codes and returns serviceability flags.
    console.log(`[EKART] Checking serviceability for ${req.pickup_pincode} to ${req.delivery_pincode}`);
    
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 300));

    // Mock logic: randomly reject pincodes ending in '000'
    if (req.delivery_pincode.endsWith('000')) {
      return {
        is_serviceable: false,
        error_message: 'Pincode not serviceable by Ekart',
      };
    }

    return {
      is_serviceable: true,
      estimated_delivery_days: 3,
    };
  }

  async createShipment(order: UnifiedOrderData): Promise<ShipmentResponse> {
    // MOCK IMPLEMENTATION
    // Here we would map `UnifiedOrderData` into Ekart's specific JSON structure.
    console.log(`[EKART] Creating shipment for order ${order.order_id}`);
    
    const ekartPayload = {
      client_reference_id: order.order_id,
      services: [
        {
          service_code: 'standard', // or 'express'
          payment_type: order.payment_mode,
          collectable_amount: order.cod_amount,
          declared_value: order.total_value,
        }
      ],
      shipper: {
        name: order.pickup_address.name,
        contact_number: order.pickup_address.phone,
        address_line_1: order.pickup_address.address_line1,
        city: order.pickup_address.city,
        pincode: order.pickup_address.pincode,
      },
      consignee: {
        name: order.delivery_address.name,
        contact_number: order.delivery_address.phone,
        address_line_1: order.delivery_address.address_line1,
        city: order.delivery_address.city,
        pincode: order.delivery_address.pincode,
      },
      shipment: {
        weight: order.dimensions.weight / 1000, // Ekart might expect KG
        length: order.dimensions.length,
        breadth: order.dimensions.width,
        height: order.dimensions.height,
      }
    };

    console.log(`[EKART] Payload mapped successfully:`, ekartPayload);

    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 800));

    // Generate mock AWB
    const mockAwb = `FMPC${Math.floor(Math.random() * 10000000000).toString().padStart(10, '0')}`;

    return {
      success: true,
      awb_number: mockAwb,
      courier_order_id: `EK_${order.order_id}`,
      label_url: `https://mock.ekart.com/label/${mockAwb}.pdf`
    };
  }

  async trackShipment(awb: string): Promise<TrackResponse> {
    // MOCK IMPLEMENTATION
    console.log(`[EKART] Tracking AWB ${awb}`);
    return {
      awb_number: awb,
      current_status: 'IN_TRANSIT',
      raw_status: 'Out_of_Hub',
      location: 'Delhi',
      timestamp: new Date().toISOString()
    };
  }

  async cancelShipment(awb: string): Promise<boolean> {
    // MOCK IMPLEMENTATION
    console.log(`[EKART] Cancelling AWB ${awb}`);
    return true;
  }
}
