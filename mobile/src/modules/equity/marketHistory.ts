/**
 * marketHistory — real NAV/price history for one holding, from free APIs.
 *
 * - Mutual funds: mfapi.in by scheme code (no key).
 * - Equity / ETF: Yahoo Finance chart endpoint (no key).
 *
 * Results are cached on the device for a day so opening a holding is instant
 * and offline-safe; a failed fetch returns the cache (or an empty list) and
 * never blocks the screen.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

/** One day of history. `value` is in paise (NAV or close × 100). */
export interface HistoryPoint {
  date: string; // YYYY-MM-DD
  value: number;
}

const CACHE_PREFIX = 'meridian-market-history-v1:';
/** Resolved scheme code per normalized fund name ('' = looked up, no match). */
const SCHEME_CACHE_PREFIX = 'meridian-mf-scheme-v1:';
const CACHE_TTL_MS = 24 * 3600 * 1000;
const FETCH_TIMEOUT_MS = 12000;

interface CacheEntry {
  at: number;
  points: HistoryPoint[];
}

function validPoint(p: HistoryPoint): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.value) && p.value > 0;
}

/** mfapi.in rows: `DD-MM-YYYY` newest first → oldest-first ISO points. */
export function parseMfApiHistory(json: unknown): HistoryPoint[] {
  const rows = Array.isArray((json as { data?: unknown })?.data)
    ? ((json as { data: Array<Record<string, unknown>> }).data)
    : [];
  const out: HistoryPoint[] = [];
  for (const row of rows) {
    const [d, m, y] = String(row?.date ?? '').split('-');
    const nav = Number(row?.nav);
    if (!d || !m || !y || !Number.isFinite(nav) || nav <= 0) continue;
    out.push({ date: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, value: Math.round(nav * 100) });
  }
  return out.reverse();
}

/** Yahoo chart rows: unix timestamps + closes → ISO points (nulls dropped). */
export function parseYahooHistory(json: unknown): HistoryPoint[] {
  const result = (json as any)?.chart?.result?.[0];
  const stamps: number[] = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const closes: Array<number | null> = result?.indicators?.quote?.[0]?.close ?? [];
  const out: HistoryPoint[] = [];
  for (let i = 0; i < stamps.length; i++) {
    const close = closes[i];
    if (close == null || !Number.isFinite(close) || close <= 0) continue;
    out.push({
      date: new Date(stamps[i] * 1000).toISOString().slice(0, 10),
      value: Math.round(close * 100),
    });
  }
  return out;
}

async function readCache(key: string): Promise<HistoryPoint[] | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry;
    if (!Array.isArray(entry?.points) || entry.points.length === 0) return null;
    return entry.points.filter(validPoint);
  } catch {
    return null;
  }
}

async function writeCache(key: string, points: HistoryPoint[]): Promise<void> {
  if (points.length === 0) return;
  try {
    await AsyncStorage.setItem(
      CACHE_PREFIX + key,
      JSON.stringify({ at: Date.now(), points } satisfies CacheEntry),
    );
  } catch {
    /* cache is best-effort */
  }
}

