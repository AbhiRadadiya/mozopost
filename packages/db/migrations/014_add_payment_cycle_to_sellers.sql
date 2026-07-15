DO $$ BEGIN 
    CREATE TYPE payment_cycle AS ENUM ('D1','D2','D3','weekly','custom'); 
EXCEPTION 
    WHEN duplicate_object THEN NULL; 
END $$;

ALTER TABLE sellers ADD COLUMN IF NOT EXISTS payment_cycle payment_cycle DEFAULT 'D2';
