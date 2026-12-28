/**
 * PLAYOFF NIGHTS: which night every game of a playoff round is played on. The NHL's pattern (docs/PLAYOFFS.md, section 7):
 * the series of a round open over two or three days and then take turns, so about half of them play on any night; a club
 * plays every other day, now and then with a second day off when the series moves, and never two nights running.
 *
 * A round's nights are set when its pairings are ({@link planRound}) and kept on each series (`gameDays`), so every screen
 * that names a game reads the date it is played on. A round without them comes from a save made before this: all its
 * series play together, every other night, as they did then.
 *
 * Pure: the bracket stays in playoffs.ts, and the draws come from the seed handed in.
 */
import type { PlayoffSeries, PlayoffsState, TeamId } from '@domain'
import { Rng } from '@engine/shared/rng'
import { highSeedHosts, pendingGames, type PendingSeriesGame } from './playoffs'

/** Days from one game of a series to the next. */
const GAME_GAP = 2
/** Days from a club's last game to game 1 of its next round: two clear days. */
const ROUND_GAP = 3
/** The days a round may take beyond its games every other night: the wait before it, the staggered start, the travel days. */
const SLACK = 5
/** ... when the calendar is short: as long as a round took when all its series played together. */
const SLACK_SHORT = 3
/** How likely a series is to get as far as each game: the late nights count for less when the load is shared out. */
const PLAYED = [1, 1, 1, 1, 0.86, 0.6, 0.27]
/** Calendars drawn for a round before the best is kept; more while the best still has too many series on one night. */
const TRIES = 24
const TRIES_MAX = 600
/** What one series too many on a night costs: more than anything else can. */
const CLASH = 1000

export interface RoundCalendar {
  /** The last night of hockey so far: of the round before, or of the regular season. */
  lastNight: number
  /** The last night this club played. */
  lastPlayed: (id: TeamId) => number
  /** The latest day the playoffs may end on. */
  latest: number
  seed: number
}

interface Plan { start: number; days: number[] }

const roundOf = (po: PlayoffsState): PlayoffSeries[] => po.rounds[po.currentRound - 1]?.series ?? []

/** Every choice of `n` of the places a series can take a second day off. */
function choices(from: readonly number[], n: number): number[][] {
  if (n === 0) return [[]]
  return from.flatMap((x, i) => choices(from.slice(i + 1), n - 1).map((rest) => [x, ...rest]))
}

/** Set the nights of the round about to start. A round that has begun, or has its nights, is left alone. */
export function planRound(po: PlayoffsState, cal: RoundCalendar): void {
  const series = roundOf(po)
  if (series.length === 0 || series.some((s) => s.gameDays || s.games.length > 0)) return
  const rng = new Rng(cal.seed)
  const last = po.bestOf - 1
  // What the rounds after this one need at their shortest decides how much room this one has.
  const later = (po.rounds.length - po.currentRound) * (last * GAME_GAP + SLACK_SHORT)
  const slack = Math.max(SLACK_SHORT, Math.min(SLACK, cal.latest - later - cal.lastNight - last * GAME_GAP))
  const first = po.currentRound === 1
  const rested = series.map((s) => Math.max(cal.lastPlayed(s.highSeedTeamId), cal.lastPlayed(s.lowSeedTeamId)) + ROUND_GAP)
  // The first round opens two days after the season's last night, whoever played on it; later rounds wait for two
  // clear days, or for one when the calendar is so short that the series could not take turns otherwise.
  const by = cal.lastNight + (slack > SLACK_SHORT || series.length === 1 ? ROUND_GAP : ROUND_GAP - 1)
  const ready = rested.map((d) => (first ? cal.lastNight + 2 : Math.min(by, Math.max(cal.lastNight + 1, d))))
  const open = Math.min(...ready)
  const spread = series.length >= 8 ? 2 : series.length > 1 ? 1 : 0
  const latestStart = cal.lastNight + slack
  // A second day off comes where the series changes rinks. The Final, with the calendar to itself, takes two.
  const moves: number[] = []
  for (let g = 1; g <= last; g++) if (highSeedHosts(g) !== highSeedHosts(g + 1)) moves.push(g)
  const daysOff = series.map(() => { const r = rng.next(); return Math.min(moves.length, series.length === 1 ? 2 : r < 0.2 ? 0 : r < 0.8 ? 1 : 2) })
  const share = Math.ceil(series.length / 2)

  let best: { cost: number; plans: Plan[] } | null = null
  for (let t = 0; t < TRIES || (best!.cost >= CLASH && t < TRIES_MAX); t++) {
    const load = new Map<number, number>()
    const count = new Map<number, number>()
    const plans: Plan[] = []
    let cost = 0
    for (const i of rng.shuffle(series.map((_, k) => k))) {
      let pick: { cost: number; seen: number; plan: Plan } | null = null
      const to = Math.max(ready[i]!, Math.min(Math.max(open + spread, ready[i]! + Math.min(1, spread)), latestStart))
      for (let start = ready[i]!; start <= to; start++) {
        const room = Math.max(0, cal.lastNight + slack - start)
        const most = Math.min(daysOff[i]!, room)
        // (fewer than its share when that is what keeps two series off the same night)
        const all = Array.from({ length: most + 1 }, (_, n) => choices(moves, n)).flat()
        for (const off of rng.shuffle(all)) {
          const days: number[] = []
          for (let g = 0, d = start; g <= last; g++, d += GAME_GAP + (off.includes(g) ? 1 : 0)) days.push(d)
          let c = 0.3 * (start - open) + (start < rested[i]! ? 0.2 : 0) + (most - off.length)
          days.forEach((d, g) => {
            const w = PLAYED[g + Math.max(0, 6 - last)] ?? 1
            c += w * (2 * (load.get(d) ?? 0) + w) + ((count.get(d) ?? 0) >= share ? CLASH : 0)
          })
          // Each try strays a little further from the choice that looks best alone, to find the one that is best together.
          const seen = c + 8 * rng.next() * Math.min(1, t / TRIES)
          if (!pick || seen < pick.seen) pick = { cost: c, seen, plan: { start, days } }
        }
      }
      cost += pick!.cost
      plans[i] = pick!.plan
      pick!.plan.days.forEach((d, g) => {
        load.set(d, (load.get(d) ?? 0) + (PLAYED[g + Math.max(0, 6 - last)] ?? 1))
        count.set(d, (count.get(d) ?? 0) + 1)
      })
    }
    if (!best || cost < best.cost) best = { cost, plans }
  }
  series.forEach((s, i) => { s.gameDays = best!.plans[i]!.days })
}

