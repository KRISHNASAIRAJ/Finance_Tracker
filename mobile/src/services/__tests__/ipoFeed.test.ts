import { mapFeedDocument, mapFeedIssue, ipoStatusOf, todayIst, type Ipo } from '../ipoFeed';

const RAW_MAINBOARD = {
  id: 'acmeindustries',
  name: 'Acme Industries Limited',
  board: 'Mainboard',
  exchanges: ['NSE', 'BSE'],
  symbol: { nse: 'ACME', bse: null },
  price_band: { min: 100, max: 110, text: '₹100–110', currency: 'INR' },
  lot_size: 135,
  min_investment: 14850,
  dates: { open: '2026-12-08', close: '2026-12-10', allotment: '2026-12-11', listing: '2026-12-15' },
  prospectus: { rhp: 'https://example.test/rhp.pdf', drhp: null },
};

const IPO: Ipo = {
  id: 'acmeindustries',
  name: 'Acme Industries Limited',
  board: 'Mainboard',
  exchanges: ['NSE'],
  symbol: 'ACME',
  priceBand: '₹100–110',
  lotSize: 135,
  minInvestmentPaise: 1485000,
  openDate: '2026-12-08',
  closeDate: '2026-12-10',
  allotmentDate: '2026-12-11',
  listingDate: '2026-12-15',
  rhpUrl: null,
};

describe('ipoFeed mapping', () => {
  it('maps a mainboard issue with money in paise', () => {
    const ipo = mapFeedIssue(RAW_MAINBOARD);
    expect(ipo).not.toBeNull();
    expect(ipo?.id).toBe('acmeindustries');
    expect(ipo?.board).toBe('Mainboard');
    expect(ipo?.symbol).toBe('ACME');
    expect(ipo?.minInvestmentPaise).toBe(1485000);
    expect(ipo?.allotmentDate).toBe('2026-12-11');
    expect(ipo?.rhpUrl).toBe('https://example.test/rhp.pdf');
  });

  it('drops SME issues entirely', () => {
    expect(mapFeedIssue({ ...RAW_MAINBOARD, board: 'SME' })).toBeNull();
  });

  it('drops rows without a bidding window', () => {
    expect(mapFeedIssue({ ...RAW_MAINBOARD, dates: { open: '2026-12-08' } })).toBeNull();
  });

  it('falls back to lot × upper band when min_investment is missing', () => {
    const ipo = mapFeedIssue({ ...RAW_MAINBOARD, min_investment: null });
    expect(ipo?.minInvestmentPaise).toBe(135 * 110 * 100);
  });

  it('parses a document into mainboard issues only', () => {
    const list = mapFeedDocument({
      issues: [RAW_MAINBOARD, { ...RAW_MAINBOARD, id: 'sme', board: 'SME' }],
    });
    expect(list.map((i) => i.id)).toEqual(['acmeindustries']);
  });
});

describe('ipoStatusOf', () => {
  it('recomputes the stage from dates', () => {
    expect(ipoStatusOf(IPO, '2026-12-07')).toBe('upcoming');
    expect(ipoStatusOf(IPO, '2026-12-08')).toBe('open');
    expect(ipoStatusOf(IPO, '2026-12-10')).toBe('open');
    expect(ipoStatusOf(IPO, '2026-12-11')).toBe('awaiting');
    expect(ipoStatusOf(IPO, '2026-12-15')).toBe('listed');
  });

  it('stays awaiting after the close when no listing date is known', () => {
    expect(ipoStatusOf({ ...IPO, listingDate: null }, '2026-12-20')).toBe('awaiting');
  });
});

describe('todayIst', () => {
  it('uses the IST calendar day, not UTC', () => {
    // 2026-12-07T19:00Z = 2026-12-08 00:30 IST
    expect(todayIst(Date.parse('2026-12-07T19:00:00Z'))).toBe('2026-12-08');
  });
});
