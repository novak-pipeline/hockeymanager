import { describe, expect, it } from 'vitest'
import { IceSpray, SPRAY, stopForce, turnForce, turnPull, type Skater } from './iceSpray'

const skates = [{ x: 0.4, z: 0, fx: 1, fz: 0 }, { x: -0.4, z: 0, fx: 1, fz: 0 }]
const run = (at: (t: number) => Skater, s: number, share = 1): { spray: IceSpray; now: number } => {
  const spray = new IceSpray(), who = {}
  let now = 10
  for (let i = 0; i <= s * 60; i++) { now = 10 + i / 60; const dt = spray.frame(now); spray.shave(who, at(i / 60), now, dt, share) }
  return { spray, now }
}
const flakes = (r: { spray: IceSpray; now: number }): number[][] => { const l: number[][] = []; r.spray.draw(r.now, (x, y, z, f) => l.push([x, y, z, f])); return l }

describe('snow off the skates', () => {
  it('needs speed and a hard stop or a sharp turn: none in a glide, an easy curve or a stop from a walk', () => {
    expect(stopForce(1, 4)).toBe(0)
    expect(stopForce(0.2, 25)).toBe(0)
    expect(stopForce(1, 22)).toBe(1)
    expect(turnForce(12, 25)).toBe(0)
    expect(turnForce(50, 9)).toBe(0)
    expect(turnForce(-50, 26)).toBe(1)
    expect(flakes(run(() => ({ vx: 0, vz: 24, brake: 0, skates }), 0.5))).toHaveLength(0)
  })
  it('goes ahead of him in a stop', () => {
    const l = flakes(run(() => ({ vx: 0, vz: 20, brake: 1, skates }), 0.3))
    expect(l.length).toBeGreaterThan(40)
    expect(l.reduce((s, f) => s + f[2]!, 0) / l.length).toBeGreaterThan(0.5)
    expect(Math.abs(l.reduce((s, f) => s + f[0]!, 0) / l.length)).toBeLessThan(0.6)
    for (const f of l) { expect(f[1]).toBeGreaterThan(0); expect(f[1]).toBeLessThan(2) }
  })
  it('goes to the outside of a turn, whichever way he turns', () => {
    for (const way of [1, -1]) {
      // (+x is to the left of a man going +z)
      const w = (way * 40) / 26
      const l = flakes(run((t) => ({ vx: 26 * Math.sin(w * t), vz: 26 * Math.cos(w * t), brake: 0, skates }), 0.3))
      expect(turnPull(0, 26, 26 * Math.sin(w / 60), 26 * Math.cos(w / 60), 1 / 60)).toBeCloseTo(way * 40, 0)
      expect(l.length).toBeGreaterThan(5)
      const mid = w * 0.15
      expect((l.reduce((s, f) => s + f[0]! * Math.cos(mid) - f[2]! * Math.sin(mid), 0) / l.length) * way).toBeLessThan(-0.2)
    }
  })
  it('holds on a pause, clears on a jump, never outgrows its pool and costs nothing when off', () => {
    const r = run(() => ({ vx: 0, vz: 24, brake: 1, skates }), 0.4)
    const a = flakes(r)
    r.spray.frame(r.now)
    expect(flakes(r)).toEqual(a)
    r.spray.frame(r.now - 5)
    expect(flakes(r)).toHaveLength(0)
    expect(flakes(run(() => ({ vx: 0, vz: 24, brake: 1, skates }), 20)).length).toBeLessThanOrEqual(SPRAY.max)
    expect(flakes(run(() => ({ vx: 0, vz: 24, brake: 1, skates }), 0.4, 0))).toHaveLength(0)
  })
})
