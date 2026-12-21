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
import { GMAIL_API, jsonResponse, refreshAccessToken } from "../_shared/gmail.ts";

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
    // google_email arrives with migration 0073: fall back to the old columns
    // when it has not been applied yet, so status never fails.
    const readConnection = (columns: string) =>
      admin.from("email_connections").select(columns).eq("user_id", user.id).maybeSingle();
    const full = await readConnection(
      "status, connected_at, last_sync_at, last_error, google_email",
    );
    const row = full.error
      ? (await readConnection("status, connected_at, last_sync_at, last_error")).data
      : full.data;
    const googleEmailRow = full.error
      ? null
      : ((full.data as { google_email?: string | null } | null)?.google_email ?? null);
    let googleEmail = googleEmailRow;

    // "Connected" only when the OAuth token really exists: a stale row must
    // never show a connected Gmail that cannot sync.
    const { data: token } = await admin.rpc("read_gmail_token", { p_user_id: user.id });

    // A connection made before 0073 has no stored address: read it once from
    // the Gmail profile and remember it, so the app can show which account.
    if (row?.status === "connected" && token && !googleEmail) {
      try {
        const access = await refreshAccessToken(token as string);
        if (access) {
          const profileResp = await fetch(`${GMAIL_API}/profile`, {
            headers: { Authorization: `Bearer ${access}` },
          });
          if (profileResp.ok) {
            const profile = await profileResp.json();
            if (profile.emailAddress) {
              googleEmail = profile.emailAddress as string;
              await admin
                .from("email_connections")
                .update({ google_email: googleEmail })
                .eq("user_id", user.id);
            }
          }
        }
      } catch {
        /* best-effort: the card simply shows "Connected" without the address */
      }
    }

    return jsonResponse(
      {
        connected: row?.status === "connected" && !!token,
        status: row?.status ?? "disconnected",
        connectedAt: row?.connected_at ?? null,
        lastSyncAt: row?.last_sync_at ?? null,
        lastError: row?.last_error ?? null,
        googleEmail,
      },
      200,
      cors,
    );
  } catch (e) {
    console.warn("gmail-status failed:", (e as Error).message);
    return jsonResponse({ error: "Status unavailable" }, 500, cors);
  }
});
