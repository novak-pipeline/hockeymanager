import { describe, expect, it } from 'vitest'
import { overall } from '@engine/ratings/composites'
import { generateLeague, buildSchedule, buildWeightedSchedule, type ScheduleTeam } from './generate'
import type { Player, TeamId } from '@domain'

describe('buildWeightedSchedule', () => {
  // 2 conferences × 2 divisions × 8 teams = 32, like the NHL.
  const teams: ScheduleTeam[] = []
  for (let c = 0; c < 2; c++)
    for (let d = 0; d < 2; d++)
      for (let t = 0; t < 8; t++)
        teams.push({
          id: `c${c}d${d}t${t}` as unknown as TeamId,
          conferenceId: `conf${c}`,
          divisionId: `conf${c}-div${d}`,
        })

  const games = buildWeightedSchedule(teams, 2025)

  function countsFor(teamId: string): { total: number; home: number; away: number } {
    let total = 0, home = 0, away = 0
    for (const g of games) {
      if ((g.homeTeamId as string) === teamId) { total++; home++ }
      else if ((g.awayTeamId as string) === teamId) { total++; away++ }
    }
    return { total, home, away }
  }

  it('gives every team exactly 82 games (real NHL: 26 div + 24 conf + 32 inter)', () => {
    for (const t of teams) {
      const { total } = countsFor(t.id as string)
      expect(total).toBe(82)
    }
  })

  it('balances home and away within a couple of games', () => {
    for (const t of teams) {
      const { home, away } = countsFor(t.id as string)
      expect(Math.abs(home - away)).toBeLessThanOrEqual(3)
    }
  })

  it('weights division > conference > inter-conference, with a 4/3 division split', () => {
    const a = teams[0]! // conf0-div0, index 0 within its division
    const meet = (other: ScheduleTeam): number =>
      games.filter((g) =>
        (g.homeTeamId === a.id && g.awayTeamId === other.id) ||
        (g.awayTeamId === a.id && g.homeTeamId === other.id)).length
    const divRivals = teams.filter((t) => t.id !== a.id && t.divisionId === a.divisionId)
    // Real NHL: some division rivals 4×, some 3× (to land on 82). Team[0]'s
    // cycle-neighbours (division index 1 and 7) get 3; the middle rivals get 4.
    const meetCounts = divRivals.map(meet).sort()
    expect(meetCounts).toEqual([3, 3, 4, 4, 4, 4, 4]) // 2 threes + 5 fours = 26
    const confRival = teams.find((t) => t.conferenceId === a.conferenceId && t.divisionId !== a.divisionId)!
    const interRival = teams.find((t) => t.conferenceId !== a.conferenceId)!
    expect(meet(confRival)).toBe(3)
    expect(meet(interRival)).toBe(2)
  })

  it('never schedules a team twice on the same day', () => {
    const perDay = new Map<number, Set<string>>()
    for (const g of games) {
      const s = perDay.get(g.day) ?? new Set<string>()
      expect(s.has(g.homeTeamId as string)).toBe(false)
      expect(s.has(g.awayTeamId as string)).toBe(false)
      s.add(g.homeTeamId as string); s.add(g.awayTeamId as string)
      perDay.set(g.day, s)
    }
  })

  it('is deterministic', () => {
    const again = buildWeightedSchedule(teams, 2025)
    expect(again.map((g) => `${g.day}:${g.homeTeamId}-${g.awayTeamId}`))
      .toEqual(games.map((g) => `${g.day}:${g.homeTeamId}-${g.awayTeamId}`))
  })

  /** Days, ascending, that a given team plays on. */
  function daysFor(teamId: string): number[] {
    return games
      .filter((g) => (g.homeTeamId as string) === teamId || (g.awayTeamId as string) === teamId)
      .map((g) => g.day)
      .sort((a, b) => a - b)
  }

  it('never books a team three nights in a row', () => {
    for (const t of teams) {
      const days = daysFor(t.id as string)
      for (let i = 2; i < days.length; i++) {
        const threeInARow = days[i]! - days[i - 1]! === 1 && days[i - 1]! - days[i - 2]! === 1
        expect(threeInARow).toBe(false)
      }
    }
  })

  it('gives teams real rest — most games have a day off, back-to-backs are the minority', () => {
    for (const t of teams) {
      const days = daysFor(t.id as string)
      let backToBack = 0
      for (let i = 1; i < days.length; i++) if (days[i]! - days[i - 1]! === 1) backToBack++
      // Real NHL: ~13-16 back-to-backs out of 82 games. Allow generous headroom
      // but it must be a small minority, not a packed streak.
      expect(backToBack).toBeLessThanOrEqual(20)
    }
  })

  it('spreads the season across most of the calendar window', () => {
    const maxDay = Math.max(...games.map((g) => g.day))
    // 84 games should fill a real Oct–Apr window, not pack into the first weeks.
    expect(maxDay).toBeGreaterThan(150)
  })
})

