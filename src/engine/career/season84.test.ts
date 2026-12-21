/**
 * The 84-game season (docs/WORK-QUEUE.md 0c; the 2025 CBA extension): the default league plays 82 games in 2025-26
 * and 84 from 2026-27, as rules-edition data (`seasonLengths`). The 84-game schedule is 4 meetings with each of 7
 * division rivals (28), 3 with each of 8 same-conference clubs (24) and 2 with each of 16 other-conference clubs
 * (32); 42 home and 42 away; spread over 188 days so the nights per week and back-to-backs stay where 82 had them.
 * A career keeps the season it is in and takes the new length at the rollover; a mod that sets its own keeps it.
 */
import { describe, expect, it } from 'vitest'
import type { ScheduledGame, TeamId } from '@domain'
import { buildWeightedSchedule, generateLeague, type ScheduleTeam } from '@data/generate'
import { gamesForSeason, LEAGUE_RULES, seasonDaysFor, validateLeagueRules } from '@data/leagueRules'
import { loadModDatabase, validateModDatabase, type ModDatabase, type ModPlayer, type ModTeam } from '@data/modSchema'
import { tradeDeadlineDay } from './seasonSpans'
import { seasonLength } from '@engine/league/seasonLength'
import { Career } from './career'

interface ClubLine { games: number; home: number; days: number[]; div: number; conf: number; inter: number }

function clubLines(schedule: ScheduledGame[], teams: ScheduleTeam[]): Map<string, ClubLine> {
  const byId = new Map(teams.map((t) => [t.id as string, t]))
  const out = new Map<string, ClubLine>()
  for (const g of schedule) {
    const h = byId.get(g.homeTeamId as string)!, a = byId.get(g.awayTeamId as string)!
    const kind = h.divisionId === a.divisionId ? 'div' : h.conferenceId === a.conferenceId ? 'conf' : 'inter'
    for (const t of [h, a]) {
      const e = out.get(t.id as string) ?? { games: 0, home: 0, days: [], div: 0, conf: 0, inter: 0 }
      e.games++
      if (t === h) e.home++
      e.days.push(g.day)
      e[kind]++
      out.set(t.id as string, e)
    }
  }
  return out
}

/** Longest run of consecutive nights, and the number of back-to-backs. */
function rest(days: number[]): { longestRun: number; backToBacks: number } {
  const d = [...days].sort((x, y) => x - y)
  let run = 1, longestRun = 1, backToBacks = 0
  for (let i = 1; i < d.length; i++) {
    if (d[i] === d[i - 1]! + 1) { run++; backToBacks++ } else run = 1
    longestRun = Math.max(longestRun, run)
  }
  return { longestRun, backToBacks }
}

const league = generateLeague({ seed: 11 })
const teams: ScheduleTeam[] = league.league.teams.map((id) => {
  const t = league.teams.get(id)!
  return { id, conferenceId: t.conferenceId, divisionId: t.divisionId }
})

describe('the season length is rules data', () => {
  it('82 games in 2025-26, 84 from 2026-27 on', () => {
    expect(LEAGUE_RULES.gamesPerSeason).toBe(82)
    expect(gamesForSeason(2025)).toBe(82)
    expect(gamesForSeason(2026)).toBe(84)
    expect(gamesForSeason(2031)).toBe(84)
    expect(seasonDaysFor(82)).toBe(184)
    expect(seasonDaysFor(84)).toBe(188)
  })

  it('the validator names a bad season length', () => {
    const bad = validateLeagueRules({ ...LEAGUE_RULES, seasonLengths: { 2026: 140 } })
    expect(bad.some((p) => p.startsWith('seasonLengths:'))).toBe(true)
  })
})

describe('the 84-game schedule (2026-27)', () => {
  const s84 = buildWeightedSchedule(teams, 2026)
  const lines84 = clubLines(s84, teams)
  const lines82 = clubLines(buildWeightedSchedule(teams, 2025), teams)

  it('every club plays 84: 28 in the division, 24 in the conference, 32 against the other conference', () => {
    expect(lines84.size).toBe(32)
    for (const [id, e] of lines84) {
      expect(e.games, id).toBe(84)
      expect(e.div, id).toBe(28)
      expect(e.conf, id).toBe(24)
      expect(e.inter, id).toBe(32)
    }
    expect(s84.length).toBe((32 * 84) / 2)
  })

  it('42 home and 42 away for every club', () => {
    for (const [id, e] of lines84) expect(e.home, id).toBe(42)
  })

  it('every pairing meets as often as the format says, home and away split fairly', () => {
    const meet = new Map<string, { n: number; home: Map<string, number> }>()
    for (const g of s84) {
      const [a, b] = [g.homeTeamId as string, g.awayTeamId as string].sort()
      const e = meet.get(`${a}|${b}`) ?? { n: 0, home: new Map() }
      e.n++
      e.home.set(g.homeTeamId as string, (e.home.get(g.homeTeamId as string) ?? 0) + 1)
      meet.set(`${a}|${b}`, e)
    }
    const byId = new Map(teams.map((t) => [t.id as string, t]))
    for (const [key, e] of meet) {
      const [a, b] = key.split('|').map((id) => byId.get(id)!)
      const want = a!.divisionId === b!.divisionId ? 4 : a!.conferenceId === b!.conferenceId ? 3 : 2
      expect(e.n, key).toBe(want)
      // Each club hosts half (an odd count: one side hosts the extra game).
      for (const n of e.home.values()) expect(Math.abs(n - e.n / 2), key).toBeLessThanOrEqual(0.5)
    }
  })

  it('no club plays three nights in a row, and back-to-backs stay where the 82-game season had them', () => {
    const b2b84: number[] = [], b2b82: number[] = []
    for (const e of lines84.values()) {
      const r = rest(e.days)
      expect(r.longestRun).toBeLessThanOrEqual(2)
      b2b84.push(r.backToBacks)
    }
    for (const e of lines82.values()) b2b82.push(rest(e.days).backToBacks)
    const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length
    expect(Math.max(...b2b84)).toBeLessThanOrEqual(Math.max(...b2b82))
    expect(mean(b2b84)).toBeLessThanOrEqual(mean(b2b82) + 0.5)
  })

  it('runs October to early April (188 days) with the deadline three quarters through', () => {
    const last = Math.max(...s84.map((g) => g.day))
    expect(Math.min(...s84.map((g) => g.day))).toBe(1)
    expect(last).toBe(188)
    expect(tradeDeadlineDay(last)).toBe(Math.round(188 * LEAGUE_RULES.tradeDeadlineShare))
  })

  it('2025-26 is unchanged: 82 games, 41 home, 184 days', () => {
    for (const e of lines82.values()) {
      expect(e.games).toBe(82)
      expect(e.home).toBe(41)
    }
    expect(league.league.schedule.length).toBe((32 * 82) / 2)
  })
})

