import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://mozo_admin:Mozopost%400076@127.0.0.1:5432/mozopost'
});

async function run() {
  console.log("Migrating Payment Cycles table...");
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS payment_cycles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(50) UNIQUE NOT NULL,
        display_name VARCHAR(100) NOT NULL,
        charge_pct NUMERIC(5,2) DEFAULT 0.00,
        settlement_days INTEGER NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    console.log("Table created.");

    const cycles = [
      { name: 'D1', display_name: 'D+1 (Next Day)', days: 1, charge: 0.00 },
      { name: 'D2', display_name: 'D+2', days: 2, charge: 0.00 },
      { name: 'D3', display_name: 'D+3', days: 3, charge: 0.00 },
      { name: 'D4', display_name: 'D+4', days: 4, charge: 0.00 },
      { name: 'D5', display_name: 'D+5', days: 5, charge: 0.00 },
      { name: 'D6', display_name: 'D+6', days: 6, charge: 0.00 },
      { name: 'D7', display_name: 'D+7', days: 7, charge: 0.00 },
      { name: 'weekly', display_name: 'Weekly', days: 7, charge: 0.00 },
    ];

    for (const c of cycles) {
      await client.query(`
        INSERT INTO payment_cycles (name, display_name, settlement_days, charge_pct)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (name) DO NOTHING
      `, [c.name, c.display_name, c.days, c.charge]);
    }
    console.log("Default cycles seeded.");

  } catch (err) {
    console.error("Migration failed:", err);
  } finally {
    client.release();
    pool.end();
  }
}

run();
