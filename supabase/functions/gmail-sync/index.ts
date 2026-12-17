/**
 * gmail-sync Edge Function
 *
 * Pulls recent bank/card mail from the connected Gmail account and queues it
 * for the app's review inbox. Runs from pg_cron every few minutes (or on
 * demand, service role).
 *
 * Privacy rules (mirrors the SMS pipeline):
 *  - only mail under the bank label is fetched (GMAIL_LABEL, default
 *    "meridian"): create the label + a Gmail filter for your bank senders,
 *  - OTP / verification mail is recognized FIRST and dropped entirely: it is
 *    never stored, logged, or pushed,
 *  - everything else is stored as redacted plain text (no HTML, no links,
 *    card number reduced to the last four),
 *  - the refresh token is read from Vault inside the function only.
 *
 * Deploy: supabase functions deploy gmail-sync --no-verify-jwt
 * Cron:   SELECT cron.schedule('gmail-sync', '*​/10 * * * *',
 *           $$SELECT net.http_post('https://<ref>.supabase.co/functions/v1/gmail-sync', '{}')$$);
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { safeEmailText } from "../_shared/emailText.ts";
import { GMAIL_API, refreshAccessToken, sendExpoPush } from "../_shared/gmail.ts";

interface GmailPart {
  mimeType?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: { data?: string };
  parts?: GmailPart[];
}

function header(payload: GmailPart | undefined, name: string): string {
  const found = payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase());
  return found?.value ?? "";
}

function decodeBase64Url(data: string): string {
  const b64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Collect the plain-text and HTML bodies of every part. */
function collectBodies(part: GmailPart | undefined, acc: { text: string[]; html: string[] }): void {
  if (!part) return;
  const data = part.body?.data;
  if (data) {
    if (part.mimeType === "text/plain") acc.text.push(decodeBase64Url(data));
    else if (part.mimeType === "text/html") acc.html.push(decodeBase64Url(data));
  }
  for (const child of part.parts ?? []) collectBodies(child, acc);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceKey);
  const label = Deno.env.get("GMAIL_LABEL") ?? "meridian";

  let users = 0;
  let inserted = 0;

  const { data: connections } = await admin
    .from("email_connections")
    .select("user_id")
    .eq("status", "connected");

  for (const conn of connections ?? []) {
    const userId = conn.user_id as string;
    const { data: refreshToken } = await admin.rpc("read_gmail_token", { p_user_id: userId });
    if (!refreshToken) continue;
    const access = await refreshAccessToken(refreshToken as string);
    if (!access) {
      await admin.from("email_connections").update({ last_error: "token refresh failed" }).eq("user_id", userId);
      continue;
    }

    const q = encodeURIComponent(`label:${label} newer_than:2d`);
    const listResp = await fetch(`${GMAIL_API}/messages?q=${q}&maxResults=20`, {
      headers: { Authorization: `Bearer ${access}` },
    });
    if (!listResp.ok) {
      console.warn("gmail list failed:", listResp.status);
      await admin.from("email_connections").update({ last_error: `gmail list ${listResp.status}` }).eq("user_id", userId);
      continue;
    }
    const list = await listResp.json();
    const ids: string[] = (list.messages ?? []).map((m: { id: string }) => m.id);
    if (ids.length > 0) {
      const { data: known } = await admin.from("email_capture").select("id").in("id", ids);
      const knownIds = new Set((known ?? []).map((r) => r.id as string));

      for (const id of ids) {
        if (knownIds.has(id)) continue;
        const msgResp = await fetch(`${GMAIL_API}/messages/${id}?format=full`, {
          headers: { Authorization: `Bearer ${access}` },
        });
        if (!msgResp.ok) continue;
        const msg = await msgResp.json();
        const payload = msg.payload as GmailPart | undefined;

        const acc = { text: [] as string[], html: [] as string[] };
        collectBodies(payload, acc);
        const content = acc.html.length > 0 ? acc.html.join("\n") : acc.text.join("\n");
        // OTP mail → null → nothing is stored, logged or pushed.
        const safe = safeEmailText(header(payload, "subject"), content);
        if (!safe) continue;

        const receivedAt = msg.internalDate
          ? new Date(Number(msg.internalDate)).toISOString()
          : new Date().toISOString();
        const { error } = await admin.from("email_capture").insert({
          id,
          user_id: userId,
          sender: header(payload, "from").slice(0, 200),
          subject: safe.subject,
          body: safe.text,
          received_at: receivedAt,
        });
        if (error) {
          console.warn("email_capture insert failed:", error.message);
          continue;
        }
        inserted++;

        const { data: tokens } = await admin.from("device_tokens").select("token").eq("user_id", userId);
        await sendExpoPush(
          (tokens ?? []).map((t) => t.token as string),
          "Email transaction detected",
          safe.text.slice(0, 120),
          { screen: "CardSmsInbox", entryId: id },
        );
      }
    }

    await admin
      .from("email_connections")
      .update({ last_sync_at: new Date().toISOString(), last_error: null })
      .eq("user_id", userId);
    users++;
  }

  return new Response(JSON.stringify({ ok: true, users, inserted }), {
    headers: { "Content-Type": "application/json" },
  });
});
