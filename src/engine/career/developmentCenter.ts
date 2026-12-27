/**
 * Development Center: the org's young / high-upside players gathered across the
 * NHL roster and the AHL affiliate, each with a fog-aware current/potential read,
 * a projection tier and a plain-English development note.
 *
 * Descriptive only; deterministic; no Rng. Mirrors how the AGM report folds the
 * affiliate pool in (see career.getReport). The career layer decides fog by
 * passing already-judged stars; here we work from the true player for the note.
 */

import type { Player } from '@domain'
import { agedPotential, ratedOverall } from '@engine/ratings/composites'
import { ceilingRoleShort } from '@engine/league/draftRankings'
import { canonicalLeagueKey } from '@engine/league/leagueStrength'
import { buildProgressRows } from './progressView'
import { ARCHETYPE_META, classifyArchetype } from '@engine/league/archetypes'
import type { ArchetypeInfo } from './views'

/** Player type on an org prospect's row (own players: no fog). */
function typeOf(p: Player): ArchetypeInfo {
  const r = classifyArchetype(p)
  return { key: r.archetype, label: ARCHETYPE_META[r.archetype].label, descriptors: r.descriptors }
}
import { projectionTier, TIER_LABELS, type ProjectionTier } from './scoutReport'

/** Where his development is heading this summer if the season goes on like this (devPath.ts
 *  developmentOutlook; 'capped' = no room left to his ceiling). Keys, worded by the renderer. */
export interface DevelopmentOutlookView {
  kind: import('@engine/league/devPath').OutlookKind | 'capped'
  reason: import('@engine/league/devPath').OutlookReason
  /** Games he has played, of the games his club has played. */
  games: number
  clubGames: number
}

export interface DevelopmentRow {
  playerId: string
  name: string
  position: string
  age: number
  /** Where the player currently plays: 'NHL' (user club), 'AHL' (affiliate), or
   *  'Junior' (rights held but playing outside the pro ranks). */
  location: 'NHL' | 'AHL' | 'Junior'
  /** Club he currently skates for, when it's not the NHL/AHL pair (junior etc.). */
  clubAbbrev?: string
  /** NCAA class year (1 freshman … 4 senior) for a college player. Additive. */
  collegeClass?: number
  currentStars: number
  potentialStars: number
  tier: ProjectionTier
  tierLabel: string
  /** Projected ceiling role, e.g. "First-line F", "Top-pair D" — a real role,
   *  never a vague "Prospect". */
  projection: string
  /** Remaining upside, 0–5 (potentialStars − currentStars, floored at 0). */
  upside: number
  /** Short development note (next step / outlook). */
  note: string
  /** The forward-looking line. Absent before the season has anything to say. Additive. */
  outlook?: DevelopmentOutlookView
  faceId?: string
  /** #174: the prospect's individual development focus (a GM directive that
   *  biases his growth). Absent = under the club/team default. */
  focus?: import('@engine/league/practice').PracticeFocus
  /** Unsigned: when his rights run out, in words. */
  rightsLine?: string
  /** His rights run out at the coming deadline. */
  rightsFinal?: boolean
  /** The deadline year, for sorting. */
  rightsYear?: number
  /** A first contract can be offered to him today. */
  signable?: boolean
  /** Why it can't, when it can't. */
  signReason?: string
  /** Where he sits in the system, 1 = top of the list. */
  orgRank?: number
  /** The staff's call on an unsigned man: the key, a label and the sentence. */
  advice?: import('@engine/league/entryLevel').ProspectAdvice
  adviceLabel?: string
  adviceLine?: string
  /** The GM has told the AGM to close him. */
  agmSigns?: boolean
  /** Player type (Sniper, Playmaker...). Additive. */
  archetype?: ArchetypeInfo
}

/** A farm man worth a decision whose deal is running out. */
export interface FarmDealRow {
  playerId: string
  name: string
  position: string
  age: number
  rights: 'RFA' | 'UFA'
  /** Where the deal stands, as a short label. */
  when: string
}

