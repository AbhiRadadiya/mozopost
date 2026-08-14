/**
 * Bulk Upload Job Queue
 *
 * Uses PostgreSQL as a reliable FIFO queue via the
 * `SELECT FOR UPDATE SKIP LOCKED` pattern — the same approach used by
 * Sidekiq (PostgreSQL mode), Que, and GoodJob in the Ruby ecosystem, and
 * recommended by the PostgreSQL team for background job queues without
 * extra infrastructure.
 *
 * Why not Redis?
 *   Redis is not available in this deployment. PG SKIP LOCKED gives the
 *   same FIFO guarantee with zero extra processes, and because the jobs
 *   table already carries the payload and progress, there is no
 *   impedance mismatch between the queue and the state store.
 *
 * How it works:
 *   1. `enqueueJob`  — INSERT a row with status='queued'.
 *   2. `claimNextJob` — SELECT the oldest queued row FOR UPDATE SKIP LOCKED,
 *      flip it to 'processing', return it. If two workers run in parallel
 *      (PM2 cluster) they each claim a different row, never the same one.
 *   3. The worker owns the job until it marks it 'done' or 'failed'.
 */

import { pool } from '../db/pool';
import { v4 as uuidv4 } from 'uuid';

export interface BulkUploadJobRow {
  id: string;
  seller_id: string;
  status: 'queued' | 'processing' | 'done' | 'failed';
  total: number;
  processed: number;
  success_count: number;
  skip_count: number;
  fail_count: number;
  on_duplicate: 'skip' | 'allow';
  payload: any[];
  results: any[];
  error: string | null;
  worker_id: string | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
}

/** A unique ID for this process instance — shows in the worker_id column. */
const WORKER_ID = `${process.pid}-${uuidv4().substring(0, 8)}`;

/**
 * Create a new bulk-upload job record and return its id.
 *
 * `payload` is the fully-validated order array (already Zod-parsed).
 * Storing it here means the worker never needs the original HTTP request.
 */
export async function enqueueJob(
  sellerId: string,
  orders: any[],
  onDuplicate: 'skip' | 'allow',
): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO bulk_upload_jobs
       (seller_id, status, total, on_duplicate, payload, results)
     VALUES ($1, 'queued', $2, $3, $4::jsonb, '[]'::jsonb)
     RETURNING id`,
    [sellerId, orders.length, onDuplicate, JSON.stringify(orders)],
  );
  return res.rows[0].id;
}

/**
 * Atomically claim the next queued job.
 *
 * Uses SKIP LOCKED so concurrent workers never block each other waiting
 * for the same row. Returns null when the queue is empty.
 */
export async function claimNextJob(): Promise<BulkUploadJobRow | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const res = await client.query<BulkUploadJobRow>(
      `SELECT * FROM bulk_upload_jobs
       WHERE  status = 'queued'
       ORDER  BY created_at ASC
       LIMIT  1
       FOR UPDATE SKIP LOCKED`,
    );

    if (!res.rows.length) {
      await client.query('ROLLBACK');
      return null;
    }

    const job = res.rows[0];

    await client.query(
      `UPDATE bulk_upload_jobs
       SET    status     = 'processing',
              worker_id  = $1,
              started_at = NOW(),
              updated_at = NOW()
       WHERE  id = $2`,
      [WORKER_ID, job.id],
    );

    await client.query('COMMIT');
    return { ...job, status: 'processing', worker_id: WORKER_ID };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Update progress after each individual order is processed.
 * The results array is appended — never fully rewritten — for efficiency.
 */
export async function recordOrderResult(
  jobId: string,
  result: { index: number; success: boolean; error?: string; duplicate?: boolean },
  counters: { successDelta: number; skipDelta: number; failDelta: number },
): Promise<void> {
  await pool.query(
    `UPDATE bulk_upload_jobs
     SET processed     = processed + 1,
         success_count = success_count + $1,
         skip_count    = skip_count    + $2,
         fail_count    = fail_count    + $3,
         results       = results || $4::jsonb,
         updated_at    = NOW()
     WHERE id = $5`,
    [
      counters.successDelta,
      counters.skipDelta,
      counters.failDelta,
      JSON.stringify([result]),
      jobId,
    ],
  );
}

/** Mark the job as successfully completed and clear the heavy payload. */
export async function markJobDone(jobId: string): Promise<void> {
  await pool.query(
    `UPDATE bulk_upload_jobs
     SET status    = 'done',
         payload   = '[]'::jsonb,
         updated_at = NOW()
     WHERE id = $1`,
    [jobId],
  );
}

/** Mark the job as failed with a top-level error message. */
export async function markJobFailed(jobId: string, error: string): Promise<void> {
  await pool.query(
    `UPDATE bulk_upload_jobs
     SET status     = 'failed',
         error      = $1,
         payload    = '[]'::jsonb,
         updated_at = NOW()
     WHERE id = $2`,
    [error.substring(0, 2000), jobId],
  );
}

/**
 * Recover jobs that were claimed by a worker that crashed mid-flight.
 *
 * A job stays in 'processing' forever if the server dies between claim and
 * completion. Re-queuing after a generous timeout (15 min) lets the next
 * worker retry them automatically.
 */
export async function requeueStuckJobs(): Promise<number> {
  const res = await pool.query(
    `UPDATE bulk_upload_jobs
     SET    status     = 'queued',
            worker_id  = NULL,
            started_at = NULL,
            updated_at = NOW()
     WHERE  status     = 'processing'
     AND    started_at < NOW() - INTERVAL '15 minutes'
     RETURNING id`,
  );
  return res.rowCount ?? 0;
}
