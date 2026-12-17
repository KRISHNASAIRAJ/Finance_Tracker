/**
 * gmail-oauth-callback Edge Function
 *
 * Google redirects here after consent (browser navigation, no Supabase JWT).
 * Validates the one-shot state, exchanges the code for tokens, stores the
 * refresh token in Vault through the service-role RPC, and shows a plain
 * "return to Meridian" page. The app polls gmail-status.
 *
 * Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
 * Deploy: supabase functions deploy gmail-oauth-callback --no-verify-jwt
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { GMAIL_API, GOOGLE_TOKEN_URL, htmlResponse } from "../_shared/gmail.ts";

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const denied = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (denied) return htmlResponse("Gmail was not connected. You can close this tab.");
  if (!code || !state) return htmlResponse("This link is incomplete. Start again from Meridian.");

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) return htmlResponse("Gmail is not configured on the server.");

  try {
    const admin = createClient(supabaseUrl, serviceKey);
    const { data: row } = await admin
      .from("email_oauth_states")
      .select("user_id, expires_at")
      .eq("state", state)
      .maybeSingle();
    // One-shot: the state is burned whatever happens next.
    await admin.from("email_oauth_states").delete().eq("state", state);
    if (!row || new Date(row.expires_at as string).getTime() < Date.now()) {
      return htmlResponse("This connect link expired. Start again from Meridian.");
    }

    const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${supabaseUrl}/functions/v1/gmail-oauth-callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResp.ok) {
      console.warn("gmail code exchange failed:", tokenResp.status);
      return htmlResponse("Google rejected the connection. Try again from Meridian.");
    }
    const tokens = await tokenResp.json();
    if (!tokens.refresh_token) {
      return htmlResponse(
        "Google did not return a refresh token. Remove Meridian from your Google account permissions, then connect again.",
      );
    }

    const { error } = await admin.rpc("store_gmail_token", {
      p_user_id: row.user_id as string,
      p_token: tokens.refresh_token as string,
    });
    if (error) {
      console.warn("gmail token store failed:", error.message);
      return htmlResponse("Could not save the connection. Try again from Meridian.");
    }
    // Remember which Google account this is, so the app can show it instead
    // of an anonymous "Connected".
    try {
      const profileResp = await fetch(`${GMAIL_API}/profile`, {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (profileResp.ok) {
        const profile = await profileResp.json();
        if (profile.emailAddress) {
          await admin
            .from("email_connections")
            .update({ google_email: profile.emailAddress })
            .eq("user_id", row.user_id as string);
        }
      }
    } catch (e) {
      console.warn("gmail profile lookup failed:", (e as Error).message);
    }
    return htmlResponse("Gmail connected. Close this tab and return to Meridian.");
  } catch (e) {
    console.warn("gmail-oauth-callback failed:", (e as Error).message);
    return htmlResponse("Something went wrong. Try again from Meridian.");
  }
});
