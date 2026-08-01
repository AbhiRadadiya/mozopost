-- `auto_recover_cod` used to be added here too. It was dropped in migration 030
-- because nothing ever read it — see that file for the reasoning. Adding it here
-- again would only have it dropped a few migrations later on a fresh install.
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS credit_limit DECIMAL(10,2) DEFAULT 0;
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS sales_manager_id UUID REFERENCES users(id);
