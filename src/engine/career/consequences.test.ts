/**
 * The consequences layer's rules (docs/CONSEQUENCES.md): trade trust, revenge,
 * hindsight, coach grades, identity labels — and the prose pools' hygiene.
 */
import { describe, expect, it } from 'vitest'
import {
  dealMargin, trustDelta, fleecesRemembered, grudgePremium, standingDelta, FLEECE_MARGIN, starredTonight,
  regradeVerdict, hindsightScore, isSignificant, coachLetter, deriveIdentity, agentAskFactor, restoreConsequences,
  emptyConsequences, type HabitSeason,
} from './consequences'
import { CONSEQUENCE_POOLS } from './consequenceWords'

const habit = (o: Partial<HabitSeason>): HabitSeason => ({
  year: 2027, teamId: 't1', trades: 0, topPicksOut: 0, vetsIn: 0, promisesKept: 0, promisesBroken: 0, fleeces: 0,
  finalRank: 10, payrollRank: 10, teams: 32, roomMorale: 60, ...o,
})

describe('trade trust', () => {
  it('fair deals build trust; a lopsided one costs it in proportion', () => {
    expect(trustDelta(dealMargin(30, 30))).toBe(6)
    expect(trustDelta(dealMargin(30, 20))).toBeGreaterThanOrEqual(6) // the user overpaid
    const big = trustDelta(dealMargin(20, 40))
    const bigger = trustDelta(dealMargin(10, 50))
    expect(big).toBeLessThan(6)
    expect(bigger).toBeLessThan(big)
    expect(bigger).toBeGreaterThanOrEqual(-14)
  })

  it('one fleecing is free of premium; a pattern costs, then fades after three seasons', () => {
    const deals = [{ year: 2027, day: 40, margin: 0.6, label: 'the Smith trade' }]
    expect(grudgePremium(fleecesRemembered(deals, 2027).length)).toBe(0)
    deals.push({ year: 2027, day: 90, margin: 0.5, label: 'the Jones trade' })
    expect(grudgePremium(fleecesRemembered(deals, 2027).length)).toBeGreaterThan(0)
    expect(fleecesRemembered(deals, 2030).length).toBe(0)
    expect(standingDelta(0.1, 0)).toBe(1)
    expect(standingDelta(FLEECE_MARGIN, 0)).toBe(0)
    expect(standingDelta(FLEECE_MARGIN, 1)).toBe(-1)
  })
})

describe('revenge, hindsight, coaches', () => {
  it('a star night is a goal, two points, or a 30-save win', () => {
    expect(starredTonight({ goals: 1, assists: 0 })).toBe(true)
    expect(starredTonight({ goals: 0, assists: 2 })).toBe(true)
    expect(starredTonight({ goals: 0, assists: 1 })).toBe(false)
    expect(starredTonight({ goals: 0, assists: 0, saves: 31, win: true })).toBe(true)
    expect(starredTonight({ goals: 0, assists: 0, saves: 31, win: false })).toBe(false)
  })

  it('re-grades read both sides and stay even when close', () => {
    expect(regradeVerdict(50, 50)).toBe('even')
    expect(regradeVerdict(80, 40)).toBe('wonBig')
    expect(regradeVerdict(40, 80)).toBe('lostBig')
    expect(hindsightScore(10, [{ gp: 80, pts: 50, wins: 0 }])).toBeCloseTo(25)
    expect(isSignificant(5, 8)).toBe(false)
    expect(isSignificant(5, 25)).toBe(true)
  })

  it('a coach is graded against the roster he inherited', () => {
    expect(coachLetter(20, 10)).toBe('A')
    expect(coachLetter(10, 10)).toBe('C')
    expect(coachLetter(5, 14)).toBe('F')
  })
})

describe('GM identity', () => {
  it('labels come from habits, with the numbers behind them', () => {
    const id = deriveIdentity({
      habits: [habit({ trades: 6, fleeces: 1 }), habit({ year: 2028, trades: 5, fleeces: 1 })],
      draftHits: 0, draftPublicHits: 0, draftClassesJudged: 0, tenure: 2,
    })
    expect(id.labels).toContain('wheelerDealer')
    expect(id.labels).toContain('hardBargainer')
    expect(id.why.wheelerDealer).toMatch(/11 trades/)
  })

  it('a quiet, honest GM is not labelled a dealer or a breaker', () => {
    const id = deriveIdentity({
      habits: [habit({ trades: 1, promisesKept: 2 }), habit({ year: 2028, trades: 1, promisesKept: 2 }), habit({ year: 2029, trades: 0 })],
      draftHits: 0, draftPublicHits: 0, draftClassesJudged: 0, tenure: 3,
    })
    expect(id.labels).toContain('patientBuilder')
    expect(id.labels).toContain('playersGm')
    expect(id.labels).not.toContain('promiseBreaker')
    expect(agentAskFactor(id.labels)).toBeLessThan(1)
  })

  it('cap wizard and promise-breaker', () => {
    const id = deriveIdentity({
      habits: [habit({ finalRank: 4, payrollRank: 25, promisesBroken: 3 })],
      draftHits: 0, draftPublicHits: 0, draftClassesJudged: 0, tenure: 1,
    })
    expect(id.labels).toContain('capWizard')
    expect(id.labels).toContain('promiseBreaker')
    expect(agentAskFactor(id.labels)).toBeGreaterThan(1)
  })
})

describe('saved state', () => {
  it('old saves restore to defaults with the board allowed to fire', () => {
    const s = restoreConsequences(undefined)
    expect(s.boardCanFire).toBe(true)
    expect(s.money.earnings).toEqual([])
    const partial = restoreConsequences({ boardCanFire: false } as never)
    expect(partial.boardCanFire).toBe(false)
    expect(partial.trades).toEqual([])
    expect(JSON.parse(JSON.stringify(emptyConsequences()))).toEqual(emptyConsequences())
  })
})

describe('prose pools', () => {
  const BANNED = /\b(?:delve|testament|tapestry|realm|showcas\w*|underscor\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*|quietly)\b|it'?s worth noting|at the end of the day|only time will tell|remains to be seen|speaks volumes|sends? a message|game-changer/i
  it('no banned tells, unique ids, and every conditioned group has 3+ siblings', () => {
    const ids = new Set<string>()
    for (const [name, pool] of Object.entries(CONSEQUENCE_POOLS)) {
      const groups = new Map<string, number>()
      for (const v of pool) {
        expect(ids.has(v.id), `${name}: duplicate ${v.id}`).toBe(false)
        ids.add(v.id)
        expect(BANNED.test(v.text + ' ' + (v.text2 ?? '')), `${name} ${v.id}`).toBe(false)
        const key = JSON.stringify(v.conditions ?? {})
        groups.set(key, (groups.get(key) ?? 0) + 1)
      }
      for (const [k, n] of groups) expect(n, `${name} ${k}`).toBeGreaterThanOrEqual(3)
    }
  })
})
