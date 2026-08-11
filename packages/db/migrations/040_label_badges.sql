-- ════════════════════════════════════════════════════════════
-- 040 — Label badges (up to four)
--
-- The Labels screen has always offered "up to 4 certification badges", but only
-- one slot was ever wired up: `label_settings.label_image_url` held a single
-- image and the other three boxes were decoration — no file input, no handler.
--
-- A list replaces the single column. `label_image_url` is kept and backfilled
-- into the first slot so nothing a seller already uploaded is lost, and so a
-- rollback has something to fall back on.
--
-- Idempotent — safe to re-run.
-- ════════════════════════════════════════════════════════════

ALTER TABLE label_settings
  ADD COLUMN IF NOT EXISTS badge_urls JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Whatever was in the single slot becomes badge #1, but only where the list is
-- still empty — re-running must not duplicate it on top of real badges.
UPDATE label_settings
   SET badge_urls = jsonb_build_array(label_image_url)
 WHERE label_image_url IS NOT NULL
   AND label_image_url <> ''
   AND badge_urls = '[]'::jsonb;

-- Four is the product limit, and the column should say so rather than leaving it
-- to whichever screen happens to be writing.
ALTER TABLE label_settings DROP CONSTRAINT IF EXISTS label_settings_badge_urls_check;
ALTER TABLE label_settings ADD  CONSTRAINT label_settings_badge_urls_check
  CHECK (jsonb_typeof(badge_urls) = 'array' AND jsonb_array_length(badge_urls) <= 4);
