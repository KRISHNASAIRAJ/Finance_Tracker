-- Migration 0068: pg_cron job for the Gmail bank-mail sync.
-- Runs every 10 minutes; gmail-sync is idempotent (message ids are the row ids)
-- and does nothing when no Gmail account is connected.

DO $$
BEGIN
  PERFORM cron.unschedule('gmail-sync');
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'gmail-sync',
  '*/10 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://rkmouoglorsnijmemmcd.supabase.co/functions/v1/gmail-sync',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  $$
);
