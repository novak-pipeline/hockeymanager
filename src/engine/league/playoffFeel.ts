/**
 * PLAYOFF FEEL — what a playoff game gets on top of `rules: 'playoff'`
 * (docs/PLAYOFFS.md §3). Pure: series facts in, sim options out, through
 * inputs the engines already read.
 *
 *  - goalieRun: every goalie carries one spring-long run factor (mean 1.0), so
 *    some springs a netminder gets hot and steals a round. Quick sim only (the
 *    watched engine plays its own goalies).
 *  - intensity: the rivalry's own heat, plus a playoff edge that grows by round
 *    and peaks in elimination games. The watched engine reads intensity as more
 *    hits and a shorter fuse; the quick sim gets its playoff physicality from
 *    the rules flag instead (more hits, fewer whistles), so the bump is passed
 *    to the watched game only.
 */
import { goalieRunFactor } from '@engine/shared/goalieNight'
import { deriveSeed } from '@engine/shared/rng'

export interface PlayoffGameFacts {
  gameNumber: number
  /** Series wins before tonight. */
  homeWins: number
  awayWins: number
  toWin: number
  round: number
  /** The rivalry layer's own intensity factor for this pairing, 0..1. */
  rivalryIntensity: number
}

export interface PlayoffSimInputs {
  intensity: number
  goalieRun: (goalieId: string) => number
}

/** Tonight's stakes, from the series score before puck drop. */
export function seriesStakes(f: Pick<PlayoffGameFacts, 'homeWins' | 'awayWins' | 'toWin'>): {
  elimination: boolean
  game7: boolean
} {
  const lead = Math.max(f.homeWins, f.awayWins)
  return {
    elimination: lead === f.toWin - 1,
    game7: f.homeWins === f.toWin - 1 && f.awayWins === f.toWin - 1,
  }
}

/** The playoff edge on the watched game's intensity (0..0.35). */
export function playoffIntensityBump(f: PlayoffGameFacts): number {
  const s = seriesStakes(f)
  return Math.min(0.35, 0.1 + 0.04 * Math.max(0, f.round - 1) + (s.elimination ? 0.1 : 0) + (s.game7 ? 0.05 : 0))
}

/** The spring's seed for goalie runs: one per league year. */
export function springSeed(careerSeed: number, year: number): number {
  return deriveSeed(careerSeed, year, 0x5951)
}

export function playoffSimOptions(f: PlayoffGameFacts & { springSeed: number; watched?: boolean }): PlayoffSimInputs {
  const base = Math.max(0, Math.min(1, f.rivalryIntensity))
  return {
    intensity: f.watched ? Math.min(1, base + playoffIntensityBump(f)) : base,
    goalieRun: (id) => goalieRunFactor(f.springSeed, id),
  }
}
