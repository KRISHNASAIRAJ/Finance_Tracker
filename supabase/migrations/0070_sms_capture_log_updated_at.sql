-- Migration 0070: sms_capture_log.updated_at.
-- The sync queue stamps updated_at on every row it writes, so the table needs
-- the column (rows are upserted again whenever an entry's status changes).

ALTER TABLE sms_capture_log
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
