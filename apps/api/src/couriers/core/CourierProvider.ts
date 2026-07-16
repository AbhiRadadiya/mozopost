export interface Dimensions {
  length: number;
  width: number;
  height: number;
  weight: number; // in grams
}

export interface Address {
  name: string;
  phone: string;
  email?: string;
  address_line1: string;
  address_line2?: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
}

export interface UnifiedOrderData {
  order_id: string; // Our internal order ID
  payment_mode: 'PREPAID' | 'COD';
  cod_amount: number; // 0 if prepaid
  total_value: number;
  dimensions: Dimensions;
  pickup_address: Address;
  delivery_address: Address;
  items: Array<{
    name: string;
    sku: string;
    quantity: number;
    price: number;
  }>;
}

export interface ServiceabilityRequest {
  pickup_pincode: string;
  delivery_pincode: string;
  payment_mode: 'PREPAID' | 'COD';
  weight: number; // in grams
}

export interface ServiceabilityResponse {
  is_serviceable: boolean;
  estimated_delivery_days?: number;
  error_message?: string;
}

export interface ShipmentResponse {
  success: boolean;
  awb_number?: string;
  courier_order_id?: string;
  label_url?: string;
  error_message?: string;
}

export interface TrackResponse {
  awb_number: string;
  current_status: string; // Unified status
  raw_status: string; // Partner specific status
  location?: string;
  timestamp: string;
}

/**
 * The base interface all Logistics Providers MUST implement.
 * This ensures our system is completely decoupled from partner-specific APIs.
 */
export interface CourierProvider {
  /**
   * The internal code of the courier (e.g., 'EKART', 'DELHIVERY')
   */
  readonly providerCode: string;

  /**
   * Check if the courier can deliver from origin to destination for the given payment mode.
   */
  checkServiceability(req: ServiceabilityRequest): Promise<ServiceabilityResponse>;

  /**
   * Translates our unified order into the courier's schema and generates an AWB.
   */
  createShipment(order: UnifiedOrderData): Promise<ShipmentResponse>;

  /**
   * Fetches the latest tracking information for a given AWB.
   */
  trackShipment(awb: string): Promise<TrackResponse>;

  /**
   * Cancels the shipment with the courier.
   */
  cancelShipment(awb: string): Promise<boolean>;

  /**
   * Registers a warehouse dynamically with the courier so it is eligible for pickup.
   * Required for D2C Aggregator models like Delhivery.
   */
  registerWarehouse?(warehouseId: string, address: Address, sellerName: string): Promise<boolean>;

  /**
   * Action an NDR (Non-Delivery Report) e.g., re-attempt or return to origin.
   */
  actionNdr?(awb: string, action: 'REATTEMPT' | 'RTO', instructions?: string): Promise<boolean>;
}
