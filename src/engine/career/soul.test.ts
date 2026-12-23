/**
 * The hockey soul leftovers (docs/HOCKEY-SOUL.md): goalie confidence, lasting marks, outdoor games and former players
 * on staff. Each one does what it says, stays small and survives a save. How often they happen over seasons is measured
 * by soul.harness.test.ts.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import type { Player, ScheduledGame } from '@domain'
import {
  confidenceAfterNight, CONFIDENCE_EDGE, confidenceFactor, confidenceLevel, confidenceNetChange, confidenceRest, confidenceStory, expectedSavePct, type GoalieConfidence, type NetNight,
} from '@engine/league/goalieConfidence'
import { addMark, BIG_GAME_EDGE, COMEBACK_MISSED, COMEBACK_PLAYED, playoffMen, seasonsInARow, SOLD_SEASONS } from '@engine/league/lastingMarks'
import { canHostOutdoors, HOST_REST, pickOutdoorGames, type OutdoorPick } from '@engine/league/outdoorGames'
import { HEAD_COACH_WAIT, hireRetiredPlayer } from '@engine/league/staff'
import { Rng } from '@engine/shared/rng'
import { GOALIE_MIND_POOL, MARK_POOL, OUR_RETIREE_JOB_POOL, OUTDOOR_NAMED_POOL, OUTDOOR_RESULT_POOL } from '@engine/story/soulPools'
import { staffSheet } from './staffMarket'
import { dayToDateISO } from './views'

/* eslint-disable @typescript-eslint/no-explicit-any */
const night = (sa: number, ga: number, won = ga <= 2, day = 10): NetNight => ({ year: 2026, day, oppId: 't9', sa, ga, won })
const play = (nights: NetNight[], composure = 50): GoalieConfidence =>
  nights.reduce<GoalieConfidence | undefined>((c, n) => confidenceAfterNight(c, n, 0.903, composure), undefined)!
const career = (seed = 41): any => { const d = generateLeague({ seed }); return new Career(d, seed, d.league.teams[0]!) }
const reload = (c: any): any => Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', new Date(0).toISOString()))))

describe('goalie confidence', () => {
  it('follows what happened to him, and says why', () => {
    const up = play([night(30, 1), night(28, 0), night(31, 0)])
    expect(confidenceLevel(up)).toBe('flying')
    expect(confidenceStory(up, { year: 2026, day: 11 })).toMatchObject({ why: 'shutouts', n: 2, sa: 59, ga: 0 })
    const down = play([night(25, 5), night(28, 5), night(24, 6)])
    expect(confidenceLevel(down)).toBe('rattled')
    expect(confidenceStory(down, { year: 2026, day: 11 })).toMatchObject({ why: 'shelled', ga: 6, sa: 24 })
    expect(confidenceLevel(play([night(30, 3), night(30, 3), night(30, 2)]))).toBe('steady')
  })

  it('is small on the ice, calmer men lose less, and it comes back by itself', () => {
    const worst = play(Array.from({ length: 12 }, () => night(20, 9)), 10)
    expect(confidenceFactor(worst)).toBeLessThanOrEqual(1 + CONFIDENCE_EDGE)
    expect(confidenceFactor(play(Array.from({ length: 12 }, () => night(35, 0))))).toBeGreaterThanOrEqual(1 - CONFIDENCE_EDGE)
    expect(play([night(25, 6)], 90).v).toBeGreaterThan(play([night(25, 6)], 20).v)
    let c = worst
    for (let d = 0; d < 14; d++) c = confidenceRest(c)
    expect(confidenceLevel(c)).toBe('steady')
  })

  it('winning and losing the net move two men the same distance', () => {
    expect(confidenceNetChange(undefined, 'won', 2026, 5).v).toBeCloseTo(-confidenceNetChange(undefined, 'lost', 2026, 5).v)
  })

  it('an average goalie having average nights stays level', () => {
    expect(expectedSavePct(60, 0.903, 60)).toBeCloseTo(0.903, 3)
  })

  it('reaches the sim, the profile and the squad, and survives a save', () => {
    const c = career()
    const id = c.userTeam.lines.goalies[0]
    const g: Player = c.data.players.get(id)
    expect(c.goalieConfidenceTonight(id)).toBe(1)
    expect(c.getPlayer(id).goalieMind).toBeUndefined()
    g.netMind = play([night(30, 1), night(28, 0), night(31, 0)])
    g.netMind.nights.forEach((n) => { n.year = c.year; n.oppId = c.data.league.teams[3] })
    expect(c.goalieConfidenceTonight(id)).toBeLessThan(1)
    expect(c.getPlayer(id).goalieMind).toMatchObject({ level: 'flying', why: 'shutouts', nights: 2, shotsAgainst: 59 })
    expect(c.getSquad().rows.find((r: any) => r.playerId === id).goalieMind.level).toBe('flying')
    const back = reload(c)
    expect(back.data.players.get(id).netMind).toEqual(g.netMind)
    expect(back.getPlayer(id).goalieMind).toEqual(c.getPlayer(id).goalieMind)
  }, 60_000)

  it('mails the GM twice a season at most, a month apart', () => {
    const c = career()
    const g: Player = c.data.players.get(c.userTeam.lines.goalies[0])
    const before = c.news.length
    for (let day = 1; day <= 180; day++) {
      g.netMind = play([night(24, 6, false, day), night(25, 7, false, day), night(24, 6, false, day)])
      g.netMind.nights.forEach((n) => { n.year = c.year; n.oppId = c.data.league.teams[3] })
      c.goalieMindMail(g, day)
    }
    expect(c.news.length - before).toBe(2)
  }, 60_000)
})

