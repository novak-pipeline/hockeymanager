/**
 * The playoffs overhaul through the real career (docs/PLAYOFFS.md): a series
 * preview before Game 1, every result carrying the series, no regular-season
 * talk in a playoff mail, the bracket's seeds, the pre-game meeting and its
 * calls, the Cup mail, and saves from before the overhaul loading clean.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { ratedOverall } from '@engine/ratings/composites'
import { REGULAR_SEASON_TALK } from '@engine/story/prose'
import { Career } from './career'
import type { NewsItem } from '@domain'

function contender(seed: number): { career: Career; data: ReturnType<typeof generateLeague> } {
  const data = generateLeague({ seed })
  const strength = (tid: (typeof data.league.teams)[number]): number => {
    const t = data.teams.get(tid)!
    const top = t.roster.map((id) => ratedOverall(data.players.get(id)!)).sort((a, b) => b - a).slice(0, 18)
    return top.reduce((s, x) => s + x, 0)
  }
  const best = [...data.league.teams].sort((a, b) => strength(b) - strength(a))[0]!
  return { career: new Career(data, seed, best), data }
}

describe('the playoffs, told as series', () => {
  it('previews, series-aware results, a meeting before games, the Cup, and a clean save', () => {
    const { career } = contender(31)
    while (career.advanceDay()) { /* regular season */ }
    expect(career.seasonPhase).toBe('playoffs')

    // The bracket's seeds are conference seeds, each 1..8 once per conference
    // (the 16-team field of the 32-club default).
    const po = career.getPlayoffs()!
    const r1 = po.rounds[0]!.series
    const seeds = r1.flatMap((s) => [s.highSeed.seed, s.lowSeed.seed]).sort((a, b) => a - b)
    expect(seeds).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8])
    expect(r1.every((s) => s.highSeed.seed < s.lowSeed.seed)).toBe(true)

    const mail = (): NewsItem[] => career.getInbox().items
    expect(mail().some((n) => n.headline.startsWith('Series preview:'))).toBe(true)
    expect(mail().some((n) => n.headline === 'Playoffs begin — you are in!' && /seed and open the/.test(n.body))).toBe(true)

    let meetings = 0
    let guard = 0
    while (career.seasonPhase === 'playoffs' && guard++ < 200) {
      const m = career.getStaffMeeting()
      if (m) {
        meetings++
        // Take the other option on every decision: each must apply cleanly.
        const picks: Record<string, string> = {}
        for (const p of m.proposals) {
          const other = p.options.find((o) => o.id !== p.defaultOptionId)
          if (other) picks[p.id] = other.id
        }
        const r = career.submitStaffMeeting(picks)
        expect(r.summary.length).toBeGreaterThan(0)
      }
      career.step()
    }
    expect(career.seasonPhase).toBe('offseason')

    const spring = mail().filter((n) => n.year === career.year && (n.category === 'playoffs' || n.category === 'result'))
    const results = spring.filter((n) => n.category === 'result' && /^Game \d: /.test(n.headline))
    expect(results.length).toBeGreaterThanOrEqual(4)
    for (const r of results) {
      expect(`${r.headline} ${r.body}`).not.toMatch(REGULAR_SEASON_TALK)
      expect(r.body).not.toMatch(/\{[a-zA-Z.]+\}|undefined|NaN/)
    }
    // At least one result names where the series stands.
    expect(results.some((r) => /series|lead|tied|Game 7|3-1|2-0|0-2/i.test(r.body))).toBe(true)
    // The meeting sat at least once (Game 1's matchup call at the least).
    expect(meetings).toBeGreaterThan(0)
    // The champion is announced.
    expect(mail().some((n) => n.category === 'playoffs' && /championship/.test(n.headline))).toBe(true)

    // Save/load: the spring's memories and tallies ride the save; a save from
    // before the overhaul (no playoffStory) still loads.
    const snap = career.exportSnapshot('t', '2026-12-14')
    expect(snap.playoffStory).toBeDefined()
    const back = Career.fromSnapshot(structuredClone(snap))
    expect(back.getPlayoffs()?.memories ?? []).toEqual(career.getPlayoffs()?.memories ?? [])
    const old = structuredClone(snap) as Partial<typeof snap>
    delete old.playoffStory
    const legacy = Career.fromSnapshot(old as typeof snap)
    expect(legacy.getPlayoffs()).not.toBeNull()
    expect(legacy.getPlayoffs()!.memories).toBeUndefined()
  }, 300_000)

  it('a bottom club gets its lottery odds and the board read, and the bracket plays on', () => {
    const data = generateLeague({ seed: 32 })
    const strength = (tid: (typeof data.league.teams)[number]): number =>
      data.teams.get(tid)!.roster.map((id) => ratedOverall(data.players.get(id)!)).sort((a, b) => b - a).slice(0, 18).reduce((s, x) => s + x, 0)
    const worst = [...data.league.teams].sort((a, b) => strength(a) - strength(b))[0]!
    const career = new Career(data, 32, worst)
    while (career.advanceDay()) { /* regular season */ }
    const view = career.getPlayoffs()!
    if (view.userQualified) return // the weakest roster made it: nothing to check this seed
    const out = career.getInbox().items.find((n) => n.headline === 'No playoffs: the lottery is next')
    expect(out).toBeDefined()
    expect(out!.body).toMatch(/% chance at first overall|best odds at first overall/)
    expect(out!.body).toMatch(/board/i)
    // The nightly digest carries the bracket; a decided series leads with its write-up.
    let guard = 0
    while (career.seasonPhase === 'playoffs' && guard++ < 200) career.step()
    expect(career.getInbox().items.some((n) => n.category === 'playoffs' && /First Round|Conference/.test(n.headline))).toBe(true)
  }, 300_000)
})
