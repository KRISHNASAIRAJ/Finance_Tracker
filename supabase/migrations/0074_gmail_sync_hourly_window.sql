-- Migration 0074: Gmail bank-mail sync hourly, daytime only.
-- The user asked for a refresh every hour between 6:30 AM and 11:30 PM IST
-- (instead of every 10 minutes around the clock).
--
-- pg_cron schedules in the database timezone (UTC on Supabase), so the IST
-- window 06:30–23:30 is 01:00–18:00 UTC: minute 0 of hours 1..18 runs at
-- 6:30, 7:30 … 23:30 IST. gmail-sync is idempotent (message ids are the row
-- ids) and does nothing when no Gmail account is connected.

DO $$
BEGIN
  PERFORM cron.unschedule('gmail-sync');
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'gmail-sync',
  '0 1-18 * * *',
  $$
  SELECT net.http_post(
    url := 'https://rkmouoglorsnijmemmcd.supabase.co/functions/v1/gmail-sync',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  $$
);
