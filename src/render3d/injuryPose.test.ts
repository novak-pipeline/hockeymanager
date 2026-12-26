import { describe, expect, it } from 'vitest'
import { besideHim, byHim, forRig, himPose, type HurtPose } from './injuryPose'

const RISE = 7, S = 2.6
const at = (t: number, kind: 'front' | 'back' = 'front'): HurtPose => himPose(kind, { u: t, riseS: S, r: t - RISE }, t - RISE - S)
const far = (a: object, b: object): number => {
  let m = 0
  for (const k of Object.keys(a)) (a as Record<string, number[]>)[k]!.forEach((v, i) => { m = Math.max(m, Math.abs(v - (b as Record<string, number[]>)[k]![i]!)) })
  return m
}

describe('a man hurt, as keyed', () => {
  it('is never still while he is down, and never jumps', () => {
    for (const kind of ['front', 'back'] as const) {
      for (let t = 0.6; t < RISE + S + 10; t += 0.5) expect(far(at(t, kind), at(t + 0.5, kind)), `${kind} ${t}`).toBeGreaterThan(0.01)
      for (let t = 0; t < RISE + S + 10; t += 1 / 60) expect(far(at(t, kind), at(t + 1 / 60, kind)), `${kind} ${t}`).toBeLessThan(0.16)
    }
  })
  it('kneels with both skates down on the ice', () => {
    for (let t = 1.3; t < RISE - 1.2; t += 0.1) for (const f of [at(t).back, at(t).front]) expect(f[1]!).toBeLessThan(0.6)
  })
  it('goes off on one leg, bent over', () => {
    const p = at(RISE + S + 3)
    expect(p.front[1]!).toBeCloseTo(0.77, 2)
    expect(p.back[1]!).toBeGreaterThan(0.9)
    expect(p.trunk[1]!).toBeGreaterThan(0.45)
  })
  it('the men beside him push with one skate and then the other, one always on the ice', () => {
    let l = 0, r = 0
    for (let t = 0; t < 8; t += 0.05) {
      const b = besideHim(1, t, 6, 0.3)
      expect(Math.min(b.L[1]!, b.R[1]!)).toBeLessThan(0.78)
      l = Math.max(l, b.L[1]!); r = Math.max(r, b.R[1]!)
    }
    expect(l).toBeGreaterThan(0.9)
    expect(r).toBeGreaterThan(0.9)
  })
  it('left stays left for a right shot', () => {
    const b = byHim(true, 3, 0.4), f = forRig(b, true)
    expect(-f.front[0]!).toBeCloseTo(b.L[0]!)
    expect(-f.back[0]!).toBeCloseTo(b.R[0]!)
  })
})
