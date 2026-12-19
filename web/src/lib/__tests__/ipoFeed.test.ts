import { describe, expect, it } from 'vitest'
import { ipoStatusOf, mapFeedDocument, mapFeedIssue, todayIst, type Ipo } from '../ipoFeed'

const RAW_MAINBOARD = {
  id: 'acmeindustries',
  name: 'Acme Industries Limited',
  board: 'Mainboard',
  exchanges: ['NSE'],
  symbol: { nse: 'ACME', bse: null },
  price_band: { min: 100, max: 110, text: '₹100–110' },
  lot_size: 135,
  min_investment: 14850,
  dates: { open: '2026-12-08', close: '2026-12-10', allotment: '2026-12-11', listing: '2026-12-15' },
  prospectus: { rhp: null, drhp: null },
}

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
}

describe('ipoFeed (web)', () => {
  it('maps mainboard issues and drops SME', () => {
    expect(mapFeedIssue(RAW_MAINBOARD)?.minInvestmentPaise).toBe(1485000)
    expect(mapFeedIssue({ ...RAW_MAINBOARD, board: 'SME' })).toBeNull()
    expect(
      mapFeedDocument({ issues: [RAW_MAINBOARD, { ...RAW_MAINBOARD, id: 'sme', board: 'SME' }] }).map(
        (i) => i.id
      )
    ).toEqual(['acmeindustries'])
  })

  it('recomputes the stage from dates', () => {
    expect(ipoStatusOf(IPO, '2026-12-07')).toBe('upcoming')
    expect(ipoStatusOf(IPO, '2026-12-08')).toBe('open')
    expect(ipoStatusOf(IPO, '2026-12-11')).toBe('awaiting')
    expect(ipoStatusOf(IPO, '2026-12-15')).toBe('listed')
  })

  it('uses the IST calendar day', () => {
    expect(todayIst(Date.parse('2026-12-07T19:00:00Z'))).toBe('2026-12-08')
  })
})
