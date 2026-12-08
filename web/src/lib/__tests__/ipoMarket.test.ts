import { describe, expect, it } from 'vitest'
import {
  buildIpoMarket,
  matchIpoName,
  normalizeIpoName,
  parseGmpCell,
  parseGmpReport,
  parseSubReport,
  parseTimesCell,
} from '../ipoMarket'

const GMP_DOC = {
  reportTableData: [
    {
      Name: '<a href="/gmp/mehta-hitech-ipo/2086/" title="Mehta Hitech">Mehta Hitech</a> <span class="badge">IPO</span>',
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
      GMP: '&#8377;<b>--</b> (-%)',
      'Updated-On': '<small><b>8-Dec 17:54</b></small>',
      '~IPO_Category': 'IPO',
    },
  ],
}

const SUB_DOC = {
  reportTableData: [
    {
      Name: '<a title="Mehta Hitech">Mehta Hitech</a>',
      Total: '<b>1.31</b><br><small><b>8th Dec 17:06</b></small>',
      QIB: '1.52',
      NII: '1.53',
      SHNI: '1.71',
      BHNI: '1.44',
      RII: '1.09',
      '~IPO_Category': 'IPO',
    },
  ],
}

describe('ipoMarket (web)', () => {
  it('parses GMP and subscription cells, dropping SME', () => {
    expect(parseGmpCell(GMP_DOC.reportTableData[0].GMP)).toEqual({ gmp: 25, pct: 10.42 })
    expect(parseGmpCell(GMP_DOC.reportTableData[2].GMP)).toEqual({ gmp: null, pct: null })
    expect(parseTimesCell('<b>1.31</b><br>8th Dec')).toBe(1.31)
    expect(parseTimesCell('-')).toBeNull()
    expect(parseGmpReport(GMP_DOC).map((r) => r.name)).toEqual(['Mehta Hitech', 'Travelstack Tech'])
    expect(parseSubReport(SUB_DOC)[0]).toMatchObject({
      name: 'Mehta Hitech',
      total: 1.31,
      qib: 1.52,
      asOf: '8th Dec 17:06',
    })
  })

  it('matches short source names to the calendar', () => {
    expect(normalizeIpoName('Mehta Hitech Limited')).toBe(normalizeIpoName('Mehta Hitech'))
    expect(matchIpoName('Gujarat Victory Forgings Limited', ['Gujarat Victory Forging'])).toBe(0)
    expect(matchIpoName('AB', ['AB Infrabuild Limited'])).toBe(-1)
  })

  it('joins both reports onto the calendar', () => {
    const market = buildIpoMarket(
      [{ id: 'mehta', name: 'Mehta Hitech Industries Limited' }],
      parseGmpReport(GMP_DOC),
      parseSubReport(SUB_DOC)
    )
    expect(market.mehta).toMatchObject({
      gmp: 25,
      gmpPct: 10.42,
      gmpUpdatedAt: '8-Dec 17:06',
    })
    expect(market.mehta.subscription).toMatchObject({ total: 1.31, retail: 1.09 })
  })
})