describe('lasting marks', () => {
  it('come once each, and change what they say they change', () => {
    const c = career()
    const p: Player = c.data.players.get(c.userTeam.lines.forwards[0][0])
    p.leadership = 60
    p.personality = { ...p.personality, loyalty: 15, determination: 12 }
    const mark = { year: 2026, teamId: 't0' }
    expect(addMark(p, { ...mark, kind: 'raisedCup', why: 'captain' })).toBe(true)
    expect(p.leadership).toBe(68)
    expect(addMark(p, { ...mark, kind: 'raisedCup', why: 'captain' })).toBe(false)
    expect(p.leadership).toBe(68)
    addMark(p, { ...mark, kind: 'soldOn', why: 'trade', n: 9 })
    expect(p.personality.loyalty).toBe(11)
    const resolve = (): Player => p
    expect(playoffMen(resolve)(p.id)).toBe(p)
    addMark(p, { ...mark, kind: 'bigGame', why: 'cupGoal', oppId: 't1' })
    expect(playoffMen(resolve)(p.id).composites.scoring).toBeCloseTo(Math.min(99, p.composites.scoring * (1 + BIG_GAME_EDGE)))
    const back = reload(c)
    expect(back.data.players.get(p.id).marks).toEqual(p.marks)
    expect(back.getPlayer(p.id).marks.map((m: any) => m.kind)).toEqual(['raisedCup', 'soldOn', 'bigGame'])
  }, 60_000)

  it('a long injury marks him only once he has played his way back', () => {
    const c = career()
    const id = c.userTeam.lines.forwards[0][0]
    const p: Player = c.data.players.get(id)
    const res = (toi: number): any => ({ homeTeamId: c.userTeamId, awayTeamId: c.data.league.teams[1], playerStats: new Map([[id, { toi }]]) })
    const hurt = (n: number): void => {
      p.injuryStatus = { kind: 'injury', description: 'knee', gamesRemaining: 5 } as any
      for (let i = 0; i < n; i++) c.noteComebacks(res(0))
      p.injuryStatus = null
    }
    hurt(COMEBACK_MISSED - 1)
    for (let i = 0; i < COMEBACK_PLAYED; i++) c.noteComebacks(res(900))
    expect(p.marks ?? []).toEqual([])
    hurt(COMEBACK_MISSED + 3)
    for (let i = 0; i < COMEBACK_PLAYED - 1; i++) c.noteComebacks(res(900))
    expect(p.marks ?? []).toEqual([])
    c.noteComebacks(res(900))
    expect(p.marks).toMatchObject([{ kind: 'cameBack', why: 'injury', n: COMEBACK_MISSED + 3 }])
  }, 60_000)

  it('counts straight seasons with one club only', () => {
    const l = (season: number, ...clubs: string[]): { season: number; clubs: string[] } => ({ season, clubs })
    expect(seasonsInARow([l(2020, 'A'), l(2021, 'A'), l(2022, 'A')], 'A')).toBe(3)
    expect(seasonsInARow([l(2019, 'A'), l(2021, 'A'), l(2022, 'A')], 'A')).toBe(2)
    expect(seasonsInARow([l(2021, 'A'), l(2022, 'B')], 'A')).toBe(0)
    // a year the source never recorded is neither counted nor a break
    expect(seasonsInARow([l(2023, 'A'), l(2024, 'A'), l(2026, 'A')], 'A', new Set([2025]))).toBe(3)
    expect(seasonsInARow([l(2023, 'A'), l(2024, 'B'), l(2026, 'A')], 'A', new Set([2025]))).toBe(1)
  })

  it('marks a man traded after a long stay, also when the imported history stops a year early', () => {
    const c = career()
    const [from, to] = c.data.league.teams
    const club = c.data.teams.get(from)
    const [long, short] = club.roster.map((id: string) => c.data.players.get(id))
    c.historyLeagueLabel = () => 'Big League'
    const past = (n: number): any[] => Array.from({ length: n }, (_, i) => ({ year: c.year - 2 - i, club: club.name, league: 'Big League' }))
    for (const [p, n] of [[long, SOLD_SEASONS - 1], [short, 3]] as const) {
      p.stats = []
      p.marks = undefined
      p.careerHistory = past(n)
      c.gp.set(p.id, 20)
      c.markSoldOn(p.id, from, to)
    }
    expect(long.marks).toMatchObject([{ kind: 'soldOn', why: 'trade', n: SOLD_SEASONS }])
    expect(short.marks ?? []).toEqual([])
  })
})

