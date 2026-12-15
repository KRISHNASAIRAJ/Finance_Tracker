import { describe, expect, it } from 'vitest'
import { KEY_TEETH, MIN_MORPH_MS, keyTeethFilled, remainingMorphMs } from '../loginKey'

describe('keyTeethFilled', () => {
  it('cuts one tooth per password character', () => {
    expect(keyTeethFilled(0)).toBe(0)
    expect(keyTeethFilled(1)).toBe(1)
    expect(keyTeethFilled(3)).toBe(3)
  })

  it('caps at the number of teeth on the key', () => {
    expect(keyTeethFilled(KEY_TEETH)).toBe(KEY_TEETH)
    expect(keyTeethFilled(20)).toBe(KEY_TEETH)
  })

  it('never goes negative or fractional', () => {
    expect(keyTeethFilled(-4)).toBe(0)
    expect(keyTeethFilled(2.9)).toBe(2)
    expect(keyTeethFilled(Number.NaN)).toBe(0)
  })
})

describe('remainingMorphMs', () => {
  it('owes the full minimum when the answer is instant', () => {
    expect(remainingMorphMs(0)).toBe(MIN_MORPH_MS)
    expect(remainingMorphMs(1000)).toBe(MIN_MORPH_MS - 1000)
  })

  it('owes nothing once the minimum has elapsed', () => {
    expect(remainingMorphMs(MIN_MORPH_MS)).toBe(0)
    expect(remainingMorphMs(5000)).toBe(0)
  })

  it('honours a custom minimum and guards bad input', () => {
    expect(remainingMorphMs(100, 300)).toBe(200)
    expect(remainingMorphMs(Number.NaN)).toBe(MIN_MORPH_MS)
  })
})
