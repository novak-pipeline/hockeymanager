/**
 * One career from three books: no season missing, none counted twice, every top-league season under a top-league club.
 */
import { describe, expect, it } from 'vitest'
import type { Player, SeasonStats } from '@domain/player'
import { careerSeasons, clubSpells, gapsIn, missingSeasons, sumSeasons, type CareerRecordCtx, type CareerSeason } from './careerRecord'

const bucket = (goals: number, assists: number) => ({ goals, assists, shots: 0, timeOnIce: 0 })
const filed = (season: number, teamId: string, gp: number, g: number, a: number, over: Partial<SeasonStats> = {}): SeasonStats => ({
  season, teamId, gamesPlayed: gp, ev: bucket(g, a), pp: bucket(0, 0), pk: bucket(0, 0), plusMinus: 0, penaltyMinutes: 0,
  saves: 0, shotsAgainst: 0, goalsAgainst: 0, shutouts: 0, ...over,
} as unknown as SeasonStats)
const row = (year: number, club: string, league: string, gp: number, g: number, a: number) => ({
  year, club, league, gamesPlayed: gp, goals: g, assists: a, plusMinus: 0, penaltyMinutes: 0,
  wins: 0, losses: 0, otLosses: 0, shutouts: 0, saves: 0, goalsAgainst: 0, minutes: 0,
})
const man = (over: Partial<Player>): Player => ({ id: 'p1', stats: [], ...over } as unknown as Player)
const NAMES: Record<string, string> = { t1: 'Harbor Gulls', t2: 'Mill City Saws', farm1: 'Harbor Chicks' }
const ctx = (over: Partial<CareerRecordCtx> = {}): CareerRecordCtx => ({
  label: 'Big League', year: 2030, nameOf: (id) => NAMES[id],
  topClubOf: (id) => (id === 'farm1' ? 't1' : id === 't1' || id === 't2' ? id : null), ...over,
})

describe('careerSeasons', () => {
  it('lets the save win over the database for one year and keeps both leagues of a call-up year', () => {
    const p = man({
      careerHistory: [row(2023, 'Harbor Gulls', 'Big League', 80, 20, 30), row(2026, 'Harbor Gulls', 'Big League', 5, 0, 0)] as never,
      stats: [filed(2026, 't1', 70, 25, 25), filed(2026, 'farm1', 8, 5, 5, { league: 'ahl' } as never)],
    })
    const rows = careerSeasons(p, ctx())
    expect(rows.map((r) => [r.year, r.top, r.gamesPlayed])).toEqual([[2023, true, 80], [2026, false, 8], [2026, true, 70]])
    expect(sumSeasons(rows.filter((r) => r.top))).toMatchObject({ seasons: 2, gamesPlayed: 150, points: 100 })
  })

  it('does not add a season in progress that has already been filed', () => {
    const live: CareerSeason = { ...careerSeasons(man({ stats: [filed(2030, 't1', 82, 10, 10)] }), ctx())[0]!, source: 'live' }
    const rows = careerSeasons(man({ stats: [filed(2030, 't1', 82, 10, 10)] }), ctx({ live: () => [live] }))
    expect(rows).toHaveLength(1)
    expect(careerSeasons(man({}), ctx({ live: () => [live] }))).toHaveLength(1)
  })

  it('never files a top-league season under the farm club or under nobody', () => {
    const p = man({ stats: [filed(2027, 'farm1', 40, 3, 4), filed(2028, 'FA', 60, 9, 9)] })
    expect(careerSeasons(p, ctx()).map((r) => r.club)).toEqual(['Harbor Gulls', undefined])
    // another book remembers whom he finished 2028 with
    expect(careerSeasons(p, ctx({ clubIn: (_, y) => (y === 2028 ? 't2' : undefined) }))[1]!.club).toBe('Mill City Saws')
    // and when it only knows that he moved, the season has no club rather than the wrong one
    expect(careerSeasons(p, ctx({ clubIn: (_, y) => (y === 2027 ? null : undefined) }))[0]!.club).toBeUndefined()
  })

  it('splits a traded season between his clubs', () => {
    const p = man({
      stats: [filed(2028, 't2', 80, 30, 30, {
        clubs: [
          { teamId: 't1', gamesPlayed: 50, goals: 20, assists: 15, wins: 0, shutouts: 0 },
          { teamId: 't2', gamesPlayed: 30, goals: 10, assists: 15, wins: 0, shutouts: 0 },
        ],
      })],
    })
    const spells = clubSpells(careerSeasons(p, ctx()), (id) => NAMES[id])
    expect(spells.map((s) => [s.club, s.gamesPlayed, s.points])).toEqual([['Harbor Gulls', 50, 35], ['Mill City Saws', 30, 25]])
  })
})

describe('the seasons nobody has', () => {
  it('finds the hole between the database and the save, only for men who played on both sides of it', () => {
    const vet = man({ careerHistory: [row(2024, 'Harbor Gulls', 'Big League', 80, 1, 1)] as never, stats: [filed(2026, 't1', 80, 1, 1)] })
    const rookie = man({ stats: [filed(2026, 't1', 80, 1, 1)] })
    const missing = missingSeasons([vet, rookie], 2026)
    expect(missing).toEqual([2025])
    expect(gapsIn(careerSeasons(vet, ctx()), missing)).toEqual([2025])
    expect(gapsIn(careerSeasons(rookie, ctx()), missing)).toEqual([])
  })
})
