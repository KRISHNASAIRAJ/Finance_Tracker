/**
 * ai-expense-scan Edge Function
 *
 * Reads a receipt/bill photo with the Groq vision model (qwen/qwen3.8-27b)
 * and returns structured expense fields the client pre-fills into the
 * editable Add Expense form. See SAFETY.md Use Case F.
 *
 * Rules:
 * - The photo is the ONLY input besides the user's category names and
 *   today's IST date. No account/card data is ever sent or requested.
 * - The model must never echo card numbers, UPI IDs, phone numbers,
 *   GSTIN, PAN or account numbers found in the photo; outputs are
 *   additionally scrubbed server-side for long digit runs.
 * - No DB writes. The client re-validates every field and the user
 *   confirms/edits before anything is saved.
 * - Daily cap 50 calls (in-memory, same pattern as ai-meal-log).
 * - Monetary amounts are NEVER logged (SAFETY.md §7) — lengths only.
 *
 * Deploy: supabase functions deploy ai-expense-scan
 * Secrets: GROQ_API_KEY
 */

import { createGroqClient } from "../_shared/groq.ts";

const DAILY_LIMIT = 50;
const RATE_LIMIT_KV: { date: string; count: number } = { date: "", count: 0 };
const MAX_IMAGE_CHARS = 4_000_000; // ~3MB photo as base64
const MAX_AMOUNT_PAISE = 999_999_999; // ₹99,99,999.99 sanity cap
const DISCLAIMER = "AI-read from your photo — please check the amount and details before saving.";

function getTodayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function checkRateLimit(): boolean {
  const today = getTodayIST();
  if (RATE_LIMIT_KV.date !== today) {
    RATE_LIMIT_KV.date = today;
    RATE_LIMIT_KV.count = 1;
    return true;
  }
  if (RATE_LIMIT_KV.count >= DAILY_LIMIT) return false;
  RATE_LIMIT_KV.count++;
  return true;
}

function sanitizeBase64(base64: string): string {
  return base64.replace(/^data:image\/\w+;base64,/, "").replace(/[\s\n\r]+/g, "").trim();
}

function detectImageMime(base64: string): string {
  if (base64.startsWith("/9j/")) return "image/jpeg";
  if (base64.startsWith("iVBORw0KG")) return "image/png";
  return "image/jpeg";
}

