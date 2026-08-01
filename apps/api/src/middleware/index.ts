import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, JwtPayload } from '../auth/jwt';
import { ZodError } from 'zod';
import { query } from '../db/pool';

export interface AuthedRequest extends Request {
  user?: JwtPayload;
}

/** Wraps an async route handler so thrown errors reach the error middleware. */
export function ah(fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<any>) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }
  try {
    req.user = verifyAccessToken(header.slice(7));
    
    // Log impersonation actions asynchronously
    if (req.user?.impersonatedBy && req.user?.sub) {
      const method = req.method;
      const endpoint = req.originalUrl || req.url;
      const match = endpoint.match(/\/api\/v1\/([^\/\?]+)/);
      const moduleName = match ? match[1].charAt(0).toUpperCase() + match[1].slice(1) : 'Unknown';
      
      const details = {
        body: sanitizePayload(req.body),
        query: sanitizePayload(req.query),
        params: sanitizePayload(req.params),
      };

      query(`
        CREATE TABLE IF NOT EXISTS admin_impersonation_events (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          admin_user_id UUID NOT NULL,
          seller_id UUID NOT NULL,
          method VARCHAR(10) NOT NULL,
          endpoint VARCHAR(255) NOT NULL,
          module VARCHAR(50) NOT NULL,
          details JSONB,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `).then(() => {
        query(`
          INSERT INTO admin_impersonation_events (admin_user_id, seller_id, method, endpoint, module, details)
          VALUES ($1, $2, $3, $4, $5, $6)
        `, [req.user!.impersonatedBy, req.user!.sub, method, endpoint, moduleName, JSON.stringify(details)])
        .catch(err => console.error('[Impersonation Log Error]', err));
      }).catch(err => console.error('[Impersonation Log Error]', err));
    }

    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

const SENSITIVE_KEYS = ['password', 'token', 'secret', 'pan', 'aadhar', 'bank_account'];

function sanitizePayload(payload: any): any {
  if (!payload || typeof payload !== 'object') return payload;
  if (Array.isArray(payload)) return payload.map(sanitizePayload);
  
  const sanitized = { ...payload };
  for (const key of Object.keys(sanitized)) {
    if (SENSITIVE_KEYS.some(sk => key.toLowerCase().includes(sk))) {
      sanitized[key] = '[REDACTED]';
    } else if (typeof sanitized[key] === 'object') {
      sanitized[key] = sanitizePayload(sanitized[key]);
    }
  }
  return sanitized;
}



export function errorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err instanceof ZodError) {
    const errorMessages = err.errors.map((e) => e.message).join(', ');
    return res.status(400).json({ error: `Validation error: ${errorMessages}`, details: err.errors });
  }
  // A wallet that cannot cover a debit is a client-side condition, not a crash.
  // Thrown from wallet/ledger.ts; matched by name so this file needs no import.
  if (err?.name === 'InsufficientBalanceError') {
    return res.status(422).json({
      error: err.message,
      required: err.required,
      available: err.available,
    });
  }
  console.error('[unhandled error]', err);
  return res.status(500).json({ error: err.message || 'Internal server error' });
}
