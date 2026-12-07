import { describe, expect, it } from 'vitest'

import { formatTemp, weatherCodeToLabel } from '../weather'

describe('weatherCodeToLabel', () => {
  it('maps the common WMO codes', () => {
    expect(weatherCodeToLabel(0)).toEqual({ label: 'Clear sky', icon: 'sun' })
    expect(weatherCodeToLabel(2)).toEqual({ label: 'Partly cloudy', icon: 'cloud' })
    expect(weatherCodeToLabel(61).icon).toBe('rain')
    expect(weatherCodeToLabel(95).icon).toBe('storm')
  })

  it('never invents clear sky for junk codes', () => {
    expect(weatherCodeToLabel(Number.NaN).label).toBe('Cloudy')
    expect(weatherCodeToLabel(1234).icon).toBe('cloud')
  })
})

describe('formatTemp', () => {
  it('rounds and tolerates junk', () => {
    expect(formatTemp(28.4)).toBe('28°')
    expect(formatTemp(Number.NaN)).toBe('—')
  })
})
