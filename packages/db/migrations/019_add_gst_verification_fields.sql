-- Migration: Add GST verification fields to sellers table
-- Created at: 2026-07-30

ALTER TABLE sellers 
ADD COLUMN IF NOT EXISTS gst_verified BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS gst_trade_name VARCHAR(255) DEFAULT '',
ADD COLUMN IF NOT EXISTS gst_constitution VARCHAR(255) DEFAULT '',
ADD COLUMN IF NOT EXISTS gst_status VARCHAR(100) DEFAULT '',
ADD COLUMN IF NOT EXISTS gst_address TEXT DEFAULT '';