describe('outdoor games', () => {
  const past = (years: number): { picks: OutdoorPick[]; c: any } => {
    const c = career()
    const all: OutdoorPick[] = []
    for (let i = 0; i < years; i++) {
      const y = c.year + 1 + i
      c.nextSeasonSchedule = null
      const games: ScheduledGame[] = c.upcomingSchedule(y)
      for (const p of c.outdoorGames.filter((x: OutdoorPick) => x.year === y)) {
        expect(games.find((g) => (g.id as string) === p.gameId)?.outdoor).toBeTruthy()
        all.push(p)
      }
    }
    return { picks: all, c }
  }

  it('one or two a season, on the right days, in cold cities, taking turns', () => {
    const { picks, c } = past(16)
    const by = new Map<number, OutdoorPick[]>()
    for (const p of picks) by.set(p.year, [...(by.get(p.year) ?? []), p])
    expect(by.size).toBe(16)
    for (const [y, ps] of by) {
      expect(ps.filter((p) => p.kind === 'newYear').length, `${y}`).toBe(1)
      expect(ps.length).toBeLessThanOrEqual(2)
      for (const p of ps) {
        const g = c.outdoorGames.find((x: OutdoorPick) => x.gameId === p.gameId && x.year === y)
        expect(g).toBeTruthy()
        expect(canHostOutdoors(c.data.teams.get(p.homeId).city)).toBe(true)
        expect(p.tempC).toBeLessThanOrEqual(4)
        if (p.sky === 'snow') expect(p.tempC).toBeLessThanOrEqual(1)
      }
    }
    const february = picks.filter((p) => p.kind === 'february').length
    expect(february).toBeGreaterThan(4)
    expect(february).toBeLessThan(16)
    for (const a of picks) for (const b of picks) if (a !== b && a.homeId === b.homeId) expect(Math.abs(a.year - b.year)).toBeGreaterThanOrEqual(HOST_REST)
  }, 120_000)

  it('is the same every time it is asked, survives a save, and moves no game', () => {
    const c = career()
    c.phase = 'offseason'
    const y = c.year + 1
    const first = structuredClone(c.upcomingSchedule(y))
    c.nextSeasonSchedule = null
    expect(c.upcomingSchedule(y)).toEqual(first)
    const back = reload(c)
    expect(back.upcomingSchedule(y)).toEqual(first)
    for (const p of c.outdoorGames.filter((x: OutdoorPick) => x.year === y)) {
      const iso = dayToDateISO(y, first.find((g: ScheduledGame) => (g.id as string) === p.gameId).day)
      if (p.kind === 'newYear') expect([`${y + 1}-01-01`, `${y + 1}-01-02`, `${y}-12-31`]).toContain(iso)
      else expect(new Date(`${iso}T00:00:00Z`).getUTCDay()).toBe(6)
    }
  }, 120_000)

  it('picks nothing when nobody has a winter, and nothing already played', () => {
    const c = career()
    const args = {
      year: c.year, schedule: c.data.league.schedule, dateOf: (d: number) => dayToDateISO(c.year, d), divisionOf: () => '', rivalry: () => 0,
      past: [], userTeamId: c.userTeamId, since: c.year,
    }
    expect(pickOutdoorGames({ ...args, cityOf: () => 'Tampa Bay', afterDay: 0, rng: new Rng(1) })).toEqual([])
    expect(pickOutdoorGames({ ...args, cityOf: () => 'Boston', afterDay: 400, rng: new Rng(1) })).toEqual([])
  }, 60_000)

  it('the schedule says so, and keeps the weather to itself until the day is close', () => {
    const c = career()
    const mine = c.data.league.schedule.filter((g: ScheduledGame) => g.homeTeamId === c.userTeamId || g.awayTeamId === c.userTeamId)
    for (const g of c.data.league.schedule) delete g.outdoor
    c.outdoorCheckedYear = c.year
    mine[5].outdoor = { kind: 'newYear', venue: 'ballpark', tempC: -6, sky: 'snow' }
    expect(c.getSchedule().entries[5].outdoor).toEqual({ kind: 'newYear', venue: 'ballpark' })
    mine[0].outdoor = { kind: 'newYear', venue: 'stadium', tempC: -2, sky: 'clear' }
    expect(c.getSchedule().entries[0].outdoor).toMatchObject({ tempC: -2, sky: 'clear' })
  }, 60_000)
})

