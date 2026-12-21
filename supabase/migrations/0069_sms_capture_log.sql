-- Migration 0069: redacted SMS capture log (cloud mirror + dedupe ledger).
--
-- Deliberately contains no OTPs, no card/account last-four and no message
-- body: only what is needed to recognise a message and its review status.
-- The app pushes rows through the sync queue and pulls `identity` back to
-- block a second deduction when a message is recovered after a reinstall.

CREATE TABLE IF NOT EXISTS sms_capture_log (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  identity    TEXT NOT NULL,
  sender      TEXT,
  kind        TEXT,
  amount_paise BIGINT,
  merchant    TEXT,
  event_date  TEXT,
  status      TEXT NOT NULL DEFAULT 'pending',
  source      TEXT,
  received_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sms_capture_log_user_status ON sms_capture_log(user_id, status);
CREATE INDEX IF NOT EXISTS idx_sms_capture_log_user_identity ON sms_capture_log(user_id, identity);

ALTER TABLE sms_capture_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "User owns sms_capture_log" ON sms_capture_log;
CREATE POLICY "User owns sms_capture_log" ON sms_capture_log
  FOR ALL USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);