describe('generateLeague', () => {
  it('is deterministic for a given seed', () => {
    const a = generateLeague({ seed: 1 })
    const b = generateLeague({ seed: 1 })
    expect(a.league.teams).toEqual(b.league.teams)
    const firstA = a.players.get(a.league.players[0])!
    const firstB = b.players.get(b.league.players[0])!
    expect(firstA.name).toEqual(firstB.name)
    expect(firstA.composites).toEqual(firstB.composites)
  })

  it('different seeds produce different leagues', () => {
    const a = generateLeague({ seed: 1 })
    const b = generateLeague({ seed: 2 })
    const nameA = a.players.get(a.league.players[0])!.name
    const nameB = b.players.get(b.league.players[0])!.name
    expect(nameA).not.toEqual(nameB)
  })

  it('builds the requested structure', () => {
    const { league, teams, players } = generateLeague({ seed: 7, teamCount: 16 })
    // NHL teams only in league.teams.
    expect(league.teams).toHaveLength(16)
    // teams map includes both NHL (16) and AHL affiliates (16).
    expect(teams.size).toBe(32)
    expect(league.conferences).toHaveLength(2)
    expect(league.divisions).toHaveLength(4)
    // NHL: 16 × 23 = 368 players. AHL: 16 × 20 = 320.
    const nhlPlayerCount = 16 * 23
    const ahlPlayerCount = 16 * 20 // AHL_FORWARDS(12) + AHL_DEFENSE(6) + AHL_GOALIES(2)
    expect(players.size).toBe(nhlPlayerCount + ahlPlayerCount)
    // league.players lists only NHL players (AHL players are on AHL rosters).
    expect(league.players).toHaveLength(nhlPlayerCount)
  })

  it('generates AHL affiliates linked to NHL parents', () => {
    const { league, teams } = generateLeague({ seed: 7, teamCount: 16 })
    // One affiliate per NHL team.
    expect(league.ahlTeams).toHaveLength(16)
    expect(league.ahlSchedule).toBeDefined()
    expect(league.ahlStandings).toHaveLength(16)
    // Every AHL team is in the teams map and linked correctly.
    for (const ahlId of league.ahlTeams!) {
      const ahlTeam = teams.get(ahlId)!
      expect(ahlTeam).toBeDefined()
      expect(ahlTeam.tier).toBe('ahl')
      expect(ahlTeam.parentTeamId).toBeDefined()
      // The NHL parent must point back.
      const nhlTeam = teams.get(ahlTeam.parentTeamId!)!
      expect(nhlTeam.affiliateId).toBe(ahlId)
      expect(league.teams).toContain(ahlTeam.parentTeamId)
      // AHL team must NOT be in NHL teams list.
      expect(league.teams).not.toContain(ahlId)
    }
  })

  it('AHL schedule has no self-games and AHL standings initialized', () => {
    const { league } = generateLeague({ seed: 7 })
    for (const g of league.ahlSchedule!) {
      expect(g.homeTeamId).not.toBe(g.awayTeamId)
      expect(g.result).toBeNull()
      expect(league.ahlTeams).toContain(g.homeTeamId)
      expect(league.ahlTeams).toContain(g.awayTeamId)
    }
    for (const s of league.ahlStandings!) {
      expect(s.gamesPlayed).toBe(0)
      expect(league.ahlTeams).toContain(s.teamId)
    }
  })

  it('AHL players are genuinely lower-rated than NHL players on average', () => {
    const { league, teams, players } = generateLeague({ seed: 42 })
    const getOverall = (p: Player) => overall(p.composites, p.position)
    const nhlOveralls: number[] = []
    for (const tid of league.teams) {
      const team = teams.get(tid)!
      for (const pid of team.roster) {
        nhlOveralls.push(getOverall(players.get(pid)!))
      }
    }
    const ahlOveralls: number[] = []
    for (const tid of league.ahlTeams!) {
      const team = teams.get(tid)!
      for (const pid of team.roster) {
        ahlOveralls.push(getOverall(players.get(pid)!))
      }
    }
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length
    expect(avg(ahlOveralls)).toBeLessThan(avg(nhlOveralls))
  })

  it('assigns every team to a division, divisions evenly split', () => {
    const { league } = generateLeague({ seed: 3 })
    const assigned = league.divisions.flatMap((d) => d.teamIds)
    expect(assigned).toHaveLength(32)
    expect(new Set(assigned).size).toBe(32)
    for (const d of league.divisions) expect(d.teamIds).toHaveLength(8)
  })

  it('defaults to the NHL shape: 32 clubs, 2 conferences of 2 divisions of 8, 82 games', () => {
    const { league, teams } = generateLeague({ seed: 21 })
    expect(league.teams).toHaveLength(32)
    expect(league.conferences).toHaveLength(2)
    for (const c of league.conferences) expect(c.divisionIds).toHaveLength(2)
    const games = new Map<string, { total: number; home: number }>()
    for (const g of league.schedule) {
      const h = games.get(g.homeTeamId) ?? { total: 0, home: 0 }
      h.total++; h.home++; games.set(g.homeTeamId, h)
      const a = games.get(g.awayTeamId) ?? { total: 0, home: 0 }
      a.total++; games.set(g.awayTeamId, a)
    }
    for (const id of league.teams) {
      expect(games.get(id)!.total).toBe(82)
      expect(Math.abs(games.get(id)!.home - 41)).toBeLessThanOrEqual(1)
    }
    // Division rivals meet most, the other conference least.
    const t0 = teams.get(league.teams[0]!)!
    const meet = (other: string): number => league.schedule.filter((g) =>
      (g.homeTeamId === t0.id && g.awayTeamId === other) || (g.awayTeamId === t0.id && g.homeTeamId === other)).length
    const divRival = league.teams.find((id) => id !== t0.id && teams.get(id)!.divisionId === t0.divisionId)!
    const inter = league.teams.find((id) => teams.get(id)!.conferenceId !== t0.conferenceId)!
    expect(meet(divRival)).toBeGreaterThanOrEqual(3)
    expect(meet(inter)).toBe(2)
    // Every club has its own named affiliate and identity.
    expect(league.ahlTeams).toHaveLength(32)
    expect(new Set(league.ahlTeams!.map((id) => teams.get(id)!.name)).size).toBe(32)
    expect(new Set(league.teams.map((id) => teams.get(id)!.name)).size).toBe(32)
    for (const id of league.teams) {
      const t = teams.get(id)!
      expect(t.identity?.kits.home.base).toBe('primary')
      expect(t.colors.tertiary).toBeTypeOf('number')
    }
  })

  it('a 16-club league still builds a 4×4 league on a 60-game schedule', () => {
    const { league, teams } = generateLeague({ seed: 3, teamCount: 16 })
    expect(league.teams).toHaveLength(16)
    expect(teams.get(league.teams[0]!)!.name).toBe('Boston Ironsides')
    for (const d of league.divisions) expect(d.teamIds).toHaveLength(4)
    const n = league.schedule.filter((g) => g.homeTeamId === league.teams[0] || g.awayTeamId === league.teams[0]).length
    expect(n).toBe(60)
  })

  it('gives each team complete, valid lines', () => {
    const { league, teams, players } = generateLeague({ seed: 11 })
    for (const teamId of league.teams) {
      const team = teams.get(teamId)!
      expect(team.lines.forwards).toHaveLength(4)
      expect(team.lines.defensePairs).toHaveLength(3)
      expect(team.lines.goalies).toHaveLength(2)
      // Every id in the lines must belong to a real player on the roster.
      const ids = [
        ...team.lines.forwards.flat(),
        ...team.lines.defensePairs.flat(),
        ...team.lines.goalies
      ]
      for (const id of ids) {
        expect(players.has(id)).toBe(true)
        expect(team.roster).toContain(id)
      }
    }
  })

  it('produces a schedule where each team plays a balanced count', () => {
    const { league } = generateLeague({ seed: 5, teamCount: 16, roundRobins: 4 })
    const counts = new Map<string, number>()
    for (const g of league.schedule) {
      counts.set(g.homeTeamId, (counts.get(g.homeTeamId) ?? 0) + 1)
      counts.set(g.awayTeamId, (counts.get(g.awayTeamId) ?? 0) + 1)
    }
    // 4 round-robins × 15 opponents = 60 games each.
    for (const teamId of league.teams) expect(counts.get(teamId)).toBe(60)
    // No team scheduled against itself.
    for (const g of league.schedule) expect(g.homeTeamId).not.toBe(g.awayTeamId)
  })

  it('produces a spread of player abilities (stars and scrubs)', () => {
    const { players } = generateLeague({ seed: 99 })
    const overalls = [...players.values()].map((p) => overall(p.composites, p.position))
    const max = Math.max(...overalls)
    const min = Math.min(...overalls)
    expect(max - min).toBeGreaterThan(25)
  })

  it('rejects odd or too-small team counts', () => {
    expect(() => generateLeague({ seed: 1, teamCount: 15 })).toThrow()
    expect(() => generateLeague({ seed: 1, teamCount: 2 })).toThrow()
  })
})

