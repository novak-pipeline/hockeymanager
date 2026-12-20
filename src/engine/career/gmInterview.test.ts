import { describe, expect, it } from 'vitest'
import {
  recordQuestions, recordFit, replyLine, decideInterview, internalCandidate, formerGmCandidate, preparedAnswers,
  type GMRecord, type ClubSituation,
} from './gmInterview'

const club = (rank = 24): ClubSituation => ({ teamName: 'Seattle Kraken', owner: 'Dana Ruiz', rank, n: 32 })
const rec = (over: Partial<GMRecord> = {}): GMRecord => ({
  reputation: 45, seasons: 4, cupWins: 0, last: null, labels: [], labelWhy: {}, walkedOutOf: [], turnaroundClub: null, teams: 32, ...over,
})
const fired = (inheritedRank: number | null): GMRecord['last'] => ({ teamName: 'Calgary Flames', seasons: 3, endReason: 'fired', ranks: [24, 21, 26], inheritedRank })

describe('record questions', () => {
  it('asks a fired GM about the firing, with his real finishes', () => {
    const qs = recordQuestions(rec({ last: fired(12) }), club())
    expect(qs[0]!.id).toBe('rec.fired')
    expect(qs[0]!.prompt).toContain('Calgary Flames let you go after three seasons')
    expect(qs[0]!.prompt).toContain('21st and 26th')
    expect(qs[0]!.options.find((o) => o.id === 'inherited')!.label).toContain('12th')
  })

  it('checks a claim against the record: an inherited mess is fair only if it was one', () => {
    expect(recordFit('rec.fired', 'inherited', rec({ last: fired(28) }), club())).toBe(1)
    expect(recordFit('rec.fired', 'inherited', rec({ last: fired(9) }), club())).toBe(-1)
    expect(replyLine('rec.fired', 'inherited', -1, rec({ last: fired(9) }), club())).toContain('9th')
    expect(recordFit('rec.fired', 'own', rec({ last: fired(9) }), club())).toBe(1)
  })

  it('asks only what is true, two at most, most pointed first', () => {
    expect(recordQuestions(rec(), club())).toEqual([])
    const many = recordQuestions(rec({
      last: fired(20), walkedOutOf: ['Buffalo Sabres'], cupWins: 1, labels: ['promiseBreaker', 'drafter'],
      labelWhy: { promiseBreaker: '4 promises broken, 1 kept', drafter: '2 of his 2 judged draft classes re-graded B+ or better' },
    }), club())
    expect(many.map((q) => q.id)).toEqual(['rec.fired', 'rec.walked'])
    const cup = recordQuestions(rec({ cupWins: 2 }), club())
    expect(cup[0]!.prompt).toContain('two Cups')
    expect(recordQuestions(rec({ seasons: 1 }), club())[0]!.id).toBe('rec.new')
  })

  it('a ring wanting to "win now" with a bottom roster is a bad read', () => {
    expect(recordFit('rec.cup', 'window', rec({ cupWins: 1 }), club(28))).toBe(-1)
    expect(recordFit('rec.cup', 'window', rec({ cupWins: 1 }), club(4))).toBe(1)
    expect(replyLine('rec.cup', 'window', -1, rec({ cupWins: 1 }), club(28))).toContain('28th')
  })
})

describe('the decision', () => {
  const rivals = [internalCandidate('Pat Moreau', 70, club()), formerGmCandidate('Reid Ulmer', 'Tampa Bay Lightning', 7, 1, club())]

  it('describes the other candidates from facts', () => {
    expect(rivals[0]!.line).toBe("Seattle Kraken's assistant GM")
    expect(rivals[1]!.line).toBe('let go by Tampa Bay Lightning after seven seasons and a Cup')
  })

  it('an open seat goes to whoever comes out ahead', () => {
    const best = Math.max(...rivals.map((r) => r.strength))
    const win = decideInterview({ kind: 'open', reputation: best, fitSum: 0.5, rivals, owner: 'Dana Ruiz', key: 'k' })
    expect(win.offered).toBe(true)
    expect(win.lines[0]!.text).toMatch(/Pat Moreau|Reid Ulmer/)
    const loss = decideInterview({ kind: 'open', reputation: best - 4, fitSum: -2, rivals, owner: 'Dana Ruiz', key: 'k' })
    expect(loss.offered).toBe(false)
    expect(loss.beatenBy!.name).toBe('Reid Ulmer')
    expect(loss.summary).toContain('Reid Ulmer')
  })

  it('courting, approach and sure seats always offer, whatever was said', () => {
    for (const kind of ['courting', 'approach', 'sure'] as const) {
      expect(decideInterview({ kind, reputation: 0, fitSum: -5, rivals, owner: 'Dana Ruiz', key: kind }).offered).toBe(true)
    }
  })

  it('the prepared answer is the best-fitting one', () => {
    const qs = recordQuestions(rec({ last: fired(9) }), club())
    const a = preparedAnswers(qs, (q, o) => recordFit(q, o, rec({ last: fired(9) }), club()))
    expect(a['rec.fired']).toBe('own')
  })

  it('every reply renders clean', () => {
    const r = rec({ last: fired(10), walkedOutOf: ['X'], cupWins: 1, turnaroundClub: 'Y', labels: ['wheelerDealer', 'drafter', 'promiseBreaker'], labelWhy: {} })
    for (const q of ['rec.fired', 'rec.walked', 'rec.promises', 'rec.cup', 'rec.turn', 'rec.dealer', 'rec.drafter', 'rec.new', 'plan', 'cap', 'age', 'prospects']) {
      for (const a of ['own', 'inherited', 'owner', 'term', 'honest', 'deny', 'build', 'window', 'money', 'patient', 'faster', 'fix', 'calm', 'scouts', 'myself', 'plan', 'work']) {
        for (const fit of [-1, 0, 1]) expect(replyLine(q, a, fit, r, club())).not.toMatch(/undefined|NaN|\{/)
      }
    }
  })
})
