import { describe, expect, it } from 'vitest'
import { LAP, press, PRESS, PRESS_SLOTS, pressGlsl, pressRegion } from './press'

/** A man standing at the origin: hips 3.3 up, trunk upright, thighs as asked, a stick from a to b with `out` as the way out for every region. */
function slots(o: { stick?: [number[], number[]]; out?: number[]; knee?: number[] }): number[] {
  const s = new Array<number>(PRESS_SLOTS * 4).fill(0), put = (i: number, v: number[], w = 0): void => { s.splice(i * 4, 4, ...v, w) }
  if (o.stick) { put(0, o.stick[0], 1); put(1, o.stick[1]) }
  put(2, [0, 1, 0]); put(3, [0.4, 3.3, 0]); put(4, o.knee ?? [0.4, 1.9, 0]); put(5, [-0.4, 3.3, 0]); put(6, [-0.4, 1.9, 0])
  for (let r = 0; r < 6; r++) put(7 + r, o.out ?? [0, 0, 1], o.out ? 1 : 0)
  return s
}
const moved = (p: number[], w: number[], s: number[], sweater = false): number[] => { const q = [...p]; press(q, w, s, sweater); return q }
const HIPS = [1, 0, 0, 0, 0, 0], ARM = [0, 0, 0, 0, 0, 0]

describe('cloth that gives way', () => {
  const across = slots({ stick: [[-2, 3, 0.5], [2, 3, 0.5]], out: [0, 0, 1] })
  it('goes in under a shaft that crosses it, and nowhere else', () => {
    expect(moved([0, 3, 0.6], HIPS, across)[2]).toBeCloseTo(0.6 - (0.1 + PRESS.r) * (1 - PRESS.keep), 5)
    expect(moved([0, 3, 0.7], HIPS, across)[2]).toBeGreaterThan(moved([0, 3, 0.6], HIPS, across)[2]!) // pants stay over the sock
    expect(moved([0, 3, 0.3], HIPS, across)).toEqual([0, 3, 0.3]) // already behind it
    expect(moved([0, 4, 0.6], HIPS, across)).toEqual([0, 4, 0.6]) // a foot above it
    expect(moved([0, 3, 0.6], ARM, across)).toEqual([0, 3, 0.6]) // a sleeve
    expect(moved([0, 3, 0.6], HIPS, slots({ out: [0, 0, 1] }))).toEqual([0, 3, 0.6]) // no stick
  })
  it('has no step at the edge of the groove', () => {
    let last = moved([0, 2.4, 0.6], HIPS, across)[2]!
    for (let y = 2.4; y < 3.6; y += 0.01) { const z = moved([0, y, 0.6], HIPS, across)[2]!; expect(Math.abs(z - last)).toBeLessThan(0.02); last = z }
  })
  it('lays the hem over a raised thigh and leaves it alone on a straight leg', () => {
    const hem = [0.4, 3.35, 0.6]
    expect(moved(hem, HIPS, slots({}), true)).toEqual(hem)
    const up = moved(hem, HIPS, slots({ knee: [0.4, 3.2, 1.4] }), true)
    expect(up[1]).toBeGreaterThan(3.35 + 0.3)
    expect(up[1]! - 3.35).toBeLessThanOrEqual(LAP.most + 1e-6)
    expect(moved(hem, HIPS, slots({ knee: [0.4, 3.2, 1.4] }), false)).toEqual(hem) // the pants are the thigh
  })
  it('knows his bones, and says the same in the shader', () => {
    expect(['Hips', 'UpperChest', 'LeftUpperLeg_twist_01', 'RightLowerLeg', 'LeftHand', 'Head'].map(pressRegion)).toEqual([0, 1, 2, 5, -1, -1])
    const g = pressGlsl(24, ['Hips', 'LeftHand'])
    expect(g.pars).toContain('int[2](0, -1)')
    expect(g.pars).toContain('getBoneMatrix(26.0000)')
  })
})
