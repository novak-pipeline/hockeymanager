/**
 * The engine really reads the rules edition (docs/YEARLY-UPDATES.md §4, item 1): this file swaps the shipped edition
 * for an edited one (shorter terms, a smaller max contract, an 84-game season, moved dates, an earlier deadline) and
 * checks each change reaches the code that uses it. leagueRules.test.ts pins the shipped values; this proves an edit
 * to them is the whole job.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('./leagueRules', async (importOriginal) => {
  const real = await importOriginal<typeof import('./leagueRules')>()
  const edited = Object.freeze({
    ...real.LEAGUE_RULES,
    maxTermOwnClub: 7,
    maxTermFreeAgent: 6,
    maxContractShare: 0.1,
    gamesPerSeason: 84,
    seasonOpens: '10-08',
    draftDay: '06-26',
    freeAgencyOpens: '07-03',
    campOpens: '09-18',
    tradeDeadlineShare: 0.5,
  })
  // Functions that default to the edition read the module's own binding, so the edited edition is passed in.
  return {
    ...real,
    LEAGUE_RULES: edited,
    gamesForSeason: (year: number, r = edited) => real.gamesForSeason(year, r),
  }
})

const { LEAGUE_RULES, validateLeagueRules } = await import('./leagueRules')
const { generateLeague } = await import('./generate')
const { MAX_TERM_FREE_AGENT, MAX_TERM_OWN_CLUB } = await import('@engine/league/contracts')
const { maxContract, setCeiling } = await import('@engine/league/economy')
const { dayToDateISO } = await import('@engine/career/views')
const spans = await import('@engine/career/seasonSpans')

describe('an edited rules edition reaches the engine', () => {
  it('the edited edition is itself valid', () => {
    expect(LEAGUE_RULES.gamesPerSeason).toBe(84)
    expect(validateLeagueRules(LEAGUE_RULES)).toEqual([])
  })

  it('contract terms and the max contract follow the edition', () => {
    expect(MAX_TERM_OWN_CLUB).toBe(7)
    expect(MAX_TERM_FREE_AGENT).toBe(6)
    setCeiling(88_000_000)
    expect(maxContract()).toBe(8_800_000)
    setCeiling(0)
  })

  it('a new 32-club league plays 84 games each', () => {
    const data = generateLeague({ seed: 11 })
    const games = new Map<string, number>()
    for (const g of data.league.schedule) {
      for (const t of [g.homeTeamId, g.awayTeamId] as string[]) games.set(t, (games.get(t) ?? 0) + 1)
    }
    expect([...new Set(games.values())]).toEqual([84])
  })

  it('opening night, the draft, July 1, camp and the deadline move with it', () => {
    expect(dayToDateISO(2025, 1)).toBe('2025-10-08')
    expect(spans.draftDateISO(2026)).toBe('2026-06-26')
    expect(spans.faDateISO(2026, 0)).toBe('2026-07-03')
    expect(spans.faDateISO(2026, 8)).toBe('2026-07-10')
    expect(spans.campDateISO(2026, 1)).toBe('2026-09-18')
    expect(spans.campDateISO(2026, 8)).toBe('2026-09-25')
    expect(spans.LATE_SUMMER.campEve).toEqual({ month: 9, day: 17 })
    expect(spans.BOARD_MEETING).toEqual({ month: 9, day: 26 })
    expect(spans.tradeDeadlineDay(184)).toBe(92)
    const s = spans.seasonSpans({ seasonYear: 2026, matchDays: [1, 100, 184], hasWorld: false })
    expect(s.find((x) => x.id === 'fa-2026')?.startISO).toBe('2026-07-03')
    expect(s.find((x) => x.id === 'arb-2026')?.endISO).toBe('2026-07-08')
    expect(s.find((x) => x.id === 'tradefreeze-2026')?.startISO).toBe(dayToDateISO(2026, 93))
  })
})
