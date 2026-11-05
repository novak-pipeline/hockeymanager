import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Contract, Player } from '@domain'
import {
  aavOf, buyoutCost, flatStructure, frontLoadIndex, remainingPayYears, retirementRecapture,
  shapedStructure, shapeOf, validateStructure,
} from './contractStructure'
import {
  applySlide, bonusOverage, clubMeetsStance, deadSeasonSlides, elcCeiling, elcTermForAge, entryLevelAsk,
  entryLevelContract, pathForLeague, perfBonusEarned, prospectStance, rightsDeadline, slidesAllowed,
  SLIDE_GAMES, standardEntryLevel,
} from './entryLevel'
import { normalizeOffer, offerBand, offerValue, openEntryLevelNegotiation, type ContractOffer } from './negotiation'
import { agentReadLine, offerReadLine, rightsWarning } from './contractProse'

const flat = (salary: number, years: number): Contract => ({
  salary, yearsRemaining: years, expiryYear: 2030, noTradeClause: false, twoWay: false,
})

function kid(age: number, over: Partial<Player> = {}): Player {
  const data = generateLeague({ seed: 11 })
  const p = [...data.players.values()].find((x) => x.position !== 'G')!
  return Object.assign(p, { age }, over)
}

describe('entry-level term and money', () => {
  it('sets the term by age at signing', () => {
    expect([18, 21, 22, 23, 24, 25].map(elcTermForAge)).toEqual([3, 3, 2, 2, 1, 0])
  })

  it('a top pick asks for more than a late pick, and nobody asks past the ceiling', () => {
    const top = entryLevelAsk(kid(18, { draftOverall: 1, draftRound: 1 }))
    const late = entryLevelAsk(kid(18, { draftOverall: 200, draftRound: 7 }))
    expect(top.salary).toBeGreaterThanOrEqual(late.salary)
    expect(top.perfBonus).toBeGreaterThan(late.perfBonus)
    expect(top.salary).toBeLessThanOrEqual(elcCeiling())
  })

  it('a holdout asks for the top of the scale', () => {
    const p = kid(19, { draftOverall: 150, draftRound: 5 })
    expect(entryLevelAsk(p, true).salary).toBe(elcCeiling())
  })

  it('writes a real two-way deal with the structure on it', () => {
    const c = standardEntryLevel(kid(18, { draftOverall: 10, draftRound: 1 }), 2027)
    expect(c.twoWay).toBe(true)
    expect(c.yearsRemaining).toBe(3)
    expect(c.entryLevel?.signedAge).toBe(18)
    expect(c.minorSalary).toBeGreaterThan(0)
    expect(aavOf(c.payYears!)).toBe(c.salary)
  })
})

describe('the slide', () => {
  const deal = (age: number): Contract => entryLevelContract({ age, year: 2027, salary: 900_000, signingBonusPct: 0, perfBonus: 0, minorSalary: 80_000 })

  it('an 18-year-old can slide twice, a 19-year-old once, a 20-year-old never', () => {
    expect([18, 19, 20].map(slidesAllowed)).toEqual([2, 1, 0])
  })

  it('gives the year back under the games line and burns it at the line', () => {
    const c = deal(18)
    expect(deadSeasonSlides(c, SLIDE_GAMES - 1)).toBe(true)
    expect(deadSeasonSlides(c, SLIDE_GAMES)).toBe(false)
    c.yearsRemaining -= 1
    applySlide(c)
    expect(c.yearsRemaining).toBe(3)
    expect(c.expiryYear).toBe(2031)
    expect(c.entryLevel?.slidesUsed).toBe(1)
  })

  it('stops after the slides he has', () => {
    const c = deal(19)
    applySlide(c)
    expect(deadSeasonSlides(c, 0)).toBe(false)
    expect(deadSeasonSlides(deal(20), 0)).toBe(false)
  })

  it('a slide never moves the pay schedule off the right season', () => {
    const c = entryLevelContract({ age: 18, year: 2027, salary: 900_000, signingBonusPct: 10, perfBonus: 0, minorSalary: 80_000 })
    c.yearsRemaining -= 1
    applySlide(c)
    expect(remainingPayYears(c)).toHaveLength(3)
  })
})

