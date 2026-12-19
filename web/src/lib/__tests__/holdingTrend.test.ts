import { describe, expect, it } from 'vitest'
import { equityHoldingTrend } from '../holdingTrend'

const snap = (date: string, allocation_json: Record<string, number> | null) => ({
  date,
  allocation_json,
})

describe('equityHoldingTrend (web)', () => {
  it('charts only the Equity bucket, oldest first, trimming leading zeros', () => {
    const points = equityHoldingTrend(
      [
        snap('2026-01-01', { Equity: 0, 'Mutual Funds': 5000 }),
        snap('2026-01-02', { Equity: 20000, 'Mutual Funds': 5000 }),
        snap('2026-01-03', { Equity: 30000 }),
      ],
      0,
      '2026-01-04'
    )
    expect(points).toEqual([
      { date: '2026-01-02', value: 20000 },
      { date: '2026-01-03', value: 30000 },
    ])
  })

  it('skips snapshots with no allocation and uses the live value for today', () => {
    const points = equityHoldingTrend(
      [snap('2026-01-01', null), snap('2026-01-02', {}), snap('2026-01-03', { Equity: 100 })],
      250,
      '2026-01-03'
    )
    expect(points).toEqual([{ date: '2026-01-03', value: 250 }])
  })

  it('returns nothing when there was never a stock holding', () => {
    expect(equityHoldingTrend([snap('2026-01-01', { 'Mutual Funds': 100 })], 0, '2026-01-02')).toEqual([])
    expect(equityHoldingTrend([], 0, '2026-01-02')).toEqual([])
  })
})