async function cachedFetch(key: string, url: string, force: boolean): Promise<HistoryPoint[]> {
  // Fresh cache wins unless a refresh was asked for.
  if (!force) {
    try {
      const raw = await AsyncStorage.getItem(CACHE_PREFIX + key);
      if (raw) {
        const entry = JSON.parse(raw) as CacheEntry;
        if (Date.now() - entry.at < CACHE_TTL_MS && Array.isArray(entry.points) && entry.points.length > 0) {
          return entry.points.filter(validPoint);
        }
      }
    } catch {
      /* fall through to the network */
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'Meridian/1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const points = key.startsWith('mf:')
      ? parseMfApiHistory(json)
      : parseYahooHistory(json);
    if (points.length > 0) await writeCache(key, points);
    return points.length > 0 ? points : (await readCache(key)) ?? [];
  } catch {
    // Offline / rate-limited: the cached history still renders.
    return (await readCache(key)) ?? [];
  } finally {
    clearTimeout(timer);
  }
}

/** Full NAV history of a mutual fund by its scheme code (oldest first). */
export function fetchMfNavHistory(schemeCode: string, force = false): Promise<HistoryPoint[]> {
  const code = (schemeCode || '').trim();
  if (!code) return Promise.resolve([]);
  return cachedFetch(`mf:${code}`, `https://api.mfapi.in/mf/${encodeURIComponent(code)}`, force);
}

/** Five years of daily closes for an equity/ETF symbol (oldest first). */
export function fetchEquityPriceHistory(symbol: string, force = false): Promise<HistoryPoint[]> {
  const raw = (symbol || '').trim().toUpperCase();
  if (!raw) return Promise.resolve([]);
  // Kite symbols are bare (RELIANCE); Yahoo needs the NSE suffix.
  const yahooSymbol = /\.(NS|BO)$/.test(raw) ? raw : `${raw}.NS`;
  return cachedFetch(
    `eq:${yahooSymbol}`,
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=5y&interval=1d`,
    force,
  );
}

/** History for any holding, choosing the right feed from its type. */
export async function fetchHoldingHistory(
  holding: { type: string; symbol: string; schemeCode?: string; name?: string; amc?: string },
  force = false,
): Promise<HistoryPoint[]> {
  if (holding.type === 'mf') {
    if (holding.schemeCode) return fetchMfNavHistory(holding.schemeCode, force);
    // A manually added fund often has no scheme code: resolve it from the
    // name so the performance chart is not silently missing.
    if (holding.name) {
      const scheme = await resolveMfSchemeCode(holding.name, holding.amc);
      if (scheme) return fetchMfNavHistory(scheme, force);
    }
    // No scheme code and no confident name match: an ISIN is not a Yahoo
    // symbol, so there is nothing honest to chart.
    return [];
  }
  return fetchEquityPriceHistory(holding.symbol, force);
}

/** Plan/option noise that must not decide which fund a name is. */
const SCHEME_NOISE = new Set([
  'fund', 'scheme', 'plan', 'option', 'growth', 'direct', 'regular', 'dividend',
  'idcw', 'payout', 'reinvestment', 'open', 'ended', 'the', 'of', 'and', 'sip',
]);

/** Significant tokens of a fund name: "Parag Parikh ELSS Tax Saver (SIP)". */
export function schemeTokens(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .replace(/\(.*?\)/g, ' ')
      .replace(/[^a-z0-9 ]/g, ' ')
      .split(/\s+/)
      .filter((t) => t && !SCHEME_NOISE.has(t) && !/^\d+$/.test(t)),
  );
}

/**
 * The scheme code for a fund among mfapi.in search hits.
 *
 * Every significant token of the fund name must appear in the scheme name, so
 * a different fund is never picked. Among the real matches the direct-growth
 * plan wins (the plan the portfolio tracks), then the first hit.
 */
export function pickBestScheme(
  name: string,
  candidates: Array<{ schemeCode: number | string; schemeName: string }>,
): string | null {
  const target = schemeTokens(name);
  if (target.size === 0) return null;
  let best: { code: string; rank: number } | null = null;
  for (const c of candidates) {
    const tokens = schemeTokens(String(c.schemeName ?? ''));
    let hit = 0;
    for (const t of target) if (tokens.has(t)) hit++;
    if (hit < target.size) continue;
    const n = String(c.schemeName ?? '').toLowerCase();
    const rank = (n.includes('direct') ? 2 : 0) + (n.includes('growth') ? 1 : 0);
    const code = String(c.schemeCode ?? '').trim();
    if (!code) continue;
    if (!best || rank > best.rank) best = { code, rank };
  }
  return best?.code ?? null;
}

/**
 * The mfapi.in scheme code for a fund name, cached (a search is one network
 * call per name ever). Returns null when nothing matches.
 */
export async function resolveMfSchemeCode(name: string, amc?: string): Promise<string | null> {
  const query = (name || '').trim();
  if (!query) return null;
  const key = [...schemeTokens(`${amc ?? ''} ${query}`)].sort().join('-');
  if (!key) return null;
  try {
    const cached = await AsyncStorage.getItem(SCHEME_CACHE_PREFIX + key);
    if (cached !== null) return cached || null;
  } catch {
    /* cache is best-effort */
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`https://api.mfapi.in/mf/search?q=${encodeURIComponent(query)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'Meridian/1.0' },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const candidates = (Array.isArray(json) ? json : [])
      .filter(
        (c: { schemeCode?: unknown; schemeName?: unknown }) =>
          c && c.schemeCode != null && c.schemeName,
      )
      .map((c: { schemeCode: number | string; schemeName: string }) => ({
        schemeCode: c.schemeCode,
        schemeName: String(c.schemeName),
      }));
    const code = pickBestScheme(`${amc ?? ''} ${query}`, candidates);
    try {
      await AsyncStorage.setItem(SCHEME_CACHE_PREFIX + key, code ?? '');
    } catch {
      /* cache is best-effort */
    }
    return code;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
