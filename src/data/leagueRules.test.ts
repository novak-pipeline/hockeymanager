/**
 * The rules edition (src/data/leagueRules.ts, docs/YEARLY-UPDATES.md §2): the shipped values are pinned, the engine
 * reads them, every rule says when it reaches a running career, and the validator names what is wrong.
 */
import { describe, expect, it } from 'vitest'
import { LEAGUE_RULES, RULE_TIMING, editionCapFor, rolloverCap, validateLeagueRules, type LeagueRules } from './leagueRules'
import { DEFAULT_SALARY_CAP, generateLeague } from './generate'
import {
  CAP_FLOOR, CAP_FLOOR_RATIO, CAP_GROWTH, capFloorFor, entryLevelSalary, grownCap, leagueMinSalary, MAX_ROSTER_SIZE, twoWayCeiling,
} from '@engine/league/contracts'
import { ROSTER_SOFT_MAX } from '@engine/league/trades'
import { MAX_TERM_FREE_AGENT, MAX_TERM_OWN_CLUB } from '@engine/league/contracts'
import { MAX_CONTRACT_SHARE, maxContract, setCeiling } from '@engine/league/economy'
import { dayToDateISO } from '@engine/career/views'
import { campDateISO, draftDateISO, faDateISO, tradeDeadlineDay, TRAINING_CAMP, FREE_AGENCY, LATE_SUMMER, BOARD_MEETING } from '@engine/career/seasonSpans'
import { divisionMeetingsDropped } from './generate'

describe('league rules edition', () => {
  it('ships the values the game has always used (moving one is a decision, written in the patch notes)', () => {
    expect(LEAGUE_RULES).toEqual({
      edition: '2025-26', startYear: 2025, salaryCap: 88_000_000, capGrowth: 1.045, capFloorRatio: 0.739,
      leagueMinSalary: 750_000, entryLevelSalary: 900_000, twoWayThreshold: 1_100_000, maxRosterSize: 26, rosterSoftMax: 23,
      maxTermOwnClub: 8, maxTermFreeAgent: 7, maxContractShare: 0.2, gamesPerSeason: 82, seasonLengths: { 2026: 84 },
      seasonOpens: '10-01', draftDay: '06-20', freeAgencyOpens: '07-01', campOpens: '09-15', tradeDeadlineShare: 0.75,
      realCaps: { 2026: 104_000_000, 2027: 113_500_000 },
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
    expect(MAX_TERM_OWN_CLUB).toBe(LEAGUE_RULES.maxTermOwnClub)
    expect(MAX_TERM_FREE_AGENT).toBe(LEAGUE_RULES.maxTermFreeAgent)
    expect(MAX_CONTRACT_SHARE).toBe(LEAGUE_RULES.maxContractShare)
    setCeiling(88_000_000)
    expect(maxContract()).toBe(17_600_000)
    setCeiling(0)
    expect(divisionMeetingsDropped(4, 3, 2, LEAGUE_RULES.gamesPerSeason)).toBe(2)
  })

  it('the calendar reads the edition: the same dates the game always used', () => {
    expect(dayToDateISO(2025, 1)).toBe('2025-10-01')
    expect(dayToDateISO(2025, 92)).toBe('2025-12-31')
    expect(draftDateISO(2026)).toBe('2026-06-20')
    expect(faDateISO(2026, 0)).toBe('2026-07-01')
    expect(faDateISO(2026, 1)).toBe('2026-07-01')
    expect(faDateISO(2026, 8)).toBe('2026-07-08')
    expect(campDateISO(2026, 1)).toBe('2026-09-15')
    expect(campDateISO(2026, 8)).toBe('2026-09-22')
    expect(TRAINING_CAMP).toEqual({ month: 9, firstDay: 15, days: 8 })
    expect(FREE_AGENCY).toEqual({ month: 7, firstDay: 1, days: 8 })
    expect(LATE_SUMMER.campEve).toEqual({ month: 9, day: 14 })
    expect(BOARD_MEETING).toEqual({ month: 9, day: 23 })
    expect(tradeDeadlineDay(184)).toBe(138)
  })

  it('the full 32-club league plays the edition\'s season length', () => {
    const data = generateLeague({ seed: 11 })
    const games = new Map<string, number>()
    for (const g of data.league.schedule) {
      games.set(g.homeTeamId as string, (games.get(g.homeTeamId as string) ?? 0) + 1)
      games.set(g.awayTeamId as string, (games.get(g.awayTeamId as string) ?? 0) + 1)
    }
    expect(games.size).toBe(32)
    for (const n of games.values()) expect(n).toBe(LEAGUE_RULES.gamesPerSeason)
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
    const bad2: LeagueRules = {
      ...LEAGUE_RULES, maxTermOwnClub: 6, maxTermFreeAgent: 7, maxContractShare: 0.9, gamesPerSeason: 200,
      tradeDeadlineShare: 1.2, draftDay: '02-30', freeAgencyOpens: '07-01', campOpens: '06-01', seasonOpens: '12-01',
    }
    const p2 = validateLeagueRules(bad2)
    for (const field of ['maxTermOwnClub', 'maxContractShare', 'gamesPerSeason', 'tradeDeadlineShare', 'draftDay', 'campOpens']) {
      expect(p2.some((p) => p.startsWith(`${field}:`)), field).toBe(true)
    }
    expect(validateLeagueRules({ ...LEAGUE_RULES, draftDay: '06-27', freeAgencyOpens: '07-01', campOpens: '09-20', seasonOpens: '12-01' })
      .some((p) => p.startsWith('seasonOpens:'))).toBe(true)
    expect(validateLeagueRules({ ...LEAGUE_RULES, edition: '2026-27', startYear: 2026, salaryCap: 104_000_000, realCaps: { 2027: 113_500_000 } })).toEqual([])
  })

  it('the fictional ceiling follows the real one: $88M in 2025-26, then the reported figures, then capGrowth', () => {
    expect(editionCapFor(2025)).toBe(88_000_000)
    expect(editionCapFor(2026)).toBe(104_000_000)
    expect(editionCapFor(2027)).toBe(113_500_000)
    expect(editionCapFor(2028)).toBe(118_600_000)
    // A career on the track takes the real figure at each rollover; off it (an era mod's own cap) it grows 4.5%.
    expect(rolloverCap(88_000_000, 2026)).toBe(104_000_000)
    expect(rolloverCap(104_000_000, 2027)).toBe(113_500_000)
    expect(rolloverCap(113_500_000, 2028)).toBe(grownCap(113_500_000))
    expect(rolloverCap(50_000_000, 2026)).toBe(grownCap(50_000_000))
    expect(rolloverCap(88_000_000, 2027)).toBe(grownCap(88_000_000))
    expect(validateLeagueRules({ ...LEAGUE_RULES, realCaps: { 2024: 90e6, 2026: 1e6 } }).filter((p) => p.startsWith('realCaps:')).length).toBe(2)
  })
})
