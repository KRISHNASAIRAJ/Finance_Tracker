/**
 * aiServices — Groq-backed AI assistants: Card T&C Q&A and portfolio recommendations with rate limiting.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabaseClient';

const RATE_LIMIT_KEY_TNC = 'meridian_ai_tnc_calls';
const DAILY_LIMIT_TNC = 30;

async function checkDailyLimit(key: string, limit: number): Promise<boolean> {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const raw = await AsyncStorage.getItem(key);
    const data: { date: string; count: number } = raw
      ? JSON.parse(raw)
      : { date: today, count: 0 };
    if (data.date !== today) {
      await AsyncStorage.setItem(key, JSON.stringify({ date: today, count: 1 }));
      return true;
    }
    if (data.count >= limit) {
      return false;
    }
    data.count += 1;
    await AsyncStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return true;
  }
}

export interface CardTnCResponse {
  answer: string;
  disclaimer: string;
  error?: string;
}

export async function askCardTnC(query: string, documentId?: string, transactionsCtx?: string, financeCtx?: string): Promise<CardTnCResponse> {
  const allowed = await checkDailyLimit(RATE_LIMIT_KEY_TNC, DAILY_LIMIT_TNC);
  if (!allowed) {
    return {
      answer: 'You\'ve reached the daily AI query limit (30/day). Try again tomorrow.',
      disclaimer: 'Based on publicly available card information.',
    };
  }

  try {
    const body: any = { query };
    if (documentId) {
      body.document_id = documentId;
    }
    if (transactionsCtx) {
      body.transactions_ctx = transactionsCtx;
    }
    if (financeCtx) {
      body.finance_ctx = financeCtx;
    }

    const { data, error } = await supabase.functions.invoke('ai-tnc-query', {
      body,
    });

    if (error || !data) {
      return {
        answer: 'Sorry, I couldn\'t process your question. Please try again.',
        disclaimer: 'Based on publicly available card information.',
        error: error?.message,
      };
    }

    return data as CardTnCResponse;
  } catch (e: any) {
    return {
      answer: 'Sorry, the AI service is temporarily unavailable.',
      disclaimer: 'Based on publicly available card information.',
      error: e?.message,
    };
  }
}

interface PortfolioHolding {
  symbol?: string;
  name?: string;
  type: string;
  quantity: number;
  avgPrice: number;
  currentPrice: number;
  allocation?: string;
}

interface PortfolioGoal {
  name: string;
  target: number;
  current: number;
  dueDate?: string;
}

export interface MealFoodItem {
  name: string;
  quantity: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MealAnalysisResult {
  items: MealFoodItem[];
  message: string;
  hasQuestions: boolean;
  isComplete: boolean;
  error?: string;
}

/**
 * AI payload hygiene — the edge function returns model output verbatim, so
 * items can arrive with string numbers, missing names, or null entries.
 * Every meal screen assumed well-formed items (`.trim()`, `.toString()`,
 * reduce), so one malformed item could crash the confirm/chat screens.
 * Normalize at the service boundary instead: coerce numbers, default
 * strings, drop unusable rows.
 */
function toMealNum(v: unknown): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : 0;
}

export function normalizeMealItems(raw: unknown): MealFoodItem[] {
  if (!Array.isArray(raw)) return [];
  const out: MealFoodItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const it = r as Record<string, unknown>;
    const name = typeof it.name === 'string' ? it.name.trim() : '';
    if (!name) continue;
    out.push({
      name,
      quantity: typeof it.quantity === 'string' ? it.quantity : String(it.quantity ?? ''),
      calories: Math.round(toMealNum(it.calories)),
      protein: toMealNum(it.protein),
      carbs: toMealNum(it.carbs),
      fat: toMealNum(it.fat),
    });
  }
  return out;
}

export function normalizeMealResult(raw: unknown): MealAnalysisResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    items: normalizeMealItems(r.items),
    message: typeof r.message === 'string' ? r.message : '',
    hasQuestions: r.hasQuestions === true,
    isComplete: r.isComplete !== false,
    ...(typeof r.error === 'string' ? { error: r.error } : {}),
  };
}

export function normalizeMealManageResult(raw: unknown): MealManageResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const changes: ProposedChange[] = [];
  if (Array.isArray(r.proposedChanges)) {
    for (const c of r.proposedChanges) {
      if (!c || typeof c !== 'object') continue;
      const ch = c as Record<string, unknown>;
      const type = ch.type === 'add' || ch.type === 'modify' || ch.type === 'delete' ? ch.type : null;
      if (!type) continue;
      changes.push({
        type,
        entryId: typeof ch.entryId === 'string' ? ch.entryId : undefined,
        mealType:
          ch.mealType === 'breakfast' || ch.mealType === 'lunch' || ch.mealType === 'snack' || ch.mealType === 'dinner'
            ? ch.mealType
            : undefined,
        reason: typeof ch.reason === 'string' ? ch.reason : '',
        items: normalizeMealItems(ch.items),
      });
    }
  }
  return {
    message: typeof r.message === 'string' ? r.message : '',
    proposedChanges: changes,
    hasQuestions: r.hasQuestions === true,
    isComplete: r.isComplete !== false,
    ...(typeof r.error === 'string' ? { error: r.error } : {}),
  };
}