/** One recommended roster move from the "ask the coach to set the roster" advice. */
export interface RosterAdviceMove {
  playerId: string
  name: string
  position: string
  /** Current/AHL ability for context. */
  currentStars: number
  /** 'callup' = bring up from the AHL; 'senddown' = send to the AHL. */
  kind: 'callup' | 'senddown'
  reason: string
  faceId?: string
}

export interface DevelopmentCenterView {
  teamName: string
  /** Count of tracked prospects. */
  count: number
  /** How many are top-tier (Star/Prospect/Key). */
  highCeiling: number
  rows: DevelopmentRow[]
  /** U23 organisation players' season progress (ability/ceiling change). */
  progress: import('./progressView').ProgressRowView[]
  /** Coach's recommended NHL roster moves (call-ups / send-downs) by ability.
   *  Empty arrays when the roster is already optimal. */
  rosterAdvice: { callUps: RosterAdviceMove[]; sendDowns: RosterAdviceMove[] }
  /** Players whose rights the club holds but who currently play OUTSIDE the
   *  NHL/AHL (junior, college, Europe). Surfaces prospects you control but who
   *  aren't on a farm roster yet. */
  systemElsewhere: DevelopmentRow[]
  /** Farm men worth keeping with a deal running out. Optional/additive. */
  farmDeals?: FarmDealRow[]
}

/** Major-junior / development leagues a prospect "ages out" of by ~20. */
const JUNIOR_LEAGUES = new Set([
  'OHL', 'WHL', 'QMJHL', 'CHL', 'USHL', 'NTDP', 'MHL', 'U20SM', 'SVKJR', 'J20', 'BCHL', 'AJHL',
])

type Pathway = 'junior' | 'college' | 'europe'
function prospectPathway(leagueAbbr: string | undefined, age: number): Pathway {
  const key = leagueAbbr ? canonicalLeagueKey(leagueAbbr) : undefined
  if (key === 'NCAA') return 'college'
  if (key && JUNIOR_LEAGUES.has(key)) return 'junior'
  if (age <= 20) return 'junior'
  return 'europe'
}

/**
 * A logical, trackable development plan for a rights-held prospect playing
 * outside the NHL/AHL: where he is on his pathway (junior/college/Europe) plus
 * the recommended next pro step based on his current ability and ceiling.
 * Example: "20, ages out of junior this year — looks AHL-ready; slot him on the
 * farm once he signs."
 */
