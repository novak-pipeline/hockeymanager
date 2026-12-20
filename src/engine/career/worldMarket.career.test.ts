import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Competition, Player, Team } from '@domain'
import { asPlayerId, asTeamId } from '@domain'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** A career with one Swedish junior club and one Swedish men's club in its world. */
function withWorld(seed: number): { c: any; junior: Team; senior: Team; kid: Player; vet: Player } {
  const data = generateLeague({ seed })
  const c: any = new Career(data, seed, data.league.teams[0]!)
  const donor = c.data.teams.get(c.data.league.teams[5])
  const mk = (id: string): Team => {
    const t: Team = { ...structuredClone(donor), id: asTeamId(id), tier: 'world', roster: [] }
    delete (t as any).affiliateId
    c.data.teams.set(t.id, t)
    return t
  }
  const junior = mk('w-j20')
  const senior = mk('w-shl')
  const comp = (id: string, abbrev: string, name: string, t: Team, strength: number): Competition =>
    ({ id, abbrev, name, nation: 'Sweden', tier: 'simulated', strength, teamIds: [t.id], standings: [] }) as unknown as Competition
  c.data.league.competitions = [comp('j20', 'J20', 'J20 Nationell', junior, 0.3), comp('shl', 'SHL', 'Swedish Hockey League', senior, 0.8)]
  const free = [...c.data.players.values()] as Player[]
  const take = (i: number): Player => {
    const src = free[i]!
    const p: Player = structuredClone(src)
    p.id = asPlayerId(`world-${i}`)
    p.nationality = 'Sweden'
    p.stats = []
    delete p.rightsTeamId
    c.data.players.set(p.id, p)
    return p
  }
  const kid = take(1)
  kid.age = 18
  kid.contract = { salary: 0, yearsRemaining: 0, expiryYear: c.year, noTradeClause: false, twoWay: false }
  junior.roster.push(kid.id)
  const vet = take(2)
  vet.age = 29
  vet.contract = { salary: 300_000, yearsRemaining: 0, expiryYear: c.year, noTradeClause: false, twoWay: false }
  senior.roster.push(vet.id)
  c.phase = 'offseason'
  c.offseason = { year: c.year, stage: 'resign', draft: null, faDay: 0, resignDay: 99 }
  return { c, junior, senior, kid, vet }
}

describe('July 1 and the world', () => {
  it('leaves a kid on his junior club when his stub runs out', () => {
    const { c, junior, kid } = withWorld(301)
    c.step()
    expect(c.offseason.stage).toBe('freeAgency')
    expect(junior.roster).toContain(kid.id)
    expect(c.faPool).not.toContain(kid.id)
    expect(kid.contract.yearsRemaining).toBe(1)
  })

  it('leaves a working European pro at his club', () => {
    const { c, senior, vet } = withWorld(302)
    c.step()
    expect(senior.roster).toContain(vet.id)
    expect(c.faPool).not.toContain(vet.id)
  })

  it('nobody is both on a world club and on the market afterwards', () => {
    const { c } = withWorld(303)
    c.step()
    const rostered = new Set<string>()
    for (const t of c.data.teams.values()) for (const id of t.roster) rostered.add(id)
    expect(c.faPool.filter((id: string) => rostered.has(id))).toEqual([])
  })
})

describe('an old save', () => {
  const strand = (seed: number): { snap: any; kid: Player; junior: Team } => {
    const { c, junior, kid } = withWorld(seed)
    junior.roster = []
    c.faPool.push(kid.id)
    c.phase = 'regularSeason'
    c.offseason = null
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01')))
    delete snap.worldMarketRule
    return { snap, kid, junior }
  }

  it('finds a stranded amateur a club when it loads', () => {
    const { snap, kid, junior } = strand(311)
    const back: any = (Career as any).fromSnapshot(snap)
    expect(back.faPool.map(String)).not.toContain(kid.id)
    expect(back.data.teams.get(junior.id).roster.map(String)).toContain(kid.id)
  })

  it('deletes nobody: a man with no place stays on the list', () => {
    const { snap, kid } = strand(312)
    // Finnish kid, Swedish clubs: nowhere at home for him.
    const row = snap.leagueData.players.find((e: any) => (e[0] ?? e.id) === kid.id)
    ;(row[1] ?? row).nationality = 'Finland'
    const c: any = (Career as any).fromSnapshot(snap)
    expect(c.faPool.map(String)).toContain(kid.id)
    expect(c.data.players.get(kid.id).retiredYear).toBeUndefined()
  })

  it('does not move a man the GM is talking to', () => {
    const { snap, kid } = strand(313)
    snap.faShortlist = [kid.id]
    const back: any = (Career as any).fromSnapshot(snap)
    expect(back.faPool.map(String)).toContain(kid.id)
  })

  it('runs once: a current save is left alone', () => {
    const { c, junior, kid } = withWorld(314)
    junior.roster = []
    c.faPool.push(kid.id)
    c.phase = 'regularSeason'
    c.offseason = null
    const back: any = (Career as any).fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01'))))
    expect(back.faPool.map(String)).toContain(kid.id)
  })
})
