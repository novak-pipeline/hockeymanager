import { describe, expect, it } from 'vitest'
import type { InjuryCause } from '@domain'
import { injureNow } from '@engine/league/condition'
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

  it('the diagnosis fits what was seen, and the games out are the same draw as without it', () => {
    const p = (): Player => ({ injuryStatus: null }) as unknown as Player
    for (let s = 0; s < 400; s++) for (const cause of CAUSES) {
      const a = injureNow(p(), new Rng(s))
      const b = injureNow(p(), new Rng(s), undefined, cause)
      expect(b.gamesRemaining).toBe(a.gamesRemaining)
      expect(b.kind).not.toBe('illness')
      if (cause !== 'block') expect(b.description).not.toMatch(/block/)
      if (cause !== 'fight') expect(b.description).not.toMatch(/fight/)
      if (cause !== 'hit' && cause !== 'boards') expect(b.description).not.toMatch(/\bhit\b/)
    }
  })
})
