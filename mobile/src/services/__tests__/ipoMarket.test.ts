import {
  buildIpoMarket,
  matchIpoName,
  normalizeIpoName,
  parseGmpCell,
  parseGmpReport,
  parseSubReport,
  parseTimesCell,
  stripHtml,
} from '../ipoMarket';

const GMP_DOC = {
  reportTableData: [
    {
      Name: '<a href="/gmp/mehta-hitech-ipo/2086/" title="Mehta Hitech" target="_parent">Mehta Hitech</a> <span class="badge">IPO</span>',
      GMP: '&#8377;<b>25</b> (10.42%)<br><small><b>4 ↓ / 20 ↑</b></small>',
      'Updated-On': '<small><b>8-Dec 17:06</b></small>',
      '~IPO_Category': 'IPO',
    },
    {
      Name: '<a title="Sobo Films Holdings">Sobo Films Holdings</a>',
      GMP: '&#8377;<b>10</b> (5.00%)',
      'Updated-On': '<small><b>8-Dec 16:00</b></small>',
      '~IPO_Category': 'SME',
    },
    {
      Name: '<a title="Travelstack Tech">Travelstack Tech</a>',
      GMP: '&#8377;<b>--</b> (-%)<br><small><b>0 ↓ / 0 ↑</b></small>',
      'Updated-On': '<small><b>8-Dec 17:54</b></small>',
      '~IPO_Category': 'IPO',
    },
  ],
};

const SUB_DOC = {
  reportTableData: [
    {
      Name: '<a title="Mehta Hitech">Mehta Hitech</a><br><small>GMP:&#8377;<b>25</b></small>',
      Total: '<b>1.31</b><br><small><b>8th Dec 17:06</b></small>',
      QIB: '1.52',
      NII: '1.53',
      SHNI: '1.71',
      BHNI: '1.44',
      RII: '1.09',
      '~IPO_Category': 'IPO',
    },
  ],
};

describe('ipoMarket parsing', () => {
  it('strips the source HTML', () => {
    expect(stripHtml('&#8377;<b>25</b> (10.42%)')).toBe('₹ 25 (10.42%)');
  });

  it('reads the GMP cell, including the unquoted "--" case', () => {
    expect(parseGmpCell(GMP_DOC.reportTableData[0].GMP)).toEqual({ gmp: 25, pct: 10.42 });
    expect(parseGmpCell(GMP_DOC.reportTableData[2].GMP)).toEqual({ gmp: null, pct: null });
  });

  it('reads subscription times cells', () => {
    expect(parseTimesCell('<b>1.31</b><br><small>8th Dec</small>')).toBe(1.31);
    expect(parseTimesCell('-')).toBeNull();
  });

  it('drops SME rows and keeps the update stamp', () => {
    const rows = parseGmpReport(GMP_DOC);
    expect(rows.map((r) => r.name)).toEqual(['Mehta Hitech', 'Travelstack Tech']);
    expect(rows[0].updatedAt).toBe('8-Dec 17:06');
  });

  it('parses category-wise subscription with its as-of time', () => {
    const [row] = parseSubReport(SUB_DOC);
    expect(row).toMatchObject({
      name: 'Mehta Hitech',
      total: 1.31,
      qib: 1.52,
      shni: 1.71,
      retail: 1.09,
      asOf: '8th Dec 17:06',
    });
  });
});

describe('ipoMarket matching', () => {
  it('normalises legal suffixes and punctuation', () => {
    expect(normalizeIpoName('Mehta Hitech Limited')).toBe(normalizeIpoName('Mehta Hitech'));
    expect(normalizeIpoName('Foodlink F&B Holdings (India) Limited')).toBe('foodlinkfbholdings');
  });

  it('prefers an exact match and falls back to the longest prefix', () => {
    expect(matchIpoName('Veritas Finance Limited', ['Veritas Finance'])).toBe(0);
    expect(matchIpoName('Gujarat Victory Forgings Limited', ['Gujarat Victory Forging'])).toBe(0);
    expect(
      matchIpoName('Mehta Hitech Industries Limited', ['Milestone Gears', 'Mehta Hitech']),
    ).toBe(1);
    // Too short to prefix-match: never grab an unrelated issue.
    expect(matchIpoName('AB', ['AB Infrabuild Limited'])).toBe(-1);
  });

  it('joins both reports onto the calendar by ipo id', () => {
    const market = buildIpoMarket(
      [{ id: 'mehta', name: 'Mehta Hitech Industries Limited' }],
      parseGmpReport(GMP_DOC),
      parseSubReport(SUB_DOC),
    );
    expect(market.mehta).toMatchObject({
      gmp: 25,
      gmpPct: 10.42,
      gmpUpdatedAt: '8-Dec 17:06',
    });
    expect(market.mehta.subscription).toMatchObject({
      total: 1.31,
      qib: 1.52,
      retail: 1.09,
      asOf: '8th Dec 17:06',
    });
  });

  it('omits issues that neither report knows', () => {
    expect(buildIpoMarket([{ id: 'x', name: 'Unknown Issue Limited' }], [], [])).toEqual({});
  });
});
