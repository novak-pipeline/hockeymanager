import { describe, expect, it } from 'vitest'
import { STROKE, STROKE_OUT_S, startWeight, strokeAt, strokeBody, type StrokeKind } from './strokeBody'

const kinds = Object.keys(STROKE) as StrokeKind[]

describe('strokeBody', () => {
  it('loads over the back skate and finishes over the front one', () => {
    for (const k of kinds) {
      const load = strokeBody(k, -STROKE[k].loadS * 0.45)!
      const after = strokeBody(k, 0.16)!
      expect(load.ahead).toBeLessThan(0)
      expect(after.ahead).toBeGreaterThan(0)
      expect(Math.sign(load.side)).toBe(-Math.sign(after.side))
      expect(load.drop).toBeGreaterThan(after.drop)
    }
  })
  it('comes in and out of the stride with no jump (30 fps steps)', () => {
    for (const k of kinds) {
      let prev = { ahead: 0, side: 0, drop: 0, kick: 0 }
      for (let u = -STROKE[k].loadS - 0.05; u < STROKE_OUT_S + 0.05; u += 1 / 60) {
        const b = strokeBody(k, u)
        const now = b ? { ahead: b.ahead * b.w, side: b.side * b.w, drop: b.drop * b.w, kick: b.kick * b.w } : { ahead: 0, side: 0, drop: 0, kick: 0 }
        for (const c of ['ahead', 'side', 'drop', 'kick'] as const) expect(Math.abs(now[c] - prev[c]), `${k} ${c} at ${u.toFixed(2)}`).toBeLessThan(0.08)
        prev = now
      }
    }
  })
  it('a pass is a smaller motion than a shot, both skates down', () => {
    expect(Math.abs(strokeBody('pass', 0.16)!.ahead)).toBeLessThan(strokeBody('wrist', 0.16)!.ahead * 0.6)
    expect(strokeBody('pass', 0.2)!.kick).toBe(0)
  })
  it('a start is low until he is up to speed', () => {
    expect(startWeight(1, 5)).toBe(1)
    expect(startWeight(1, 21)).toBeCloseTo(0.5, 5)
    expect(startWeight(1, 30)).toBe(0)
    expect(startWeight(0, 5)).toBe(0)
  })
  it('takes the nearest release', () => {
    const l = [{ t: 10, kind: 'pass' as const }, { t: 10.5, kind: 'wrist' as const }]
    expect(strokeAt(l, 10.1)!.kind).toBe('pass')
    expect(strokeAt(l, 10.4)!.kind).toBe('wrist')
    expect(strokeAt(l, 12)).toBeNull()
    expect(strokeAt(undefined, 1)).toBeNull()
  })
})
