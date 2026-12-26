/**
 * What the attack decides (Max's recorded notes of 2026-12-25, docs/handoff/MAX-REEL-1225.md, part A), counted from the picture by
 * analysis/attackRead.ts: the point man does not stand on it at their line ("looking looking looking and then nothing"), he shoots, moves it
 * or sends it deep. Both bounds fail with the rule off.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { type AttackRead, attackRead } from '@engine/analysis/attackRead'
import { agentSimGame } from './agentSim'
import { POINT_DEEP } from './brain'

const GAMES = 3
const data = generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => data.players.get(id)!
const team = (i: number) => data.teams.get(data.league.teams[i % data.league.teams.length]!)!
const reads = (): AttackRead[] => Array.from({ length: GAMES }, (_, g) => attackRead(agentSimGame(team(g), team(g + 1), res, { seed: 6100 + g }).stream))
const longHolds = (rs: AttackRead[]): number => rs.reduce((n, r) => n + r.point.length, 0) / GAMES
const sentDeep = (rs: AttackRead[]): number => rs.reduce((n, r) => n + r.sentDeep, 0) / GAMES

describe('what the attack decides', () => {
  afterEach(() => { POINT_DEEP.on = true })

  it('the point man moves it, or sends it deep when nothing is on', () => {
    const rs = reads()
    expect(longHolds(rs)).toBeLessThan(18)
    expect(sentDeep(rs)).toBeGreaterThan(7)
  }, 600_000)

  it('the judge sees the old play: with the rule off the same bounds fail', () => {
    POINT_DEEP.on = false
    const rs = reads()
    expect(longHolds(rs)).toBeGreaterThan(18)
    expect(sentDeep(rs)).toBeLessThan(7)
  }, 600_000)
})
