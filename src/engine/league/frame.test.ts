/**
 * Growing into his body (frame.ts): the fill is seeded and stable, a typical draftee adds several
 * kilograms by 23 and a late filler more of it late, training speeds it, the frame moves strength,
 * and nobody's listing moves when an old save's player first gets a frame.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { Rng } from '@engine/shared/rng'
import { developPlayers } from './offseason'
import { MEAN_FILL, deriveFrame, ensureFrame, fillShare, frameTraits, markDraftListing, sinceDraft } from './frame'

function kids(n: number, age = 18): Map<PlayerId, Player> {
  const data = generateLeague({ seed: 77 })
  const base = [...data.players.values()].filter((p) => p.position !== 'G')
  const out = new Map<PlayerId, Player>()
  for (let i = 0; i < n; i++) {
    const p = structuredClone(base[i % base.length]!)
    p.id = `frame-kid-${i}` as PlayerId
    p.age = age
    p.heightCm = 176 + (i % 17)
    p.weightKg = Math.round(0.97 * (p.heightCm - 100) + ((i * 7) % 13) - 6)
    delete p.frame
    delete p.devPace
    delete p.devDrift
    delete p.retiredYear
    out.set(p.id, p)
  }
  return out
}

function summers(players: Map<PlayerId, Player>, n: number, seed: number, frameMod?: (id: PlayerId) => number): void {
  const rng = new Rng(seed)
  for (let y = 0; y < n; y++) developPlayers({ players, gamesPlayedById: () => 60, year: 2030 + y, rng, ...(frameMod ? { frameMod } : {}) })
}

describe('frame — the traits', () => {
  it('are stable per player and spread around the mean fill', () => {
    const ps = [...kids(1500).values()]
    const a = ps.map((p) => frameTraits(p))
    expect(ps.map((p) => frameTraits(p))).toEqual(a)
    const mean = a.reduce((s, t) => s + t.fill, 0) / a.length
    expect(mean).toBeGreaterThan(MEAN_FILL - 0.6)
    expect(mean).toBeLessThan(MEAN_FILL + 0.6)
    const spurts = a.filter((t) => t.spurt).length / a.length
    expect(spurts).toBeGreaterThan(0.01)
    expect(spurts).toBeLessThan(0.06)
  })

  it('shares of the fill sum to one, and a late filler gets more of it late', () => {
    for (const timing of [-1.5, 0, 2.5]) {
      let s = 0
      for (let a = 15; a < 30; a++) s += fillShare(a, timing)
      expect(s).toBeCloseTo(1, 6)
    }
    const after21 = (t: number): number => [22, 23, 24, 25, 26].reduce((s, a) => s + fillShare(a, t), 0)
    expect(after21(2)).toBeGreaterThan(after21(0) + 0.2)
    expect(after21(-1.5)).toBeLessThan(after21(0))
  })
})

describe('frame — summers', () => {
  it('a typical draftee adds several kg by 23; height moves a little; it is deterministic', () => {
    const a = kids(600), b = kids(600)
    const kg0 = new Map([...a.values()].map((p) => [p.id, p.weightKg!]))
    const cm0 = new Map([...a.values()].map((p) => [p.id, p.heightCm!]))
    summers(a, 5, 11)
    summers(b, 5, 11)
    expect([...a.values()].map((p) => [p.weightKg, p.heightCm])).toEqual([...b.values()].map((p) => [p.weightKg, p.heightCm]))
    const gain = [...a.values()].map((p) => p.weightKg! - kg0.get(p.id)!)
    const mean = gain.reduce((s, g) => s + g, 0) / gain.length
    expect(mean).toBeGreaterThan(3.5)
    expect(mean).toBeLessThan(6.5)
    expect(gain.filter((g) => g >= 9).length).toBeGreaterThan(0)
    const cm = [...a.values()].map((p) => p.heightCm! - cm0.get(p.id)!)
    expect(Math.min(...cm)).toBeGreaterThanOrEqual(0)
    expect(cm.filter((c) => c >= 2).length / cm.length).toBeLessThan(0.2)
  })

  it('late fillers are still adding weight after 21; early ones mostly are not', () => {
    const ps = kids(800, 21)
    const kg0 = new Map([...ps.values()].map((p) => [p.id, p.weightKg!]))
    summers(ps, 4, 5)
    const lateGain: number[] = [], earlyGain: number[] = []
    for (const p of ps.values()) {
      const t = frameTraits(p, p.frame)
      const g = p.weightKg! - kg0.get(p.id)!
      if (t.timing >= 1) lateGain.push(g)
      else if (t.timing <= -0.8) earlyGain.push(g)
    }
    const m = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length)
    expect(lateGain.length).toBeGreaterThan(20)
    expect(m(lateGain)).toBeGreaterThan(m(earlyGain) + 1.5)
  })

  it('training and a conditioning coach speed the fill, and the frame moves strength', () => {
    const plain = kids(400), trained = kids(400)
    summers(plain, 4, 9)
    summers(trained, 4, 9, () => 1.3)
    const m = (ps: Map<PlayerId, Player>, f: (p: Player) => number): number => [...ps.values()].reduce((s, p) => s + f(p), 0) / ps.size
    expect(m(trained, (p) => p.weightKg!)).toBeGreaterThan(m(plain, (p) => p.weightKg!) + 0.8)
    expect(m(trained, (p) => p.ratings.physical.strength)).toBeGreaterThan(m(plain, (p) => p.ratings.physical.strength))
  })
})

describe('frame — old saves and the draft listing', () => {
  it('a frame attached on load never moves his listing; an imported recent pick gets a draft listing', () => {
    const p = [...kids(1, 21).values()][0]!
    p.draftYear = 2028
    const before = { h: p.heightCm, w: p.weightKg }
    ensureFrame(p, 2031)
    expect({ h: p.heightCm, w: p.weightKg }).toEqual(before)
    expect(p.frame!.draft?.year).toBe(2028)
    expect(p.frame!.draft!.weightKg!).toBeLessThanOrEqual(p.weightKg!)
    expect(deriveFrame(p, 2031)).toEqual(p.frame)
  })

  it('the profile reads the change since draft day', () => {
    const p = [...kids(1, 18).values()][0]!
    markDraftListing(p, 2030)
    expect(sinceDraft(p)).toBeNull()
    p.weightKg! += 6
    expect(sinceDraft(p)).toEqual({ year: 2030, kg: 6, cm: 0 })
  })
})
