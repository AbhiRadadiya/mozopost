/**
 * Where uploaded files live.
 *
 * Two drivers behind one interface, chosen by `STORAGE_DRIVER`:
 *
 *   local   files on this server's disk (default). Fine for development and for
 *           a single-server deployment, as long as the directory sits OUTSIDE
 *           the repo — anything under the checkout is lost on the next deploy.
 *
 *   spaces  DigitalOcean Spaces (S3-compatible). What production should use once
 *           there are thousands of sellers: uploads stop eating the server's
 *           disk, so they can never fill it and take Postgres down with them.
 *
 * Callers never touch `fs` or the S3 client directly, so moving between the two
 * is an env change and a one-off copy of the existing files — no code edit, no
 * database migration. The stored key is the same in both, and the database keeps
 * holding the same `/uploads/<key>` string it always did.
 */
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';

export type StorageDriver = 'local' | 'spaces';

export const STORAGE_DRIVER = (process.env.STORAGE_DRIVER || 'local') as StorageDriver;

/**
 * Local uploads directory.
 *
 * Defaults to `<cwd>/uploads` so nothing breaks for a developer who has not set
 * anything, but production should point this outside the checkout — a `git pull`
 * or a fresh clone otherwise takes every seller's KYC document with it.
 */
export const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads');

const SPACES = {
  endpoint: process.env.SPACES_ENDPOINT || '',
  region: process.env.SPACES_REGION || 'blr1',
  bucket: process.env.SPACES_BUCKET || '',
  key: process.env.SPACES_KEY || '',
  secret: process.env.SPACES_SECRET || '',
};

let s3: S3Client | null = null;

function spacesClient(): S3Client {
  if (!SPACES.endpoint || !SPACES.bucket || !SPACES.key || !SPACES.secret) {
    throw new Error(
      'STORAGE_DRIVER=spaces but SPACES_ENDPOINT / SPACES_BUCKET / SPACES_KEY / SPACES_SECRET are not all set',
    );
  }
  if (!s3) {
    s3 = new S3Client({
      endpoint: SPACES.endpoint,
      region: SPACES.region,
      credentials: { accessKeyId: SPACES.key, secretAccessKey: SPACES.secret },
      // Spaces uses <bucket>.<region>.digitaloceanspaces.com, the same
      // virtual-hosted style S3 uses, so the default is right.
      forcePathStyle: false,
    });
  }
  return s3;
}

export interface StoredFile {
  body: Buffer;
  contentType: string;
}

/**
 * Rejects anything that could climb out of the storage root.
 *
 * Keys carry a folder path now — `sellers/<id>/badges/<uuid>.png` — so `/` is
 * allowed, but only between plain segments. A `..`, a leading slash or a
 * backslash would let a crafted key read or write outside the uploads directory
 * on the local driver, so the shape is checked rather than just the characters.
 */
const SAFE_KEY = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;

function assertSafeKey(key: string): void {
  if (!key || !SAFE_KEY.test(key) || key.split('/').includes('..')) {
    throw new Error(`Unsafe storage key: ${key}`);
  }
}

/**
 * Writes a file and returns the key it was stored under.
 *
 * The key is the caller's to choose (a UUID plus extension today) and is what
 * the database records, so it must stay stable across drivers.
 */
export async function putFile(key: string, body: Buffer, contentType: string): Promise<string> {
  assertSafeKey(key);

  if (STORAGE_DRIVER === 'spaces') {
    await spacesClient().send(
      new PutObjectCommand({
        Bucket: SPACES.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        // Private, always. These are KYC documents; the only way to read one is
        // through the authenticated route that checks who owns it.
        ACL: 'private',
      }),
    );
    return key;
  }

  // The key carries folders, so the parent has to exist before the write.
  const target = path.join(UPLOADS_DIR, key);
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await fsp.writeFile(target, body);
  return key;
}

/** Reads a file back. Returns null when it is not there. */
export async function getFile(key: string): Promise<StoredFile | null> {
  assertSafeKey(key);

  if (STORAGE_DRIVER === 'spaces') {
    try {
      const res = await spacesClient().send(
        new GetObjectCommand({ Bucket: SPACES.bucket, Key: key }),
      );
      const body = Buffer.from(await res.Body!.transformToByteArray());
      return { body, contentType: res.ContentType || contentTypeFor(key) };
    } catch (err: any) {
      if (err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  }

  const filePath = path.join(UPLOADS_DIR, key);
  if (!fs.existsSync(filePath)) return null;
  return { body: await fsp.readFile(filePath), contentType: contentTypeFor(key) };
}

export async function fileExists(key: string): Promise<boolean> {
  assertSafeKey(key);
  if (STORAGE_DRIVER === 'spaces') {
    try {
      await spacesClient().send(new HeadObjectCommand({ Bucket: SPACES.bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }
  return fs.existsSync(path.join(UPLOADS_DIR, key));
}

export async function deleteFile(key: string): Promise<void> {
  assertSafeKey(key);
  if (STORAGE_DRIVER === 'spaces') {
    await spacesClient().send(new DeleteObjectCommand({ Bucket: SPACES.bucket, Key: key }));
    return;
  }
  const filePath = path.join(UPLOADS_DIR, key);
  if (fs.existsSync(filePath)) await fsp.unlink(filePath);
}

/** Content type from the extension — the upload route only allows these. */
export function contentTypeFor(key: string): string {
  const ext = path.extname(key).toLowerCase();
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.pdf':
      return 'application/pdf';
    case '.mp4':
      return 'video/mp4';
    default:
      return 'application/octet-stream';
  }
}

/**
 * The string stored in the database. Kept as `/uploads/<key>` — the shape rows
 * have always had — so switching drivers never needs a data migration and old
 * rows keep resolving.
 */
export const storedPathFor = (key: string): string => `/uploads/${key}`;

/**
 * The key inside a stored path, or null if the value is not one of ours.
 *
 * Some columns hold a courier's own absolute URL (a label PDF hosted by
 * Delhivery, say). Those are not in our storage and must not be treated as if
 * they were.
 */
export function keyFromStoredPath(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const m = String(stored).match(/^\/uploads\/(.+)$/);
  if (!m) return null;
  const key = m[1];
  return SAFE_KEY.test(key) && !key.split('/').includes('..') ? key : null;
}
