/**
 * Stateless view builders for the management screens. Each takes a ViewCtx —
 * the slice of Career state it needs — and assembles a frozen view-model from
 * views.ts. No mutation, no simulation, no randomness.
 */
import { assistantCalls } from '@engine/league/assistantCalls'
import { chemistryModifier, timeTogether } from '@engine/league/lockerRoom'
import { chemistryGoals, unitEffect } from '@engine/league/unitChemistry'
import { moodFactorsView } from '@engine/league/moraleMemory'
import { PROFILE_ATTRIBUTE_GROUPS } from './profileAttributes'
import type {
  Conference,
  Division,
  Injury,
  Player,
  PlayerId,
  Position,
  ScheduledGame,
  Standing,
  Team,
  TeamId,
} from '@domain'
import { allStarBreakDay, campDateISO, draftDateISO, faDateISO } from '@engine/career/seasonSpans'
import { ratedOverall, agedPotential, overallToStars } from '@engine/ratings/composites'
import { computeRadar } from '@engine/ratings/radar'
import type { RadarView } from '@engine/ratings/radar'
import {
  buildPersonalityRead,
  buildExactPersonalityRead,
} from '@engine/career/personalityRead'
import type { PersonalityReadView } from '@engine/career/personalityRead'
import { personalityArchetype } from '@engine/career/personalityType'
import { buildScoutVerdict } from '@engine/career/scoutVerdict'
import { buildScoutReport, reportProsCons } from '@engine/career/scoutReport'
import { buildSquadFitNotes } from '@engine/career/scoutFit'
import { buildScoutPanel } from '@engine/career/multiScout'
import { importedCareerIn } from '@engine/story/careerLedger'
import type { StaffMember } from '@engine/league/staff'
import { contractStatus, requiresWaivers, capFloorFor, leagueMinSalary } from '@engine/league/contracts'
import { contractExpiryYear } from '@engine/league/contractStructure'
import type { GamePlayerStat } from '@engine/shared/outcome'
import { lineupIssues } from '@engine/league/lineup'
import { formString, seasonAvgRating } from '@engine/league/playerRating'
import {
  ARCHETYPE_META,
  classifyArchetype,
  lineSynergy,
  pairSynergy,
  styleMatch,
  type ChemistryOpts,
  teamStyleFit,
} from '@engine/league/archetypes'
import { deploymentProfile } from '@engine/league/deployment'
import { bestRoleFix, effectiveDuty, effectiveRole, isDefaultRole, naturalRole, roleFit, roleFits, ROLE_LABEL } from '@engine/league/roles'
import { leverReceipts } from '@engine/league/leverReceipts'
import { SYSTEM_META } from '@engine/league/coachProfile'
import { systemFitRead, systemFitVerdict } from '@engine/league/systemFit'
import type {
  ArchetypeInfo,
  AttributeGroupView,
  CalendarEntry,
  CalendarSpan,
  CalendarView,
  ContractView,
  CompareRadarView,
  DataHubView,
  FinanceView,
  GoalieSeasonLine,
  LineSlotView,
  SystemFitVerdictView,
  LineSynergyView,
  LineRoleView,
  LinesView,
  PlayerAnalyticsRow,
  PlayerBadge,
  PlayerBioView,
  PlayerHonoursView,
  PlayerProfileView,
  ProfileContractView,
  AhlSquadView,
  AhlStandingsView,
  ScheduleView,
  OutdoorView,
  ScoutingView,
  SkaterSeasonLine,
  SquadRowView,
  SquadView,
  StandingRowView,
  StandingsView,
  StatsView,
  TacticsView,
  TeamAnalyticsRow,
  TeamDataHubView,
  TeamPlayerAnalyticsRow,
  GoalieAnalyticsRow,
  LeaderRowView,
  TeamKnowledgeSummary,
} from './views'
import { dayToDateISO } from './views'
import type { ScoutingState } from '@domain/scouting'
import { readCeiling, developmentSpread, sharedMisread, type CeilingRead } from '@engine/league/ceilingRead'
import { sinceDraft } from '@engine/league/frame'
import { knowledgeOf, accuracyOf, eyesOn, maskAttribute, maskedOverall, seenCurrent, scoutFormBias, scoutsWhoSaw, YOUTH_MAX_AGE, scoutReadSpeed, SCOUT_SEEN_THRESHOLD, MAX_WATCH_LIST, type ScoutingCompetition, type ScoutCandidate } from '@engine/league/scouting'
import { draftRoundLabel } from '@engine/league/draftRankings'
import { REPORT_SHELF_DAYS, SECOND_LOOK_DAYS, daysBetweenISO, deskRoom, rosterNeedGroups, supplyLine } from '@engine/league/scoutSupply'
import { buildScoutingBriefing } from './scoutBriefing'
import {
  finalizeSpecialTeams,
  type SpecialTeamsEntries,
} from '@engine/league/leagueStats'
import { buildMindset, type MindsetCtx } from '@engine/career/playerMindset'
import type { LockerRoomState } from '@engine/league/lockerRoom'

/** His injury with the days it will take, which is what every screen says out loud. */
const injuryView = (p: Player): Injury | null =>
  p.injuryStatus && { ...p.injuryStatus, days: p.injuryStatus.gamesRemaining }

/** The Career state slice every builder reads. */
export interface ViewCtx {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  conferences: Conference[]
  divisions: Division[]
  schedule: ScheduledGame[]
  userTeamId: TeamId
  year: number
  day: number
  totals: Map<PlayerId, GamePlayerStat>
  gp: Map<PlayerId, number>
  goalieWins: Map<PlayerId, number>
  goalieLosses: Map<PlayerId, number>
  ppGoals: Map<PlayerId, number>
  ppAssists: Map<PlayerId, number>
  /** #175: shorthanded goals/assists (optional so existing ctx builders/tests
   *  that don't supply them keep compiling; absent → 0). */
  shGoals?: Map<PlayerId, number>
  shAssists?: Map<PlayerId, number>
  /** The playoffs are on: the injury clock counts playoff nights, two days apart. */
  playoffs?: boolean
  /** League-wide standings, best first (already tiebreak-sorted). */
  standingsSorted: Standing[]
  /** The label imported career histories use for THIS league (null = none/
   *  fictional). Lets the profile count a man's real pre-save career. */
  historyLeagueLabel?: string | null
  /** The league's CURRENT cap ceiling. Optional so older ctx builders and tests
   *  keep compiling; views that show a cap fall back to a static figure, which is
   *  exactly the bug this replaced — the player profile hardcoded $83.5M and went
   *  on saying it years after the cap had grown past it. */
  salaryCap?: number
  /** First season the years still owed count from (next season in a summer).
   *  Contract views read expiry off it (contractExpiryYear). Optional. */
  dealYear?: number
  /** The league's finishing bar (archetypes.finishBarOf) for the chemistry
   *  read. Optional; absent → the default bar. */
  finishBar?: number
}

/* ────────────────────────── fog helpers ────────────────────────── */

/**
 * Fog context passed through view builders when scouting is active.
 * Callers may omit it to get the "own roster / exact" behaviour everywhere.
 */
export interface FogCtx {
  scouting: ScoutingState
}

function isExact(fog: FogCtx | undefined, playerId: string): boolean {
  if (!fog) return true
  return knowledgeOf(fog.scouting, playerId) >= 95
}

/* ────────────────────────── atoms ────────────────────────── */

/** The league he played most of a season in, and his games there (a rookie's breakout summer follows a junior season). */
function seasonWhere(p: Player, year: number): { games?: number; league?: string } {
  const by = new Map<string, number>()
  for (const h of p.careerHistory ?? []) if (h.year === year && h.league) by.set(h.league, (by.get(h.league) ?? 0) + h.gamesPlayed)
  const top = [...by].sort((a, b) => b[1] - a[1])[0]
  return top && top[1] > 0 ? { league: top[0], games: top[1] } : {}
}

/** docs/ROLES.md: a unit's synergy for the Tactics board — score, its one-line
 *  reason, and the best single role change. */
function synergyView(result: ReturnType<typeof lineSynergy>, players: Player[], kind: 'F' | 'D', chem: ChemistryOpts = {}, line = 0, room?: LockerRoomState): LineSynergyView {
  const i = result.reasons.indexOf(result.why)
  const text = result.notes[i >= 0 ? i : 0] ?? ''
  const out: LineSynergyView = {
    score: result.score, multiplier: result.multiplier, notes: result.notes,
    why: { key: result.why.key, ...(result.why.vars ? { vars: result.why.vars } : {}), text, ...(result.why.delta < 0 ? { bad: true as const } : {}) },
  }
  if (players.length === (kind === 'F' ? 3 : 2)) {
    const fix = bestRoleFix(players, kind, kind === 'F' ? (ps) => lineSynergy(ps, chem) : pairSynergy)
    if (fix) out.fix = { playerId: fix.playerId, name: fix.name, role: fix.role, stars: fix.stars, toScore: fix.toScore }
    const ids = players.map((p) => p.id as string)
    out.goals = chemistryGoals(kind, line, unitEffect(result, room ? chemistryModifier(room, ids) : 1))
    if (room) {
      const { games, settled, ties } = timeTogether(room, ids)
      const tie = ties.find((x) => x.kind === 'feud') ?? ties[0]
      const nameOf = (id: string): string => players.find((p) => (p.id as string) === id)!.name
      out.together = { games, settled, ...(tie ? { tie: { kind: tie.kind, a: nameOf(tie.a), b: nameOf(tie.b) } } : {}) }
    }
  }
  return out
}

/** docs/ROLES.md: the role picker for one of the GM's own skaters. */
export function lineRoleView(p: Player, opts: { talkPending: boolean; year: number }): LineRoleView | undefined {
  if (p.position === 'G') return undefined
  const nat = naturalRole(p)
  const cur = effectiveRole(p)
  if (!nat || !cur) return undefined
  const f = roleFit(p, cur)
  return {
    natural: nat,
    role: cur,
    duty: effectiveDuty(p),
    set: cur !== nat,
    fit: f.score,
    fitStars: f.stars,
    fitWord: f.word,
    options: roleFits(p).map((o) => ({ role: o.role, label: ROLE_LABEL[o.role], score: o.score, stars: o.stars, natural: o.natural, word: o.word, ...(p.roleGames?.[o.role] ? { games: p.roleGames[o.role] } : {}) })),
    ...(p.roleRefusal && p.roleRefusal.year === opts.year ? { refused: p.roleRefusal.role } : {}),
    ...(opts.talkPending ? { talkPending: true } : {}),
  }
}

/** Derive an archetype badge info object for a player (fog-aware). */
function archetypeInfo(p: Player, fog?: FogCtx): ArchetypeInfo | undefined {
  const pid = p.id as string
  // Own-roster (no fog) always gets archetype
  if (!fog || isExact(fog, pid)) {
    const result = classifyArchetype(p)
    const meta = ARCHETYPE_META[result.archetype]
    const info: ArchetypeInfo = { key: result.archetype, label: meta.label, descriptors: result.descriptors }
    // docs/ROLES.md: what the GM has him doing (only when it differs from default).
    if (p.position !== 'G' && !isDefaultRole(p)) {
      const cur = effectiveRole(p)
      if (cur && cur !== result.archetype) { info.role = cur; info.fitStars = roleFit(p, cur).stars }
      const d = effectiveDuty(p)
      if (d !== 'support') info.duty = d
    }
    return info
  }
  // Fogged player: only show archetype when scout has meaningful knowledge (>=50)
  const k = knowledgeOf(fog.scouting, pid)
  if (k < 50) return undefined
  const result = classifyArchetype(p)
  const meta = ARCHETYPE_META[result.archetype]
  return { key: result.archetype, label: meta.label, descriptors: result.descriptors }
}

export function badge(p: Player, fog?: FogCtx): PlayerBadge {
  const pid = p.id as string
  const ovr = ratedOverall(p)
  const archetype = archetypeInfo(p, fog)
  const faceIdProp = p.faceId !== undefined ? { faceId: p.faceId } : {}
  if (!fog || isExact(fog, pid)) {
    return {
      playerId: pid,
      name: p.name,
      position: p.position,
      age: p.age,
      overall: ovr,
      handedness: p.handedness,
      ...faceIdProp,
      ...(archetype !== undefined ? { archetype } : {}),
    }
  }
  const k = knowledgeOf(fog.scouting, pid)
  const { lo, hi } = maskedOverall(ovr, k, pid, accuracyOf(fog.scouting, pid))
  const midOvr = Math.round((lo + hi) / 2)
  return {
    playerId: pid,
    name: p.name,
    position: p.position,
    age: p.age,
    overall: midOvr,
    // Handedness is public info (every hockey card lists shoots L/R) — never fogged.
    handedness: p.handedness,
    ...faceIdProp,
    scouted: { knowledge: Math.round(k), overallLo: lo, overallHi: hi, exact: false },
    ...(archetype !== undefined ? { archetype } : {}),
  }
}

function contractView(p: Player, dealYear?: number): ContractView {
  return {
    salary: p.contract.salary,
    yearsRemaining: p.contract.yearsRemaining,
    expiryYear: contractExpiryYear(p.contract, dealYear),
    noTradeClause: p.contract.noTradeClause,
    twoWay: p.contract.twoWay,
  }
}

function skaterLine(ctx: ViewCtx, id: PlayerId): SkaterSeasonLine {
  const t = ctx.totals.get(id)
  const games = ctx.gp.get(id) ?? 0
  return {
    gamesPlayed: games,
    goals: t?.goals ?? 0,
    assists: t?.assists ?? 0,
    points: (t?.goals ?? 0) + (t?.assists ?? 0),
    plusMinus: t?.plusMinus ?? 0,
    penaltyMinutes: t?.penaltyMinutes ?? 0,
    shots: t?.shots ?? 0,
    toiPerGame: games > 0 ? Math.round((t?.toi ?? 0) / games) : 0,
    ppGoals: ctx.ppGoals.get(id) ?? 0,
    ppAssists: ctx.ppAssists.get(id) ?? 0,
    shGoals: ctx.shGoals?.get(id) ?? 0,
    shAssists: ctx.shAssists?.get(id) ?? 0,
    ppToiPerGame: games > 0 ? Math.round((t?.ppToi ?? 0) / games) : 0,
    pkToiPerGame: games > 0 ? Math.round((t?.pkToi ?? 0) / games) : 0,
  }
}

