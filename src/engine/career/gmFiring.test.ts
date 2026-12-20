import { describe, expect, it } from 'vitest'
import { firingCase, firingLines, firedOutcome, type FiringFacts } from './gmFiring'
import { buildSeasonReviewScene, resolveSeasonReview, type SeasonReviewFacts } from './boardMeeting'
import { Rng } from '@engine/shared/rng'

const BANNED = /delve|testament|tapestry|landscape|journey|navigate|underscore|showcase|pivotal|crucial|remains to be seen|only time will tell|\{[a-zA-Z]+\}|undefined|NaN/

function facts(over: Partial<FiringFacts> = {}): FiringFacts {
  return {
    teamName: 'Calgary Flames',
    seasons: 3,
    ranks: [{ year: 2026, rank: 24 }, { year: 2027, rank: 21 }, { year: 2028, rank: 26 }],
    targetRank: 14,
    mandateText: 'Make the playoffs.',
    missStreak: 3,
    warnings: 2,
    promisesBroken: 1,
    playoffAppsHere: 0,
    severance: 'two years, $3.4 million',
    draftee: { name: 'Lane Hutson', pick: 9, year: 2027 },
    tradeWin: null,
    openings: 3,
    ...over,
  }
}

describe('firingLines', () => {
  it('names the run of finishes when the misses are a streak', () => {
    expect(firingCase(facts())).toBe('streak')
    const text = firingLines(facts(), 'k').map((l) => l.text).join(' | ')
    expect(text).toContain('24th, 21st and 26th')
    expect(text).toMatch(/three/i)
  })

  it('reads the rebuild plan back when the plan ran out', () => {
    const f = facts({ plan: { startYear: 2026, length: 3, baseRank: 29 }, ranks: [{ year: 2027, rank: 32 }, { year: 2028, rank: 31 }, { year: 2029, rank: 31 }] })
    expect(firingCase(f)).toBe('plan')
    for (let k = 0; k < 12; k++) {
      const reason = firingLines(f, `p${k}`).find((l) => l.part === 'reason')!.text
      expect(reason).toMatch(/2026/)
      expect(reason).toMatch(/three|Three/)
      expect(reason).toContain('32nd, 31st and 31st')
      expect(reason).not.toMatch(BANNED)
    }
  })

  it('quotes the written warnings when one bad season had them', () => {
    const f = facts({ missStreak: 1, warnings: 2, ranks: [{ year: 2028, rank: 27 }] })
    expect(firingCase(f)).toBe('warned')
    const text = firingLines(f, 'k').map((l) => l.text).join(' ')
    expect(text).toContain('twice')
    expect(text).toContain('27th')
  })

  it('credits what he leaves behind, pays the deal and points at the market', () => {
    const lines = firingLines(facts(), 'k')
    const text = lines.map((l) => l.text).join(' ')
    expect(text).toContain('Lane Hutson')
    expect(text).toContain('9th')
    expect(text).toContain('$3.4 million')
    expect(lines[lines.length - 1]!.speakerId).toBe('agm')
    expect(lines[lines.length - 1]!.text).toMatch(/three/i)
  })

  it('falls back from draft to trade to playoff springs, and leaves out what is not true', () => {
    const t = firingLines(facts({ draftee: null, tradeWin: 'the Lardis trade' }), 'k').map((l) => l.text).join(' ')
    expect(t).toContain('The Lardis trade')
    const p = firingLines(facts({ draftee: null, playoffAppsHere: 2 }), 'k').map((l) => l.text).join(' ')
    expect(p).toMatch(/two playoff springs/i)
    const bare = firingLines(facts({ draftee: null, promisesBroken: 0, severance: null, openings: 0 }), 'k')
    expect(bare).toHaveLength(1)
    expect(bare.map((l) => l.text).join(' ')).not.toMatch(/promise|paid|phone|chair/)
  })

  it('every variant of every case renders clean', () => {
    for (let i = 0; i < 40; i++) {
      for (const over of [{}, { missStreak: 1, warnings: 1 }, { missStreak: 1, warnings: 0, ranks: [{ year: 2028, rank: 30 }] }, { promisesBroken: 3, openings: 1, draftee: null, tradeWin: 'the Smith trade' }]) {
        for (const l of firingLines(facts(over), `k${i}`)) {
          expect(l.text).not.toMatch(BANNED)
          expect(l.text).toMatch(/^[A-Z0-9"']/)
          expect(l.text).not.toMatch(/\bonce from|either one|1 years/)
        }
      }
    }
  })
})

describe('the fired review scene', () => {
  const review = (over: Partial<SeasonReviewFacts> = {}): SeasonReviewFacts => ({
    year: 2028, teamName: 'Calgary Flames',
    owner: { id: 'o', name: 'Marlene Brandt', demeanor: 'fiery' },
    coach: { id: 'c', name: 'Ray Solari' }, agm: { id: 'a', name: 'Dev Okafor' },
    finalRank: 26, targetRank: 14, mandateText: 'Make the playoffs.', madePlayoffs: false, wonCup: false,
    verdict: 'failed', fired: true, promises: [], confidence: 10, patience: 5, firing: facts(), ...over,
  })

  it('tells him why, then gives him a last word that never costs him', () => {
    const scene = buildSeasonReviewScene(review(), new Rng(1))
    const text = scene.opening.map((l) => l.text).join(' ')
    expect(text).toContain('24th, 21st and 26th')
    expect(scene.agenda[0]!.options.map((o) => o.id)).toEqual(['handshake', 'speak'])
    const shake = resolveSeasonReview(review(), 'handshake')
    expect(shake.reputationDelta).toBe(2)
    const speak = resolveSeasonReview(review(), 'speak')
    expect(speak.reputationDelta ?? 0).toBe(0)
    expect(firedOutcome('speak', 'Marlene Brandt').summary).toContain('Marlene Brandt')
  })

  it('an old save without the record keeps the old scene', () => {
    const { firing: _f, ...old } = review()
    void _f
    const scene = buildSeasonReviewScene(old, new Rng(1))
    expect(scene.agenda[0]!.options.map((o) => o.id)).toEqual(['own', 'defend'])
  })
})
