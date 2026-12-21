import { describe, expect, it } from 'vitest'
import { goalAngle, goalEnergy, GoalGather } from './goalGather'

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
    expect(new GoalGather('s', 1).gesture).toBe(new GoalGather('s', 1.3).gesture)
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

describe('scorer reactions', () => {
  it('uses a repeatable favourite and reserves the quiet response for low energy', () => {
    const pool = new Set<string>()
    for (let i = 0; i < 256; i++) {
      const id = 'p' + i
      const ordinary = new GoalGather(id, 1)
      expect(new GoalGather(id, 1).reaction).toBe(ordinary.reaction)
      expect(new GoalGather(id, 0).reaction).toBe('tap')
      expect(new GoalGather(id, 0).baseClip).toBeNull()
      expect(['knee', 'double', 'raise', 'wide']).toContain(new GoalGather(id, 1.3).reaction)
      pool.add(ordinary.reaction)
    }
    expect(pool.size).toBe(7)
  })
  it('lifts a late equalizer without reading ahead', () => {
    const tying = { side: 'home', period: 3, clock: 1150, scorer: 'p' }
    expect(goalEnergy([{ side: 'away' }, tying, tying], 1)).toBeGreaterThan(1.1)
  })
})
