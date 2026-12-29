/**
 * What the attack decides (Max's recorded notes of 2026-12-25, docs/handoff/MAX-REEL-1225.md, part A), counted from the picture by
 * analysis/attackRead.ts: the point man does not stand on it at their line ("looking looking looking and then nothing"), he shoots, moves it
 * or sends it deep; an open man above the hash marks shoots; the half wall looks for the slot. Every bound fails with the rules off.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { type AttackRead, attackRead } from '@engine/analysis/attackRead'
import { agentSimGame, ALONE, FORECHECK_ONCE } from './agentSim'
import { ALL_IN, BOX_MATCH, CARRY_TURN, CAUGHT, CLOSE_OUT, FAR_LANE, HIGH_BLOCK, HIGH_KEEP, LANE_READ, LINE_HOLD, LINE_STAND, POINT_DEEP, RUSH_SHOT, SLOT_BACK, SLOT_FORCE, SLOT_LOOK, SLOT_STEP, STAY_ON, TIP_PLAY, WALL_FEED } from './brain'

// three games were too few: the old play's share of high looks shot ran from 0.22 to 0.30 between blocks of three (0.26 over twelve)
const GAMES = 12
const data = generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => data.players.get(id)!
const team = (i: number) => data.teams.get(data.league.teams[i % data.league.teams.length]!)!
const reads = (): AttackRead[] => Array.from({ length: GAMES }, (_, g) => attackRead(agentSimGame(team(g), team(g + 1), res, { seed: 6100 + g }).stream))
const longHolds = (rs: AttackRead[]): number => rs.reduce((n, r) => n + r.point.length, 0) / GAMES
const sentDeep = (rs: AttackRead[]): number => rs.reduce((n, r) => n + r.sentDeep, 0) / GAMES

const highShot = (rs: AttackRead[]): number => {
  const l = rs.flatMap((r) => r.box).filter((b) => b.high && b.clear)
  return l.filter((b) => b.end === 'shot').length / l.length
}
const toSlot = (rs: AttackRead[]): number => {
  const w = rs.flatMap((r) => r.wall).filter((h) => !h.pp)
  return w.filter((h) => h.to === 'slot').length / Math.max(1, w.length)
}

/** Skated back out over their line with mates still in there (clip A6), a game. */
const backOut = (rs: AttackRead[]): number => rs.reduce((n, r) => n + r.out.length, 0) / GAMES
/** Open looks in the box passed away from the net. */
const passedBack = (rs: AttackRead[]): number => {
  const l = rs.flatMap((r) => r.box)
  return l.filter((b) => b.back).length / Math.max(1, l.length)
}

describe('what the attack decides', () => {
  const box = SLOT_LOOK.boxAdv
  const carryK = SLOT_LOOK.carryK
  // The rules of 28-29 December change the same looks (who is open in the slot, what is worth a shot): the old play is the one without them.
  const later = [ALL_IN, ALONE, FORECHECK_ONCE, BOX_MATCH, CARRY_TURN, CAUGHT, CLOSE_OUT, FAR_LANE, HIGH_BLOCK, HIGH_KEEP, LANE_READ, LINE_STAND, RUSH_SHOT, SLOT_FORCE, STAY_ON, TIP_PLAY].map((rule) => ({ rule, on: rule.on }))
  afterEach(() => { for (const { rule, on } of later) rule.on = on; POINT_DEEP.on = true; WALL_FEED.on = true; LINE_HOLD.on = true; SLOT_BACK.on = true; SLOT_LOOK.boxAdv = box; SLOT_LOOK.carryK = carryK; SLOT_STEP.on = true })

  it('the point man moves it, or sends it deep when nothing is on', () => {
    const rs = reads()
    expect(longHolds(rs)).toBeLessThan(18)
    expect(sentDeep(rs)).toBeGreaterThan(7)
    // open in Max's box above 35 ft he shoots, and the half wall finds the slot
    expect(highShot(rs)).toBeGreaterThan(0.28)
    expect(toSlot(rs)).toBeGreaterThan(0.22)
    // the puck stays in at their line, and a man in the slot does not pass it back out
    expect(backOut(rs)).toBeLessThan(6)
    expect(passedBack(rs)).toBeLessThan(0.08)
  }, 600_000)

  it('the judge sees the old play: with the rule off the same bounds fail', () => {
    for (const { rule } of later) rule.on = false
    POINT_DEEP.on = false
    WALL_FEED.on = false
    SLOT_LOOK.boxAdv = 99
    // (the old play also skated on rather than shoot at once)
    SLOT_LOOK.carryK = 1.35
    SLOT_STEP.on = false
    LINE_HOLD.on = false
    SLOT_BACK.on = false
    const rs = reads()
    expect(longHolds(rs)).toBeGreaterThan(18)
    expect(sentDeep(rs)).toBeLessThan(7)
    expect(highShot(rs)).toBeLessThan(0.28)
    expect(toSlot(rs)).toBeLessThan(0.22)
    expect(backOut(rs)).toBeGreaterThan(6)
    expect(passedBack(rs)).toBeGreaterThan(0.08)
  }, 600_000)
})
