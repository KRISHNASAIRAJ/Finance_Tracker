/**
 * gmail-oauth-start Edge Function
 *
 * The app calls this (Supabase JWT required) before opening the browser. It
 * creates a one-shot `state` row and returns the Google consent URL. The
 * refresh token is exchanged server-side by gmail-oauth-callback and stored
 * in Vault, so it never reaches the device.
 *
 * Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
 * Deploy: supabase functions deploy gmail-oauth-start
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { jsonResponse } from "../_shared/gmail.ts";

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405, cors);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
    if (!clientId) return jsonResponse({ error: "Gmail is not configured" }, 500, cors);

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return jsonResponse({ error: "Unauthorized" }, 401, cors);

    const admin = createClient(supabaseUrl, serviceKey);
    // One-shot state, valid for ten minutes; stale ones are pruned here.
    await admin.from("email_oauth_states").delete().lt("expires_at", new Date().toISOString());
    const state = crypto.randomUUID();
    const { error } = await admin.from("email_oauth_states").insert({
      state,
      user_id: user.id,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    if (error) {
      console.warn("gmail-oauth-start state insert failed:", error.message);
      return jsonResponse({ error: "Could not start Gmail connect" }, 500, cors);
    }

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: `${supabaseUrl}/functions/v1/gmail-oauth-callback`,
      response_type: "code",
      // Read-only, nothing else: no send, no modify, no delete.
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      access_type: "offline",
      // Always return a refresh token, even on a reconnect.
      prompt: "consent",
      state,
    });
    return jsonResponse(
      { url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` },
      200,
      cors,
    );
  } catch (e) {
    console.warn("gmail-oauth-start failed:", (e as Error).message);
    return jsonResponse({ error: "Could not start Gmail connect" }, 500, cors);
  }
});
