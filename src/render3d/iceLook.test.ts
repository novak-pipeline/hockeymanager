import { describe, expect, it } from 'vitest'
import { iceWearAt, periodProgress } from './iceLook'

describe('ice surface', () => {
  it('reads how far through the period it is from the clock', () => {
    expect(periodProgress('20:00')).toBe(0)
    expect(periodProgress('10:00')).toBeCloseTo(0.5)
    expect(periodProgress('0:00')).toBe(1)
    expect(periodProgress('FINAL')).toBeNull()
  })
  it('a fresh sheet is marked lightly and only gets more worn', () => {
    expect(iceWearAt(0, 1)).toBe(0)
    let last = -1
    for (let p = 0; p <= 1.001; p += 0.1) {
      const w = iceWearAt(1, p)
      expect(w).toBeGreaterThan(last)
      last = w
    }
    expect(iceWearAt(1, 0)).toBeLessThan(0.5)
    expect(iceWearAt(1, 1)).toBeCloseTo(1)
  })
})
