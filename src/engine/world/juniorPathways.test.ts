import { describe, expect, it } from 'vitest'
import type { Competition, Player, PlayerId, Team, TeamId } from '@domain'
import { asPlayerId, asTeamId } from '@domain'
import { generateLeague } from '@data/generate'
import { Rng } from '@engine/shared/rng'
import { ratedOverall } from '@engine/ratings/composites'
import { runJuniorPathways } from './juniorPathways'
import { canEnrol, collegeClassName, collegeClassYear } from './collegeFreeAgency'

function comp(abbrev: string, nation: string, ids: TeamId[]): Competition {
  return { id: abbrev, name: abbrev, abbrev, nation, level: 1, reputation: 12, strength: 0.3, tier: 'simulated', teamIds: ids, schedule: [], standings: [] }
}

describe('junior pathways', () => {
  it('ages juniors out to college, a farm deal, a men\'s league — or out of the game', () => {
    const base = generateLeague({ seed: 3 })
    const pool = [...base.players.values()].sort((a, b) => ratedOverall(a) - ratedOverall(b))
    const players = new Map<PlayerId, Player>()
    const teams = new Map<TeamId, Team>()
    const mk = (id: string): Team => { const t = { id: asTeamId(id), name: id, abbreviation: id, roster: [] as PlayerId[] } as unknown as Team; teams.set(t.id, t); return t }
    const ohl = mk('ohl1'); const j20 = mk('j201'); const ncaa = mk('ncaa1'); const shl = mk('shl1'); const echl = mk('echl1')
    const nhl = mk('nhl1'); const ahl = mk('ahl1'); nhl.affiliateId = ahl.id
    let k = 0
    const take = (age: number, nat: string, from: 'weak' | 'mid' | 'strong'): Player => {
      const src = from === 'weak' ? pool[k] : from === 'mid' ? pool[Math.floor(pool.length / 2) + k] : pool[pool.length - 1 - k]
      k++
      const p = { ...src!, id: asPlayerId(`x${k}`), age, nationality: nat, nhlDrafted: false } as Player
      delete p.rightsTeamId
      players.set(p.id, p)
      return p
    }
    // A senior Swedish club full of mid players; an ECHL club of mid players.
    for (let i = 0; i < 18; i++) shl.roster.push(take(27, 'Sweden', 'mid').id)
    for (let i = 0; i < 18; i++) echl.roster.push(take(26, 'United States', 'weak').id)
    const star = take(21, 'Canada', 'strong'); ohl.roster.push(star.id)
    const swede = take(21, 'Sweden', 'mid'); j20.roster.push(swede.id)
    const dud = take(21, 'Finland', 'weak'); j20.roster.push(dud.id)
    const kid = take(18, 'Canada', 'mid'); ohl.roster.push(kid.id)
    const comps = [comp('OHL', 'Canada', [ohl.id]), comp('J20', 'Sweden', [j20.id]), comp('NCAA', 'United States', [ncaa.id]), comp('SHL', 'Sweden', [shl.id]), comp('ECHL', 'United States', [echl.id])]
    const { moves } = runJuniorPathways({ competitions: comps, teams, players, year: 2030, rng: new Rng(1), aiOrgIds: [nhl.id] })
    expect(ohl.roster).not.toContain(star.id)
    expect(j20.roster).not.toContain(swede.id)
    expect(ohl.roster).toContain(kid.id) // 18-year-old stays in junior
    const kindOf = (id: PlayerId): string | undefined => moves.find((m) => m.playerId === id)?.kind
    expect(['proFarm', 'college']).toContain(kindOf(star.id))
    expect(kindOf(swede.id)).toBe('senior')
    expect(shl.roster).toContain(swede.id)
    expect(kindOf(dud.id)).toBe('leftGame')
    expect(players.get(dud.id)!.retiredYear).toBe(2030)
  })

  it('a college senior leaves after his fourth season, whatever his age; a junior stays', () => {
    const base = generateLeague({ seed: 3 })
    const pool = [...base.players.values()].sort((a, b) => ratedOverall(a) - ratedOverall(b))
    const players = new Map<PlayerId, Player>()
    const teams = new Map<TeamId, Team>()
    const mk = (id: string): Team => { const t = { id: asTeamId(id), name: id, abbreviation: id, roster: [] as PlayerId[] } as unknown as Team; teams.set(t.id, t); return t }
    const ncaa = mk('ncaa1'); const echl = mk('echl1')
    for (let i = 0; i < 18; i++) {
      const p = { ...pool[i]!, id: asPlayerId(`e${i}`), age: 26, nationality: 'United States' } as Player
      players.set(p.id, p); echl.roster.push(p.id)
    }
    const mid = pool[Math.floor(pool.length / 2)]!
    // Enrolled as a freshman in 2026: 2029 is his fourth season.
    const senior = { ...mid, id: asPlayerId('senior'), age: 21, nationality: 'United States', collegeYear: 1, collegeYearSeason: 2026 } as Player
    // A late starter: 22 but only a junior (freshman in 2027).
    const junior = { ...mid, id: asPlayerId('junior'), age: 22, nationality: 'United States', collegeYear: 1, collegeYearSeason: 2027 } as Player
    for (const p of [senior, junior]) { delete p.rightsTeamId; players.set(p.id, p); ncaa.roster.push(p.id) }
    expect(collegeClassYear(senior, 2029)).toBe(4)
    expect(collegeClassName(collegeClassYear(senior, 2029))).toBe('Senior')
    expect(collegeClassName(collegeClassYear(junior, 2029))).toBe('Junior')
    const comps = [comp('NCAA', 'United States', [ncaa.id]), comp('ECHL', 'United States', [echl.id])]
    runJuniorPathways({ competitions: comps, teams, players, year: 2030, rng: new Rng(1), aiOrgIds: [] })
    expect(ncaa.roster).not.toContain(senior.id)
    expect(ncaa.roster).toContain(junior.id)
    expect(collegeClassYear(junior, 2030)).toBe(4)
  })

  it('reads a class year from college seasons on record, or from age with none', () => {
    const row = (year: number) => ({ year, club: 'BU', league: 'NCAA', gamesPlayed: 30, goals: 0, assists: 0, penaltyMinutes: 0, plusMinus: 0, minutes: 0, goalsAgainst: 0, shutouts: 0, wins: 0, losses: 0, otLosses: 0, saves: 0 })
    expect(collegeClassYear({ age: 23, careerHistory: [row(2028), row(2029)] }, 2030)).toBe(3)
    expect(collegeClassYear({ age: 19 }, 2030)).toBe(1)
    expect(collegeClassYear({ age: 21 }, 2030)).toBe(3)
    expect(collegeClassYear({ age: 24 }, 2030)).toBe(4)
    // All junior hockey on record: a freshman, though he is 21.
    const junior = (year: number) => ({ ...row(year), league: 'NAHL' })
    expect(collegeClassYear({ age: 21, careerHistory: [junior(2028), junior(2029)] }, 2030)).toBe(1)
    // A database that misses its newest season: the college man played it there, the 20-year-old in junior.
    expect(collegeClassYear({ age: 22, careerHistory: [row(2028)] }, 2030)).toBe(3)
    expect(collegeClassYear({ age: 21, careerHistory: [junior(2028)] }, 2030)).toBe(1)
    expect(collegeClassYear({ age: 22, careerHistory: [junior(2028)] }, 2030)).toBe(2)
    // Four seasons are four seasons: no program takes a man back, nor a grown man who never went.
    expect(canEnrol({ age: 23, collegeYear: 4, collegeYearSeason: 2030 }, 2030)).toBe(false)
    expect(canEnrol({ age: 22, collegeYear: 2, collegeYearSeason: 2030 }, 2030)).toBe(true)
    expect(canEnrol({ age: 24 }, 2030)).toBe(false)
  })
})
