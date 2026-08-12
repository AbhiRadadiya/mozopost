-- ════════════════════════════════════════════════════════════
-- LABEL SETTINGS — rebuilt around eleven real templates
-- ════════════════════════════════════════════════════════════
--
-- The old screen offered seven templates, a per-courier override, a
-- drag-and-drop "Design Studio" and four uploadable badge images. Most of it
-- never reached the printed label: only three of the seven templates existed in
-- the PDF generator, the courier override was beaten by a hardcoded map, and
-- the Design Studio was never persisted at all.
--
-- The replacement is one template choice, one paper size, and a handful of
-- switches that each control a block the templates actually draw. Every
-- template is implemented for both the on-screen preview and the PDF, so what a
-- seller picks is what comes out of the printer.
--
-- Safe to re-run.

-- ── Per-courier templates: gone ──────────────────────────────
-- Sellers now choose one template for every shipment. This table only ever fed
-- an override that the generator ignored in favour of a hardcoded map, so
-- nothing readable is lost with it.
DROP TABLE IF EXISTS label_courier_templates;

-- ── Uploaded badges: gone ────────────────────────────────────
-- Badges are drawn by the templates themselves now (vector icons, printed
-- crisply at any size) rather than uploaded as images. The stored files are
-- left in object storage for the cleanup job; only the references go here.
ALTER TABLE label_settings DROP CONSTRAINT IF EXISTS label_settings_badge_urls_check;
ALTER TABLE label_settings
  DROP COLUMN IF EXISTS badge_urls,
  DROP COLUMN IF EXISTS label_image_url,
  DROP COLUMN IF EXISTS logo_url;

-- ── Switches that never did anything: gone ───────────────────
-- `show_logo` backed a checkbox captioned "Display Customer's Mobile Number"
-- and was read by nothing; `show_gst` backed "Include Customer Invoice", which
-- is not a feature the generator has. Both are dropped rather than wired up,
-- because the captions above them described entirely different behaviour from
-- the columns beneath.
ALTER TABLE label_settings
  DROP COLUMN IF EXISTS show_logo,
  DROP COLUMN IF EXISTS show_gst;

-- ── Paper size ───────────────────────────────────────────────
-- Replaces `label_size`, which the screen wrote as 'A4'/'4X6' — neither of
-- which the API accepted, so saving the format silently failed and took every
-- other setting on the page down with it.
--
-- The value drives the actual PDF page size, and decides which templates are
-- offered: a template is drawn for exactly one paper.
ALTER TABLE label_settings
  ADD COLUMN IF NOT EXISTS label_format VARCHAR(10) NOT NULL DEFAULT '4x6';

UPDATE label_settings SET label_format = '4x6' WHERE label_format NOT IN ('A4', '4x6', '4x4');

ALTER TABLE label_settings DROP CONSTRAINT IF EXISTS label_settings_format_check;
ALTER TABLE label_settings ADD CONSTRAINT label_settings_format_check
  CHECK (label_format IN ('A4', '4x6', '4x4'));

ALTER TABLE label_settings DROP COLUMN IF EXISTS label_size;

-- How many labels share one A4 sheet. Only meaningful for the A4 template.
ALTER TABLE label_settings
  ADD COLUMN IF NOT EXISTS a4_per_sheet INT NOT NULL DEFAULT 2;

UPDATE label_settings SET a4_per_sheet = 2 WHERE a4_per_sheet NOT IN (2, 4);

ALTER TABLE label_settings DROP CONSTRAINT IF EXISTS label_settings_a4_per_sheet_check;
ALTER TABLE label_settings ADD CONSTRAINT label_settings_a4_per_sheet_check
  CHECK (a4_per_sheet IN (2, 4));

-- ── Block switches ───────────────────────────────────────────
-- One per optional block in the templates, and every one is read by the
-- generator: switching it off removes that block from the printed label. That
-- was the whole problem with the old set — three of six checkboxes changed
-- nothing, and the other three changed something different from what they said.
--
-- `hide_product_name` is stored the way its checkbox reads rather than
-- inverted, so what a seller ticks and what the column says agree.
ALTER TABLE label_settings
  ADD COLUMN IF NOT EXISTS show_order_value      BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_customer_address BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS hide_product_name     BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_qr               BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_routing          BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_badges           BOOLEAN NOT NULL DEFAULT true;

-- `show_mobile` and `show_return_addr` survive — they are the two old switches
-- the generator genuinely honoured. `show_brand_name` decides whether the
-- custom brand name is used in place of the registered business name.
ALTER TABLE label_settings ALTER COLUMN show_mobile      SET DEFAULT true;
ALTER TABLE label_settings ALTER COLUMN show_return_addr SET DEFAULT true;
ALTER TABLE label_settings ALTER COLUMN show_brand_name  SET DEFAULT true;

UPDATE label_settings SET show_mobile      = true WHERE show_mobile      IS NULL;
UPDATE label_settings SET show_return_addr = true WHERE show_return_addr IS NULL;
UPDATE label_settings SET show_brand_name  = true WHERE show_brand_name  IS NULL;

-- ── Template range ───────────────────────────────────────────
-- Eleven templates, numbered as they appear on the settings screen. Existing
-- rows hold 1–7 from the old set, which no longer mean the same thing, so every
-- seller starts again on template 1.
UPDATE label_settings SET template_id = 1;

ALTER TABLE label_settings ALTER COLUMN template_id SET DEFAULT 1;
ALTER TABLE label_settings ALTER COLUMN template_id SET NOT NULL;

ALTER TABLE label_settings DROP CONSTRAINT IF EXISTS label_settings_template_check;
ALTER TABLE label_settings ADD CONSTRAINT label_settings_template_check
  CHECK (template_id BETWEEN 1 AND 11);
