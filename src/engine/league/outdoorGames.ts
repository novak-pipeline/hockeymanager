/**
 * OUTDOOR GAMES: once or twice a season a league game moves outside (docs/HOCKEY-SOUL.md).
 *
 * New Year's Day every season, and a Saturday in February about two seasons in three. The schedule is never changed:
 * the game is picked from the ones already on it, at a club whose winter is cold enough, with rivals first and clubs
 * that have waited longest next. A host comes round again after {@link HOST_REST} seasons at the earliest, a visitor
 * after {@link PLAY_REST}. It changes nothing in the sim.
 *
 * Pure: schedule, rivalries and past games in, picks out. The career keeps the picks.
 */
import type { ScheduledGame } from '@domain'
import type { Rng } from '@engine/shared/rng'

export interface OutdoorPick {
  year: number
  gameId: string
  homeId: string
  awayId: string
  kind: 'newYear' | 'february'
  venue: 'ballpark' | 'stadium'
  tempC: number
  sky: 'clear' | 'cloud' | 'snow'
  /** The league has told everybody. */
  announced?: true
}

export const HOST_REST = 6
export const PLAY_REST = 3
/** How often a season has the February game as well. */
export const FEBRUARY_CHANCE = 0.65

/** A normal January game-time temperature, °C. Only cities on this list can host. */
const WINTER: Record<string, number> = {
  Boston: 0, Buffalo: -4, Detroit: -3, Columbus: -1, 'New Jersey': 1, 'New York': 1, Philadelphia: 1, Pittsburgh: -1,
  Washington: 3, Chicago: -4, Colorado: 0, Minnesota: -9, 'St. Louis': 1, Utah: -1, Calgary: -6, Edmonton: -10,
  Winnipeg: -14, Montreal: -9, Ottawa: -9, Toronto: -4, Quebec: -11, Hartford: -2, Milwaukee: -5, Cleveland: -2,
}

export const canHostOutdoors = (city: string): boolean => WINTER[city] !== undefined

export interface OutdoorArgs {
  year: number
  schedule: readonly ScheduledGame[]
  /** ISO date of a schedule day. */
  dateOf: (day: number) => string
  cityOf: (teamId: string) => string
  divisionOf: (teamId: string) => string
  /** 0-1: how much the two clubs dislike each other. */
  rivalry: (a: string, b: string) => number
  /** Games of earlier seasons. */
  past: readonly OutdoorPick[]
  userTeamId: string
  /** The first season of the career: the GM's club has waited since then. */
  since: number
  /** Only games after this day (a season already under way). */
  afterDay: number
  rng: Rng
}

export function pickOutdoorGames(a: OutdoorArgs): OutdoorPick[] {
  const lastHosted = new Map<string, number>()
  const lastPlayed = new Map<string, number>()
  for (const p of a.past) {
    lastHosted.set(p.homeId, Math.max(p.year, lastHosted.get(p.homeId) ?? 0))
    for (const t of [p.homeId, p.awayId]) lastPlayed.set(t, Math.max(p.year, lastPlayed.get(t) ?? 0))
  }
  const open = a.schedule.filter((g) => !g.result && g.day > a.afterDay && canHostOutdoors(a.cityOf(g.homeTeamId as string)))
  const out: OutdoorPick[] = []

  const pick = (games: readonly ScheduledGame[], kind: OutdoorPick['kind'], day = ''): void => {
    const busy = new Set(out.flatMap((p) => [p.homeId, p.awayId]))
    let best: { g: ScheduledGame; score: number } | null = null
    for (const g of games) {
      const h = g.homeTeamId as string
      const v = g.awayTeamId as string
      // The dice fall for every game, taken or not, so one club's rest never moves another's.
      let score = a.rng.next() * 2.5
      if (busy.has(h) || busy.has(v)) continue
      // The day itself, unless every host at home that day has had his turn lately.
      if (day && a.dateOf(g.day) !== day) score -= 15
      score += a.rivalry(h, v) * 3 + (a.divisionOf(h) === a.divisionOf(v) ? 1 : 0)
      if (a.year - (lastHosted.get(h) ?? -99) < HOST_REST) score -= 20
      for (const t of [h, v]) {
        if (a.year - (lastPlayed.get(t) ?? -99) < PLAY_REST) score -= 10
        if (t === a.userTeamId) score += Math.min(3, (a.year - (lastPlayed.get(t) ?? a.since)) * 0.5)
      }
      if (!best || score > best.score) best = { g, score }
    }
    if (!best) return
    const home = best.g.homeTeamId as string
    const tempC = Math.max(-20, Math.min(4, Math.round((WINTER[a.cityOf(home)] ?? 0) + a.rng.normal(0, 3.5))))
    const roll = a.rng.next()
    out.push({
      year: a.year, gameId: best.g.id as string, homeId: home, awayId: best.g.awayTeamId as string, kind,
      venue: a.rng.next() < 0.5 ? 'ballpark' : 'stadium', tempC,
      sky: roll < 0.25 && tempC <= 1 ? 'snow' : roll < 0.6 ? 'cloud' : 'clear',
    })
  }

  // New Year's Day, or the day on either side of it.
  const newYear = `${a.year + 1}-01-01`
  const around = new Set([newYear, `${a.year + 1}-01-02`, `${a.year}-12-31`])
  pick(open.filter((g) => around.has(a.dateOf(g.day))), 'newYear', newYear)
  const wantsFebruary = a.rng.next() < FEBRUARY_CHANCE
  if (wantsFebruary) {
    pick(open.filter((g) => {
      const iso = a.dateOf(g.day)
      return iso.startsWith(`${a.year + 1}-02-`) && new Date(`${iso}T00:00:00Z`).getUTCDay() === 6
    }), 'february')
  }
  return out
}
