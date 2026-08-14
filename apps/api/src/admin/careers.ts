import { Router } from 'express';
import { pool } from '../db/pool';

export const adminCareersRouter = Router();

adminCareersRouter.get('/', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, phone, role, message, status, created_at 
       FROM job_applications 
       ORDER BY created_at DESC`
    );

    res.json({
      success: true,
      applications: result.rows,
    });
  } catch (err) {
    next(err);
  }
});
