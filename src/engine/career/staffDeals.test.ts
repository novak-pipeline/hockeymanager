import { describe, expect, it } from 'vitest'
import type { StaffMember } from '@engine/league/staff'
import { answerStaffOffer, freshContract, goingRate, moodOf, openCase, payWords, reputationStars, seasonsBehind, seasonsIn, settledPrice, staffBudget, staffStars, standing, suitorChance } from './staffDeals'

const man = (id: string, role: StaffMember['role'] = 'scout', rating = 66): StaffMember =>
  ({ id, name: `Man ${id}`, role, rating, judgment: 60, contract: { salary: goingRate(role as 'scout', rating, id, seasonsBehind({ id, rating })), through: 2027 } }) as StaffMember
const ids = Array.from({ length: 200 }, (_, i) => `m${i}`)
const avg = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length

describe('what the jobs pay', () => {
  it('a scout is paid for his seasons, $85K to $205K, and not for his eye', () => {
    const at = (seasons: number, rating = 66): number => avg(ids.map((id) => goingRate('scout', rating, id, seasons)))
    expect(at(0)).toBeLessThan(95_000)
    expect(at(25)).toBeGreaterThan(198_000)
    expect(at(12)).toBeGreaterThan(at(4) + 25_000)
    expect(at(10, 45)).toBe(at(10, 85))
    for (const id of ids) for (const f of [{}, { finds: 9, topFinds: 4 }]) {
      const c = openCase({ ...man(id), startedYear: 2000 }, f, 2027, ['A'])
      expect(c.ask).toBeLessThanOrEqual(205_000)
      expect(c.floor).toBeGreaterThanOrEqual(85_000)
      expect(c.floor).toBeLessThan(c.ask)
    }
  })
  it('a season later he has one more behind him', () => {
    expect(seasonsIn({ ...man('a'), startedYear: 2020 }, 2028)).toBe(8)
    expect(seasonsBehind({ id: 'a', rating: 80, formerPlayerId: 'p1' })).toBe(0)
  })
  it('two head coaches of the same quality can be more than a million apart, and better still pays more', () => {
    const p = ids.map((id) => goingRate('headCoach', 66, id))
    expect(Math.max(...p) - Math.min(...p)).toBeGreaterThan(1_500_000)
    expect(avg(ids.map((id) => goingRate('headCoach', 80, id)))).toBeGreaterThan(avg(p) * 1.2)
  })
})

describe('staff deals', () => {
  it('a scout with real finds asks for more, and other clubs call about him more often', () => {
    // Eight seasons in: the pay scale still has room over him. A man at the top of it cannot ask for more.
    const eight = (id: string): StaffMember => ({ ...man(id), startedYear: 2020, contract: { salary: goingRate('scout', 66, id, 8), through: 2027 } })
    const none = ids.map((id) => openCase(eight(id), {}, 2027, ['A', 'B']))
    const proven = ids.map((id) => openCase(eight(id), { finds: 3, topFinds: 1 }, 2027, ['A', 'B']))
    expect(avg(proven.map((c) => c.ask))).toBeGreaterThan(avg(none.map((c) => c.ask)) * 1.15)
    expect(proven.filter((c) => c.suitor).length).toBeGreaterThan(none.filter((c) => c.suitor).length * 2)
    expect(suitorChance('headCoach', 90, 3)).toBe(0)
    expect(suitorChance('physio', 90, 3)).toBe(0)
  })

  it('being overruled again and again costs a little; being listened to saves a little', () => {
    const ask = (heard: number, overruled: number): number => avg(ids.map((id) => openCase(man(id), { heard, overruled }, 2027, []).ask))
    expect(moodOf({ heard: 1, overruled: 1 })).toBe('none')
    expect(ask(0, 8)).toBeGreaterThan(ask(0, 0))
    expect(ask(8, 0)).toBeLessThan(ask(0, 0))
  })

  it('what he asks is always enough, and three good offers find his last number, which is lower', () => {
    for (const id of ids) {
      const c = openCase(man(id, 'assistantCoach'), {}, 2027, [])
      expect(answerStaffOffer({ ...c }, c.ask, c.years, 'assistantCoach')).toBe('signed')
      const first = c.ask
      const low = Math.ceil(c.floor * 0.9)
      const said = [1, 2, 3].map(() => answerStaffOffer(c, low, c.years, 'assistantCoach'))
      expect(said).toEqual(['close', 'close', 'final'])
      expect(c.ask).toBeLessThan(first)
      expect(answerStaffOffer(c, c.ask, c.years, 'assistantCoach')).toBe('signed')
    }
  })

  it('a lowball moves nothing, and the money without the years gets told so', () => {
    const c = openCase(man('x'), {}, 2027, [])
    const ask = c.ask
    expect(answerStaffOffer(c, Math.round(c.floor * 0.5), c.years, 'scout')).toBe('far')
    expect(c.ask).toBe(ask)
    expect(answerStaffOffer(c, c.floor, c.years === 1 ? 4 : 1, 'scout')).toBe('term')
  })

  it('the assistant GM never pays more than the man asks, or less than he takes', () => {
    for (const id of ids) {
      const c = openCase(man(id), { finds: 1 }, 2027, ['A'])
      const p = settledPrice(c, 'scout')
      expect(p).toBeLessThanOrEqual(c.ask)
      expect(p).toBeGreaterThanOrEqual(c.floor)
    }
  })

  it('first deals are staggered, and the budget always covers the men already here', () => {
    const terms = ids.map((id) => freshContract(man(id), 2027, true).through)
    for (const y of [2027, 2028, 2029]) expect(terms.filter((t) => t === y).length).toBeGreaterThan(40)
    expect(staffBudget(4_000_000, 6_000_000)).toBeGreaterThan(6_000_000)
  })

  it('reputation is close to the truth but is not it', () => {
    const off = ids.map((id) => reputationStars(id, 66) - staffStars(66))
    expect(Math.max(...off.map(Math.abs))).toBeLessThanOrEqual(1)
    expect(off.some((d) => d !== 0)).toBe(true)
  })

  it('standing stays in its range and money reads as money', () => {
    expect(standing({ finds: 20, topFinds: 9 })).toBe(3)
    expect(standing({ misses: 20 })).toBe(-2)
    expect(payWords(145_000)).toBe('$145,000')
    expect(payWords(2_400_000)).toBe('$2.4 million')
    expect(payWords(2_000_000)).toBe('$2 million')
    expect(payWords(2_350_000)).toBe('$2.35 million')
  })
})