describe('a running career takes 84 at the rollover', () => {
  it('a 2025-26 career plays its 82 and builds 2026-27 on 84', () => {
    const data = generateLeague({ seed: 5 })
    const career = new Career(data, 5, data.league.teams[0]!)
    expect(career.year).toBe(2025)
    expect(seasonLength()).toBe(82)
    for (const e of clubLines(career.data.league.schedule, teams).values()) expect(e.games).toBe(82)
    // The season it is in keeps its schedule; the next one is built on the new length.
    const next = (career as unknown as { upcomingSchedule(y?: number): ScheduledGame[] }).upcomingSchedule(2026)
    const lines = clubLines(next, career.data.league.teams.map((id) => {
      const t = career.data.teams.get(id)!
      return { id, conferenceId: t.conferenceId, divisionId: t.divisionId }
    }))
    for (const e of lines.values()) {
      expect(e.games).toBe(84)
      expect(e.home).toBe(42)
    }
    expect(career.data.league.schedule.length).toBe((32 * 82) / 2)
  })
})

/* A 32-club mod in the NHL shape (2 conferences x 2 divisions of 8). */
function modPlayer(i: number, position: 'C' | 'W' | 'D' | 'G'): ModPlayer {
  return { externalId: `p${i}`, name: `Player ${i}`, age: 26, position, handedness: 'L', overall: position === 'G' ? 70 : 62 }
}
function modTeam(i: number): ModTeam {
  const players: ModPlayer[] = []
  const pos: Array<'C' | 'W' | 'D' | 'G'> = [...Array(4).fill('C'), ...Array(9).fill('W'), ...Array(7).fill('D'), 'G', 'G']
  pos.forEach((p, k) => players.push(modPlayer(i * 100 + k, p)))
  return { externalId: `t${i}`, city: `City${i}`, nickname: `Club${i}`, abbreviation: `C${String(i).padStart(2, '0')}`, primary: '#123456', secondary: '#abcdef', players }
}
function nhlShapedMod(rules?: ModDatabase['rules']): ModDatabase {
  let n = 0
  const div = (name: string) => ({ name, teams: Array.from({ length: 8 }, () => modTeam(n++)) })
  return {
    formatVersion: 1,
    meta: { name: 'Era League', season: '2026-27' },
    conferences: [
      { name: 'East', divisions: [div('A'), div('B')] },
      { name: 'West', divisions: [div('C'), div('D')] },
    ],
    ...(rules ? { rules } : {}),
  }
}

function perClubGames(schedule: ScheduledGame[]): Set<number> {
  const n = new Map<string, number>()
  for (const g of schedule) for (const t of [g.homeTeamId, g.awayTeamId] as TeamId[]) n.set(t as string, (n.get(t as string) ?? 0) + 1)
  return new Set(n.values())
}

describe('a mod keeps its own season length', () => {
  it('a mod that says 82 plays 82 in 2026-27 and every season after', () => {
    const data = loadModDatabase(validateModDatabase(nhlShapedMod({ gamesPerSeason: 82 })), { seed: 3 })
    expect(data.league.season.year).toBe(2026)
    expect(data.league.gamesPerSeason).toBe(82)
    expect(perClubGames(data.league.schedule)).toEqual(new Set([82]))
    const career = new Career(data, 3, data.league.teams[0]!)
    expect(seasonLength()).toBe(82)
    const next = (career as unknown as { upcomingSchedule(y?: number): ScheduledGame[] }).upcomingSchedule(2027)
    expect(perClubGames(next)).toEqual(new Set([82]))
  })

  it('a mod that says nothing follows the edition: 84 in 2026-27', () => {
    const data = loadModDatabase(validateModDatabase(nhlShapedMod()), { seed: 3 })
    expect(data.league.gamesPerSeason).toBeUndefined()
    expect(perClubGames(data.league.schedule)).toEqual(new Set([84]))
  })

  it('a bad length is refused with the field named', () => {
    expect(() => validateModDatabase(nhlShapedMod({ gamesPerSeason: 200 }))).toThrow(/rules\.gamesPerSeason/)
  })
})