describe('cap-credible payrolls (#176)', () => {
  it('every generated NHL club ices a cap-legal, credibly-spent roster', () => {
    for (const seed of [616, 7, 42, 99, 313, 55, 88, 2024]) {
      const data = generateLeague({ seed })
      let sumPct = 0, n = 0
      for (const tid of data.league.teams) {
        const t = data.teams.get(tid)!
        const used = t.roster.reduce((s, id) => s + (data.players.get(id)?.contract.salary ?? 0), 0)
        const pct = used / t.finances.salaryCap
        sumPct += pct; n++
        // Under the ceiling, and no skeleton rosters far below the CBA floor.
        expect(pct).toBeLessThanOrEqual(1.0001)
        expect(pct).toBeGreaterThan(0.6)
        // capUsed is kept in sync with the roster.
        expect(t.finances.capUsed).toBe(used)
      }
      // Leaguewide, clubs run near the cap like the real NHL — not at ~40%.
      expect(sumPct / n).toBeGreaterThan(0.82)
    }
  })

  it('preserves a top-heavy salary shape (stars carry the sheet)', () => {
    const data = generateLeague({ seed: 616 })
    const t = data.teams.get(data.league.teams[0]!)!
    const sal = t.roster.map((id) => data.players.get(id)!.contract.salary).sort((a, b) => b - a)
    // Depth stays cheap (near the league minimum); the top earner dwarfs it.
    expect(sal[sal.length - 1]).toBeLessThan(1_500_000)
    expect(sal[0]).toBeGreaterThan(sal[sal.length - 1] * 4)
    // No single hit blows past the per-player ceiling (~18% of the cap).
    expect(sal[0]).toBeLessThanOrEqual(Math.round(t.finances.salaryCap * 0.18))
  })
})

