/**
 * gmail — shared plumbing for the Gmail OAuth functions.
 *
 * The OAuth refresh token lives in Supabase Vault (see migration 0067); these
 * helpers only ever see it inside an edge function, and never return it to a
 * caller. Gmail access is read-only (gmail.readonly).
 */

export const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

export function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/** A minimal page shown in the browser after the consent round-trip. */
export function htmlResponse(message: string): Response {
  return new Response(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Meridian</title></head>` +
      `<body style="font-family:system-ui;padding:32px;background:#0A0A0C;color:#F2F2F4">` +
      `<h2 style="color:#EB0028;margin:0 0 12px">Meridian</h2><p style="line-height:1.5">${message}</p></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

/** A fresh access token from the stored refresh token, or null. */
export async function refreshAccessToken(refreshToken: string): Promise<string | null> {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) return null;
  const resp = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!resp.ok) {
    console.warn("gmail token refresh failed:", resp.status);
    return null;
  }
  const data = await resp.json();
  return (data.access_token as string) ?? null;
}

/** Best-effort Expo push to every registered device of one user. */
export async function sendExpoPush(
  tokens: string[],
  title: string,
  body: string,
  data: Record<string, unknown>,
): Promise<void> {
  if (tokens.length === 0) return;
  try {
    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        tokens.map((to) => ({ to, title, body, data, sound: "default", priority: "high" })),
      ),
    });
  } catch (e) {
    console.warn("expo push failed:", (e as Error).message);
  }
}
