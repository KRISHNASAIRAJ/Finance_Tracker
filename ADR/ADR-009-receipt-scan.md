# ADR-009: Receipt photo scan into the expense form (`ai-expense-scan`)

**Status:** Accepted — 2026-12-10
**Context:** Adding expenses from paper bills was pure manual typing. The user asked for a scan/upload flow: photograph a receipt, detect the expense, ask for confirmation, and allow editing before saving. The app already has the same shape for meals (photo → `ai-meal-log` vision → editable confirm screen) and for assistant utterances (`ai-assistant` → structured fields → preview → confirm).

## Decision

Add a new Edge Function `ai-expense-scan` (Groq vision `qwen/qwen3.6-27b`, JSON mode, temperature 0.1) that reads a user-taken receipt photo and returns structured fields: `amountPaise` (integer), `merchant`, `description`, `date`, `category` (whitelisted from the client's category list), `paymentHint` (`upi`/`card`/`cash`/null), `confidence`, `isReceipt`.

The mobile client (`receiptScan.ts`) re-validates every field (amount range, category enum against `EXPENSE_CATEGORIES` with `autoDetectCategory` fallback, ISO date plausibility, payment-hint enum, long-digit scrubbing) and pre-fills the existing Add Expense form. The user reviews and edits in the normal editable form; saving goes through the unchanged `addTransaction` path and lands on the confirmation receipt. Unreadable photos produce an honest error asking for a clearer photo or manual entry — never a fabricated total.

Privacy controls (SAFETY.md Use Case F): the photo plus capped category names are the only inputs; the prompt forbids echoing card numbers/UPI IDs/phone/GSTIN/PAN, and the function scrubs long digit runs server-side before responding; no DB writes server-side; 50 calls/day in-memory cap; amounts and photo content are never logged. The form banner carries the mandatory disclaimer: "AI-read from your photo — please check the amount and details before saving."

## Alternatives considered

- **On-device OCR** (e.g. ML Kit): needs a new native dependency and still needs field-extraction logic for Indian bills (GSTINs, mixed formats); the existing Groq vision pipeline already handles photos for meals at $0 marginal cost.
- **Direct save from scan result**: rejected — amounts read by a model must be user-confirmed and editable (same rule as meal manage-mode proposals and assistant actions).
- **New dedicated confirm screen** (like MealAIConfirm): the Add Expense form already is the editable confirmation surface; pre-filling it avoids duplicating amount/category/date/payment controls.

## Consequences

- One more permitted Groq use case, documented in SAFETY.md (Use Case F) and BOUNDARIES.md §3.1/§3.3.
- Free-tier cost: one small vision call per scan, capped at 50/day.
- Web parity is deferred: the web Add Expense flow can reuse the same function later (file upload → pre-fill) without contract changes.
- Requires `supabase functions deploy ai-expense-scan` before the mobile button works against production; until deployed the client surfaces the honest "temporarily unavailable" error and manual entry remains available.
