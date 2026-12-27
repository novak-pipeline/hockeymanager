/** Promotion and relegation: what the drop and the race for promotion do to AI clubs, their coaches and their GMs. */
import { describe, expect, it } from 'vitest'
import { Rng } from '@engine/shared/rng'
import { offseasonFirings, seatHeat, type CoachSeat } from './coachCarousel'
import { buildDismissal, dismissalOdds, isDisappointingSeason, type GmSeat } from './gmCarousel'
import { deriveLivePosture, type TableRead } from './gmPersona'

const read = (over: Partial<TableRead>): TableRead => ({ gamesPlayed: 60, paceGap: -25, leaderGap: 45, seasonGames: 82, ...over })
const club = (table?: TableRead, moved?: 'up' | 'down') =>
  deriveLivePosture({ coreAge: 27, strengthRank: 30, teamCount: 32, year: 2030, ...(table ? { table } : {}), ...(moved ? { moved } : {}) })

describe('the stance of an AI club', () => {
  it('a club near the drop keeps its men; one cut adrift, or in an ordinary league, sells', () => {
    expect(club(read({})).posture).toBe('rebuild')
    for (const dropGap of [6, 0, -6]) expect(club(read({ dropGap }))).toMatchObject({ posture: 'retool', personaDriven: 'stayUp' })
    expect(club(read({ dropGap: -6 })).reason).toMatch(/6 points short of staying up/)
    expect(club(read({ dropGap: -20 })).posture).toBe('rebuild')
    expect(club(read({ dropGap: -6, gamesPlayed: 10 })).personaDriven).toBeUndefined()
  })
  it('a club near promotion buys', () => {
    expect(club(read({ upGap: -4 }))).toMatchObject({ posture: 'contend', personaDriven: 'goUp' })
    expect(club(read({ upGap: -20 })).posture).toBe('rebuild')
  })
  it('nobody tears down the summer they move', () => {
    expect(club().posture).toBe('rebuild')
    expect(club(undefined, 'up')).toMatchObject({ posture: 'retool', personaDriven: 'stayUp' })
    expect(club(undefined, 'down')).toMatchObject({ posture: 'retool', personaDriven: 'goUp' })
  })
})

describe('the men in charge', () => {
  const coach: CoachSeat = { teamId: 'a', teamName: 'Alpha', teamAbbr: 'ALP', coachId: 'c', coachName: 'Lee Vann', tenure: 2, predictedRank: 9, currentRank: 15, pointsPct: 0.42, gamesPlayed: 82 }
  it('a coach among the last three sits hotter, and relegation is said in his division\'s places', () => {
    const tier = { first: 1, name: 'Division One' }
    expect(seatHeat({ ...coach, tier: { ...tier, inDrop: true } }, 32)).toBeCloseTo(seatHeat(coach, 32) + 0.2)
    const fired = (t: CoachSeat['tier']): number =>
      Array.from({ length: 400 }, (_, i) => offseasonFirings({ seats: [{ ...coach, ...(t ? { tier: t } : {}) }], teamsInLeague: 32, rng: new Rng(i) }).length).reduce((a, b) => a + b, 0)
    expect(fired({ ...tier, moved: 'down' })).toBeGreaterThan(fired(undefined) * 1.4)
    expect(fired({ ...tier, moved: 'up' })).toBe(0)
  })
  it('a relegation nobody predicted is a case against the GM, a promotion never is', () => {
    const gm: GmSeat = { teamId: 'a', teamName: 'Alpha', teamAbbr: 'ALP', gmName: 'Sam Holt', tenure: 4, missStreak: 1, predictedRank: 18, finalRank: 25, madePlayoffs: false, rebuilding: false }
    const down = { ...gm, predictedRank: 10, finalRank: 14, tier: { first: 1, name: 'Division One', moved: 'down' as const } }
    expect(isDisappointingSeason(down, 32)).toBe(true)
    expect(isDisappointingSeason({ ...down, tier: { ...down.tier, moved: 'up' } }, 32)).toBe(false)
    expect(dismissalOdds(down, 32)).toBeGreaterThan(dismissalOdds({ ...down, tier: { first: 1, name: 'Division One' } }, 32))
    expect(dismissalOdds({ ...down, tenure: 1 }, 32)).toBe(0)
    expect(buildDismissal({ ...gm, tier: { first: 17, name: 'Division Two' } }, 0, new Rng(1)).body).toMatch(/Picked 2nd in September, the club finished 9th in Division Two/)
  })
})
