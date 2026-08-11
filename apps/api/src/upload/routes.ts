import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { ah, requireAuth, AuthedRequest } from '../middleware';
import { putFile, storedPathFor } from '../storage';
import { ALLOWED_UPLOAD_TYPES, ALLOWED_UPLOAD_LABEL, limitFor, folderFor } from '../config/uploads';
import { ApiError } from '../middleware';

export const uploadRouter = Router();
uploadRouter.use(requireAuth);

uploadRouter.post(
  '/',
  ah(async (req: AuthedRequest, res) => {
    // `purpose` decides the size ceiling — a label badge gets far less room than
    // a photographed ID card. Absent or unknown falls back to the document limit.
    const { name, data, purpose } = req.body; // data is base64 string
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
    // The stored extension comes from the declared type, never from the caller's
    // filename — that is what stopped "x.html" landing in a folder the browser
    // would then render as markup.
    const extension = ALLOWED_UPLOAD_TYPES[mime];
    if (!extension) {
      return res.status(415).json({
        error: `"${mime}" files are not allowed. Please upload ${ALLOWED_UPLOAD_LABEL}.`,
      });
    }

    const buffer = Buffer.from(base64Data, 'base64');
    const limit = limitFor(purpose);
    if (buffer.length > limit.bytes) {
      const shown =
        buffer.length >= 1024 * 1024
          ? `${(buffer.length / (1024 * 1024)).toFixed(1)}MB`
          : `${Math.round(buffer.length / 1024)}KB`;
      return res.status(413).json({
        error: `File is ${shown} — the limit is ${limit.label}. Please upload a smaller image.`,
      });
    }

    /**
     * Filed under the seller who uploaded it:
     *
     *   sellers/<sellerId>/badges/<uuid>.png
     *   sellers/<sellerId>/documents/<uuid>.jpg
     *
     * A flat bucket is unworkable at a few thousand sellers — you cannot see
     * what one seller has, and honouring a deletion request means hunting UUIDs
     * across the whole bucket instead of dropping one prefix.
     *
     * The seller id in the path is FILING ONLY. It is not authority: it comes
     * from the uploader's token, and the file route still resolves the owner
     * from the database rather than reading it out of the key. A path that
     * decided access would be a path anyone could guess.
     */
    const sellerId = req.user!.sellerId;
    if (!sellerId) throw new ApiError(403, 'Only a seller account can upload files');

    const key = `sellers/${sellerId}/${folderFor(purpose)}/${uuidv4()}${extension}`;
    await putFile(key, buffer, mime);

    res.status(201).json({ url: storedPathFor(key) });
  })
);
