/**
 * The scout's eye: stable per scout, disagreement comes from the kid's real
 * shape meeting the man's taste, and every reason line is true and filled.
 */
import { describe, expect, it } from 'vitest'
import type { Player } from '@domain'
import {
  EYE_LENSES, EYE_POOL_GOALIE, EYE_POOL_SKATER, eyeReason, eyeSummary, regionOf, scoutEyeOf, scoutEyeRead, scoutEyeVoice, traitShape,
  type EyeLens, type ScoutEye,
} from './scoutEye'

function ratings(over: Partial<Record<'skate' | 'size' | 'sense' | 'skill' | 'compete', number>> = {}) {
  const b = 55
  const sk = over.skate ?? b, sz = over.size ?? b, se = over.sense ?? b, sl = over.skill ?? b, co = over.compete ?? b
  return {
    technical: { wristShot: sl, slapShot: sl, stickhandling: sl, passing: sl, deflections: b, faceoffs: b },
    physical: { speed: sk, acceleration: sk, strength: sz, balance: sk, stamina: b, agility: sk, height: sz },
    mental: { offensiveIQ: se, defensiveIQ: se, positioning: se, vision: se, aggression: co, composure: b, workRate: co, discipline: b, anticipation: se },
    defensive: { checking: co, shotBlocking: b, stickChecking: b, takeaway: b },
  }
}

function kid(id: string, over: Parameters<typeof ratings>[0], extra: Partial<Player> = {}): Player {
  return {
    id, name: `Kid ${id}`, age: 18, position: 'C', handedness: 'L', role: 'x',
    ratings: ratings(over), potential: ratings(over), composites: {},
    personality: { ambition: 50, professionalism: 50, loyalty: 50, temperament: 50, determination: 50 },
    contract: { salary: 0, yearsRemaining: 0, expiryYear: 0, noTradeClause: false, twoWay: false },
    stats: [], fatigue: 0, morale: 50, injuryStatus: null, form: 0, ...extra,
  } as unknown as Player
}

/** An eye with a chosen love and doubt, nothing else. */
function eye(id: string, loves: EyeLens, doubts: EyeLens, home: ScoutEye['home'] = 'Canada'): ScoutEye {
  const weights = {} as Record<EyeLens, number>
  for (const l of EYE_LENSES) weights[l] = l === loves ? 1 : l === doubts ? -0.8 : 0
  return { scoutId: id, weights, loves, doubts, home, misread: 0 }
}