function goalieLine(ctx: ViewCtx, id: PlayerId): GoalieSeasonLine {
  const t = ctx.totals.get(id)
  const games = ctx.gp.get(id) ?? 0
  const sa = t?.shotsAgainst ?? 0
  const saves = t?.saves ?? 0
  const ga = t?.goalsAgainst ?? 0
  const toi = t?.toi ?? 0
  return {
    gamesPlayed: games,
    wins: ctx.goalieWins.get(id) ?? 0,
    losses: ctx.goalieLosses.get(id) ?? 0,
    savePct: sa > 0 ? saves / sa : 0,
    goalsAgainstAverage: toi > 0 ? (ga * 3600) / toi : 0,
    shutouts: 0,
    saves,
    shotsAgainst: sa,
  }
}

/** Condition is the inverse of fatigue for display. */
const conditionOf = (p: Player): number => Math.round(100 - Math.max(0, Math.min(100, p.fatigue)))

/* ────────────────────────── standings ────────────────────────── */

/** Streak/last-five labels from a team's played schedule entries. */
function teamFormStrings(ctx: ViewCtx, teamId: TeamId): { streak: string; lastFive: string } {
  const results: Array<'W' | 'L' | 'O'> = []
  for (const g of ctx.schedule) {
    if (!g.result) continue
    const home = g.homeTeamId === teamId
    if (!home && g.awayTeamId !== teamId) continue
    const us = home ? g.result.homeGoals : g.result.awayGoals
    const them = home ? g.result.awayGoals : g.result.homeGoals
    results.push(us > them ? 'W' : g.result.decidedBy === 'regulation' ? 'L' : 'O')
  }
  if (results.length === 0) return { streak: '—', lastFive: '' }
  const last = results[results.length - 1]
  let n = 0
  for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++
  return { streak: `${last}${n}`, lastFive: results.slice(-5).join('') }
}

export function standingRowView(ctx: ViewCtx, s: Standing): StandingRowView {
  const team = ctx.teams.get(s.teamId)!
  const form = teamFormStrings(ctx, s.teamId)
  return {
    teamId: s.teamId as string,
    name: team.name,
    abbreviation: team.abbreviation,
    gamesPlayed: s.gamesPlayed,
    wins: s.wins,
    losses: s.losses,
    overtimeLosses: s.overtimeLosses,
    points: s.points,
    goalsFor: s.goalsFor,
    goalsAgainst: s.goalsAgainst,
    streak: form.streak,
    lastFive: form.lastFive,
  }
}

/** Promotion and relegation (engine/league/tiers.ts): eight to each division's playoffs, two straight up, three down. */
const TIER_LINES: Record<string, Array<{ after: number; is: 'up' | 'playoffs' | 'down' }>> = {
  tier1: [{ after: 8, is: 'playoffs' }, { after: 13, is: 'down' }],
  tier2: [{ after: 2, is: 'up' }, { after: 8, is: 'playoffs' }],
}

export function buildStandingsView(ctx: ViewCtx): StandingsView {
  const rows = new Map<string, StandingRowView>()
  const overallRows = ctx.standingsSorted.map((s) => {
    const r = standingRowView(ctx, s)
    rows.set(r.teamId, r)
    return r
  })
  const confName = new Map(ctx.conferences.map((c) => [c.id, c.name]))
  const conferences = ctx.conferences.map((c) => ({
    name: c.name,
    rows: overallRows.filter((r) => ctx.teams.get(r.teamId as TeamId)!.conferenceId === c.id),
    ...(TIER_LINES[c.id] ? { lines: TIER_LINES[c.id]! } : {}),
  }))
  // Two divisions (promotion and relegation) stand where the conferences are; the groups of eight only draw up the schedule.
  const divisions = ctx.conferences.some((c) => TIER_LINES[c.id]) ? [] : ctx.divisions.map((d) => ({
    name: d.name,
    conferenceName:
      confName.get(ctx.conferences.find((c) => c.divisionIds.includes(d.id))?.id ?? '') ?? '',
    rows: overallRows.filter((r) => ctx.teams.get(r.teamId as TeamId)!.divisionId === d.id),
  }))
  return { overall: overallRows, conferences, divisions }
}

/* ────────────────────────── squad / profile ────────────────────────── */

/** "L1", "D2/PP1", "G1", "—". */
function lineLabel(team: Team, id: PlayerId): string {
  const parts: string[] = []
  team.lines.forwards.forEach((line, i) => {
    if (line.includes(id)) parts.push(`L${i + 1}`)
  })
  team.lines.defensePairs.forEach((pair, i) => {
    if (pair.includes(id)) parts.push(`D${i + 1}`)
  })
  team.lines.goalies.forEach((g, i) => {
    if (g === id) parts.push(`G${i + 1}`)
  })
  team.lines.powerPlayUnits.forEach((u, i) => {
    if (u.includes(id)) parts.push(`PP${i + 1}`)
  })
  team.lines.penaltyKillUnits.forEach((u, i) => {
    if (u.includes(id)) parts.push(`PK${i + 1}`)
  })
  return parts.length > 0 ? parts.join('/') : '—'
}

/**
 * Positions a player can fill (natural first). Derived from position + handedness
 * + the versatility attribute, so only genuinely versatile players show extra
 * slots. Forwards slide between C and the wings; D can cover their off side.
 */
function eligiblePositions(p: Player): string {
  const v = p.versatility ?? 50
  if (p.position === 'G') return 'G'
  if (p.position === 'D') {
    const nat = p.handedness === 'L' ? 'LD' : 'RD'
    const off = p.handedness === 'L' ? 'RD' : 'LD'
    return v >= 55 ? `${nat}, ${off}` : nat
  }
  if (p.position === 'C') {
    return v >= 50 ? 'C, LW, RW' : 'C'
  }
  // Winger: his shot side is listed first (a right shot is a RW), the same convention as
  // the profile's position grades (buildPositions) and the lineup's seatByHand. The off
  // wing is no lesser spot (one-timer side); it shows as the second wing.
  const natWing = p.handedness === 'R' ? 'RW' : 'LW'
  const offWing = p.handedness === 'R' ? 'LW' : 'RW'
  if (v >= 65) return `C, ${natWing}, ${offWing}`
  return `${natWing}, ${offWing}`
}

/** His system specialty for the squad row, when he is a real specialist. */
function specialtyOf(p: Player, system: string | undefined): { systemSpecialty?: { label: string; does: string } } {
  const read = systemFitRead(p, system)
  return read?.label && read.does ? { systemSpecialty: { label: read.label, does: read.does } } : {}
}

const fitField = (p: Player | undefined, system: string | undefined): { systemFit?: SystemFitVerdictView } => {
  const systemFit = p ? systemFitVerdictView(p, system) : undefined
  return systemFit ? { systemFit } : {}
}

/** The "System Fit" verdict under one coach's system (role fit x system fit, as the sims play it). */
export function systemFitVerdictView(p: Player, system: string | undefined): SystemFitVerdictView | undefined {
  const v = systemFitVerdict(p, system)
  return v && system ? { ...v, system: SYSTEM_META[system as keyof typeof SYSTEM_META]?.label ?? system } : undefined
}

export function buildSquadView(
  ctx: ViewCtx,
  opts?: {
    /** [playerId, gameRatings[]] for form string + avgRating. */
    playerRatings?: Map<string, number[]>
    /** Set of scratched player ids. */
    scratched?: Set<string>
  }
): SquadView {
  const team = ctx.teams.get(ctx.userTeamId)!
  const order: Record<Position, number> = { C: 0, W: 1, D: 2, G: 3 }
  const scratchedSet = opts?.scratched ?? new Set<string>()
  const ratingsMap = opts?.playerRatings ?? new Map<string, number[]>()

  const rows: SquadRowView[] = team.roster
    .map((id) => {
      const p = ctx.players.get(id)!
      const pid = id as string
      const ratings = ratingsMap.get(pid) ?? []
      return {
        ...badge(p),
        role: p.role,
        handedness: p.handedness,
        positions: eligiblePositions(p),
        condition: conditionOf(p),
        morale: Math.round(p.morale),
        form: Math.round(p.form),
        injury: injuryView(p),
        contract: contractView(p, ctx.dealYear),
        lineLabel: lineLabel(team, id),
        potentialStars: overallToStars(agedPotential(p)),
        skater: p.position === 'G' ? null : skaterLine(ctx, id),
        goalie: p.position === 'G' ? goalieLine(ctx, id) : null,
        scratched: scratchedSet.has(pid),
        waiverRequired: requiresWaivers(p),
        gameRatingForm: formString(ratings),
        avgRating: seasonAvgRating(ratings),
        ...(p.squadStatus ? { squadStatus: p.squadStatus } : {}),
        ...(p.tradeStatus ? { tradeStatus: p.tradeStatus } : {}),
        ...specialtyOf(p, team.coachSystem),
        ...fitField(p, team.coachSystem),
      }
    })
    .sort(
      (a, b) => order[a.position] - order[b.position] || b.overall - a.overall
    )

  const dressedCount = rows.filter((r) => !r.scratched && r.injury === null).length
  const capUsed = team.roster.reduce((s, id) => s + (ctx.players.get(id)?.contract.salary ?? 0), 0)
  return { teamName: team.name, rows, rosterCount: rows.length, dressedCount, capUsed, salaryCap: team.finances.salaryCap }
}


// The profile's attribute names and groups live in one shared list
// (profileAttributes.ts) so the player search filters on exactly what the
// profile shows.
const profileLabels = (source: string): Array<[string, string]> =>
  (PROFILE_ATTRIBUTE_GROUPS.find((g) => g.source === source)?.attributes ?? []).map(([k, l]) => [k, l])
const TECH_LABELS = profileLabels('technical')
const PHYS_LABELS = profileLabels('physical')
const MENTAL_LABELS = profileLabels('mental')
const DEF_LABELS = profileLabels('defensive')
const GOALIE_LABELS = profileLabels('goalie')
const COMPOSITE_LABELS: Array<[string, string]> = [
  ['scoring', 'Scoring'],
  ['playmaking', 'Playmaking'],
  ['puckControl', 'Puck control'],
  ['faceoffWin', 'Faceoffs'],
  ['hitting', 'Hitting'],
  ['blocking', 'Blocking'],
  ['takeaway', 'Takeaways'],
  ['penaltyProne', 'Penalty prone'],
  ['goaltending', 'Goaltending'],
  ['skating', 'Skating'],
  ['defensiveZone', 'Defensive zone'],
]
const PERSONALITY_LABELS: Array<[string, string]> = [
  ['ambition', 'Ambition'],
  ['professionalism', 'Professionalism'],
  ['loyalty', 'Loyalty'],
  ['temperament', 'Temperament'],
  ['determination', 'Determination'],
]

function groupView(
  name: string,
  source: Record<string, number>,
  labels: Array<[string, string]>,
  fog?: FogCtx,
  playerId?: string
): AttributeGroupView {
  return {
    name,
    attributes: labels.map(([key, label]) => {
      const value = Math.round(source[key] ?? 0)
      if (!fog || !playerId || isExact(fog, playerId)) {
        return { label, value }
      }
      const k = knowledgeOf(fog.scouting, playerId)
      const { lo, hi } = maskAttribute(value, k, playerId, key, accuracyOf(fog.scouting, playerId))
      const mid = Math.round((lo + hi) / 2)
      return { label, value: mid, lo, hi, masked: true }
    }),
  }
}

/**
 * Our scouts' read of a player's age-aware CEILING, in overall points. With a
 * scouting state it's fog-aware: exact for own/fully-scouted players, and a
 * deterministically-biased estimate (narrowing as knowledge + scout judgment
 * improve) for the rest — so the profile never leaks a prospect's true potential
 * before he's been watched. Without a scouting state it returns the true ceiling
 * (used by engines that model their own scout variance, e.g. the multi-scout panel).
 */
export function scoutedCeiling(p: Player, scouting?: ScoutingState): number {
  if (!scouting) return agedPotential(p)
  const pid = p.id as string
  return scoutedCeilingRead(p, knowledgeOf(scouting, pid), accuracyOf(scouting, pid), eyesOn(scouting, pid)).mid
}

/** The full ceiling read (best guess, range, confidence) for a knowledge + accuracy.
 *  Never exact: a read misses by a few points even when the whole staff has seen
 *  him (docs/SCOUTING-ACCURACY.md), and his development is still to come. */
export function scoutedCeilingRead(p: Player, knowledge: number, accuracy: number, eyes?: readonly string[]): CeilingRead {
  return readCeiling({
    truth: agedPotential(p),
    knowledge,
    accuracy,
    playerId: p.id as string,
    age: p.age,
    formSway: scoutFormBias(p.form ?? 0, knowledge, accuracy),
    current: ratedOverall(p),
    ...seenCurrent(ratedOverall(p), knowledge, p.id as string, accuracy),
    position: p.position,
    // What the whole market misreads about him, and the different scouts who saw him.
    blind: sharedMisread(p, agedPotential(p)),
    ...(eyes ? { eyes } : {}),
  })
}

/** The read on a player we know exactly (our own org): his tools are no secret,
 *  his development still is, so the range is the future's width alone. */
export function ownCeilingRead(p: Player): CeilingRead {
  const truth = agedPotential(p)
  const dev = developmentSpread(p.age)
  const half = 1.3 * Math.sqrt(dev * dev + 1)
  const cur = ratedOverall(p)
  return {
    mid: truth,
    lo: Math.max(cur, Math.round(truth - half * (p.age <= 23 ? 1.1 : 1))),
    hi: Math.min(99, Math.max(truth, Math.round(truth + half * (p.age <= 23 ? 0.9 : 1)))),
    confidence: p.age >= 26 ? 'proven' : 'strong',
    readError: 0,
  }
}

/** Stars from our scouts' (fog-aware) read of the player's ceiling, on the
 *  shared NHL-calibrated scale. */
export function potentialStars(p: Player, scouting?: ScoutingState): number {
  return overallToStars(scoutedCeiling(p, scouting))
}

/** scoutedCeiling when knowledge + accuracy are already in hand — skips the O(n)
 *  knowledgeOf/accuracyOf scans, for row-heavy builders (scouting tables). */
export function scoutedCeilingK(p: Player, knowledge: number, accuracy: number, eyes?: readonly string[]): number {
  return scoutedCeilingRead(p, knowledge, accuracy, eyes).mid
}

/** FM-style trend arrow from a signed development delta. A move of a full
 *  overall point (or more) since the last pass counts as a real trend; smaller
 *  jitter reads as steady. */
