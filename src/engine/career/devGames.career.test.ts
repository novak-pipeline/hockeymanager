/**
 * Ice time reaches development wherever a man plays (docs/DEVELOPMENT-AUDIT.md). A full
 * season is played through the real career; what the summer pass was actually handed for
 * every player is recorded and checked by league. The press-box lever may only ever read
 * games somebody counted: a league the game does not simulate says nothing about him.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { asPlayerId, asTeamId, type Player, type PlayerId, type Team } from '@domain'

const handed = vi.hoisted(() => ({ rows: [] as Array<{ id: string; games: number; clubGames: number | undefined }>, against: [] as Array<{ id: string; gp: number; points: number; par: number }> }))
/** The row as the development step reads it (an uncounted club leaves clubGames off). */
const scaled = (r: { games: number; clubGames: number | undefined }): number =>
  gamesOnFullScale(r.clubGames === undefined ? { games: r.games } : { games: r.games, clubGames: r.clubGames })
vi.mock('@engine/league/offseason', async (orig) => {
  const real = await orig<typeof import('@engine/league/offseason')>()
  return {
    ...real,
    developPlayers: (args: Parameters<typeof real.developPlayers>[0]) => {
      const games = args.gamesPlayedById as (id: PlayerId) => number
      if (handed.rows.length === 0) for (const id of args.players.keys()) {
        handed.rows.push({ id: id as string, games: games(id), clubGames: args.clubGames?.(id) })
        const f = args.performance?.(id)
        if (f && args.expectations) handed.against.push({ id: id as string, gp: f.gamesPlayed, points: f.points, par: args.expectations(id) })
      }
      return real.developPlayers(args)
    },
  }
})

import { generateLeague } from '@data/generate'
import { buildCompetitions } from '@data/leagueWorld'
import { gamesOnFullScale } from '@engine/league/devPath'
import { runAutopilot } from './autopilot/autopilot'
import { Career } from './career'

const LEAGUES = [
  { id: 'whl', name: 'Western Hockey League', abbrev: 'WHL', nation: 'Canada', level: 1, reputation: 14, age: 18 }, // junior
  { id: 'ncaa', name: 'College Hockey', abbrev: 'NCAA', nation: 'United States', level: 1, reputation: 12, age: 20 }, // college
  { id: 'shl', name: 'Swedish Hockey League', abbrev: 'SHL', nation: 'Sweden', level: 1, reputation: 15, age: 20 }, // Europe
  { id: 'ha', name: 'HockeyAllsvenskan', abbrev: 'HA', nation: 'Sweden', level: 2, reputation: 9, age: 20 }, // listed, never simulated
] as const

