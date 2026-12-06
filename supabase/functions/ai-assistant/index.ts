/**
 * ai-assistant Edge Function
 *
 * Parses ONE natural-language utterance (typed or voice-transcribed) into a
 * structured action for the Meridian assistant: intent + typed fields, or
 * the list of required fields still missing. The client validates the
 * result against its action registry, asks for anything missing, shows a
 * preview, and only then executes through the existing stores.
 *
 * Privacy (SAFETY.md Use Case E): the function receives the transcript, the
 * current IST time, and capped name lists (task/vehicle/people names) for
 * reference resolution. It never touches the database, balances, or
 * transaction history.
 *
 * Deploy: supabase functions deploy ai-assistant
 * Secrets: GROQ_API_KEY
 */

import { createGroqClient, FAST_MODEL } from "../_shared/groq.ts";

const DAILY_LIMIT = 200;
const RATE_LIMIT_KV: { date: string; count: number } = { date: "", count: 0 };

function checkRateLimit(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (RATE_LIMIT_KV.date !== today) {
    RATE_LIMIT_KV.date = today;
    RATE_LIMIT_KV.count = 1;
    return true;
  }
  if (RATE_LIMIT_KV.count >= DAILY_LIMIT) return false;
  RATE_LIMIT_KV.count++;
  return true;
}

const INTENTS = [
  "task.add", "task.update", "task.complete", "task.delete", "task.reschedule",
  "finance.addExpense", "finance.addIncome", "finance.addLent", "finance.markFixedPaid",
  "garage.addFuel", "garage.addService",
  "meal.log", "meal.logWeight",
  "habit.checkin",
  "personal.addBuy", "personal.addGrocery", "personal.addEssential",
  "personal.addNote", "personal.addGoal",
  "people.add", "people.markContacted",
  "career.addEvent",
  "medication.add",
  "finance.querySpend", "task.queryToday",
  "nav.open",
  "unknown",
];

const SYSTEM_PROMPT = `You extract structured actions from a single user utterance for Meridian, a personal life tracker app in India. The text may be speech-to-text output and may mix English/Hinglish. Respond with ONLY a JSON object, no prose:

{"intent": string, "fields": object, "missingFields": string[], "confidence": number}

INTENTS AND FIELDS (amounts are numbers in RUPEES; dates YYYY-MM-DD; datetimes ISO 8601 with +05:30 offset, e.g. "2026-12-06T18:00:00+05:30"; times "HH:MM" 24h):

- task.add: {title, dueDateTime, description?, priority?(urgent|high|medium|low), recurrence?(none|daily|weekdays|weekly|monthly)}
- task.update: {taskId?, targetName?, title?, dueDateTime?, description?, priority?, recurrence?}
- task.complete: {taskId?, targetName?}
- task.delete: {taskId?, targetName?}
- task.reschedule: {taskId?, targetName?, dueDateTime}
- finance.addExpense: {amountRupees, name?, category?, paymentMode?(upi|card|cash), dateISO?}
- finance.addIncome: {amountRupees, name?, category?, paymentMode?(upi|card|cash), dateISO?}
- finance.addLent: {personName, amountRupees, type(lent|borrowed), dueDate?, note?}
- finance.markFixedPaid: {targetName}  (name of a fixed expense/recurring bill)
- garage.addFuel: {vehicleName, amountRupees, liters?, odometer?, station?, dateISO?}
- garage.addService: {vehicleName, serviceType, amountRupees?, odometer?, dateISO?, notes?}
- meal.log: {name, mealType?(breakfast|lunch|snack|dinner), dateISO?}
- meal.logWeight: {weightKg, dateISO?}
- habit.checkin: {habitName}
- personal.addBuy: {name, priceRupees?, dateISO?, link?, notes?}
- personal.addGrocery: {name, quantity?, priceRupees?, dateISO?, link?, notes?}
- personal.addEssential: {name, category?, brand?, priceRupees?, link?, reminderDate?, reminderTime?, repeatDays?, notes?}
- personal.addNote: {title?, content}
- personal.addGoal: {name}
- people.add: {name, cadence?(weekly|monthly|days_45|custom), intervalDays?, notes?}
- people.markContacted: {targetName}
- career.addEvent: {name, dateISO?, type?(up|down|balance), notes?}
- medication.add: {name, dosage?, timesText?}  (timesText like "08:00, 20:00")
- finance.querySpend: {category?, period?(thisMonth|lastMonth|today)}
- task.queryToday: {}
- nav.open: {target}  (one of the screen hints in CONTEXT, else a plain screen name)
- unknown: {} when nothing matches

RULES:
1. Resolve relative dates ("tomorrow", "next Monday", "in 3 days", "this evening" = today 18:00, "tomorrow morning" = tomorrow 09:00) against the PROVIDED current date/time in CONTEXT — never guess from your training "today". If the user gives a date but no time for a task, do NOT invent a time: leave dueDateTime null and list it in missingFields. If no date at all for a task, also missing.
2. Required fields per intent are the non-optional ones above. Anything required you cannot determine goes in missingFields with value null — never fabricate amounts, names, or dates. Optional fields you cannot determine are simply omitted.
3. category for expenses must be chosen from CONTEXT.expenseCategories (closest match), income from CONTEXT.incomeCategories. personal.addEssential category from CONTEXT.essentialCategories.
4. For existing items (task.complete/delete/update/reschedule, people.markContacted, finance.markFixedPaid), prefer the exact id from CONTEXT lists when the name clearly matches one entry (set taskId); otherwise set targetName to the user's words. If the user says "the laundry task" plurally/generically, still return one targetName — the client disambiguates.
5. vehicleName must match CONTEXT.vehicles when close; otherwise use the user's words as-is.
6. Numbers: strip currency words/commas ("500 rupees" -> 500, "1.2k" -> 1200). weightKg is a number like 72.5.
7. confidence 0..1 reflects extraction certainty. If intent is unclear, use "unknown" with low confidence.
8. Output ONLY the JSON object.`;

