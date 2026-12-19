-- 0073: remember which Google account a Gmail connection belongs to.
-- The app shows the address instead of an anonymous "Connected", and
-- gmail-status can only report connected when the Vault token exists.

ALTER TABLE public.email_connections
  ADD COLUMN IF NOT EXISTS google_email TEXT;