describe('rights clock', () => {
  it('runs by where he plays', () => {
    expect(pathForLeague('OHL')).toBe('junior')
    expect(pathForLeague('NCAA')).toBe('college')
    expect(pathForLeague('USHL')).toBe('college')
    expect(pathForLeague('SHL')).toBe('europe')
    expect(rightsDeadline(2027, 'junior')).toBe(2029)
    expect(rightsDeadline(2027, 'college')).toBe(2031)
    expect(rightsDeadline(2027, 'europe')).toBe(2031)
  })

  it('most camps sign; some hold out, want a path, or go home', () => {
    const counts = { ready: 0, wantsPath: 0, holdout: 0, returning: 0 }
    for (let i = 0; i < 4000; i++) {
      counts[prospectStance({ playerId: `p${i}`, year: 2030, path: 'college', finalYear: false, blocked: false, loyalty: 10, ambition: 10 })]++
    }
    expect(counts.ready / 4000).toBeGreaterThan(0.55)
    expect(counts.returning).toBeGreaterThan(0)
    expect(counts.holdout).toBeGreaterThan(0)
    expect(counts.wantsPath).toBeGreaterThan(0)
  })

  it('the answer is the same every time it is asked', () => {
    const a = { playerId: 'p77', year: 2031, path: 'europe' as const, finalYear: true, blocked: true, loyalty: 12, ambition: 8 }
    expect(prospectStance(a)).toBe(prospectStance({ ...a }))
  })

  it('a depth pick who holds out does not get met, a first-rounder does', () => {
    expect(clubMeetsStance(kid(19, { draftOverall: 2, draftRound: 1 }), 'holdout')).toBe(true)
    const late = kid(19, { draftOverall: 215, draftRound: 7 })
    late.potential = 40
    expect(clubMeetsStance(late, 'returning')).toBe(false)
  })
})

describe('structure', () => {
  it('front and back shapes keep the AAV and stay legal at every term', () => {
    for (const shape of ['front', 'back'] as const) {
      for (let y = 2; y <= 8; y++) {
        const s = shapedStructure(6_000_000, y, shape, 0)
        expect(aavOf(s)).toBe(6_000_000)
        expect(validateStructure(s).ok).toBe(true)
        expect(shapeOf(s)).toBe(shape)
      }
    }
  })

  it('refuses a deal that pays everything up front', () => {
    const y = [{ salary: 14_000_000, bonus: 0 }, { salary: 2_000_000, bonus: 0 }, { salary: 2_000_000, bonus: 0 }]
    const codes = validateStructure(y).problems.map((p) => p.code)
    expect(codes).toContain('tooSteep')
    expect(codes).toContain('tailTooThin')
  })

  it('refuses a deal that is mostly bonus', () => {
    expect(validateStructure(flatStructure(6_000_000, 3, 50)).problems.map((p) => p.code)).toContain('bonusTooBig')
  })

  it('an old flat contract is priced exactly as it always was', () => {
    const c = flat(6_000_000, 3)
    const b = buyoutCost(c, 30)
    expect(b.total).toBe(12_000_000)
    expect(b.years).toBe(6)
    expect(b.perYear).toBe(2_000_000)
    expect(buyoutCost(c, 24).total).toBe(6_000_000)
  })

  it('EXPLOIT: front-loading never buys a cheaper buyout', () => {
    const plain = flat(6_000_000, 4)
    const front: Contract = { ...plain, payYears: shapedStructure(6_000_000, 6, 'front'), yearsRemaining: 4 }
    expect(buyoutCost(front, 30).total).toBeGreaterThanOrEqual(buyoutCost(plain, 30).total)
  })

  it('signing bonus still owed is paid in full in a buyout', () => {
    const noBonus = flat(6_000_000, 3)
    const withBonus: Contract = { ...noBonus, payYears: flatStructure(6_000_000, 3, 30) }
    const b = buyoutCost(withBonus, 30)
    expect(b.bonusOwed).toBeGreaterThan(0)
    expect(b.total).toBeGreaterThan(buyoutCost(noBonus, 30).total)
  })

  it('EXPLOIT: retiring on a front-loaded deal hands back what the cap never charged', () => {
    const payYears = shapedStructure(6_000_000, 6, 'front')
    const c: Contract = { ...flat(6_000_000, 2), payYears }
    expect(retirementRecapture(c)).toBeGreaterThan(0)
    expect(retirementRecapture(flat(6_000_000, 2))).toBe(0)
  })

  it('EXPLOIT: a deal signed at 35 stays on the books in full', () => {
    const c: Contract = { ...flat(4_000_000, 2), signedAge: 36 }
    expect(retirementRecapture(c)).toBe(8_000_000)
  })

  it('reads the headline numbers back off the pay table', () => {
    const offer: ContractOffer = { salary: 1, years: 9, signingBonusPct: 0, clause: 'none', twoWay: false, payYears: flatStructure(5_000_000, 4, 20) }
    const n = normalizeOffer(offer)
    expect(n.salary).toBe(5_000_000)
    expect(n.years).toBe(4)
    expect(n.signingBonusPct).toBe(20)
  })
})

