import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db/pool';
import { ah, ApiError, requireAuth, requireRole, AuthedRequest } from '../middleware';
import { CourierFactory } from '../couriers/core/CourierFactory';

export const warehousesRouter = Router();
warehousesRouter.use(requireAuth, requireRole('seller'));

function sellerIdOf(req: AuthedRequest): string {
  if (!req.user!.sellerId) throw new ApiError(403, 'Not a seller');
  return req.user!.sellerId;
}

// ─────────────────────────────────────────────────────────────────
// GET Warehouses
// ─────────────────────────────────────────────────────────────────
warehousesRouter.get('/', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const rows = await query(
    `SELECT id, name, contact_name, contact_phone, address_line1, city, state, pincode, is_default, is_active, created_at 
     FROM warehouses 
     WHERE seller_id=$1 AND is_active=true
     ORDER BY is_default DESC, created_at DESC`,
    [sellerId]
  );
  res.json({ warehouses: rows });
}));

// ─────────────────────────────────────────────────────────────────
// POST Warehouse
// ─────────────────────────────────────────────────────────────────
const CreateWarehouseSchema = z.object({
  name: z.string().min(1),
  contact_name: z.string().optional(),
  contact_phone: z.string().optional(),
  address_line1: z.string().min(1),
  city: z.string().min(1),
  state: z.string().min(1),
  pincode: z.string().min(1),
  is_default: z.boolean().optional(),
});

warehousesRouter.post('/', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const dto = CreateWarehouseSchema.parse(req.body);

  if (dto.is_default) {
    // Unset current default
    await query(`UPDATE warehouses SET is_default = false WHERE seller_id = $1`, [sellerId]);
  }

  const row = await queryOne(
    `INSERT INTO warehouses (seller_id, name, contact_name, contact_phone, address_line1, city, state, pincode, is_default)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      sellerId, 
      dto.name, 
      dto.contact_name || null, 
      dto.contact_phone || null, 
      dto.address_line1, 
      dto.city, 
      dto.state, 
      dto.pincode, 
      dto.is_default || false
    ]
  );

  if (row) {
    // Fetch seller business name for courier registration
    const seller = await queryOne<{ business_name: string }>(`SELECT business_name FROM sellers WHERE id = $1`, [sellerId]);
    const sellerName = seller?.business_name || 'Seller Warehouse';

    // Broadcast the new warehouse to all couriers in the background
    CourierFactory.syncWarehouseToAll(row.id, {
      name: row.name,
      phone: row.contact_phone || '',
      address_line1: row.address_line1,
      city: row.city,
      state: row.state,
      pincode: row.pincode,
      country: 'India'
    }, sellerName).catch(err => {
      console.error('[WAREHOUSE SYNC ERROR] Failed to broadcast warehouse:', err);
    });
  }

  res.json({ message: 'Warehouse created', warehouse: row });
}));

// ─────────────────────────────────────────────────────────────────
// PATCH Warehouse
// ─────────────────────────────────────────────────────────────────
const UpdateWarehouseSchema = z.object({
  name: z.string().min(1).optional(),
  contact_name: z.string().optional(),
  contact_phone: z.string().optional(),
  address_line1: z.string().min(1).optional(),
  city: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  pincode: z.string().min(1).optional(),
  is_default: z.boolean().optional(),
});

warehousesRouter.patch('/:id', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const warehouseId = req.params.id;
  const dto = UpdateWarehouseSchema.parse(req.body);

  if (dto.is_default) {
    await query(`UPDATE warehouses SET is_default = false WHERE seller_id = $1`, [sellerId]);
    await query(`UPDATE warehouses SET is_default = true WHERE id = $1 AND seller_id = $2`, [warehouseId, sellerId]);
  }

  const updates: string[] = [];
  const values: any[] = [];
  let paramIdx = 1;

  if (dto.name !== undefined) { updates.push(`name = $${paramIdx++}`); values.push(dto.name); }
  if (dto.contact_name !== undefined) { updates.push(`contact_name = $${paramIdx++}`); values.push(dto.contact_name || null); }
  if (dto.contact_phone !== undefined) { updates.push(`contact_phone = $${paramIdx++}`); values.push(dto.contact_phone || null); }
  if (dto.address_line1 !== undefined) { updates.push(`address_line1 = $${paramIdx++}`); values.push(dto.address_line1); }
  if (dto.city !== undefined) { updates.push(`city = $${paramIdx++}`); values.push(dto.city); }
  if (dto.state !== undefined) { updates.push(`state = $${paramIdx++}`); values.push(dto.state); }
  if (dto.pincode !== undefined) { updates.push(`pincode = $${paramIdx++}`); values.push(dto.pincode); }

  if (updates.length > 0) {
    values.push(warehouseId);
    values.push(sellerId);
    const queryStr = `UPDATE warehouses SET ${updates.join(', ')} WHERE id = $${paramIdx++} AND seller_id = $${paramIdx} RETURNING id`;
    const updated = await query(queryStr, values);

    // The UPDATE is scoped by seller, so passing someone else's warehouse id
    // changes nothing — but the broadcast below used to run regardless, reading
    // the row back WITHOUT the seller filter. That let one seller push another
    // seller's real pickup address to every courier under their OWN business
    // name. Nothing to broadcast unless this seller actually owns the row.
    if (!updated.length) throw new ApiError(404, 'Warehouse not found');

    // Broadcast the updated warehouse to couriers
    const row = await queryOne(
      `SELECT * FROM warehouses WHERE id = $1 AND seller_id = $2`,
      [warehouseId, sellerId],
    );
    if (row) {
      const seller = await queryOne<{ business_name: string }>(`SELECT business_name FROM sellers WHERE id = $1`, [sellerId]);
      const sellerName = seller?.business_name || 'Seller Warehouse';
      CourierFactory.syncWarehouseToAll(row.id, {
        name: row.name,
        phone: row.contact_phone || '',
        address_line1: row.address_line1,
        city: row.city,
        state: row.state,
        pincode: row.pincode,
        country: 'India'
      }, sellerName).catch(err => console.error('[WAREHOUSE SYNC ERROR] Failed to broadcast warehouse update:', err));
    }
  }

  res.json({ message: 'Warehouse updated' });
}));

// ─────────────────────────────────────────────────────────────────
// DELETE Warehouse
// ─────────────────────────────────────────────────────────────────
warehousesRouter.delete('/:id', ah(async (req: AuthedRequest, res) => {
  const sellerId = sellerIdOf(req);
  const warehouseId = req.params.id;
  
  await query(`UPDATE warehouses SET is_active=false WHERE id=$1 AND seller_id=$2`, [warehouseId, sellerId]);
  res.json({ message: 'Warehouse deleted' });
}));
