/**
 * ai-transcribe Edge Function
 *
 * Speech-to-text for voice typing: records a short clip in the app and
 * transcribes it with Groq Whisper (free tier friendly, very fast).
 *
 * Body: { audio: string (base64), mimeType?: string, prompt?: string,
 *         language?: string }
 * Returns: { text: string }
 *
 * Deploy: supabase functions deploy ai-transcribe
 * Secrets: GROQ_API_KEY
 */
import { corsHeaders } from "../_shared/cors.ts";

const GROQ_TRANSCRIPTION_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const WHISPER_MODEL = "whisper-large-v3-turbo";
/** ~25 MB of base64 is way beyond a spoken sentence; reject early. */
const MAX_BASE64 = 12 * 1024 * 1024;

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const apiKey = Deno.env.get("GROQ_API_KEY") ?? "";
  if (!apiKey) return json({ error: "GROQ_API_KEY is not set" }, 500);

  let audio = "";
  let mimeType = "audio/m4a";
  let prompt = "";
  let language = "";
  try {
    const body = await req.json();
    audio = typeof body?.audio === "string" ? body.audio : "";
    mimeType = typeof body?.mimeType === "string" && body.mimeType ? body.mimeType : mimeType;
    prompt = typeof body?.prompt === "string" ? body.prompt.slice(0, 800) : "";
    language = typeof body?.language === "string" ? body.language.slice(0, 8) : "";
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }
  if (!audio) return json({ error: "audio (base64) is required" }, 400);
  if (audio.length > MAX_BASE64) return json({ error: "Recording too long" }, 413);

  const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
  const ext = mimeType.includes("webm") ? "webm" : mimeType.includes("wav") ? "wav" : mimeType.includes("mp4") || mimeType.includes("m4a") ? "m4a" : "m4a";

  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mimeType }), `voice.${ext}`);
  form.append("model", WHISPER_MODEL);
  form.append("response_format", "json");
  form.append("temperature", "0");
  if (prompt) form.append("prompt", prompt);
  // Whisper wants a plain ISO code ("en", "hi"), not "en-IN".
  if (language) form.append("language", language.slice(0, 2).toLowerCase());

  const resp = await fetch(GROQ_TRANSCRIPTION_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return json({ error: `Groq transcription error: ${resp.status} ${JSON.stringify(data)}` }, 502);
  }
  return json({ text: String((data as { text?: string }).text ?? "").trim() });
});
