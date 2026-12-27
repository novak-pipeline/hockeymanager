/**
 * INTERNATIONAL HOCKEY — the World Juniors and best-on-best.
 *
 * The existing International tab only PROJECTED a World Juniors ("if it were
 * held now"). This plays the tournaments for real, with real rosters from every
 * club in every league, through the same quick-sim the world leagues use:
 *
 *  - WORLD JUNIORS (U20, Dec 26 – Jan 5): 10 nations, two groups of five
 *    (serpentine-seeded), round robin, the top four of each group to the
 *    quarter-finals, then semis, bronze and gold. The IIHF's real format.
 *  - WINTER OLYMPICS (every four years, NHL participation, mid-February): 12
 *    nations, three groups of four; group ranking 1–12, the top four bye to the
 *    quarter-finals and 5–12 play a qualification round; then semis, bronze,
 *    gold. The 2026 Milan format.
 *  - NATIONS CUP (the mid-cycle best-on-best, modelled on the Feb-2025 four-
 *    nation event): the top four nations, a round robin, then a final.
 *
 * Output per tournament: medal table, final standings, per-player tournament
 * lines (for the all-star team, top scorer, best goalie, MVP and the honours
 * archive), and injuries suffered. Pure given inputs + seeds.
 */
import type { IntlDecline, IntlEventKind, IntlEventRecord, IntlPlayerLine, IntlRecordGame, Player, PlayerId, Team, TeamId, TeamTactics } from '@domain'
import { asPlayerId, asTeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { repairLines } from '@engine/league/lineup'
import { quickSimGame } from '@engine/quick/quickSim'
import { rollInjuries } from '@engine/league/condition'
import { selectNationalTeam } from '@engine/league/nationalTeam'
import { Rng, deriveSeed } from '@engine/shared/rng'
import type { GameOutcome } from '@engine/shared/outcome'
import type { GameRules } from '@engine/shared/rules'
import { nationColors } from './nationColors'

export const INTL_NAMES: Record<IntlEventKind, string> = {
  worldJuniors: 'World Juniors',
  olympics: 'Winter Olympics',
  nationsCup: 'Nations Cup',
  u18Worlds: 'U18 Worlds',
  worldChampionship: 'World Championship',
  u18Summer: 'Summer U18 Cup',
}

/** Three-letter code for a nation's jersey/abbreviation. */
export function nationCode(n: string): string {
  const M: Record<string, string> = {
    'Canada': 'CAN', 'United States': 'USA', 'USA': 'USA', 'Sweden': 'SWE', 'Finland': 'FIN', 'Russia': 'RUS',
    'Czechia': 'CZE', 'Czech Republic': 'CZE', 'Slovakia': 'SVK', 'Switzerland': 'SUI', 'Germany': 'GER',
    'Latvia': 'LAT', 'Denmark': 'DEN', 'Norway': 'NOR', 'Austria': 'AUT', 'Belarus': 'BLR', 'Kazakhstan': 'KAZ',
    'France': 'FRA', 'Slovenia': 'SLO', 'Italy': 'ITA', 'Hungary': 'HUN', 'Poland': 'POL', 'Great Britain': 'GBR',
    'Ukraine': 'UKR',
  }
  return M[n] ?? n.slice(0, 3).toUpperCase()
}

/** Season years with each senior best-on-best event (Feb of year+1). Olympics
 *  in 2026, 2030, …; the Nations Cup at the mid-point (2028, 2032, …). */
export function seniorEventFor(seasonYear: number): 'olympics' | 'nationsCup' | null {
  const m = ((seasonYear % 4) + 4) % 4
  if (m === 1) return 'olympics'
  if (m === 3) return 'nationsCup'
  return null
}

/** Calendar anchor (match-day index from Oct 1) for each event. */
export const WJC_DAY = 87 // Dec 26
export const SENIOR_EVENT_DAY = 131 // ~Feb 8
/** Length of the NHL pause for each senior event, in days. */
export const SENIOR_BREAK_DAYS: Record<'olympics' | 'nationsCup', number> = { olympics: 17, nationsCup: 10 }

/* ───────────────────────── squads ───────────────────────── */

interface Squad {
  nation: string
  strength: number
  team: Team
}

function nationalTeam(nation: string, roster: Player[], players: Map<PlayerId, Player>, tactics: TeamTactics, tag: string): Team {
  const team: Team = {
    id: asTeamId(`nat-${tag}-${nationCode(nation)}`),
    name: nation,
    abbreviation: nationCode(nation),
    city: nation,
    colors: nationColors(nation),
    conferenceId: 'intl',
    divisionId: 'intl',
    roster: roster.map((p) => p.id),
    lines: { forwards: [], defensePairs: [], goalies: [asPlayerId(''), asPlayerId('')], powerPlayUnits: [], penaltyKillUnits: [] },
    tactics: structuredClone(tactics),
    finances: { budget: 0, salaryCap: 0, capUsed: 0, revenue: 0 },
    staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
  }
  // His national team: the tournament duty that keeps him from his club is this.
  repairLines(team, players, (p) => p.injuryStatus === null)
  return team
}

/** The nationality string, normalised the way squads are keyed. */
export function nationKey(p: Pick<Player, 'nationality'>): string | null {
  let nat = (p.nationality ?? '').trim()
  if (!nat || nat === '[None]') return null
  if (nat === 'USA') nat = 'United States'
  if (nat === 'Czech Republic') nat = 'Czechia'
  return nat
}

/** Squad size per position group (forwards / defence / goalies). */
export interface SquadQuotas { forwards: number; defensemen: number; goalies: number }
const DEFAULT_QUOTAS: SquadQuotas = { forwards: 14, defensemen: 8, goalies: 3 }

function squadStrength(roster: Player[]): number {
  const skaters = roster.filter((p) => p.position !== 'G').map((p) => ratedOverall(p)).sort((a, b) => b - a)
  const gs = roster.filter((p) => p.position === 'G').map((p) => ratedOverall(p))
  const goalie = gs.length > 0 ? Math.max(...gs) : 0
  if (skaters.length === 0) return goalie * 0.2
  return skaters.slice(0, 18).reduce((s, v) => s + v, 0) / Math.min(18, skaters.length) * 0.8 + goalie * 0.2
}

export type DeclineReason = IntlDecline['reason']

/**
 * Select every contending nation's squad. `pool` = eligible players (already
 * age-filtered for the youth events). Nations need a full squad (at least
 * `minPlayers`, 20 by default, with 2 goalies) to enter. Returns the field,
 * strongest first.
 *
 * `decide` (World Championship): each player picked is ASKED; a non-null answer
 * is a decline with that reason, recorded in `declined`, and the next man down
 * the depth chart is asked instead, until every place is filled by a yes.
 */
export function selectSquads(args: {
  pool: Iterable<Player>
  players: Map<PlayerId, Player>
  fieldSize: number
  tactics: TeamTactics
  tag: string
  quotas?: SquadQuotas
  minPlayers?: number
  decide?: (p: Player) => DeclineReason | null
  declined?: Array<{ player: Player; nation: string; reason: DeclineReason }>
}): Squad[] {
  const quotas = args.quotas ?? DEFAULT_QUOTAS
  const minPlayers = args.minPlayers ?? 20
  const byNation = new Map<string, Player[]>()
  for (const p of args.pool) {
    const nat = nationKey(p)
    if (!nat) continue
    const list = byNation.get(nat) ?? []
    list.push(p)
    byNation.set(nat, list)
  }
  const squads: Squad[] = []
  const declined: Array<{ player: Player; nation: string; reason: DeclineReason; strength: number }> = []
  for (const [nation, list] of byNation) {
    let picks = selectNationalTeam(list, quotas)
    const no: Array<{ player: Player; reason: DeclineReason }> = []
    if (args.decide) {
      const asked = new Set<string>()
      for (let round = 0; round < 12; round++) {
        let changed = false
        for (const pk of picks) {
          const id = pk.player.id as string
          if (asked.has(id)) continue
          asked.add(id)
          const reason = args.decide(pk.player)
          if (reason) { no.push({ player: pk.player, reason }); changed = true }
        }
        if (!changed) break
        const out = new Set(no.map((d) => d.player.id as string))
        picks = selectNationalTeam(list.filter((p) => !out.has(p.id as string)), quotas)
      }
    }
    const gs = picks.filter((pk) => pk.slot === 'G').length
    if (picks.length < minPlayers || gs < 2) continue
    const roster = picks.map((pk) => pk.player)
    const strength = squadStrength(roster)
    squads.push({ nation, strength, team: nationalTeam(nation, roster, args.players, args.tactics, args.tag) })
    for (const d of no) declined.push({ ...d, nation, strength })
  }
  squads.sort((a, b) => b.strength - a.strength || (a.nation < b.nation ? -1 : 1))
  const field = squads.slice(0, args.fieldSize)
  // Only a nation that travels has turned anyone down.
  if (args.declined) {
    const going = new Set(field.map((s) => s.nation))
    for (const d of declined) if (going.has(d.nation)) args.declined.push({ player: d.player, nation: d.nation, reason: d.reason })
  }
  return field
}

/**
 * Rebuild the field from squads named days earlier. A named player hurt (or
 * gone, or kept by his club) in the meantime is replaced from `pool` — the best healthy man at his
 * position who was not named; squads are re-ranked by strength.
 */
export function squadsFromRosters(args: {
  rosters: Array<[string, string[]]>
  pool: Iterable<Player>
  players: Map<PlayerId, Player>
  tactics: TeamTactics
  tag: string
  /** Named men their clubs would not release (the World Juniors): replaced like the hurt. */
  withheld?: ReadonlySet<string>
}): { squads: Squad[]; replaced: Array<{ out: Player; in: Player; nation: string }> } {
  const grp = (p: Player): 'F' | 'D' | 'G' => (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F')
  const named = new Set(args.rosters.flatMap(([, ids]) => ids))
  const spare = new Map<string, Player[]>()
  for (const p of args.pool) {
    const nat = nationKey(p)
    if (!nat || named.has(p.id as string) || p.injuryStatus !== null) continue
    const l = spare.get(nat) ?? []
    l.push(p)
    spare.set(nat, l)
  }
  for (const l of spare.values()) l.sort((a, b) => ratedOverall(b) - ratedOverall(a))
  const replaced: Array<{ out: Player; in: Player; nation: string }> = []
  const squads: Squad[] = []
  for (const [nation, ids] of args.rosters) {
    const roster: Player[] = []
    for (const id of ids) {
      const p = args.players.get(id as PlayerId)
      if (p && p.injuryStatus === null && p.retiredYear === undefined && !args.withheld?.has(id)) { roster.push(p); continue }
      if (!p) continue
      const bench = spare.get(nation) ?? []
      const i = bench.findIndex((x) => grp(x) === grp(p))
      if (i >= 0) {
        const sub = bench.splice(i, 1)[0]!
        roster.push(sub)
        replaced.push({ out: p, in: sub, nation })
      }
    }
    if (roster.length < 18 || roster.filter((p) => p.position === 'G').length < 1) continue
    squads.push({ nation, strength: squadStrength(roster), team: nationalTeam(nation, roster, args.players, args.tactics, args.tag) })
  }
  squads.sort((a, b) => b.strength - a.strength || (a.nation < b.nation ? -1 : 1))
  return { squads, replaced }
}

/** FNV-1a: a stable per-player seed for the invitation answer. */
function hashId(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/**
 * Does he accept a World Championship invitation? Real reasons, read off the
 * player as he is: still hurt, run down after a long season, a veteran picking
 * his summers, a contract year he will not risk, or a plain no. Deterministic
 * from the seed and his id; null = he is coming.
 */
export function worldChampionshipAnswer(p: Player, ctx: { seed: number; contractYear: boolean; nhl: boolean }): DeclineReason | null {
  if (p.injuryStatus !== null) return 'injury'
  // A European pro in his domestic league almost always goes; an NHL player
  // after an 82-game season is a harder sell.
  let chance = ctx.nhl ? 0.07 : 0.02
  let reason: DeclineReason = 'personal'
  let top = 0
  const weigh = (w: number, r: DeclineReason): void => {
    chance += w
    if (w > top) { top = w; reason = r }
  }
  if (p.fatigue >= 55) weigh(0.1 + (p.fatigue - 55) / 200, 'fatigue')
  if (p.age >= 34) weigh(0.35, 'veteran')
  else if (p.age >= 31) weigh(ctx.nhl ? 0.12 : 0.05, 'veteran')
  if (ctx.contractYear && ctx.nhl) weigh(0.15, 'contract')
  // Pride in the shirt: a professional, driven player says yes more often.
  const pers = p.personality
  if (pers) chance -= ((pers.professionalism - 10) + (pers.ambition - 10)) * 0.006
  chance = Math.max(0.02, Math.min(0.8, chance))
  const roll = new Rng(deriveSeed(ctx.seed, hashId(p.id as string))).next()
  return roll < chance ? reason : null
}

/* ───────────────────────── live tournaments ─────────────────────────
 *
 * A tournament is a set of real fixtures, each on its own day of the event's
 * window. The group stage is scheduled the day it opens; every knockout round
 * is drawn when the round before it is over. Each fixture is played by an
 * engine: the quick sim unless the GM watches it, in which case the watch
 * engine plays it live and its outcome is recorded here exactly the same way.
 * Overtime is the IIHF's: 5 minutes of 3-on-3 and a shootout in the group, 10
 * minutes and a shootout in a knockout game, 20-minute 3-on-3 periods until
 * someone scores in the final. JSON-safe state, pure functions.
 */

export type IntlStage = 'group' | 'qual' | 'qf' | 'sf' | 'bronze' | 'final'
export type IntlFormat = 'groupsToQuarters' | 'groupsToSemis' | 'roundRobinFinal' | 'olympics'

export interface IntlFixtureResult {
  homeGoals: number
  awayGoals: number
  decidedBy: 'regulation' | 'overtime' | 'shootout'
  /** The GM watched it live. */
  watched?: boolean
  /** Goal scorers: [playerId, name, nation, goals]. */
  scorers: Array<[string, string, string, number]>
  /** Everyone who dressed: [playerId, goals, assists, saves, shots against]. */
  box?: Array<[string, number, number, number, number]>
}

export interface IntlFixture {
  id: number
  /** Match day (from Oct 1) it is played on. */
  day: number
  stage: IntlStage
  /** Group index (group stage only). */
  group?: number
  home: string
  away: string
  result?: IntlFixtureResult
}

export interface IntlLiveSquad { nation: string; roster: string[]; strength: number }

export interface IntlLive {
  kind: IntlEventKind
  year: number
  seed: number
  tag: string
  startDay: number
  finalDay: number
  format: IntlFormat
  /** Strongest first (the seeding). */
  squads: IntlLiveSquad[]
  groups: string[][]
  fixtures: IntlFixture[]
  lines: IntlPlayerLine[]
  injured: Array<{ playerId: string; nation: string; games: number }>
}

const FIELD_MAX: Record<IntlEventKind, number> = { worldJuniors: 10, worldChampionship: 16, u18Worlds: 10, u18Summer: 8, olympics: 12, nationsCup: 4 }

function formatFor(kind: IntlEventKind, n: number): IntlFormat | null {
  if (kind === 'nationsCup') return n >= 4 ? 'roundRobinFinal' : null
  if (kind === 'olympics') return n >= 8 ? 'olympics' : null
  if (kind === 'worldJuniors' || kind === 'worldChampionship') return n >= 8 ? 'groupsToQuarters' : null
  if (n >= 8) return kind === 'u18Summer' ? 'groupsToSemis' : 'groupsToQuarters'
  return n >= 4 ? 'roundRobinFinal' : null
}

/** Round-robin rounds (circle method; an odd group gets a bye each round). */
function roundRobinRounds(nations: string[]): Array<Array<[string, string]>> {
  const list: Array<string | null> = [...nations]
  if (list.length % 2 === 1) list.push(null)
  const n = list.length
  const rounds: Array<Array<[string, string]>> = []
  for (let r = 0; r < n - 1; r++) {
    const games: Array<[string, string]> = []
    for (let i = 0; i < n / 2; i++) {
      const a = list[i]
      const b = list[n - 1 - i]
      if (a && b) games.push(r % 2 === 0 ? [a, b] : [b, a])
    }
    rounds.push(games)
    list.splice(1, 0, list.pop()!)
  }
  return rounds
}

/** The day each knockout stage is played on, for this event's window. */
export function intlStageDays(live: Pick<IntlLive, 'startDay' | 'finalDay'>): Record<Exclude<IntlStage, 'group'>, number> {
  const L = live.finalDay - live.startDay
  const f = live.finalDay
  return { final: f, bronze: f, sf: f - (L >= 8 ? 2 : 1), qf: f - (L >= 8 ? 4 : 2), qual: f - 6 }
}

function firstKnockoutDay(live: Pick<IntlLive, 'startDay' | 'finalDay' | 'format'>): number {
  const d = intlStageDays(live)
  switch (live.format) {
    case 'groupsToQuarters': return d.qf
    case 'groupsToSemis': return d.sf
    case 'olympics': return d.qual
    default: return d.final
  }
}

/**
 * Open a tournament: seed the field into groups and schedule the group stage
 * over the days before the first knockout round. Null when the field is too
 * thin for the event's format.
 */
export function createIntlLive(args: {
  kind: IntlEventKind
  year: number
  seed: number
  tag: string
  squads: Squad[]
  startDay: number
  finalDay: number
}): IntlLive | null {
  const field = args.squads.slice(0, args.kind === 'u18Worlds' || args.kind === 'u18Summer'
    ? (args.squads.length >= 8 ? FIELD_MAX[args.kind] : 7)
    : FIELD_MAX[args.kind])
  const format = formatFor(args.kind, field.length)
  if (!format) return null
  const names = field.map((s) => s.nation)
  let groups: string[][]
  if (format === 'roundRobinFinal') groups = [names]
  else if (format === 'olympics') {
    const nGroups = names.length >= 12 ? 3 : 2
    groups = Array.from({ length: nGroups }, () => [])
    names.forEach((s, i) => {
      const row = Math.floor(i / nGroups)
      const col = row % 2 === 0 ? i % nGroups : nGroups - 1 - (i % nGroups)
      groups[col]!.push(s)
    })
  } else {
    const A: string[] = []; const B: string[] = []
    names.forEach((s, i) => ((i % 4 === 0 || i % 4 === 3) ? A : B).push(s))
    groups = [A, B]
  }
  const live: IntlLive = {
    kind: args.kind, year: args.year, seed: args.seed, tag: args.tag,
    startDay: args.startDay, finalDay: Math.max(args.finalDay, args.startDay + 2), format,
    squads: field.map((s) => ({ nation: s.nation, roster: s.team.roster.map((id) => id as string), strength: s.strength })),
    groups, fixtures: [], lines: [], injured: [],
  }
  const perGroup = groups.map(roundRobinRounds)
  const rounds = Math.max(...perGroup.map((r) => r.length))
  const window = Math.max(1, firstKnockoutDay(live) - live.startDay)
  for (let r = 0; r < rounds; r++) {
    const day = live.startDay + Math.floor((r * window) / rounds)
    perGroup.forEach((gr, gi) => {
      for (const [home, away] of gr[r] ?? []) live.fixtures.push({ id: live.fixtures.length, day, stage: 'group', group: gi, home, away })
    })
  }
  return live
}

/** The rules a fixture is played to: IIHF overtime by stage (shared/rules.ts). */
export function intlFixtureRules(fx: Pick<IntlFixture, 'stage'>): GameRules {
  return fx.stage === 'group' ? 'regularSeason' : fx.stage === 'final' ? 'iihfFinal' : 'iihfKnockout'
}

/** The engine seed for one fixture (stable for the save). */
export function intlFixtureSeed(live: IntlLive, fx: IntlFixture): number {
  return deriveSeed(live.seed, 0xf1, fx.id)
}

/** A medal game (the final or the bronze game). */
export function isMedalGame(fx: Pick<IntlFixture, 'stage'>): boolean {
  return fx.stage === 'final' || fx.stage === 'bronze'
}

/** Build one nation's team for a fixture from its named roster. */
export function intlTeam(live: IntlLive, nation: string, players: Map<PlayerId, Player>, tactics: TeamTactics): Team {
  const sq = live.squads.find((s) => s.nation === nation)
  const roster = (sq?.roster ?? []).map((id) => players.get(id as PlayerId)).filter((p): p is Player => !!p)
  return nationalTeam(nation, roster, players, tactics, live.tag)
}

/** Unplayed fixtures dated on or before `day`, in playing order. */
export function intlFixturesDue(live: IntlLive, day: number): IntlFixture[] {
  return live.fixtures.filter((f) => !f.result && f.day <= day).sort((a, b) => a.day - b.day || a.id - b.id)
}

/** The next day with an unplayed fixture (null when every drawn game is played). */
export function intlNextDay(live: IntlLive): number | null {
  let d: number | null = null
  for (const f of live.fixtures) if (!f.result && (d === null || f.day < d)) d = f.day
  return d
}

export function intlLiveComplete(live: IntlLive): boolean {
  return live.fixtures.some((f) => f.stage === 'final' && !!f.result) && live.fixtures.every((f) => !!f.result)
}

/** Has this stage been drawn and fully played? */
export function intlStageDone(live: IntlLive, stage: IntlStage): boolean {
  const fx = live.fixtures.filter((f) => f.stage === stage)
  return fx.length > 0 && fx.every((f) => !!f.result)
}

export interface IntlTableRow {
  nation: string
  gp: number; w: number; otw: number; otl: number; l: number
  gf: number; ga: number; pts: number
  strength: number
}

/** A group's table as it stands (IIHF points: 3 regulation win, 2 OT/SO win, 1 OT/SO loss). */
export function intlGroupTable(live: IntlLive, group: number): IntlTableRow[] {
  const strength = new Map(live.squads.map((s) => [s.nation, s.strength] as const))
  const rows = new Map((live.groups[group] ?? []).map((n) => [n, { nation: n, gp: 0, w: 0, otw: 0, otl: 0, l: 0, gf: 0, ga: 0, pts: 0, strength: strength.get(n) ?? 0 }]))
  for (const f of live.fixtures) {
    if (f.stage !== 'group' || f.group !== group || !f.result) continue
    const h = rows.get(f.home); const a = rows.get(f.away)
    if (!h || !a) continue
    const r = f.result
    const ot = r.decidedBy !== 'regulation'
    h.gp++; a.gp++
    h.gf += r.homeGoals; h.ga += r.awayGoals
    a.gf += r.awayGoals; a.ga += r.homeGoals
    const [w, l] = r.homeGoals > r.awayGoals ? [h, a] : [a, h]
    if (ot) { w.otw++; w.pts += 2; l.otl++; l.pts += 1 } else { w.w++; w.pts += 3; l.l++ }
  }
  return [...rows.values()].sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || b.strength - a.strength || (a.nation < b.nation ? -1 : 1))
}

function winnerOf(f: IntlFixture): string { return f.result!.homeGoals > f.result!.awayGoals ? f.home : f.away }
function loserOf(f: IntlFixture): string { return f.result!.homeGoals > f.result!.awayGoals ? f.away : f.home }
function stageFx(live: IntlLive, stage: IntlStage): IntlFixture[] { return live.fixtures.filter((f) => f.stage === stage).sort((a, b) => a.id - b.id) }

/** Olympic seeding after the group stage: group position, then points, GD, GF. */
function olympicSeeds(live: IntlLive): string[] {
  const tables = live.groups.map((_, i) => intlGroupTable(live, i))
  const ranked: IntlTableRow[] = []
  for (let pos = 0; pos < 4; pos++) {
    ranked.push(...tables.map((t) => t[pos]).filter((r): r is IntlTableRow => !!r)
      .sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf))
  }
  return ranked.map((r) => r.nation)
}

function addFx(live: IntlLive, stage: IntlStage, pairs: Array<[string, string]>): void {
  const day = intlStageDays(live)[stage as Exclude<IntlStage, 'group'>]
  for (const [home, away] of pairs) live.fixtures.push({ id: live.fixtures.length, day, stage, home, away })
}

/** Draw the next knockout round once the round before it is over. */
function drawNext(live: IntlLive): void {
  const has = (s: IntlStage): boolean => live.fixtures.some((f) => f.stage === s)
  const done = (s: IntlStage): boolean => intlStageDone(live, s)
  const medals = (sf: IntlFixture[]): void => {
    addFx(live, 'bronze', [[loserOf(sf[0]!), loserOf(sf[1]!)]])
    addFx(live, 'final', [[winnerOf(sf[0]!), winnerOf(sf[1]!)]])
  }
  if (!done('group')) return
  switch (live.format) {
    case 'roundRobinFinal': {
      if (has('final')) return
      const t = intlGroupTable(live, 0).map((r) => r.nation)
      if (t.length >= 4 && live.kind !== 'nationsCup') addFx(live, 'bronze', [[t[2]!, t[3]!]])
      addFx(live, 'final', [[t[0]!, t[1]!]])
      return
    }
    case 'groupsToSemis': {
      if (!has('sf')) {
        const a = intlGroupTable(live, 0).map((r) => r.nation)
        const b = intlGroupTable(live, 1).map((r) => r.nation)
        addFx(live, 'sf', [[a[0]!, b[1]!], [b[0]!, a[1]!]])
      } else if (done('sf') && !has('final')) medals(stageFx(live, 'sf'))
      return
    }
    case 'groupsToQuarters': {
      if (!has('qf')) {
        const a = intlGroupTable(live, 0).map((r) => r.nation)
        const b = intlGroupTable(live, 1).map((r) => r.nation)
        addFx(live, 'qf', [[a[0]!, b[3]!], [b[1]!, a[2]!], [b[0]!, a[3]!], [a[1]!, b[2]!]])
      } else if (done('qf') && !has('sf')) {
        const q = stageFx(live, 'qf')
        addFx(live, 'sf', [[winnerOf(q[0]!), winnerOf(q[1]!)], [winnerOf(q[2]!), winnerOf(q[3]!)]])
      } else if (done('sf') && !has('final')) medals(stageFx(live, 'sf'))
      return
    }
    case 'olympics': {
      const seeds = olympicSeeds(live)
      if (!has('qual')) {
        const qual = seeds.slice(4)
        const pairs: Array<[string, string]> = []
        for (let i = 0; i < Math.floor(qual.length / 2); i++) pairs.push([qual[i]!, qual[qual.length - 1 - i]!])
        addFx(live, 'qual', pairs)
      } else if (done('qual') && !has('qf')) {
        const winners = stageFx(live, 'qual').map(winnerOf)
        const opp = [...winners].sort((a, b) => seeds.indexOf(b) - seeds.indexOf(a)) // the weakest winner meets #1
        addFx(live, 'qf', seeds.slice(0, 4).map((s, i): [string, string] => [s, opp[i] ?? seeds[4 + i]!]))
      } else if (done('qf') && !has('sf')) {
        const q = stageFx(live, 'qf')
        addFx(live, 'sf', [[winnerOf(q[0]!), winnerOf(q[3]!)], [winnerOf(q[1]!), winnerOf(q[2]!)]])
      } else if (done('sf') && !has('final')) medals(stageFx(live, 'sf'))
      return
    }
  }
}

/**
 * Record a played fixture (quick-simmed or watched): the score, every
 * player's tournament line, the injuries, and the next round drawn when this
 * one completes it.
 */
export function recordIntlFixture(live: IntlLive, fxId: number, res: Pick<GameOutcome, 'homeGoals' | 'awayGoals' | 'decidedBy' | 'playerStats'>, players: Map<PlayerId, Player>, watched = false): IntlFixture {
  const fx = live.fixtures[fxId]
  if (!fx) throw new Error(`recordIntlFixture: no fixture ${fxId}`)
  if (fx.result) return fx
  const nationOf = new Map<string, string>()
  for (const s of live.squads) for (const id of s.roster) nationOf.set(id, s.nation)
  const lineOf = new Map(live.lines.map((l) => [l.playerId, l] as const))
  const scorers: Array<[string, string, string, number]> = []
  const box: Array<[string, number, number, number, number]> = []
  for (const [pid, s] of res.playerStats) {
    if (s.toi <= 0) continue
    const p = players.get(pid)
    if (!p) continue
    const key = pid as string
    box.push([key, s.goals, s.assists, p.position === 'G' ? s.saves : 0, p.position === 'G' ? s.shotsAgainst : 0])
    let line = lineOf.get(key)
    if (!line) {
      line = { playerId: key, name: p.name, nation: nationOf.get(key) ?? '', position: p.position, gp: 0, g: 0, a: 0 }
      if (p.position === 'G') { line.sv = 0; line.sa = 0 }
      live.lines.push(line)
      lineOf.set(key, line)
    }
    line.gp++
    line.g += s.goals
    line.a += s.assists
    if (p.position === 'G') { line.sv = (line.sv ?? 0) + s.saves; line.sa = (line.sa ?? 0) + s.shotsAgainst }
    if (s.goals > 0) scorers.push([key, p.name, nationOf.get(key) ?? '', s.goals])
  }
  scorers.sort((a, b) => b[3] - a[3] || (a[1] < b[1] ? -1 : 1))
  const inj = rollInjuries({
    participants: [...res.playerStats].filter(([pid, s]) => s.toi > 0 && players.has(pid)).map(([pid, s]) => ({ player: players.get(pid)!, toi: s.toi })),
    rng: new Rng(deriveSeed(live.seed, 0x1a, fx.id)),
  })
  for (const r of inj) live.injured.push({ playerId: r.playerId as string, nation: nationOf.get(r.playerId as string) ?? '', games: r.injury.gamesRemaining })
  fx.result = { homeGoals: res.homeGoals, awayGoals: res.awayGoals, decidedBy: res.decidedBy, ...(watched ? { watched: true } : {}), scorers, box }
  drawNext(live)
  return fx
}

/** Quick-sim one fixture and record it. */
export function playIntlFixtureQuick(live: IntlLive, fxId: number, players: Map<PlayerId, Player>, tactics: TeamTactics): IntlFixture {
  const fx = live.fixtures[fxId]!
  const home = intlTeam(live, fx.home, players, tactics)
  const away = intlTeam(live, fx.away, players, tactics)
  const res = quickSimGame(home, away, (id) => players.get(id)!, { seed: intlFixtureSeed(live, fx), rules: intlFixtureRules(fx) })
  return recordIntlFixture(live, fxId, res, players)
}

/** "4–3 (OT)" from the winner's side. */
export function intlScoreText(r: Pick<IntlFixtureResult, 'homeGoals' | 'awayGoals' | 'decidedBy'>): string {
  const hi = Math.max(r.homeGoals, r.awayGoals)
  const lo = Math.min(r.homeGoals, r.awayGoals)
  return `${hi}–${lo}${r.decidedBy === 'shootout' ? ' (SO)' : r.decidedBy === 'overtime' ? ' (OT)' : ''}`
}

/** Final placing, 1 first (the bracket read back). Valid once complete. */
export function intlPlacing(live: IntlLive): string[] {
  const one = (s: IntlStage): IntlFixture | undefined => stageFx(live, s)[0]
  const fin = one('final')!
  const bronze = one('bronze')
  const strength = new Map(live.squads.map((s) => [s.nation, s.strength] as const))
  const top = [winnerOf(fin), loserOf(fin)]
  if (bronze) top.push(winnerOf(bronze), loserOf(bronze))
  switch (live.format) {
    case 'roundRobinFinal': {
      const t = intlGroupTable(live, 0).map((r) => r.nation)
      return [...top, ...t.filter((n) => !top.includes(n))]
    }
    case 'groupsToSemis': {
      const out = live.groups.flatMap((_, i) => intlGroupTable(live, i).slice(2))
        .sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.strength - a.strength).map((r) => r.nation)
      return [...top, ...out]
    }
    case 'groupsToQuarters': {
      const qfLosers = stageFx(live, 'qf').map(loserOf).sort((a, b) => (strength.get(b) ?? 0) - (strength.get(a) ?? 0))
      const out = live.groups.flatMap((_, i) => intlGroupTable(live, i).slice(4).map((r) => r.nation))
      return [...top, ...qfLosers, ...out]
    }
    case 'olympics': {
      const seeds = olympicSeeds(live)
      const bySeed = (a: string, b: string): number => seeds.indexOf(a) - seeds.indexOf(b)
      return [...top, ...stageFx(live, 'qf').map(loserOf).sort(bySeed), ...stageFx(live, 'qual').map(loserOf).sort(bySeed)]
    }
  }
}