function trendOf(delta: number | undefined): 'up' | 'down' | 'steady' {
  if (delta === undefined) return 'steady'
  if (delta >= 1) return 'up'
  if (delta <= -1) return 'down'
  return 'steady'
}

/**
 * The potential range in stars: the ceiling read's low and high end (scouts' miss
 * plus how far his development can still move him). Wide for unproven youth,
 * narrowing as he ages and as the department sees more of him; never a point
 * before he has grown into his game.
 */
function potentialBandOf(p: Player, scouting: ScoutingState | undefined): { lo: number; hi: number } {
  // The range of the ceiling read (docs/SCOUTING-ACCURACY.md): the scouts' miss and
  // his development combined, so it never closes to a point for a young player.
  const read = ceilingReadOf(p, scouting)
  return { lo: overallToStars(read.lo), hi: overallToStars(read.hi) }
}

function ceilingReadOf(p: Player, scouting: ScoutingState | undefined): CeilingRead {
  if (!scouting) return ownCeilingRead(p)
  const pid = p.id as string
  return scoutedCeilingRead(p, knowledgeOf(scouting, pid), accuracyOf(scouting, pid), eyesOn(scouting, pid))
}

/** Build the bio block for a player. */
function buildBio(p: Player): PlayerBioView {
  const bio: PlayerBioView = {}
  if (p.nationality !== undefined) bio.nationality = p.nationality
  if (p.birthplace !== undefined) bio.birthplace = p.birthplace
  if (p.jerseyNumber !== undefined) bio.jerseyNumber = p.jerseyNumber
  if (p.heightCm !== undefined) bio.heightCm = p.heightCm
  if (p.weightKg !== undefined) bio.weightKg = p.weightKg
  const grown = sinceDraft(p)
  if (grown) bio.sinceDraft = grown
  return bio
}

/** Build the honours block for a player. */
function buildHonours(p: Player): PlayerHonoursView {
  return {
    intlApps: p.intlApps ?? 0,
    intlGoals: p.intlGoals ?? 0,
    intlAssists: p.intlAssists ?? 0,
    stanleyCups: p.stanleyCups ?? 0,
    homeReputation: p.homeReputation ?? 0,
    currentReputation: p.currentReputation ?? 0,
    worldReputation: p.worldReputation ?? 0,
    nhlDraftEligible: p.nhlDraftEligible ?? false,
    nhlDrafted: p.nhlDrafted ?? false,
    ...(p.juniorPreference !== undefined ? { juniorPreference: p.juniorPreference } : {}),
    ...(p.draftYear !== undefined ? { draftYear: p.draftYear } : {}),
    ...(p.draftRound !== undefined ? { draftRound: p.draftRound } : {}),
    ...(p.draftOverall !== undefined ? { draftOverall: p.draftOverall } : {}),
    ...(p.draftClub !== undefined ? { draftClub: p.draftClub } : {}),
  }
}

/**
 * Build the extended profile contract block.
 * RFA: yearsRemaining === 0 and age < 27 (simplified EHM rule).
 * UFA: yearsRemaining === 0 and age >= 27.
 * Under contract: yearsRemaining > 0 → null status.
 */
function buildProfileContract(p: Player, hasTeam: boolean, isAmateur = false, salaryCap?: number, dealYear?: number): ProfileContractView | null {
  if (!hasTeam) return null
  const c = p.contract
  // Amateurs (junior/college/Europe) hold no NHL deal — surface a zeroed,
  // flagged block the renderer shows as "Amateur — NHL rights held" rather than
  // a bogus pro salary/term.
  if (isAmateur) {
    return {
      salary: 0, yearsRemaining: 0, expiryYear: 0, noTradeClause: false,
      twoWay: false, capHit: 0, freeAgentStatus: null, amateur: true,
      ...(salaryCap !== undefined ? { salaryCap } : {}),
    }
  }
  let freeAgentStatus: 'RFA' | 'UFA' | null = null
  if (c.yearsRemaining <= 0) {
    freeAgentStatus = p.age < 27 ? 'RFA' : 'UFA'
  }
  const base: ProfileContractView = {
    salary: c.salary,
    yearsRemaining: c.yearsRemaining,
    expiryYear: contractExpiryYear(c, dealYear),
    noTradeClause: c.noTradeClause,
    twoWay: c.twoWay,
    capHit: c.salary,
    freeAgentStatus,
    // The rights status he'll carry when this deal ends (ELC/RFA → club retains
    // rights; UFA → free to leave). Drives both the engine's re-sign logic and the
    // profile label so they agree.
    rightsStatus: contractStatus(p),
    ...(salaryCap !== undefined ? { salaryCap } : {}),
  }
  // Two-way contracts: buried cap hit is the minor-league minimum (approximation).
  // EHM uses actual minor-league salary; we approximate as half the NHL salary,
  // floored at the league minimum.
  if (c.twoWay) {
    base.buriedCapHit = Math.max(leagueMinSalary(), Math.round(c.salary * 0.5))
  }
  return base
}

/** Optional extra context for player mindset generation. */
export interface MindsetBuildCtx {
  /** Locker room for the team this player is on. */
  lockerRoom: LockerRoomState | null
  /** Resolve a player name by id for named-relationship lines. */
  getPlayerName: (id: string) => string | null
  /** True when the player is on the user's own roster. */
  isOwn: boolean
  /** The fatigue of his club's lineup, in the playoffs only (condition.ts, isTired). */
  lineupFatigue?: readonly number[]
}

/**
 * EHM-style position proficiency: natural first, then secondary positions a
 * player can fill, graded by versatility. A high-versatility winger can be
 * "Accomplished" on the off wing; a low one only "Unproved".
 */
function buildPositions(p: Player): Array<{ pos: string; level: 'Natural' | 'Accomplished' | 'Competent' | 'Unproved' }> {
  const v = p.versatility ?? 35 // 0–99
  const score = (base: number): number => Math.min(99, Math.max(0, base + (v - 35) * 0.6))
  const lvl = (s: number): 'Natural' | 'Accomplished' | 'Competent' | 'Unproved' =>
    s >= 82 ? 'Natural' : s >= 62 ? 'Accomplished' : s >= 42 ? 'Competent' : 'Unproved'
  const out: Array<{ pos: string; level: 'Natural' | 'Accomplished' | 'Competent' | 'Unproved' }> = []
  const push = (pos: string, s: number): void => { out.push({ pos, level: lvl(s) }) }
  switch (p.position) {
    case 'C':  push('C', 100); push('LW', score(58)); push('RW', score(58)); break
    case 'W':  push(p.handedness === 'R' ? 'RW' : 'LW', 100); push(p.handedness === 'R' ? 'LW' : 'RW', score(70)); push('C', score(42)); break
    case 'D': {
      const nat = p.handedness === 'R' ? 'RD' : 'LD'
      const off = p.handedness === 'R' ? 'LD' : 'RD'
      push(nat, 100); push(off, score(60)); break
    }
    case 'G':  push('G', 100); break
    default:   push(p.position, 100)
  }
  return out
}

/** FM-style career highlights: the highest round-number career total reached in
 *  each category, from archived NHL seasons PLUS the imported career the sim
 *  never watched — a 39-year-old legend's badges must not read empty because
 *  the save is young. Empty until he's built a real résumé. */
function careerMilestoneBadges(p: Player, historyLabel?: string | null): string[] {
  let g = 0, a = 0, gp = 0, so = 0
  if (historyLabel != null) {
    const imported = importedCareerIn(p, historyLabel)
    g += imported.goals
    a += imported.assists
    gp += imported.gamesPlayed
    so += imported.shutouts
  }
  for (const s of p.stats) {
    if (s.league === 'ahl') continue
    g += s.ev.goals + s.pp.goals + s.pk.goals
    a += s.ev.assists + s.pp.assists + s.pk.assists
    gp += s.gamesPlayed
    so += s.shutouts
  }
  const pts = g + a
  const out: string[] = []
  const top = (val: number, tiers: number[], suffix: string): void => {
    const hit = [...tiers].reverse().find((t) => val >= t)
    if (hit) out.push(`${hit.toLocaleString()} ${suffix}`)
  }
  top(g, [100, 200, 300, 400, 500, 600, 700, 800], 'goals')
  top(pts, [500, 1000, 1250, 1500, 1750, 2000], 'points')
  top(gp, [500, 1000, 1500], 'games')
  if (p.position === 'G') top(so, [25, 50, 75, 100], 'shutouts')
  return out
}

