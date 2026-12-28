import { describe, expect, it } from 'vitest'
import type { GameEvent } from '@domain'
import { asideStep, backStep, CARRY_BACK, CARRY_OFF, newAside, newBack, newOff, offRoom, offStep } from './carryAside'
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

describe('a man standing back from his puck', () => {
  /** `needs`: how far back his blade would have him at each moment. The stand and its speed at every step. */
  const run = (secs: number, needs: (t: number) => number | null, room: (t: number) => number = () => 9, hard: (t: number) => number = () => 9) => {
    const m = newBack(), s: number[] = [], v: number[] = []
    for (let i = 0; i < secs / DT; i++) {
      const was = m.s, n = needs(i * DT)
      s.push(backStep(m, n === null ? null : n - m.s, room(i * DT), hard(i * DT), DT))
      v.push((m.s - was) / DT)
    }
    return { s, v }
  }
  it('is not moved to and fro by a blade that goes out and in with his stride', () => {
    const { s, v } = run(10, (t) => 1.2 + 0.7 * Math.sin(t * 11))
    expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(CARRY_BACK.ftS + 1e-6)
    expect(backs(s.slice(300), 0.15)).toBe(0)
    expect(s[599]).toBeGreaterThan(0.9)
  })
  it('never starts or stops with a jerk, also when a man comes up behind him or the puck goes', () => {
    for (const { v } of [run(8, () => 1.5, (t) => (t > 5 ? 0.2 : 9)), run(8, (t) => (t > 5 ? null : 1.5))]) {
      const push = v.slice(1).map((x, i) => Math.abs(x - v[i]!) / DT)
      expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(CARRY_BACK.giveS + 1e-6)
      expect(Math.max(...push.slice(0, 460))).toBeLessThan(CARRY_BACK.giveS2 + 0.5)
    }
  })
  it('does not stand in the man behind him', () => {
    const { s } = run(6, () => 2, (t) => (t > 4 ? 0 : 9), (t) => (t > 4 ? 0.3 : 9))
    expect(s[Math.round(4 / DT) - 1]).toBeGreaterThan(1.2)
    expect(s[Math.round(4.5 / DT)]).toBeLessThanOrEqual(0.31)
  })
})

describe('a man turning round his puck', () => {
  it('is not swung round it faster than the stand may move, and gets where it wants him', () => {
    const m = newOff()
    let most = 0
    for (let i = 0; i < 300; i++) {
      // two feet back from it, half a turn in 0.6 s, then straight on
      const yaw = Math.min(Math.PI, Math.max(0, (i * DT - 2) / 0.6) * Math.PI), x = m.x, z = m.z
      offStep(m, -Math.sin(yaw) * 2, -Math.cos(yaw) * 2, DT)
      most = Math.max(most, Math.hypot(m.x - x, m.z - z) / DT)
    }
    expect(most).toBeLessThanOrEqual(CARRY_OFF.ftS + 1e-6)
    expect(Math.hypot(m.x, m.z - 2)).toBeLessThan(0.1)
    for (let i = 0; i < 180; i++) offStep(m, 0, 0, DT)
    expect(m).toEqual(newOff())
  })

  it('gives way at once to a man standing there, and does not push back into him', () => {
    const m = newOff()
    for (let i = 0; i < 180; i++) offStep(m, 0, -2, DT)
    let t = 0
    for (; t < 60 && Math.hypot(m.x, m.z) > 0.51; t++) { offRoom(m, 0.5, DT); offStep(m, 0, -0.5, DT) }
    expect(t * DT).toBeLessThan(0.5)
    for (let i = 0; i < 60; i++) { offRoom(m, 0.5, DT); offStep(m, 0, -0.5, DT); expect(Math.hypot(m.x, m.z)).toBeLessThan(0.6) }
    expect(m.x).toBeCloseTo(0, 6)
  })
})

describe('and it takes no speed off him', () => {
  const run = (go?: { vx: number; vz: number }): { back: number; side: number } => {
    const back = newOff(), side = newOff()
    let b = 0, s = 0
    for (let i = 0; i < 60; i++) {
      offStep(back, 0, -2, 1 / 60, go)
      offStep(side, 2, 0, 1 / 60, go)
      b = Math.max(b, Math.abs(back.vz)); s = Math.max(s, Math.abs(side.vx))
    }
    return { back: b, side: s }
  }
  it('drifts back from the puck slowly while he skates, and to the side of it as fast as before', () => {
    const on = run({ vx: 0, vz: 15 })
    expect(on.back).toBeLessThanOrEqual(CARRY_OFF.alongFtS + 1e-6)
    expect(on.side).toBeGreaterThan(1.8)
    expect(run({ vx: 0, vz: 0.2 }).back).toBeGreaterThan(1.8)
  })
})