describe('former players on staff', () => {
  const man = (c: any, pos: string): Player => {
    const p = [...c.data.players.values()].find((x: any) => x.position === pos) as Player
    p.leadership = 85
    return p
  }
  it('a goalie coaches goalies and a defenceman coaches defencemen', () => {
    const c = career()
    const as = (p: Player): any => staffSheet(hireRetiredPlayer({ player: p, role: 'assistantCoach', rng: new Rng(3) }))
    const g = as(man(c, 'G'))
    const d = as(man(c, 'D'))
    expect(g.coachingGoaltenders).toBeGreaterThan(g.coachingForwards + 3)
    expect(d.coachingDefensemen).toBeGreaterThan(d.coachingGoaltenders + 3)
    // the same man, once a leader and once a quiet one
    const quiet = as({ ...man(c, 'D'), leadership: 35 })
    expect(d.manManagement).toBeGreaterThanOrEqual(quiet.manManagement + 4)
  }, 60_000)

  it('nobody runs a bench straight off the ice', () => {
    const c = career()
    const p = man(c, 'C')
    const plan = { track: 'coach', roles: ['assistantCoach', 'headCoach'], wants: '', reason: '' }
    p.retiredYear = c.year - HEAD_COACH_WAIT + 1
    expect(c.retireeRolesNow(p, plan)).toEqual(['assistantCoach'])
    p.retiredYear = c.year - HEAD_COACH_WAIT
    expect(c.retireeRolesNow(p, plan)).toEqual(['assistantCoach', 'headCoach'])
  }, 60_000)
})

describe('soul pools', () => {
  it('use only their slots and are three deep', () => {
    const pools = [
      [GOALIE_MIND_POOL, ['last', 'lastPoss', 'opp', 'n', 'N', 'ga', 'sa', 'sv']],
      [MARK_POOL, ['name', 'last', 'lastPoss', 'opp', 'n', 'N']],
      [OUR_RETIREE_JOB_POOL, ['name', 'last', 'gp', 'team', 'job', 'season']],
      [OUTDOOR_NAMED_POOL, ['home', 'away', 'city', 'date']],
      [OUTDOOR_RESULT_POOL, ['winner', 'loser', 'city', 'score', 'how', 'temp']],
    ] as const
    const ids = new Set<string>()
    for (const [pool, slots] of pools) {
      const buckets = new Map<string, number>()
      for (const v of pool) {
        expect(ids.has(v.id)).toBe(false)
        ids.add(v.id)
        for (const m of `${v.text} ${v.text2 ?? ''}`.matchAll(/\{(\w+)\}/g)) expect(slots, v.id).toContain(m[1])
        const k = JSON.stringify(v.conditions ?? {})
        buckets.set(k, (buckets.get(k) ?? 0) + 1)
      }
      for (const [k, n] of buckets) expect(n, k).toBeGreaterThanOrEqual(3)
    }
  })
})
