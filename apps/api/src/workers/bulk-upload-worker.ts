/**
 * Bulk Upload Background Worker
 *
 * Runs as an in-process background loop, started once at server boot.
 * Continuously polls the bulk_upload_jobs queue and processes one job
 * at a time in strict FIFO order.
 *
 * Processing model:
 *   - One job at a time (no parallelism within a single API instance).
 *   - Within each job, orders are processed one-by-one in their original
 *     file index order (0, 1, 2, ... N). This guarantees that order #50
 *     is NEVER visible before order #1.
 *   - Progress (`processed`, `results`) is written to the DB after every
 *     single order so the seller's polling endpoint always reflects the
 *     real-time state.
 *
 * Why in-process and not a separate worker service?
 *   Simpler ops — one process to deploy, one log file, PM2 already manages
 *   it. The queue ensures only one job runs per instance. When you're ready
 *   to scale to a separate worker process, only main.ts changes.
 */

import { query, queryOne, withTransaction } from '../db/pool';
import { runFraudCheck } from '../fraud/engine';
import {
  claimNextJob,
  recordOrderResult,
  markJobDone,
  markJobFailed,
  requeueStuckJobs,
  BulkUploadJobRow,
} from '../queue/bulk-upload-queue';

/**
 * How long the worker sleeps between queue polls when the queue is empty.
 * 2 seconds is fast enough for a good user experience; slow enough to not
 * spam the DB when there is nothing to do.
 */
const IDLE_POLL_MS = 2_000;

