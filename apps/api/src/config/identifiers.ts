/**
 * Format rules for the Indian identifiers this platform stores.
 *
 * One table, used by every route that accepts them — the seller's own
 * `PATCH /settings/profile` and the Master Admin onboarding routes. Before this,
 * PAN was uppercased in one place and not another, GSTIN was never checked at
 * all, and a malformed value saved fine from admin while the seller's form
 * masked it. Same value, three answers.
 *
 * The browser mirrors this table in `apps/web/src/lib/identifiers.ts`. The two
 * apps compile separately so the file cannot literally be shared; the patterns
 * and messages must be changed together.
 */
import { z } from 'zod';

export const IDENTIFIER_RULES = {
  /** 2-digit state code, 10-char PAN, entity number, 'Z', checksum. */
  gstin: {
    pattern: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/,
    message: 'GSTIN must be 15 characters, e.g. 24ABCDE1234F1Z5',
    maxLength: 15,
  },
  pan: {
    pattern: /^[A-Z]{5}[0-9]{4}[A-Z]$/,
    message: 'PAN must be 10 characters, e.g. ABCDE1234F',
    maxLength: 10,
  },
  aadhaar: {
    pattern: /^[0-9]{12}$/,
    message: 'Aadhaar number must be 12 digits',
    maxLength: 12,
  },
  /** 4-letter bank code, a literal 0, then the branch code. */
  ifsc: {
    pattern: /^[A-Z]{4}0[A-Z0-9]{6}$/,
    message: 'IFSC must be 11 characters, e.g. HDFC0001234',
    maxLength: 11,
  },
  bankAccount: {
    pattern: /^[0-9]{9,18}$/,
    message: 'Bank account number must be 9 to 18 digits',
    maxLength: 18,
  },
  /** Indian mobile. Matches the rule order booking already enforces. */
  phone: {
    pattern: /^[6-9][0-9]{9}$/,
    message: 'Enter a valid 10-digit Indian mobile number',
    maxLength: 10,
  },
} as const;

export type IdentifierKind = keyof typeof IDENTIFIER_RULES;

/**
 * Everything is stored in one canonical shape so a lookup can never miss on
 * formatting: uppercase for the alphanumeric ids, digits only for the numeric
 * ones. People paste them spaced, hyphenated and lowercase.
 */
export function normaliseIdentifier(kind: IdentifierKind, raw: string): string {
  const trimmed = raw.trim();
  switch (kind) {
    case 'aadhaar':
    case 'bankAccount':
      return trimmed.replace(/\D/g, '');
    case 'phone':
      // Tolerate +91 / 0 prefixes and separators, keep the last 10 digits.
      return trimmed.replace(/\D/g, '').slice(-10);
    default:
      return trimmed.toUpperCase().replace(/\s+/g, '');
  }
}

/**
 * An optional identifier field: normalises, treats blank as NULL, and rejects
 * anything that is present but malformed. Blank is allowed on purpose — an
 * unregistered business has no GSTIN, and a seller mid-onboarding has not typed
 * theirs yet. "Required" is a separate decision each screen makes.
 */
export function identifierField(kind: IdentifierKind) {
  const { pattern, message } = IDENTIFIER_RULES[kind];
  return z.preprocess(
    (v) => {
      if (v === null || v === undefined) return v;
      const normalised = normaliseIdentifier(kind, String(v));
      return normalised === '' ? null : normalised;
    },
    z.string().regex(pattern, message).nullable().optional(),
  );
}

/**
 * A GSTIN carries the holder's PAN at characters 3-12. When both are present and
 * disagree, one of them belongs to a different entity — worth saying out loud,
 * but not worth blocking a save over: a seller can legitimately be mid-way
 * through correcting one of the two.
 */
export function gstinPanMismatch(gstin?: string | null, pan?: string | null): boolean {
  if (!gstin || !pan) return false;
  if (!IDENTIFIER_RULES.gstin.pattern.test(gstin)) return false;
  if (!IDENTIFIER_RULES.pan.pattern.test(pan)) return false;
  return gstin.slice(2, 12) !== pan;
}
