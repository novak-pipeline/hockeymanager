import { describe, expect, it } from 'vitest'
import { SWING, swingAt, swingPose, type SwingKind } from './swingPose'

const kinds: SwingKind[] = ['slap', 'knee']
const run = (k: SwingKind) => Array.from({ length: Math.round((SWING[k].t1 - SWING[k].t0) * 240) - 1 }, (_, i) => SWING[k].t0 + (i + 1) / 240).map((u) => ({ u, p: swingPose(k, u)! }))

describe('the keyed swings', () => {
  it('starts and ends with nothing of him, has all of him at the top and at the release', () => {
    for (const k of kinds) {
      expect(swingPose(k, SWING[k].t0)).toBeNull()
      expect(swingPose(k, SWING[k].t1)).toBeNull()
      expect(run(k)[0]!.p.w).toBeLessThan(0.01)
      expect(run(k).at(-1)!.p.w).toBeLessThan(0.01)
      expect(swingPose(k, -0.25)!.w).toBe(1)
      expect(swingPose(k, 0)!.w).toBe(1)
      expect(swingPose(k, 0)!.ice).toBe(1)
    }
  })
  it('has a real backswing: the blade over the hands behind him, then down on the forehand side, then up at the net', () => {
    for (const k of kinds) {
      const top = swingPose(k, -0.25)!.shaft, hit = swingPose(k, 0)!.shaft, end = swingPose(k, 0.24)!.shaft
      expect(top[1]).toBeGreaterThan(0.5)
      expect(top[2]).toBeLessThan(-0.5)
      expect(hit[1]).toBeLessThan(-0.4)
      expect(hit[0]).toBeGreaterThan(0.7)
      expect(end[2]).toBeGreaterThan(0.9)
    }
  })
  it('goes from the back leg to the front one, and only the knee one-timer goes down', () => {
    for (const k of kinds) expect(swingPose(k, 0.24)!.hip[2]! - swingPose(k, -0.25)!.hip[2]!).toBeGreaterThan(0.5)
    expect(Math.min(...run('knee').map((x) => x.p.hip[1]!))).toBeLessThan(1.85)
    expect(Math.min(...run('slap').map((x) => x.p.hip[1]!))).toBeGreaterThan(2.3)
    // up again by the end
    expect(run('knee').at(-1)!.p.hip[1]).toBeGreaterThan(2.7)
  })
  it('moves smoothly (no channel jumps between frames)', () => {
    for (const k of kinds) {
      const r = run(k)
      for (let i = 1; i < r.length; i++) for (const c of ['hip', 'trunk', 'back', 'front', 'hand', 'shaft'] as const) r[i]!.p[c].forEach((v, j) => expect(Math.abs(v - r[i - 1]!.p[c][j]!)).toBeLessThan(0.09))
    }
  })
  it('picks the nearest release', () => {
    const l = [{ t: 10, kind: 'slap' as const }, { t: 11, kind: 'knee' as const }]
    expect(swingAt(l, 10.1)!.kind).toBe('slap')
    expect(swingAt(l, 10.9)!.kind).toBe('knee')
    expect(swingAt(l, 20)).toBeNull()
    expect(swingAt(undefined, 1)).toBeNull()
  })
})
