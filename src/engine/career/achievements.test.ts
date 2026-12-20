import { describe, expect, it } from 'vitest'
import type { ChronicleEvent } from '@engine/story/chronicle'
import {
  ACHIEVEMENTS, achievementsView, emptyAchievements, evaluateAchievements, normalizeAchievements, tallyChronicle, tallySeries,
  type AchievementFacts,
} from './achievements'
import { emptyOffice } from './office'

const facts = (over: Partial<AchievementFacts> = {}): AchievementFacts => ({
  year: 2027, userTeamId: 'u', office: emptyOffice(2027), seasonWins: 0, seasonPoints: 0, captainId: null,
  boardConfidence: 60, firedAtYear: null, ...over,
})

const ev = (n: number, kind: ChronicleEvent['kind'], teamIds: string[], details?: ChronicleEvent['details'], userInvolved = true): ChronicleEvent => ({
  id: `ch-2027-${String(n).padStart(6, '0')}`, year: 2027, day: 10, kind, teamIds, playerIds: [], headline: '', userInvolved, ...(details ? { details } : {}),
})

describe('achievement list', () => {
  it('has 30-40 entries with unique ids and Steam API names', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(30)
    expect(ACHIEVEMENTS.length).toBeLessThanOrEqual(40)
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length)
    const api = ACHIEVEMENTS.map((a) => a.steamApiName)
    expect(new Set(api).size).toBe(api.length)
    for (const n of api) expect(n).toMatch(/^ACH_[A-Z0-9_]+$/)
  })
})

describe('evaluateAchievements', () => {
  it('a fresh career unlocks nothing', () => {
    const s = emptyAchievements()
    expect(evaluateAchievements(s, facts(), 1)).toEqual([])
    expect(s.unlocked).toEqual([])
  })

  it('the first win unlocks once, is announced, and is stamped with the day', () => {
    const s = emptyAchievements()
    expect(evaluateAchievements(s, facts({ seasonWins: 1 }), 4)).toEqual(['firstWin'])
    expect(s.fresh).toEqual(['firstWin'])
    expect(s.unlocked[0]).toEqual({ id: 'firstWin', year: 2027, day: 4 })
    expect(evaluateAchievements(s, facts({ seasonWins: 2 }), 5)).toEqual([])
  })

  it('reads the Office: Cups, titles, challenges and picks', () => {
    const office = emptyOffice(2027)
    office.keys.push('cup:2027', 'division:2027', 'conf:2027', 'award:mvp:2027', 'record:p1:goals:2027')
    office.challenges['tenStraight'] = { done: true, year: 2027 }
    office.challenges['dynasty'] = { done: true, year: 2031 }
    office.picks.push(['p9', [2027, 1, 1]])
    office.history.push({ year: 2027, ptsPct: 0.6, rank: 3, teams: 32, playoffs: true, divisionWin: true, cup: true, promisesMet: 0, promisesMissed: 0, rivalSeries: false })
    const s = emptyAchievements()
    const got = evaluateAchievements(s, facts({ office, captainId: 'p9' }), 0)
    expect(got).toEqual(expect.arrayContaining(['cup', 'divisionTitle', 'conferenceTitle', 'awardWinner', 'recordBreaker', 'tenStraight', 'dynasty', 'firstPick', 'firstOverall', 'draftedCaptain', 'playoffs']))
    expect(got).not.toContain('backToBack')
  })

  it('a drafted 100-point man and a 50-goal scorer are read off this season\'s lines', () => {
    const office = emptyOffice(2027)
    office.picks.push(['p1', [2024, 2, 40]])
    office.season.lines.push(['p1', [82, 41, 60]], ['p2', [80, 52, 20]])
    const s = emptyAchievements()
    const got = evaluateAchievements(s, facts({ office }), 180)
    expect(got).toContain('drafted100')
    expect(got).toContain('fiftyGoals')
  })

  it('a 100-point man who was not your pick does not count as drafted', () => {
    const office = emptyOffice(2027)
    office.season.lines.push(['p3', [82, 45, 60]])
    expect(evaluateAchievements(emptyAchievements(), facts({ office }), 180)).not.toContain('drafted100')
  })

  it('survives the hot seat only after the season turns and the GM is still employed', () => {
    const s = emptyAchievements()
    expect(evaluateAchievements(s, facts({ boardConfidence: 30 }), 50)).not.toContain('hotSeat')
    expect(s.tally.hotSeatYear).toBe(2027)
    expect(evaluateAchievements(s, facts({ boardConfidence: 40 }), 0)).not.toContain('hotSeat')
    expect(evaluateAchievements(s, facts({ year: 2028, boardConfidence: 40 }), 1)).toContain('hotSeat')
  })

  it('a hot seat that ended in a firing does not count', () => {
    const s = emptyAchievements()
    evaluateAchievements(s, facts({ boardConfidence: 20 }), 50)
    expect(evaluateAchievements(s, facts({ year: 2028, firedAtYear: 2027 }), 1)).not.toContain('hotSeat')
  })

  it('quiet mode records an old save\'s unlocks without announcing them', () => {
    const s = emptyAchievements()
    const got = evaluateAchievements(s, facts({ seasonWins: 30, seasonPoints: 101 }), 70, false)
    expect(got).toEqual(['firstWin', 'hundredPoints'])
    expect(s.fresh).toEqual([])
  })

  it('is deterministic: the same facts unlock the same list in the same order', () => {
    const office = emptyOffice(2027)
    office.keys.push('cup:2027', 'bestRecord:2027')
    const a = emptyAchievements(); const b = emptyAchievements()
    expect(evaluateAchievements(a, facts({ office, seasonWins: 5 }), 3)).toEqual(evaluateAchievements(b, facts({ office, seasonWins: 5 }), 3))
  })
})

