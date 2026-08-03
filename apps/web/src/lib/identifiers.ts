/**
 * Format rules for the Indian identifiers this platform stores.
 *
 * One table for every screen that accepts them — the seller's My Profile and the
 * Master Admin Onboard & Approve modal. Before this, Aadhaar was masked on the
 * seller's form but not in admin, PAN was uppercased in one place only, and
 * GSTIN, IFSC and the account number were never checked anywhere. The same value
 * got three different answers depending on who typed it.
 *
 * The API mirrors this table in `apps/api/src/config/identifiers.ts`. The two
 * apps compile separately so the file cannot literally be shared; the patterns
 * and messages must be changed together.
 */

export const IDENTIFIER_RULES = {
  /** 2-digit state code, 10-char PAN, entity number, 'Z', checksum. */
  gstin: {
    pattern: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/,
    message: "GSTIN must be 15 characters, e.g. 24ABCDE1234F1Z5",
    maxLength: 15,
  },
  pan: {
    pattern: /^[A-Z]{5}[0-9]{4}[A-Z]$/,
    message: "PAN must be 10 characters, e.g. ABCDE1234F",
    maxLength: 10,
  },
  aadhaar: {
    pattern: /^[0-9]{12}$/,
    message: "Aadhaar number must be 12 digits",
    /** 12 digits plus the two spaces the display mask inserts. */
    maxLength: 14,
  },
  /** 4-letter bank code, a literal 0, then the branch code. */
  ifsc: {
    pattern: /^[A-Z]{4}0[A-Z0-9]{6}$/,
    message: "IFSC must be 11 characters, e.g. HDFC0001234",
    maxLength: 11,
  },
  bankAccount: {
    pattern: /^[0-9]{9,18}$/,
    message: "Bank account number must be 9 to 18 digits",
    maxLength: 18,
  },
  /** Indian mobile. Matches the rule order booking already enforces. */
  phone: {
    pattern: /^[6-9][0-9]{9}$/,
    message: "Enter a valid 10-digit Indian mobile number",
    maxLength: 10,
  },
} as const;

export type IdentifierKind = keyof typeof IDENTIFIER_RULES;

/**
 * What the input shows as the user types. Aadhaar is grouped for reading;
 * everything else is stored exactly as displayed, so the mask IS the canonical
 * form and there is nothing to convert on the way out except the spaces.
 */
export function maskIdentifier(kind: IdentifierKind, raw: string): string {
  switch (kind) {
    case "aadhaar":
      return raw.replace(/\D/g, "").slice(0, 12).replace(/(\d{4})(?=\d)/g, "$1 ");
    case "bankAccount":
      return raw.replace(/\D/g, "").slice(0, 18);
    case "phone":
      // Tolerate a pasted +91 or leading 0 by keeping the last 10 digits.
      const digits = raw.replace(/\D/g, "");
      return (digits.length > 10 ? digits.slice(-10) : digits).slice(0, 10);
    default:
      return raw.toUpperCase().replace(/\s+/g, "").slice(0, IDENTIFIER_RULES[kind].maxLength);
  }
}

/** The value actually sent to the API — display spaces removed. */
export function canonicalIdentifier(kind: IdentifierKind, raw: string): string {
  return kind === "aadhaar" ? raw.replace(/\D/g, "") : raw.trim();
}

/**
 * Error message for a value, or null when it is fine.
 *
 * Blank is fine here on purpose: "missing" is a separate question each screen
 * answers for itself — approval needs every field, an edit does not, and an
 * unregistered business has no GSTIN at all.
 */
export function identifierError(kind: IdentifierKind, raw: string): string | null {
  const value = canonicalIdentifier(kind, raw);
  if (value === "") return null;
  const { pattern, message } = IDENTIFIER_RULES[kind];
  return pattern.test(value) ? null : message;
}

/**
 * A GSTIN carries the holder's PAN at characters 3-12. When both are filled and
 * disagree, one belongs to a different entity — worth saying out loud, but not
 * worth blocking on: someone correcting the pair will pass through this state.
 */
export function gstinPanMismatch(gstin: string, pan: string): boolean {
  const g = canonicalIdentifier("gstin", gstin);
  const p = canonicalIdentifier("pan", pan);
  if (!IDENTIFIER_RULES.gstin.pattern.test(g)) return false;
  if (!IDENTIFIER_RULES.pan.pattern.test(p)) return false;
  return g.slice(2, 12) !== p;
}
