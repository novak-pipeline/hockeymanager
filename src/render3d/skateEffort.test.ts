import { describe, expect, it } from 'vitest'
import { effortRateHz, newSkateEffort, stepSkateEffort, EFFORT } from './skateEffort'

const DT = 1 / 60
/** Run `secs` with the velocity given by `v(t)`; the drive at the end. */
function run(v: (t: number) => [number, number], secs = 1): number {
  const s = newSkateEffort()
  let d = 0
  for (let t = 0; t <= secs; t += DT) d = stepSkateEffort(s, ...v(t), DT)
  return d
}

describe('skating effort', () => {
  it('glides at a steady speed and while slowing down, at any speed', () => {
    for (const v of [0, 5, 10, 25]) expect(run(() => [v, 0])).toBeLessThan(0.02)
    expect(run((t) => [20 - 12 * t, 0])).toBeLessThan(0.02)
  })
  it('drives while he speeds up, slow or fast', () => {
    expect(run((t) => [4 + 12 * t, 0], 0.7)).toBeGreaterThan(0.9)
    expect(run((t) => [0, 14 + 12 * t], 0.7)).toBeGreaterThan(0.9)
  })
  it('works a hard curve with the legs, but not one he brakes through', () => {
    const w = 2 // rad/s at 12 ft/s: 24 ft/s² across
    expect(run((t) => [12 * Math.sin(w * t), 12 * Math.cos(w * t)])).toBeGreaterThan(0.9)
    expect(run((t) => { const v = 18 - 16 * t; return [v * Math.sin(1 * t), v * Math.cos(1 * t)] })).toBeLessThan(0.1)
  })
  it('does not stride on the spot, stays in 0..1 and never jumps in a frame', () => {
    expect(run((t) => [Math.min(1.4, 12 * t), 0], 0.1)).toBeLessThan(0.05)
    const s = newSkateEffort()
    let was = 0
    for (let i = 0; i < 600; i++) {
      const d = stepSkateEffort(s, 10 + 6 * Math.sin(i / 9), 5 * Math.cos(i / 13), DT)
      expect(d).toBeGreaterThanOrEqual(0)
      expect(d).toBeLessThanOrEqual(1)
      expect(Math.abs(d - was)).toBeLessThan(0.12)
      was = d
    }
  })
  it('a seek (dt 0) reads no false burst', () => {
    const s = newSkateEffort()
    stepSkateEffort(s, 0, 0, DT)
    stepSkateEffort(s, 25, 0, 0)
    expect(stepSkateEffort(s, 25, 0, DT)).toBeLessThan(0.01)
  })
  it('quick steps on a push, never slower than the cruise', () => {
    expect(effortRateHz(0.6, 0)).toBe(0.6)
    expect(effortRateHz(0.6, 1)).toBeCloseTo(EFFORT.hardHz)
    expect(effortRateHz(1.7, 1)).toBe(1.7)
  })
})
