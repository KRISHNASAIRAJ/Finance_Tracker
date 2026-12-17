/**
 * gmail-disconnect Edge Function
 *
 * Revokes the Gmail grant at Google and forgets the Vault token, so a
 * disconnected account can never be read again.
 *
 * Deploy: supabase functions deploy gmail-disconnect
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
    const { data: token } = await admin.rpc("read_gmail_token", { p_user_id: user.id });
    if (token) {
      try {
        await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token as string)}`, {
          method: "POST",
        });
      } catch (e) {
        console.warn("gmail revoke failed (token is forgotten anyway):", (e as Error).message);
      }
    }
    await admin.rpc("forget_gmail_token", { p_user_id: user.id });
    return jsonResponse({ ok: true }, 200, cors);
  } catch (e) {
    console.warn("gmail-disconnect failed:", (e as Error).message);
    return jsonResponse({ error: "Could not disconnect" }, 500, cors);
  }
});