export function buildPlayerProfile(
  ctx: ViewCtx,
  playerId: PlayerId,
  fog?: FogCtx,
  mindsetCtx?: MindsetBuildCtx,
  /** The user team's scouts — used to build the multi-scout panel. */
  userScouts?: StaffMember[],
  /** The league the player plays in — used to frame his point projection. */
  playerLeague?: { factor: number; name: string },
  /** The player's current-season scoring pace (points/game) in the league he
   *  actually plays in — for the scouts' "what I saw in a recent viewing" line.
   *  Pass this for prospects whose stats live in the world/AHL sim (ctx only has
   *  the user-league totals). Omit when there's no game sample. */
  observedPace?: number,
): PlayerProfileView {
  const p = ctx.players.get(playerId)
  if (!p) throw new Error(`unknown player ${playerId}`)
  let teamId: string | null = null
  let teamName: string | null = null
  let teamAbbr = 'FA'
  let teamColors: { primary: number; secondary: number } | undefined
  let teamTier: 'nhl' | 'ahl' | 'world' | undefined
  for (const t of ctx.teams.values()) {
    if (t.roster.includes(playerId)) {
      teamId = t.id as string
      teamName = t.name
      teamAbbr = t.abbreviation
      teamColors = t.colors
      teamTier = t.tier
      break
    }
  }
  // Amateur = skating in a non-pro loop (junior/college/Europe). These players
  // hold no NHL contract, so the imported salary/term is not a pro deal.
  const isAmateur = teamId !== null && teamTier !== undefined && teamTier !== 'nhl' && teamTier !== 'ahl'

  const pidStr = playerId as string
  const groups: AttributeGroupView[] = [
    groupView('Technical', p.ratings.technical as unknown as Record<string, number>, TECH_LABELS, fog, pidStr),
    groupView('Physical', p.ratings.physical as unknown as Record<string, number>, PHYS_LABELS, fog, pidStr),
    groupView('Mental', p.ratings.mental as unknown as Record<string, number>, MENTAL_LABELS, fog, pidStr),
    groupView('Defensive', p.ratings.defensive as unknown as Record<string, number>, DEF_LABELS, fog, pidStr),
  ]
  if (p.ratings.goalie) {
    groups.push(
      groupView('Goaltending', p.ratings.goalie as unknown as Record<string, number>, GOALIE_LABELS, fog, pidStr)
    )
  }

  const currentSeason = {
    year: ctx.year,
    teamAbbr,
    ...(teamId ? { teamId } : {}),
    skater: p.position === 'G' ? null : skaterLine(ctx, playerId),
    goalie: p.position === 'G' ? goalieLine(ctx, playerId) : null,
  }
  const history = [...p.stats]
    .sort((a, b) => b.season - a.season)
    .map((s) => ({
      year: s.season,
      teamAbbr: ctx.teams.get(s.teamId as TeamId)?.abbreviation ?? s.teamId,
      ...(ctx.teams.has(s.teamId as TeamId) ? { teamId: s.teamId as string } : {}),
      ...(s.league === 'ahl' ? { league: 'ahl' as const } : {}),
      skater:
        p.position === 'G'
          ? null
          : {
              gamesPlayed: s.gamesPlayed,
              goals: s.ev.goals + s.pp.goals + s.pk.goals,
              assists: s.ev.assists + s.pp.assists + s.pk.assists,
              points:
                s.ev.goals + s.pp.goals + s.pk.goals + s.ev.assists + s.pp.assists + s.pk.assists,
              plusMinus: s.plusMinus,
              penaltyMinutes: s.penaltyMinutes,
              shots: s.ev.shots + s.pp.shots + s.pk.shots,
              toiPerGame:
                s.gamesPlayed > 0
                  ? Math.round((s.ev.timeOnIce + s.pp.timeOnIce + s.pk.timeOnIce) / s.gamesPlayed)
                  : 0,
              ppGoals: s.pp.goals,
              ppAssists: s.pp.assists,
              shGoals: s.pk.goals,
              shAssists: s.pk.assists,
              ppToiPerGame: s.gamesPlayed > 0 ? Math.round(s.pp.timeOnIce / s.gamesPlayed) : 0,
              pkToiPerGame: s.gamesPlayed > 0 ? Math.round(s.pk.timeOnIce / s.gamesPlayed) : 0,
              ...(s.avgRating !== undefined ? { avgRating: s.avgRating } : {}),
            },
      goalie:
        p.position === 'G'
          ? {
              gamesPlayed: s.gamesPlayed,
              wins: s.wins ?? 0,
              losses: s.losses ?? 0,
              savePct: s.shotsAgainst > 0 ? s.saves / s.shotsAgainst : 0,
              goalsAgainstAverage:
                s.gamesPlayed > 0 ? s.goalsAgainst / Math.max(1, s.gamesPlayed) : 0,
              shutouts: s.shutouts,
              saves: s.saves,
              shotsAgainst: s.shotsAgainst,
              ...(s.ev.goals + s.pp.goals + s.pk.goals > 0 ? { goals: s.ev.goals + s.pp.goals + s.pk.goals } : {}),
              ...(s.avgRating !== undefined ? { avgRating: s.avgRating } : {}),
            }
          : null,
    }))

  // Real season-by-season career history imported from the source DB (older
  // years only, so it sits below the in-sim seasons). Display-only.
  const clubAbbr = (name: string): string => {
    const words = name.replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/)
    const last = words[words.length - 1] ?? name
    return last.slice(0, 3).toUpperCase()
  }
  // Resolve a historical club name to a team currently in the world, so old
  // EHM history rows link to that club's page when it still exists. Match on
  // full team name first, then on nickname (the team-name's last word).
  const teamByName = new Map<string, string>()
  for (const t of ctx.teams.values()) {
    teamByName.set(t.name.toLowerCase(), t.id as string)
    const nick = t.name.trim().split(/\s+/).pop()
    if (nick) teamByName.set(nick.toLowerCase(), t.id as string)
  }
  const resolveClub = (club: string): string | undefined => {
    const c = club.trim().toLowerCase()
    if (teamByName.has(c)) return teamByName.get(c)
    const last = c.split(/\s+/).pop()
    return last ? teamByName.get(last) : undefined
  }
  const dbHistory = (p.careerHistory ?? [])
    .filter((s) => s.year < ctx.year)
    .map((s) => ({
      year: s.year,
      teamAbbr: clubAbbr(s.club),
      ...((): { teamId?: string } => { const id = resolveClub(s.club); return id ? { teamId: id } : {} })(),
      skater:
        p.position === 'G'
          ? null
          : {
              gamesPlayed: s.gamesPlayed,
              goals: s.goals,
              assists: s.assists,
              points: s.goals + s.assists,
              plusMinus: s.plusMinus,
              penaltyMinutes: s.penaltyMinutes,
              shots: 0,
              toiPerGame: 0,
              ppGoals: 0,
              ppAssists: 0,
            },
      goalie:
        p.position === 'G'
          ? {
              gamesPlayed: s.gamesPlayed,
              wins: s.wins,
              losses: s.losses,
              savePct: s.saves + s.goalsAgainst > 0 ? s.saves / (s.saves + s.goalsAgainst) : 0,
              goalsAgainstAverage: s.minutes > 0 ? (s.goalsAgainst * 60) / s.minutes : 0,
              shutouts: s.shutouts,
              saves: s.saves,
              shotsAgainst: s.saves + s.goalsAgainst,
            }
          : null,
    }))

  // Phase B: radar, personalityReads, bio, honours, profileContract, scoutReport
  const radar: RadarView = computeRadar(p.ratings, p.composites)
  const personalityReads: PersonalityReadView =
    fog === undefined
      ? buildExactPersonalityRead(p)
      : buildPersonalityRead(p, fog.scouting)
  // Headline archetype — own players always; opponents only at reliable knowledge.
  const archetypeKnown = fog === undefined || knowledgeOf(fog.scouting, p.id as string) >= 50
  const personalityType = archetypeKnown
    ? (() => {
        const a = personalityArchetype(p)
        return { label: a.label, blurb: a.blurb }
      })()
    : undefined
  // Truth ceiling drives engines that model their OWN scout variance (the multi-
  // scout panel); the fog-aware read drives everything we DISPLAY as our verdict.
  const truePotStars = potentialStars(p)
  const potStars = potentialStars(p, fog?.scouting)
  const scoutReport = buildScoutReport(p, fog?.scouting, potStars, playerLeague, observedPace)
  // Scout Opinions: only scouts who have ACTUALLY watched this player file an
  // opinion (FM-style — a scout can't grade someone he's never seen). Own-org
  // players are known to the whole staff. When no scout has seen an opponent, the
  // panel is omitted entirely rather than inventing reads.
  const isOwnPlayer = teamId !== null && teamId === ctx.userTeamId
  const allScouts = userScouts ?? []
  const sawIds = fog ? new Set(scoutsWhoSaw(fog.scouting, p.id as string)) : null
  const opinionScouts = isOwnPlayer || !sawIds
    ? allScouts
    : allScouts.filter((s) => sawIds.has(s.id as string))
  // The player's real current-season scoring pace, so each scout's report can
  // describe what he saw the prospect do in a recent viewing. Prefer the pace the
  // caller passed (it knows the player's actual league — world/AHL/NHL); fall back
  // to the user-league totals in ctx.
  let obsPpg = observedPace
  if (obsPpg === undefined) {
    const obsGp = ctx.gp.get(p.id as PlayerId) ?? 0
    const obsTot = ctx.totals.get(p.id as PlayerId)
    if (obsGp > 0) obsPpg = ((obsTot?.goals ?? 0) + (obsTot?.assists ?? 0)) / obsGp
  }
  const observed = obsPpg !== undefined ? { ppg: obsPpg } : undefined
  const scoutPanel = (isOwnPlayer || !fog || opinionScouts.length > 0)
    ? buildScoutPanel(opinionScouts, p, fog?.scouting, truePotStars, observed, playerLeague?.name,
      new Map((fog?.scouting.assignments ?? []).filter((a) => a.specialtyNation).map((a) => [a.scoutId, a.specialtyNation!] as const)))
    : undefined
  // FM-style Overall Report verdict (own players / reliably scouted opponents).
  const scoutVerdict = archetypeKnown
    ? buildScoutVerdict(
        p,
        overallToStars(ratedOverall(p)),
        potStars,
        teamId !== null,
      )
    : undefined

  // #73: deployment read — how to USE this skater. Own players always; opponents
  // only once reliably scouted. Goalies return undefined (starter/tandem elsewhere).
  const deployment = archetypeKnown ? deploymentProfile(p) : undefined

  // Mindset (optional; only built when mindsetCtx provided, or when no fog = own player)
  let mindset: import('@engine/career/playerMindset').MindsetView | undefined
  if (mindsetCtx) {
    const mCtx: MindsetCtx = {
      year: ctx.year,
      lockerRoom: mindsetCtx.lockerRoom,
      getPlayerName: mindsetCtx.getPlayerName,
      isOwn: mindsetCtx.isOwn,
      ...(mindsetCtx.lineupFatigue ? { lineupFatigue: mindsetCtx.lineupFatigue } : {}),
      ...(fog ? { scouting: fog.scouting } : {}),
    }
    const built = buildMindset(p, mCtx)
    // Omit entirely for low-knowledge opponents (vague + 0 lines would just be noise)
    mindset = built
  }

  return {
    ...badge(p, fog),
    // C1: whether the GM has pinned him himself — drives the ☆/★ button.
    watched: (fog?.scouting.watchList ?? []).some((w) => w.playerId === (p.id as string)),
    onWatching: (fog?.scouting.watching ?? []).some((w) => w.playerId === (p.id as string) && !w.gone)
      || (fog?.scouting.watchList ?? []).some((w) => w.playerId === (p.id as string)),
    teamId,
    teamName,
    // On the club's own roster; the career layer widens it to the farm and held rights.
    isOwn: isOwnPlayer,
    positions: buildPositions(p),
    ...(teamColors !== undefined ? { teamColors } : {}),
    handedness: p.handedness,
    role: p.role,
    condition: conditionOf(p),
    morale: Math.round(p.morale),
    ...(mindsetCtx?.isOwn && p.moraleMemory?.length ? { moodFactors: moodFactorsView(p) } : {}),
    form: Math.round(p.form),
    injury: injuryView(p),
    contract: teamId ? contractView(p, ctx.dealYear) : null,
    potentialStars: potStars,
    overallTrend: trendOf(p.devTrend),
    potentialTrend: trendOf(p.ceilingTrend),
    // A breakout or a lost year: the coaches know their own players' summers.
    ...((isOwnPlayer || mindsetCtx?.isOwn === true) && p.devYear && p.devYear.year >= ctx.year - 1
      ? { devYear: { year: p.devYear.year, kind: p.devYear.kind, reason: p.devYear.reason, ...seasonWhere(p, p.devYear.year), ...(p.devYear.ceilingDelta ? { ceiling: p.devYear.ceilingDelta > 0 ? 'up' as const : 'down' as const } : {}) } }
      : {}),
    potentialBand: potentialBandOf(p, fog?.scouting),
    potentialConfidence: ceilingReadOf(p, fog?.scouting).confidence,
    personality: PERSONALITY_LABELS.map(([key, label]) => ({
      label,
      value: (p.personality as unknown as Record<string, number>)[key] ?? 0,
    })),
    attributeGroups: groups,
    composites: COMPOSITE_LABELS.map(([key, label]) => ({
      label,
      value: Math.round((p.composites as unknown as Record<string, number>)[key] ?? 0),
    })),
    seasons: [currentSeason, ...history, ...dbHistory],
    // Phase B additions
    radar,
    personalityReads,
    bio: buildBio(p),
    honours: buildHonours(p),
    ...(() => {
      const badges = careerMilestoneBadges(p, ctx.historyLeagueLabel)
      return badges.length ? { careerAchievements: badges } : {}
    })(),
    profileContract: buildProfileContract(p, teamId !== null, isAmateur, ctx.salaryCap, ctx.dealYear),
    scoutReport,
    ...(scoutPanel !== undefined ? { scoutPanel } : {}),
    ...(mindset !== undefined ? { mindset } : {}),
    ...(personalityType !== undefined ? { personalityType } : {}),
    ...(scoutVerdict !== undefined ? { scoutVerdict } : {}),
    ...(deployment !== undefined ? { deployment } : {}),
  }
}

/**
 * Build a side-by-side radar comparison for two players.
 * Fog is not applied here — the compare view is typically accessed
 * from the user's own roster or via a scouted profile already seen.
 * The caller (Career.compareRadar) passes the relevant fog per player.
 */
export function buildCompareRadar(
  ctx: ViewCtx,
  playerIdA: string,
  playerIdB: string
): CompareRadarView {
  const pA = ctx.players.get(playerIdA as PlayerId)
  const pB = ctx.players.get(playerIdB as PlayerId)
  if (!pA) throw new Error(`unknown player ${playerIdA}`)
  if (!pB) throw new Error(`unknown player ${playerIdB}`)

  const ovrA = ratedOverall(pA)
  const ovrB = ratedOverall(pB)

  return {
    playerA: {
      playerId: playerIdA,
      name: pA.name,
      position: pA.position,
      overall: ovrA,
      radar: computeRadar(pA.ratings, pA.composites),
      skater: pA.position !== 'G' ? skaterLine(ctx, playerIdA as PlayerId) : null,
      goalie: pA.position === 'G' ? goalieLine(ctx, playerIdA as PlayerId) : null,
    },
    playerB: {
      playerId: playerIdB,
      name: pB.name,
      position: pB.position,
      overall: ovrB,
      radar: computeRadar(pB.ratings, pB.composites),
      skater: pB.position !== 'G' ? skaterLine(ctx, playerIdB as PlayerId) : null,
      goalie: pB.position === 'G' ? goalieLine(ctx, playerIdB as PlayerId) : null,
    },
  }
}

/* ────────────────────────── tactics ────────────────────────── */

const FWD_SLOTS = ['LW', 'C', 'RW']
const DEF_SLOTS = ['LD', 'RD']

export function buildTacticsView(ctx: ViewCtx, room?: LockerRoomState): TacticsView {
  const team = ctx.teams.get(ctx.userTeamId)!
  const slot = (label: string, id: PlayerId | undefined): LineSlotView => ({
    slot: label,
    player: id && ctx.players.has(id) ? badge(ctx.players.get(id)!) : null,
    // The verdict is about his job on a line or a pair, so special-teams spots carry none.
    ...(FWD_SLOTS.includes(label) || DEF_SLOTS.includes(label) ? fitField(id ? ctx.players.get(id) : undefined, team.coachSystem) : {}),
  })

  const used = new Set<string>()
  const mark = (id: PlayerId | undefined): void => {
    if (id) used.add(id as string)
  }
  team.lines.forwards.forEach((l) => l.forEach(mark))
  team.lines.defensePairs.forEach((l) => l.forEach(mark))
  team.lines.goalies.forEach(mark)

  const shootoutSkaters = [...team.lines.forwards.flat(), ...team.lines.defensePairs.flat()].flatMap(id => {
    const p = ctx.players.get(id)
    if (!p || p.injuryStatus || p.position === 'G' || !team.roster.includes(id)) return []
    return [{ id: String(id), name: p.name, position: p.position, number: p.jerseyNumber ?? null, goals: ctx.totals.get(id)?.goals ?? 0 }]
  })
  const lines: LinesView = {
    shootoutSkaters,
    shootoutOrder: (team.shootoutOrder ?? []).filter(id => shootoutSkaters.some(p => p.id === id)),
    forwards: team.lines.forwards.map((line) => line.map((id, i) => slot(FWD_SLOTS[i] ?? 'F', id))),
    defensePairs: team.lines.defensePairs.map((pair) =>
      pair.map((id, i) => slot(DEF_SLOTS[i] ?? 'D', id))
    ),
    goalies: team.lines.goalies.map((id) => slot('G', id)),
    powerPlayUnits: team.lines.powerPlayUnits.map((u) => u.map((id) => slot('PP', id))),
    penaltyKillUnits: team.lines.penaltyKillUnits.map((u) => u.map((id) => slot('PK', id))),
    scratches: team.roster
      .filter((id) => !used.has(id as string))
      .map((id) => ctx.players.get(id)!)
      .filter((p) => p.injuryStatus === null)
      .map((p) => badge(p)),
    issues: lineupIssues(team, ctx.players),
  }

  // ── synergy ──
  // Resolve Player objects for each EV slot; skip if slot has no player.
  const resolveSlotPlayer = (id: PlayerId | undefined): Player | undefined =>
    id && ctx.players.has(id) ? ctx.players.get(id)! : undefined

  // The league's finishing bar, so 'nobody to finish' means what the sims mean.
  const chem: ChemistryOpts = ctx.finishBar !== undefined ? { finishBar: ctx.finishBar } : {}
  const lineSynergies: LineSynergyView[] = team.lines.forwards.map((line, i) => {
    const players = line.map(resolveSlotPlayer).filter((p): p is Player => p !== undefined)
    return synergyView(lineSynergy(players, chem), players, 'F', chem, i, room)
  })

  const pairSynergies: LineSynergyView[] = team.lines.defensePairs.map((pair, i) => {
    const players = pair.map(resolveSlotPlayer).filter((p): p is Player => p !== undefined)
    return synergyView(pairSynergy(players), players, 'D', {}, i, room)
  })

  // ── coach suggestion ──
  const roster = team.roster.map((id) => ctx.players.get(id)!).filter(Boolean)
  const styleResult = teamStyleFit({ roster })
  const coachSuggestion = {
    styleLabel: styleResult.styleLabel,
    rationale: styleResult.rationale,
    suggestedTactics: styleResult.suggestedTactics,
  }

  // ── style fit (current tactics vs roster) ──
  const fitResult = styleMatch(roster, team.tactics)
  const styleFit = { fit: fitResult.fit, advice: fitResult.advice }

  // ── #154: what this board is worth, in standings points ──
  const receipts = leverReceipts(team, (id) => ctx.players.get(id))

  return { tactics: team.tactics, lines, lineSynergies, pairSynergies, coachSuggestion, styleFit, receipts, assistantCalls: assistantCalls(team, (id) => ctx.players.get(id), room, chem) }
}

/* ────────────────────────── schedule / stats / finances ────────────────────────── */

