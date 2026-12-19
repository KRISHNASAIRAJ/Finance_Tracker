-- Migration 0072: manual order for buy-list items.
-- Auto-priority is recency (created_at); a long-press arrange stores an
-- explicit position that overrides it.

ALTER TABLE buy_list_items
  ADD COLUMN IF NOT EXISTS position INT;
