/**
 * World history view (World Renewal). A NEW view type, deliberately kept out of
 * the frozen views.ts: served by the additive `getWorldHistory` worker request.
 * Champions + awards per league, the Memorial Cup, and every international
 * tournament (medals, final, MVP, all-stars, leaders, your players on show).
 */
import type { Competition, IntlDecline, IntlEventKind, IntlEventRecord, IntlPlayerLine, IntlSquadEntry, WorldHistory, WorldRecordEntry, WorldSeasonRecord } from '@domain'

export interface WorldLeagueHistoryView {
  competitionId: string
  abbrev: string
  name: string
  nation: string
  trophy: string
  /** Newest first. */
  seasons: WorldSeasonRecord[]
  /** Clubs by titles won in this save, most first. */
  titles: Array<{ name: string; titles: number; lastYear: number }>
  records: { points?: WorldRecordEntry; goals?: WorldRecordEntry }
}

/** One player on a named national squad. */
export interface IntlSquadPlayerView {
  playerId: string
  name: string
  position: string
  /** Age at selection. */
  age: number
  /** Club abbreviation at selection ('' when unknown). */
  club: string
  isYours: boolean
  /** His tournament line, once the event is over. */
  line?: IntlPlayerLine
}

/** A nation's named squad. */
export interface IntlTeamView {
  nation: string
  /** Final placing (1 = gold) once the event is over. */
  place?: number
  players: IntlSquadPlayerView[]
  /** How many of the GM's players are on it. */
  yours: number
}

export interface IntlEventView extends Omit<IntlEventRecord, 'rosters' | 'lines' | 'squads'> {
  /** Your org's players at the tournament with their lines. */
  yours: IntlPlayerLine[]
  /** Nations in the field. */
  field: string[]
  /** The named squads, in final-standings order (recent events only — older
   *  records keep their rosters, the view drops them to stay light). */
  teams?: IntlTeamView[]
}

/** One line of the international calendar. */
export interface IntlCalendarRowView {
  kind: IntlEventKind
  /** "2026 U18 Worlds". */
  label: string
  selectionISO: string
  startISO: string
  endISO: string
  /** upcoming → squads named → in progress → final; off = its date passed
   *  without a field (a world too thin to ice one). */
  status: 'upcoming' | 'named' | 'live' | 'done' | 'off'
  /** "Sweden" once played. */
  gold?: string | null
  /** The NHL pauses for it. */
  nhlBreak: boolean
}

/** A tournament whose squads are named but whose result is not out yet. */
export interface IntlUpcomingView {
  kind: IntlEventKind
  label: string
  startISO: string
  endISO: string
  status: 'named' | 'live'
  teams: IntlTeamView[]
  declined: IntlDecline[]
}

export interface WorldHistoryView {
  year: number
  /** Leagues with at least one season on file, strongest-first order not
   *  implied (the World tab sorts by its own strength ranking). */
  leagues: WorldLeagueHistoryView[]
  memorialCup: WorldSeasonRecord[]
  /** The most recent season's champions across the world (for the headline strip). */
  latestChampions: WorldSeasonRecord[]
  /** Newest first. */
  international: IntlEventView[]
  /** This season's international calendar and next season's, in date order. */
  calendar?: IntlCalendarRowView[]
  /** Squads named for a tournament that has not finished. */
  upcoming?: IntlUpcomingView[]
}

/** Events that carry their squads in the view (the rest keep medals/leaders). */
const TEAMS_IN_VIEW = 18

type SquadInfo = (id: string) => { name: string; position: string; age: number; club: string } | null

/**
 * The Teams view for one tournament: each nation's squad, by the order given
 * (`order` = final standings, or the named field), each player with his age
 * and club at selection, flagged when he is yours, with his line if played.
 */
