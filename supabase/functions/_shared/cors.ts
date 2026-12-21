/**
 * CORS for the browser callers of the AI edge functions.
 *
 * The mobile app sends no Origin header (CORS never applies outside a
 * browser), so this only governs the web app. Origins are allowlisted
 * instead of answered with "*": the deployed site plus local Vite
 * dev/preview ports. Extra origins (a custom domain, a Netlify deploy
 * preview) can be added comma-separated in the ALLOWED_ORIGINS secret.
 */

const DEFAULT_ORIGINS = [
  "https://meridian365.netlify.app",
  "http://localhost:5173",
  "http://localhost:4173",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:4173",
];

function allowedOrigins(): Set<string> {
  const extra = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ORIGINS, ...extra]);
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return {
    // Unknown origins get the production origin, so the browser blocks them.
    "Access-Control-Allow-Origin": allowedOrigins().has(origin) ? origin : DEFAULT_ORIGINS[0],
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
