/**
 * Single source of truth for settlement / billing cycles.
 *
 * There is exactly one place a cycle is decided:
 *   global_settings.default_payment_cycle  →  platform default
 *   sellers.payment_cycle (NULL = inherit) →  set in KYC Onboard & Approve
 *
 * Credit facilities have no cycle of their own (removed in migration 027) —
 * Credit Mgmt only sets the limit and risk controls. Keeping these lists in one
 * place stops the DB, the Zod schemas and the UI drifting apart.
 */
import { queryOne } from '../db/pool';

/**
 * Everything `sellers.payment_cycle` accepts.
 *
 * 'custom' used to sit here as a legacy value with no UI behind it. Migration
 * 037 cleared the last of it (no seller was on it), so accepting it would only
 * let a hand-made API call put a seller on a cycle nothing can display or edit.
 */
export const PAYMENT_CYCLES = [
  'D1',
  'D2',
  'D3',
  'D4',
  'D5',
  'D6',
  'D7',
  'weekly',
] as const;

/**
 * Cycles a human can pick — Super Admin's default and the KYC pills, in display
 * order (daily range first, Weekly last).
 *
 * Identical to `PAYMENT_CYCLES` now that 'custom' is gone: there is no longer a
 * value the API accepts but the UI cannot offer. Derived rather than retyped so
 * the two can never drift apart again.
 */
export const SELECTABLE_PAYMENT_CYCLES = PAYMENT_CYCLES;

export const PAYMENT_CYCLE_LABELS: Record<string, string> = {
  D1: 'D+1',
  D2: 'D+2',
  D3: 'D+3',
  D4: 'D+4',
  D5: 'D+5',
  D6: 'D+6',
  D7: 'D+7',
  weekly: 'Weekly',
};

/** Platform default from global_settings; falls back to D2. */
export async function defaultPaymentCycle(): Promise<string> {
  const row = await queryOne<{ value: unknown }>(
    `SELECT value FROM global_settings WHERE key = 'default_payment_cycle'`,
  );
  const raw = String(row?.value ?? '');
  return SELECTABLE_PAYMENT_CYCLES.find((c) => c.toLowerCase() === raw.toLowerCase()) ?? 'D2';
}

