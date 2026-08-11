import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db/pool';
import { ah, requireAuth, requireRole } from '../middleware';

export const paymentCyclesSuperAdminRouter = Router();
paymentCyclesSuperAdminRouter.use(requireAuth, requireRole('super_admin'));

// GET all payment cycles
paymentCyclesSuperAdminRouter.get(
  '/',
  ah(async (req, res) => {
    const rows = await query(`SELECT * FROM payment_cycles ORDER BY created_at ASC`);
    res.json({ payment_cycles: rows });
  }),
);

// POST create new payment cycle
const createSchema = z.object({
  name: z.string().min(1),
  displayName: z.string().min(1),
  chargePct: z.number().min(0),
  settlementDays: z.number().min(1),
});

paymentCyclesSuperAdminRouter.post(
  '/',
  ah(async (req, res) => {
    const data = createSchema.parse(req.body);
    const row = await queryOne(
      `INSERT INTO payment_cycles (name, display_name, charge_pct, settlement_days)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [data.name, data.displayName, data.chargePct, data.settlementDays]
    );
    res.status(201).json({ payment_cycle: row });
  }),
);

// PUT update payment cycle
const updateSchema = z.object({
  displayName: z.string().min(1),
  chargePct: z.number().min(0),
  settlementDays: z.number().min(1),
});

paymentCyclesSuperAdminRouter.put(
  '/:id',
  ah(async (req, res) => {
    const { id } = req.params;
    const data = updateSchema.parse(req.body);
    const row = await queryOne(
      `UPDATE payment_cycles
       SET display_name = $1, charge_pct = $2, settlement_days = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [data.displayName, data.chargePct, data.settlementDays, id]
    );
    res.json({ payment_cycle: row });
  }),
);

// DELETE payment cycle
paymentCyclesSuperAdminRouter.delete(
  '/:id',
  ah(async (req, res) => {
    const { id } = req.params;
    // We shouldn't delete if sellers are using it, but we'll let FK constraints (if any) handle it, 
    // or we can soft-delete. For now, hard delete with error boundary.
    await query(`DELETE FROM payment_cycles WHERE id = $1`, [id]);
    res.json({ success: true });
  }),
);