describe('what an offer is worth', () => {
  const ask: ContractOffer = { salary: 6_000_000, years: 5, signingBonusPct: 0, clause: 'none', twoWay: false }

  it('front-loading is worth a little, back-loading costs a little, flat is unchanged', () => {
    const p = kid(28)
    const v = (s: 'flat' | 'front' | 'back'): number => offerValue(p, { ...ask, payYears: shapedStructure(6_000_000, 5, s) }, ask)
    expect(v('front')).toBeGreaterThan(v('flat'))
    expect(v('back')).toBeLessThan(v('flat'))
    expect(v('front') - v('flat')).toBeLessThan(0.05)
    expect(frontLoadIndex(flatStructure(6_000_000, 5))).toBe(0)
  })

  it('a first contract at the ask reads as a yes unless he needs a path', () => {
    const p = kid(19, { draftOverall: 40, draftRound: 2 })
    const ready = openEntryLevelNegotiation({ player: p, year: 2028, stance: 'ready' })
    expect(offerBand({ player: p, state: ready, offer: ready.ask })).toBe('yes')
    const path = openEntryLevelNegotiation({ player: p, year: 2028, stance: 'wantsPath' })
    expect(offerBand({ player: p, state: path, offer: path.ask })).toBe('close')
    expect(offerBand({ player: p, state: path, offer: path.ask, rolePitch: 'path' })).toBe('yes')
  })
})

describe('performance bonuses', () => {
  it('pays a quarter per test met', () => {
    const line = { position: 'F', gp: 70, goals: 24, assists: 20 }
    expect(perfBonusEarned(800_000, line)).toBe(400_000)
    expect(perfBonusEarned(800_000, { position: 'F', gp: 70, goals: 30, assists: 40 })).toBe(800_000)
    expect(perfBonusEarned(0, line)).toBe(0)
  })

  it('only the part over the ceiling rolls to next year', () => {
    expect(bonusOverage({ capUsed: 90, ceiling: 100, earned: 5 })).toBe(0)
    expect(bonusOverage({ capUsed: 98, ceiling: 100, earned: 5 })).toBe(3)
    expect(bonusOverage({ capUsed: 110, ceiling: 100, earned: 5 })).toBe(5)
  })
})

describe('the writing', () => {
  const slot = /\{[a-zA-Z.]+\}|undefined/
  const banned = /\b(?:NHL|AHL|NHLPA|CBA|OHL|WHL|NCAA)\b|%/

  it('fills every slot, never prints a percentage or a league mark', () => {
    for (let i = 0; i < 60; i++) {
      for (const band of ['yes', 'close', 'short', 'far'] as const) {
        const t = offerReadLine(band, `k${i}`, { last: 'Poulin', agent: 'Marty Walsh' })
        expect(t.length).toBeGreaterThan(5)
        expect(t).not.toMatch(slot)
        expect(t).not.toMatch(banned)
      }
      for (const top of ['money', 'term', 'role', 'winning', 'home'] as const) {
        const t = agentReadLine(top, `k${i}`, { last: 'Poulin', agent: 'Marty Walsh', clubLine: 'Your roster helps you here.' })
        expect(t).not.toMatch(slot)
        expect(t).not.toMatch(banned)
      }
      const m = rightsWarning(`k${i}`, { name: 'Sam Poulin', deadline: '2029', where: 'junior', club: 'Barrie', pos: 'C', age: '19', tail: 'Your call.' })
      expect(`${m.headline} ${m.body}`).not.toMatch(slot)
      expect(`${m.headline} ${m.body}`).not.toMatch(banned)
    }
  })

  it('rotates, so a list of kids does not read as one sentence', () => {
    const lines = new Set(Array.from({ length: 40 }, (_, i) => rightsWarning(`p${i}`, { name: 'X', deadline: '2029', where: 'college', club: 'Y', pos: 'C', age: '20', tail: '' }).body.slice(0, 12)))
    expect(lines.size).toBeGreaterThanOrEqual(4)
  })
})