export interface ProposedChange {
  type: 'add' | 'modify' | 'delete';
  entryId?: string;
  mealType?: 'breakfast' | 'lunch' | 'snack' | 'dinner';
  reason: string;
  items: MealFoodItem[];
}

export interface MealManageResult {
  message: string;
  proposedChanges: ProposedChange[];
  hasQuestions: boolean;
  isComplete: boolean;
  error?: string;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

const RATE_LIMIT_KEY_MEAL = 'meridian_ai_meal_calls';
const DAILY_LIMIT_MEAL = 50;

async function checkMealLimit(): Promise<boolean> {
  return checkDailyLimit(RATE_LIMIT_KEY_MEAL, DAILY_LIMIT_MEAL);
}

async function mealInvoke(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('ai-meal-log', { body });
  if (error || !data) {
    return { data: null, errMsg: error?.message || 'No data returned' };
  }
  return { data, errMsg: null };
}

export async function analyzeMealImage(
  base64Image: string,
  conversation?: ConversationTurn[],
  healthProfile?: string,
  todayContext?: string,
): Promise<MealAnalysisResult> {
  const allowed = await checkMealLimit();
  if (!allowed) {
    return { items: [], message: 'Daily AI query limit reached (50/day). Try again tomorrow.', hasQuestions: false, isComplete: true };
  }

  try {
    const body: Record<string, unknown> = {
      image: base64Image,
      healthProfile: healthProfile || '',
      todayContext: todayContext || '',
    };
    if (conversation && conversation.length > 0) {
      body.conversation = conversation;
    }

    const r = await mealInvoke(body);
    if (r.errMsg || !r.data) {
      return { items: [], message: `AI analysis failed: ${r.errMsg}`, hasQuestions: false, isComplete: true, error: r.errMsg };
    }

    return normalizeMealResult(r.data);
  } catch (e: any) {
    return { items: [], message: `AI service error: ${e?.message || 'Unknown error'}`, hasQuestions: false, isComplete: true, error: e?.message };
  }
}

export async function analyzeMealText(
  description: string,
  conversation?: ConversationTurn[],
  healthProfile?: string,
  todayContext?: string,
): Promise<MealAnalysisResult> {
  const allowed = await checkMealLimit();
  if (!allowed) {
    return { items: [], message: 'Daily AI query limit reached (50/day). Try again tomorrow.', hasQuestions: false, isComplete: true };
  }

  try {
    const body: Record<string, unknown> = {
      text: description,
      healthProfile: healthProfile || '',
      todayContext: todayContext || '',
    };
    if (conversation && conversation.length > 0) {
      body.conversation = conversation;
    }

    const r = await mealInvoke(body);
    if (r.errMsg || !r.data) {
      return { items: [], message: `AI analysis failed: ${r.errMsg}`, hasQuestions: false, isComplete: true, error: r.errMsg };
    }

    return normalizeMealResult(r.data);
  } catch (e: any) {
    return { items: [], message: `AI service error: ${e?.message || 'Unknown error'}`, hasQuestions: false, isComplete: true, error: e?.message };
  }
}

export async function analyzeMealManage(
  userRequest: string,
  todayContext: string,
  healthProfile?: string,
  conversation?: ConversationTurn[],
  currentItems?: MealFoodItem[],
): Promise<MealManageResult> {
  const allowed = await checkMealLimit();
  if (!allowed) {
    return { message: 'Daily AI query limit reached (50/day). Try again tomorrow.', proposedChanges: [], hasQuestions: false, isComplete: true };
  }

  try {
    const body: Record<string, unknown> = {
      manageMode: true,
      text: userRequest,
      todayContext,
      healthProfile: healthProfile || '',
    };
    if (conversation && conversation.length > 0) {
      body.conversation = conversation;
    }
    if (currentItems && currentItems.length > 0) {
      body.currentItems = currentItems;
    }

    const r = await mealInvoke(body);
    if (r.errMsg || !r.data) {
      return { message: `AI analysis failed: ${r.errMsg}`, proposedChanges: [], hasQuestions: false, isComplete: true, error: r.errMsg };
    }

    return normalizeMealManageResult(r.data);
  } catch (e: any) {
    return { message: `AI service error: ${e?.message || 'Unknown error'}`, proposedChanges: [], hasQuestions: false, isComplete: true, error: e?.message };
  }
}

export interface PortfolioRecResponse {
  summary: string;
  recommendations: Array<{
    action: string;
    asset: string;
    reason: string;
    priority: string;
  }>;
  question?: string;
  disclaimer: string;
  error?: string;
}

export async function askPortfolioRecommend(
  holdings: PortfolioHolding[],
  goals: PortfolioGoal[],
  query?: string
): Promise<PortfolioRecResponse> {
  const allowed = await checkDailyLimit('meridian_ai_portfolio_calls', 50);
  if (!allowed) {
    return {
      summary: 'You\'ve reached the daily portfolio recommendation limit (50/day).',
      recommendations: [],
      disclaimer: 'For informational purposes only. This is not investment advice.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke('ai-portfolio-recommend', {
      body: { holdings, goals, query },
    });

    if (error || !data) {
      let body: Partial<PortfolioRecResponse> = {};
      if (error && typeof (error as any).context?.json === 'function') {
        try {
          body = await (error as any).context.json();
        } catch {
          body = {};
        }
      }
      return {
        summary: body.summary || 'Sorry, I couldn\'t analyze your portfolio. Please try again.',
        recommendations: body.recommendations || [],
        question: body.question,
        disclaimer: body.disclaimer || 'For informational purposes only. This is not investment advice.',
        error: error?.message,
      };
    }

    const result = data as PortfolioRecResponse;
    return {
      summary: result.summary || 'Analysis complete.',
      recommendations: Array.isArray(result.recommendations) ? result.recommendations : [],
      question: result.question,
      disclaimer: result.disclaimer || 'For informational purposes only. This is not investment advice.',
    };
  } catch (e: any) {
    return {
      summary: 'Sorry, the AI service is temporarily unavailable.',
      recommendations: [],
      disclaimer: 'For informational purposes only. This is not investment advice.',
      error: e?.message,
    };
  }
}

