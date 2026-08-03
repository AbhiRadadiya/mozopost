import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';
import { ah, requireAuth, AuthedRequest } from '../middleware';

export const uploadRouter = Router();
uploadRouter.use(requireAuth);

/**
 * Everything these uploads are for: KYC cards, label badges, dispute photos.
 *
 * The extension used to come straight off the caller's `name`, and /uploads is
 * served as static files from the API origin — so uploading "x.html" or "x.svg"
 * put attacker-controlled markup on the API's own origin. The stored extension
 * is decided here now, from the declared MIME type, and anything not on this
 * list is refused.
 */
const ALLOWED_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

/** Matches the 5MB the upload boxes advertise, allowing for base64 overhead. */
const MAX_DECODED_BYTES = 5 * 1024 * 1024;

uploadRouter.post(
  '/',
  ah(async (req: AuthedRequest, res) => {
    const { name, data } = req.body; // data is base64 string
    if (!name || !data || typeof data !== 'string') {
      return res.status(400).json({ error: 'name and data (base64) are required' });
    }

    // data is like "data:image/png;base64,iVBORw0KG..."
    const match = data.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: 'data must be a base64 data URL' });
    }

    const base64Data = match[2];
    const mime = match[1].toLowerCase();
    const extension = ALLOWED_TYPES[mime];
    if (!extension) {
      return res.status(415).json({
        error: `Unsupported file type "${mime}". Allowed: PNG, JPG, WEBP, PDF.`,
      });
    }

    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length > MAX_DECODED_BYTES) {
      return res.status(413).json({ error: 'File is over 5MB — please upload a smaller one' });
    }

    // Create uploads directory if it doesn't exist
    const uploadsDir = path.join(process.cwd(), 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const uniqueName = `${uuidv4()}${extension}`;
    const filePath = path.join(uploadsDir, uniqueName);
    fs.writeFileSync(filePath, buffer);

    res.status(201).json({ url: `/uploads/${uniqueName}` });
  })
);
