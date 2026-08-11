"use client";

/**
 * What may be uploaded, anywhere in the seller panel.
 *
 * One list for every upload box — KYC cards, label badges, ticket attachments,
 * weight-dispute photos. They used to disagree: only the profile page checked a
 * size at all, the ticket form also offered PDF, and every box advertised
 * `image/*`, which quietly accepts GIF, BMP, SVG and HEIC.
 *
 * Photographs only, and only formats every browser can render — an admin has to
 * be able to open a KYC card to verify it.
 *
 * The API mirrors this in `apps/api/src/config/uploads.ts` and is what actually
 * decides — this copy exists so the seller is told before a 3 MB photo goes up
 * the wire and comes back rejected.
 */

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png"] as const;

/** Listed alongside the MIME types so a file picker greys out everything else. */
export const UPLOAD_ACCEPT = [...ALLOWED_MIME_TYPES, ".jpg", ".jpeg", ".png"].join(",");

export const ALLOWED_UPLOAD_LABEL = "JPG, JPEG or PNG";

/**
 * Size ceilings differ by what the file is for.
 *
 * A badge prints a few millimetres wide on a shipping label, so 200 KB is
 * already generous. A document is a photograph of an ID card an admin has to
 * read, so it needs the room.
 */
export type UploadPurpose = "document" | "badge";

export const UPLOAD_LIMITS: Record<UploadPurpose, { bytes: number; label: string }> = {
  document: { bytes: 2 * 1024 * 1024, label: "2MB" },
  badge: { bytes: 200 * 1024, label: "200KB" },
};

const sizeText = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)}MB`
    : `${Math.round(bytes / 1024)}KB`;

/** An error message for a picked file, or null when it is fine. */
export function validateUploadFile(file: File, purpose: UploadPurpose = "document"): string | null {
  const mime = (file.type || "").toLowerCase();
  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(mime)) {
    return `${file.name} is not a supported file. Please upload a ${ALLOWED_UPLOAD_LABEL} image.`;
  }
  const limit = UPLOAD_LIMITS[purpose];
  if (file.size > limit.bytes) {
    return `${file.name} is ${sizeText(file.size)} — the limit is ${limit.label}. Please upload a smaller image.`;
  }
  return null;
}

/**
 * Reads a picked file into the `data:<mime>;base64,…` string the upload endpoint
 * expects, refusing anything that would be rejected server-side.
 *
 * Rejects with the validation message rather than returning it, so callers have
 * one failure path instead of two.
 */
export function readUploadAsDataUrl(
  file: File,
  purpose: UploadPurpose = "document",
): Promise<string> {
  const problem = validateUploadFile(file, purpose);
  if (problem) return Promise.reject(new Error(problem));

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}
