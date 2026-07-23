import { CourierProvider } from './CourierProvider';
import { EkartProvider } from '../providers/EkartProvider';
import { DelhiveryProvider } from '../providers/DelhiveryProvider';
import { XpressbeesProvider } from '../providers/XpressbeesProvider';

class CourierFactoryClass {
  private providers: Map<string, CourierProvider> = new Map();

  constructor() {
    this.registerProvider(new EkartProvider());
    this.registerProvider(new DelhiveryProvider());
    this.registerProvider(new XpressbeesProvider());
  }

  /**
   * Register a new courier provider into the factory.
   */
  public registerProvider(provider: CourierProvider) {
    this.providers.set(provider.providerCode, provider);
  }

  /**
   * Retrieve the provider by its code (e.g., 'EKART').
   * Throws an error if the provider is not supported/registered.
   */
  public getProvider(code: string): CourierProvider {
    const provider = this.providers.get(code.toUpperCase());
    if (!provider) {
      throw new Error(`Courier Provider for code '${code}' is not implemented or registered.`);
    }

    if (process.env.NODE_ENV === 'development' || process.env.MOCK_COURIER === 'true') {
      return {
        providerCode: provider.providerCode,
        async checkServiceability() {
          return { is_serviceable: true };
        },
        async createShipment(order) {
          return {
            success: true,
            awb_number: `MOCK_AWB_${Date.now()}_${Math.floor(Math.random()*1000)}`,
            label_url: 'https://example.com/mock-label.pdf'
          };
        },
        async trackShipment(awb) {
          return {
            awb_number: awb,
            current_status: 'IN_TRANSIT',
            location: 'Mock City',
            timestamp: new Date().toISOString(),
            raw_status: 'Mock tracking data'
          };
        },
        async cancelShipment(awb) {
          return true;
        },
        async registerWarehouse() {
          return true;
        }
      } as CourierProvider;
    }

    return provider;
  }

  /**
   * Broadcasts a new warehouse to all registered courier providers.
   * This is critical for aggregators so couriers can recognize dynamic pickup locations.
   */
  public async syncWarehouseToAll(warehouseId: string, address: import('./CourierProvider').Address, sellerName: string): Promise<void> {
    const results = await Promise.allSettled(
      Array.from(this.providers.values()).map(async (provider) => {
        if (provider.registerWarehouse) {
          console.log(`[COURIER FACTORY] Syncing warehouse ${warehouseId} to ${provider.providerCode}...`);
          return provider.registerWarehouse(warehouseId, address, sellerName);
        }
      })
    );

    results.forEach((res, index) => {
      if (res.status === 'rejected') {
        const code = Array.from(this.providers.values())[index].providerCode;
        console.error(`[COURIER FACTORY] Failed to sync warehouse to ${code}:`, res.reason);
      }
    });
  }
}

// Export a singleton instance
export const CourierFactory = new CourierFactoryClass();
