/** The bed's rules: what lifts the building, what quiets it, how a roar comes and goes, and that nothing loops. */
import { describe, expect, it } from 'vitest'
import { CrowdMoods, GRAIN_FADE_S, crowdEdge, crowdMix, houseSize, nextGrain, type CrowdNight, type CrowdNow, type Mood } from './crowdModel'

const calm: Record<Mood, number> = { up: 0, lift: 0, boo: 0, hush: 0, clap: 0 }
const plain: CrowdNight = { playoff: false, size: 0.85 }
const now: CrowdNow = { heat: 0.2, period: 1, remaining: 900, scoreDiff: 0, pressure: 0 }

describe('how keyed up the building is', () => {
  it('goes up with a late close game, overtime, bad blood and a playoff night, down with a rout', () => {
    const base = crowdEdge(now, plain)
    expect(crowdEdge({ ...now, period: 3, remaining: 60 }, plain)).toBeGreaterThan(base + 0.1)
    expect(crowdEdge({ ...now, period: 4, remaining: 200 }, plain)).toBeGreaterThan(crowdEdge({ ...now, period: 3, remaining: 60 }, plain))
    expect(crowdEdge({ ...now, heat: 0.9 }, plain)).toBeGreaterThan(base)
    expect(crowdEdge(now, { playoff: true, size: 1 })).toBeGreaterThan(base + 0.1)
    expect(crowdEdge({ ...now, scoreDiff: -5 }, plain)).toBeLessThan(crowdEdge({ ...now, scoreDiff: 5 }, plain))
    expect(crowdEdge({ ...now, scoreDiff: 5 }, plain)).toBeLessThan(base)
  })

  it('reads the house from the record, once there is one', () => {
    expect(houseSize('30-8-4', false)).toBeGreaterThan(houseSize('10-30-4', false) + 0.1)
    expect(Math.abs(houseSize('2-0-0', false) - houseSize('0-2-0', false))).toBeLessThan(0.1)
    expect(houseSize('10-30-4', true)).toBe(1)
    expect(houseSize(undefined, false)).toBeGreaterThan(0.6)
  })
})

describe('the layers', () => {
  const quiet = crowdMix(0.2, 0, calm, plain)
  it('nobody roars, boos or claps unless something happened', () => {
    for (const edge of [0, 0.5, 1]) for (const p of [-1, 0, 1]) {
      const m = crowdMix(edge, p, calm, plain)
      expect(m.bed_roar + m.bed_boo + m.bed_chant).toBe(0)
    }
  })
  it('a long shift in their end lifts the buzz; the other way it does not', () => {
    expect(crowdMix(0.2, 1, calm, plain).bed_hot).toBeGreaterThan(quiet.bed_hot * 2)
    expect(crowdMix(0.2, -1, calm, plain).bed_hot).toBeCloseTo(quiet.bed_hot)
    expect(crowdMix(0.2, -1, calm, plain).bed_murmur).toBeLessThan(quiet.bed_murmur)
  })
  it('a chance jumps, a hush nearly empties the air, a small house is quieter', () => {
    expect(crowdMix(0.2, 0, { ...calm, lift: 0.85 }, plain).bed_hot).toBeGreaterThan(quiet.bed_hot * 3)
    const h = crowdMix(0.6, 0, { ...calm, hush: 1 }, plain)
    expect(h.bed_murmur + h.bed_hot + h.bed_calm).toBeLessThan((quiet.bed_murmur + quiet.bed_calm) * 0.35)
    expect(crowdMix(0.2, 0, calm, { playoff: false, size: 0.6 }).bed_murmur).toBeLessThan(quiet.bed_murmur)
  })
})

describe('moods', () => {
  it('a roar is there at once, holds, and takes many seconds to go', () => {
    const m = new CrowdMoods()
    m.push(10, { mood: 'up', amount: 1, hold: 4, tau: 5 })
    expect(m.at(9.9).up).toBe(0)
    expect(m.at(10.01).up).toBe(1)
    expect(m.at(13.9).up).toBe(1)
    expect(m.at(19).up).toBeGreaterThan(0.3)
    expect(m.at(29).up).toBeLessThan(0.1)
    expect(m.at(60).up).toBe(0)
  })
  it('the visitors score: the cheer in the air dies', () => {
    const m = new CrowdMoods()
    m.push(0, { mood: 'up', amount: 0.8, hold: 5, tau: 5 })
    m.push(1, { mood: 'hush', amount: 0.75, hold: 2.5, tau: 3 })
    expect(m.at(1.1).up).toBeLessThan(0.25)
    expect(m.at(1.1).hush).toBeCloseTo(0.75)
  })
  it('a playoff crowd stays up longer, and two cheers never pass 1', () => {
    const a = new CrowdMoods(), b = new CrowdMoods()
    b.stamina = 1.25
    for (const m of [a, b]) for (let i = 0; i < 4; i++) m.push(i * 0.1, { mood: 'up', amount: 0.9, hold: 2, tau: 3 })
    expect(b.at(8).up).toBeGreaterThan(a.at(8).up)
    expect(a.at(0.5).up).toBeLessThanOrEqual(1)
  })
})

describe('the bed never loops', () => {
  it('every stretch starts far from the last one and is longer than its two seams', () => {
    let s = 5
    const rand = (): number => (s = (s * 16807) % 2147483647) / 2147483647
    const D = 33
    let last: number | null = null
    const starts: number[] = []
    for (let i = 0; i < 400; i++) {
      const g = nextGrain(D, last, rand)
      expect(g.offset).toBeGreaterThanOrEqual(0)
      expect(g.offset).toBeLessThan(D)
      expect(g.seconds).toBeGreaterThan(2 * GRAIN_FADE_S)
      if (last !== null) { const d = Math.abs(g.offset - last); expect(Math.min(d, D - d)).toBeGreaterThanOrEqual(D * 0.25 - 1e-9) }
      last = g.offset
      starts.push(Math.round(g.offset * 10))
    }
    // no round trip: the same three starts never follow each other twice
    const threes = starts.slice(2).map((v, i) => `${starts[i]},${starts[i + 1]},${v}`)
    expect(new Set(threes).size).toBe(threes.length)
  })
})
