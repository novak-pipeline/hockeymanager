/**
 * Individual system fit (systemFit.ts, docs/COUNTERS.md §System fit): a
 * 2.5-star specialist out-plays a 3-star generalist in the system that wants
 * his skills, loses to him in one that does not, and a 2-star never passes a
 * 3-star. Built on a generated roster (the lever lab's mirror rink).
 */
import { describe, expect, it } from 'vitest'
import { mirrorRink } from '@engine/audit/leverLab'
import { makeGeneralist, makeSpecialist, pairedDiff, runFitArm } from '@engine/audit/counterLab'
import { overall, overallToStars } from '@engine/ratings/composites'
import { BUILT_BONUS, FIT_BONUS, FIT_COST, applySystemFit, lineupBuilt, systemFitMultiplier, systemFitRead } from './systemFit'
import type { CoachSystemId } from './coachProfile'

const rink = mirrorRink(99, 0)
const forward = rink.resolve(rink.a.lines.forwards[1]![0]!)
const defender = rink.resolve(rink.a.lines.defensePairs[1]![0]!)
/** Side A's goal difference per game with `p` on its second-line left wing (paired seeds, quick sim, fit applied). */
// 12,000 games: the edge is about 0.01 to 0.04 goals a game, and 2,000 games miss by 0.018 either way.
const GAMES = 12_000
const arm = (p: typeof forward, s: CoachSystemId) => runFitArm(p, s, GAMES)

describe('individual system fit', () => {
  for (const [sys, other] of [['aggressiveForecheck', 'lowEventTrap'], ['speedTransition', 'lowEventTrap'], ['lowEventTrap', 'aggressiveForecheck']] as Array<[CoachSystemId, CoachSystemId]>) {
    it(`${sys}: a 2.5-star specialist wins the slot, loses it in ${other}; a 2-star never does`, () => {
      const gen = makeGeneralist(forward, 64)
      const spec = makeSpecialist(forward, sys, 60)
      const low = makeSpecialist(forward, sys, 54)
      expect(overallToStars(overall(gen.composites, 'C'))).toBe(3)
      expect(overallToStars(overall(spec.composites, 'C'))).toBe(2.5)
      expect(overallToStars(overall(low.composites, 'C'))).toBe(2)
      const read = systemFitRead(spec, sys)!
      expect(read.label).toBeTruthy()
      expect(read.does).toBeTruthy()
      const g = arm(gen, sys)
      expect(pairedDiff(arm(spec, sys), g).diff).toBeGreaterThan(0)
      expect(pairedDiff(arm(low, sys), g).diff).toBeLessThan(0)
      expect(pairedDiff(arm(spec, other), arm(gen, other)).diff).toBeLessThan(0)
    }, 300_000)
  }

  it('works for defence too: the stretch passer in a speed system', () => {
    const gen = makeGeneralist(defender, 64)
    const spec = makeSpecialist(defender, 'speedTransition', 60)
    expect(systemFitRead(spec, 'speedTransition')!.label).toBe('Stretch passer')
    expect(systemFitMultiplier(spec, 'speedTransition')).toBeGreaterThan(systemFitMultiplier(gen, 'speedTransition'))
  })

  it('is bounded and leaves goalies and plain players alone', () => {
    for (const p of rink.players.values()) {
      for (const sys of ['aggressiveForecheck', 'lowEventTrap', 'speedTransition'] as CoachSystemId[]) {
        const m = systemFitMultiplier(p, sys)
        expect(m).toBeGreaterThanOrEqual(1 - FIT_COST)
        expect(m).toBeLessThanOrEqual(1 + FIT_BONUS)
        if (p.position === 'G') expect(m).toBe(1)
      }
    }
    expect(systemFitMultiplier(forward, null)).toBe(1)
    const gen = makeGeneralist(forward, 64)
    expect(Math.abs(systemFitMultiplier(gen, 'aggressiveForecheck') - 1)).toBeLessThan(0.03)
  })
})

describe('a lineup built for the trap (Max, 2026-12-23)', () => {
  const men = [...rink.a.lines.forwards.flat(), ...rink.a.lines.defensePairs.flat()].map((id) => rink.resolve(id))
  const level = (p: typeof forward): number => overall(p.composites, p.position)
  for (const sys of ['lowEventTrap', 'defensiveShell'] as CoachSystemId[]) {
    it(`${sys}: a lineup of specialists is built for it, one of them is not enough, an ordinary one is not`, () => {
      const special = men.map((p) => makeSpecialist(p, sys, level(p)))
      const plain = men.map((p) => makeGeneralist(p, level(p)))
      expect(lineupBuilt(special, sys)).toBe(1)
      expect(lineupBuilt(plain, sys)).toBeLessThan(0.2)
      expect(lineupBuilt([special[0]!, ...plain.slice(1)], sys) - lineupBuilt(plain, sys)).toBeLessThan(0.3)
    })
  }
  it('lifts every skater alike, so it never moves a weak specialist past a better man; goalies and other systems get nothing', () => {
    const sys: CoachSystemId = 'lowEventTrap'
    const gen = makeGeneralist(forward, 64)
    const lift = (p: typeof forward): number => applySystemFit(p, p, sys, 1).composites.defensiveZone / applySystemFit(p, p, sys, 0).composites.defensiveZone
    expect(lift(gen)).toBeCloseTo(1 + BUILT_BONUS[sys]!, 1)
    expect(lift(makeSpecialist(forward, sys, 54))).toBeCloseTo(lift(gen), 1)
    const goalie = [...rink.players.values()].find((p) => p.position === 'G')!
    expect(applySystemFit(goalie, goalie, sys, 1)).toBe(goalie)
    expect(lineupBuilt(men.map((p) => makeSpecialist(p, 'speedTransition', level(p))), 'speedTransition')).toBe(0)
  })
})
