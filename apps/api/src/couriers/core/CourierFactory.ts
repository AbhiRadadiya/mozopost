import { CourierProvider } from './CourierProvider';
import { EkartProvider } from '../providers/EkartProvider';
import { DelhiveryProvider } from '../providers/DelhiveryProvider';
import { XpressbeesProvider } from '../providers/XpressbeesProvider';
import { ShadowfaxProvider } from '../providers/ShadowfaxProvider';

class CourierFactoryClass {
  private providers: Map<string, CourierProvider> = new Map();

  constructor() {
    this.registerProvider(new EkartProvider());
    this.registerProvider(new DelhiveryProvider());
    this.registerProvider(new XpressbeesProvider());
    this.registerProvider(new ShadowfaxProvider());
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