export function buildIntlTeams(args: {
  squads?: Array<[string, IntlSquadEntry[]]>
  rosters: Array<[string, string[]]>
  order: string[]
  lines?: IntlPlayerLine[]
  yourPlayerIds: Set<string>
  info?: SquadInfo
  withPlace: boolean
}): IntlTeamView[] {
  const lineOf = new Map((args.lines ?? []).map((l) => [l.playerId, l] as const))
  const squadOf = new Map(args.squads ?? [])
  const nations = args.rosters.map(([n]) => n)
  const rank = (n: string): number => {
    const i = args.order.indexOf(n)
    return i < 0 ? 999 : i
  }
  return [...nations].sort((a, b) => rank(a) - rank(b)).map((nation) => {
    const entries: IntlSquadEntry[] = squadOf.get(nation) ??
      (args.rosters.find(([n]) => n === nation)?.[1] ?? []).map((id): IntlSquadEntry => {
        const i = args.info?.(id)
        return [id, i?.name ?? id, i?.position ?? '?', i?.age ?? 0, i?.club ?? '']
      })
    const players = entries.map(([playerId, name, position, age, club]): IntlSquadPlayerView => {
      const line = lineOf.get(playerId)
      return { playerId, name, position, age, club, isYours: args.yourPlayerIds.has(playerId), ...(line ? { line } : {}) }
    })
    const place = args.order.indexOf(nation)
    return {
      nation,
      ...(args.withPlace && place >= 0 ? { place: place + 1 } : {}),
      players,
      yours: players.filter((p) => p.isYours).length,
    }
  })
}

export function buildWorldHistoryView(args: {
  history: WorldHistory
  competitions: Competition[]
  year: number
  yourPlayerIds: Set<string>
  calendar?: IntlCalendarRowView[]
  upcoming?: IntlUpcomingView[]
  /** Names/ages/clubs for records saved before squads were frozen. */
  info?: SquadInfo
}): WorldHistoryView {
  const { history } = args
  const leagues: WorldLeagueHistoryView[] = []
  for (const c of args.competitions) {
    const seasons = history.seasons.filter((s) => s.competitionId === c.id).sort((a, b) => b.year - a.year)
    if (seasons.length === 0) continue
    const tally = new Map<string, { titles: number; lastYear: number }>()
    for (const s of seasons) {
      if (!s.championName) continue
      const t = tally.get(s.championName) ?? { titles: 0, lastYear: s.year }
      t.titles++
      t.lastYear = Math.max(t.lastYear, s.year)
      tally.set(s.championName, t)
    }
    leagues.push({
      competitionId: c.id,
      abbrev: c.abbrev,
      name: c.name,
      nation: c.nation,
      trophy: seasons[0]!.trophy,
      seasons,
      titles: [...tally.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.titles - a.titles || b.lastYear - a.lastYear),
      records: history.records.find(([id]) => id === c.id)?.[1] ?? {},
    })
  }
  const memorialCup = history.seasons.filter((s) => s.competitionId === 'memorial-cup').sort((a, b) => b.year - a.year)
  const lastYear = history.seasons.reduce((m, s) => Math.max(m, s.year), -Infinity)
  const latestChampions = history.seasons.filter((s) => s.year === lastYear)
  // Newest first: by season, then by the order the season plays them.
  const order: IntlEventKind[] = ['worldJuniors', 'olympics', 'nationsCup', 'u18Worlds', 'worldChampionship', 'u18Summer']
  const international = [...history.international]
    .sort((a, b) => b.year - a.year || order.indexOf(b.kind) - order.indexOf(a.kind))
    .map((e, i): IntlEventView => {
      const { rosters, lines, squads, ...rest } = e
      const yours = (lines ?? [...e.leaders, ...e.allStars])
        .filter((l, j, arr) => args.yourPlayerIds.has(l.playerId) && arr.findIndex((x) => x.playerId === l.playerId) === j)
        .sort((a, b) => (b.g + b.a) - (a.g + a.a))
      const teams = i < TEAMS_IN_VIEW
        ? buildIntlTeams({ ...(squads ? { squads } : {}), rosters, order: e.standings, ...(lines ? { lines } : {}), yourPlayerIds: args.yourPlayerIds, ...(args.info ? { info: args.info } : {}), withPlace: true })
        : undefined
      return { ...rest, yours, field: rosters.map(([n]) => n), ...(teams ? { teams } : {}) }
    })
  return {
    year: args.year, leagues, memorialCup, latestChampions, international,
    ...(args.calendar ? { calendar: args.calendar } : {}),
    ...(args.upcoming ? { upcoming: args.upcoming } : {}),
  }
}
