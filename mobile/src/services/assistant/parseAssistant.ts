/**
 * parseAssistant — turns an utterance into a validated registry action.
 *
 * Sends ONLY the transcript + capped name lists to the `ai-assistant` edge
 * function (SAFETY.md Use Case E), then defensively validates whatever
 * comes back against the client-side registry schemas: required fields,
 * enum canonicalization, numeric ranges, ISO date/datetime shapes.
 * Anything invalid becomes "missing" so the UI asks instead of guessing.
 */
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../../shared/categoryMap';
import { ROUTINE_CATEGORIES } from '../../modules/personal/routineUtils';
import { useTasksStore } from '../../modules/tasks/store';
import { useFinanceStore } from '../../modules/finance/store';
import { useGarageStore } from '../../modules/garage/store';
import { usePersonalStore } from '../../modules/personal/store';
import { usePeopleStore } from '../../modules/people/store';
import { supabase } from '../supabaseClient';
import { getActionDef, INTENT_REGISTRY, NAV_TARGETS } from './intentRegistry';
import { AssistantParseError, type ParsedAction } from './assistantTypes';

export { NAV_TARGETS };

/** Minimal context for reference resolution — names only, capped. */
export function buildAssistantContext(memory?: string[]) {
  const tasks = useTasksStore.getState().tasks.filter((t) => !t.completed).slice(0, 15);
  return {
    nowISO: new Date().toISOString(),
    expenseCategories: EXPENSE_CATEGORIES.map((c) => c.name),
    incomeCategories: INCOME_CATEGORIES.map((c) => c.name),
    essentialCategories: [...ROUTINE_CATEGORIES],
    vehicles: useGarageStore.getState().vehicles.slice(0, 10),
    tasks: tasks.map((t) => ({ id: t.id, name: t.name, due: t.dueDate })),
    people: (usePeopleStore.getState().people || []).slice(0, 15).map((p) => p.name),
    essentials: (usePersonalStore.getState().routineEssentials || []).slice(0, 15).map((i) => i.name),
    fixedExpenses: (useFinanceStore.getState().fixedExpenses || []).slice(0, 20).map((f) => f.name),
    screens: [...NAV_TARGETS],
    memory: (memory ?? []).filter((m) => typeof m === 'string' && m.trim()).slice(-3),
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Hard cap on one parse call (the edge function answers in ~1s normally). */
const PARSE_TIMEOUT_MS = 20_000;

/**
 * Best-effort message from a failed function invocation. The edge function
 * returns `{ error }` JSON, so a 429 ("daily limit") or 500 can say what
 * actually happened instead of a generic connectivity message.
 */
async function serverErrorMessage(error: unknown): Promise<string | null> {
  const context = (
    error as { context?: { clone?: () => { json: () => Promise<unknown> } } } | null
  )?.context;
  if (!context?.clone) return null;
  try {
    const body = (await context.clone().json()) as { error?: unknown } | null;
    return typeof body?.error === 'string' ? body.error : null;
  } catch {
    return null;
  }
}

/** The client wraps an aborted fetch in FunctionsFetchError (context = cause). */
function isAbortError(error: unknown): boolean {
  const err = error as { name?: string; context?: { name?: string } } | null;
  return err?.name === 'AbortError' || err?.context?.name === 'AbortError';
}

function canonicalEnum(value: any, options?: string[]): string | null {
  if (value == null) return null;
  const raw = String(value).trim().toLowerCase();
  if (!raw) return null;
  const hit = (options || []).find((o) => o.toLowerCase() === raw);
  return hit ?? null;
}

/**
 * Validate/normalize raw model fields against a registry definition.
 * Invalid provided values are treated as missing (required) or dropped
 * (optional) — the model can never smuggle a bogus enum or negative amount.
 */
export function validateFields(
  intentId: string,
  raw: Record<string, any>
): { fields: Record<string, any>; missing: string[] } {
  const def = getActionDef(intentId);
  if (!def) throw new AssistantParseError('unknown-intent', `Unknown intent: ${intentId}`);
  const fields: Record<string, any> = {};
  const missing: string[] = [];

  for (const f of def.fields) {
    let value = raw?.[f.name];
    if (value === undefined || value === null || value === '') value = f.default;

    let valid: any = null;
    let ok = false;
    switch (f.type) {
      case 'text': {
        if (typeof value === 'string' && value.trim()) {
          valid = value.trim();
          ok = true;
        } else if (typeof value === 'number' && Number.isFinite(value)) {
          valid = String(value);
          ok = true;
        }
        break;
      }
      case 'money': {
        const n = typeof value === 'string' ? parseFloat(value.replace(/[^0-9.]/g, '')) : Number(value);
        if (Number.isFinite(n) && n > 0) {
          valid = n;
          ok = true;
        }
        break;
      }
      case 'number': {
        const n = Number(value);
        if (Number.isFinite(n) && n > 0) {
          valid = n;
          ok = true;
        }
        break;
      }
      case 'int': {
        const n = Number(value);
        if (Number.isInteger(n) && n >= 0) {
          valid = n;
          ok = true;
        }
        break;
      }
      case 'date': {
        const s = String(value ?? '');
        if (DATE_RE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00'))) {
          valid = s;
          ok = true;
        }
        break;
      }
      case 'time': {
        const s = String(value ?? '');
        if (TIME_RE.test(s)) {
          valid = s;
          ok = true;
        }
        break;
      }
      case 'datetime': {
        const ms = typeof value === 'string' ? Date.parse(value) : NaN;
        if (Number.isFinite(ms)) {
          valid = new Date(ms).toISOString();
          ok = true;
        }
        break;
      }
      case 'enum': {
        const hit = canonicalEnum(value, f.options);
        if (hit) {
          valid = hit;
          ok = true;
        }
        break;
      }
    }

    if (ok) fields[f.name] = valid;
    else if (f.required) missing.push(f.name);
    else if (f.default !== undefined) fields[f.name] = f.default;
  }

  // Copy through non-schema helper fields the executors understand
  // (resolved ids from disambiguation), validating them as plain strings.
  for (const helper of ['taskId', 'personId', 'fixedExpenseId']) {
    const v = raw?.[helper];
    if (typeof v === 'string' && v.trim()) fields[helper] = v.trim();
  }

  return { fields, missing };
}

/** Parse one utterance (and/or an image) via the edge function and validate against the registry. */
export async function parseUtterance(
  transcript: string,
  opts: { image?: string; memory?: string[] } = {},
): Promise<ParsedAction> {
  const text = transcript.trim();
  const image = opts.image;
  if (!text && !image) throw new AssistantParseError('invalid-response', 'Nothing to parse yet.');

  let data: any;
  try {
    const res = await supabase.functions.invoke('ai-assistant', {
      body: { transcript: text, context: buildAssistantContext(opts.memory), image },
      // A stalled request must never leave the screen in "Thinking…" forever.
      timeout: PARSE_TIMEOUT_MS,
    });
    if (res.error) {
      // Prefer the function's own message (e.g. the daily limit) over a
      // generic "could not reach" when the server answered with one.
      const serverMsg = await serverErrorMessage(res.error);
      throw new AssistantParseError(
        'network',
        serverMsg ??
          (isAbortError(res.error)
            ? 'The assistant took too long to answer. Check your connection and try again.'
            : 'Could not reach the assistant service. Check your connection and try again.')
      );
    }
    data = res.data;
  } catch (e) {
    if (e instanceof AssistantParseError) throw e;
    const aborted = e instanceof Error && (e.name === 'AbortError' || /abort/i.test(e.message));
    throw new AssistantParseError(
      'network',
      aborted
        ? 'The assistant took too long to answer. Check your connection and try again.'
        : 'Could not reach the assistant service. Check your connection and try again.'
    );
  }

  const intentId = typeof data?.intent === 'string' ? data.intent : 'unknown';
  if (!getActionDef(intentId)) {
    throw new AssistantParseError(
      'unknown-intent',
      'I could not tell what you’d like me to do. Try “add a task…”, “log an expense…”, or “open fixed expenses”.'
    );
  }
  const rawFields = data?.fields && typeof data.fields === 'object' ? data.fields : {};
  const { fields, missing } = validateFields(intentId, rawFields);
  const confidence = Number(data?.confidence);
  const memory = typeof data?.memory === 'string' ? data.memory.slice(0, 200) : undefined;
  return {
    intentId,
    fields,
    missing,
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0,
    memory,
  };
}

/** Human-readable preview lines for a parsed action. */
export function humanizeFields(intentId: string, fields: Record<string, any>): Array<{ label: string; value: string }> {
  const def = getActionDef(intentId);
  if (!def) return [];
  const out: Array<{ label: string; value: string }> = [];
  for (const f of def.fields) {
    const v = fields[f.name];
    if (v === undefined || v === null || v === '') continue;
    let display: string;
    switch (f.type) {
      case 'money':
        display = `₹${Number(v).toLocaleString('en-IN')}`;
        break;
      case 'datetime': {
        const d = new Date(v);
        display = Number.isNaN(d.getTime())
          ? String(v)
          : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
        break;
      }
      case 'date': {
        const d = new Date(String(v) + 'T00:00:00');
        display = Number.isNaN(d.getTime())
          ? String(v)
          : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
        break;
      }
      case 'enum':
        display = String(v)
          .split('_')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
        break;
      default:
        display = String(v);
    }
    out.push({ label: f.label, value: display });
  }
  return out;
}

export { INTENT_REGISTRY };
export type { ParsedAction };