/* ───────────────────────── tournaments ───────────────────────── */

export interface TournamentResult {
  record: IntlEventRecord
  injured: Array<{ playerId: string; nation: string; games: number }>
  /** Squad nation per selected player id. */
  selected: Map<string, string>
  /** Every player's tournament line. */
  lines: IntlPlayerLine[]
}

/** The played games of a tournament, as the record keeps them. */
export function recordGames(live: Pick<IntlLive, 'fixtures'>): IntlRecordGame[] {
  return [...live.fixtures].sort((a, b) => a.day - b.day || a.id - b.id).flatMap((f) => (f.result ? [{
    stage: f.stage, home: f.home, away: f.away, hg: f.result.homeGoals, ag: f.result.awayGoals,
    ...(f.result.decidedBy === 'overtime' ? { by: 'ot' as const } : f.result.decidedBy === 'shootout' ? { by: 'so' as const } : {}),
  }] : []))
}

/** Close a finished tournament: medals, awards, leaders, the record. */
export function finishIntlLive(live: IntlLive): TournamentResult {
  const placing = intlPlacing(live)
  const fin = stageFx(live, 'final')[0]!
  const final = { winner: winnerOf(fin), loser: loserOf(fin), score: intlScoreText(fin.result!) }
  const lines = live.lines.map((l) => ({ ...l }))
  const pts = (l: IntlPlayerLine): number => l.g + l.a
  const skaters = lines.filter((l) => l.position !== 'G')
  const byPts = (a: IntlPlayerLine, b: IntlPlayerLine): number => pts(b) - pts(a) || b.g - a.g || a.gp - b.gp || (a.playerId < b.playerId ? -1 : 1)
  const leaders = [...skaters].sort(byPts).slice(0, 10)
  const svp = (l: IntlPlayerLine): number => (l.sa ?? 0) > 0 ? (l.sv ?? 0) / (l.sa ?? 1) : 0
  const goalies = lines.filter((l) => l.position === 'G' && l.gp >= 2).sort((a, b) => svp(b) - svp(a) || b.gp - a.gp)
  const medalNations = new Set(placing.slice(0, 3))
  const bestD = skaters.filter((l) => l.position === 'D').sort(byPts)
  const bestF = skaters.filter((l) => l.position !== 'D').sort(byPts)
  const allStars = [goalies[0], bestD[0], bestD[1], bestF[0], bestF[1], bestF[2]].filter((x): x is IntlPlayerLine => !!x)
  // MVP: the best scorer from a medal nation (a hot goalie on the champion can steal it).
  const champGoalie = goalies.find((g) => g.nation === placing[0] && g.gp >= 3 && svp(g) >= 0.935)
  const mvp = champGoalie ?? [...skaters].filter((l) => medalNations.has(l.nation)).sort(byPts)[0] ?? leaders[0] ?? null
  const rosters: Array<[string, string[]]> = live.squads.map((s) => [s.nation, [...s.roster]])
  const record: IntlEventRecord = {
    kind: live.kind, year: live.year, name: INTL_NAMES[live.kind],
    gold: placing[0] ?? null,
    silver: placing[1] ?? null,
    bronze: live.kind === 'nationsCup' ? null : (placing[2] ?? null),
    standings: placing,
    finalScore: final.score,
    finalLine: `${final.winner} ${final.score} ${final.loser}`,
    mvp,
    topScorer: leaders[0] ?? null,
    bestGoalie: goalies[0] ?? null,
    allStars,
    leaders,
    rosters,
    games: recordGames(live),
    lines: lines.map((l) => ({ ...l })),
  }
  const selected = new Map<string, string>()
  for (const s of live.squads) for (const id of s.roster) selected.set(id, s.nation)
  return { record, injured: [...live.injured], selected, lines }
}

