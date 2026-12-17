/**
 * marketHistory — real NAV/price history for a holding, cached on device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  fetchEquityPriceHistory,
  fetchHoldingHistory,
  fetchMfNavHistory,
  parseMfApiHistory,
  parseYahooHistory,
  pickBestScheme,
} from '../marketHistory';

const MF_JSON = {
  meta: { scheme_code: 120503 },
  data: [
    { date: '18-12-2026', nav: '55.1200' },
    { date: '17-12-2026', nav: '54.9800' },
    { date: '01-01-2020', nav: '20.0000' },
    { date: 'bad', nav: 'x' },
  ],
};

const YAHOO_JSON = {
  chart: {
    result: [
      {
        timestamp: [1577836800, 1609459200, 1640995200],
        indicators: { quote: [{ close: [100.5, null, 250.25] }] },
      },
    ],
  },
};

function mockFetchOnce(json: unknown, ok = true) {
  (global as any).fetch = jest.fn(async () => ({
    ok,
    status: ok ? 200 : 429,
    json: async () => json,
  }));
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.restoreAllMocks();
});

describe('parsers', () => {
  it('turns mfapi rows into oldest-first ISO paise points', () => {
    expect(parseMfApiHistory(MF_JSON)).toEqual([
      { date: '2020-01-01', value: 2000 },
      { date: '2026-12-17', value: 5498 },
      { date: '2026-12-18', value: 5512 },
    ]);
  });

  it('drops null Yahoo closes and keeps valid days', () => {
    expect(parseYahooHistory(YAHOO_JSON)).toEqual([
      { date: '2020-01-01', value: 10050 },
      { date: '2022-01-01', value: 25025 },
    ]);
  });

  it('handles a malformed payload without throwing', () => {
    expect(parseMfApiHistory(null)).toEqual([]);
    expect(parseYahooHistory({})).toEqual([]);
  });
});

describe('fetching + cache', () => {
  it('returns nothing for a missing scheme code', async () => {
    expect(await fetchMfNavHistory('')).toEqual([]);
  });

  it('fetches once then serves the cache', async () => {
    mockFetchOnce(MF_JSON);
    const first = await fetchMfNavHistory('120503');
    const second = await fetchMfNavHistory('120503');
    expect(first).toEqual(second);
    expect((global as any).fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to the cache when the network fails', async () => {
    mockFetchOnce(MF_JSON);
    await fetchMfNavHistory('120503');
    (global as any).fetch = jest.fn(async () => {
      throw new Error('offline');
    });
    expect(await fetchMfNavHistory('120503', true)).toHaveLength(3);
  });

  it('uses the NSE suffix for a bare equity symbol', async () => {
    mockFetchOnce(YAHOO_JSON);
    await fetchEquityPriceHistory('RELIANCE');
    const url = (global as any).fetch.mock.calls[0][0] as string;
    expect(url).toContain('RELIANCE.NS');
  });

  it('routes a mutual fund holding with a scheme code to mfapi', async () => {
    mockFetchOnce(MF_JSON);
    await fetchHoldingHistory({ type: 'mf', symbol: 'X', schemeCode: '120503' });
    expect((global as any).fetch.mock.calls[0][0]).toContain('api.mfapi.in');
  });

  it('resolves a missing scheme code from the fund name', async () => {
    // A manually added fund has no scheme code: the search endpoint finds it
    // instead of leaving the performance chart empty.
    const search = [
      { schemeCode: 120503, schemeName: 'Parag Parikh ELSS Tax Saver Fund - Direct Plan - Growth' },
      { schemeCode: 999999, schemeName: 'Some Other Fund - Direct Plan - Growth' },
    ];
    (global as any).fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => search })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => MF_JSON });
    const points = await fetchHoldingHistory({
      type: 'mf',
      symbol: 'INF879O01100',
      name: 'Parag Parikh ELSS Tax Saver',
      amc: 'Parag Parikh',
    });
    expect(points.length).toBeGreaterThan(0);
    expect((global as any).fetch.mock.calls[1][0]).toContain('/mf/120503');
  });

  it('never picks a different fund with a matching word', () => {
    expect(
      pickBestScheme('Parag Parikh ELSS Tax Saver', [
        { schemeCode: 1, schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth' },
        { schemeCode: 2, schemeName: 'HDFC ELSS Tax Saver Fund - Direct Plan - Growth' },
      ]),
    ).toBeNull();
  });
});
