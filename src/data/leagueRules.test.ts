/**
 * The rules edition (src/data/leagueRules.ts, docs/YEARLY-UPDATES.md §2): the shipped values are pinned, the engine
 * reads them, every rule says when it reaches a running career, and the validator names what is wrong.
 */
import { describe, expect, it } from 'vitest'
import { LEAGUE_RULES, RULE_TIMING, validateLeagueRules, type LeagueRules } from './leagueRules'
import { DEFAULT_SALARY_CAP, generateLeague } from './generate'
import {
  CAP_FLOOR, CAP_FLOOR_RATIO, CAP_GROWTH, capFloorFor, entryLevelSalary, grownCap, leagueMinSalary, MAX_ROSTER_SIZE, twoWayCeiling,
} from '@engine/league/contracts'
import { ROSTER_SOFT_MAX } from '@engine/league/trades'

describe('league rules edition', () => {
  it('ships the values the game has always used (moving one is a decision, written in the patch notes)', () => {
    expect(LEAGUE_RULES).toEqual({
      edition: '2025-26', startYear: 2025, salaryCap: 88_000_000, capGrowth: 1.045, capFloorRatio: 0.739,
      leagueMinSalary: 750_000, entryLevelSalary: 900_000, twoWayThreshold: 1_100_000, maxRosterSize: 26, rosterSoftMax: 23,
    })
    expect(Object.isFrozen(LEAGUE_RULES)).toBe(true)
  })

  it('is what the engine reads', () => {
    expect(DEFAULT_SALARY_CAP).toBe(LEAGUE_RULES.salaryCap)
    expect(CAP_GROWTH).toBe(LEAGUE_RULES.capGrowth)
    expect(CAP_FLOOR_RATIO).toBe(LEAGUE_RULES.capFloorRatio)
    expect(CAP_FLOOR).toBe(capFloorFor(LEAGUE_RULES.salaryCap))
    expect(CAP_FLOOR).toBe(65_000_000)
    expect(grownCap(LEAGUE_RULES.salaryCap)).toBe(92_000_000)
    expect(MAX_ROSTER_SIZE).toBe(LEAGUE_RULES.maxRosterSize)
    expect(ROSTER_SOFT_MAX).toBe(LEAGUE_RULES.rosterSoftMax)
    // No career installed: the wage index is 1, so today's prices are the base-year ones.
    expect(leagueMinSalary()).toBe(LEAGUE_RULES.leagueMinSalary)
    expect(entryLevelSalary()).toBe(LEAGUE_RULES.entryLevelSalary)
    expect(twoWayCeiling()).toBe(LEAGUE_RULES.twoWayThreshold)
  })

  it('a new fictional league opens in the edition year at the edition ceiling', () => {
    const data = generateLeague({ seed: 7, teamCount: 4 })
    expect(data.league.schedule[0]?.season).toBe(LEAGUE_RULES.startYear)
    for (const id of data.league.teams) expect(data.teams.get(id)!.finances.salaryCap).toBe(LEAGUE_RULES.salaryCap)
  })

  it('every rule says when it reaches a running career', () => {
    const keys = Object.keys(LEAGUE_RULES).filter((k) => k !== 'edition').sort()
    expect(Object.keys(RULE_TIMING).sort()).toEqual(keys)
    // The ceiling is copied into each club's finances when the career is built: an update never moves a running cap.
    expect(RULE_TIMING.salaryCap).toBe('newCareers')
    expect(RULE_TIMING.startYear).toBe('newCareers')
    expect(RULE_TIMING.capGrowth).toBe('nextRollover')
  })

  it('the shipped edition is sound', () => {
    expect(validateLeagueRules(LEAGUE_RULES)).toEqual([])
  })

  it('names each problem with its field', () => {
    const bad: LeagueRules = {
      ...LEAGUE_RULES, edition: '2026-28', startYear: 2025, capGrowth: 0.9, capFloorRatio: 1.2,
      entryLevelSalary: 500_000, twoWayThreshold: 700_000, maxRosterSize: 50, rosterSoftMax: 51, salaryCap: 10_000_000,
    }
    const problems = validateLeagueRules(bad)
    for (const field of ['edition', 'startYear', 'capGrowth', 'capFloorRatio', 'entryLevelSalary', 'twoWayThreshold', 'maxRosterSize', 'rosterSoftMax', 'salaryCap']) {
      expect(problems.some((p) => p.startsWith(`${field}:`)), field).toBe(true)
    }
    expect(validateLeagueRules({ ...LEAGUE_RULES, edition: '2026-27', startYear: 2026, salaryCap: 92_000_000 })).toEqual([])
  })
})