type RunArgs = { squads: Squad[]; players: Map<PlayerId, Player>; year: number; seed: number }

/** Play a whole tournament on the quick sim in one go (the world's own events
 *  and the tests; the career plays them day by day). */
function runAll(kind: IntlEventKind, args: RunArgs): TournamentResult | null {
  const live = createIntlLive({ kind, year: args.year, seed: args.seed, tag: `${kind}${args.year}`, squads: args.squads, startDay: 0, finalDay: 16 })
  if (!live) return null
  const tactics = args.squads[0]!.team.tactics
  for (let guard = 0; guard < 500 && !intlLiveComplete(live); guard++) {
    const next = intlFixturesDue(live, Number.MAX_SAFE_INTEGER)[0]
    if (!next) break
    playIntlFixtureQuick(live, next.id, args.players, tactics)
  }
  return intlLiveComplete(live) ? finishIntlLive(live) : null
}

/** IIHF World Junior Championship. Needs ≥ 8 nations. */
export function runWorldJuniors(args: RunArgs): TournamentResult | null { return runAll('worldJuniors', args) }

/** The senior World Championship: up to 16 nations in two groups of eight,
 *  then quarter-finals, semis, bronze and gold. */
export function runWorldChampionship(args: RunArgs): TournamentResult | null { return runAll('worldChampionship', args) }

/** U18 Worlds: the World Juniors format for ten nations; a thinner world plays
 *  a round robin and medal games. */
export function runU18Worlds(args: RunArgs): TournamentResult | null { return runAll('u18Worlds', args) }

/** The Summer U18 Cup: eight nations in two groups of four; the top two of each
 *  cross over in the semi-finals, then bronze and gold. A thinner world plays a
 *  round robin and medal games. */
export function runSummerU18(args: RunArgs): TournamentResult | null { return runAll('u18Summer', args) }

/** Olympic men's tournament (12 nations; smaller fields degrade gracefully to 8). */
export function runOlympics(args: RunArgs): TournamentResult | null { return runAll('olympics', args) }

/** Four-nation best-on-best: round robin, top two meet in the final. */
export function runNationsCup(args: RunArgs): TournamentResult | null { return runAll('nationsCup', args) }

export type { Squad }
export type NationalTeamId = TeamId