export function systemDevPlan(
  p: Player, currentStars: number, potentialStars: number, ovr: number, leagueAbbr?: string
): string {
  if (p.injuryStatus) return 'Sidelined — development on hold until healthy.'
  const age = p.age
  const ceiling = potentialStars
  const path = prospectPathway(leagueAbbr, age)
  const league = leagueAbbr && leagueAbbr !== '—' ? leagueAbbr : path === 'college' ? 'college' : path === 'europe' ? 'Europe' : 'junior'

  // Where he is on his pathway. Two plain sentences, no em-dash chain (the
  // 2026-10 audit counted four in one line). A veteran is not "developing",
  // and a 31-year-old in the KHL is not "raw for the AHL" (audit F11).
  const veteran = age >= 25
  let where: string
  if (path === 'junior') {
    const yrsLeft = Math.max(0, 20 - age)
    if (age <= 17) where = `${age}, years away. Let him lead in ${league}.`
    else if (age >= 20) where = `${age}, and this is his last junior season.`
    else where = `${age}, with about ${yrsLeft} ${yrsLeft === 1 ? 'year' : 'years'} of ${league} left.`
  } else if (path === 'college') {
    const yrsLeft = Math.max(0, 22 - age)
    where = yrsLeft > 0
      ? `${age}, with about ${yrsLeft} ${yrsLeft === 1 ? 'year' : 'years'} of ${league} eligibility left.`
      : `${age}, in his final ${league} season. He turns pro after it.`
  } else {
    where = veteran ? `${age}, playing in ${league}.` : `${age}, developing in ${league}.`
  }

  // Recommended next step, driven by CEILING (so quality is reflected) with a
  // current-ability read for "ready now". ECHL is reserved for genuine depth
  // ceilings or a raw player who's about to turn pro — not every young prospect.
  let step: string
  if (veteran) {
    step = ceiling >= 3
      ? 'Big-league calibre now.'
      : ceiling >= 2.5
        ? 'A farm regular who could fill in with the big club.'
        : ceiling >= 2 ? 'A farm depth player.' : 'A lower-minors player.'
  } else if (ceiling >= 3) {
    step = ovr >= 64
      ? 'Pro-ready with real big-league upside. Push him onto the farm and up the depth chart.'
      : 'A genuine big-league ceiling. Keep developing him, then onto the farm.'
  } else if (ceiling >= 2.5) {
    step = 'Projects as a farm regular with a shot at the big-league fringe.'
  } else if (ceiling >= 2) {
    step = 'Projects as farm depth.'
  } else {
    step = 'Organisational depth with a lower-minors ceiling for now.'
  }
  // A raw player about to turn pro may need ECHL seasoning first (overrides above).
  const turningProSoon = (path === 'junior' && age >= 20) || (path === 'college' && age >= 22) || (path === 'europe' && age <= 23)
  if (turningProSoon && !veteran && ovr < 58 && ceiling >= 2) {
    step = 'Raw for the farm. A stint in the lower minors to find his feet, then a call-up.'
  }

  void currentStars
  return `${where} ${step}`
}

function devNote(p: Player, location: 'NHL' | 'AHL' | 'Junior', upside: number, tier: ProjectionTier): string {
  if (p.injuryStatus) return 'Sidelined — development on hold until healthy.'
  if (location === 'Junior') {
    if (upside >= 2.5) return 'High-end prospect developing in junior — rights held.'
    if (upside >= 1.5) return 'A prospect in your system, rounding out his game in junior.'
    return 'In your system; a longer-term development project.'
  }
  if (location === 'AHL') {
    // Note frames UPSIDE (headroom), not current production — a low-current prospect
    // with a high ceiling isn't "dominating", he's a developmental bet. (Claiming he
    // dominates contradicts a ½-star current rating right next to it.)
    if (upside >= 2.5) return 'High-end upside — a priority prospect to develop.'
    if (upside >= 1.5) return 'Developing well on the farm; needs more seasoning.'
    return 'Earning his minutes on the farm; depth projection.'
  }
  // NHL
  if (p.age <= 21 && upside >= 2) return 'Ahead of schedule in the big league — protect his ice time.'
  if (upside >= 2) return 'Big upside remaining; trending up with big-league minutes.'
  if (upside >= 1) return 'Still rounding into form; room to grow.'
  if (tier === 'Star' || tier === 'Key') return 'Nearing his ceiling — a cornerstone piece.'
  // "Finished product" only fits a player old enough to have actually peaked — a
  // young man with little headroom is a limited-upside depth piece, not finished.
  if (p.age <= 22) return 'Limited projected upside — a depth piece for now.'
  return 'Largely a finished product at this stage.'
}

export interface BuildDevelopmentArgs {
  teamName: string
  /** NHL roster players. */
  roster: Player[]
  /** AHL affiliate players (may be empty). */
  affiliate: Player[]
  /** Caller-supplied star reader (fog-aware). Returns [current, potential]. */
  stars: (p: Player) => [number, number]
  /** Max age to treat as a development-tracked prospect (inclusive; default 23). */
  maxAge?: number
  /** Coach's recommended NHL roster moves (computed by the career layer from the
   *  combined NHL+AHL ability sort). Defaults to empty. */
  rosterAdvice?: { callUps: RosterAdviceMove[]; sendDowns: RosterAdviceMove[] }
  /** Players whose rights the club holds but who play outside the NHL/AHL, with
   *  the club they currently skate for. */
  systemElsewhere?: Array<{ player: Player; clubAbbrev: string; leagueAbbr?: string }>
  /** Farm men worth a decision whose deal is running out. */
  farmDeals?: FarmDealRow[]
}