/** Process a single order row from the payload. Returns a result object. */
async function processOneOrder(
  sellerId: string,
  dto: any,
  index: number,
  alreadyOnFile: Set<string>,
  seenInBatch: Set<string>,
  onDuplicate: 'skip' | 'allow',
): Promise<{ index: number; success: boolean; error?: string; duplicate?: boolean }> {
  const reference = dto.order_reference || null;
  const isDuplicate =
    !!reference && (alreadyOnFile.has(reference) || seenInBatch.has(reference));

  if (reference) seenInBatch.add(reference);

  if (isDuplicate && onDuplicate === 'skip') {
    return { index, success: false, duplicate: true, error: 'Duplicate order ID — already uploaded' };
  }

  try {
    const deadWeightKg = dto.package.weight;
    const { length, width, height } = dto.package;
    const volumetric = length && width && height ? (length * width * height) / 5000 : 0;
    const billedWeight = Math.max(deadWeightKg, volumetric);

    // Fraud check — recorded on the order, never blocking.
    const fraud = await runFraudCheck({
      sellerId,
      mobile: dto.customer.phone,
      address: `${dto.shipping_address.address_line_1} ${dto.shipping_address.address_line_2 || ''}`,
      city: dto.shipping_address.city,
      state: dto.shipping_address.state,
      pincode: dto.shipping_address.postal_code,
      paymentMode: dto.payment_mode,
      codAmount: dto.cod_amount,
    });

    await withTransaction(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO orders (
           seller_id, seller_order_id, status, payment_mode,
           consignee_name, consignee_phone, consignee_email,
           consignee_address1, consignee_address2, consignee_city, consignee_state, consignee_pincode,
           warehouse_id, dead_weight_kg, billed_weight_kg,
           declared_value, num_pieces, item_description,
           courier_id, auto_allocated, base_freight, cod_charge, margin_applied, total_freight, cod_amount,
           fraud_score, fraud_flags
         ) VALUES (
           $1,$2,'unprocessed',$3,
           $4,$5,$6,
           $7,$8,$9,$10,$11,
           $12,$13,$14,
           $15,$16,$17,
           null,false,0,0,0,0,$18,
           $19,$20
         ) RETURNING id`,
        [
          sellerId,
          reference,
          dto.payment_mode,
          dto.customer.name,
          dto.customer.phone,
          dto.customer.email || null,
          dto.shipping_address.address_line_1,
          dto.shipping_address.address_line_2 || null,
          dto.shipping_address.city,
          dto.shipping_address.state,
          dto.shipping_address.postal_code,
          dto.warehouse_id || null,
          deadWeightKg,
          billedWeight,
          dto.declared_value,
          dto.num_pieces ?? 1,
          dto.notes || null,
          dto.cod_amount,
          fraud.score,
          JSON.stringify(fraud.flags),
        ],
      );

      // Line items (when the file carries them)
      if (dto.items?.length) {
        for (const item of dto.items) {
          await client.query(
            `INSERT INTO order_items (order_id, name, quantity, unit_price) VALUES ($1,$2,$3,0)`,
            [inserted.rows[0].id, item.name.substring(0, 500), item.quantity],
          );
        }
      }
    });

    return { index, success: true };
  } catch (err: any) {
    return { index, success: false, error: err.message || 'Unknown error' };
  }
}

/** Core job processor — works through all orders in the job in strict order. */
async function processJob(job: BulkUploadJobRow): Promise<void> {
  const { id: jobId, seller_id: sellerId, payload: orders, on_duplicate: onDuplicate } = job;

  console.log(`[bulk-upload-worker] Starting job ${jobId} — ${orders.length} orders for seller ${sellerId}`);

  // Pre-load existing references for this seller once (batch query, not per-order)
  const references = (orders as any[])
    .map((o: any) => o.order_reference)
    .filter(Boolean) as string[];

  let alreadyOnFile = new Set<string>();
  if (references.length > 0) {
    const rows = await query<{ seller_order_id: string }>(
      `SELECT DISTINCT seller_order_id FROM orders
       WHERE seller_id = $1 AND seller_order_id = ANY($2::text[])`,
      [sellerId, references],
    );
    alreadyOnFile = new Set(rows.map((r) => r.seller_order_id));
  }

  // Validate warehouse ownership once per unique warehouse in the batch
  const uniqueWarehouseIds = [
    ...new Set(
      (orders as any[]).map((o: any) => o.warehouse_id).filter(Boolean) as string[],
    ),
  ];
  for (const wId of uniqueWarehouseIds) {
    const own = await queryOne<{ id: string }>(
      `SELECT id FROM warehouses WHERE id = $1 AND seller_id = $2`,
      [wId, sellerId],
    );
    if (!own) {
      await markJobFailed(jobId, `Pickup warehouse ${wId} not found or does not belong to this account`);
      return;
    }
  }

  const seenInBatch = new Set<string>();

  for (let i = 0; i < orders.length; i++) {
    const result = await processOneOrder(
      sellerId,
      orders[i],
      i,
      alreadyOnFile,
      seenInBatch,
      onDuplicate,
    );

    const successDelta = result.success ? 1 : 0;
    const skipDelta    = result.duplicate ? 1 : 0;
    const failDelta    = !result.success && !result.duplicate ? 1 : 0;

    await recordOrderResult(jobId, result, { successDelta, skipDelta, failDelta });

    // Small yield — prevents the worker from starving the DB connection pool.
    // 10ms × 5,000 orders = 50 seconds minimum spread for a max-size batch.
    await new Promise((r) => setTimeout(r, 10));
  }

  await markJobDone(jobId);
  console.log(
    `[bulk-upload-worker] Job ${jobId} done — ` +
      `${job.total} total, processed via queue in strict order`,
  );
}

let workerRunning = false;

/**
 * The main worker loop.
 *
 * Tries to claim a job; if none is available, waits IDLE_POLL_MS and
 * tries again. This loop never terminates — it is meant to run for the
 * lifetime of the server process.
 */
async function workerLoop(): Promise<void> {
  while (true) {
    try {
      const job = await claimNextJob();
      if (!job) {
        // Queue empty — idle wait then retry
        await new Promise((r) => setTimeout(r, IDLE_POLL_MS));
        continue;
      }

      await processJob(job);
    } catch (err: any) {
      // Unexpected error in the loop itself — log and keep running.
      console.error('[bulk-upload-worker] Unexpected error in worker loop:', err.message || err);
      await new Promise((r) => setTimeout(r, IDLE_POLL_MS));
    }
  }
}

/**
 * Start the background worker. Call once at server boot.
 *
 * - Recovers any jobs that got stuck in 'processing' (e.g. from a previous
 *   server crash) before entering the main loop.
 * - Guard prevents double-starting if called twice.
 */
export function startBulkUploadWorker(): void {
  if (workerRunning) {
    console.warn('[bulk-upload-worker] Already running — ignoring duplicate start call');
    return;
  }
  workerRunning = true;

  // Fire-and-forget — intentionally not awaited. The loop runs indefinitely.
  setImmediate(async () => {
    // Recover any jobs orphaned by a previous crash before processing new ones
    try {
      const requeued = await requeueStuckJobs();
      if (requeued > 0) {
        console.log(`[bulk-upload-worker] Re-queued ${requeued} stuck job(s) from previous crash`);
      }
    } catch (err: any) {
      console.error('[bulk-upload-worker] Failed to requeue stuck jobs:', err.message);
    }

    console.log('[bulk-upload-worker] 🚀 Worker started — polling for bulk upload jobs');
    await workerLoop();
  });
}
