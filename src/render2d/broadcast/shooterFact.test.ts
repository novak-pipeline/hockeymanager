import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import type { BroadcastContext, BroadcastPlayer } from '@engine/story/broadcastStorylines'
import { shooterFacts, shooterFactsOf } from './shooterFact'

const man = (o: Partial<BroadcastPlayer> = {}): BroadcastPlayer => ({
  id: 'a', name: 'Al Aho', side: 'home', position: 'C', seasonLine: '', seasonGoals: 12, seasonAssists: 9, seasonShots: 80,
  recentGoals: [0, 1, 0, 0, 1, 1, 0], ...o,
})
const say = (p: BroadcastPlayer, n = 1, shots = 2, playoff = false): string[] => shooterFacts(p, n, shots, playoff).map((f) => `${f.value} ${f.label}`)

describe('the number beside the scorer', () => {
  it('counts tonight in: season goals, shooting percentage, the last five games', () => {
    expect(say(man())).toEqual(['3 goals in his last five games', '15.9% of his shots have gone in this season', '13 goals this season'])
  })
  it('straight games with a goal and a long wait come from his own games', () => {
    expect(say(man({ recentGoals: [0, 1, 2, 1] }))).toContain('4 straight games with a goal')
    expect(say(man({ recentGoals: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0] }))).toContain('9 games without a goal before tonight')
    // the last one is further back than the log goes: how long is not known, so it is not said
    expect(say(man({ recentGoals: Array(15).fill(0) as number[] })).join()).not.toContain('without a goal')
  })
  it('a second goal tonight leads, and a stand-in context without the career says nothing more', () => {
    expect(say(man({ recentGoals: undefined as never, seasonGoals: 0 }), 1)).toEqual([])
    expect(say(man({ recentGoals: undefined as never, seasonGoals: 0 }), 3)).toEqual(['3 goals tonight: a hat trick'])
  })
  it('playoffs: nothing about the regular season', () => {
    expect(say(man({ recentGoals: [1, 1] }), 1, 2, true)).toEqual(['3 straight games with a goal'])
  })
  it('a first NHL goal only when the career is known', () => {
    expect(say(man({ seasonGoals: 0, careerGoalsBefore: 0, recentGoals: [0] }))[0]).toBe('1st NHL goal of his career')
    expect(say(man({ seasonGoals: 0, recentGoals: [0] }))).toEqual(['1st goal of his season'])
  })
  it('does not say the same kind of thing goal after goal', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    const players = Object.fromEntries(ids.map((id) => [id, man({ id })]))
    const stream = ids.flatMap((id, i) => [
      { t: 100 * i + 9, period: 1, type: 'shot', shooter: id }, { t: 100 * i + 10, period: 1, type: 'goal', scorer: id, assists: [] },
    ]) as unknown as GameStream
    const kinds = shooterFactsOf(stream, { players, playoff: false } as unknown as BroadcastContext).map((f) => f.fact.kind)
    expect(kinds).toHaveLength(6)
    expect(new Set(kinds).size).toBe(3)
    kinds.forEach((k, i) => i && expect(k).not.toBe(kinds[i - 1]))
  })
})
