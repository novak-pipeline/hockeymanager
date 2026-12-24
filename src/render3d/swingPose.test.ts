import { describe, expect, it } from 'vitest'
import { SWING, swingAt, swingPose } from './swingPose'

const run = Array.from({ length: Math.round((SWING.t1 - SWING.t0) * 240) - 1 }, (_, i) => SWING.t0 + (i + 1) / 240).map((u) => ({ u, p: swingPose(u)! }))

describe('the keyed slap shot', () => {
  it('starts and ends with nothing of him, has all of him at the top and at the release', () => {
    expect(swingPose(SWING.t0)).toBeNull()
    expect(swingPose(SWING.t1)).toBeNull()
    expect(run[0]!.p.w).toBeLessThan(0.01)
    expect(run.at(-1)!.p.w).toBeLessThan(0.01)
    expect(swingPose(-0.25)!.w).toBe(1)
    expect(swingPose(0)!.w).toBe(1)
    expect(swingPose(0)!.ice).toBe(1)
  })
  it('has a real backswing: the blade over the hands behind him, then down on the forehand side, then up at the net', () => {
    const top = swingPose(-0.25)!.shaft, hit = swingPose(0)!.shaft, end = swingPose(0.24)!.shaft
    expect(top[1]).toBeGreaterThan(0.5)
    expect(top[2]).toBeLessThan(-0.5)
    expect(hit[1]).toBeLessThan(-0.4)
    expect(hit[0]).toBeGreaterThan(0.7)
    expect(end[2]).toBeGreaterThan(0.9)
  })
  it('goes from the back leg to the front one and stays on his feet', () => {
    expect(swingPose(0.24)!.hip[2]! - swingPose(-0.25)!.hip[2]!).toBeGreaterThan(0.5)
    expect(Math.min(...run.map((x) => x.p.hip[1]!))).toBeGreaterThan(2.3)
  })
  it('moves smoothly (no channel jumps between frames)', () => {
    for (let i = 1; i < run.length; i++) for (const c of ['hip', 'trunk', 'back', 'front', 'hand', 'shaft'] as const) run[i]!.p[c].forEach((v, j) => expect(Math.abs(v - run[i - 1]!.p[c][j]!)).toBeLessThan(0.09))
  })
  it('picks the nearest release', () => {
    expect(swingAt([10, 11], 10.1)!.t).toBe(10)
    expect(swingAt([10, 11], 10.9)!.t).toBe(11)
    expect(swingAt([10, 11], 20)).toBeNull()
    expect(swingAt(undefined, 1)).toBeNull()
  })
})
