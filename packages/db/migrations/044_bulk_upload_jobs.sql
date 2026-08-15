-- ---------------------------------------------------------------------------
-- Bulk Upload Jobs Queue
--
-- This table acts as both the job queue and the progress/result store.
-- The worker uses SELECT FOR UPDATE SKIP LOCKED to safely claim the next
-- queued job without a Redis dependency. Multiple worker instances (e.g.
-- PM2 cluster) can run concurrently — each will claim a different row.
--
-- Why JSONB for payload + results?
--   The payload (validated order rows) lives here for the duration of the
--   job. Once the job is done it can be discarded (the orders are in the
--   orders table). Results grow one row at a time as the worker processes
--   each order, so the frontend can show live per-order progress.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bulk_upload_jobs (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id     UUID        NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,

  -- Lifecycle: queued → processing → done | failed
  status        TEXT        NOT NULL DEFAULT 'queued'
                            CHECK (status IN ('queued','processing','done','failed')),

  -- Counts updated incrementally by the worker
  total         INT         NOT NULL DEFAULT 0,
  processed     INT         NOT NULL DEFAULT 0,
  success_count INT         NOT NULL DEFAULT 0,
  skip_count    INT         NOT NULL DEFAULT 0,
  fail_count    INT         NOT NULL DEFAULT 0,

  on_duplicate  TEXT        NOT NULL DEFAULT 'skip'
                            CHECK (on_duplicate IN ('skip','allow')),

  -- Full validated order payload stored so the worker doesn't need the
  -- original HTTP request. Cleared after the job completes to save space.
  payload       JSONB       NOT NULL DEFAULT '[]',

  -- Per-order results array — worker appends as it goes so the frontend
  -- can poll progress in real time. { index, success, error?, duplicate? }
  results       JSONB       NOT NULL DEFAULT '[]',

  -- Top-level error message if the whole job fails (rare).
  error         TEXT,

  -- Which server instance/process claimed this job. Helps with debugging.
  worker_id     TEXT,

  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- When the worker started processing this job. Used for stuck-job detection.
  started_at    TIMESTAMPTZ
);

-- Seller can look up their own jobs quickly
CREATE INDEX IF NOT EXISTS idx_bulk_upload_jobs_seller
  ON bulk_upload_jobs(seller_id, created_at DESC);

-- Worker polls this index to find the next job to claim
CREATE INDEX IF NOT EXISTS idx_bulk_upload_jobs_queued
  ON bulk_upload_jobs(status, created_at ASC)
  WHERE status = 'queued';
