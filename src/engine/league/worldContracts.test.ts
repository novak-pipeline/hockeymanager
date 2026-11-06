import { describe, expect, it } from 'vitest'
import type { Competition, Player, PlayerId, Team, TeamId } from '@domain'
import { asPlayerId, asTeamId } from '@domain'
import { generateLeague } from '@data/generate'
import { ratedOverall } from '@engine/ratings/composites'
import { Rng } from '@engine/shared/rng'
import { processExpiries } from './contracts'
import { placeInWorld, renewWorldContracts } from './worldFreeAgency'

/* eslint-disable @typescript-eslint/no-explicit-any */
const data = generateLeague({ seed: 77 })
const base = [...data.players.values()][0]!

let n = 0
function man(over: Partial<Player> & { ovr?: number } = {}): Player {
  const { ovr, ...rest } = over
  const p: Player = structuredClone(base)
  p.id = asPlayerId(`w${n++}`)
  p.age = 19
  p.stats = []
  p.nationality = 'Sweden'
  delete p.rightsTeamId
  p.contract = { salary: 0, yearsRemaining: 0, expiryYear: 2026, noTradeClause: false, twoWay: false }
  Object.assign(p, rest)
  if (ovr !== undefined) setRating(p, ovr)
  return p
}
/** Lift or sink a man until his rating reads what the test wants. */
function setRating(p: Player, ovr: number): void {
  ;(p as any).baseOverall = undefined
  const c = p.composites as any
  for (let i = 0; i < 400 && Math.abs(ratedOverall(p) - ovr) > 0.5; i++) {
    const up = ratedOverall(p) < ovr
    for (const k of Object.keys(c)) c[k] = Math.max(1, c[k] + (up ? 0.5 : -0.5))
    p.composites = { ...c }
  }
}

function world(args: { abbrev: string; name: string; nation?: string; roster: Player[]; strength?: number }): {
  comp: Competition; team: Team; players: Map<PlayerId, Player>; teams: Map<TeamId, Team>
} {
  const team = { ...structuredClone([...data.teams.values()][0]!), id: asTeamId(`t-${args.abbrev}`), tier: 'world', roster: args.roster.map((p) => p.id) } as Team
  const comp = { id: `c-${args.abbrev}`, abbrev: args.abbrev, name: args.name, nation: args.nation ?? 'Sweden', tier: 'simulated', strength: args.strength ?? 0.6, teamIds: [team.id] } as unknown as Competition
  return { comp, team, players: new Map(args.roster.map((p) => [p.id, p])), teams: new Map([[team.id, team]]) }
}

const rng = (): Rng => new Rng(9)

