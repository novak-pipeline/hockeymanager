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
import type { IntlDecline, IntlEventKind, IntlEventRecord, IntlPlayerLine, Player, PlayerId, Team, TeamId, TeamTactics } from '@domain'
import { asTeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { repairLines } from '@engine/league/lineup'
import { quickSimGame } from '@engine/quick/quickSim'
import { rollInjuries } from '@engine/league/condition'
import { selectNationalTeam } from '@engine/league/nationalTeam'
import { Rng, deriveSeed } from '@engine/shared/rng'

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
    colors: { primary: 0x444444, secondary: 0xffffff },
    conferenceId: 'intl',
    divisionId: 'intl',
    roster: roster.map((p) => p.id),
    lines: { forwards: [], defensePairs: [], goalies: [roster[0]!.id, roster[0]!.id], powerPlayUnits: [], penaltyKillUnits: [] },
    tactics: structuredClone(tactics),
    finances: { budget: 0, salaryCap: 0, capUsed: 0, revenue: 0 },
    staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
  }
  repairLines(team, players)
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
 * gone) in the meantime is replaced from `pool` — the best healthy man at his
 * position who was not named; squads are re-ranked by strength.
 */
export function squadsFromRosters(args: {
  rosters: Array<[string, string[]]>
  pool: Iterable<Player>
  players: Map<PlayerId, Player>
  tactics: TeamTactics
  tag: string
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
      if (p && p.injuryStatus === null && p.retiredYear === undefined) { roster.push(p); continue }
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

/* ───────────────────────── games ───────────────────────── */

interface Ctx {
  players: Map<PlayerId, Player>
  seed: number
  gi: number
  lines: Map<string, IntlPlayerLine>
  injuryRng: Rng
  injured: Array<{ playerId: string; nation: string; games: number }>
  nationOf: Map<string, string>
}

interface GameRes { winner: Squad; loser: Squad; score: string; ot: boolean; gd: number }

function play(ctx: Ctx, home: Squad, away: Squad, knockout: boolean): GameRes {
  const res = quickSimGame(home.team, away.team, (id) => ctx.players.get(id)!, {
    seed: deriveSeed(ctx.seed, ctx.gi++),
    rules: knockout ? 'playoff' : 'regularSeason',
  })
  for (const [pid, s] of res.playerStats) {
    if (s.toi <= 0) continue
    const p = ctx.players.get(pid)
    if (!p) continue
    const key = pid as string
    let line = ctx.lines.get(key)
    if (!line) {
      line = { playerId: key, name: p.name, nation: ctx.nationOf.get(key) ?? '', position: p.position, gp: 0, g: 0, a: 0 }
      if (p.position === 'G') { line.sv = 0; line.sa = 0 }
      ctx.lines.set(key, line)
    }
    line.gp++
    line.g += s.goals
    line.a += s.assists
    if (p.position === 'G') { line.sv = (line.sv ?? 0) + s.saves; line.sa = (line.sa ?? 0) + s.shotsAgainst }
  }
  const inj = rollInjuries({
    participants: [...res.playerStats].filter(([, s]) => s.toi > 0).map(([pid, s]) => ({ player: ctx.players.get(pid)!, toi: s.toi })),
    rng: ctx.injuryRng,
  })
  for (const r of inj) ctx.injured.push({ playerId: r.playerId as string, nation: ctx.nationOf.get(r.playerId as string) ?? '', games: r.injury.gamesRemaining })
  const homeWon = res.homeGoals > res.awayGoals
  const ot = res.decidedBy !== 'regulation'
  const w = homeWon ? home : away
  const l = homeWon ? away : home
  const hi = Math.max(res.homeGoals, res.awayGoals)
  const lo = Math.min(res.homeGoals, res.awayGoals)
  return { winner: w, loser: l, score: `${hi}–${lo}${ot ? (res.decidedBy === 'shootout' ? ' (SO)' : ' (OT)') : ''}`, ot, gd: hi - lo }
}

interface GroupRow { squad: Squad; pts: number; gd: number; gf: number }

function roundRobin(ctx: Ctx, group: Squad[]): GroupRow[] {
  const rows = new Map(group.map((s) => [s.nation, { squad: s, pts: 0, gd: 0, gf: 0 }]))
  for (let i = 0; i < group.length; i++) {
    for (let j = i + 1; j < group.length; j++) {
      const r = play(ctx, group[i]!, group[j]!, false)
      // IIHF points: 3 regulation win, 2 OT/SO win, 1 OT/SO loss.
      const w = rows.get(r.winner.nation)!
      const l = rows.get(r.loser.nation)!
      w.pts += r.ot ? 2 : 3
      if (r.ot) l.pts += 1
      w.gd += r.gd; l.gd -= r.gd
      w.gf += Number(r.score.split('–')[0])
      l.gf += Number(r.score.split('–')[1]!.replace(/\D.*$/, ''))
    }
  }
  return [...rows.values()].sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || b.squad.strength - a.squad.strength)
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

function finish(ctx: Ctx, kind: IntlEventKind, year: number, squads: Squad[], placing: Squad[], final: GameRes | null): TournamentResult {
  const lines = [...ctx.lines.values()]
  const pts = (l: IntlPlayerLine): number => l.g + l.a
  const skaters = lines.filter((l) => l.position !== 'G')
  const byPts = (a: IntlPlayerLine, b: IntlPlayerLine): number => pts(b) - pts(a) || b.g - a.g || a.gp - b.gp || (a.playerId < b.playerId ? -1 : 1)
  const leaders = [...skaters].sort(byPts).slice(0, 10)
  const svp = (l: IntlPlayerLine): number => (l.sa ?? 0) > 0 ? (l.sv ?? 0) / (l.sa ?? 1) : 0
  const goalies = lines.filter((l) => l.position === 'G' && l.gp >= 2).sort((a, b) => svp(b) - svp(a) || b.gp - a.gp)
  const medalNations = new Set(placing.slice(0, 3).map((s) => s.nation))
  const bestD = skaters.filter((l) => l.position === 'D').sort(byPts)
  const bestF = skaters.filter((l) => l.position !== 'D').sort(byPts)
  const allStars = [goalies[0], bestD[0], bestD[1], bestF[0], bestF[1], bestF[2]].filter((x): x is IntlPlayerLine => !!x)
  // MVP: the best scorer from a medal nation (a hot goalie on the champion can steal it).
  const champGoalie = goalies.find((g) => g.nation === placing[0]?.nation && g.gp >= 3 && svp(g) >= 0.935)
  const mvp = champGoalie ?? [...skaters].filter((l) => medalNations.has(l.nation)).sort(byPts)[0] ?? leaders[0] ?? null
  const rosters: Array<[string, string[]]> = squads.map((s) => [s.nation, s.team.roster.map((id) => id as string)])
  const record: IntlEventRecord = {
    kind, year, name: INTL_NAMES[kind],
    gold: placing[0]?.nation ?? null,
    silver: placing[1]?.nation ?? null,
    bronze: placing[2]?.nation ?? null,
    standings: placing.map((s) => s.nation),
    finalScore: final?.score ?? null,
    finalLine: final ? `${final.winner.nation} ${final.score} ${final.loser.nation}` : null,
    mvp,
    topScorer: leaders[0] ?? null,
    bestGoalie: goalies[0] ?? null,
    allStars,
    leaders,
    rosters,
    lines: lines.map((l) => ({ ...l })),
  }
  return { record, injured: ctx.injured, selected: ctx.nationOf, lines }
}

function makeCtx(players: Map<PlayerId, Player>, seed: number, squads: Squad[]): Ctx {
  const nationOf = new Map<string, string>()
  for (const s of squads) for (const id of s.team.roster) nationOf.set(id as string, s.nation)
  return { players, seed, gi: 0, lines: new Map(), injuryRng: new Rng(deriveSeed(seed, 0x1a)), injured: [], nationOf }
}

type RunArgs = { squads: Squad[]; players: Map<PlayerId, Player>; year: number; seed: number }

/** IIHF World Junior Championship. Needs ≥ 8 nations. */
export function runWorldJuniors(args: RunArgs): TournamentResult | null {
  return runGroupsToQuarters('worldJuniors', args, 10)
}

/** The senior World Championship: up to 16 nations in two groups of eight,
 *  then quarter-finals, semis, bronze and gold. */
export function runWorldChampionship(args: RunArgs): TournamentResult | null {
  return runGroupsToQuarters('worldChampionship', args, 16)
}

/** U18 Worlds: the World Juniors format for ten nations; a thinner world plays
 *  a round robin and medal games. */
export function runU18Worlds(args: RunArgs): TournamentResult | null {
  return args.squads.length >= 8 ? runGroupsToQuarters('u18Worlds', args, 10) : runRoundRobinFinal('u18Worlds', args)
}

/** The Summer U18 Cup: eight nations in two groups of four; the top two of each
 *  cross over in the semi-finals, then bronze and gold. A thinner world plays a
 *  round robin and medal games. */
export function runSummerU18(args: RunArgs): TournamentResult | null {
  if (args.squads.length < 8) return runRoundRobinFinal('u18Summer', args)
  const squads = args.squads.slice(0, 8)
  const ctx = makeCtx(args.players, args.seed, squads)
  const A: Squad[] = []; const B: Squad[] = []
  squads.forEach((s, i) => ((i % 4 === 0 || i % 4 === 3) ? A : B).push(s))
  const ga = roundRobin(ctx, A)
  const gb = roundRobin(ctx, B)
  const sf1 = play(ctx, ga[0]!.squad, gb[1]!.squad, true)
  const sf2 = play(ctx, gb[0]!.squad, ga[1]!.squad, true)
  const bronze = play(ctx, sf1.loser, sf2.loser, true)
  const gold = play(ctx, sf1.winner, sf2.winner, true)
  const out = [...ga.slice(2), ...gb.slice(2)].sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.squad.strength - a.squad.strength).map((r) => r.squad)
  return finish(ctx, 'u18Summer', args.year, squads, [gold.winner, gold.loser, bronze.winner, bronze.loser, ...out], gold)
}

/** A short field (4–7 nations): one round robin, the top two play for gold and
 *  the next two for bronze. */
function runRoundRobinFinal(kind: IntlEventKind, args: RunArgs): TournamentResult | null {
  const squads = args.squads.slice(0, 7)
  if (squads.length < 4) return null
  const ctx = makeCtx(args.players, args.seed, squads)
  const table = roundRobin(ctx, squads)
  const bronze = play(ctx, table[2]!.squad, table[3]!.squad, true)
  const final = play(ctx, table[0]!.squad, table[1]!.squad, true)
  const placing = [final.winner, final.loser, bronze.winner, bronze.loser, ...table.slice(4).map((r) => r.squad)]
  return finish(ctx, kind, args.year, squads, placing, final)
}

/** Two serpentine-seeded groups, the top four of each to the quarter-finals,
 *  then semis, bronze and gold. Needs ≥ 8 nations. */
function runGroupsToQuarters(kind: IntlEventKind, args: RunArgs, maxField: number): TournamentResult | null {
  const squads = args.squads.slice(0, maxField)
  if (squads.length < 8) return null
  const ctx = makeCtx(args.players, args.seed, squads)
  // Serpentine seeding into two groups.
  const A: Squad[] = []; const B: Squad[] = []
  squads.forEach((s, i) => ((i % 4 === 0 || i % 4 === 3) ? A : B).push(s))
  const ga = roundRobin(ctx, A)
  const gb = roundRobin(ctx, B)
  const qA = ga.slice(0, 4).map((r) => r.squad)
  const qB = gb.slice(0, 4).map((r) => r.squad)
  const qfPairs: Array<[Squad, Squad]> = [[qA[0]!, qB[3]!], [qB[1]!, qA[2]!], [qB[0]!, qA[3]!], [qA[1]!, qB[2]!]]
  const qfWinners = qfPairs.map(([h, a]) => play(ctx, h, a, true))
  const sf1 = play(ctx, qfWinners[0]!.winner, qfWinners[1]!.winner, true)
  const sf2 = play(ctx, qfWinners[2]!.winner, qfWinners[3]!.winner, true)
  const bronze = play(ctx, sf1.loser, sf2.loser, true)
  const gold = play(ctx, sf1.winner, sf2.winner, true)
  const qfLosers = qfWinners.map((g) => g.loser)
  const out = [...ga.slice(4), ...gb.slice(4)].map((r) => r.squad)
  const placing = [gold.winner, gold.loser, bronze.winner, bronze.loser, ...qfLosers.sort((a, b) => b.strength - a.strength), ...out]
  return finish(ctx, kind, args.year, squads, placing, gold)
}

/** Olympic men's tournament (12 nations; smaller fields degrade gracefully to 8). */
export function runOlympics(args: { squads: Squad[]; players: Map<PlayerId, Player>; year: number; seed: number }): TournamentResult | null {
  const squads = args.squads.slice(0, 12)
  if (squads.length < 8) return null
  const ctx = makeCtx(args.players, args.seed, squads)
  const nGroups = squads.length >= 12 ? 3 : 2
  const groups: Squad[][] = Array.from({ length: nGroups }, () => [])
  squads.forEach((s, i) => {
    const row = Math.floor(i / nGroups)
    const col = row % 2 === 0 ? i % nGroups : nGroups - 1 - (i % nGroups)
    groups[col]!.push(s)
  })
  const tables = groups.map((g) => roundRobin(ctx, g))
  // Rank all nations: group position first, then points, GD, GF.
  const ranked: GroupRow[] = []
  for (let pos = 0; pos < 4; pos++) {
    const tier = tables.map((t) => t[pos]).filter((r): r is GroupRow => !!r)
      .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf)
    ranked.push(...tier)
  }
  const seeds = ranked.map((r) => r.squad)
  const byes = seeds.slice(0, 4)
  const qual = seeds.slice(4)
  const qualWinners: Squad[] = []
  const qualLosers: Squad[] = []
  for (let i = 0; i < qual.length / 2; i++) {
    const g = play(ctx, qual[i]!, qual[qual.length - 1 - i]!, true)
    qualWinners.push(g.winner); qualLosers.push(g.loser)
  }
  const qf = [byes[0]!, byes[1]!, byes[2]!, byes[3]!]
  const opp = [...qualWinners].sort((a, b) => seeds.indexOf(b) - seeds.indexOf(a)) // weakest winner meets #1
  const qfGames = qf.map((s, i) => play(ctx, s, opp[i] ?? qual[i]!, true))
  const sf1 = play(ctx, qfGames[0]!.winner, qfGames[3]!.winner, true)
  const sf2 = play(ctx, qfGames[1]!.winner, qfGames[2]!.winner, true)
  const bronze = play(ctx, sf1.loser, sf2.loser, true)
  const gold = play(ctx, sf1.winner, sf2.winner, true)
  const placing = [gold.winner, gold.loser, bronze.winner, bronze.loser,
    ...qfGames.map((g) => g.loser).sort((a, b) => seeds.indexOf(a) - seeds.indexOf(b)),
    ...qualLosers.sort((a, b) => seeds.indexOf(a) - seeds.indexOf(b))]
  return finish(ctx, 'olympics', args.year, squads, placing, gold)
}

/** Four-nation best-on-best: round robin, top two meet in the final. */
export function runNationsCup(args: { squads: Squad[]; players: Map<PlayerId, Player>; year: number; seed: number }): TournamentResult | null {
  const squads = args.squads.slice(0, 4)
  if (squads.length < 4) return null
  const ctx = makeCtx(args.players, args.seed, squads)
  const table = roundRobin(ctx, squads)
  const final = play(ctx, table[0]!.squad, table[1]!.squad, true)
  const placing = [final.winner, final.loser, table[2]!.squad, table[3]!.squad]
  const res = finish(ctx, 'nationsCup', args.year, squads, placing, final)
  res.record.bronze = null // no bronze game — third place is not a medal here
  return res
}

export type { Squad }
export type NationalTeamId = TeamId
