import { describe, expect, it } from 'vitest'
import { NAME_FULL, NAME_ROOM, nameSize } from './cardFit'

describe('nameSize', () => {
  it('prints a short name at full size', () => {
    for (const n of ['Li', 'Ek', 'Lindqvist', 'Dvorak-Hill']) expect(nameSize(n)).toBe(NAME_FULL)
  })
  it('makes a long name just small enough for the line', () => {
    for (const w of [7, 9.5, 12, 16]) {
      expect(nameSize('x', w) * w).toBeLessThanOrEqual(NAME_ROOM + 0.1)
      expect(nameSize('x', w) * w).toBeGreaterThan(NAME_ROOM - 0.2)
    }
    expect(nameSize('Aleksandrovich-Petrov')).toBeLessThan(nameSize('Featherstonehaugh'))
  })
})
