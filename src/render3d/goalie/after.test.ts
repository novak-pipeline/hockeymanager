import { describe, expect, it } from 'vitest'
import { eased, TALL, tapsFor, winner, WINNER } from './after'
import { FLY, SET, SLUMP, type Shape } from './shapes'

const nums = (s: Shape): number[] => [...s.hip, ...s.hipR, ...s.back, ...s.look, ...s.glove.p, ...s.block.p, ...s.heel, ...s.L.a, ...s.R.a]

describe('the goalie when the play is over', () => {
  const men = [{ came: 3.1, yaw: 0.2 }, { came: 3.3, yaw: 0.9 }, { came: 4.2, yaw: -0.8 }]
  const taps = tapsFor(men, 13)

  it('gives them the glove one at a time, never before a man is there, and nobody is left out', () => {
    expect(taps.length).toBeGreaterThan(5)
    taps.forEach((t, i) => { if (i) expect(t.at - taps[i - 1]!.at).toBeGreaterThanOrEqual(WINNER.apart - 1e-9) })
    men.forEach((m, i) => expect(taps[i]!.at).toBeGreaterThanOrEqual(m.came))
    expect(new Set(taps.map((t) => t.yaw)).size).toBe(3)
    expect(tapsFor([], 13)).toEqual([])
  })

  it('stands up from whatever the horn found him in, and moves smoothly all the way', () => {
    for (const from of [SET, FLY, SLUMP]) {
      expect(nums(winner(from, 0, taps))).toEqual(nums(from).map((n) => expect.closeTo(n, 1)))
      for (const u of [2, 4, 8, 13]) expect(winner(from, u, taps).hip[1]).toBeCloseTo(TALL.hip[1], 5)
      const dt = 1 / 60
      for (let u = 0; u < 14; u += dt) {
        const [a, b, c] = [u, u + dt, u + 2 * dt].map((x) => nums(winner(from, x, taps))) as [number[], number[], number[]]
        // (ft or rad a second, and how fast that changes)
        a.forEach((n, i) => { expect(Math.abs(b[i]! - n) / dt, `${u} ${i}`).toBeLessThan(9); expect(Math.abs(c[i]! - 2 * b[i]! + n) / dt / dt, `${u} ${i}`).toBeLessThan(90) })
      }
    }
  })

  it('holds the glove out at his chest for a tap, over the card at the bottom of the picture', () => {
    const g = winner(SET, taps[0]!.at + 0.05, taps).glove
    expect(g.p[1]).toBeGreaterThan(3.2)
    expect(Math.hypot(g.p[0], g.p[2])).toBeGreaterThan(1.3)
  })

  it('does not stand a man up who is still on his knees', () => {
    expect(eased(SLUMP, 1, 0)).toEqual(SLUMP)
    expect(eased(SET, 1, 0).hip[1]).toBeCloseTo(TALL.hip[1], 5)
    expect(eased(SET, 0.7, 0).L).toEqual(SET.L)
  })
})
