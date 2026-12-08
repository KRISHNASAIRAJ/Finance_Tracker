/**
 * ipoFeed — the mainboard IPO calendar.
 *
 * Source: rahulgokhale.in's free JSON API (no key, CORS open, updated once a
 * day from NSE/BSE/SEBI filings). SME issues are dropped entirely: this
 * tracker only lists mainboard issues, and only they are ever reminded.
 * Nothing personal leaves the device for this feed, and the list is cached
 * by the IPO store so the screen also works offline.
 */

export interface Ipo {
  /** Stable feed id (normalised company name). */
  id: string;
  name: string;
  board: 'Mainboard';
  exchanges: string[];
  symbol: string | null;
  /** Display band, e.g. "₹211–222". */
  priceBand: string;
  lotSize: number | null;
  /** One lot at the upper band, in paise (project money convention). */
  minInvestmentPaise: number | null;
  /** IST calendar days, YYYY-MM-DD. */
  openDate: string;
  closeDate: string;
  allotmentDate: string | null;
  listingDate: string | null;
  rhpUrl: string | null;
}

export type IpoStatus = 'upcoming' | 'open' | 'awaiting' | 'listed';

export const IPO_FEED_URL = 'https://rahulgokhale.in/api/v1/ipos/latest.json';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function day(v: unknown): string | null {
  const s = str(v);
  return s && DAY_RE.test(s) ? s : null;
}

/** Today as an IST calendar day (YYYY-MM-DD). */
export function todayIst(nowMs: number = Date.now()): string {
  return new Date(nowMs + 5.5 * 3600000).toISOString().slice(0, 10);
}

/**
 * Recomputed from dates on purpose: the feed's own `status` is only valid at
 * its daily update time, so it still says "upcoming" on opening morning.
 */
export function ipoStatusOf(
  ipo: Pick<Ipo, 'openDate' | 'closeDate' | 'listingDate'>,
  today: string = todayIst(),
): IpoStatus {
  if (today < ipo.openDate) return 'upcoming';
  if (today <= ipo.closeDate) return 'open';
  if (ipo.listingDate && today >= ipo.listingDate) return 'listed';
  return 'awaiting';
}

/**
 * Map one feed issue. Returns null for SME issues (never listed, never
 * reminded) and for rows without a bidding window.
 */
export function mapFeedIssue(raw: unknown): Ipo | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.board !== 'Mainboard') return null;

  const dates = (r.dates ?? {}) as Record<string, unknown>;
  const open = day(dates.open);
  const close = day(dates.close);
  if (!open || !close) return null;

  const name = str(r.name);
  if (!name) return null;
  const id = str(r.id) ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (!id) return null;

  const band = (r.price_band ?? {}) as Record<string, unknown>;
  const lotSize = num(r.lot_size);
  const upper = num(band.max) ?? num(band.min);
  const minRupees = num(r.min_investment) ?? (lotSize !== null && upper !== null ? lotSize * upper : null);

  const symbol = (r.symbol ?? {}) as Record<string, unknown>;
  const exchanges = Array.isArray(r.exchanges)
    ? r.exchanges.filter((e): e is string => typeof e === 'string')
    : [];
  const prospectus = (r.prospectus ?? {}) as Record<string, unknown>;

  return {
    id,
    name,
    board: 'Mainboard',
    exchanges,
    symbol: str(symbol.nse) ?? str(symbol.bse),
    priceBand: str(band.text) ?? '',
    lotSize,
    minInvestmentPaise: minRupees !== null ? Math.round(minRupees * 100) : null,
    openDate: open,
    closeDate: close,
    allotmentDate: day(dates.allotment),
    listingDate: day(dates.listing),
    rhpUrl: str(prospectus.rhp) ?? str(prospectus.drhp),
  };
}

/** Parse the feed document into mainboard issues only. */
export function mapFeedDocument(json: unknown): Ipo[] {
  const issues = (json as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(issues)) return [];
  const out: Ipo[] = [];
  for (const issue of issues) {
    const ipo = mapFeedIssue(issue);
    if (ipo) out.push(ipo);
  }
  return out;
}

/** Download and parse the calendar. Throws on network / HTTP errors. */
export async function fetchIpos(timeoutMs = 15000): Promise<Ipo[]> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(IPO_FEED_URL, {
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) throw new Error(`IPO feed HTTP ${res.status}`);
    return mapFeedDocument(await res.json());
  } finally {
    if (timer) clearTimeout(timer);
  }
}
