/**
 * receiptScan — scan a receipt photo into editable expense fields.
 *
 * Sends the photo to the `ai-expense-scan` edge function (SAFETY.md Use
 * Case F), then re-validates every field client-side before returning a
 * form patch. Nothing is saved here: the Add Expense form shows the
 * values for the user to confirm and edit, and the normal save path
 * runs only when they submit.
 */
import { supabase } from '../../services/supabaseClient';
import { EXPENSE_CATEGORIES, autoDetectCategory } from '../../shared/categoryMap';

export interface ReceiptScanRaw {
  amountPaise?: unknown;
  merchant?: unknown;
  description?: unknown;
  date?: unknown;
  category?: unknown;
  paymentHint?: unknown;
  confidence?: unknown;
  isReceipt?: unknown;
  error?: unknown;
}

export interface ReceiptFormPatch {
  /** Rupees string for the amount field, e.g. "1250.50". */
  amount: string;
  /** Expense name (merchant or short description). */
  name: string;
  /** Extra detail for the notes field ("" when same as name). */
  notes: string;
  category: string;
  /** Parsed bill date at local noon, or null to keep the current date. */
  date: Date | null;
  /** 'upi' | 'card', or null to keep the current selection. */
  paymentMode: 'upi' | 'card' | null;
  confidence: number;
}

const MAX_AMOUNT_PAISE = 999_999_999;

/** Strip long digit runs (card/phone/account numbers) from model text. */
function scrubDigits(s: string): string {
  return s.replace(/(\d[\s-]?){12,}\d/g, '').replace(/\s{2,}/g, ' ').trim();
}

function cleanText(v: unknown, max: number): string {
  return typeof v === 'string' ? scrubDigits(v).slice(0, max) : '';
}

/** 125050 paise → "1250.50"; 125000 → "1250". */
function paiseToAmountString(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rem = paise % 100;
  if (rem === 0) return String(rupees);
  return `${rupees}.${String(rem).padStart(2, '0')}`;
}

/** Parse "YYYY-MM-DD" as local noon (avoids timezone day-shifts). */
function parseScanDate(v: unknown): Date | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  const now = Date.now();
  // Reject implausible bill dates: before 2000 or more than a day ahead.
  if (date.getTime() < new Date(2000, 0, 1).getTime()) return null;
  if (date.getTime() > now + 24 * 3600 * 1000) return null;
  return date;
}

/**
 * Validate a raw scan result into a form patch. Returns null when there
 * is no trustworthy amount (the caller then asks for manual entry —
 * never fabricate a total).
 */
export function mapScanToFormPatch(raw: ReceiptScanRaw | null | undefined): ReceiptFormPatch | null {
  if (!raw || typeof raw !== 'object') return null;

  const amountPaise = Number(raw.amountPaise);
  if (!Number.isFinite(amountPaise) || amountPaise <= 0 || amountPaise > MAX_AMOUNT_PAISE) return null;

  const merchant = cleanText(raw.merchant, 60);
  const description = cleanText(raw.description, 120);
  const name = merchant || description.slice(0, 60);
  const notes = description && description.toLowerCase() !== name.toLowerCase() ? description : '';

  const categoryRaw = typeof raw.category === 'string' ? raw.category.trim() : '';
  const category = EXPENSE_CATEGORIES.some((c) => c.name === categoryRaw)
    ? categoryRaw
    : autoDetectCategory(`${name} ${description}`.trim(), 'expense');

  const hint = typeof raw.paymentHint === 'string' ? raw.paymentHint.toLowerCase() : '';
  const paymentMode = hint === 'upi' || hint === 'card' ? hint : null;

  const conf = Number(raw.confidence);
  const confidence = Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0.5;

  return {
    amount: paiseToAmountString(Math.round(amountPaise)),
    name,
    notes,
    category,
    date: parseScanDate(raw.date),
    paymentMode,
    confidence,
  };
}

/** Invoke the scan edge function for a base64 photo. Throws on failure. */
export async function scanReceiptImage(base64: string): Promise<ReceiptScanRaw> {
  const { data, error } = await supabase.functions.invoke('ai-expense-scan', {
    body: {
      image: base64,
      categories: EXPENSE_CATEGORIES.map((c) => c.name),
    },
  });
  if (error) throw new Error('Receipt scanning is unavailable right now. Please enter the expense manually.');
  if (data?.error) throw new Error(String(data.error));
  return data as ReceiptScanRaw;
}