/** A game outside, for a view. The weather is known once it is played, or when its day is `nextDay` or sooner. */
export function outdoorField(g: ScheduledGame | undefined, nextDay?: number): { outdoor?: OutdoorView } {
  if (!g?.outdoor) return {}
  const { kind, venue, tempC, sky } = g.outdoor
  const known = g.result !== null || (nextDay !== undefined && g.day <= nextDay)
  return { outdoor: { kind, venue, ...(known ? { tempC, sky } : {}) } }
}

export function buildScheduleView(ctx: ViewCtx): ScheduleView {
  const games = ctx.schedule.filter(
    (g) => g.homeTeamId === ctx.userTeamId || g.awayTeamId === ctx.userTeamId
  )
  const next = games.find((g) => !g.result)
  return {
    entries: games.map((g) => {
      const home = g.homeTeamId === ctx.userTeamId
      const opp = ctx.teams.get(home ? g.awayTeamId : g.homeTeamId)!
      const won =
        g.result !== null &&
        (home ? g.result.homeGoals > g.result.awayGoals : g.result.awayGoals > g.result.homeGoals)
      return {
        gameId: g.id as string,
        day: g.day,
        date: dayToDateISO(ctx.year, g.day),
        opponentTeamId: opp.id as string,
        opponentName: opp.name,
        opponentAbbr: opp.abbreviation,
        home,
        result: g.result ? { ...g.result, won } : null,
        isNext: g === next,
        ...outdoorField(g, next?.day),
      }
    }),
  }
}

export function buildStatsView(ctx: ViewCtx): StatsView {
  type Entry = { p: Player; t: GamePlayerStat; games: number }
  const entries: Entry[] = []
  for (const [id, t] of ctx.totals) {
    const p = ctx.players.get(id)
    if (!p) continue
    entries.push({ p, t, games: ctx.gp.get(id) ?? 0 })
  }
  const teamAbbrOf = (p: Player): string => {
    for (const team of ctx.teams.values()) if (team.roster.includes(p.id)) return team.abbreviation
    return 'FA'
  }
  const row = (e: Entry, value: number): LeaderRowView => ({
    ...badge(e.p),
    teamAbbr: teamAbbrOf(e.p),
    gamesPlayed: e.games,
    value,
  })
  const skaters = entries.filter((e) => e.p.position !== 'G')
  const minGoalieGames = 10
  const goalies = entries.filter(
    (e) => e.p.position === 'G' && e.games >= minGoalieGames && e.t.shotsAgainst > 0
  )
  const top = (
    pool: Entry[],
    value: (e: Entry) => number,
    asc = false,
    digits = 0
  ): LeaderRowView[] =>
    [...pool]
      .sort((x, y) => (asc ? value(x) - value(y) : value(y) - value(x)))
      .slice(0, 10)
      .map((e) => row(e, Number(value(e).toFixed(digits))))

  return {
    points: top(skaters, (e) => e.t.goals + e.t.assists),
    goals: top(skaters, (e) => e.t.goals),
    assists: top(skaters, (e) => e.t.assists),
    savePct: top(goalies, (e) => (e.t.shotsAgainst > 0 ? e.t.saves / e.t.shotsAgainst : 0), false, 3),
    goalsAgainstAvg: top(goalies, (e) => (e.t.toi > 0 ? (e.t.goalsAgainst * 3600) / e.t.toi : 99), true, 2),
    wins: top(
      entries.filter((e) => e.p.position === 'G'),
      (e) => ctx.goalieWins.get(e.p.id) ?? 0
    ),
  }
}

export function buildFinanceView(ctx: ViewCtx): FinanceView {
  const team = ctx.teams.get(ctx.userTeamId)!
  const payrollRow = (p: Player) => ({
    ...badge(p),
    salary: p.contract.salary,
    yearsRemaining: p.contract.yearsRemaining,
    expiryYear: contractExpiryYear(p.contract, ctx.dealYear),
    noTradeClause: p.contract.noTradeClause,
    twoWay: p.contract.twoWay,
  })
  const roster = team.roster.map((id) => ctx.players.get(id)!).filter(Boolean)
  const payroll = roster.map(payrollRow).sort((a, b) => b.salary - a.salary)
  const capUsed = roster.reduce((s, p) => s + p.contract.salary, 0)
  // League-average payroll is an NHL-only figure — the AHL/world tiers pay a
  // fraction of NHL wages and would drag the average below the salary floor.
  let leagueTotal = 0
  let leagueTeamCount = 0
  for (const t of ctx.teams.values()) {
    if (t.tier === 'ahl' || t.tier === 'world') continue
    leagueTeamCount += 1
    for (const id of t.roster) leagueTotal += ctx.players.get(id)?.contract.salary ?? 0
  }
  // Salary by position group.
  const groupOfPos = (pos: string): 'Forwards' | 'Defense' | 'Goaltending' =>
    pos === 'G' ? 'Goaltending' : pos === 'D' ? 'Defense' : 'Forwards'
  const groupAgg = new Map<string, { total: number; count: number }>()
  for (const g of ['Forwards', 'Defense', 'Goaltending']) groupAgg.set(g, { total: 0, count: 0 })
  for (const p of roster) {
    const g = groupAgg.get(groupOfPos(p.position))!
    g.total += p.contract.salary
    g.count += 1
  }
  const byPosition = ['Forwards', 'Defense', 'Goaltending'].map((group) => ({
    group,
    total: groupAgg.get(group)!.total,
    count: groupAgg.get(group)!.count,
  }))

  // Committed cap going forward: a player counts in year offset k if his deal
  // still runs that far (yearsRemaining > k).
  const commitments = [0, 1, 2, 3].map((offset) => ({
    year: ctx.year + offset,
    committed: roster.reduce((s, p) => s + (p.contract.yearsRemaining > offset ? p.contract.salary : 0), 0),
    players: roster.filter((p) => p.contract.yearsRemaining > offset).length,
  }))

  // Estimated revenue: deterministic market size from a stable hash of the team id.
  let h = 2166136261
  for (let i = 0; i < team.id.length; i++) { h ^= team.id.charCodeAt(i); h = Math.imul(h, 16777619) }
  const marketTier = Math.abs(h) % 5 // 0..4
  const MARKET_LABELS = ['Small market', 'Modest market', 'Mid market', 'Large market', 'Major market']
  const marketMult = 0.8 + marketTier * 0.18 // 0.8 .. 1.52
  const base = team.finances.salaryCap
  const gate = Math.round(base * 0.42 * marketMult)
  const broadcast = Math.round(base * 0.30 * marketMult)
  const sponsorship = Math.round(base * 0.18 * marketMult)
  const merchandise = Math.round(base * 0.08 * marketMult)
  const revenue = {
    marketSizeLabel: MARKET_LABELS[marketTier]!,
    estimatedRevenue: gate + broadcast + sponsorship + merchandise,
    lines: [
      { source: 'Gate receipts', amount: gate },
      { source: 'Broadcast', amount: broadcast },
      { source: 'Sponsorship', amount: sponsorship },
      { source: 'Merchandise', amount: merchandise },
    ],
  }

  return {
    salaryCap: team.finances.salaryCap,
    capUsed,
    capSpace: team.finances.salaryCap - capUsed,
    salaryFloor: capFloorFor(team.finances.salaryCap),
    underFloor: capUsed < capFloorFor(team.finances.salaryCap),
    budget: team.finances.budget,
    payroll,
    expiring: payroll.filter((r) => r.yearsRemaining <= 1),
    leagueAvgPayroll: Math.round(leagueTotal / Math.max(1, leagueTeamCount)),
    byPosition,
    commitments,
    revenue,
  }
}

/* ────────────────────────── scouting view ────────────────────────── */

export interface ScoutingViewCtx extends ViewCtx {
  scouting: ScoutingState
  /** All draft class prospect ids across all years. */
  draftProspectIds: Set<string>
  /** Analyst full-ordering draft rank by playerId (for showing/filtering draft
   *  standing in the scouting lists). Optional. */
  draftRankById?: Record<string, number>
  /** Leagues for `competition`/`nation` scopes (synthetic NHL/AHL included). */
  competitions: ScoutingCompetition[]
  /** Display metadata for feeder/international competitions. */
  competitionMeta: Array<{ id: string; name: string; abbrev: string; nation: string }>
  /** The user's next-opponent team id, or null. */
  nextOpponentId: string | null
  /** Hireable scouts on the market. */
  scoutMarket: ScoutCandidate[]
  /** Soft cap on the scouting department size. */
  maxScouts: number
  /** Per-scout draft boards — feeds the briefing's "who disagrees" panel. */
  scoutBoards?: Array<{ scoutId: string; scoutName: string; rows: Array<{ playerId: string; rank: number }> }>
  /** Today's ISO date, for dating the month-over-month briefing. */
  todayISO?: string
}

function assignmentLabel(
  target: { kind: string; teamId?: string; divisionId?: string; competitionId?: string; nation?: string },
  ctx: ScoutingViewCtx
): string {
  switch (target.kind) {
    case 'team': {
      const t = ctx.teams.get(target.teamId as TeamId)
      return t ? `Watching ${t.name}` : 'Watching team'
    }
    case 'division': {
      const d = ctx.divisions.find((div) => div.id === target.divisionId)
      return d ? `Watching ${d.name}${d.id.startsWith('tier') ? '' : ' division'}` : 'Watching division'
    }
    case 'competition': {
      if (target.competitionId === 'nhl') return 'Covering the league'
      if (target.competitionId === 'ahl') return 'Covering the farm'
      const c = ctx.competitionMeta.find((m) => m.id === target.competitionId)
      return c ? `Covering the ${c.abbrev}` : 'Covering a league'
    }
    case 'nation':
      return `Covering ${target.nation}`
    case 'nextOpponent':
      return 'Advance-scouting next opponent'
    case 'draftClass':
      return 'Scouting draft class'
    case 'freeAgents':
      return 'Watching free agents'
    case 'ownProspects':
      return 'Assessing our players & prospects'
    default:
      return 'Unassigned'
  }
}

const FOCUS_LABEL: Record<string, string> = { youth: 'U23', senior: 'Senior', all: 'All players' }
const SCOUT_YOUTH_MAX_AGE = YOUTH_MAX_AGE

