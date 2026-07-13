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
