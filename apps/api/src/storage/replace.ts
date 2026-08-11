/**
 * Removing a file that has just been replaced.
 *
 * Re-uploading a document writes a new object under a new key and repoints the
 * database at it. Without this the old object stays in the bucket forever: it
 * cannot be read — `files/routes.ts` refuses anything no row references — but it
 * still costs storage on every re-upload, and it means a superseded Aadhaar card
 * is retained after the seller replaced it, which is exactly what a data-
 * minimisation rule asks you not to do.
 *
 * Deletion is deliberately best-effort and never blocks the save. The database
 * is the record of what is current; a stale object left behind by a failed
 * delete is unreachable anyway, so failing the seller's save over it would trade
 * a real problem for a bigger one.
 */
import { deleteFile, keyFromStoredPath } from './index';

/**
 * Deletes any of `previous` that no longer appears in `current`.
 *
 * Both sides are stored paths (`/uploads/<key>`). Values that are not ours —
 * a courier's absolute URL, say — are ignored rather than attempted.
 */
export function discardReplacedFiles(
  previous: (string | null | undefined)[],
  current: (string | null | undefined)[],
): void {
  const keep = new Set(
    current.map((p) => keyFromStoredPath(p)).filter((k): k is string => k !== null),
  );

  for (const old of previous) {
    const key = keyFromStoredPath(old);
    if (!key || keep.has(key)) continue;
    deleteFile(key).catch((err) => console.error('[storage] could not remove replaced file', key, err));
  }
}
