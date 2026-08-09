import { Router } from 'express';
import { query, queryOne } from '../db/pool';
import { ah, ApiError } from '../middleware';

export const codCronRouter = Router();

// This endpoint would be called by a cron job once a day (e.g. at 1:00 AM)
codCronRouter.post(
  '/generate-due',
  ah(async (req, res) => {
    // 1. Fetch all unremitted delivered orders with their calculated due dates
    const pendingOrders = await query(`
      SELECT
        o.id as order_id,
        o.seller_id,
        o.delivered_at,
        s.payment_cycle,
        s.early_cod_fee_pct,
        o.cod_amount,
        o.cod_charge,
        (COALESCE(o.delivered_at, o.updated_at) + (
          CASE 
            WHEN s.payment_cycle = 'D1' THEN 1
            WHEN s.payment_cycle = 'D2' THEN 2
            WHEN s.payment_cycle = 'D3' THEN 3
            WHEN s.payment_cycle = 'D4' THEN 4
            WHEN s.payment_cycle = 'D5' THEN 5
            WHEN s.payment_cycle = 'D6' THEN 6
            WHEN s.payment_cycle = 'D7' THEN 7
            WHEN s.payment_cycle = 'weekly' THEN 7
            ELSE 2
          END
        ) * interval '1 day')::date AS due_date
      FROM orders o
      JOIN sellers s ON s.id = o.seller_id
      WHERE o.payment_mode = 'cod'
        AND o.status = 'delivered'
        AND NOT EXISTS (SELECT 1 FROM cod_remittance_orders cro WHERE cro.order_id = o.id)
    `);

    // 2. Filter for orders that are DUE TODAY or OVERDUE
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dueOrders = pendingOrders.filter((o: any) => {
      const dueDate = new Date(o.due_date);
      dueDate.setHours(0, 0, 0, 0);
      return dueDate <= today;
    });

    if (dueOrders.length === 0) {
      return res.json({ message: 'No orders due for remittance today.' });
    }

    // Group by seller_id
    const sellerGroups: Record<string, any[]> = {};
    for (const o of dueOrders) {
      if (!sellerGroups[o.seller_id]) sellerGroups[o.seller_id] = [];
      sellerGroups[o.seller_id].push(o);
    }

    let generatedBatches = 0;

    // 3. Generate a remittance batch for each seller
    for (const sellerId of Object.keys(sellerGroups)) {
      const orders = sellerGroups[sellerId];
      
      const earlyCodFeePct = parseFloat(orders[0].early_cod_fee_pct || 0);
      let totalCodAmount = 0;
      let netAmount = 0;

      const remittanceOrders = orders.map((o: any) => {
        const codCollected = parseFloat(o.cod_amount) || 0;
        const earlyCodFee = (codCollected * earlyCodFeePct) / 100;
        const otherDeductions = parseFloat(o.cod_charge) || 0;
        const netSettled = codCollected - earlyCodFee - otherDeductions;
        
        totalCodAmount += codCollected;
        netAmount += netSettled;

        return {
          orderId: o.order_id,
          codCollected,
          earlyCodFee,
          otherDeductions,
          netSettled
        };
      });

      // We use today as the due date for the batch, or the oldest due date? Let's use today as it's generated today.
      const batchDueDate = new Date().toISOString().split('T')[0];
      const cycle = orders[0].payment_cycle || 'D2';

      const remittance = await queryOne(`
        INSERT INTO cod_remittances (seller_id, total_orders, total_cod_amount, net_amount, status, due_date, payment_cycle)
        VALUES ($1, $2, $3, $4, 'pending', $5, $6)
        RETURNING id
      `, [sellerId, orders.length, totalCodAmount, netAmount, batchDueDate, cycle]);

      for (const ro of remittanceOrders) {
        await query(`
          INSERT INTO cod_remittance_orders 
          (remittance_id, order_id, cod_collected, early_cod_fee, other_deductions, net_settled)
          VALUES ($1, $2, $3, $4, $5, $6)
        `, [remittance.id, ro.orderId, ro.codCollected, ro.earlyCodFee, ro.otherDeductions, ro.netSettled]);
      }
      
      generatedBatches++;
    }

    res.json({ message: 'Remittance generation complete', generatedBatches, ordersProcessed: dueOrders.length });
  })
);