describe('world clubs keep their own men on July 1', () => {
  it('rolls a junior stub over: the kid stays on his club', () => {
    const kid = man()
    const w = world({ abbrev: 'J20', name: 'J20 Nationell', roster: [kid] })
    const r = renewWorldContracts({ competitions: [w.comp], teams: w.teams, players: w.players, year: 2026, rng: rng() })
    expect(w.team.roster).toContain(kid.id)
    expect(kid.contract.yearsRemaining).toBe(1)
    expect(kid.contract.expiryYear).toBe(2027)
    expect(r.renewed).toBe(1)
    expect(r.toMarket).toEqual([])
  })

  it('keeps him after processExpiries too, so no stub ever reaches the market', () => {
    const kid = man()
    const w = world({ abbrev: 'OHL', name: 'Ontario Hockey League', nation: 'Canada', roster: [kid] })
    renewWorldContracts({ competitions: [w.comp], teams: w.teams, players: w.players, year: 2026, rng: rng() })
    const { expired } = processExpiries({ teams: w.teams, players: w.players, year: 2026 })
    expect(expired).toEqual([])
  })

  it('treats college the same way', () => {
    const kid = man({ age: 22 })
    const w = world({ abbrev: 'NCAA', name: 'NCAA', nation: 'United States', roster: [kid] })
    renewWorldContracts({ competitions: [w.comp], teams: w.teams, players: w.players, year: 2026, rng: rng() })
    expect(w.team.roster).toContain(kid.id)
  })

  it('re-ups a senior club pro at a real wage', () => {
    const pro = man({ age: 27, ovr: 52 })
    const w = world({ abbrev: 'SHL', name: 'Swedish Hockey League', roster: [pro], strength: 0.8 })
    renewWorldContracts({ competitions: [w.comp], teams: w.teams, players: w.players, year: 2026, rng: rng() })
    expect(pro.contract.yearsRemaining).toBeGreaterThan(0)
    expect(pro.contract.salary).toBeGreaterThan(0)
  })

  it('leaves a man with rights where he is, whatever his rating', () => {
    const pro = man({ age: 24, ovr: 70, rightsTeamId: asTeamId('nhl') })
    const w = world({ abbrev: 'SHL', name: 'Swedish Hockey League', roster: [pro] })
    const r = renewWorldContracts({ competitions: [w.comp], teams: w.teams, players: w.players, year: 2026, rng: rng() })
    expect(r.toMarket).toEqual([])
    expect(w.team.roster).toContain(pro.id)
  })

  it('leaves a kid on an entry-level deal alone: that paper is his NHL club\'s', () => {
    const kid = man({ rightsTeamId: asTeamId('nhl') })
    kid.contract.entryLevel = {} as NonNullable<Player['contract']['entryLevel']>
    const w = world({ abbrev: 'J20', name: 'J20 Nationell', roster: [kid] })
    renewWorldContracts({ competitions: [w.comp], teams: w.teams, players: w.players, year: 2026, rng: rng() })
    expect(kid.contract.yearsRemaining).toBe(0)
    expect(w.team.roster).toContain(kid.id)
  })

  it('sends only NHL-calibre pros to the market, and only some of them', () => {
    const roster = Array.from({ length: 40 }, () => man({ age: 26, ovr: 68 }))
    const w = world({ abbrev: 'SHL', name: 'Swedish Hockey League', roster })
    const r = renewWorldContracts({ competitions: [w.comp], teams: w.teams, players: w.players, year: 2026, rng: rng() })
    expect(r.toMarket.length).toBeGreaterThan(5)
    expect(r.toMarket.length).toBeLessThan(25)
  })

  it('never sends a junior to the NHL market, however good', () => {
    const star = man({ age: 19, ovr: 80 })
    const w = world({ abbrev: 'J20', name: 'J20 Nationell', roster: [star] })
    const r = renewWorldContracts({ competitions: [w.comp], teams: w.teams, players: w.players, year: 2026, rng: rng() })
    expect(r.toMarket).toEqual([])
  })

  it('a full senior club lets its bottom men go and keeps the rest', () => {
    const signed = Array.from({ length: 22 }, () => { const p = man({ age: 27, ovr: 58 }); p.contract.yearsRemaining = 2; return p })
    const low = man({ age: 33, ovr: 42 })
    const mid = man({ age: 28, ovr: 55 })
    const low2 = man({ age: 30, ovr: 44 })
    const low3 = man({ age: 30, ovr: 46 })
    const w = world({ abbrev: 'SHL', name: 'Swedish Hockey League', roster: [...signed, low, low2, low3, mid] })
    const r = renewWorldContracts({ competitions: [w.comp], teams: w.teams, players: w.players, year: 2026, rng: rng() })
    expect(r.released).toEqual([low.id, low2.id])
    expect(w.team.roster.length).toBe(24)
    expect(w.team.roster).toContain(mid.id)
  })
})

describe('finding a world club for a man with none', () => {
  it('puts a kid in a junior program at home on a stub', () => {
    const kid = man({ age: 18 })
    const w = world({ abbrev: 'J20', name: 'J20 Nationell', roster: [] })
    w.players.set(kid.id, kid)
    const r = placeInWorld({ competitions: [w.comp], teams: w.teams, players: w.players, ids: [kid.id], year: 2026, rng: rng() })
    expect(r.placed).toHaveLength(1)
    expect(w.team.roster).toContain(kid.id)
    expect(kid.contract.salary).toBe(0)
    expect(kid.contract.yearsRemaining).toBe(1)
  })

  it('never puts a man past the age limit on a junior club', () => {
    const old = man({ age: 23, ovr: 30 })
    const w = world({ abbrev: 'J20', name: 'J20 Nationell', roster: [] })
    w.players.set(old.id, old)
    const r = placeInWorld({ competitions: [w.comp], teams: w.teams, players: w.players, ids: [old.id], year: 2026, rng: rng() })
    expect(r.unplaced).toEqual([old.id])
    expect(w.team.roster).toEqual([])
  })

  it('needs him to be good enough for the senior club', () => {
    const roster = Array.from({ length: 20 }, () => man({ age: 27, ovr: 60 }))
    const weak = man({ age: 27, ovr: 40 })
    const fine = man({ age: 27, ovr: 58 })
    const w = world({ abbrev: 'SHL', name: 'Swedish Hockey League', roster })
    w.players.set(weak.id, weak)
    w.players.set(fine.id, fine)
    const r = placeInWorld({ competitions: [w.comp], teams: w.teams, players: w.players, ids: [weak.id, fine.id], year: 2026, rng: rng() })
    expect(r.placed.map((m) => m.playerId)).toEqual([fine.id])
    expect(r.unplaced).toEqual([weak.id])
  })

  it('keeps him out of a league in another country', () => {
    const kid = man({ age: 18, nationality: 'Finland' })
    const w = world({ abbrev: 'J20', name: 'J20 Nationell', roster: [] })
    w.players.set(kid.id, kid)
    const r = placeInWorld({ competitions: [w.comp], teams: w.teams, players: w.players, ids: [kid.id], year: 2026, rng: rng() })
    expect(r.unplaced).toEqual([kid.id])
  })
})
