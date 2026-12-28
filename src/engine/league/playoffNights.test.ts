/** The nights of a playoff round (docs/PLAYOFFS.md, section 7): the series take turns, clubs get their rest, and it all ends in time. */
import { describe, expect, it } from 'vitest'
import { Rng } from '@engine/shared/rng'
import type { PlayoffsState, TeamId } from '@domain'
import { applyGameResult, seedBracket } from './playoffs'
import { certainGames, nextGameDay, nextNight, planRound, playoffGamesBetween } from './playoffNights'

const SEASON = 188, LATEST = 256

function bracket(perConf: number, bestOf = 7, tiers = false): PlayoffsState {
  const ids = Array.from({ length: perConf * 2 }, (_, i) => `t${i}` as TeamId)
  return seedBracket({ year: 2026, bestOf, tiers, standingsOrder: ids, conferences: [0, 1].map((c) => ({ name: `C${c}`, teamIds: ids.filter((_, i) => i % 2 === c) })) })
}

/** Play a whole bracket on its nights. `higher` = how often the higher seed wins a game (1: every series a sweep). */
function spring(po: PlayoffsState, seed: number, opts: { higher?: number; latest?: number; long?: boolean } = {}): PlayoffsState {
  const rng = new Rng(seed)
  const last = new Map<string, number>()
  let day = SEASON
  const plan = (): void => planRound(po, { lastNight: day, lastPlayed: (id) => last.get(id as string) ?? SEASON, latest: opts.latest ?? LATEST, seed: seed * 10 + po.currentRound })
  plan()
  for (let n = nextNight(po, day); n; n = nextNight(po, day)) {
    const round = po.currentRound
    for (const g of n.games) {
      const s = po.rounds[round - 1]!.series.find((x) => x.id === g.seriesId)!
      const high = opts.long ? g.gameNumber % 2 === 1 : rng.chance(opts.higher ?? 0.55)
      const homeWins = high === (g.homeTeamId === s.highSeedTeamId)
      applyGameResult(po, g.seriesId, { gameId: `${g.seriesId}-${g.gameNumber}` as never, gameNumber: g.gameNumber, homeTeamId: g.homeTeamId, awayTeamId: g.awayTeamId, homeGoals: homeWins ? 3 : 1, awayGoals: homeWins ? 1 : 3, decidedBy: 'regulation', day: n.day })
      for (const t of [g.homeTeamId, g.awayTeamId]) last.set(t as string, n.day)
    }
    day = n.day
    if (po.currentRound !== round) plan()
  }
  return po
}
const daysOf = (po: PlayoffsState, r: number): number[] => po.rounds[r]!.series.flatMap((s) => s.games.map((g) => g.day!))
const perNight = (days: number[]): number[] => [...new Set(days)].map((d) => days.filter((x) => x === d).length)

