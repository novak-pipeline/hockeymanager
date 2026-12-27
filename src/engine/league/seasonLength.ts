/**
 * The regular-season length the engine is playing: games per club in the season on the calendar (82 for a season
 * built on the 2025-26 rules, 84 from 2026-27, a mod's own length). The Career installs it whenever a schedule goes
 * in (`refreshMatchDays`); stateless helpers (paces, projections, feed stories) read it. With none installed it is
 * the rules edition's opening-season length (pure-function tests).
 *
 * Totals and paces ("a 41-goal pace", "on pace for 60 points", the playoff line) use this. Rates written "per 82"
 * stay per 82: that is a convention (points/82, NHLe/82, PIM/82, the lever audit's standings points/82), the same
 * yardstick across seasons and against real NHL history, and is not a season total.
 */
import { LEAGUE_RULES } from '@data/leagueRules'

/** The per-82 convention for rates (not a season length). */
export const PER_82 = 82

let current = LEAGUE_RULES.gamesPerSeason

/** Install the season being played (games per club). Ignored when not a sane count. */
export function setSeasonLength(games: number): void {
  if (Number.isFinite(games) && games >= 10 && games <= 120) current = Math.round(games)
}

/** Games per club in the season being played. */
export function seasonLength(): number {
  return current
}

let perDay = 0.47

/** Install how often a club plays: its games over the league days they are spread across. */
export function setGamesPerDay(games: number, days: number): void {
  if (games > 0 && days > 0 && games <= days) perDay = games / days
}

/** Games a club plays in that many league days, on average. An injury clock (`gamesRemaining`, `totalGames`) counts
 *  days, so anything that asks how many GAMES an injury costs goes through here; the Career counts its own schedule. */
export function clubGamesInDays(days: number): number {
  return Math.max(0, days) * perDay
}

/** Games per club a schedule gives its league: every game counts for two clubs. `fallback` when it is empty. */
export function scheduleSeasonLength(scheduleGames: number, clubs: number, fallback: number): number {
  if (clubs <= 0 || scheduleGames <= 0) return fallback
  return Math.round((scheduleGames * 2) / clubs)
}
