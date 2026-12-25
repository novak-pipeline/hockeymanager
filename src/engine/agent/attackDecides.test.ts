/**
 * What the attack decides (Max's recorded notes of 2026-12-25, docs/handoff/MAX-REEL-1225.md, part A), counted from the picture by
 * analysis/attackRead.ts: open in the box he shoots; the half wall looks for the slot and the far post before the point; the point man does
 * not stand on it. Each bound fails with its rule off.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { type AttackRead, attackRead } from '@engine/analysis/attackRead'
import { agentSimGame } from './agentSim'
import { POINT_DEEP, SLOT_LOOK, WALL_FEED } from './brain'

const GAMES = 4
const data = generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => data.players.get(id)!
const team = (i: number) => data.teams.get(data.league.teams[i % data.league.teams.length]!)!
const reads = (): AttackRead[] => Array.from({ length: GAMES }, (_, g) => attackRead(agentSimGame(team(g), team(g + 1), res, { seed: 6100 + g }).stream))
const highShot = (rs: AttackRead[]): number => {
  const l = rs.flatMap((r) => r.box).filter((b) => b.high && b.clear)
  return l.filter((b) => b.end === 'shot').length / l.length
}
const toPoint = (rs: AttackRead[]): number => {
  const l = rs.flatMap((r) => r.wall).filter((h) => !h.pp)
  return l.filter((h) => h.to === 'point').length / l.length
}
const longHolds = (rs: AttackRead[]): number => rs.reduce((n, r) => n + r.point.length, 0) / GAMES

describe('what the attack decides', () => {
  const box = SLOT_LOOK.boxAdv
  afterEach(() => { SLOT_LOOK.boxAdv = box; WALL_FEED.on = true; POINT_DEEP.on = true })

  it('open in the box he shoots, the half wall tries the slot, the point man moves it', () => {
    const rs = reads()
    expect(highShot(rs)).toBeGreaterThan(0.42)
    expect(toPoint(rs)).toBeLessThan(0.62)
    expect(longHolds(rs)).toBeLessThan(15)
  }, 600_000)

  it('the judge sees the old play: without the rules the same bounds fail', () => {
    SLOT_LOOK.boxAdv = 99
    WALL_FEED.on = false
    POINT_DEEP.on = false
    const rs = reads()
    expect(highShot(rs)).toBeLessThan(0.42)
    expect(toPoint(rs)).toBeGreaterThan(0.62)
    expect(longHolds(rs)).toBeGreaterThan(15)
  }, 600_000)
})
