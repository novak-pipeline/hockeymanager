/** The shoving in front of the net (netFront.ts): both men drive, the other gives, nobody goes through anybody, nothing jumps. */
import { describe, expect, it } from 'vitest'
import { NET_TIE, battleShove, shoveBody } from './netFront'

const T = Array.from({ length: 1200 }, (_, i) => i / 60)

describe('the shove in front of the net', () => {
  it('goes both ways, the defender the stronger', () => {
    const v = T.map(battleShove)
    expect(Math.max(...v)).toBeGreaterThan(0.8)
    expect(Math.min(...v)).toBeLessThan(-0.4)
    expect(-Math.min(...v)).toBeLessThan(Math.max(...v))
  })
  it('moves both men the way of the push', () => {
    const t = T.reduce((a, x) => (battleShove(x) > battleShove(a) ? x : a))
    const rest = T.reduce((a, x) => (Math.abs(battleShove(x)) + Math.abs(battleShove(x - 0.08)) < Math.abs(battleShove(a)) + Math.abs(battleShove(a - 0.08)) ? x : a))
    expect(shoveBody('d', t, 3, 1).along).toBeGreaterThan(shoveBody('d', rest, 3, 1).along + 0.2)
    expect(shoveBody('f', t + 0.08, 3, 1).along).toBeGreaterThan(shoveBody('f', rest, 3, 1).along + 0.2)
  })
  it('never brings the two through each other, and does nothing to men who are apart', () => {
    for (const gap of [1.8, 2.1, 2.5, 3, 3.6]) for (const t of T) {
      const left = gap + shoveBody('f', t, gap, 1).along - shoveBody('d', t, gap, 1).along
      expect(left).toBeGreaterThan(Math.min(gap, NET_TIE.driveGapFt) - 0.45)
    }
    for (const v of Object.values(shoveBody('d', 1, 3, 0))) expect(Math.abs(v)).toBe(0)
  })
  it('does not jump', () => {
    for (const role of ['d', 'f'] as const) for (const t of T) {
      expect(Math.abs(shoveBody(role, t + 1 / 60, 3, 1).along - shoveBody(role, t, 3, 1).along)).toBeLessThan(0.05)
    }
  })
})
