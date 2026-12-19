-- Migration 0067: Gmail OAuth connection + captured bank/card email events.
--
-- The OAuth refresh token lives in Supabase Vault (never in a row the app can
-- read). Captured email is stored as REDACTED plain text only: an OTP email is
-- dropped entirely by the gmail-sync function before any insert.

CREATE TABLE IF NOT EXISTS email_connections (
  user_id         TEXT PRIMARY KEY,
  provider        TEXT NOT NULL DEFAULT 'gmail',
  vault_secret_id UUID,
  status          TEXT NOT NULL DEFAULT 'connected',
  connected_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_sync_at    TIMESTAMPTZ,
  last_error      TEXT
);

-- One-shot OAuth state values (CSRF protection for the callback).
CREATE TABLE IF NOT EXISTS email_oauth_states (
  state      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS email_capture (
  -- Gmail message id: re-fetching the same message is idempotent.
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  sender      TEXT,
  subject     TEXT,
  -- Redacted plain text. Never an OTP mail, never links or HTML.
  body        TEXT,
  received_at TIMESTAMPTZ,
  status      TEXT NOT NULL DEFAULT 'pending', -- pending | consumed | ignored
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_capture_user_status ON email_capture(user_id, status);

ALTER TABLE email_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_oauth_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_capture ENABLE ROW LEVEL SECURITY;

-- The app may read its connection status and its captured rows. Writes (and
-- the state rows) go through the service role in the edge functions.
DROP POLICY IF EXISTS "User reads own email connection" ON email_connections;
CREATE POLICY "User reads own email connection" ON email_connections
  FOR SELECT USING (user_id = auth.uid()::text);

DROP POLICY IF EXISTS "User reads own email capture" ON email_capture;
CREATE POLICY "User reads own email capture" ON email_capture
  FOR SELECT USING (user_id = auth.uid()::text);

DROP POLICY IF EXISTS "User updates own email capture" ON email_capture;
CREATE POLICY "User updates own email capture" ON email_capture
  FOR UPDATE USING (user_id = auth.uid()::text) WITH CHECK (user_id = auth.uid()::text);

-- ── Vault wrappers (service role only) ────────────────────────────────────
-- PostgREST can only call functions in the public schema; these wrap Vault so
-- the edge functions can store/read/forget the refresh token while the app
-- (anon/authenticated) can never execute them.
CREATE OR REPLACE FUNCTION public.store_gmail_token(p_user_id TEXT, p_token TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT vault_secret_id INTO v_id FROM public.email_connections WHERE user_id = p_user_id;
  IF v_id IS NOT NULL THEN
    PERFORM vault.update_secret(v_id, p_token);
  ELSE
    v_id := vault.create_secret(p_token, 'gmail_refresh_' || p_user_id, 'Gmail OAuth refresh token');
  END IF;
  INSERT INTO public.email_connections (user_id, vault_secret_id, status, connected_at)
  VALUES (p_user_id, v_id, 'connected', now())
  ON CONFLICT (user_id) DO UPDATE
    SET vault_secret_id = EXCLUDED.vault_secret_id,
        status = 'connected',
        connected_at = now(),
        last_error = NULL;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.store_gmail_token(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_gmail_token(TEXT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.read_gmail_token(p_user_id TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets
  WHERE id = (SELECT vault_secret_id FROM public.email_connections WHERE user_id = p_user_id);
$$;
REVOKE ALL ON FUNCTION public.read_gmail_token(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_gmail_token(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.forget_gmail_token(p_user_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT vault_secret_id INTO v_id FROM public.email_connections WHERE user_id = p_user_id;
  IF v_id IS NOT NULL THEN
    DELETE FROM vault.secrets WHERE id = v_id;
  END IF;
  UPDATE public.email_connections
    SET vault_secret_id = NULL, status = 'disconnected'
    WHERE user_id = p_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.forget_gmail_token(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.forget_gmail_token(TEXT) TO service_role;
