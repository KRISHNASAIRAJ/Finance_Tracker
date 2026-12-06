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
export function buildAssistantContext() {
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
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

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

/** Parse one utterance via the edge function and validate against the registry. */
export async function parseUtterance(transcript: string): Promise<ParsedAction> {
  const text = transcript.trim();
  if (!text) throw new AssistantParseError('invalid-response', 'Nothing to parse yet.');

  let data: any;
  try {
    const res = await supabase.functions.invoke('ai-assistant', {
      body: { transcript: text, context: buildAssistantContext() },
    });
    if (res.error) throw res.error;
    data = res.data;
  } catch (e) {
    throw new AssistantParseError('network', 'Could not reach the assistant service. Check your connection and try again.');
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
  return {
    intentId,
    fields,
    missing,
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0,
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
