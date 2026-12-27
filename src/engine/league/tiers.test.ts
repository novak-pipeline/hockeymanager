/** Promotion and relegation (tiers.ts): two divisions, three up and three down, for as many seasons as a career lasts. */
import { afterEach, describe, expect, it } from 'vitest'
import { applyCareerRules } from '@data/careerRules'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { generateLeague } from '@data/generate'
import { asTeamId, type TeamId } from '@domain'
import { Career } from '@engine/career/career'
import { setCustomRules } from './customRules'
import { setTiers, tierMoves, tierOf, TIER_SIZE } from './tiers'

const SEED = 4711
afterEach(() => { setTiers(null); setCustomRules(undefined) })
const ids = (n: number, p: string): TeamId[] => Array.from({ length: n }, (_, i) => asTeamId(`${p}${i + 1}`))

describe('who changes places', () => {
  const first = ids(16, 'a'); const second = ids(16, 'b')
  it('the last three go down; the first two and the playoff winner go up', () => {
    expect(tierMoves({ first, second, secondWinner: second[6]! })).toEqual({ up: [second[0], second[1], second[6]], down: [first[13], first[14], first[15]] })
  })
  it('a playoff winner who is up already leaves the place to third', () => {
    for (const w of [second[0]!, second[1]!, second[2]!, null]) expect(tierMoves({ first, second, secondWinner: w }).up).toEqual(second.slice(0, 3))
  })
})

it('the split: sixteen strongest on top, most games inside the division, any other league left alone', () => {
  const d = generateLeague({ seed: SEED })
  applyCareerRules(d, { tiers: 'three' })
  expect(d.league.conferences.map((c) => c.name)).toEqual(['Division One', 'Division Two'])
  const conf = (id: TeamId): string => d.teams.get(id)!.conferenceId
  for (const c of d.league.conferences) expect(d.league.teams.filter((id) => conf(id) === c.id)).toHaveLength(TIER_SIZE)
  for (const x of d.league.divisions) expect(x.teamIds).toHaveLength(8)
  const inside = d.league.schedule.filter((g) => conf(g.homeTeamId) === conf(g.awayTeamId)).length
  expect(inside / d.league.schedule.length).toBeGreaterThan(0.55)
  const small = generateLeague({ seed: SEED, teamCount: 16 })
  applyCareerRules(small, { tiers: 'three' })
  expect(small.league.tiers).toBeUndefined()
  expect(small.league.careerRules).toBeUndefined()
})

it('three seasons: clubs move, the table, bracket and schedule follow, and a save keeps it', () => {
  const data = generateFictionalWorld({ seed: SEED })
  applyCareerRules(data, { tiers: 'three' })
  const second = data.league.teams.filter((id) => data.teams.get(id)!.conferenceId === 'tier2')
  let c = new Career(data, SEED, second[0]!)
  c.setBoardCanFire(false)
  const members = (): Set<string> => new Set(c.data.league.teams.filter((id) => c.data.teams.get(id)!.conferenceId === 'tier1').map(String))
  const play = (done: () => boolean): void => {
    let guard = 0
    for (; guard < 6000 && !done(); guard++) { if (c.draftPending()) c.autoDraft(); else c.step() }
    expect(done()).toBe(true)
  }
  const y0 = c.year
  for (let y = y0; y < y0 + 3; y++) {
    expect(c.year).toBe(y)
    const top = members()
    expect(top.size).toBe(TIER_SIZE)
    // Most of the season is played inside the division that is on the table now.
    const games = c.data.league.schedule
    expect(games.filter((g) => top.has(g.homeTeamId as string) === top.has(g.awayTeamId as string)).length / games.length).toBeGreaterThan(0.55)
    play(() => c.seasonPhase === 'playoffs')
    const order = c.getStandings().overall.map((r) => r.teamId)
    expect(new Set(order.slice(0, TIER_SIZE))).toEqual(top)
    const po = c.getPlayoffs()!
    expect(po.rounds).toHaveLength(3)
    for (const s of po.rounds[0]!.series) expect(top.has(s.highSeed.teamId)).toBe(top.has(s.lowSeed.teamId))
    // The eight best of each division are in, and nobody else.
    const inField = new Set(po.rounds[0]!.series.flatMap((s) => [s.highSeed.teamId, s.lowSeed.teamId]))
    expect(inField).toEqual(new Set([...order.slice(0, 8), ...order.slice(16, 24)]))
    play(() => c.seasonPhase === 'offseason')
    play(() => c.year > y)
    const last = c.data.league.tiers!.history.at(-1)!
    expect(c.data.league.tiers!.history).toHaveLength(y - y0 + 1)
    expect(top.has(last.winners[0]!)).toBe(true)
    expect(top.has(last.winners[1]!)).toBe(false)
    expect(last.down).toEqual(order.slice(13, 16))
    expect(last.up).toContain(order[16])
    expect(last.up).toContain(last.winners[1])
    expect(members()).toEqual(new Set([...top].filter((t) => !last.down.includes(t)).concat(last.up)))
    for (const id of c.data.league.teams) expect(c.data.teams.get(id)!.roster.length).toBeGreaterThan(17)
    c = Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('tiers', '2026-01-01'))))
    expect(tierOf(last.up[0]!)).toBe(0)
    expect(tierOf(last.down[0]!)).toBe(1)
  }
  const cups = c.data.league.tiers!.history.map((h) => h.winners[0])
  expect(cups.every(Boolean)).toBe(true)
}, 2_400_000)

it('the club that goes down hears about it, loses gate and budget, and its board aims back up', () => {
  const data = generateFictionalWorld({ seed: SEED })
  applyCareerRules(data, { tiers: 'three' })
  const me = data.league.teams.filter((id) => data.teams.get(id)!.conferenceId === 'tier1').at(-1)!
  const c = new Career(data, SEED, me)
  c.setBoardCanFire(false)
  // A club that can't win: every point it has is taken away again before the season closes.
  const rows = (c as unknown as { standings: Map<TeamId, { points: number }> }).standings
  const play = (done: () => boolean): void => {
    for (let guard = 0; guard < 6000 && !done(); guard++) {
      if (c.seasonPhase === 'regularSeason' && c.year === y) rows.get(me)!.points = 0
      if (c.draftPending()) c.autoDraft(); else c.step()
    }
    expect(done()).toBe(true)
  }
  const y = c.year
  const gate = (): number => c.getFinances().revenue!.lines.find((l) => l.source === 'Gate receipts')!.amount
  const before = gate()
  play(() => c.seasonPhase === 'offseason')
  play(() => c.year > y || c.getInbox().items.some((n) => /relegated/.test(n.headline)))
  const mail = c.getInbox().items.find((n) => /relegated/.test(n.headline))!
  expect(mail.body).toMatch(/Division Two/)
  play(() => c.year > y)
  expect(tierOf(me)).toBe(1)
  expect(gate()).toBeLessThan(before * 0.85)
  const board = (c as unknown as { boardState: { targetRank: number; mandateText: string } }).boardState
  expect(board.targetRank).toBeGreaterThan(TIER_SIZE)
}, 1_200_000)