interface AssistantContext {
  nowISO?: string;
  expenseCategories?: string[];
  incomeCategories?: string[];
  essentialCategories?: string[];
  vehicles?: string[];
  tasks?: Array<{ id: string; name: string; due?: string }>;
  people?: string[];
  essentials?: string[];
  fixedExpenses?: string[];
  screens?: string[];
}

function extractJson(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

// CORS: browsers send an OPTIONS preflight (with Origin + Authorization)
// before the POST; without these headers the browser blocks the request
// before it ever reaches the handler ("could not be reached" on web,
// while the mobile app — which sends no preflight — worked fine).
const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

async function handle(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  if (!checkRateLimit()) {
    return new Response(
      JSON.stringify({ error: "Daily assistant limit reached. Try again tomorrow." }),
      { status: 429, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const body = await req.json();
    const transcript = String(body.transcript || "").trim();
    const ctx = (body.context || {}) as AssistantContext;
    if (!transcript) {
      return new Response(JSON.stringify({ error: "transcript is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (transcript.length > 500) {
      return new Response(JSON.stringify({ error: "transcript too long" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const contextLines: string[] = [
      `CURRENT DATE/TIME (IST): ${ctx.nowISO || new Date().toISOString()}`,
    ];
    if (ctx.expenseCategories?.length) contextLines.push(`EXPENSE CATEGORIES: ${ctx.expenseCategories.join(", ")}`);
    if (ctx.incomeCategories?.length) contextLines.push(`INCOME CATEGORIES: ${ctx.incomeCategories.join(", ")}`);
    if (ctx.essentialCategories?.length) contextLines.push(`ESSENTIAL CATEGORIES: ${ctx.essentialCategories.join(", ")}`);
    if (ctx.vehicles?.length) contextLines.push(`VEHICLES: ${ctx.vehicles.join(", ")}`);
    if (ctx.tasks?.length) {
      contextLines.push(
        `OPEN TASKS (id | name | due): ${ctx.tasks.map((t) => `${t.id} | ${t.name}${t.due ? " | " + t.due : ""}`).join("; ")}`
      );
    }
    if (ctx.people?.length) contextLines.push(`PEOPLE: ${ctx.people.join(", ")}`);
    if (ctx.essentials?.length) contextLines.push(`ROUTINE ESSENTIALS: ${ctx.essentials.join(", ")}`);
    if (ctx.fixedExpenses?.length) contextLines.push(`FIXED EXPENSES: ${ctx.fixedExpenses.join(", ")}`);
    if (ctx.screens?.length) contextLines.push(`SCREENS (for nav.open target): ${ctx.screens.join(", ")}`);

    const groq = createGroqClient({ model: FAST_MODEL });
    const raw = await groq.complete({
      systemPrompt: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `CONTEXT:\n${contextLines.join("\n")}\n\nUSER SAID: ${transcript}`,
        },
      ],
      maxTokens: 700,
      temperature: 0,
      jsonMode: true,
    });

    const parsed = extractJson(raw);
    if (!parsed || typeof parsed !== "object") {
      return new Response(JSON.stringify({ intent: "unknown", fields: {}, missingFields: [], confidence: 0 }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const intent = INTENTS.includes(String(parsed.intent)) ? String(parsed.intent) : "unknown";
    const fields =
      parsed.fields && typeof parsed.fields === "object" && !Array.isArray(parsed.fields)
        ? (parsed.fields as Record<string, unknown>)
        : {};
    const missingFields = Array.isArray(parsed.missingFields)
      ? (parsed.missingFields as unknown[]).filter((v) => typeof v === "string")
      : [];
    const confidence = Number(parsed.confidence);
    return new Response(
      JSON.stringify({
        intent,
        fields,
        missingFields,
        confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0,
      }),
      { headers: { "Content-Type": "application/json" } }
    );
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "assistant failed" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  const res = await handle(req);
  for (const [key, value] of Object.entries(corsHeaders)) {
    res.headers.set(key, value);
  }
  return res;
});
