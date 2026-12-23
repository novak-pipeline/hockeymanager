import { describe, expect, it } from 'vitest'
import type { Player } from '@domain'
import { BIG_LEAGUE_LEVEL, generateFictionalWorld } from './fictionalWorld'
import { FEEDER_LEAGUES } from './feederClubs'
import { generateLeague } from './generate'
import { canonicalLeagueKey, leagueTranslationFactor, nhleFactorByAbbrev } from '@engine/league/leagueStrength'
import { draftEligibility } from '@engine/league/draftRankings'
import { leagueFormat } from '@engine/world/worldSeason'
import { youthProfileOf } from '@engine/world/youthIntake'

const SEED = 2029
const world = generateFictionalWorld({ seed: SEED })
const comps = world.league.competitions!
const menOf = (abbrev: string): Player[] => comps.find((c) => c.abbrev === abbrev)!.teamIds
  .flatMap((t) => world.teams.get(t)!.roster.map((id) => world.players.get(id)!))

describe('the fictional world', () => {
  it('has three major junior leagues, US junior, college and the European leagues, all playing', () => {
    const keys = comps.map((c) => canonicalLeagueKey(c.abbrev, c.name))
    for (const k of ['OHL', 'WHL', 'QMJHL', 'USHL', 'NCAA', 'KHL', 'SHL', 'LIIGA', 'NL', 'EXTRALIGA', 'DEL', 'MHL', 'J20', 'U20SM', 'CZEJR', 'SVKJR', 'DNL']) expect(keys).toContain(k)
    for (const c of comps) {
      expect(c.tier, c.abbrev).toBe('simulated')
      expect(c.schedule.length, c.abbrev).toBeGreaterThan(200)
      expect(c.standings).toHaveLength(c.teamIds.length)
      expect(c.strength).toBe(nhleFactorByAbbrev(canonicalLeagueKey(c.abbrev)))
      expect(leagueTranslationFactor({ level: 3, reputation: 1, name: c.name, abbrev: c.abbrev })).toBe(c.strength)
      // A career-history row carries only the league's name.
      expect(canonicalLeagueKey(c.name, c.name)).toBe(canonicalLeagueKey(c.abbrev))
    }
  })

  it('ships no real league name, abbreviation or trophy', () => {
    const real = /\b(NHL|AHL|ECHL|OHL|WHL|QMJHL|LHJMQ|USHL|NAHL|BCHL|NTDP|NCAA|KHL|VHL|MHL|SHL|Liiga|Extraliga|DEL|DNL|Mestis|Ontario Hockey|Western Hockey|Gagarin|Le Mat|Kelly Cup|Clark Cup|Robertson|Chynoweth|Kharlamov|Kanada-malja)\b/i
    for (const l of FEEDER_LEAGUES) {
      expect(l.name).not.toMatch(real)
      expect(l.abbrev).not.toMatch(real)
      expect(leagueFormat(l).trophy, l.name).not.toMatch(real)
      expect(leagueFormat(l).trophy, l.name).not.toBe(`${l.abbrev} title`)
      for (const c of l.clubs) expect(c.split('/'), c).toHaveLength(2)
    }
    const clubs = FEEDER_LEAGUES.flatMap((l) => l.clubs.map((c) => c.split('/')[0]))
    expect(new Set(clubs).size).toBe(clubs.length)
  })

  it('leaves the big league as it was and only adds to the farm clubs', () => {
    const bare = generateLeague({ seed: SEED, level: BIG_LEAGUE_LEVEL })
    expect(world.league.players).toEqual(bare.league.players)
    expect(world.league.schedule).toEqual(bare.league.schedule)
    for (const id of bare.league.teams) expect(world.teams.get(id)).toEqual(bare.teams.get(id))
    for (const id of bare.league.ahlTeams!) {
      const roster = world.teams.get(id)!.roster
      expect(roster.slice(0, 20)).toEqual(bare.teams.get(id)!.roster)
      expect(roster.filter((p) => world.players.get(p)!.position === 'G').length).toBeGreaterThanOrEqual(3)
      expect(roster.length).toBeLessThanOrEqual(26)
    }
    for (const [id, p] of bare.players) {
      const w = world.players.get(id)!
      // only the no-trade clause is the world's own
      const pay = (c: Player['contract']) => ({ ...c, noTradeClause: false, clause: 'none' })
      expect([w.ratings, w.potential, pay(w.contract), w.age, w.personality]).toEqual([p.ratings, p.potential, pay(p.contract), p.age, p.personality])
      expect(w.nationality).toBeTruthy()
    }
  })

  it('has the coming class and the two years behind it on rosters on opening night', () => {
    const amateurs = comps.flatMap((c) => (youthProfileOf(c) ? menOf(c.abbrev) : []))
    const at = (age: number): number => amateurs.filter((p) => p.age === age && draftEligibility(p.age, !!p.nhlDrafted)).length
    expect(at(17)).toBeGreaterThan(800)
    expect(at(16)).toBeGreaterThan(600)
    expect(at(15)).toBeGreaterThan(150)
  })

  it('fields a legal lineup for every club, inside its league\'s age limit', () => {
    const seen = new Set<string>()
    for (const c of comps) for (const tid of c.teamIds) {
      const t = world.teams.get(tid)!
      const men = t.roster.map((id) => world.players.get(id)!)
      expect(men.filter((p) => p.position === 'G')).toHaveLength(2)
      expect(men.filter((p) => p.position === 'D').length).toBeGreaterThanOrEqual(6)
      for (const line of t.lines.forwards) expect(new Set(line).size).toBe(3)
      const limit = youthProfileOf(c)?.ageLimit
      for (const p of men) {
        expect(seen.has(p.id as string)).toBe(false)
        seen.add(p.id as string)
        if (limit !== undefined) expect(p.age).toBeLessThanOrEqual(limit)
      }
    }
  })

  it('gives every club unsigned picks of its own, on a live clock', () => {
    const held = [...world.players.values()].filter((p) => p.rightsTeamId)
    const by = new Map<string, number>()
    for (const p of held) {
      by.set(p.rightsTeamId as string, (by.get(p.rightsTeamId as string) ?? 0) + 1)
      expect(world.teams.get(p.rightsTeamId!)!.name).toBe(p.draftClub)
      expect(p.rightsDeadlineYear).toBeGreaterThan(world.league.season.year)
      expect(p.nhlDrafted).toBe(true)
    }
    expect(by.size).toBe(32)
    for (const n of by.values()) expect(n).toBeGreaterThanOrEqual(4)
    const picks = held.map((p) => `${p.draftYear}-${p.draftOverall}`)
    expect(new Set(picks).size).toBe(picks.length)
  })

  it('staffs every club with a scouting department, under the most a club may carry', () => {
    expect(world.staffByTeam!.size).toBe(32)
    for (const s of world.staffByTeam!.values()) {
      expect(s.scouts.length).toBeGreaterThanOrEqual(8)
      expect(s.scouts.length).toBeLessThan(12)
      expect(new Set(s.scouts.map((x) => x.id)).size).toBe(s.scouts.length)
    }
  })

  it('spells its names like names', () => {
    const odd = [...world.players.values()].map((p) => p.name).filter((n) => /(\p{L})\1\1/iu.test(n))
    expect(odd).toEqual([])
  })

  it('gives its paid veterans no-trade clauses, and no kid one', () => {
    const men = world.league.teams.flatMap((id) => world.teams.get(id)!.roster.map((p) => world.players.get(p)!))
    const share = (xs: Player[]): number => xs.filter((p) => p.contract.noTradeClause).length / xs.length
    expect(share(men)).toBeGreaterThan(0.25)
    expect(share(men)).toBeLessThan(0.45)
    expect(share(men.filter((p) => p.age < 27))).toBe(0)
    expect(share(men.filter((p) => p.age >= 31 && p.contract.salary >= 6e6))).toBeGreaterThan(0.75)
    for (const p of men) expect(p.contract.clause !== 'none').toBe(p.contract.noTradeClause)
  })

  it('is the same world for the same seed', () => {
    const again = generateFictionalWorld({ seed: SEED })
    expect(JSON.stringify([...again.players])).toBe(JSON.stringify([...world.players]))
    expect(JSON.stringify([...again.teams])).toBe(JSON.stringify([...world.teams]))
  })
})
