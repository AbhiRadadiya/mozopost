-- ════════════════════════════════════════════════════════════
-- RATE SLABS — the per-block charge cannot be zero
-- ════════════════════════════════════════════════════════════
--
-- Anything heavier than a courier's heaviest configured slab is priced as that
-- slab plus `addl_rate` for each additional half kilogram. With `addl_rate` at
-- zero the overweight portion is carried for nothing: a 5.4 kg parcel bills at
-- the 2.5 kg price, on every shipment, and no report shows a problem because
-- the freight figure looks like a perfectly ordinary rate.
--
-- Both API schemas now refuse a zero, but a column that only the application
-- guards is a column that eventually holds the value anyway — through a script,
-- a fixture, or a route added later. The constraint is the guarantee.
--
-- Every existing row already carries a positive rate, so nothing is rewritten.
-- Safe to re-run.

ALTER TABLE seller_rates DROP CONSTRAINT IF EXISTS seller_rates_addl_rate_positive;
ALTER TABLE seller_rates ADD  CONSTRAINT seller_rates_addl_rate_positive
  CHECK (addl_rate IS NOT NULL AND addl_rate > 0);

ALTER TABLE base_rates DROP CONSTRAINT IF EXISTS base_rates_addl_rate_positive;
ALTER TABLE base_rates ADD  CONSTRAINT base_rates_addl_rate_positive
  CHECK (addl_rate IS NOT NULL AND addl_rate > 0);
