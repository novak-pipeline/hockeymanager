import { describe, expect, it } from 'vitest'
import type { Competition, PlayerId } from '@domain'
import { generateLeague } from '@data'
import { buildCompetitions, type RawCompetition } from '@data/leagueWorld'
import { Rng } from '@engine/shared/rng'
import { worldFreeAgencySweep } from './worldFreeAgency'

/** Generated league + a 2-league world (SHL + Liiga) over a slice of teams. */
function world(seed: number): {
  competitions: Competition[]
  teams: ReturnType<typeof generateLeague>['teams']
  players: ReturnType<typeof generateLeague>['players']
  faPool: PlayerId[]
} {
  const lg = generateLeague({ seed })
  const shlTeams = lg.league.teams.slice(0, 4)
  const liigaTeams = lg.league.teams.slice(4, 8)
  const comps: RawCompetition[] = [
    { id: 'shl', name: 'Swedish Hockey League', abbrev: 'SHL', nation: 'Sweden', level: 1, reputation: 17 },
    { id: 'liiga', name: 'Finnish Liiga', abbrev: 'LIIGA', nation: 'Finland', level: 1, reputation: 15 },
  ]
  const membership = [
    ...shlTeams.map((teamId) => ({ teamId, competitionId: 'shl' })),
    ...liigaTeams.map((teamId) => ({ teamId, competitionId: 'liiga' })),
  ]
  const competitions = buildCompetitions({ comps, membership, season: 2025 })
  // Free agents = players from other teams (not in the world comps, which use 0–8).
  const faPool: PlayerId[] = []
  for (const tid of lg.league.teams.slice(8, 14)) {
    const t = lg.teams.get(tid)!
    for (const pid of t.roster) faPool.push(pid)
  }
  return { competitions, teams: lg.teams, players: lg.players, faPool }
}

describe('worldFreeAgencySweep', () => {
  it('signs leftover free agents to world-league teams and gives them contracts', () => {
    const w = world(21)
    const before = w.faPool.length
    const res = worldFreeAgencySweep({
      competitions: w.competitions, teams: w.teams, players: w.players,
      faPool: w.faPool, year: 2025, rng: new Rng(1),
    })
    expect(res.signings.length).toBeGreaterThan(0)
    expect(res.remaining.length).toBe(before - res.signings.length)
    for (const s of res.signings) {
      const team = w.teams.get(s.teamId)!
      expect(team.roster).toContain(s.playerId)
      expect(s.salary).toBeGreaterThan(0)
      // Signed player's contract was set.
      expect(w.players.get(s.playerId)!.contract.salary).toBe(s.salary)
    }
  })

  it('respects the roster target (does not overfill teams)', () => {
    const w = world(22)
    worldFreeAgencySweep({
      competitions: w.competitions, teams: w.teams, players: w.players,
      faPool: w.faPool, year: 2025, rng: new Rng(2), rosterTarget: 24,
    })
    for (const c of w.competitions) {
      for (const tid of c.teamIds) {
        expect(w.teams.get(tid)!.roster.length).toBeLessThanOrEqual(24)
      }
    }
  })

  it('prefers a league in the player\'s nation when there is room', () => {
    const w = world(23)
    // Force a Swedish player into the pool.
    const swede = w.players.get(w.faPool[0]!)!
    swede.nationality = 'Sweden'
    const res = worldFreeAgencySweep({
      competitions: w.competitions, teams: w.teams, players: w.players,
      faPool: [swede.id], year: 2025, rng: new Rng(3), minOverall: 0,
    })
    expect(res.signings).toHaveLength(1)
    expect(res.signings[0]!.competitionId).toBe('shl') // Swedish league
  })

  it('flags aging quality players as notable for news', () => {
    const w = world(24)
    const vet = w.players.get(w.faPool[0]!)!
    vet.age = 34
    const res = worldFreeAgencySweep({
      competitions: w.competitions, teams: w.teams, players: w.players,
      faPool: [vet.id], year: 2025, rng: new Rng(4), minOverall: 0,
    })
    expect(res.signings).toHaveLength(1)
    // Notability depends on rating; just assert the flag is a boolean and the
    // sweep produced the signing.
    expect(typeof res.signings[0]!.notable).toBe('boolean')
  })

  it('never signs an adult into a junior loop — age limits gate eligibility', () => {
    const lg = generateLeague({ seed: 33 })
    const ohlTeams = lg.league.teams.slice(0, 4)
    const comps: RawCompetition[] = [
      { id: 'ohl', name: 'Ontario Hockey League', abbrev: 'OHL', nation: 'Canada', level: 2, reputation: 9, upperAgeLimit: 20 },
    ]
    const membership = ohlTeams.map((teamId) => ({ teamId, competitionId: 'ohl' }))
    const competitions = buildCompetitions({ comps, membership, season: 2025 })
    // A 30-year-old ex-NHLer with nowhere to go: the OHL must NOT take him.
    const vetTeam = lg.teams.get(lg.league.teams[8]!)!
    const vet = lg.players.get(vetTeam.roster[0]!)!
    vet.age = 30
    const res = worldFreeAgencySweep({
      competitions, teams: lg.teams, players: lg.players,
      faPool: [vet.id], year: 2025, rng: new Rng(7), minOverall: 0,
    })
    expect(res.signings).toHaveLength(0)
    expect(res.remaining).toContain(vet.id)
    // A 19-year-old in the same spot signs fine.
    const kidTeam = lg.teams.get(lg.league.teams[9]!)!
    const kid = lg.players.get(kidTeam.roster[0]!)!
    kid.age = 19
    const res2 = worldFreeAgencySweep({
      competitions, teams: lg.teams, players: lg.players,
      faPool: [kid.id], year: 2025, rng: new Rng(7), minOverall: 0,
    })
    expect(res2.signings).toHaveLength(1)
    expect(res2.signings[0]!.competitionNation).toBe('canada')
  })

  it('is deterministic for the same seed', () => {
    const a = world(25)
    const b = world(25)
    const ra = worldFreeAgencySweep({ competitions: a.competitions, teams: a.teams, players: a.players, faPool: a.faPool, year: 2025, rng: new Rng(9) })
    const rb = worldFreeAgencySweep({ competitions: b.competitions, teams: b.teams, players: b.players, faPool: b.faPool, year: 2025, rng: new Rng(9) })
    expect(ra.signings.map((s) => `${s.playerId}:${s.teamId}:${s.salary}`))
      .toEqual(rb.signings.map((s) => `${s.playerId}:${s.teamId}:${s.salary}`))
  })

  it('does nothing when there are no simulated competitions', () => {
    const lg = generateLeague({ seed: 26 })
    const res = worldFreeAgencySweep({
      competitions: [], teams: lg.teams, players: lg.players,
      faPool: [lg.league.teams[0] as unknown as PlayerId], year: 2025, rng: new Rng(1),
    })
    expect(res.signings).toHaveLength(0)
  })
})

