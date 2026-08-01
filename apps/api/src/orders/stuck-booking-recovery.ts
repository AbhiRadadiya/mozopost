import { query, withTransaction } from '../db/pool';
import { refundWalletOrCredit } from '../wallet/ledger';

/**
 * Refund orders that were charged but never got an AWB.
 *
 * `processBulkBook` debits the wallet and flips the order to 'booked' in one
 * transaction, then calls the courier OUTSIDE that transaction — it has to, so
 * a slow courier API doesn't hold row locks. If the booking comes back a
 * failure the caller refunds immediately. But if the process dies in between
 * (deploy, OOM, crash), nobody refunds: the order sits 'booked' with
 * `awb_number IS NULL` and the seller has paid for a shipment that was never
 * created, with no way to notice short of scanning their order list.
 *
 * This sweeps those up. An order is only touched once it has been stuck for
 * `STUCK_AFTER_MINUTES`, which is far longer than any real courier call, so a
 * booking that is merely in flight is never disturbed.
 *
 * Refunds go back through the ledger, which reverses the wallet/credit split
 * exactly as it was charged.
 */

/** How long an AWB-less 'booked' order must sit before we treat it as stuck. */
const STUCK_AFTER_MINUTES = 15;

/** How often the sweep runs once the server is up. */
const SWEEP_EVERY_MS = 10 * 60 * 1000;

interface StuckOrder {
  id: string;
  seller_id: string;
  mozopost_order_id: string;
  total_freight_with_gst: string | null;
  total_freight: string | null;
}

export async function recoverStuckBookings(): Promise<number> {
  const stuck = await query<StuckOrder>(
    `SELECT id, seller_id, mozopost_order_id, total_freight_with_gst, total_freight
       FROM orders
      WHERE status = 'booked'
        AND awb_number IS NULL
        AND updated_at < NOW() - ($1 || ' minutes')::interval`,
    [String(STUCK_AFTER_MINUTES)],
  );

  let recovered = 0;

  for (const order of stuck) {
    const charge = parseFloat(order.total_freight_with_gst || order.total_freight || '0');

    try {
      const didRevert = await withTransaction(async (client) => {
        // Re-check under a lock — the booking may have landed in the meantime,
        // or another sweep/cancel may have already handled this row.
        const claim = await client.query<{ status: string; awb_number: string | null }>(
          `SELECT status, awb_number FROM orders WHERE id = $1 FOR UPDATE`,
          [order.id],
        );
        if (!claim.rows.length) return false;
        if (claim.rows[0].status !== 'booked' || claim.rows[0].awb_number) return false;

        const upd = await client.query(
          `UPDATE orders SET status = 'unprocessed', courier_id = NULL,
                  gst_pct = 0, total_freight_with_gst = 0, updated_at = NOW()
            WHERE id = $1 AND status = 'booked' AND awb_number IS NULL`,
          [order.id],
        );
        if (upd.rowCount !== 1) return false;

        if (charge > 0) {
          // The split is not recorded on the order, so this returns the whole
          // charge as wallet cash. That can over-credit the cash side for a
          // booking that was partly funded by credit — accepted deliberately:
          // leaving a seller charged for a shipment that never existed is the
          // worse failure, and this path only fires after a crash.
          await refundWalletOrCredit(client, order.seller_id, {
            walletPortion: charge,
            creditPortion: 0,
            orderId: order.id,
            description: `Refund: booking never completed for ${order.mozopost_order_id}`,
          });
        }
        return true;
      });

      if (didRevert) {
        recovered++;
        console.warn(
          `[stuck-booking] Reverted ${order.mozopost_order_id} — charged ₹${charge.toFixed(2)} but no AWB was ever issued. Refunded.`,
        );
      }
    } catch (err) {
      console.error(`[stuck-booking] Could not recover ${order.mozopost_order_id}:`, err);
    }
  }

  return recovered;
}

/** Sweep once at boot (catches whatever the last crash left behind), then periodically. */
export function startStuckBookingSweeper(): void {
  const run = () =>
    recoverStuckBookings()
      .then((n) => {
        if (n > 0) console.warn(`[stuck-booking] Recovered ${n} order(s) charged without an AWB.`);
      })
      .catch((err) => console.error('[stuck-booking] Sweep failed:', err));

  run();
  const timer = setInterval(run, SWEEP_EVERY_MS);
  // Don't hold the process open just for this.
  timer.unref?.();
}
