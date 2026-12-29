import { describe, expect, it } from 'vitest'
import { LINE, nameSize, PLATE } from './cardFit'

describe('nameSize', () => {
  it('prints a short name at full size', () => {
    for (const n of ['Li', 'Ek', 'Lindqvist', 'Dvorak-Hill']) expect(nameSize(n)).toBe(LINE.full)
  })
  it('makes a long name just small enough for the line', () => {
    for (const at of [LINE, PLATE]) for (const w of [7.2, 9.5, 12, 16]) {
      expect(nameSize('x', at, w) * w).toBeLessThanOrEqual(at.room + 0.1)
      expect(nameSize('x', at, w) * w).toBeGreaterThan(at.room - 0.2)
    }
    expect(nameSize('Aleksandrovich-Petrov')).toBeLessThan(nameSize('Featherstonehaugh'))
  })
})