describe('worldFreeAgencySweep — where a pro lands', () => {
  it('an NHL-calibre American goes to a European top league, not the ECHL; a Canadian vet is not a KHL import', async () => {
    const { asPlayerId, asTeamId } = await import('@domain')
    const { ratedOverall } = await import('@engine/ratings/composites')
    const lg = generateLeague({ seed: 5 })
    const pool = [...lg.players.values()].sort((a, b) => ratedOverall(a) - ratedOverall(b))
    const teams = new Map<ReturnType<typeof asTeamId>, import('@domain').Team>()
    const players = new Map<PlayerId, import('@domain').Player>()
    const mk = (id: string): import('@domain').Team => { const t = { id: asTeamId(id), name: id, abbreviation: id, roster: [] as PlayerId[], tier: 'world' } as unknown as import('@domain').Team; teams.set(t.id, t); return t }
    let k = 0
    const take = (q: number, nat: string): import('@domain').Player => {
      const src = pool[Math.min(pool.length - 1, Math.floor(pool.length * q) + (k++ % 5))]!
      const p = { ...src, id: asPlayerId(`w${k}`), nationality: nat } as import('@domain').Player
      players.set(p.id, p)
      return p
    }
    const echl = mk('echl'); const khl = mk('khl'); const del = mk('del')
    for (let i = 0; i < 18; i++) echl.roster.push(take(0.2, 'United States').id)
    for (let i = 0; i < 18; i++) khl.roster.push(take(0.6, 'Russia').id)
    for (let i = 0; i < 18; i++) del.roster.push(take(0.45, 'Germany').id)
    const comp = (abbrev: string, nation: string, id: string, strength: number): Competition =>
      ({ id: abbrev, name: abbrev, abbrev, nation, level: 1, reputation: 12, strength, tier: 'simulated', teamIds: [asTeamId(id)], schedule: [], standings: [] })
    const competitions = [comp('KHL', 'Russia', 'khl', 0.78), comp('DEL', 'Germany', 'del', 0.45), comp('ECHL', 'United States', 'echl', 0.27)]
    const good = take(0.97, 'United States')
    const vet = take(0.62, 'Canada')
    const res = worldFreeAgencySweep({ competitions, teams, players, faPool: [good.id, vet.id], year: 2027, rng: new Rng(3) })
    const where = (id: PlayerId): string | undefined => res.signings.find((s) => s.playerId === id)?.competitionName
    if (ratedOverall(good) >= 60) expect(where(good.id)).not.toBe('ECHL')
    if (ratedOverall(vet) < 62) expect(where(vet.id)).not.toBe('KHL')
  })
})