describe('salaries are shares of the cap (YEARLY-UPDATES.md §4, item 3)', () => {
  const shares = (startYear: number, seed: number): { cap: number; pct: number[]; top3: number[]; min: number[] } => {
    const data = generateLeague({ seed, startYear })
    const out = { cap: 0, pct: [] as number[], top3: [] as number[], min: [] as number[] }
    for (const tid of data.league.teams) {
      const t = data.teams.get(tid)!
      const sal = t.roster.map((id) => data.players.get(id)!.contract.salary).sort((a, b) => b - a)
      const used = sal.reduce((a, b) => a + b, 0)
      out.cap = t.finances.salaryCap
      out.pct.push(used / t.finances.salaryCap)
      out.top3.push((sal[0]! + sal[1]! + sal[2]!) / used)
      out.min.push(sal[sal.length - 1]! / t.finances.salaryCap)
    }
    return out
  }

  it('a 2026-27 league opens at the real $104.0M with the same payroll shape as a 2025-26 one at $95.5M', () => {
    for (const seed of [616, 7, 42, 2024]) {
      const a = shares(2025, seed), b = shares(2026, seed)
      expect(a.cap).toBe(95_500_000)
      expect(b.cap).toBe(104_000_000)
      b.pct.forEach((p, i) => {
        // The #176 band: under the ceiling, never a skeleton, and the same share as at $95.5M (25k rounding aside).
        expect(p).toBeLessThanOrEqual(1.0001)
        expect(p).toBeGreaterThan(0.6)
        expect(Math.abs(p - a.pct[i]!)).toBeLessThan(0.005)
        expect(Math.abs(b.top3[i]! - a.top3[i]!)).toBeLessThan(0.005)
        expect(Math.abs(b.min[i]! - a.min[i]!)).toBeLessThan(0.0005)
      })
      expect(b.pct.reduce((x, y) => x + y, 0) / b.pct.length).toBeGreaterThan(0.82)
    }
  })

  it('a league opened above the base ceiling starts with the wage index that ceiling implies', () => {
    expect(generateLeague({ seed: 3, startYear: 2025 }).league.economy).toEqual({ baseCap: 88_000_000 })
    expect(generateLeague({ seed: 3, startYear: 2026 }).league.economy).toEqual({ baseCap: 88_000_000 })
  })
})