export function buildScoutingView(ctx: ScoutingViewCtx): ScoutingView {
  const { scouting, teams, divisions, players, draftProspectIds } = ctx

  const { competitions, competitionMeta, nextOpponentId, scoutMarket } = ctx

  // PERF: precompute scout-read accuracy once (judgmentOf/accuracyOf are O(n)
  // linear scans; the scouted-players table iterates every known player, so
  // calling them per row was O(n²)). Look up O(1) from this map instead.
  const judgmentByPid = new Map<string, number>()
  for (const [pid, j] of scouting.judgment ?? []) judgmentByPid.set(pid, j)
  const accFor = (pid: string): number => {
    const j = judgmentByPid.get(pid) ?? 0
    return j <= 0 ? 0.5 : Math.max(0, Math.min(1, j / 100))
  }

  // Resolve a scope (+focus) to the set of player ids it covers — mirrors the
  // engine's resolveTarget so the cards/coverage match what actually ticks.
  const isYouth = (pid: string): boolean => {
    const p = players.get(pid as PlayerId)
    return !!p && p.age <= SCOUT_YOUTH_MAX_AGE
  }
  const rostersOf = (teamIds: Iterable<string>): string[] => {
    const ids: string[] = []
    for (const tid of teamIds) {
      const t = teams.get(tid as TeamId)
      if (t) for (const id of t.roster) ids.push(id as string)
    }
    return ids
  }
  const resolveScope = (target: { kind: string; teamId?: string; divisionId?: string; competitionId?: string; nation?: string }): string[] => {
    switch (target.kind) {
      case 'team': return target.teamId ? rostersOf([target.teamId]) : []
      case 'division': {
        const ids: string[] = []
        for (const [tid, t] of teams) {
          if ((t as { divisionId?: string }).divisionId === target.divisionId) ids.push(...rostersOf([tid as string]))
        }
        return ids
      }
      case 'competition': {
        const c = competitions.find((x) => x.id === target.competitionId)
        return c ? rostersOf(c.teamIds) : []
      }
      case 'nation': {
        const set = new Set<string>()
        for (const c of competitions) if (c.nation === target.nation) for (const t of c.teamIds) set.add(t)
        return rostersOf(set)
      }
      case 'nextOpponent': return nextOpponentId ? rostersOf([nextOpponentId]) : []
      case 'draftClass': return [...draftProspectIds]
      case 'freeAgents': return [] // FA coverage isn't league-bounded; skip the count
      case 'ownProspects': {
        const u = ctx.userTeamId as string
        const ahl = teams.get(ctx.userTeamId)?.affiliateId as string | undefined
        const ids = new Set<string>(rostersOf(ahl ? [u, ahl] : [u]))
        for (const p of ctx.players.values()) {
          if ((p.rightsTeamId as unknown as string | undefined) === u) ids.add(p.id as string)
        }
        return [...ids]
      }
      default: return []
    }
  }
  const posOf = (id: string): string | undefined => players.get(id as PlayerId)?.position
  const matchesPos = (id: string, f: 'any' | 'F' | 'D' | 'G'): boolean => {
    if (f === 'any') return true
    const pos = posOf(id) ?? ''
    const isG = pos === 'G', isD = pos === 'D' || pos === 'LD' || pos === 'RD'
    return f === 'G' ? isG : f === 'D' ? isD : (!isG && !isD)
  }
  const coverageOf = (target: { kind: string }, focus: string | undefined, posFilter: 'any' | 'F' | 'D' | 'G'): number => {
    let ids = resolveScope(target as { kind: string })
    if (focus && focus !== 'all') ids = ids.filter((id) => (focus === 'youth' ? isYouth(id) : !isYouth(id)))
    if (posFilter !== 'any') ids = ids.filter((id) => matchesPos(id, posFilter))
    return ids.length
  }

  // Map a scout's scope to a single host nation (for the world map + flag).
  const teamNation = new Map<string, string>()
  for (const c of competitions) for (const t of c.teamIds) if (c.nation !== 'North America') teamNation.set(t, c.nation)
  const playerTeam = new Map<string, string>()
  for (const [tid, t] of teams) for (const id of t.roster) playerTeam.set(id as string, tid as string)
  const scopeNation = (t: { kind: string; teamId?: string; competitionId?: string; nation?: string; playerId?: string }): string | null => {
    if (t.kind === 'nation') return t.nation ?? null
    if (t.kind === 'competition') { const c = competitions.find((x) => x.id === t.competitionId); return c && c.nation !== 'North America' ? c.nation : null }
    if (t.kind === 'team' && t.teamId) return teamNation.get(t.teamId) ?? null
    if (t.kind === 'player' && t.playerId) { const tid = playerTeam.get(t.playerId); return tid ? (teamNation.get(tid) ?? null) : null }
    return null
  }

  // Which scouts' briefs actually reach each league — so a coverage row can name
  // the man responsible, and a row with nobody on it reads as a real blind spot.
  const scoutsOnLeague = new Map<string, string[]>()
  const scoutsOnNation = new Map<string, string[]>()
  const addBeat = (m: Map<string, string[]>, key: string, name: string): void => {
    const arr = m.get(key)
    if (arr) { if (!arr.includes(name)) arr.push(name) }
    else m.set(key, [name])
  }
  for (const a of scouting.assignments) {
    const t = a.target as { kind: string; competitionId?: string; nation?: string; teamId?: string }
    const reach: ScoutingCompetition[] =
      t.kind === 'competition' ? competitions.filter((c) => c.id === t.competitionId)
      : t.kind === 'nation' ? competitions.filter((c) => c.nation === t.nation)
      : t.kind === 'team' ? competitions.filter((c) => !!t.teamId && c.teamIds.includes(t.teamId))
      : t.kind === 'draftClass' ? competitions.filter((c) => c.id !== 'nhl' && c.id !== 'ahl')
      : t.kind === 'nextOpponent' ? competitions.filter((c) => c.id === 'nhl')
      : t.kind === 'ownProspects' ? competitions.filter((c) => c.id === 'nhl' || c.id === 'ahl')
      : []
    for (const c of reach) {
      addBeat(scoutsOnLeague, c.id, a.name)
      if (c.nation) addBeat(scoutsOnNation, c.nation, a.name)
    }
  }

  // Scout cards
  const scouts = scouting.assignments.map((s) => {
    const focus = (s.focus ?? 'all') as 'youth' | 'senior' | 'all'
    const positionFilter = (s.positionFilter ?? 'any') as 'any' | 'F' | 'D' | 'G'
    const cov = coverageOf(s.target as { kind: string }, focus, positionFilter)
    return {
      scoutId: s.scoutId,
      name: s.name,
      rating: s.rating,
      ...(s.judgment !== undefined ? { judgment: s.judgment } : {}),
      ...(s.specialtyNation !== undefined ? { specialtyNation: s.specialtyNation } : {}),
      ...(s.salary !== undefined ? { salary: s.salary } : {}),
      assignmentLabel: assignmentLabel(s.target as { kind: string; teamId?: string; divisionId?: string; competitionId?: string; nation?: string }, ctx),
      focusLabel: FOCUS_LABEL[focus] ?? 'All players',
      target: s.target,
      focus,
      positionFilter,
      minPotentialStars: s.minPotentialStars ?? 0,
      coverage: cov,
      readSpeed: scoutReadSpeed(cov),
      focusNation: scopeNation(s.target as { kind: string }),
    }
  })
  // Nations covered: exactly the nations some scout's brief actually REACHES,
  // from the same reach map the coverage rows and the globe read. The old rule
  // credited any non-national brief to "North America" on principle, so three
  // scouts on a draft class that spans Russia and Sweden read as North American
  // coverage — and in a world with no feeder leagues at all they read as covering
  // a continent nobody was watching. The header card, the globe's lit nodes and
  // the blind-spot list now cannot disagree, because they share one source.
  const scoutedNations = [...scoutsOnNation.keys()].sort()
  const activeScouts = scouting.assignments.length

  // Teams list for dropdown options
  const teamsOpts = [...teams.values()].map((t) => ({
    teamId: t.id as string,
    teamName: t.name,
    teamAbbr: t.abbreviation,
  }))

  // Divisions list
  const divisionsOpts = divisions.map((d) => ({
    divisionId: d.id,
    divisionName: d.name,
  }))

  // Scope options — nations (regions) and leagues (competitions, incl. NHL/AHL).
  const nationSet = new Set<string>()
  for (const c of competitions) if (c.nation && c.nation !== 'North America') nationSet.add(c.nation)
  const nations: import('./views').ScoutScopeOption[] = [...nationSet].sort()
    .map((n) => ({ kind: 'nation', id: n, label: n }))
  const compLabel = (id: string): string =>
    id === 'nhl' ? 'Pro' : id === 'ahl' ? 'Farm' : (competitionMeta.find((m) => m.id === id)?.abbrev ?? id.toUpperCase())
  const competitionsOpts: import('./views').ScoutScopeOption[] = competitions.map((c) => ({
    kind: 'competition', id: c.id, label: compLabel(c.id),
  }))

  // Coverage by league + nation (avg knowledge, plus a youth-only split).
  const coverageRow = (id: string, label: string, nation: string | undefined, teamIds: string[], scoutNames: string[]): import('./views').ScoutCoverageRow => {
    const ids = rostersOf(teamIds)
    const ks = ids.map((pid) => knowledgeOf(scouting, pid))
    const youthIds = ids.filter(isYouth)
    const youthKs = youthIds.map((pid) => knowledgeOf(scouting, pid))
    const mean = (arr: number[]): number => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0)
    return {
      id, label, ...(nation ? { nation } : {}),
      avgKnowledge: mean(ks), youthAvgKnowledge: mean(youthKs),
      playerCount: ids.length, youthCount: youthIds.length, scoutNames,
    }
  }
  const leagueCoverage = competitions
    .map((c) => coverageRow(c.id, c.id === 'nhl' ? 'Our league' : c.id === 'ahl' ? 'Farm league' : (competitionMeta.find((m) => m.id === c.id)?.name ?? compLabel(c.id)), c.nation, c.teamIds, scoutsOnLeague.get(c.id) ?? []))
    .filter((r) => r.playerCount > 0)
  const nationCoverage = [...nationSet].sort().map((n) => {
    const teamIds = new Set<string>()
    for (const c of competitions) if (c.nation === n) for (const t of c.teamIds) teamIds.add(t)
    return coverageRow(n, n, n, [...teamIds], scoutsOnNation.get(n) ?? [])
  }).filter((r) => r.playerCount > 0)

  const scoutMarketRows: import('./views').ScoutMarketRow[] = scoutMarket.map((c) => ({
    id: c.id, name: c.name, rating: c.rating, judgment: c.judgment,
    ...(c.specialtyNation ? { specialtyNation: c.specialtyNation } : {}),
    salary: c.salary,
  }))
  const nextOpponentName = nextOpponentId ? (teams.get(nextOpponentId as TeamId)?.name ?? null) : null

  // World knowledge — average across players we have a read on, EXCLUDING our own
  // roster (always 100%, would otherwise inflate the department KPI).
  const ownRoster = new Set((teams.get(ctx.userTeamId)?.roster ?? []).map((id) => id as string))
  const knownVals = scouting.knowledge.filter(([id, k]) => k > 0 && !ownRoster.has(id)).map(([, k]) => k)
  const worldKnowledge = knownVals.length ? Math.round(knownVals.reduce((a, b) => a + b, 0) / knownVals.length) : 0

  // Roster needs — which position GROUPS the user is thin on NHL-quality bodies.
  // A find that fills a need is flagged and floated to the top of the Centre.
  const groupOf = (pos: string): 'C' | 'W' | 'D' | 'G' =>
    pos === 'G' ? 'G' : (pos === 'D' || pos === 'LD' || pos === 'RD') ? 'D' : pos === 'C' ? 'C' : 'W'
  const GROUP_LABEL: Record<'C' | 'W' | 'D' | 'G', string> = { C: 'Centre', W: 'Wing', D: 'Defense', G: 'Goaltending' }
  const needGroups = rosterNeedGroups([...ownRoster].flatMap((id) => {
    const p = players.get(id as PlayerId)
    return p ? [{ position: p.position, overall: ratedOverall(p) }] : []
  }))
  const rosterNeeds = [...needGroups].map((g) => GROUP_LABEL[g])

  // Scouting Centre — the surfaced finds (fills over the career).
  const teamAbbrOf = new Map<string, string>()
  for (const [, team] of teams) for (const id of team.roster) teamAbbrOf.set(id as string, team.abbreviation)
  const shortlistSet = new Set(scouting.shortlist ?? [])
  // The user's squad, fully known — every find is judged against it (playtest #17).
  const userTeam = teams.get(ctx.userTeamId)
  const userRosterPlayers: Player[] = (userTeam?.roster ?? [])
    .map((id) => players.get(id))
    .filter((p): p is Player => p !== undefined)
  const recommendations: import('./views').ScoutFindView[] = []
  // Out for a second look: off the desk until the scout is back.
  const relookOut = new Map((scouting.relook ?? []).map((x) => [x.playerId, x.sent]))
  const todayISO = dayToDateISO(ctx.year, ctx.day)
  for (const r of scouting.recommendations ?? []) {
    const p = players.get(r.playerId as PlayerId)
    if (!p) continue
    if (relookOut.has(r.playerId) && !shortlistSet.has(r.playerId)) continue
    const recK = knowledgeOf(scouting, r.playerId)
    const potStars = overallToStars(scoutedCeilingK(p, recK, accFor(r.playerId)))
    // WHY the grade: the flagging scout's own pros/cons (his id seeds the voice),
    // plus 1–2 notes weighing the find against OUR roster and coach's system.
    const { pros, cons } = reportProsCons(p, recK, r.scoutId ?? r.scoutName)
    const fitNotes = buildSquadFitNotes({
      prospect: p,
      potentialStars: potStars,
      userRoster: userRosterPlayers,
      ...(userTeam ? { tactics: userTeam.tactics } : {}),
      ...(userTeam?.coachSystem ? { coachSystem: userTeam.coachSystem } : {}),
      currentYear: ctx.year,
    })
    recommendations.push({
      ...badge(p),
      age: p.age,
      position: p.position,
      teamAbbr: teamAbbrOf.get(r.playerId) ?? 'FA',
      ...(p.nationality !== undefined ? { nationality: p.nationality } : {}),
      currentStars: overallToStars(Math.round(seenCurrent(ratedOverall(p), recK, r.playerId, accFor(r.playerId)).currentSeen)),
      potentialStars: potStars,
      knowledge: Math.round(recK),
      grade: r.grade,
      reason: r.reason,
      scoutName: r.scoutName,
      foundDate: r.foundDate,
      fitsNeed: needGroups.has(groupOf(p.position)),
      draftEligible: draftProspectIds.has(r.playerId),
      pros,
      cons,
      fitNotes,
      ...(shortlistSet.has(r.playerId)
        ? { shortlisted: true }
        : { expiresInDays: Math.max(0, REPORT_SHELF_DAYS[r.grade] - daysBetweenISO(r.foundDate, todayISO)) }),
      ...(r.secondLook ? { secondLook: true } : {}),
      ...(ctx.draftRankById?.[r.playerId] !== undefined ? { draftLabel: draftRoundLabel(ctx.draftRankById[r.playerId]) } : {}),
    })
  }
  const supply = supplyLine(scouting.assignments)
  const waitingNow = recommendations.filter((r) => !r.shortlisted).length
  const reportSupply = {
    ...supply,
    deskRoom: deskRoom(waitingNow),
    secondLooks: [...relookOut].flatMap(([pid, sent]) => {
      const p = players.get(pid as PlayerId)
      return p && !shortlistSet.has(pid) ? [{ playerId: pid, name: p.name, dueInDays: Math.max(0, SECOND_LOOK_DAYS - daysBetweenISO(sent, todayISO)) }] : []
    }),
  }
  const recRank = { 'A+': 0, A: 1, B: 2, C: 3 }
  // Need-fillers float up (within grade), then by potential.
  recommendations.sort((a, b) =>
    (a.fitsNeed === b.fitsNeed ? 0 : a.fitsNeed ? -1 : 1) ||
    recRank[a.grade] - recRank[b.grade] || b.potentialStars - a.potentialStars)

  // Per-team knowledge summary
  const teamKnowledge: TeamKnowledgeSummary[] = []
  for (const [tid, team] of teams) {
    if (!team.roster.length) continue
    const knowledges = team.roster.map((id) => knowledgeOf(scouting, id as string))
    const avg = Math.round(knowledges.reduce((s, k) => s + k, 0) / knowledges.length)
    teamKnowledge.push({
      teamId: tid as string,
      teamName: team.name,
      teamAbbr: team.abbreviation,
      avgKnowledge: avg,
    })
  }
  teamKnowledge.sort((a, b) => b.avgKnowledge - a.avgKnowledge)

  // ── The GM's watch list (C1) ─────────────────────────────────────────────
  // Not a list of "players whose knowledge went up" — that is the game telling
  // you who to care about. This is only ever what the GM pinned himself, and it
  // reports what the pin has BOUGHT: knowledge then vs knowledge now, who has
  // filed on him, and whether the read has hardened enough to act on.
  const scoutNameById = new Map(scouting.assignments.map((a) => [a.scoutId, a.name]))
  const sawByPlayer = new Map<string, string[]>()
  for (const [sid, pids] of scouting.scoutHistory ?? []) {
    const nm = scoutNameById.get(sid)
    if (!nm) continue
    for (const pid of pids) {
      const arr = sawByPlayer.get(pid)
      if (arr) arr.push(nm)
      else sawByPlayer.set(pid, [nm])
    }
  }
  const yearsWord = (n: number): string => (n <= 0 ? 'expiring' : n === 1 ? '1 yr left' : `${n} yrs left`)
  const watchList: import('./views').WatchListRow[] = []
  for (const w of scouting.watchList ?? []) {
    const p = players.get(w.playerId as PlayerId)
    if (!p) continue
    const k = ownRoster.has(w.playerId) ? 100 : knowledgeOf(scouting, w.playerId)
    const hasRead = k >= SCOUT_SEEN_THRESHOLD
    const gained = Math.round(k - w.knowledgeAtAdd)
    const scoutNames = [...new Set(sawByPlayer.get(w.playerId) ?? [])]
    const progressNote =
      !hasRead && gained <= 1
        ? 'No real read yet — nobody has been close enough often enough.'
      : !hasRead
        ? `Building a file — ${gained} points of read since you pinned him, still short of an opinion.`
      : gained >= 25
        ? `Your staff has done the work: ${gained} points of read since you pinned him.`
      : gained > 0
        ? `${gained} points sharper than the day you pinned him.`
        : 'Read is holding steady — he is being watched, not studied.'
    watchList.push({
      playerId: w.playerId,
      name: p.name,
      position: p.position,
      age: p.age,
      teamAbbr: teamAbbrOf.get(w.playerId) ?? 'FA',
      ...(p.nationality !== undefined ? { nationality: p.nationality } : {}),
      ...(p.faceId !== undefined ? { faceId: p.faceId } : {}),
      currentStars: hasRead ? overallToStars(Math.round(seenCurrent(ratedOverall(p), k, w.playerId, accFor(w.playerId)).currentSeen)) : null,
      potentialStars: hasRead ? overallToStars(scoutedCeilingK(p, k, accFor(w.playerId))) : null,
      knowledge: Math.round(k),
      knowledgeAtAdd: Math.round(w.knowledgeAtAdd),
      addedDate: w.addedDate,
      ...(w.note ? { note: w.note } : {}),
      scoutNames,
      contractLabel: teamAbbrOf.has(w.playerId) ? yearsWord(p.contract.yearsRemaining) : 'Free agent',
      draftEligible: draftProspectIds.has(w.playerId),
      ...(ctx.draftRankById?.[w.playerId] !== undefined ? { draftLabel: draftRoundLabel(ctx.draftRankById[w.playerId]) } : {}),
      progressNote,
    })
  }
  // Least-known first: the list should point at the work still to do.
  watchList.sort((a, b) => a.knowledge - b.knowledge || a.name.localeCompare(b.name))

  const briefing = buildScoutingBriefing({
    scouting, players, teams, competitions, leagueCoverage, nationCoverage,
    scouts, recommendations, watchList, draftProspectIds, rosterNeeds, needGroups,
    groupOf, groupLabel: GROUP_LABEL, ownRoster,
    ...(ctx.scoutBoards ? { scoutBoards: ctx.scoutBoards } : {}),
    todayISO: ctx.todayISO ?? '',
  })

  return {
    scouts,
    teams: teamsOpts,
    divisions: divisionsOpts,
    nations,
    competitions: competitionsOpts,
    nextOpponentName,
    scoutedNations,
    worldKnowledge,
    activeScouts,
    recommendations,
    dismissedCount: (scouting.dismissed ?? []).length,
    reportSupply,
    rosterNeeds,
    hasDraftClass: draftProspectIds.size > 0,
    leagueCoverage,
    nationCoverage,
    teamKnowledge,
    watchList,
    watchCap: MAX_WATCH_LIST,
    briefing,
    scoutMarket: scoutMarketRows,
    maxScouts: ctx.maxScouts,
  }
}

