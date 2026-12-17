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
export function fetchHoldingHistory(
  holding: { type: string; symbol: string; schemeCode?: string },
  force = false,
): Promise<HistoryPoint[]> {
  if (holding.type === 'mf') {
    if (holding.schemeCode) return fetchMfNavHistory(holding.schemeCode, force);
    return fetchEquityPriceHistory(holding.symbol, force);
  }
  return fetchEquityPriceHistory(holding.symbol, force);
}
