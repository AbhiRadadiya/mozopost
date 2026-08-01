/**
 * Single source of truth for how a seller pays for freight.
 *
 * Chosen per seller by the sales exec in KYC → Onboard & Approve → Billing
 * System, and stored on `sellers.billing_mode`.
 *
 * Keeping the list here stops the DB CHECK constraint, the Zod schema and the
 * radio buttons drifting apart — the same mistake payment cycles hit before
 * `config/payment-cycles.ts` existed.
 */

export const BILLING_MODES = ['wallet', 'billing'] as const;

export type BillingMode = (typeof BILLING_MODES)[number];

export const DEFAULT_BILLING_MODE: BillingMode = 'wallet';

/**
 * Only 'wallet' is wired into the booking engine. 'billing' can be selected and
 * stored so accounts are tagged, but freight still runs the prepaid path until
 * the postpaid flow exists — the KYC modal shows it as "coming soon" so an exec
 * cannot pick a mode that would silently behave like the other one.
 */
