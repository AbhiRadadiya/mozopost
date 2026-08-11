/**
 * What may be uploaded, anywhere.
 *
 * One list for every upload surface — KYC cards, label badges, ticket
 * attachments, weight-dispute photos. They used to disagree: the server took
 * WEBP and PDF, the ticket form also offered PDF, and only the profile page
 * checked a size at all, so a 4 MB badge sailed through the two screens that
 * had no limit.
 *
 * Photographs only, and only formats every browser can render — an admin has to
 * be able to open a KYC card to verify it. That rules out HEIC (Chrome and
 * Firefox cannot display it), SVG and PDF (both can carry script, and these
 * files are served back into a browser), and video (tens of megabytes per clip,
 * paid for again on every view, and nothing in the product plays one).
 *
 * The browser mirrors this in `apps/web/src/lib/uploads.ts`. The two apps
 * compile separately so the file cannot literally be shared; change them
 * together. The browser copy fails fast — this one decides.
 */

/** MIME type → the extension the file is stored under. */
export const ALLOWED_UPLOAD_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
};

export const ALLOWED_UPLOAD_LABEL = 'JPG, JPEG or PNG';

/**
 * Size ceilings differ by what the file is for.
 *
 * A badge is printed a few millimetres wide on a shipping label, so 200 KB is
 * already generous; letting a 2 MB one through would only slow every label
 * render for no visible gain. A document is a photograph of an ID card that an
 * admin has to read, so it needs the room.
 */
export const UPLOAD_PURPOSES = ['document', 'badge'] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

export const UPLOAD_LIMITS: Record<UploadPurpose, { bytes: number; label: string }> = {
  document: { bytes: 2 * 1024 * 1024, label: '2MB' },
  badge: { bytes: 200 * 1024, label: '200KB' },
};

export const DEFAULT_UPLOAD_PURPOSE: UploadPurpose = 'document';

export function limitFor(purpose: unknown): { bytes: number; label: string } {
  const key = UPLOAD_PURPOSES.includes(purpose as UploadPurpose)
    ? (purpose as UploadPurpose)
    : DEFAULT_UPLOAD_PURPOSE;
  return UPLOAD_LIMITS[key];
}

/**
 * The folder a purpose files into, under `sellers/<sellerId>/`.
 *
 * Separate from the size limit on purpose: two purposes could share a ceiling
 * and still belong in different folders, and an unknown purpose should land
 * somewhere sensible rather than at the seller's root.
 */
export function folderFor(purpose: unknown): string {
  return purpose === 'badge' ? 'badges' : 'documents';
}
