/**
 * Serving uploaded files.
 *
 * These used to go out through `express.static('/uploads')`, which meant every
 * KYC document sat at a public URL: no login, no expiry, and once a link leaked
 * it stayed readable forever. For Aadhaar and PAN that is a straightforward
 * breach — and the same folder also holds bank-proof images, dispute videos and
 * ticket attachments.
 *
 * Every file now comes through here instead:
 *
 *   seller       only files that belong to their own account
 *   master/super any seller's, because verification depends on seeing them
 *   anyone else  403
 *
 * Ownership is not encoded in the filename — the name is a bare UUID, so it
 * carries no authority. It is resolved by asking the database which seller has
 * this path recorded against them. A file no row references belongs to nobody
 * and is refused, which also means an upload that was never attached to
 * anything cannot be read back by whoever guessed its name.
 */
import { Router } from 'express';
import { query, queryOne } from '../db/pool';
import { ah, ApiError, requireAuth, AuthedRequest } from '../middleware';
import { getFile, keyFromStoredPath, storedPathFor } from '../storage';

export const filesRouter = Router();
filesRouter.use(requireAuth);

/**
 * Every column that can hold one of our stored paths, and how to get from that
 * row to the seller who owns it.
 *
 * Adding a new kind of upload means adding a line here — miss it and the file
 * resolves to no owner, so it is refused rather than quietly served to everyone.
 * `label` is what shows in the admin's access log.
 */
const OWNERSHIP_SOURCES: { sql: string; label: string }[] = [
  {
    label: 'Aadhaar (front)',
    sql: `SELECT id AS seller_id FROM sellers WHERE aadhaar_front_url = $1`,
  },
  {
    label: 'Aadhaar (back)',
    sql: `SELECT id AS seller_id FROM sellers WHERE aadhaar_back_url = $1`,
  },
  { label: 'PAN card', sql: `SELECT id AS seller_id FROM sellers WHERE pan_front_url = $1` },
  {
    label: 'Label badge',
    // `badge_urls` is the list of up to four; the two single columns are the
    // older shape kept in step with it.
    sql: `SELECT seller_id FROM label_settings
           WHERE label_image_url = $1
              OR logo_url = $1
              OR (jsonb_typeof(badge_urls) = 'array' AND badge_urls @> to_jsonb($1::text))`,
  },
  { label: 'Ticket attachment', sql: `SELECT seller_id FROM tickets WHERE attachment_url = $1` },
  {
    label: 'Weight dispute proof',
    sql: `SELECT seller_id FROM weight_disputes
           WHERE proof_video_url = $1 OR packing_video_url = $1 OR invoice_url = $1`,
  },
  /**
   * A dispute's images are lists, not single columns, so they need containment
   * rather than equality — `proof_image_urls` is jsonb and the other two are
   * text[]. Matching only the plain `_url` columns above left every uploaded
   * dispute photo owned by nobody, which this route turns into a 404.
   */
  {
    label: 'Weight dispute images',
    sql: `SELECT seller_id FROM weight_disputes
           WHERE (jsonb_typeof(proof_image_urls) = 'array'
                  AND proof_image_urls @> to_jsonb($1::text))
              OR $1 = ANY(COALESCE(packaging_images, '{}'))
              OR $1 = ANY(COALESCE(product_images, '{}'))`,
  },
  { label: 'Shipping label', sql: `SELECT seller_id FROM orders WHERE label_url = $1` },
];

interface Owner {
  sellerId: string;
  label: string;
}

/** The seller a stored path belongs to, or null when nothing references it. */
async function resolveOwner(storedPath: string): Promise<Owner | null> {
  for (const source of OWNERSHIP_SOURCES) {
    const row = await queryOne<{ seller_id: string | null }>(source.sql, [storedPath]);
    if (row?.seller_id) return { sellerId: row.seller_id, label: source.label };
  }
  return null;
}

/**
 * An admin opening someone's Aadhaar is a disclosure of that person's data, so
 * it is recorded: who looked, whose document, which kind, when. Sellers reading
 * their own files are not logged — there is nothing to account for.
 *
 * Never allowed to break the read; a logging failure must not stop a sales exec
 * from verifying a seller.
 */
function logAdminAccess(req: AuthedRequest, owner: Owner, storedPath: string): void {
  query(
    `INSERT INTO document_access_log (admin_user_id, seller_id, document_type, file_path, ip_address)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      req.user!.sub,
      owner.sellerId,
      owner.label,
      storedPath,
      req.ip || req.socket.remoteAddress || null,
    ],
  ).catch((err) => console.error('[document access log]', err));
}

/**
 * GET /api/v1/files/<key>
 *
 * The key is everything after `/files/` and matches the `/uploads/<key>` string
 * held in the database. A wildcard rather than `:key` because keys carry folders
 * — `sellers/<id>/badges/<uuid>.png` — and a named parameter stops at the first
 * slash, which would have turned every real key into a 404.
 */
filesRouter.get(
  '/*',
  ah(async (req: AuthedRequest, res) => {
    const storedPath = storedPathFor((req.params as Record<string, string>)[0] ?? '');
    // Bounce anything that is not shaped like one of our keys before it reaches
    // the database or the filesystem.
    const key = keyFromStoredPath(storedPath);
    if (!key) throw new ApiError(400, 'Invalid file reference');

    const owner = await resolveOwner(storedPath);
    // No row points at this file. It is either deleted, never attached, or a
    // guess — all of which are a 404 rather than a hint that it exists.
    if (!owner) throw new ApiError(404, 'File not found');

    const role = req.user!.role;
    const isAdmin = role === 'master_admin' || role === 'super_admin';

    if (!isAdmin) {
      if (role !== 'seller' || req.user!.sellerId !== owner.sellerId) {
        throw new ApiError(403, 'You do not have access to this file');
      }
    }

    const file = await getFile(key);
    if (!file) throw new ApiError(404, 'File not found');

    if (isAdmin) logAdminAccess(req, owner, storedPath);

    res.setHeader('Content-Type', file.contentType);
    // Private, and never stored by a shared cache — these are identity documents.
    res.setHeader('Cache-Control', 'private, max-age=300, no-store');
    res.setHeader('Content-Disposition', `inline; filename="${key.split('/').pop()}"`);
    // Belt and braces: even if a PDF or SVG slipped past the upload whitelist it
    // must not be able to run script against this origin.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
    res.send(file.body);
  }),
);