describe('games handed to the summer development pass', () => {
  const club = new Map<string, string>() // player -> league
  let row: Map<string, (typeof handed.rows)[number]>
  let players: Map<PlayerId, Player>
  let nhl: string[] = [] // on an NHL roster when the season opened
  const of = (league: string): Array<(typeof handed.rows)[number]> => [...club].filter(([, l]) => l === league).flatMap(([id]) => (row.has(id) ? [row.get(id)!] : []))
  const skater = (r: { id: string }): boolean => players.get(asPlayerId(r.id))?.position !== 'G'

  beforeAll(() => {
    const data = generateLeague({ seed: 61 })
    players = data.players
    const membership: Array<{ teamId: Team['id']; competitionId: string }> = []
    LEAGUES.forEach((lg, li) => {
      for (let k = 0; k < 4; k++) {
        const src = data.teams.get(data.league.teams[(li * 4 + k) % data.league.teams.length]!)!
        const rename = (id: string): string => `${lg.id}${k}-${id}`
        let json = JSON.stringify(src)
        for (const id of src.roster) json = json.split(`"${id as string}"`).join(`"${rename(id as string)}"`)
        const team = JSON.parse(json) as Team
        team.id = asTeamId(`${lg.id}-${k}`); team.name = `${lg.abbrev} ${k}`; team.tier = 'world'
        delete team.affiliateId
        for (const id of src.roster) {
          const p = JSON.parse(JSON.stringify(data.players.get(id)!)) as Player
          p.id = asPlayerId(rename(id as string)); p.age = lg.age; p.name = `${p.name} ${lg.abbrev}${k}`
          p.contract = { ...p.contract, yearsRemaining: 4, expiryYear: 2030 }
          data.players.set(p.id, p)
          club.set(p.id as string, lg.id)
        }
        data.teams.set(team.id, team)
        membership.push({ teamId: team.id, competitionId: lg.id })
      }
    })
    data.league.competitions = buildCompetitions({ comps: LEAGUES.map(({ age: _age, ...c }) => c), membership, season: 2025 })
    for (const t of data.teams.values()) if (t.tier === 'ahl') for (const id of t.roster) club.set(id as string, 'farm')
    // A man who is on a counted club all year and never plays: a season-long
    // injury on an AI club's depth winger (before 2026-12-22 the seed happened
    // to leave a healthy scratch at zero; the injury model's draws moved that).
    const aiClub = data.teams.get(data.league.teams[5]!)!
    const sitter = [...aiClub.roster].map((id) => data.players.get(id)!).filter((p) => p.position === 'W').at(-1)!
    sitter.injuryStatus = { kind: 'lowerBody', gamesRemaining: 300, description: 'lower-body injury', totalGames: 300 }
    const career = new Career(data, 61, data.league.teams[2]!)
    nhl = data.league.teams.flatMap((t) => data.teams.get(t)!.roster as unknown as string[])
    runAutopilot(career, { seasons: 1, source: 'devGames' })
    row = new Map(handed.rows.map((r) => [r.id, r]))
  }, 300_000)

  it('counts a junior, college, European and farm season, not only NHL games', () => {
    for (const league of ['whl', 'ncaa', 'shl', 'farm']) {
      const rows = of(league).filter(skater)
      expect(rows.length, league).toBeGreaterThan(40)
      const regulars = rows.filter((r) => scaled(r) >= 60)
      expect(regulars.length / rows.length, `${league} regulars`).toBeGreaterThan(0.4)
      for (const r of regulars) expect(r.games, league).toBeGreaterThan(0)
    }
  })

  it('reads a short league as a full year when he played all of it', () => {
    const whl = of('whl').filter((r) => (r.clubGames ?? 0) > 0)
    const schedule = whl[0]!.clubGames!
    expect(schedule).toBeLessThan(60) // four clubs, a short schedule
    const everyNight = whl.filter((r) => r.games >= schedule)
    expect(everyNight.length).toBeGreaterThan(0)
    for (const r of everyNight) expect(scaled(r)).toBe(82)
  })

  it('never treats an unsimulated league as a year in the press box', () => {
    const rows = of('ha')
    expect(rows.length).toBeGreaterThan(40)
    expect(rows.filter((r) => r.clubGames === 0).length).toBeGreaterThan(40)
    for (const r of rows) {
      expect(r.games).toBeGreaterThanOrEqual(40) // credited like a pick with no club
      if (r.clubGames !== undefined) expect(r.clubGames).toBe(0) // nobody kept count
      expect(gamesOnFullScale({ ...r, clubGames: 0 })).toBeGreaterThanOrEqual(40)
      expect(gamesOnFullScale({ ...r, clubGames: 0, goalie: true })).toBeLessThan(60)
      expect(players.get(asPlayerId(r.id))?.devYear?.reason).not.toBe('scratched')
    }
  })

  it('judges an NHL season against what this league scores, whatever this league scores', () => {
    const inLeague = new Set(nhl)
    const rows = handed.against.filter((r) => inLeague.has(r.id) && r.gp >= 40 && players.get(asPlayerId(r.id))?.position !== 'G')
    expect(rows.length).toBeGreaterThan(200)
    const share = rows.reduce((t, r) => t + r.points, 0) / rows.reduce((t, r) => t + r.par * r.gp, 0)
    expect(share).toBeGreaterThan(0.88)
    expect(share).toBeLessThan(1.12) // (the men who kept an NHL job all year score a little over it)
  })

  it('still reads a counted season he did not play as sitting out', () => {
    const sat = handed.rows.filter((r) => (r.clubGames ?? 0) >= 30 && r.games === 0)
    expect(sat.length).toBeGreaterThan(0)
    for (const r of sat) expect(scaled(r)).toBe(0)
  })
})
