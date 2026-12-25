import { describe, expect, it } from 'vitest'
import type { GameEvent } from '@domain'
import { asideStep, newAside } from './carryAside'
import { PuckPath } from './puckPath'
import { HANDLE, handleSwing } from './stickhandle'

const DT = 1 / 60
/** How often a series turns back by `amp` or more. */
const backs = (v: readonly number[], amp: number): number => {
  let n = 0, hi = v[0]!, lo = v[0]!, dir = 0
  for (const x of v) {
    hi = Math.max(hi, x); lo = Math.min(lo, x)
    if (dir >= 0 && hi - x >= amp) { if (dir > 0) n++; dir = -1; lo = x } else if (dir <= 0 && x - lo >= amp) { if (dir < 0) n++; dir = 1; hi = x }
  }
  return n
}

describe('a man near the carrier', () => {
  it('whose distance goes in and out does not slide him to and fro', () => {
    const m = newAside()
    const s = Array.from({ length: 600 }, (_, i) => {
      const t = i * DT
      return (m.s = asideStep(m, 0.9, t < 2 ? 20 : 7.5 + 2 * Math.sin(t * 4), DT))
    })
    expect(Math.max(...s)).toBeGreaterThan(1.2)
    // out to the side in open ice, in once as the man comes, and that is all
    expect(backs(s, 0.3)).toBeLessThanOrEqual(1)
    expect(s[599]).toBeLessThan(0.3)
  })
  it('he takes the wide stand again when he has been clear a while', () => {
    const m = newAside()
    for (let i = 0; i < 120; i++) m.s = asideStep(m, 0.9, 5, DT)
    expect(m.s).toBeLessThan(0.05)
    for (let i = 0; i < 30; i++) m.s = asideStep(m, 0.9, 20, DT)
    expect(m.s).toBeLessThan(0.05)
    for (let i = 0; i < 150; i++) m.s = asideStep(m, 0.9, 20, DT)
    expect(m.s).toBeGreaterThan(1.2)
  })
  it('a puck held to one side moves neither his body nor his blade, whatever the offset on the frame does', () => {
    // (the offset takes the sim's own handling out: it goes to and fro BECAUSE the puck stands still)
    const at = (i: number): number => 0.7 * Math.sin(i * 0.23 * 5.3)
    const path = (held: number): PuckPath => new PuckPath(Array.from({ length: 40 }, (_, i) => ({ type: 'frame', period: 1, t: 10 + i * 0.23, puckCarrier: 'p7', puckSway: at(i), puckHeld: held })) as unknown as GameEvent[])
    const run = (p: PuckPath) => Array.from({ length: 300 }, (_, i) => {
      const t = 12 + i * DT, now = p.at('p7', t)!
      return handleSwing('p7', t, 1.8, 2.6, now, now, p.at('p7', t + HANDLE.overS)!, 0.6)
    })
    for (const h of run(path(1))) { expect(h.across).toBeCloseTo(0, 6); expect(h.lift).toBeCloseTo(0, 6); expect(Math.abs(h.puck.x - 1.8)).toBeLessThan(0.25); expect(h.on).toBe(1) }
    expect(backs(run(path(0)).map((h) => h.across), 0.5)).toBeGreaterThan(4)
  })
})