// --- Daily Report ---

export interface DailyReportSection {
  title: string;
  body: string;
}

export interface DailyReportContent {
  headline: string;
  summary: string;
  sections: DailyReportSection[];
  disclaimer: string;
}

export interface DailyReport {
  id: string;
  reportDate: string;
  mode: 'evening' | 'morning';
  content: DailyReportContent;
}

/**
 * Fetch the latest daily reports from Supabase (pulled by cron). Optionally
 * ask the edge function to generate today's report on demand (manual trigger).
 */
export async function fetchDailyReports(): Promise<DailyReport[]> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) return [];

  const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
  const today = istNow.toISOString().split('T')[0];
  const { data, error } = await supabase
    .from('daily_reports')
    .select('id, report_date, mode, content')
    .eq('user_id', userId)
    .gte('report_date', new Date(Date.parse(today) - 3 * 86400000).toISOString().split('T')[0])
    .order('report_date', { ascending: false });

  if (error || !data) return [];

  return (data as Array<Record<string, unknown>>).map((r) => ({
    id: r.id as string,
    reportDate: r.report_date as string,
    mode: (r.mode as 'evening' | 'morning') ?? 'evening',
    content: (r.content as DailyReportContent) ?? { headline: '', summary: '', sections: [], disclaimer: '' },
  }));
}

/**
 * Trigger an on-demand daily report generation. Returns a human-readable
 * failure reason on failure (or null on success) — the edge function reports
 * per-user failures honestly (db_failed / ai_failed / etc).
 */
export async function triggerDailyReport(
  mode: 'evening' | 'morning'
): Promise<{ ok: boolean; reason: string | null }> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) return { ok: false, reason: 'Not signed in — tap Generate after the app syncs.' };

  try {
    const { data, error } = await supabase.functions.invoke('ai-daily-report', {
      body: { mode, user_id: userId },
    });
    if (error) return { ok: false, reason: `Server error: ${error.message}` };

    const results = (data as { ok?: boolean; results?: Array<Record<string, unknown>> }) ?? {};
    const mine = Array.isArray(results.results) ? results.results[0] : undefined;
    if (mine?.skipped) return { ok: true, reason: null };
    if (mine?.error) {
      const detail = typeof mine.detail === 'string' ? ` (${mine.detail})` : '';
      return { ok: false, reason: `Report failed: ${mine.error}${detail}` };
    }
    if (results.ok === false) return { ok: false, reason: 'Report failed on the server. Try again in a minute.' };
    return { ok: true, reason: null };
  } catch (e: any) {
    return { ok: false, reason: e?.message ? `Network error: ${e.message}` : 'Network error — check your connection.' };
  }
}
