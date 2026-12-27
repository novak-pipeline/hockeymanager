import { describe, expect, it } from 'vitest'
import { OFFICIAL_STRIPES, officialTexel } from './ownerKit'

const at = (u: number, v: number): number => officialTexel(u, v, OFFICIAL_STRIPES, 1024)

describe('an official’s outfit', () => {
  it('has the same upright stripes at the hem as at the chest', () => {
    for (let u = 0.4; u < 0.6; u += 0.003) expect(at(u, 0.83)).toBeCloseTo(at(u, 0.68), 6)
    const row = Array.from({ length: 200 }, (_, i) => at(0.4 + i * 0.001, 0.75))
    expect([Math.min(...row), Math.max(...row)]).toEqual([20, 236])
  })
  it('wears plain black pants and socks: no marks of any club', () => {
    for (const [u, v] of [[0.12, 0.93], [0.87, 0.92], [0.2, 0.9], [0.1, 0.15], [0.9, 0.22]] as const) expect(at(u, v)).toBe(20)
  })
  it('has a black collar and black cuffs', () => {
    expect(at(0.5, 0.455)).toBe(20)
    expect(at(0.13, 0.5)).toBe(20)
  })
})