export function buildDevelopmentCenter(args: BuildDevelopmentArgs): DevelopmentCenterView {
  const maxAge = args.maxAge ?? 23
  const rows: DevelopmentRow[] = []

  const consider = (p: Player, location: 'NHL' | 'AHL' | 'Junior', clubAbbrev?: string): void => {
    // Prospect status is age-gated: 23 and under. Past that you're an
    // established pro, not a development project — regardless of upside.
    if (p.age > maxAge) return
    const [cur, pot] = args.stars(p)
    const upside = Math.max(0, pot - cur)
    const ovr = ratedOverall(p)
    const tier = projectionTier(ovr, pot, p.age)
    rows.push({
      playerId: p.id as unknown as string,
      name: p.name,
      position: p.position,
      age: p.age,
      location,
      currentStars: cur,
      potentialStars: pot,
      tier,
      tierLabel: TIER_LABELS[tier],
      projection: ceilingRoleShort(agedPotential(p), p.position),
      upside,
      note: devNote(p, location, upside, tier),
      ...(clubAbbrev !== undefined ? { clubAbbrev } : {}),
      ...(p.faceId !== undefined ? { faceId: p.faceId } : {}),
      archetype: typeOf(p),
    })
  }

  for (const p of args.roster) consider(p, 'NHL')
  for (const p of args.affiliate) consider(p, 'AHL')

  // Rights-held prospects playing outside the NHL/AHL (junior, college, Europe).
  const systemElsewhere: DevelopmentRow[] = []
  for (const { player: p, clubAbbrev, leagueAbbr } of args.systemElsewhere ?? []) {
    const [cur, pot] = args.stars(p)
    const ovr = ratedOverall(p)
    const tier = projectionTier(ovr, pot, p.age)
    const upside = Math.max(0, pot - cur)
    systemElsewhere.push({
      playerId: p.id as unknown as string,
      name: p.name,
      position: p.position,
      age: p.age,
      location: 'Junior',
      clubAbbrev,
      currentStars: cur,
      potentialStars: pot,
      tier,
      tierLabel: TIER_LABELS[tier],
      projection: ceilingRoleShort(agedPotential(p), p.position),
      upside,
      // Logical, trackable plan (pathway + recommended pro step) rather than a
      // generic "longer-term project" line.
      note: systemDevPlan(p, cur, pot, ovr, leagueAbbr),
      ...(p.faceId !== undefined ? { faceId: p.faceId } : {}),
      archetype: typeOf(p),
    })
  }
  systemElsewhere.sort((a, b) => b.potentialStars - a.potentialStars || b.upside - a.upside || a.age - b.age)

  // Highest ceiling first, then most remaining upside, then youngest.
  rows.sort(
    (a, b) =>
      b.potentialStars - a.potentialStars ||
      b.upside - a.upside ||
      a.age - b.age,
  )

  const highCeiling = rows.filter(
    (r) => r.tier === 'Star' || r.tier === 'Prospect' || r.tier === 'Key',
  ).length

  // U23 progress roll-up (true ratings — these are the user's own org players).
  const u23 = [...args.roster, ...args.affiliate].filter((p) => p.age <= maxAge)
  const progress = buildProgressRows(u23)

  return {
    teamName: args.teamName,
    count: rows.length,
    highCeiling,
    rows,
    progress,
    rosterAdvice: args.rosterAdvice ?? { callUps: [], sendDowns: [] },
    systemElsewhere,
    ...(args.farmDeals ? { farmDeals: args.farmDeals } : {}),
  }
}
