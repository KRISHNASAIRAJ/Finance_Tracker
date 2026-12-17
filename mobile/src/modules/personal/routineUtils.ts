/**
 * routineUtils — pure helpers for Routine Essentials (repeat-use products
 * such as perfume, shampoo, sunscreen).
 *
 * Dates are local `YYYY-MM-DD` strings (same convention as Buy/Grocery list
 * `itemDate`). "Today" is always the device-local calendar day in IST
 * display terms — devices run in Asia/Kolkata, and local-date arithmetic
 * matches what the reminder scheduler uses.
 */

export const ROUTINE_CATEGORIES = ['Personal Care', 'Home', 'Health', 'Other'] as const;
export type RoutineCategory = (typeof ROUTINE_CATEGORIES)[number];

export const ROUTINE_STATUSES = ['Using', 'Low stock', 'Need to buy', 'Finished'] as const;
export type RoutineStatus = (typeof ROUTINE_STATUSES)[number];

export interface RoutineEssentialItem {
  id: string;
  name: string;
  category: RoutineCategory;
  /** Brand / variant / size, e.g. "Clinic Plus (250 ml)". */
  brand: string;
  /** Price in paise; 0 = not entered. */
  price: number;
  link: string;
  /** Local YYYY-MM-DD or null when no reminder is set. */
  reminderDate: string | null;
  /** Local HH:mm (24h). Defaults to '09:00'. */
  reminderTime: string;
  /** Repeat cycle length in days; 0 = none. */
  repeatDays: number;
  notes: string;
  status: RoutineStatus;
  /** Local YYYY-MM-DD of the last "Mark purchased", or null. */
  lastPurchasedDate: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Repeat-cycle presets offered in the form (Custom is a free number). */
export const REPEAT_PRESETS: Array<{ label: string; days: number }> = [
  { label: 'None', days: 0 },
  { label: 'Monthly', days: 30 },
  { label: 'Every 45 days', days: 45 },
  { label: 'Every 60 days', days: 60 },
];

export function repeatLabel(days: number): string {
  if (!days || days <= 0) return 'None';
  const preset = REPEAT_PRESETS.find((p) => p.days === days);
  return preset ? preset.label : `Every ${days} days`;
}

/** Local YYYY-MM-DD for a Date (never toISOString — that shifts by timezone). */
export function toLocalISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseLocalISODate(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Whole days from today (local) until the given YYYY-MM-DD; null if unset/invalid. */
export function daysUntil(isoDate: string | null, today = new Date()): number | null {
  if (!isoDate) return null;
  const target = parseLocalISODate(isoDate);
  if (!target) return null;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - start.getTime()) / 86400000);
}

export type ReminderKind = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'none';

export interface ReminderInfo {
  /** Signed days until the reminder (negative = overdue); null = no reminder. */
  days: number | null;
  kind: ReminderKind;
  /** Pill text: "Overdue 2d", "Today", "Tomorrow", "In 5 days", "12 Jan". */
  label: string;
}

export function reminderInfo(item: Pick<RoutineEssentialItem, 'reminderDate'>, today = new Date()): ReminderInfo {
  const days = daysUntil(item.reminderDate, today);
  if (days === null) return { days: null, kind: 'none', label: '' };
  if (days < 0) return { days, kind: 'overdue', label: `Overdue ${-days}d` };
  if (days === 0) return { days, kind: 'today', label: 'Today' };
  if (days === 1) return { days, kind: 'tomorrow', label: 'Tomorrow' };
  if (days <= 7) return { days, kind: 'week', label: `In ${days} days` };
  const d = parseLocalISODate(item.reminderDate as string);
  return {
    days,
    kind: 'later',
    label: d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '',
  };
}

export type RoutineGroup = 'overdue' | 'week' | 'using' | 'none';

/** List grouping (matches the design): Overdue / Due today-this week / Using / No reminder. */
export function routineGroup(item: RoutineEssentialItem, today = new Date()): RoutineGroup {
  const { kind } = reminderInfo(item, today);
  if (kind === 'overdue') return 'overdue';
  if (kind === 'today' || kind === 'tomorrow' || kind === 'week') return 'week';
  if (kind === 'later') return 'using';
  return 'none';
}

/** "Mark purchased" is offered unless finished — and (per design) for Using
 *  items only once the reminder is within 7 days; with no reminder there is
 *  nothing to wait for, so it stays available. */
export function canMarkPurchased(item: RoutineEssentialItem, today = new Date()): boolean {
  if (item.status === 'Finished') return false;
  if (item.status !== 'Using') return true;
  const { days } = reminderInfo(item, today);
  return days === null || days <= 7;
}

/** ₹ display for a paise amount; '' when no price was entered. */
export function formatRoutinePrice(paise: number): string {
  if (!paise || !Number.isFinite(paise)) return '';
  const rupees = paise / 100;
  const body = Number.isInteger(rupees)
    ? rupees.toLocaleString('en-IN')
    : rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `₹${body}`;
}

/** Parse a rupees text input into paise (0 when blank/invalid). */
export function parsePriceToPaise(text: string): number {
  const cleaned = text.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const value = parseFloat(cleaned);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : 0;
}

/** Paise → the editable rupees string used in the form. */
export function paiseToPriceInput(paise: number): string {
  if (!paise) return '';
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : String(rupees);
}

/** Add https:// when the user pasted a bare domain. */
export function normalizeLink(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** A link is saveable when empty or a plausible http(s) URL with a dot. */
export function isValidWebLink(raw: string): boolean {
  const normalized = normalizeLink(raw);
  if (!normalized) return true;
  return /^https?:\/\/[^\s]+\.[^\s]+$/i.test(normalized);
}

function formatLongDate(isoDate: string): string {
  const d = parseLocalISODate(isoDate);
  return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : isoDate;
}

/** The plain-text payload for the native share sheet (empty fields skipped). */
export function buildRoutineShareText(item: RoutineEssentialItem): string {
  const lines: string[] = [item.brand ? `${item.name} — ${item.brand}` : item.name];
  const price = formatRoutinePrice(item.price);
  if (price) lines.push(`Price: ${price}`);
  if (item.status) lines.push(`Status: ${item.status}`);
  if (item.reminderDate) lines.push(`Reminder: ${formatLongDate(item.reminderDate)}`);
  const link = normalizeLink(item.link);
  if (link) lines.push(`Buy: ${link}`);
  if (item.notes?.trim()) lines.push(`Notes: ${item.notes.trim()}`);
  return lines.join('\n');
}

/**
 * After "Mark purchased": last purchased = today (local), status → Using,
 * and the next reminder rolls forward by the repeat cycle (cleared when
 * there is no cycle). Returns the fields to patch.
 */
export function purchasedPatch(
  item: RoutineEssentialItem,
  today = new Date()
): Pick<RoutineEssentialItem, 'status' | 'lastPurchasedDate' | 'reminderDate' | 'updatedAt'> {
  const todayISO = toLocalISODate(today);
  let nextReminder: string | null = null;
  if (item.repeatDays && item.repeatDays > 0) {
    const next = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    next.setDate(next.getDate() + item.repeatDays);
    nextReminder = toLocalISODate(next);
  }
  return {
    status: 'Using',
    lastPurchasedDate: todayISO,
    reminderDate: nextReminder,
    updatedAt: new Date().toISOString(),
  };
}
