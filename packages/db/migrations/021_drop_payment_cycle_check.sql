-- Migration: Drop payment cycle check constraint
-- Created at: 2026-07-30
-- Description: We check payment cycle at KYC verification time via the API instead of enforcing it on insertion.

ALTER TABLE sellers DROP CONSTRAINT IF EXISTS sellers_payment_cycle_check;
