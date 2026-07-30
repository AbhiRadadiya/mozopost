#!/usr/bin/env node
/**
 * Applies all SQL files in packages/db/migrations/ in filename order.
 * Usage: npm run db:migrate
 *
 * Tracks applied migrations in a `schema_migrations` table so re-running is
 * safe — only unapplied files are executed.  Each migration runs inside its
 * own transaction; a failure rolls back that file and stops the runner.
 */
const fs   = require('fs');
const path = require('path');
const { Client } = require('pg');

function loadEnv(envPath) {
  if (!fs.existsSync(envPath)) return {};
  const env = {};
  fs.readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const idx = trimmed.indexOf('=');
    if (idx === -1) return;
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    env[trimmed.slice(0, idx).trim()] = val;
  });
  return env;
}

async function main() {
  const envPath = path.join(__dirname, '..', '..', 'apps', 'api', '.env');
  const env = { ...loadEnv(envPath), ...process.env };
  const databaseUrl = env.DATABASE_URL;

  if (!databaseUrl || databaseUrl.includes('CHANGE_ME')) {
    console.error('❌ DATABASE_URL not set. Run npm run db:push first.');
    process.exit(1);
  }

  const migrationsDir = path.join(__dirname, 'migrations');
  if (!fs.existsSync(migrationsDir)) {
    console.log('No migrations directory found.');
    return;
  }

  const files = fs.readdirSync(migrationsDir)
    .filter(f => f.endsWith('.sql'))
    .sort();

  if (!files.length) {
    console.log('No migration files found.');
    return;
  }

  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
      ? false
      : { rejectUnauthorized: false },
  });
  await client.connect();

  // ── Ensure tracking table exists ──────────────────────────────
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // ── Load already-applied migrations ───────────────────────────
  const { rows } = await client.query('SELECT filename FROM schema_migrations');
  const applied = new Set(rows.map(r => r.filename));

  let skipped = 0;
  let ran     = 0;

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`  ⏭  Skipping ${file} (already applied)`);
      skipped++;
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
    console.log(`Applying ${file}...`);

    // Each migration in its own transaction — failure rolls back cleanly.
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (filename) VALUES ($1)',
        [file]
      );
      await client.query('COMMIT');
      console.log(`  ✓ Done`);
      ran++;
    } catch (err) {
      await client.query('ROLLBACK');
      console.error(`\n❌ Migration failed: ${err.message}`);
      console.error(`   File: ${file}`);
      await client.end();
      process.exit(1);
    }
  }

  console.log(`\n✅ ${ran} migration(s) applied, ${skipped} skipped.`);
  await client.end();
}

main().catch(err => {
  console.error('❌ Unexpected error:', err.message);
  process.exit(1);
});

