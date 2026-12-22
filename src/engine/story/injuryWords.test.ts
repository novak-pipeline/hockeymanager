import { describe, expect, it } from 'vitest'
import type { InjuryCause } from '@domain'
import { injureNow, INJURY_TYPES } from '@engine/league/condition'
import { Rng } from '@engine/shared/rng'
import type { Player } from '@domain'
import { injuryCardLine, injuryFeedLine, injuryHowLine } from './injuryWords'

const CAUSES: InjuryCause[] = ['hit', 'boards', 'block', 'tangle', 'nonContact', 'fight']

describe('the words on an injury', () => {
  it('every line is filled, says who when there is a who, and never claims a diagnosis', () => {
    for (const cause of CAUSES) for (const by of ['Olsen', null]) for (const serious of [true, false]) for (let seed = 0; seed < 4; seed++) {
      const f = { cause, name: 'Novak', by, serious, period: 2 }
      for (const s of [injuryCardLine(f, seed), injuryFeedLine(f, seed), injuryHowLine(f, seed)]) {
        expect(s).not.toMatch(/undefined|null|\{|concussion|broken|season|will not return/i)
        expect(s.length).toBeLessThan(110)
      }
      expect(injuryCardLine(f, seed)).toMatch(serious ? /Helped off$/ : /Off on his own$/)
      if (by && (cause === 'hit' || cause === 'boards' || cause === 'fight')) expect(injuryHowLine(f, seed)).toContain('Olsen')
    }
  })

  it('the diagnosis fits what was seen, and the games out fit the diagnosis', () => {
    // (2026-12-22: the length follows the injury — a grade 3 MCL tear is not a
    // week — so a cause that narrows the diagnosis narrows the length with it)
    const p = (): Player => ({ injuryStatus: null }) as unknown as Player
    const range = (d: string): [number, number] => {
      const gs = INJURY_TYPES.flatMap((t) => t.grades.filter((g) => g.text === d))
      return [Math.min(...gs.map((g) => g.lo)), Math.max(...gs.map((g) => g.hi))]
    }
    for (let s = 0; s < 400; s++) for (const cause of CAUSES) {
      const b = injureNow(p(), new Rng(s), undefined, cause)
      const [lo, hi] = range(b.description)
      expect(b.gamesRemaining).toBeGreaterThanOrEqual(lo)
      expect(b.gamesRemaining).toBeLessThanOrEqual(hi)
      expect(b.kind).not.toBe('illness')
      if (cause !== 'block') expect(b.description).not.toMatch(/block/)
      if (cause !== 'fight') expect(b.description).not.toMatch(/fight/)
      if (cause !== 'hit' && cause !== 'boards') expect(b.description).not.toMatch(/\bhit\b/)
    }
  })
})