describe('a league with an expansion club', () => {
  /** Division sizes, two to a conference. */
  const league = (...sizes: number[]): ScheduleTeam[] =>
    sizes.flatMap((n, d) => Array.from({ length: n }, (_, t) => ({ id: `d${d}t${t}` as unknown as TeamId, conferenceId: `c${d >> 1}`, divisionId: `d${d}` })))

  it.each([[84, [9, 8, 8, 8]], [82, [8, 8, 9, 8]], [70, [9, 8, 8, 8]], [56, [8, 9, 8, 8]], [84, [9, 8, 9, 8]], [82, [9, 8, 8, 9]], [84, [8, 8, 8, 8]]] as const)(
    '%i games in divisions of %j: every club plays them all, half at home, with rest', (gamesPerSeason, sizes) => {
      const teams = league(...sizes)
      const games = buildWeightedSchedule(teams, 2026, { gamesPerSeason, evenOut: true })
      for (const t of teams) {
        const mine = games.filter((g) => g.homeTeamId === t.id || g.awayTeamId === t.id)
        expect(mine).toHaveLength(gamesPerSeason)
        expect(mine.filter((g) => g.homeTeamId === t.id)).toHaveLength(gamesPerSeason / 2)
        const days = mine.map((g) => g.day).sort((a, b) => a - b)
        expect(new Set(days).size).toBe(days.length)
        for (let i = 2; i < days.length; i++) expect(days[i]! - days[i - 2]!).toBeGreaterThan(2)
      }
    })

  it('the farm league rests one club a round when the count is odd', () => {
    const ids = Array.from({ length: 33 }, (_, i) => `f${i}` as unknown as TeamId)
    const games = buildSchedule(ids, 2, 2026, { evenOut: true })
    expect(games.every((g) => ids.includes(g.homeTeamId) && ids.includes(g.awayTeamId) && g.homeTeamId !== g.awayTeamId)).toBe(true)
    for (const id of ids) {
      expect(games.filter((g) => g.homeTeamId === id)).toHaveLength(32)
      expect(games.filter((g) => g.awayTeamId === id)).toHaveLength(32)
    }
    const even = ids.slice(0, 32)
    expect(buildSchedule(even, 2, 2026, { evenOut: true })).toEqual(buildSchedule(even, 2, 2026))
  })
})