/* ────────────────────────── AHL farm system views ────────────────────────── */

/** Context for AHL view builders — extends the base with AHL-specific maps. */
export interface AhlViewCtx {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  ahlSchedule: ScheduledGame[]
  ahlStandingsSorted: Standing[]
  /** The user's AHL affiliate team id, if any. */
  userAhlTeamId: TeamId | null
  /** See ViewCtx.dealYear. Optional. */
  dealYear?: number
  /** See ViewCtx.playoffs. Optional. */
  playoffs?: boolean
}

/**
 * Build the AHL league-wide standings.
 * Reuses `standingRowView` shape (same fields) but reads from ahlSchedule.
 */
export function buildAhlStandingsView(ctx: AhlViewCtx): AhlStandingsView {
  const rows: StandingRowView[] = ctx.ahlStandingsSorted.map((s) => {
    const team = ctx.teams.get(s.teamId)
    if (!team) return null
    // Compute streak/lastFive from AHL schedule.
    const results: Array<'W' | 'L' | 'O'> = []
    for (const g of ctx.ahlSchedule) {
      if (!g.result) continue
      const home = g.homeTeamId === s.teamId
      if (!home && g.awayTeamId !== s.teamId) continue
      const us = home ? g.result.homeGoals : g.result.awayGoals
      const them = home ? g.result.awayGoals : g.result.homeGoals
      results.push(us > them ? 'W' : g.result.decidedBy === 'regulation' ? 'L' : 'O')
    }
    const streak = results.length === 0
      ? '—'
      : (() => {
          const last = results[results.length - 1]
          let n = 0
          for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++
          return `${last}${n}`
        })()
    const lastFive = results.slice(-5).join('')
    return {
      teamId: s.teamId as string,
      name: team.name,
      abbreviation: team.abbreviation,
      gamesPlayed: s.gamesPlayed,
      wins: s.wins,
      losses: s.losses,
      overtimeLosses: s.overtimeLosses,
      points: s.points,
      goalsFor: s.goalsFor,
      goalsAgainst: s.goalsAgainst,
      streak,
      lastFive,
    } satisfies StandingRowView
  }).filter((r): r is StandingRowView => r !== null)
  return { rows }
}

/**
 * Build the user's AHL affiliate squad view.
 * Uses simplified stats (AHL gp only — no totals/skaterLine available for AHL players).
 */
export function buildAhlSquadView(
  ctx: AhlViewCtx,
  ahlGp: Map<PlayerId, number>,
  ahlTotals?: Map<PlayerId, import('@engine/shared/outcome').GamePlayerStat>,
): AhlSquadView {
  if (!ctx.userAhlTeamId) {
    return { teamName: 'No Affiliate', teamId: '', rows: [], rosterCount: 0, hasAffiliate: false }
  }
  const ahlTeam = ctx.teams.get(ctx.userAhlTeamId)
  if (!ahlTeam) {
    return { teamName: 'No Affiliate', teamId: ctx.userAhlTeamId as string, rows: [], rosterCount: 0, hasAffiliate: false }
  }
  const order: Record<Position, number> = { C: 0, W: 1, D: 2, G: 3 }
  const rows: SquadRowView[] = ahlTeam.roster
    .map((id): SquadRowView | null => {
      const p = ctx.players.get(id)
      if (!p) return null
      const gp = ahlGp.get(id) ?? 0
      // Farm production from the accumulated AHL totals (goals/assists/…), so the
      // Statistics view shows real numbers instead of a row of zeros. PP/PK aren't
      // split at the farm level — everything is even-strength here.
      const t = ahlTotals?.get(id)
      const skaterLine: SkaterSeasonLine | null = p.position !== 'G'
        ? {
            gamesPlayed: gp,
            goals: t?.goals ?? 0,
            assists: t?.assists ?? 0,
            points: (t?.goals ?? 0) + (t?.assists ?? 0),
            plusMinus: t?.plusMinus ?? 0,
            penaltyMinutes: t?.penaltyMinutes ?? 0,
            shots: t?.shots ?? 0,
            toiPerGame: t && gp > 0 ? Math.round(t.toi / gp) : 0,
            ppGoals: 0,
            ppAssists: 0,
          }
        : null
      const gaGp = t ? gp : 0
      const goalieLine = p.position === 'G'
        ? {
            gamesPlayed: gp,
            wins: 0,
            losses: 0,
            savePct: t && t.shotsAgainst > 0 ? t.saves / t.shotsAgainst : 0,
            goalsAgainstAverage: gaGp > 0 ? (t!.goalsAgainst / gaGp) : 0,
            shutouts: 0,
            saves: t?.saves ?? 0,
            shotsAgainst: t?.shotsAgainst ?? 0,
          }
        : null
      const b = badge(p)
      return {
        ...b,
        tier: 'ahl',
        role: p.role,
        handedness: p.handedness,
        positions: eligiblePositions(p),
        condition: Math.round(100 - Math.max(0, Math.min(100, p.fatigue))),
        morale: Math.round(p.morale),
        form: Math.round(p.form),
        injury: injuryView(p),
        contract: {
          salary: p.contract.salary,
          yearsRemaining: p.contract.yearsRemaining,
          expiryYear: contractExpiryYear(p.contract, ctx.dealYear),
          noTradeClause: p.contract.noTradeClause,
          twoWay: p.contract.twoWay,
        },
        lineLabel: '—',
        potentialStars: overallToStars(agedPotential(p)),
        skater: skaterLine,
        goalie: goalieLine,
        scratched: false,
        gameRatingForm: '',
        avgRating: 0,
      }
    })
    .filter((r): r is SquadRowView => r !== null)
    .sort((a, b) => order[a.position] - order[b.position] || b.overall - a.overall)

  return {
    teamName: ahlTeam.name,
    teamId: ctx.userAhlTeamId as string,
    rows,
    rosterCount: rows.length,
    hasAffiliate: true,
  }
}

/* ────────────────────────── calendar ────────────────────────── */

/**
 * Extra context the calendar builder needs beyond the base ViewCtx.
 * These fields are all available on the Career without extra cost.
 */
export interface CalendarCtx extends ViewCtx {
  /** Day of the trade deadline (floor(lastMatchDay * 0.75)). */
  deadlineDay: number
  /** First match day of the playoffs (null when still regular season or not started). */
  playoffsStartDay: number | null
  /** Scheduled GM interviews to mark on the calendar. */
  interviewDates?: Array<{ dateISO: string; label: string }>
  /** Extra dated beats (summer tentpoles: FA opening, camps, cut day). */
  extraKeyDates?: Array<{ dateISO: string; label: string }>
  /** The current in-world date (offseason-aware) — anchors the default month. */
  todayISO?: string
  /** Multi-day windows (seasonSpans) to paint on the grid. */
  spans?: CalendarSpan[]
}

/**
 * Build the CalendarView for the user's club.
 * - One 'game' entry per user fixture.
 * - Key-date entries for: season start, trade deadline, playoffs start (when known), season end.
 * - Sorted chronologically by dateISO.
 */
export function buildCalendarView(ctx: CalendarCtx): CalendarView {
  const entries: CalendarEntry[] = []
  for (const k of ctx.extraKeyDates ?? []) {
    entries.push({ kind: 'keydate', dateISO: k.dateISO, label: k.label })
  }

  // ── user fixtures ──
  const userGames = ctx.schedule.filter(
    (g) => g.homeTeamId === ctx.userTeamId || g.awayTeamId === ctx.userTeamId
  )
  const nextGame = userGames.find((g) => !g.result)

  for (const g of userGames) {
    const home = g.homeTeamId === ctx.userTeamId
    const opp = ctx.teams.get(home ? g.awayTeamId : g.homeTeamId)
    if (!opp) continue
    const won =
      g.result !== null &&
      (home ? g.result.homeGoals > g.result.awayGoals : g.result.awayGoals > g.result.homeGoals)
    const result = g.result
      ? {
          homeGoals: g.result.homeGoals,
          awayGoals: g.result.awayGoals,
          won,
          decidedBy: g.result.decidedBy,
        }
      : null
    entries.push({
      kind: 'game',
      dateISO: dayToDateISO(ctx.year, g.day),
      day: g.day,
      gameId: g.id as string,
      opponentAbbr: opp.abbreviation,
      opponentName: opp.name,
      home,
      result,
      isNext: g === nextGame,
      ...(g.outdoor ? { outdoor: true as const } : {}),
    })
  }

  // ── key dates ──
  // The NHL-style season cadence, derived from the schedule span (presentational
  // only — these markers don't change the schedule or the sim).
  const allDays = ctx.schedule.map((g) => g.day)
  if (allDays.length > 0) {
    const firstDay = Math.min(...allDays)
    const lastDay = Math.max(...allDays)

    // Pre-season: training camp (the summer beat list owns the exact date, so
    // only add the legacy marker when no extra key dates were provided).
    if (!ctx.extraKeyDates?.length) {
      entries.push({ kind: 'keydate', dateISO: campDateISO(ctx.year, 1), label: 'Training Camp Opens' })
    }
    entries.push({ kind: 'keydate', dateISO: dayToDateISO(ctx.year, firstDay), label: 'Season Begins' })

    // Holiday roster freeze (late December) — a span when spans are supplied.
    if (!ctx.spans?.length) entries.push({ kind: 'keydate', dateISO: `${ctx.year}-12-19`, label: 'Holiday Roster Freeze' })

    // All-Star break ~55% through the season (early February in a real schedule).
    const asbDay = allStarBreakDay(firstDay, lastDay)
    entries.push({ kind: 'keydate', dateISO: dayToDateISO(ctx.year, asbDay), label: 'All-Star Break' })

    // Trade deadline.
    if (ctx.deadlineDay > 0) {
      entries.push({ kind: 'keydate', dateISO: dayToDateISO(ctx.year, ctx.deadlineDay), label: 'Trade Deadline' })
    }

    entries.push({ kind: 'keydate', dateISO: dayToDateISO(ctx.year, lastDay), label: 'Regular Season Ends' })

    // Playoffs start (if known — first day after all regular-season games).
    if (ctx.playoffsStartDay !== null) {
      entries.push({ kind: 'keydate', dateISO: dayToDateISO(ctx.year, ctx.playoffsStartDay), label: 'Playoffs Begin' })
    }

    // Offseason tentpoles (next calendar year) — the SAME dates the summer
    // clock stamps its beats with (PHASE 0): lottery → combine → awards →
    // draft → dev camp → free agency.
    // The lottery and the combine follow the Final, so their days are marked once it is over.
    entries.push({ kind: 'keydate', dateISO: `${ctx.year + 1}-06-18`, label: 'Awards Night' })
    entries.push({ kind: 'keydate', dateISO: draftDateISO(ctx.year + 1), label: 'Entry Draft' })
    entries.push({ kind: 'keydate', dateISO: faDateISO(ctx.year + 1, 0), label: 'Free Agency Opens' })
  } else if (ctx.deadlineDay > 0) {
    entries.push({ kind: 'keydate', dateISO: dayToDateISO(ctx.year, ctx.deadlineDay), label: 'Trade Deadline' })
  }

  // ── scheduled GM interviews ──
  for (const iv of ctx.interviewDates ?? []) {
    entries.push({ kind: 'keydate', dateISO: iv.dateISO, label: iv.label })
  }

  entries.sort((a, b) => a.dateISO.localeCompare(b.dateISO))

  return {
    year: ctx.year,
    entries,
    ...(ctx.todayISO ? { todayISO: ctx.todayISO } : {}),
    ...(ctx.spans && ctx.spans.length > 0 ? { spans: ctx.spans } : {}),
  }
}

/* ────────────────────────── data hub (xG analytics) ────────────────────────── */

/**
 * Helper: compute a league percentile (0–100) for a value within an array of
 * values. High `pctile` = good if `higherIsBetter`, else reversed.
 *
 * The percentile is defined as: fraction of OTHER teams that score WORSE than
 * this team, scaled to 0–100, then rounded. A team at the very top gets 100.
 */
