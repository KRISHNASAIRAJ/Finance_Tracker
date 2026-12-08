/**
 * ipoMarket — live GMP and subscription figures for the IPO calendar.
 *
 * Source: InvestorGain's public report JSON (free, no key, CORS open,
 * refreshed several times a day). GMP is unofficial grey-market data; the
 * subscription multiples are what the exchanges publish. Everything is
 * display-only and stamped with the source's own update time. SME issues are
 * dropped, exactly like the calendar.
 *
 * The endpoints are the ones InvestorGain's own pages read, so they can
 * change without notice: a failed fetch keeps the last cached figures.
 */

export interface IpoSubscription {
  total: number | null;
  qib: number | null;
  nii: number | null;
  shni: number | null;
  bhni: number | null;
  retail: number | null;
  /** When the exchange figures were last refreshed, as published. */
  asOf: string | null;
}

export interface IpoMarket {
  /** Grey-market premium per share in ₹ (null = not quoted). */
  gmp: number | null;
  /** Premium as a percentage of the upper price band. */
  gmpPct: number | null;
  /** When the GMP reading changed, as published ("8-Dec 16:10"). */
  gmpUpdatedAt: string | null;
  subscription: IpoSubscription | null;
}

export interface IpoGmpRow {
  name: string;
  gmp: number | null;
  gmpPct: number | null;
  updatedAt: string | null;
  category: string | null;
}

export interface IpoSubscriptionRow {
  name: string;
  total: number | null;
  qib: number | null;
  nii: number | null;
  shni: number | null;
  bhni: number | null;
  retail: number | null;
  asOf: string | null;
  category: string | null;
}

/** IST calendar year, so the report URL stays valid across New Year. */
function currentIstYear(nowMs: number = Date.now()): number {
  return new Date(nowMs + 5.5 * 3600000).getUTCFullYear();
}

function reportUrl(reportId: number, year: number): string {
  return `https://webnodejs.investorgain.com/cloud/v2/report/data-read/${reportId}/1/8/${year}/${year}/0/all?search=`;
}

export const IPO_GMP_URL = reportUrl(331, currentIstYear());
export const IPO_SUBSCRIPTION_URL = reportUrl(333, currentIstYear());

/** Strip InvestorGain's inline HTML down to display text. */
export function stripHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#8377;/gi, '₹')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "₹25 (10.42%)" → { gmp: 25, pct: 10.42 }; "--" stays null. */
export function parseGmpCell(value: unknown): { gmp: number | null; pct: number | null } {
  const m = stripHtml(value).match(/₹\s*([\d,.]+)\s*\(\s*(-?[\d.]+)\s*%\s*\)/);
  if (!m) return { gmp: null, pct: null };
  const gmp = Number(m[1].replace(/,/g, ''));
  const pct = Number(m[2]);
  return Number.isFinite(gmp) && Number.isFinite(pct) ? { gmp, pct } : { gmp: null, pct: null };
}

/** First number in a "1.31" / "<b>0.17</b><br>…" cell; "-" → null. */
export function parseTimesCell(value: unknown): number | null {
  const m = stripHtml(value).match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

/** "8th Dec 17:06" / "8-Dec 16:10" → the same text, or null. */
export function parseTimestamp(value: unknown): string | null {
  const m = stripHtml(value).match(/\d{1,2}(?:st|nd|rd|th)?\s*-?\s*[A-Za-z]{3}\s+\d{1,2}:\d{2}/);
  return m ? m[0] : null;
}

/** Company name from the row's anchor title (falls back to stripped text). */
export function parseRowName(value: unknown): string {
  const anchor = String(value ?? '').match(/<a[^>]*title="([^"]+)"/i);
  const raw = anchor ? anchor[1] : stripHtml(value);
  return raw
    .replace(/\s+(IPO|BSE SME|NSE SME|SME|Mainboard|U|O|C|CT)$/i, '')
    .trim();
}

export function parseGmpReport(json: unknown): IpoGmpRow[] {
  const rows = (json as { reportTableData?: unknown } | null)?.reportTableData;
  if (!Array.isArray(rows)) return [];
  const out: IpoGmpRow[] = [];
  for (const raw of rows) {
    const r = raw as Record<string, unknown>;
    const name = parseRowName(r.Name);
    const category = typeof r['~IPO_Category'] === 'string' ? r['~IPO_Category'] : null;
    if (!name || category === 'SME') continue;
    const { gmp, pct } = parseGmpCell(r.GMP);
    out.push({ name, gmp, gmpPct: pct, updatedAt: parseTimestamp(r['Updated-On']), category });
  }
  return out;
}

