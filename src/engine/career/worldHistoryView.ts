/**
 * World history view (World Renewal). A NEW view type, deliberately kept out of
 * the frozen views.ts: served by the additive `getWorldHistory` worker request.
 * Champions + awards per league, the Memorial Cup, and every international
 * tournament (medals, final, MVP, all-stars, leaders, your players on show).
 */
import type { Competition, IntlDecline, IntlEventKind, IntlEventRecord, IntlPlayerLine, IntlSquadEntry, WorldHistory, WorldRecordEntry, WorldSeasonRecord } from '@domain'
import { intlGroupTable, isMedalGame, nationCode, type IntlFixture, type IntlLive, type IntlStage } from '@engine/world/international'
import { colorHex, nationColors } from '@engine/world/nationColors'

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

export interface IntlEventView extends Omit<IntlEventRecord, 'rosters' | 'lines' | 'squads' | 'games'> {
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

/** One tournament game. */
export interface IntlFixtureView {
  id: number
  dateISO: string
  stage: IntlStage
  /** "A", "B", "C" (group stage only). */
  group?: string
  home: string
  away: string
  homeCode: string
  awayCode: string
  homeColor: string
  awayColor: string
  result?: {
    homeGoals: number
    awayGoals: number
    decidedBy: 'regulation' | 'overtime' | 'shootout'
    watched?: boolean
    /** "Name 2", "Name" — the goal scorers. */
    scorers: string[]
  }
  /** The final or the bronze game. */
  medal: boolean
  /** The GM's players on either roster. */
  yours: string[]
  /** It can be watched now (the tournament's next day, before the calendar's next step). */
  watchable: boolean
}

export interface IntlGroupRowView {
  nation: string
  code: string
  color: string
  gp: number; w: number; otw: number; otl: number; l: number
  gf: number; ga: number; pts: number
  /** The GM's players on this nation's roster. */
  yours: number
}

/** A tournament being played: groups, bracket, every game, the scoring race. */
export interface IntlLiveView {
  kind: IntlEventKind
  label: string
  startISO: string
  endISO: string
  groups: Array<{ name: string; rows: IntlGroupRowView[] }>
  /** Knockout rounds in playing order; a round not drawn yet has no games. */
  rounds: Array<{ stage: IntlStage; fixtures: IntlFixtureView[] }>
  /** Every drawn game, by day. */
  fixtures: IntlFixtureView[]
  /** The next day with games (null once all drawn games are played). */
  nextDayISO: string | null
  /** The next day's games can be played now (Watch / Sim the day). */
  nextDayPlayable: boolean
  /** Top scorers so far. */
  leaders: IntlPlayerLine[]
  /** The GM's players' lines so far. */
  yours: IntlPlayerLine[]
}

const KNOCKOUT: Record<IntlLive['format'], IntlStage[]> = {
  groupsToQuarters: ['qf', 'sf', 'bronze', 'final'],
  groupsToSemis: ['sf', 'bronze', 'final'],
  roundRobinFinal: ['bronze', 'final'],
  olympics: ['qual', 'qf', 'sf', 'bronze', 'final'],
}

/** The live tournament for the International page. */
export function buildIntlLiveView(args: {
  live: IntlLive
  label: string
  dateOf: (day: number) => string
  yourPlayerIds: Set<string>
  nameOf: (id: string) => string
  positionOf?: (id: string) => string
  playable: (day: number) => boolean
}): IntlLiveView {
  const { live } = args
  const rosterOf = new Map(live.squads.map((s) => [s.nation, s.roster] as const))
  const yoursOn = (nation: string): string[] => (rosterOf.get(nation) ?? []).filter((id) => args.yourPlayerIds.has(id))
  const nameOf = (id: string): string => args.nameOf(id)
  let next: number | null = null
  for (const f of live.fixtures) if (!f.result && (next === null || f.day < next)) next = f.day
  const fxView = (f: IntlFixture): IntlFixtureView => ({
    id: f.id,
    dateISO: args.dateOf(f.day),
    stage: f.stage,
    ...(f.group !== undefined ? { group: String.fromCharCode(65 + f.group) } : {}),
    home: f.home, away: f.away,
    homeCode: nationCode(f.home), awayCode: nationCode(f.away),
    homeColor: colorHex(nationColors(f.home).primary), awayColor: colorHex(nationColors(f.away).primary),
    ...(f.result ? {
      result: {
        homeGoals: f.result.homeGoals, awayGoals: f.result.awayGoals, decidedBy: f.result.decidedBy,
        ...(f.result.watched ? { watched: true } : {}),
        scorers: f.result.scorers.map(([, n, , g]) => (g > 1 ? `${n} ${g}` : n)),
      },
    } : {}),
    medal: isMedalGame(f),
    // A played game names the GM's men who dressed; an upcoming one, his men on the rosters.
    yours: (f.result?.box ? f.result.box.map(([id]) => id).filter((id) => args.yourPlayerIds.has(id)) : [...yoursOn(f.home), ...yoursOn(f.away)]).map(nameOf),
    watchable: !f.result && f.day === next && args.playable(f.day),
  })
  const fixtures = [...live.fixtures].sort((a, b) => a.day - b.day || a.id - b.id).map(fxView)
  const groups = live.groups.length > 1 || live.format !== 'roundRobinFinal'
    ? live.groups.map((_, i) => ({ name: String.fromCharCode(65 + i), rows: intlGroupTable(live, i) }))
    : [{ name: '', rows: intlGroupTable(live, 0) }]
  const pts = (l: IntlPlayerLine): number => l.g + l.a
  const leaders = live.lines.filter((l) => l.position !== 'G' && pts(l) > 0)
    .sort((a, b) => pts(b) - pts(a) || b.g - a.g || a.gp - b.gp || (a.playerId < b.playerId ? -1 : 1)).slice(0, 10)
  const stages = KNOCKOUT[live.format].filter((s) => s !== 'bronze' || live.kind !== 'nationsCup')
  return {
    kind: live.kind,
    label: args.label,
    startISO: args.dateOf(live.startDay),
    endISO: args.dateOf(live.finalDay),
    groups: groups.map((g) => ({
      name: g.name,
      rows: g.rows.map((r) => ({
        nation: r.nation, code: nationCode(r.nation), color: colorHex(nationColors(r.nation).primary),
        gp: r.gp, w: r.w, otw: r.otw, otl: r.otl, l: r.l, gf: r.gf, ga: r.ga, pts: r.pts,
        yours: yoursOn(r.nation).length,
      })),
    })),
    rounds: stages.map((stage) => ({ stage, fixtures: fixtures.filter((f) => f.stage === stage) })),
    fixtures,
    nextDayISO: next === null ? null : args.dateOf(next),
    nextDayPlayable: next !== null && args.playable(next),
    leaders: leaders.map((l) => ({ ...l })),
    yours: live.squads.flatMap((s) => s.roster.filter((id) => args.yourPlayerIds.has(id)).map((id): IntlPlayerLine => {
      const l = live.lines.find((x) => x.playerId === id)
      return l ? { ...l } : { playerId: id, name: nameOf(id), nation: s.nation, position: args.positionOf?.(id) ?? '', gp: 0, g: 0, a: 0 }
    })).sort((a, b) => pts(b) - pts(a) || b.gp - a.gp),
  }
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
  /** The tournament being played now, game by game. Additive. */
  live?: IntlLiveView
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
  live?: IntlLiveView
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
      const { rosters, lines, squads, games: _games, ...rest } = e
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
    ...(args.live ? { live: args.live } : {}),
  }
}