describe('scout eye', () => {
  it('is stable for a scout and differs between scouts', () => {
    const a1 = scoutEyeOf({ id: 'sc-1', judgment: 60 })
    const a2 = scoutEyeOf({ id: 'sc-1', judgment: 60 })
    expect(a1).toEqual(a2)
    const eyes = Array.from({ length: 24 }, (_, i) => scoutEyeOf({ id: `sc-${i}`, judgment: 60 }))
    expect(new Set(eyes.map((e) => e.loves)).size).toBeGreaterThanOrEqual(4)
    for (const e of eyes) expect(e.loves).not.toBe(e.doubts)
  })

  it('a better judge misreads less', () => {
    expect(scoutEyeOf({ id: 'x', judgment: 90 }).misread).toBeLessThan(scoutEyeOf({ id: 'x', judgment: 30 }).misread)
  })

  it('specialty steers what he pays for', () => {
    for (let i = 0; i < 12; i++) {
      const e = scoutEyeOf({ id: `def-${i}`, judgment: 60, specialty: 'Defense' })
      expect(['sense', 'compete']).toContain(e.loves)
    }
  })

  it('two scouts split on the same kid because of his real shape', () => {
    // A big, slow kid: the size scout is high, the skating scout is low.
    const big = kid('big', { size: 80, skate: 38 })
    const sizeGuy = scoutEyeRead(eye('s1', 'size', 'skill'), big, null)
    const skateGuy = scoutEyeRead(eye('s2', 'skating', 'size'), big, null)
    expect(sizeGuy.lean).toBeGreaterThan(2)
    expect(skateGuy.lean).toBeLessThan(-2)
    // A flat kid (no standout trait) gives neither of them a reason to move.
    const flat = kid('flat', {})
    expect(Math.abs(scoutEyeRead(eye('s1', 'size', 'skill'), flat, null).lean)).toBeLessThan(0.5)
    expect(scoutEyeRead(eye('s1', 'size', 'skill'), flat, null).mode).toBe('flat')
  })

  it('home patch lifts a kid from his region only', () => {
    const e = eye('s', 'skating', 'size', 'Sweden')
    const k = kid('k', {})
    expect(scoutEyeRead(e, k, 'Sweden').lean).toBeGreaterThan(scoutEyeRead(e, k, 'Canada').lean)
    expect(scoutEyeRead(e, k, 'Sweden').mode).toBe('home')
    expect(regionOf('SHL')).toBe('Sweden')
    expect(regionOf('OHL')).toBe('Canada')
    expect(regionOf(undefined, 'Finland')).toBe('Finland')
  })

  it('reason lines are true to the shape and fully filled', () => {
    const shapes: Array<Parameters<typeof ratings>[0]> = [
      { skate: 80 }, { skate: 35 }, { size: 82 }, { size: 32 }, { sense: 78 }, { sense: 34 }, { skill: 80 }, { skill: 33 }, { compete: 79 }, { compete: 30 }, {},
    ]
    let n = 0
    for (const [i, sh] of shapes.entries()) {
      for (const loves of EYE_LENSES) for (const doubts of EYE_LENSES) {
        if (loves === doubts) continue
        const e = eye(`e${loves}${doubts}`, loves, doubts)
        const p = kid(`p${i}`, sh, { heightCm: 190 })
        const r = scoutEyeRead(e, p, null)
        const line = eyeReason(e, r, p, null)
        expect(line.length).toBeGreaterThan(10)
        expect(line).not.toMatch(/\{|\}|undefined/)
        // A line naming a trait only fires when that trait really stands out.
        if (r.lens) {
          const d = traitShape(p)[r.lens]
          if (r.mode.endsWith('+')) expect(d).toBeGreaterThan(0)
          if (r.mode.endsWith('-')) expect(d).toBeLessThan(0)
          // love+ / doubt- lift him; love- / doubt+ drop him.
          if (r.mode === 'love+' || r.mode === 'doubt-') expect(r.lean).toBeGreaterThan(0)
          if (r.mode === 'love-' || r.mode === 'doubt+') expect(r.lean).toBeLessThan(0)
        }
        n++
      }
    }
    expect(n).toBeGreaterThan(200)
  })

  it('pools have equal-depth siblings and no banned words', () => {
    for (const pool of [EYE_POOL_SKATER, EYE_POOL_GOALIE]) {
      const byCase = new Map<string, number>()
      for (const v of pool) {
        const k = JSON.stringify(v.conditions)
        byCase.set(k, (byCase.get(k) ?? 0) + 1)
        expect(v.text).not.toMatch(/\b(delve|showcase|pivotal|crucial|elevate|testament|truly)\b/i)
      }
      for (const [, n] of byCase) expect(n).toBeGreaterThanOrEqual(3)
    }
  })

  it('the summary names the eye in words, no numbers', () => {
    const s = eyeSummary(eye('s', 'skating', 'size', 'Finland'))
    expect(s.line).toMatch(/skating/)
    expect(s.line).toMatch(/Finland/)
    expect(s.line).not.toMatch(/\d/)
  })

  it('out loud, a doubt bigger than the home pull beats home loyalty (the board lean is unchanged)', () => {
    const big = kid('voice1', { size: 68 })
    const e = eye('s-v', 'skating', 'size', 'Canada')
    const board = scoutEyeRead(e, big, 'Canada')
    const said = scoutEyeVoice(e, big, 'Canada')
    expect(board.mode).toBe('home')
    expect(said.mode).toBe('doubt+')
    expect(said.lens).toBe('size')
    expect(said.lean).toBe(board.lean)
    // Nothing strong in his eye: the home line stands.
    const plain = kid('voice2', {})
    expect(scoutEyeVoice(e, plain, 'Canada').mode).toBe('home')
    // Away from home the voice is the board's read.
    const fast = kid('voice3', { skate: 75 })
    expect(scoutEyeVoice(e, fast, 'Sweden')).toEqual(scoutEyeRead(e, fast, 'Sweden'))
  })
})

