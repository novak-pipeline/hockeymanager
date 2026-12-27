import { describe, expect, it } from 'vitest'
import { JOB_ANSWER_POOL, jobAnswer, LEAVING_POOL, leavingWhy, ONE_MORE_POOL, oneMoreYear, type RetireeMind } from './retirementTalk'

const man = (over: Partial<RetireeMind> = {}): RetireeMind => ({
  plan: { track: 'coach', roles: ['assistantCoach', 'scout'] }, age: 38, determination: 12, ambition: 12, baseline: 12,
  gamesHere: 400, word: 0, morale: 60, payShare: 0.02, family: 0.4, abroad: false, ...over,
})
const rolls = Array.from({ length: 200 }, (_, i) => (i + 0.5) / 200)
const share = (m: RetireeMind, role: 'assistantCoach' | 'scout' | 'assistantGM'): number => rolls.filter((r) => jobAnswer(m, role, r).yes).length / rolls.length
const again = (m: RetireeMind, why: 'body' | 'hurt'): number => rolls.filter((r) => oneMoreYear(m, { why, contender: false }, r)).length / rolls.length

describe('the job offer to a man who is stopping', () => {
  it('is never a sure thing, and who he is decides it', () => {
    const club = man()
    expect(share(club, 'assistantCoach')).toBeGreaterThan(0.6)
    expect(share(club, 'assistantCoach')).toBeLessThan(1)
    expect(share(club, 'assistantCoach')).toBeGreaterThan(share(club, 'scout'))
    expect(share(club, 'scout')).toBeGreaterThan(share(club, 'assistantGM'))
    expect(share(man({ plan: { track: 'out', roles: [] } }), 'scout')).toBeLessThan(0.35)
    expect(share(man({ plan: { track: 'out', roles: [] } }), 'scout')).toBeGreaterThan(0)
    expect(share(man({ family: 1, abroad: true }), 'assistantCoach')).toBeLessThan(share(club, 'assistantCoach'))
    expect(share(man({ word: -2, morale: 25 }), 'assistantCoach')).toBeLessThan(share(club, 'assistantCoach') - 0.2)
    expect(share(man({ gamesHere: 20 }), 'assistantCoach')).toBeLessThan(share(club, 'assistantCoach'))
    expect(share(man({ payShare: 0.12 }), 'assistantCoach')).toBeLessThan(share(club, 'assistantCoach'))
  })
  it('a no says why, and every reason has words for it', () => {
    expect(jobAnswer(man({ plan: { track: 'out', roles: [] } }), 'scout', 0.999)).toEqual({ yes: false, why: 'done' })
    expect(jobAnswer(man(), 'assistantGM', 0.999)).toEqual({ yes: false, why: 'role' })
    for (const why of ['done', 'role', 'family', 'money', 'treated']) expect(JOB_ANSWER_POOL.filter((v) => v.conditions?.yes === 'no' && v.conditions?.why === why).length).toBe(3)
    for (const why of ['hurt', 'cup', 'minutes', 'age', 'body']) expect(LEAVING_POOL.filter((v) => v.conditions?.why === why).length).toBe(3)
    expect(ONE_MORE_POOL.length).toBe(9)
  })
  it('one more year: likelier from a younger, healthier man', () => {
    expect(again(man({ age: 36 }), 'body')).toBeGreaterThan(again(man({ age: 41 }), 'body'))
    expect(again(man(), 'body')).toBeGreaterThan(again(man(), 'hurt'))
    expect(leavingWhy({ hurt: false, wonCup: true, age: 36, games: 80, clubGames: 82 })).toBe('cup')
    expect(leavingWhy({ hurt: false, wonCup: false, age: 36, games: 20, clubGames: 82 })).toBe('minutes')
  })
})
