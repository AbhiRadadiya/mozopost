-- Migration: Remove is_mock from couriers table
-- Created at: 2026-07-30
-- Description: Couriers are now live by default, removing the mock concept.

ALTER TABLE couriers DROP COLUMN IF EXISTS is_mock;
