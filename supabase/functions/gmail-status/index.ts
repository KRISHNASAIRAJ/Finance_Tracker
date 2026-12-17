/**
 * gmail-status Edge Function
 *
 * Returns whether Gmail is connected for the signed-in user (the app polls
 * this after the browser consent round-trip) plus the last sync state.
 *
 * Deploy: supabase functions deploy gmail-status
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
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return jsonResponse({ error: "Unauthorized" }, 401, cors);

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: row } = await admin
      .from("email_connections")
      .select("status, connected_at, last_sync_at, last_error")
      .eq("user_id", user.id)
      .maybeSingle();

    return jsonResponse(
      {
        connected: row?.status === "connected",
        status: row?.status ?? "disconnected",
        connectedAt: row?.connected_at ?? null,
        lastSyncAt: row?.last_sync_at ?? null,
        lastError: row?.last_error ?? null,
      },
      200,
      cors,
    );
  } catch (e) {
    console.warn("gmail-status failed:", (e as Error).message);
    return jsonResponse({ error: "Status unavailable" }, 500, cors);
  }
});
