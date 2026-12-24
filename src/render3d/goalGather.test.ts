import { describe, expect, it } from 'vitest'
import { endingFor, goalAngle, goalEnergy, GoalGather, JOIN, skateShare, type Ending } from './goalGather'
import { GoalGlide } from './goalGlide'
import { CLIPS } from './animCatalog'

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
    const g = new GoalGather('s', 1, undefined, undefined, 'huddle')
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
    let simple = 0
    for (let i = 0; i < 256; i++) {
      const id = 'p' + i
      const ordinary = new GoalGather(id, 1)
      expect(new GoalGather(id, 1).reaction).toBe(ordinary.reaction)
      expect(new GoalGather(id, 0).reaction).toBe('tap')
      expect(new GoalGather(id, 0).baseClip).toBeNull()
      expect(['swipe', 'drag', 'snipe', 'up', 'ear', 'outta']).toContain(new GoalGather(id, 1.3).reaction)
      expect(CLIPS[new GoalGather(id, 1.3).baseClip!]).toBeDefined()
      expect(CLIPS[ordinary.baseClip!]).toBeDefined()
      pool.add(ordinary.reaction)
      if (ordinary.reaction === 'point' || ordinary.reaction === 'raise') simple++
    }
    expect(pool.size).toBe(6)
    // an ordinary goal is mostly a pump and a point or a raised stick
    expect(simple / 256).toBeGreaterThan(0.5)
  })
  it('points only at a man who set him up', () => {
    let points = 0
    for (let i = 0; i < 256; i++) {
      const id = 'p' + i
      expect(new GoalGather(id, 1).reaction).not.toBe('point')
      const g = new GoalGather(id, 1, 'a')
      if (g.reaction === 'point') { points++; expect(g.points).toBe(true) }
      expect(new GoalGather(id, 1, 'a', 'point').reaction).not.toBe('point')
    }
    expect(points / 256).toBeGreaterThan(0.25)
    expect(points / 256).toBeLessThan(0.5)
  })
  it('lifts a late equalizer without reading ahead', () => {
    const tying = { side: 'home', period: 3, clock: 1150, scorer: 'p' }
    expect(goalEnergy([{ side: 'away' }, tying, tying], 1)).toBeGreaterThan(1.1)
  })
})

describe('how the moment ends', () => {
  const reactions = ['swipe', 'drag', 'snipe', 'up', 'point', 'raise', 'ear', 'outta', 'tap'] as const
  it('follows the reaction, seeded by the scorer, the same every time', () => {
    const share: Record<string, Record<Ending, number>> = {}
    for (const r of reactions) {
      share[r] = { huddle: 0, pair: 0, bench: 0 }
      for (let i = 0; i < 400; i++) {
        const e = endingFor('p' + i, r, 1)
        expect(endingFor('p' + i, r, 1)).toBe(e)
        share[r]![e]++
      }
    }
    // the loud ones mostly end in the whole line; the quiet ones mostly do not, and often at the bench
    for (const r of ['swipe', 'drag', 'snipe', 'up'] as const) expect(share[r]!.huddle).toBeGreaterThan(240)
    expect(share.tap!.huddle).toBeLessThan(80)
    expect(share.tap!.bench).toBeGreaterThan(160)
    for (const r of reactions) expect(Object.values(share[r]!).filter((n) => n > 0).length).toBeGreaterThanOrEqual(2)
    // an overtime winner or a hat trick gets the whole line
    for (let i = 0; i < 50; i++) expect(endingFor('p' + i, 'tap', 1.3)).toBe('huddle')
  })
  it('sends only the two nearest in on a pair and nobody on a bench ending', () => {
    const men = ['s', 'a', 'b', 'c', 'd'].map((id, i) => ({ id, x: 60 - 12 * i, z: -14 }))
    for (const [ending, joined] of [['huddle', 4], ['pair', 2], ['bench', 0]] as const) {
      const g = new GoalGather('s', 1, undefined, undefined, ending)
      g.glide = new GoalGlide({ x: 60, z: -14, vx: -12, vz: 0, face: -1.57 }, 'upright')
      g.step(men, 1)
      expect(g.slots.size).toBe(joined)
      expect(g.outer.size).toBe(4 - joined)
    }
  })
  it('skates a far man in no faster than a skater and never back', () => {
    for (const d of [20, 60, 110]) {
      let last = 0
      for (let t = 0; t < 8; t += 1 / 60) {
        const s = skateShare(t, d)
        expect(s).toBeGreaterThanOrEqual(last)
        expect((s - last) * d * 60).toBeLessThanOrEqual(JOIN.cruise + 1e-6)
        last = s
      }
      expect(last).toBe(1)
    }
  })
})
