import { pool } from './apps/api/src/db/pool';

async function migrate() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS admin_impersonation_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        admin_user_id UUID NOT NULL,
        seller_id UUID NOT NULL,
        method VARCHAR(10) NOT NULL,
        endpoint VARCHAR(255) NOT NULL,
        module VARCHAR(50) NOT NULL,
        details JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log("Table 'admin_impersonation_events' created successfully.");
  } catch (err) {
    console.error("Migration failed:", err);
  } finally {
    process.exit(0);
  }
}

migrate();
