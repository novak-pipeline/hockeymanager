/** The club one level under the farm, played through a career on the shipped fictional league. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Player, PlayerId, Team } from '@domain'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { ratedOverall } from '@engine/ratings/composites'
import { lowerLeague } from '@engine/league/lowerFarm'
import { Career } from './career'

interface Inside {
  orgContractCount(id: Team['id']): number
  liveSeasonsOf(p: Player): Array<{ league?: string; club?: string; gamesPlayed: number }>
  combinedDevGames(id: PlayerId): number
  endLowerSeason(): void
  isAmateurWorldPlayer(id: PlayerId): boolean
  news: Array<{ headline: string; body: string }>
  worldSim: { gp: Map<PlayerId, number> }
}

// Off in the game (Career.secondAffiliates); these tests keep it working.
beforeAll(() => { Career.secondAffiliates = true })
afterAll(() => { Career.secondAffiliates = false })

describe('the club one level under the farm', () => {
  const data = generateFictionalWorld({ seed: 77 })
  const user = data.teams.get(data.league.teams[4]!)!
  Career.secondAffiliates = true // the career is built before any hook runs
  const career = new Career(data, 77, user.id)
  const inside = career as unknown as Inside
  const farm = data.teams.get(user.affiliateId!)!
  const club = data.teams.get(user.lowerAffiliateId!)!
  const comp = lowerLeague(data.league.competitions)!
  let man: Player

  beforeAll(() => {
    // A 22-year-old third goalie on his first deal, the man this is for.
    const g = farm.roster.map((id) => data.players.get(id)!).filter((p) => p.position === 'G')
    man = g[2] ?? (() => {
      const spare = club.roster.map((id) => data.players.get(id)!).find((p) => p.position === 'G')!
      club.roster = club.roster.filter((id) => id !== spare.id)
      farm.roster.push(spare.id)
      return spare
    })()
    man.age = 22
    man.injuryStatus = null
    man.contract = { ...man.contract, entryLevel: { signedAge: 20, perfBonusMax: 0, slidesUsed: 0 }, yearsRemaining: 3, salary: 900_000 }
  }, 120_000)

  it('ties every big club to one, and both farm-level leagues play until spring', () => {
    for (const id of data.league.teams) expect(comp.teamIds).toContain(data.teams.get(id)!.lowerAffiliateId)
    const nights = new Set(data.league.schedule.map((g) => g.day))
    const last = Math.max(...nights)
    for (const s of [comp.schedule, data.league.ahlSchedule!]) {
      expect(s.every((g) => nights.has(g.day))).toBe(true)
      expect(Math.max(...s.map((g) => g.day))).toBeGreaterThan(last - 10)
    }
  })

  it('sends him down: he starts there, stays in the organisation and on the contract list', () => {
    const count = inside.orgContractCount(user.id)
    const cap = career.getDashboard().capUsed
    expect(career.sendLower(user.roster[0]! as string).ok).toBe(false)
    expect(career.sendLower(man.id as string)).toMatchObject({ ok: true })
    expect(club.roster).toContain(man.id)
    expect(farm.roster).not.toContain(man.id)
    expect(club.lines.goalies[0]).toBe(man.id)
    expect(inside.orgContractCount(user.id)).toBe(count)
    expect(career.getDashboard().capUsed).toBe(cap)
    expect(inside.isAmateurWorldPlayer(man.id)).toBe(false)
    expect(career.getPlayer(man.id as string).actionFacts?.lowerFarm).toMatchObject({ there: true })
    expect(career.getClubInfo().lowerAffiliate?.name).toBe(club.name)
  }, 60_000)

  it('plays him, files his numbers under that club, and lets him back any day', () => {
    career.advance(16)
    const view = career.getLowerFarmView()
    const row = view.rows.find((r) => r.playerId === (man.id as string))
    const gp = inside.worldSim.gp.get(man.id) ?? 0
    expect(gp).toBeGreaterThan(2)
    if (row) expect(row.gp).toBe(gp)
    // Ice time down there counts, for less than the farm's.
    expect(inside.combinedDevGames(man.id)).toBeCloseTo(gp * 0.7)
    // AI clubs use theirs, inside the same limits.
    const down = [...data.players.values()].filter((p) => p.lowerFarm?.active)
    expect(down.length).toBeGreaterThan(20)
    for (const id of data.league.teams) {
      const mine = down.filter((p) => p.lowerFarm!.org === id)
      expect(mine.length).toBeLessThanOrEqual(5)
      expect(mine.filter((p) => p.position === 'G').length).toBeLessThanOrEqual(1)
    }
    const saved = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-12-27T00:00:00.000Z'))))
    expect(saved.getLowerFarmView().rows).toEqual(view.rows)
    if (man.lowerFarm?.active) expect(career.recallLower(man.id as string).ok).toBe(true)
    expect(farm.roster).toContain(man.id)
    expect(club.roster).not.toContain(man.id)
    expect(inside.liveSeasonsOf(man).find((s) => s.league === comp.name)).toMatchObject({ club: club.name, gamesPlayed: gp })
  }, 120_000)

  it('sends everyone home when that league is done', () => {
    if (!man.lowerFarm?.active) career.sendLower(man.id as string)
    const mine = career.getLowerFarmView().rows.length
    inside.endLowerSeason()
    expect([...data.players.values()].some((p) => p.lowerFarm?.active)).toBe(false)
    expect(mine).toBeGreaterThan(0)
    expect(farm.roster).toContain(man.id)
    const seen = new Set<string>()
    for (const t of data.teams.values()) for (const id of t.roster) { expect(seen.has(id as string)).toBe(false); seen.add(id as string) }
  })

  it('gives an older save its links on loading', () => {
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-12-27T00:00:00.000Z')))
    const strip = (o: unknown): void => { if (o && typeof o === 'object') { delete (o as Record<string, unknown>)['lowerAffiliateId']; for (const v of Object.values(o)) strip(v) } }
    strip(snap.leagueData)
    const old = Career.fromSnapshot(snap)
    expect(old.getClubInfo().lowerAffiliate?.name).toBe(club.name)
  }, 60_000)
})

describe('the farm dresses its best men', () => {
  it('a better man left out gets in within the week, and nobody advises sending him a level down', () => {
    const data = generateFictionalWorld({ seed: 78 })
    const user = data.teams.get(data.league.teams[2]!)!
    const career = new Career(data, 78, user.id)
    const inside = career as unknown as { freshenFarmLines(): void; lowerIdeas(): Array<{ p: Player; move: string }> }
    const farm = data.teams.get(user.affiliateId!)!
    const d = farm.lines.defensePairs.flat().map((id) => data.players.get(id)!).sort((a, b) => ratedOverall(b) - ratedOverall(a))
    const best = d[0]!
    const spare = farm.roster.map((id) => data.players.get(id)!).find((p) => p.position === 'D' && !farm.lines.defensePairs.flat().includes(p.id))
      ?? (() => { const club = data.teams.get(user.lowerAffiliateId!)!; const x = club.roster.map((id) => data.players.get(id)!).filter((p) => p.position === 'D').sort((a, b) => ratedOverall(a) - ratedOverall(b))[0]!; club.roster = club.roster.filter((id) => id !== x.id); farm.roster.push(x.id); return x })()
    // the best man sits, the spare has his place
    farm.lines.defensePairs = farm.lines.defensePairs.map((r) => r.map((id) => (id === best.id ? spare.id : id))) as typeof farm.lines.defensePairs
    best.age = 20
    expect(ratedOverall(best)).toBeGreaterThan(ratedOverall(spare) + 3)
    expect(inside.lowerIdeas().some((x) => x.move === 'down' && x.p.id === best.id)).toBe(false)
    inside.freshenFarmLines()
    expect(farm.lines.defensePairs.flat()).toContain(best.id)
  }, 120_000)
})

describe('in the game as it ships', () => {
  it('no club has a second affiliate, and nobody can be sent a level under the farm', () => {
    Career.secondAffiliates = false
    const data = generateFictionalWorld({ seed: 79 })
    const user = data.teams.get(data.league.teams[1]!)!
    const career = new Career(data, 79, user.id)
    expect(data.league.teams.every((id) => data.teams.get(id)!.lowerAffiliateId === undefined)).toBe(true)
    const kid = data.teams.get(user.affiliateId!)!.roster[0]!
    expect(career.sendLower(kid as string).ok).toBe(false)
    Career.secondAffiliates = true
  }, 120_000)
})
