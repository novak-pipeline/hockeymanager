/**
 * A database mod opens its career in its own season (docs/YEARLY-UPDATES.md §4, item 2). Before this, the loader
 * defaulted to 2025 and `meta.season` was only a label, so a 2026-27 roster opened in 2025-26 with its ages,
 * contracts and draft picks a year out of step. Uses the fictional example mod (examples/mod-examples).
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  loadModDatabase, modCareerStartYear, modDeclaredSeason, modStartYear, parseSeasonLabel, validateModDatabase, type ModDatabase,
} from './modSchema'
import { LEAGUE_RULES } from './leagueRules'
import { Career } from '@engine/career/career'

const lakeland = (): ModDatabase =>
  validateModDatabase(JSON.parse(readFileSync(resolve(__dirname, '../../examples/mod-examples/lakeland-league/database.json'), 'utf8')))

describe('a mod opens in its own season', () => {
  it('reads the season label', () => {
    expect(parseSeasonLabel('2026-27')).toBe(2026)
    expect(parseSeasonLabel('2026-2027')).toBe(2026)
    expect(parseSeasonLabel('2026/27')).toBe(2026)
    expect(parseSeasonLabel('1999-00')).toBe(1999)
    expect(parseSeasonLabel('2026-28')).toBeNull()
    expect(parseSeasonLabel('Season 7')).toBeNull()
    expect(parseSeasonLabel(undefined)).toBeNull()
  })

  it('rules.startYear wins, then meta.season, then the shipped edition', () => {
    const db = lakeland()
    expect(db.meta.season).toBe('2026-27')
    expect(modStartYear(db)).toBe(2026)
    expect(modStartYear({ ...db, rules: { ...db.rules, startYear: 1995 } })).toBe(1995)
    const bare = { ...db, meta: { name: 'No season' } }
    expect(modDeclaredSeason(bare)).toBeNull()
    expect(modStartYear(bare)).toBe(LEAGUE_RULES.startYear)
  })

  it('the validator keeps a good rules.startYear and names a bad one', () => {
    const raw = JSON.parse(readFileSync(resolve(__dirname, '../../examples/mod-examples/lakeland-league/database.json'), 'utf8'))
    expect(validateModDatabase({ ...raw, rules: { startYear: 2027 } }).rules?.startYear).toBe(2027)
    expect(() => validateModDatabase({ ...raw, rules: { startYear: 2026.5 } })).toThrow(/rules\.startYear/)
    expect(() => validateModDatabase({ ...raw, rules: { startYear: '2026' } })).toThrow(/rules\.startYear/)
  })

  it('loads in the mod season by default: schedule and contracts count from it, ages untouched', () => {
    const db = lakeland()
    const data = loadModDatabase(db, { seed: 5 })
    expect(data.league.schedule[0]?.season).toBe(2026)
    expect(new Set(data.league.schedule.map((g) => g.season))).toEqual(new Set([2026]))
    const first = db.conferences[0]!.divisions[0]!.teams[0]!
    const team = data.teams.get(data.league.teams[0]!)!
    const players = team.roster.map((id) => data.players.get(id)!)
    // Ages are copied verbatim: moving the year does not age anyone (they were written for this season).
    expect(players.map((p) => p.age)).toEqual(first.players.map((p) => p.age))
    for (const p of players) expect(p.contract.expiryYear).toBe(2026 + p.contract.yearsRemaining)
    // Same seed, a different year: the same men at the same ages; only the calendar moves.
    const older = loadModDatabase(db, { seed: 5, startYear: 2025 })
    const olderTeam = older.teams.get(older.league.teams[0]!)!
    expect(olderTeam.roster.map((id) => older.players.get(id)!.age)).toEqual(players.map((p) => p.age))
    expect(older.league.schedule[0]?.season).toBe(2025)
  })

  it('in season the career runs the named season; a summer takeover arrives the summer before it', () => {
    const db = lakeland()
    expect(modCareerStartYear(db, 'season')).toBe(2026)
    expect(modCareerStartYear(db, 'offseason')).toBe(2025)
    // A mod that names no season loads at the shipped year both ways, as it always did.
    const bare = { ...db, meta: { name: 'No season' } }
    expect(modCareerStartYear(bare, 'season')).toBe(LEAGUE_RULES.startYear)
    expect(modCareerStartYear(bare, 'offseason')).toBe(LEAGUE_RULES.startYear)

    const inSeason = loadModDatabase(db, { seed: 9, startYear: modCareerStartYear(db, 'season') })
    const c1 = new Career(inSeason, 9, inSeason.league.teams[0]!)
    expect(c1.year).toBe(2026)

    const summer = loadModDatabase(db, { seed: 9, startYear: modCareerStartYear(db, 'offseason') })
    const c2 = new Career(summer, 9, summer.league.teams[0]!)
    c2.startAtOffseason()
    // The summer of 2026 leads into 2026-27: the season the database was written for.
    expect(c2.year).toBe(2025)
    expect((c2 as unknown as { offseasonDateISO(): string }).offseasonDateISO().slice(0, 4)).toBe('2026')
  })
})
