import { describe, expect, it } from 'vitest'
import { GAIN, keeps, startTake, stepTake, takeReach } from './takePuck'

const run = (puck: { x: number; z: number; vx: number; vz: number }, man: { x: number; z: number; vx: number; vz: number }, blade: { x: number; z: number }) => {
  const dt = 1 / 60
  const s = startTake('a', 0, puck, man, { x: man.x + blade.x, z: man.z + blade.z })!
  const out = [{ x: puck.x, z: puck.z, vx: puck.vx, vz: puck.vz }]
  for (let i = 1; i <= 24; i++) {
    const m = { x: man.x + man.vx * dt * i, z: man.z + man.vz * dt * i }
    const p = stepTake(s, dt * i, dt, m, { x: m.x + blade.x, z: m.z + blade.z })
    const o = out[out.length - 1]!
    out.push({ x: p.x, z: p.z, vx: (p.x - o.x) / dt, vz: (p.z - o.z) / dt })
  }
  return out
}

describe('taking the puck', () => {
  it('starts at the speed the puck has and ends on the blade', () => {
    const o = run({ x: 0, z: 0, vx: 8, vz: 0 }, { x: -3, z: 0, vx: 10, vz: 0 }, { x: 4, z: 1 })
    expect(Math.hypot(o[1]!.vx - 8, o[1]!.vz)).toBeLessThan(9)
    const last = o[24]!
    expect(Math.hypot(last.x - (-3 + 10 * 24 / 60 + 4), last.z - 1)).toBeLessThan(1e-6)
  })
  it('does not turn a puck round at full force when the blade is behind it', () => {
    // (1.4 ft behind: the old tracker had it at 19 ft/s the other way in the next picture)
    const o = run({ x: 0, z: 0, vx: 16, vz: 0 }, { x: -4, z: 0, vx: 0, vz: 0 }, { x: 2.6, z: 0 })
    expect(o[1]!.vx).toBeGreaterThan(5)
    for (let i = 1; i < o.length; i++) expect(Math.abs(o[i]!.vx - o[i - 1]!.vx)).toBeLessThan(12)
  })
  it('stops a hard pass at the blade, not through it', () => {
    const o = run({ x: 0, z: 0, vx: 70, vz: 0 }, { x: 5, z: 0, vx: 0, vz: 0 }, { x: -4, z: 0 })
    expect(Math.max(...o.map((p) => p.x))).toBeLessThan(1.1)
  })
  it('leaves a puck across the rink to the tracker, and the blade reaches less and less', () => {
    expect(startTake('a', 0, { x: 0, z: 0, vx: 0, vz: 0 }, { x: 30, z: 0, vx: 0, vz: 0 }, { x: 27, z: 0 })).toBeNull()
    expect(takeReach(9, 0)).toBe(GAIN.reachFt)
    expect(takeReach(1, 0.1)).toBeLessThan(1)
    expect(takeReach(1, GAIN.reachS)).toBe(0)
  })
  it('takes a touch for a touch: the blade stays with the puck', () => {
    expect(keeps(0.17)).toBe(0)
    expect(keeps(1)).toBe(1)
    expect(takeReach(2.5, GAIN.reachS, 0)).toBe(2.5)
  })
})