function extractJson(text: string): string {
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*\n?/i, "");
  cleaned = cleaned.replace(/\n?```\s*$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) cleaned = cleaned.slice(start, end + 1);
  return cleaned;
}

/** Remove long digit runs (card numbers, phone numbers, account ids). */
function scrubDigits(s: string): string {
  return s.replace(/(\d[\s-]?){12,}\d/g, "").replace(/\s{2,}/g, " ").trim();
}

function cleanText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return scrubDigits(v).slice(0, max);
}

function sanitizeCategories(raw: unknown): string[] {
  const out: string[] = [];
  if (Array.isArray(raw)) {
    for (const c of raw) {
      if (typeof c !== "string") continue;
      const name = c.trim().slice(0, 40);
      if (name && !out.includes(name) && out.length < 40) out.push(name);
    }
  }
  if (!out.includes("Others")) out.push("Others");
  return out;
}

function emptyScan(error: string) {
  return {
    amountPaise: 0,
    merchant: "",
    description: "",
    date: null as string | null,
    category: "Others",
    paymentHint: null as string | null,
    confidence: 0,
    isReceipt: false,
    disclaimer: DISCLAIMER,
    error,
  };
}

const SYSTEM_PROMPT = `You extract expense details from a photo of a bill, receipt, invoice, or payment screenshot for a personal finance tracker. The photo is the only source — read only what is visibly printed.

RULES:
1. Return ONLY a valid JSON object. No markdown, no extra text.
2. amountPaise: the GRAND TOTAL actually paid (prefer "Total", "Grand Total", "Amount Payable", "Paid" over subtotal), as an integer number of paise (rupees × 100, no decimals, no commas, no currency symbol). If no total is readable, use 0.
3. merchant: the shop/business name from the receipt header (max 60 chars), or "" if not visible.
4. description: a short summary of what was bought (max 120 chars), e.g. "2x Masala chai, 1x Rusk". Items only — no prices needed, and NEVER include quantities of money other than names.
5. date: the printed bill date as "YYYY-MM-DD", or null if not visible. Never guess a year that is not printed.
6. category: exactly one name from the CATEGORIES list given by the user, or "Others" if none fit.
7. paymentHint: "upi", "card", or "cash" ONLY if the photo visibly says the payment method (e.g. "Paid via UPI", "Card"); otherwise null. Judge from words, never from numbers.
8. confidence: 0 to 1 — how confident you are that amountPaise is the correct total.
9. isReceipt: true only if this is actually a bill/receipt/invoice/payment proof with a readable total.
10. PRIVACY: NEVER output card numbers, UPI IDs, phone numbers, GSTIN, PAN, account numbers, or any long digit sequence. If they appear in the photo, omit them completely.
11. If the image is not a receipt or no total is readable, set isReceipt false and amountPaise 0.

JSON RESPONSE FORMAT (exactly this structure):
{
  "amountPaise": 2592,
  "merchant": "Kettle Lane",
  "description": "2x Masala chai, 1x Rusk and butter",
  "date": "2026-11-26",
  "category": "Food & Dining",
  "paymentHint": "card",
  "confidence": 0.93,
  "isReceipt": true
}`;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  if (!checkRateLimit()) {
    return new Response(
      JSON.stringify(emptyScan("Daily scan limit reached (50/day). Try again tomorrow.")),
      { headers: { "Content-Type": "application/json" } },
    );
  }

  try {
    const body = await req.json();
    const image = sanitizeBase64((body.image as string) || "");

    if (image.length <= 100) {
      return new Response(
        JSON.stringify(emptyScan("Please provide a receipt photo.")),
        { headers: { "Content-Type": "application/json" } },
      );
    }
    if (image.length > MAX_IMAGE_CHARS) {
      return new Response(
        JSON.stringify(emptyScan("That photo is too large. Move closer and take a smaller photo, then try again.")),
        { headers: { "Content-Type": "application/json" } },
      );
    }

    const categories = sanitizeCategories(body.categories);
    const today = getTodayIST();
    const mimeType = detectImageMime(image);
    const dataUri = `data:${mimeType};base64,${image}`;

    console.info("ai-expense-scan: processing image, length:", image.length);

    const groq = createGroqClient();
    const result = await groq.completeVision({
      systemPrompt: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Extract the expense from this receipt photo.\nToday's date (Asia/Kolkata): ${today}\nCATEGORIES (choose exactly one for the "category" field): ${categories.join(", ")}\nOutput ONLY the JSON object.`,
            },
            { type: "image_url", image_url: { url: dataUri } },
          ],
        },
      ],
      maxTokens: 1400,
      temperature: 0.1,
      jsonMode: true,
    });

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(extractJson(result.content));
    } catch {
      console.warn("ai-expense-scan: unparseable model output, length:", result.content.length);
      return new Response(
        JSON.stringify(emptyScan("I couldn't read that photo clearly. Try a sharper, straighter photo of the bill.")),
        { headers: { "Content-Type": "application/json" } },
      );
    }

    const rawAmount = Number(parsed.amountPaise);
    const amountPaise = Number.isFinite(rawAmount)
      ? Math.min(MAX_AMOUNT_PAISE, Math.max(0, Math.round(rawAmount)))
      : 0;

    let date: string | null = null;
    if (typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)) {
      const d = new Date(`${parsed.date}T12:00:00Z`);
      const year = d.getUTCFullYear();
      if (!Number.isNaN(d.getTime()) && year >= 2000 && year <= 2100) date = parsed.date;
    }

    const categoryRaw = typeof parsed.category === "string" ? parsed.category.trim() : "";
    const category = categories.includes(categoryRaw) ? categoryRaw : "Others";

    const hintRaw = typeof parsed.paymentHint === "string" ? parsed.paymentHint.toLowerCase() : "";
    const paymentHint = hintRaw === "upi" || hintRaw === "card" || hintRaw === "cash" ? hintRaw : null;

    const confRaw = Number(parsed.confidence);
    const confidence = Number.isFinite(confRaw) ? Math.min(1, Math.max(0, confRaw)) : 0;

    return new Response(
      JSON.stringify({
        amountPaise,
        merchant: cleanText(parsed.merchant, 60),
        description: cleanText(parsed.description, 120),
        date,
        category,
        paymentHint,
        confidence,
        isReceipt: parsed.isReceipt === true && amountPaise > 0,
        disclaimer: DISCLAIMER,
      }),
      { headers: { "Content-Type": "application/json" } },
    );
  } catch (err) {
    // Log the failure class only — never amounts or photo content.
    console.warn("ai-expense-scan: failed —", (err as Error)?.message?.slice(0, 200));
    return new Response(
      JSON.stringify(emptyScan("Receipt scanning is temporarily unavailable. Please enter the expense manually.")),
      { headers: { "Content-Type": "application/json" } },
    );
  }
});