describe('the nights of a playoff round', () => {
  it('shares a round of eight out at two to four a night, over two or three opening days', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const po = bracket(16)
      planRound(po, { lastNight: SEASON, lastPlayed: () => SEASON, latest: LATEST, seed })
      const s = po.rounds[0]!.series
      const open = new Set(s.map((x) => x.gameDays![0]!))
      expect(Math.min(...open)).toBe(SEASON + 2)
      expect(open.size).toBeGreaterThanOrEqual(2)
      expect(Math.max(...open)).toBeLessThanOrEqual(SEASON + 4)
      const sure = s.flatMap((x) => x.gameDays!.slice(0, 4))
      const all = perNight(s.flatMap((x) => x.gameDays!))
      expect(Math.max(...all)).toBeLessThanOrEqual(4)
      // (no empty night while every series is sure to be on)
      for (let d = SEASON + 2; d <= SEASON + 8; d++) expect(sure.filter((x) => x === d).length, `seed ${seed} day ${d}`).toBeGreaterThanOrEqual(2)
    }
  })

  it('never puts every series on one night, nor a club on two nights running', () => {
    for (let seed = 1; seed <= 200; seed++) for (const [conf, bestOf] of [[16, 7], [8, 7], [16, 5]] as const) {
      const po = spring(bracket(conf, bestOf), seed)
      expect(po.championTeamId).not.toBeNull()
      const last = new Map<string, number>()
      po.rounds.forEach((r, ri) => {
        const n = r.series.length
        if (n > 1) expect(Math.max(...perNight(daysOf(po, ri)))).toBeLessThanOrEqual(n / 2)
        for (const s of r.series) {
          s.games.forEach((g, i) => {
            if (i > 0) expect([2, 3]).toContain(g.day! - s.games[i - 1]!.day!)
            // two clear days before a new round
            else if (ri > 0) for (const t of [s.highSeedTeamId, s.lowSeedTeamId]) expect(g.day! - last.get(t as string)!).toBeGreaterThanOrEqual(3)
          })
        }
        for (const s of r.series) for (const t of [s.highSeedTeamId, s.lowSeedTeamId]) last.set(t as string, s.games.at(-1)!.day!)
        // and no longer a wait between rounds than there was
        if (ri > 0) {
          const wait = Math.min(...daysOf(po, ri)) - Math.max(...daysOf(po, ri - 1))
          expect(wait).toBeGreaterThanOrEqual(1)
          expect(wait).toBeLessThanOrEqual(3)
        }
      })
    }
  })

  it('ends in time when every series goes the distance, on a short calendar too', () => {
    for (let seed = 1; seed <= 60; seed++) {
      expect(Math.max(...daysOf(spring(bracket(16), seed, { long: true }), 3))).toBeLessThanOrEqual(LATEST)
      // No room at all: as long as four rounds took when every series of a round played together (15 days each).
      const tight = spring(bracket(16), seed, { long: true, latest: SEASON + 60 })
      expect(Math.max(...daysOf(tight, 3))).toBeLessThanOrEqual(SEASON + 60)
      for (const r of [0, 1, 2]) expect(Math.max(...perNight(daysOf(tight, r)))).toBeLessThan(tight.rounds[r]!.series.length)
    }
  })

  it('two divisions with a final each take turns', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const po = spring(bracket(16, 7, true), seed)
      expect(po.rounds.at(-1)!.series).toHaveLength(2)
      expect(Math.max(...perNight(daysOf(po, po.rounds.length - 1)))).toBe(1)
    }
  })

  it('is the same every time from the same seed, and another seed is another calendar', () => {
    const at = (seed: number): string => JSON.stringify(spring(bracket(16), seed))
    expect(at(7)).toBe(at(7))
    const days = (seed: number): string => { const po = bracket(16); planRound(po, { lastNight: SEASON, lastPlayed: () => SEASON, latest: LATEST, seed }); return JSON.stringify(po.rounds[0]!.series.map((s) => s.gameDays)) }
    expect(new Set([1, 2, 3, 4, 5].map(days)).size).toBeGreaterThan(1)
  })

  it('a round under way without nights plays on together, and is not given any', () => {
    const po = bracket(16)
    expect(nextNight(po, SEASON)).toMatchObject({ day: SEASON + 3 })
    expect(nextNight(po, SEASON)!.games).toHaveLength(8)
    for (const g of nextNight(po, SEASON)!.games) applyGameResult(po, g.seriesId, { gameId: g.seriesId as never, gameNumber: 1, homeTeamId: g.homeTeamId, awayTeamId: g.awayTeamId, homeGoals: 2, awayGoals: 1, decidedBy: 'regulation', day: SEASON + 3 })
    planRound(po, { lastNight: SEASON, lastPlayed: () => SEASON, latest: LATEST, seed: 1 })
    expect(po.rounds[0]!.series.some((s) => s.gameDays)).toBe(false)
    expect(nextNight(po, SEASON + 3)).toMatchObject({ day: SEASON + 5 })
    expect(nextNight(po, SEASON + 3)!.games).toHaveLength(8)
  })

  it('names the games no result can cancel, and counts the ones a club has played by their dates', () => {
    const po = bracket(16)
    planRound(po, { lastNight: SEASON, lastPlayed: () => SEASON, latest: LATEST, seed: 3 })
    const s = po.rounds[0]!.series[0]!
    expect(certainGames(po, s, SEASON).map((g) => g.day)).toEqual(s.gameDays!.slice(0, 4))
    for (let n = 1; n <= 3; n++) {
      const [home, away] = n <= 2 ? [s.highSeedTeamId, s.lowSeedTeamId] : [s.lowSeedTeamId, s.highSeedTeamId]
      const high = n !== 2
      const homeWins = high === (home === s.highSeedTeamId)
      applyGameResult(po, s.id, { gameId: `g${n}` as never, gameNumber: n, homeTeamId: home, awayTeamId: away, homeGoals: homeWins ? 2 : 0, awayGoals: homeWins ? 0 : 2, decidedBy: 'regulation', day: s.gameDays![n - 1]! })
    }
    const today = s.gameDays![2]!
    expect(nextGameDay(po, s.id, today)).toBe(s.gameDays![3])
    expect(certainGames(po, s, today).map((g) => g.gameNumber)).toEqual([4, 5])
    expect(playoffGamesBetween(po, s.highSeedTeamId as string, s.gameDays![0]!, today)).toBe(2)
  })
})
