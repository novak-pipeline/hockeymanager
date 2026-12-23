/**
 * NATIONAL-TEAM PAGE: one country's teams, results, medals and the GM's players
 * from there. Built from what the tournaments themselves left on file (named
 * squads, games, placings), so nothing on it is a hidden rating. A level that has
 * never named a squad in this career shows the likely one, listed by position and
 * name, never by who is best.
 *
 * PURE. Served by the additive `getNation` worker request.
 */
import type { IntlDecline, IntlEventKind, IntlEventRecord, IntlRecordGame } from '@domain'
import { isMedalGame, nationCode, recordGames, type IntlLive, type IntlStage } from '@engine/world/international'
import { colorHex, nationColors } from '@engine/world/nationColors'
import type { IntlCalendarRowView, IntlSquadPlayerView, IntlTeamView, IntlUpcomingView } from './worldHistoryView'

export type NationLevel = 'senior' | 'u20' | 'u18'
export const NATION_LEVELS: readonly NationLevel[] = ['senior', 'u20', 'u18']

export const levelOf = (k: IntlEventKind): NationLevel =>
  k === 'worldJuniors' ? 'u20' : k === 'u18Worlds' || k === 'u18Summer' ? 'u18' : 'senior'

/** The order one season plays its events in. */
const SEASON_ORDER: IntlEventKind[] = ['u18Summer', 'worldJuniors', 'olympics', 'nationsCup', 'u18Worlds', 'worldChampionship']

export type Medal = 'gold' | 'silver' | 'bronze'

export interface NationTeamView {
  level: NationLevel
  /** The event this squad was named for ("2027 World Juniors"); absent = projected, nothing named yet. */
  event?: string
  status: 'named' | 'live' | 'done' | 'projected'
  /** Where it finished (done only). */
  place?: number
  players: IntlSquadPlayerView[]
  declined: IntlDecline[]
}

/** One game from this nation's side. */
export interface NationGameView {
  stage: IntlStage
  opponent: string
  gf: number
  ga: number
  by?: 'ot' | 'so'
  medal: boolean
}

export interface NationResultView {
  key: string
  label: string
  level: NationLevel
  live?: true
  place?: number
  /** Nations in the field. */
  field: number
  medal?: Medal
  /** In playing order. Empty for a tournament saved before games were kept. */
  games: NationGameView[]
  /** Its leading scorer there. */
  scorer?: { playerId: string; name: string; g: number; a: number; gp: number }
}

/** One of the GM's players from this country. */
export interface NationOursView {
  playerId: string
  name: string
  position: string
  age: number
  club: string
  /** Tournaments played for this country in this career. */
  events: number
  /** The last one, or the one he is named for. */
  last?: string
}

export interface NationPageView {
  nation: string
  code: string
  color: string
  capital: string
  continent: string
  /** Place among the hockey nations by depth of players; absent for a country too thin to rank. */
  rank?: number
  ranked: number
  playerCount: number
  medals: Array<{ level: NationLevel } & Record<Medal, number>>
  teams: NationTeamView[]
  /** Newest first; the live one on top. */
  results: NationResultView[]
  next: IntlCalendarRowView[]
  ours: NationOursView[]
}

const medalOf = (e: Pick<IntlEventRecord, Medal>, nation: string): Medal | undefined =>
  e.gold === nation ? 'gold' : e.silver === nation ? 'silver' : e.bronze === nation ? 'bronze' : undefined

function gamesOf(nation: string, games: readonly IntlRecordGame[]): NationGameView[] {
  return games.filter((g) => g.home === nation || g.away === nation).map((g) => {
    const home = g.home === nation
    return {
      stage: g.stage as IntlStage, opponent: home ? g.away : g.home,
      gf: home ? g.hg : g.ag, ga: home ? g.ag : g.hg,
      ...(g.by ? { by: g.by } : {}), medal: isMedalGame({ stage: g.stage as IntlStage }),
    }
  })
}

const best = (nation: string, lines: IntlEventRecord['lines']): NationResultView['scorer'] | undefined => {
  const l = (lines ?? []).filter((x) => x.nation === nation && x.position !== 'G' && x.g + x.a > 0)
    .sort((a, b) => (b.g + b.a) - (a.g + a.a) || b.g - a.g || (a.playerId < b.playerId ? -1 : 1))[0]
  return l && { playerId: l.playerId, name: l.name, g: l.g, a: l.a, gp: l.gp }
}

