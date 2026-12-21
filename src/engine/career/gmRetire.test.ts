/**
 * The GM retires: the farewell is written from his record, the Hall's builders'
 * committee judges it on its own arithmetic, and the career ends (the save keeps
 * the farewell, the calendar stops).
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { gmFarewell, gmHallVerdict, type GMFarewellFacts } from './gmRetire'

const facts = (over: Partial<GMFarewellFacts> = {}): GMFarewellFacts => ({
  name: 'Alex Mercer', year: 2038, seasons: 15, clubs: ['Calgary Flames', 'Pittsburgh Penguins'], wins: 690, losses: 450,
  playoffApps: 9, cups: 1, bestTrade: { name: 'the Kovacs trade', year: 2031, partnerAbbr: 'TOR' },
  draftee: { name: 'Landon Dupont', gp: 612 }, hallClassYear: null, rivalScores: [40, 58], nextClassYear: 2039, ...over,
})

describe('the GM retires: the verdict and the farewell', () => {
  it('reads the builders bar (3 a season, 12 a Cup, 55) and the two-a-year cap', () => {
    expect(gmHallVerdict(facts())).toEqual({ verdict: 'firstBallot', score: 57, ahead: 1 })
    expect(gmHallVerdict(facts({ rivalScores: [60, 58, 70] }))).toEqual({ verdict: 'waits', score: 57, ahead: 3 })
    expect(gmHallVerdict(facts({ seasons: 6, cups: 0 })).verdict).toBe('short')
    expect(gmHallVerdict(facts({ hallClassYear: 2036 })).verdict).toBe('member')
  })

  it('the farewell is the record, the trade and the pick, and the verdict, in clean words', () => {
    const f = gmFarewell(facts())
    expect(f.body).toContain('690-450')
    expect(f.body).toContain('a Cup')
    expect(f.body).toContain('the Kovacs trade')
    expect(f.body).toContain('Landon Dupont')
    expect(f.body).toContain('class of 2039')
    expect(f.classYear).toBe(2039)
    const s = gmFarewell(facts({ seasons: 6, cups: 0, bestTrade: null, draftee: null, playoffApps: 0 }))
    expect(s.verdict).toBe('short')
    // 37 short of 55: thirteen more seasons, or four Cups
    expect(s.verdictLine).toContain('13 more seasons in the chair, or four Cups')
    // One season and one Cup short of the bar with a Cup already won: a second Cup.
    const near = gmFarewell(facts({ seasons: 14, cups: 1, bestTrade: null, draftee: null }))
    if (near.verdict === 'short') expect(near.verdictLine).toMatch(/one more season in the chair, or a second Cup\./)
    expect(s.verdictLine).toContain('four Cups')
    expect(s.body).toContain('no trips to the playoffs')
    for (const f2 of [f, s, gmFarewell(facts({ seasons: 0, cups: 0, wins: 0, losses: 0, playoffApps: 0, bestTrade: null, draftee: null })), gmFarewell(facts({ cups: 3, rivalScores: [99, 98, 97] }))]) {
      expect(f2.body).not.toMatch(/undefined|NaN|\{|\}|  |\.\./)
      expect(f2.body).toMatch(/^[A-Z]/)
    }
  })
})

describe('the GM retires: in the career', () => {
  it('retire produces the farewell and the Hall verdict, files him with the builders, and ends the career', () => {
    const data = generateLeague({ seed: 4111 })
    const career = new Career(data, 4111, data.league.teams[2]!)
    career.startAtOffseason()
    // a long career with a Cup on the books
    const gm = (career as unknown as { ensureGM(): { seasons: number; wins: number; losses: number; cupWins: number; playoffApps: number; stints: Array<{ seasons: number; wins: number; losses: number; cupWins: number }> } }).ensureGM()
    Object.assign(gm, { seasons: 16, wins: 700, losses: 520, cupWins: 1, playoffApps: 10 })
    Object.assign(gm.stints[gm.stints.length - 1]!, { seasons: 16, wins: 700, losses: 520, cupWins: 1 })
    expect(career.getGMProfile().retire?.allowed).toBe(true)
    const r = career.retireGM()
    expect(r.ok).toBe(true)
    const f = career.getGMFarewell()!
    expect(f).not.toBeNull()
    expect(f.seasons).toBe(16)
    expect(f.record).toBe('700-520')
    expect(f.hall.score).toBe(16 * 3 + 12)
    expect(['firstBallot', 'waits']).toContain(f.hall.verdict)
    expect(f.hall.line.length).toBeGreaterThan(20)
    expect(f.letter.body).toContain('700-520')
    // the profile carries it, the stint is closed as a retirement, and the news has the farewell
    const prof = career.getGMProfile()
    expect(prof.retired?.letter.headline).toBe(f.letter.headline)
    expect(prof.stints[prof.stints.length - 1]!.endReason).toBe('retired')
    expect(prof.retire?.allowed).toBe(false)
    expect((career as unknown as { news: Array<{ headline: string }> }).news.some((n) => n.headline === f.letter.headline)).toBe(true)
    // on file with the departed builders, so a June vote reads him
    const hall = (career as unknown as { recordsState: { hall?: { builders: Array<{ id: string; seasons: number }> } } }).recordsState.hall!
    expect(hall.builders.some((b) => b.id === 'builder-gm-user' && b.seasons === 16)).toBe(true)
    // the career is over: the calendar does not move, and a second retirement is refused
    expect(() => career.advanceOffseason()).toThrow(/retired/)
    expect(() => career.step()).toThrow(/retired/)
    expect(career.retireGM().ok).toBe(false)
    // the save keeps it
    const back = Career.fromSnapshot(career.exportSnapshot('t', '2026-07-01'))
    expect(back.getGMFarewell()?.letter.body).toBe(f.letter.body)
    expect(() => back.step()).toThrow(/retired/)
  }, 120000)

  it('refuses mid-season', () => {
    const data = generateLeague({ seed: 4112 })
    const career = new Career(data, 4112, data.league.teams[0]!)
    if (career.seasonPhase !== 'offseason') {
      const r = career.retireGM()
      expect(r.ok).toBe(false)
      expect(career.getGMProfile().retire?.reason).toMatch(/season is over/)
    }
  }, 60000)
})