describe('the tally', () => {
  it('counts the user\'s trades and captaincies once, past the cursor', () => {
    const s = emptyAchievements()
    const events = [
      ev(1, 'trade', ['u', 'x']),
      ev(2, 'trade', ['x', 'y'], undefined, false),
      ev(3, 'captaincy', ['u'], { media: 'named' }),
      ev(4, 'hotSeat', ['u'], { media: 'recovered' }),
    ]
    tallyChronicle(s, events, 'u')
    tallyChronicle(s, events, 'u')
    expect(s.tally).toMatchObject({ trades: 1, captainsNamed: 1, coachRecovered: 1 })
    expect(s.cursor).toBe(4)
    expect(evaluateAchievements(s, facts(), 10)).toEqual(expect.arrayContaining(['firstTrade', 'captainNamed']))
  })

  it('series: a sweep, a game 7 win', () => {
    const s = emptyAchievements()
    tallySeries(s, [true, true, true, true])
    tallySeries(s, [true, false, false, true, false, true, true])
    expect(s.tally).toMatchObject({ seriesWon: 2, sweeps: 1, game7Wins: 1 })
    expect(evaluateAchievements(s, facts(), 200)).toEqual(expect.arrayContaining(['seriesWin', 'sweep', 'gameSeven']))
  })
})

describe('state and view', () => {
  it('normalize drops unknown ids and fills a missing tally', () => {
    const s = normalizeAchievements({ version: 1, unlocked: [{ id: 'gone', year: 1, day: 1 }, { id: 'cup', year: 2027, day: 0 }], fresh: ['gone'], cursor: 9 } as never)
    expect(s.unlocked.map((u) => u.id)).toEqual(['cup'])
    expect(s.fresh).toEqual([])
    expect(s.tally.trades).toBe(0)
    expect(s.cursor).toBe(9)
  })

  it('the view lists every achievement, unlocked ones stamped', () => {
    const s = emptyAchievements()
    evaluateAchievements(s, facts({ seasonWins: 1 }), 2)
    const v = achievementsView(s)
    expect(v.total).toBe(ACHIEVEMENTS.length)
    expect(v.unlockedCount).toBe(1)
    expect(v.rows.find((r) => r.id === 'firstWin')).toMatchObject({ unlocked: true, year: 2027, day: 2 })
    expect(v.fresh).toEqual(['firstWin'])
  })
})
