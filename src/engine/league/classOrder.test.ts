/** Draft-class scouts work the public order from the top, and a bigger, better staff reads further down it. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { PlayerId, TeamId } from '@domain'
import { Rng } from '@engine/shared/rng'
import { createInitialScouting, eyesOn, knowledgeOf, tickScouting } from './scouting'

type Teams = Map<TeamId, { roster: PlayerId[]; divisionId?: string }>

function season(scouts: number, rating: number, ranked: boolean, days = 180) {
  const data = generateLeague({ seed: 71 })
  const userTeamId = data.league.teams[0] as string
  const own = new Set((data.teams.get(userTeamId as TeamId)?.roster ?? []).map(String))
  const pool = [...data.players.keys()].map(String).filter((id) => !own.has(id)).reverse()
  for (const id of pool) data.players.get(id as PlayerId)!.age = 18
  const draftProspectIds = new Set(pool)
  // Best first by an order that has nothing to do with the order the pool is handed over in.
  const order = [...pool].sort((a, b) => (a.length - b.length) || (a.split('').reverse().join('') < b.split('').reverse().join('') ? -1 : 1))
  const state = createInitialScouting({ userTeamId, teams: data.teams as Teams, players: data.players, rng: new Rng(71), draftProspectIds })
  const base = state.assignments[0]!
  state.knowledge = []
  state.scoutHistory = []
  state.assignments = Array.from({ length: scouts }, (_, i) => ({ ...base, scoutId: `s${i}`, rating, judgment: rating, target: { kind: 'draftClass' as const }, focus: 'youth' as const, positionFilter: 'any' as const }))
  for (let i = 0; i < days; i++) {
    tickScouting({ state, userTeamId, teams: data.teams as Teams, players: data.players, draftProspectIds, freeAgentIds: new Set(), ...(ranked ? { classOrder: order } : {}), rng: new Rng(i) })
  }
  const mean = (xs: number[]): number => xs.reduce((s, v) => s + v, 0) / xs.length
  return {
    state,
    k: (lo: number, hi: number): number => mean(order.slice(lo, hi).map((id) => knowledgeOf(state, id))),
    eyes: (lo: number, hi: number): number => mean(order.slice(lo, hi).map((id) => eyesOn(state, id).length)),
  }
}

describe('scouts on the draft class work it from the top', () => {
  it('the kids who will be drafted are known better than the ones who will not', () => {
    const s = season(4, 65, true)
    expect(s.k(0, 128)).toBeGreaterThan(s.k(400, 700) + 10)
  })
  it('a bigger, better staff knows the drafted kids better and puts more men on them', () => {
    const small = season(3, 64, true), elite = season(12, 92, true)
    expect(elite.k(65, 224)).toBeGreaterThan(small.k(65, 224) + 5)
    expect(elite.eyes(65, 224)).toBeGreaterThan(small.eyes(65, 224) + 0.5)
  })
  it('the same season twice is the same file', () => {
    expect(season(4, 65, true, 30).state.knowledge).toEqual(season(4, 65, true, 30).state.knowledge)
  })
})
