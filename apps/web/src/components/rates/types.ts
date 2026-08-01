/** Shapes returned by /super-admin/rates/:tier, /admin/base-rates and /rates/my-rates. */

export interface RateSlab {
  id?: string;
  weight_slab_kg: string;
  fwd_rate: string;
  addl_rate: string;
}

export interface CourierRateGroup {
  courier_id: string;
  courier_name: string;
  courier_code: string;
  cod_charge_fixed: string;
  cod_charge_pct: string;
  is_active: boolean;
  slabs: RateSlab[];
  /** Seller-facing responses only: whether this row is their own rate or the global one. */
  source?: 'seller' | 'global';
  /**
   * Seller-facing responses only: false when Super Admin has taken the courier
   * down platform-wide. The row stays visible (the seller already had it) but is
   * greyed out, marked as down, and sorted last.
   */
  courier_available?: boolean;
}

export interface CourierOption {
  id: string;
  name: string;
  code: string;
}

/** Rate tier — 'base' is the floor, 'global' is the default sell price. */
export type RateTier = 'base' | 'global';

export const TIER_LABEL: Record<RateTier, string> = {
  base: 'Base Rate',
  global: 'Global Rate',
};

export const num = (v: string | number | null | undefined): number =>
  typeof v === 'number' ? v : parseFloat(v ?? '0') || 0;

export const money = (v: string | number | null | undefined): string =>
  num(v).toFixed(2);