export function buildNationPage(a: {
  nation: string
  international: readonly IntlEventRecord[]
  live: (IntlLive & { eventLabel: string }) | null
  /** Squads named for an event still to finish. */
  upcoming: readonly IntlUpcomingView[]
  calendar: readonly IntlCalendarRowView[]
  /** The named squad from a finished tournament. */
  squadOf: (e: IntlEventRecord) => IntlTeamView | undefined
  /** Who the federation would likely name today. */
  projected: (level: NationLevel) => IntlSquadPlayerView[]
  /** The GM's players with this nationality. */
  ours: ReadonlyArray<Omit<NationOursView, 'events' | 'last'>>
  capital: string
  continent: string
  rank?: number
  ranked: number
  playerCount: number
}): NationPageView {
  const { nation } = a
  const past = a.international.filter((e) => e.rosters.some(([n]) => n === nation) || e.standings.includes(nation))
    .sort((x, y) => y.year - x.year || SEASON_ORDER.indexOf(y.kind) - SEASON_ORDER.indexOf(x.kind))
  const label = (e: IntlEventRecord): string => `${e.year + 1} ${e.name}`

  const teams = NATION_LEVELS.map((level): NationTeamView => {
    const up = a.upcoming.find((u) => levelOf(u.kind) === level && u.teams.some((t) => t.nation === nation))
    if (up) {
      return {
        level, event: up.label, status: up.status, players: up.teams.find((t) => t.nation === nation)!.players,
        declined: up.declined.filter((d) => d.nation === nation),
      }
    }
    for (const e of past) {
      if (levelOf(e.kind) !== level) continue
      const t = a.squadOf(e)
      if (!t || t.players.length === 0) continue
      return {
        level, event: label(e), status: 'done', ...(t.place !== undefined ? { place: t.place } : {}),
        players: t.players, declined: (e.declined ?? []).filter((d) => d.nation === nation),
      }
    }
    const order = (p: string): number => (p === 'G' ? 0 : p === 'D' ? 1 : 2)
    return {
      level, status: 'projected', declined: [],
      players: [...a.projected(level)].sort((x, y) => order(x.position) - order(y.position) || x.name.localeCompare(y.name)),
    }
  })

  const results = past.map((e): NationResultView => {
    const place = e.standings.indexOf(nation) + 1
    const medal = medalOf(e, nation)
    const scorer = best(nation, e.lines)
    return {
      key: `${e.kind}-${e.year}`, label: label(e), level: levelOf(e.kind), field: e.rosters.length || e.standings.length,
      ...(place > 0 ? { place } : {}), ...(medal ? { medal } : {}),
      games: gamesOf(nation, e.games ?? []), ...(scorer ? { scorer } : {}),
    }
  })
  const L = a.live
  if (L && L.squads.some((s) => s.nation === nation)) {
    const scorer = best(nation, L.lines)
    results.unshift({
      key: `live-${L.kind}-${L.year}`, label: L.eventLabel, level: levelOf(L.kind), live: true, field: L.squads.length,
      games: gamesOf(nation, recordGames(L)), ...(scorer ? { scorer } : {}),
    })
  }

  const medals = NATION_LEVELS.map((level) => {
    const at = past.filter((e) => levelOf(e.kind) === level).map((e) => medalOf(e, nation))
    const n = (m: Medal): number => at.filter((x) => x === m).length
    return { level, gold: n('gold'), silver: n('silver'), bronze: n('bronze') }
  })

  const ours = a.ours.map((p): NationOursView => {
    const played = past.filter((e) => e.rosters.some(([n, ids]) => n === nation && ids.includes(p.playerId)))
    const now = a.upcoming.find((u) => u.teams.some((t) => t.nation === nation && t.players.some((x) => x.playerId === p.playerId)))
    const last = now?.label ?? (played[0] ? label(played[0]) : undefined)
    return { ...p, events: played.length, ...(last ? { last } : {}) }
  }).sort((x, y) => y.events - x.events || Number(!!y.last) - Number(!!x.last) || x.name.localeCompare(y.name))

  return {
    nation, code: nationCode(nation), color: colorHex(nationColors(nation).primary),
    capital: a.capital, continent: a.continent, ...(a.rank !== undefined ? { rank: a.rank } : {}), ranked: a.ranked, playerCount: a.playerCount,
    medals, teams, results, ours,
    next: a.calendar.filter((c) => c.status === 'named' || c.status === 'live' || c.status === 'upcoming').slice(0, 3),
  }
}