function pctile(value: number, allValues: number[], higherIsBetter: boolean): number {
  const total = allValues.length
  if (total <= 1) return 50
  let countWorse = 0
  for (const v of allValues) {
    if (higherIsBetter ? v < value : v > value) countWorse++
  }
  return Math.round((countWorse / (total - 1)) * 100)
}

/**
 * Build the Data Hub analytics view.
 *
 * @param ctx          standard view context (standings, totals, teams, players)
 * @param specialTeams accumulated special-teams entries (from Career.specialTeams)
 * @param nhlTeamIds   set of NHL-tier team ids (exclude AHL teams)
 */
export function buildDataHubView(
  ctx: ViewCtx,
  specialTeams: SpecialTeamsEntries,
  nhlTeamIds: ReadonlySet<string>
): DataHubView {
  // ── Finalize special teams ──
  const stMap = new Map(finalizeSpecialTeams(specialTeams).map((r) => [r.teamId, r]))

  // ── Per-team totals aggregated from player stats ──
  // We sum goalsFor, goalsAgainst, shots, shotsAgainst, xGF, xGA from player-stat map.
  // gamesPlayed comes from standings (league-authoritative source).
  // The club's own time: players' ice time counts every man on the ice, so the
  // skaters' sum is five times the clock and the goalies' sum is the clock. The
  // attack is measured on the skaters' time and the defence on the goalies': a
  // traded man brings both his numbers and his minutes with him. Goals for and
  // against are the club's own from the standings, so they stay with the club
  // and the ones into an empty net count.

  // Aggregate from player stat totals into per-team buckets.
  const teamBuckets = new Map<
    string,
    { shots: number; shotsAgainst: number; xgf: number; xga: number; skaterSec: number; goalieSec: number }
  >()

  const ensureBucket = (tid: string) => {
    if (!teamBuckets.has(tid)) {
      teamBuckets.set(tid, { shots: 0, shotsAgainst: 0, xgf: 0, xga: 0, skaterSec: 0, goalieSec: 0 })
    }
    return teamBuckets.get(tid)!
  }

  // Map player → their team (current roster membership only — once a player moves
  // their old stats stay in totals under the new team; it's an acceptable
  // approximation for mid-season analytics).
  const playerTeam = new Map<string, string>()
  for (const [tid, team] of ctx.teams) {
    if (!nhlTeamIds.has(tid as string)) continue
    for (const pid of team.roster) {
      playerTeam.set(pid as string, tid as string)
    }
  }

  for (const [pid, s] of ctx.totals) {
    const tid = playerTeam.get(pid as string)
    if (!tid) continue
    const bk = ensureBucket(tid)
    // Skaters contribute xGF and shots
    if (s.shots > 0 || (s.xg ?? 0) > 0) {
      bk.shots += s.shots
      bk.xgf += s.xg ?? 0
    }
    if (ctx.players.get(pid)?.position === 'G') bk.goalieSec += s.toi
    else bk.skaterSec += s.toi
    // Goalies contribute the other side
    if (s.shotsAgainst > 0 || (s.xgAgainst ?? 0) > 0) {
      bk.shotsAgainst += s.shotsAgainst
      bk.xga += s.xgAgainst ?? 0
    }
  }

  // ── Build per-team rows ──
  const standingsMap = new Map(ctx.standingsSorted.map((s) => [s.teamId as string, s]))

  // A game lasts a little over an hour: the league's overtime, shared out.
  let leagueSec = 0, leagueGames = 0
  for (const [tid, bk] of teamBuckets) { leagueSec += bk.goalieSec; leagueGames += standingsMap.get(tid)?.gamesPlayed ?? 0 }
  const gameSec = leagueSec > 0 && leagueGames > 0 ? leagueSec / leagueGames : 3600

  const teamRows: TeamAnalyticsRow[] = []
  for (const [tid, team] of ctx.teams) {
    if (!nhlTeamIds.has(tid as string)) continue
    const bk = teamBuckets.get(tid as string)
    const standing = standingsMap.get(tid as string)
    const gp = standing?.gamesPlayed ?? 0
    const rate = (n: number, sec: number): number => (sec > 0 ? Math.round(((n * 3600) / sec) * 100) / 100 : 0)
    const attack = (n: number): number => rate(n, (bk?.skaterSec ?? 0) / 5)
    const defence = (n: number): number => rate(n, bk?.goalieSec ?? 0)

    const st = stMap.get(tid as string)
    teamRows.push({
      teamId: tid as string,
      teamName: team.name,
      teamAbbr: team.abbreviation,
      gamesPlayed: gp,
      gfPer60: rate(standing?.goalsFor ?? 0, gp * gameSec),
      gaPer60: rate(standing?.goalsAgainst ?? 0, gp * gameSec),
      xgfPer60: attack(bk?.xgf ?? 0),
      xgaPer60: defence(bk?.xga ?? 0),
      shotsPer60: attack(bk?.shots ?? 0),
      shotsAgainstPer60: defence(bk?.shotsAgainst ?? 0),
      ppPct: st?.ppPct ?? 0,
      pkPct: st?.pkPct ?? 0,
      // percentiles filled in below
      gfPctile: 0,
      gaPctile: 0,
      xgfPctile: 0,
      xgaPctile: 0,
      shotsPctile: 0,
      shotsAgainstPctile: 0,
      ppPctile: 0,
      pkPctile: 0,
    })
  }

  // ── Compute percentiles ──
  const allGf = teamRows.map((r) => r.gfPer60)
  const allGa = teamRows.map((r) => r.gaPer60)
  const allXgf = teamRows.map((r) => r.xgfPer60)
  const allXga = teamRows.map((r) => r.xgaPer60)
  const allShots = teamRows.map((r) => r.shotsPer60)
  const allShotsA = teamRows.map((r) => r.shotsAgainstPer60)
  const allPp = teamRows.map((r) => r.ppPct)
  const allPk = teamRows.map((r) => r.pkPct)

  for (const row of teamRows) {
    row.gfPctile = pctile(row.gfPer60, allGf, true)
    row.gaPctile = pctile(row.gaPer60, allGa, false) // lower GA = better
    row.xgfPctile = pctile(row.xgfPer60, allXgf, true)
    row.xgaPctile = pctile(row.xgaPer60, allXga, false)
    row.shotsPctile = pctile(row.shotsPer60, allShots, true)
    row.shotsAgainstPctile = pctile(row.shotsAgainstPer60, allShotsA, false)
    row.ppPctile = pctile(row.ppPct, allPp, true)
    row.pkPctile = pctile(row.pkPct, allPk, true)
  }

  // Sort by xGF/60 descending
  const allTeams = [...teamRows].sort((a, b) => b.xgfPer60 - a.xgfPer60)
  const userTeamRow = allTeams.find((r) => r.teamId === (ctx.userTeamId as string))
    ?? allTeams[0] ?? {
      teamId: ctx.userTeamId as string,
      teamName: '',
      teamAbbr: '',
      gamesPlayed: 0,
      gfPer60: 0, gaPer60: 0, xgfPer60: 0, xgaPer60: 0, shotsPer60: 0, shotsAgainstPer60: 0, ppPct: 0, pkPct: 0,
      gfPctile: 50, gaPctile: 50, xgfPctile: 50, xgaPctile: 50, shotsPctile: 50, shotsAgainstPctile: 50, ppPctile: 50, pkPctile: 50,
    }

  // ── Per-player analytics (skaters, NHL-tier only, min 5 GP) ──
  const MIN_GP = 5
  const playerRows: PlayerAnalyticsRow[] = []

  const teamAbbrOf = (pid: string): string => {
    const tid = playerTeam.get(pid)
    return tid ? (ctx.teams.get(tid as TeamId)?.abbreviation ?? 'FA') : 'FA'
  }

  for (const [pid, s] of ctx.totals) {
    const p = ctx.players.get(pid)
    if (!p || p.position === 'G') continue
    const tid = playerTeam.get(pid as string)
    if (!tid) continue // not on an NHL-tier roster
    const gp = ctx.gp.get(pid) ?? 0
    if (gp < MIN_GP) continue

    const toiH = s.toi / 3600
    const per60 = (n: number): number => (toiH > 0 ? Math.round((n / toiH) * 100) / 100 : 0)

    const xg = s.xg ?? 0
    const xA = s.xA ?? 0
    const shootPct = s.shots > 0 ? s.goals / s.shots : 0
    const finishing = Math.round((s.goals - xg) * 100) / 100

    playerRows.push({
      playerId: pid as string,
      name: p.name,
      teamAbbr: teamAbbrOf(pid as string),
      position: p.position,
      gamesPlayed: gp,
      xgPer60: per60(xg),
      xAPer60: per60(xA),
      goalsPer60: per60(s.goals),
      shootingPct: Math.round(shootPct * 1000) / 1000,
      finishing,
    })
  }

  const xgLeaders = [...playerRows]
    .sort((a, b) => b.xgPer60 - a.xgPer60)
    .slice(0, 20)

  const finishingLeaders = [...playerRows]
    .sort((a, b) => b.finishing - a.finishing)
    .slice(0, 20)

  return {
    userTeam: userTeamRow,
    allTeams,
    xgLeaders,
    finishingLeaders,
  }
}

/**
 * Build a team-focused Data Hub view for one club, with extended player stats
 * covering PP/PK and physical play for the category tabs.
 */
export function buildTeamDataHubView(
  ctx: ViewCtx,
  specialTeams: SpecialTeamsEntries,
  nhlTeamIds: ReadonlySet<string>,
  teamId: string
): TeamDataHubView {
  // Re-use the existing builder for the full league data (percentiles etc.)
  const league = buildDataHubView(ctx, specialTeams, nhlTeamIds)
  const team = league.allTeams.find((r) => r.teamId === teamId)
    ?? league.allTeams[0]
    ?? league.userTeam

  // Find the target team's special-teams record
  const stFinalized = finalizeSpecialTeams(specialTeams)
  const stTeam = stFinalized.find((r) => r.teamId === teamId)

  // Rank PP% and PK% (sorted desc by PP% in finalizeSpecialTeams)
  const ppRank = stFinalized.findIndex((r) => r.teamId === teamId) + 1
  const pkRank = [...stFinalized].sort((a, b) => b.pkPct - a.pkPct)
    .findIndex((r) => r.teamId === teamId) + 1

  const specialTeamsData: TeamDataHubView['specialTeams'] = {
    ppGoals: stTeam?.ppGoals ?? 0,
    ppOpportunities: stTeam?.ppOpportunities ?? 0,
    ppPct: stTeam?.ppPct ?? 0,
    pkKills: stTeam?.pkKills ?? 0,
    timesShorthanded: stTeam?.timesShorthanded ?? 0,
    pkPct: stTeam?.pkPct ?? 0,
    ppRank: ppRank > 0 ? ppRank : stFinalized.length,
    pkRank: pkRank > 0 ? pkRank : stFinalized.length,
  }

  // Build player → team map for NHL-tier roster
  const playerTeam = new Map<string, string>()
  for (const [tid, t] of ctx.teams) {
    if (!nhlTeamIds.has(tid as string)) continue
    for (const pid of t.roster) {
      playerTeam.set(pid as string, tid as string)
    }
  }

  // Collect skaters and goalies on this team
  const targetTeam = ctx.teams.get(teamId as TeamId)
  const rosterSet = new Set<string>(
    (targetTeam?.roster ?? []).map((id) => id as string)
  )

  const players: TeamPlayerAnalyticsRow[] = []
  const goalies: GoalieAnalyticsRow[] = []
  const allGoalies: GoalieAnalyticsRow[] = []

  const MIN_GP = 1

  for (const [pid, s] of ctx.totals) {
    const p = ctx.players.get(pid)
    if (!p) continue
    const tid = playerTeam.get(pid as string)
    if (!tid) continue // not on any NHL roster
    const gp = ctx.gp.get(pid) ?? 0
    if (gp < MIN_GP) continue

    const toiH = s.toi / 3600
    const per60 = (n: number): number => (toiH > 0 ? Math.round((n / toiH) * 100) / 100 : 0)
    const abbr = (ctx.teams.get(tid as TeamId)?.abbreviation ?? 'FA')

    if (p.position === 'G') {
      const sa = s.shotsAgainst
      const saves = s.saves
      const ga = s.goalsAgainst
      const goalieRow: GoalieAnalyticsRow = {
        playerId: pid as string,
        name: p.name,
        teamAbbr: abbr,
        gamesPlayed: gp,
        wins: ctx.goalieWins.get(pid) ?? 0,
        losses: ctx.goalieLosses.get(pid) ?? 0,
        savePct: sa > 0 ? saves / sa : 0,
        gaa: toiH > 0 ? (ga * 60) / toiH : 0,
        saves,
        shotsAgainst: sa,
      }
      allGoalies.push(goalieRow)
      if (rosterSet.has(pid as string)) {
        goalies.push(goalieRow)
      }
    } else {
      const xg = s.xg ?? 0
      const xA = s.xA ?? 0
      const shootPct = s.shots > 0 ? s.goals / s.shots : 0
      const finishing = Math.round((s.goals - xg) * 100) / 100
      const ppG = ctx.ppGoals.get(pid) ?? 0
      const ppA = ctx.ppAssists.get(pid) ?? 0

      if (rosterSet.has(pid as string)) {
        players.push({
          playerId: pid as string,
          name: p.name,
          teamAbbr: abbr,
          position: p.position,
          gamesPlayed: gp,
          xgPer60: per60(xg),
          xAPer60: per60(xA),
          goalsPer60: per60(s.goals),
          shootingPct: Math.round(shootPct * 1000) / 1000,
          finishing,
          plusMinus: s.plusMinus,
          ppGoals: ppG,
          ppAssists: ppA,
          ppPoints: ppG + ppA,
          shPoints: (ctx.shGoals?.get(pid) ?? 0) + (ctx.shAssists?.get(pid) ?? 0),
          pkToiPerGame: gp > 0 ? Math.round((s.pkToi ?? 0) / gp) : 0,
          blockedShots: s.blockedShots,
          takeaways: s.takeaways,
        })
      }
    }
  }

  allGoalies.sort((a, b) => b.savePct - a.savePct)

  return {
    team,
    specialTeams: specialTeamsData,
    players,
    goalies,
    allTeams: league.allTeams,
    allGoalies,
  }
}
