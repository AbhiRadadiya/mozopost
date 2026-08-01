-- ════════════════════════════════════════════════════════════
-- 029 — Courier access only for couriers that actually have rates
--
-- A courier can only be given to a seller once Super Admin has published BOTH
-- tiers for it:
--
--   base_rates    →  the floor (never sell below this)
--   global_rates  →  the default sell price / prefill
--
-- Registration grants every active courier by default
-- (`auth/routes.ts` → INSERT ... SELECT id FROM couriers WHERE status='active'),
-- so sellers ended up holding access to couriers that have no price at all —
-- e.g. Shadowfax, which has zero base and zero global slabs. Booking with one
-- of those cannot be priced, so it either fails at rate lookup or, worse, the
-- KYC modal let a sales exec type an arbitrary price with no floor to check
-- against (the old `if (!baseSlabs.length) continue;` skipped validation).
--
-- This turns those access rows off. It does not delete them: the moment Super
-- Admin publishes the missing rates, an admin can switch the courier back on
-- from KYC → Courier Access & Seller Rate.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

UPDATE merchant_courier_access mca
   SET is_enabled = false
 WHERE mca.is_enabled = true
   AND (
     NOT EXISTS (
       SELECT 1 FROM base_rates b
        WHERE b.courier_id = mca.courier_id AND b.is_active = true
     )
     OR NOT EXISTS (
       SELECT 1 FROM global_rates g
        WHERE g.courier_id = mca.courier_id AND g.is_active = true
     )
   );

-- Priority is the seller's drag-and-drop order and must start at 1 with no
-- gaps. Registration seeded it from `couriers.priority` (values like 50/68/75/90)
-- and the old default was a flat 50, which left several sellers with every
-- courier tied — allocation then fell back to "cheapest" for every shipment
-- instead of honouring an order. Renumber the enabled rows per seller.
WITH ranked AS (
  SELECT mca.id,
         ROW_NUMBER() OVER (
           PARTITION BY mca.seller_id
           ORDER BY mca.priority ASC, c.name ASC
         ) AS new_priority
    FROM merchant_courier_access mca
    JOIN couriers c ON c.id = mca.courier_id
   WHERE mca.is_enabled = true
)
UPDATE merchant_courier_access mca
   SET priority = ranked.new_priority
  FROM ranked
 WHERE ranked.id = mca.id
   AND mca.priority <> ranked.new_priority;
