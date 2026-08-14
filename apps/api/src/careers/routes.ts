import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool';

export const careersRouter = Router();

const applySchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  email: z.string().email('Invalid email address').max(255),
  phone: z.string().min(1, 'Phone is required').max(50),
  role: z.string().min(1, 'Role is required').max(100),
  msg: z.string().optional(),
});

careersRouter.post('/apply', async (req, res, next) => {
  try {
    const data = applySchema.parse(req.body);

    const result = await pool.query(
      `INSERT INTO job_applications (name, email, phone, role, message)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [data.name, data.email, data.phone, data.role, data.msg || '']
    );

    res.status(201).json({
      success: true,
      message: 'Application submitted successfully',
      applicationId: result.rows[0].id,
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors[0].message });
    }
    next(err);
  }
});
