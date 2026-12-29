/** The power-play counter: one per minor, a goal in it does not make a second one, a second man in the box does. */
import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain/events'
import { judgeSpecialTeams } from './specialTeams'

const ids = (s: string, n: number) => Array.from({ length: n }, (_, i) => ({ player: `${s}${i}` }))
const frames = (h: number, a: number, n = 8) => Array.from({ length: n }, () => ({ type: 'frame', home: ids('h', h), away: ids('a', a) }))
const stream = (...e: unknown[]): GameStream => e.flat() as unknown as GameStream
const drop = { type: 'faceoff' }
const whistle = { type: 'whistle' }
const goal = { type: 'goal', scorer: 'h0', strength: 'pp' }

describe('power-play opportunities', () => {
  it('counts a power play once when it is scored on, box still shut in the dead time', () => {
    const r = judgeSpecialTeams(stream(drop, frames(5, 5), whistle, frames(5, 4), drop, frames(5, 4), goal, frames(5, 4), frames(5, 5), drop, frames(5, 5)))
    expect(r.opps).toEqual({ home: 1, away: 0 })
    expect(r.ppGoals).toBe(1)
  })
  it('a second man in the box is a second one, and the 5-on-4 after it is not a third', () => {
    const r = judgeSpecialTeams(stream(drop, frames(5, 4), whistle, drop, frames(5, 3), goal, frames(5, 3), drop, frames(5, 4), frames(5, 5)))
    expect(r.opps).toEqual({ home: 2, away: 0 })
  })
  it('an extra attacker is not a power play', () => {
    expect(judgeSpecialTeams(stream(drop, frames(6, 5))).opps).toEqual({ home: 0, away: 0 })
  })
})