/** The night a series plays its next game; null when it is over or not in the round being played. */
export function nextGameDay(po: PlayoffsState, seriesId: string, today: number): number | null {
  const s = roundOf(po).find((x) => x.id === seriesId)
  if (!s || s.status === 'finished') return null
  const set = s.gameDays?.[s.games.length]
  if (set !== undefined) return Math.max(today + 1, set)
  // (a save from before the nights were shared out: the whole round on one night)
  return today + (pendingGames(po).some((g) => g.gameNumber === 1) ? ROUND_GAP : GAME_GAP)
}

/** The next night with playoff hockey, and its games. Null once the champion is known. */
export function nextNight(po: PlayoffsState, today: number): { day: number; games: PendingSeriesGame[] } | null {
  const all = pendingGames(po).map((g) => ({ g, day: nextGameDay(po, g.seriesId, today)! }))
  if (po.championTeamId || all.length === 0) return null
  const day = Math.min(...all.map((x) => x.day))
  return { day, games: all.filter((x) => x.day === day).map((x) => x.g) }
}

/** The games still to come that a series is sure to play, with their nights: up to the first one that could end it. */
export function certainGames(po: PlayoffsState, s: PlayoffSeries, today: number): Array<PendingSeriesGame & { day: number }> {
  const next = nextGameDay(po, s.id, today)
  if (next === null) return []
  const toWin = Math.floor(po.bestOf / 2) + 1 - Math.max(s.highSeedWins, s.lowSeedWins)
  const out: Array<PendingSeriesGame & { day: number }> = []
  for (let k = 0; k < toWin; k++) {
    const n = s.games.length + 1 + k
    const day = k === 0 ? next : s.gameDays?.[n - 1]
    if (day === undefined) break
    const high = highSeedHosts(n)
    out.push({ seriesId: s.id, gameNumber: n, day, homeTeamId: high ? s.highSeedTeamId : s.lowSeedTeamId, awayTeamId: high ? s.lowSeedTeamId : s.highSeedTeamId })
  }
  return out
}

/** Games a club has played after day `from`, up to and including day `to`. */
export function playoffGamesBetween(po: PlayoffsState, clubId: string, from: number, to: number): number {
  let n = 0
  for (const s of po.rounds.flatMap((r) => r.series)) {
    if ((s.highSeedTeamId as string) !== clubId && (s.lowSeedTeamId as string) !== clubId) continue
    for (const g of s.games) if (g.day !== undefined && g.day > from && g.day <= to) n++
  }
  return n
}