export function parseSubReport(json: unknown): IpoSubscriptionRow[] {
  const rows = (json as { reportTableData?: unknown } | null)?.reportTableData;
  if (!Array.isArray(rows)) return [];
  const out: IpoSubscriptionRow[] = [];
  for (const raw of rows) {
    const r = raw as Record<string, unknown>;
    const name = parseRowName(r.Name);
    const category = typeof r['~IPO_Category'] === 'string' ? r['~IPO_Category'] : null;
    if (!name || category === 'SME') continue;
    out.push({
      name,
      total: parseTimesCell(r.Total),
      qib: parseTimesCell(r.QIB),
      nii: parseTimesCell(r.NII),
      shni: parseTimesCell(r.SHNI),
      bhni: parseTimesCell(r.BHNI),
      retail: parseTimesCell(r.RII),
      asOf: parseTimestamp(r.Total),
      category,
    });
  }
  return out;
}

/**
 * Keys used for name matching. Legal suffixes, board words and punctuation
 * differ between the calendar (SEBI filings) and InvestorGain (short names).
 */
export function normalizeIpoName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(limited|ltd|ipo|private|pvt)\b/g, ' ')
    .replace(/\(india\)/g, ' ')
    .replace(/\bindia\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Index of the best candidate for `target`: an exact normalised match first,
 * then the longest prefix match (both sides ≥ 6 chars, so "HGS" cannot grab
 * an unrelated issue).
 */
export function matchIpoName(target: string, candidates: string[]): number {
  const n = normalizeIpoName(target);
  if (!n) return -1;
  let exact = -1;
  let prefix = -1;
  let prefixLen = 0;
  candidates.forEach((c, i) => {
    const m = normalizeIpoName(c);
    if (!m) return;
    if (m === n) {
      exact = i;
      return;
    }
    if (n.length >= 6 && m.length >= 6 && (m.startsWith(n) || n.startsWith(m)) && m.length > prefixLen) {
      prefix = i;
      prefixLen = m.length;
    }
  });
  return exact !== -1 ? exact : prefix;
}

/** Join the two reports onto the calendar, keyed by the calendar's IPO id. */
export function buildIpoMarket(
  feed: Array<{ id: string; name: string }>,
  gmpRows: IpoGmpRow[],
  subRows: IpoSubscriptionRow[],
): Record<string, IpoMarket> {
  const gmpNames = gmpRows.map((r) => r.name);
  const subNames = subRows.map((r) => r.name);
  const out: Record<string, IpoMarket> = {};
  for (const ipo of feed) {
    const gi = matchIpoName(ipo.name, gmpNames);
    const si = matchIpoName(ipo.name, subNames);
    const g = gi >= 0 ? gmpRows[gi] : null;
    const s = si >= 0 ? subRows[si] : null;
    if (!g && !s) continue;
    out[ipo.id] = {
      gmp: g?.gmp ?? null,
      gmpPct: g?.gmpPct ?? null,
      gmpUpdatedAt: g?.updatedAt ?? null,
      subscription: s
        ? {
            total: s.total,
            qib: s.qib,
            nii: s.nii,
            shni: s.shni,
            bhni: s.bhni,
            retail: s.retail,
            asOf: s.asOf,
          }
        : null,
    };
  }
  return out;
}

async function fetchReport(url: string, timeoutMs: number): Promise<unknown> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) throw new Error(`IPO market HTTP ${res.status}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Fetch GMP + subscription for the calendar. Throws only when both reports
 * fail; a single failing report still returns the other one.
 */
export async function fetchIpoMarket(
  feed: Array<{ id: string; name: string }>,
  timeoutMs = 15000,
): Promise<Record<string, IpoMarket>> {
  const [gmpRes, subRes] = await Promise.allSettled([
    fetchReport(IPO_GMP_URL, timeoutMs),
    fetchReport(IPO_SUBSCRIPTION_URL, timeoutMs),
  ]);
  if (gmpRes.status === 'rejected' && subRes.status === 'rejected') {
    throw new Error('IPO market data unavailable');
  }
  const gmpRows = gmpRes.status === 'fulfilled' ? parseGmpReport(gmpRes.value) : [];
  const subRows = subRes.status === 'fulfilled' ? parseSubReport(subRes.value) : [];
  return buildIpoMarket(feed, gmpRows, subRows);
}
