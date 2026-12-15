import { describe, expect, it } from 'vitest'
import { goalAngle, goalEnergy, GoalGather } from './goalGather'
import { GoalGlide, type GlideKind } from './goalGlide'

const path = (kind: GlideKind) => new GoalGlide({ x: 74, z: 4, vx: 14, vz: 5, face: 1.2 }, kind)
describe('his team-mates', () => {
  const start = () => ['s', 'a', 'b', 'c', 'd'].map((id, i) => ({ id, x: id === 's' ? 74 : 60 - i * 9, z: id === 's' ? 4 : i * 8 - 18, right: i % 2 === 0 }))
  it('ride in at skating speed, stay out of his moment and out of each other, reach him, and go', () => {
    const g = new GoalGather('s', 1)
    g.lensSide = 1
    g.glide = path('knee')
    const men = start(), at = new Map<string, { x: number; z: number }>()
    for (let t = 0.3; t < 10; t += 1 / 60) {
      g.step(men, t)
      const s = g.glide.at(t), now = men.map((p) => ({ id: p.id, x: p.x + (g.offsets.get(p.id)?.dx ?? 0), z: p.z + (g.offsets.get(p.id)?.dz ?? 0) }))
      for (const [i, p] of now.entries()) {
        const was = at.get(p.id)
        if (was && t > 1 && p.id !== 's') expect(Math.hypot(p.x - was.x, p.z - was.z) * 60).toBeLessThan(42)
        at.set(p.id, p)
        if (p.id !== 's' && t > 1.5 && t < 2.9) expect(Math.hypot(p.x - s.x, p.z - s.z)).toBeGreaterThan(3.5)
        if (t > 2) for (const q of now.slice(0, i)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(1.9)
      }
    }
    const M = [...g.mates.values()]
    expect(M.map((m) => m.role).sort()).toEqual(['edge', 'near', 'near', 'tap'])
    for (const m of M) expect(m.at).toBeLessThan(5.3)
    expect(new Set(M.filter((m) => m.role === 'near').map((m) => m.side)).size).toBe(2)
    expect(g.offsets.size).toBeLessThan(2)
  })
  it('comes out of the corner at the glass when he jumps, and gives up on it where there is none', () => {
    expect(path('glass').kind === 'glass' || path('glass').kind === 'upright').toBe(true)
    const mid = new GoalGlide({ x: 0, z: 0, vx: 12, vz: 0, face: 1.5 }, 'glass')
    expect(mid.kind).toBe('upright')
  })
})

describe('goal reactions', () => {
  const home = { side: 'home', scorer: 's' }
  const away = { side: 'away', scorer: 'a' }
  it('reads only the score up to this goal and keeps the same signature', () => {
    expect(goalEnergy([home, away, away], 0)).toBe(1.1)
    expect(goalEnergy([away, away, away, away, away, home], 5)).toBe(0)
    expect(goalEnergy([home, home, home], 2)).toBeGreaterThan(1.1)
    expect(goalEnergy([{ ...home, period: 4 }], 0)).toBeGreaterThan(1.1)
    expect(goalEnergy([{ ...home, period: 3, clock: 1150 }], 0)).toBeGreaterThan(1.1)
    expect(goalEnergy([away, away, away, home, home, { ...home, scorer: 'b' }], 5)).toBeGreaterThan(1.1)
    expect(new GoalGather('s', 1, undefined, 5).clip).toBe(new GoalGather('s', 1, undefined, 5).clip)
  })
  it('keeps the shot inside the boards on either side and points back into the rink', () => {
    for (const x of [-86, 86]) for (const z of [-32, 32]) {
      const a = goalAngle(x, z)
      expect(x * Math.sin(a)).toBeLessThan(0)
      expect(z * Math.cos(a)).toBeLessThan(0)
    }
  })
  it('spaces coincident arrivals, holds their shoulders when the order changes and releases the group', () => {
    const g = new GoalGather('s', 1)
    const men = ['s', 'a', 'b', 'c', 'd'].map(id => ({ id, x: 70, z: 0 }))
    g.step(men, 2)
    const slots = new Map(g.offsets)
    for (const [id, p] of slots) for (const [other, q] of slots) {
      if (id !== other) expect(Math.hypot(p.dx - q.dx, p.dz - q.dz)).toBeGreaterThan(2.7)
    }
    g.step(men.reverse(), 3)
    expect(g.offsets).toEqual(slots)
    g.step(men, 5.3)
    expect(g.offsets.size).toBe(0)
  })
})
