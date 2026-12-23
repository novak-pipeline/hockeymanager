/**
 * INDIVIDUAL SYSTEM FIT (docs/COUNTERS.md §System fit; owner, 2026-12-20: "the
 * fun in football manager is having a 2 1/2 star player be a better fit than
 * 3+ star because they fit the style and may be good at one thing that is
 * valuable to the team").
 *
 * Each coach's system leans on a few skills, forwards and defence apart: a
 * heavy forecheck wants legs, checking and work rate up front and D who can
 * skate the puck out; a trap wants positioning, stick work and discipline; a
 * possession game wants hands, strength and vision. A player's SPECIALTY for
 * the system is how far those skills sit above his own general level, so a
 * plain 2.5-star winger who skates and finishes checks like a 4-star is worth
 * more to a forechecking coach than a 3-star who does everything a bit.
 *
 * The sim reads it as a multiplier on the player's skill composites
 * (`systemFitMultiplier`, composed in the career resolver after the role
 * layer), so both sims feel it. Bounded: at most +SYSTEM_FIT_BONUS (5–21%) for a perfect
 * specialist and −FIT_COST for a man whose skills fight the system, enough
 * for a top-end 2.5-star specialist to out-play a low 3-star generalist in
 * that slot, never enough for a 2-star to pass a 3-star. Pure, deterministic.
 */
import type { Player, RawAttributes, SkaterRole } from '@domain'
import type { CoachSystemId } from './coachProfile'
import { bindRoleShape, effectiveRole, fitMultiplier, roleFit } from './roles'

type Attr = { g: keyof RawAttributes; k: string }
const A = (g: keyof RawAttributes, k: string): Attr => ({ g, k })

interface SkillSet {
  /** Weighted raw attributes the system rewards (weights sum to 1). */
  skills: Array<[Attr, number]>
  /** What a specialist brings, said the way a coach says it (short). */
  specialty: string
  /** One line on what he does for this system. */
  does: string
}

/** What each system rewards, forwards / defence. */
export const SYSTEM_SKILLS: Record<CoachSystemId, { F: SkillSet; D: SkillSet }> = {
  aggressiveForecheck: {
    F: { skills: [[A('physical', 'speed'), 0.3], [A('defensive', 'checking'), 0.25], [A('mental', 'workRate'), 0.25], [A('physical', 'stamina'), 0.1], [A('defensive', 'takeaway'), 0.1]], specialty: 'Forechecking engine', does: 'wins pucks back in their end' },
    D: { skills: [[A('physical', 'speed'), 0.3], [A('technical', 'passing'), 0.25], [A('defensive', 'checking'), 0.25], [A('mental', 'anticipation'), 0.2]], specialty: 'Pinching D', does: 'keeps the puck in and holds the line' },
  },
  speedTransition: {
    F: { skills: [[A('physical', 'speed'), 0.3], [A('physical', 'acceleration'), 0.25], [A('technical', 'stickhandling'), 0.2], [A('mental', 'offensiveIQ'), 0.25]], specialty: 'Rush threat', does: 'attacks with speed off the turnover' },
    D: { skills: [[A('technical', 'passing'), 0.4], [A('mental', 'vision'), 0.3], [A('physical', 'speed'), 0.3]], specialty: 'Stretch passer', does: 'hits the long outlet and starts the rush' },
  },
  cyclePossession: {
    F: { skills: [[A('technical', 'stickhandling'), 0.25], [A('physical', 'strength'), 0.25], [A('physical', 'balance'), 0.2], [A('mental', 'vision'), 0.15], [A('technical', 'passing'), 0.15]], specialty: 'Cycle anchor', does: 'protects the puck down low and wears them out' },
    D: { skills: [[A('technical', 'passing'), 0.3], [A('mental', 'vision'), 0.25], [A('technical', 'slapShot'), 0.2], [A('mental', 'positioning'), 0.25]], specialty: 'Point quarterback', does: 'keeps the cycle alive from the blue line' },
  },
  lowEventTrap: {
    F: { skills: [[A('mental', 'positioning'), 0.3], [A('defensive', 'stickChecking'), 0.25], [A('mental', 'defensiveIQ'), 0.25], [A('mental', 'discipline'), 0.2]], specialty: 'Trap forward', does: 'clogs the lanes and stays out of the box' },
    D: { skills: [[A('mental', 'positioning'), 0.3], [A('mental', 'defensiveIQ'), 0.3], [A('defensive', 'stickChecking'), 0.2], [A('technical', 'passing'), 0.2]], specialty: 'Gap-control D', does: 'holds the blue line and kills plays early' },
  },
  defensiveShell: {
    F: { skills: [[A('defensive', 'shotBlocking'), 0.3], [A('mental', 'positioning'), 0.25], [A('mental', 'defensiveIQ'), 0.25], [A('mental', 'discipline'), 0.2]], specialty: 'Shot-blocking forward', does: 'gets in lanes and protects the house' },
    D: { skills: [[A('defensive', 'shotBlocking'), 0.35], [A('mental', 'positioning'), 0.3], [A('physical', 'strength'), 0.2], [A('mental', 'defensiveIQ'), 0.15]], specialty: 'Net-front defender', does: 'clears the crease and eats shots' },
  },
  runAndGun: {
    F: { skills: [[A('technical', 'wristShot'), 0.3], [A('physical', 'speed'), 0.25], [A('mental', 'offensiveIQ'), 0.25], [A('technical', 'stickhandling'), 0.2]], specialty: 'Trigger man', does: 'finishes the chances this system trades for' },
    D: { skills: [[A('technical', 'passing'), 0.3], [A('technical', 'slapShot'), 0.3], [A('physical', 'speed'), 0.2], [A('mental', 'offensiveIQ'), 0.2]], specialty: 'Fourth attacker', does: 'jumps into the rush and shoots from the point' },
  },
  structuredTwoWay: {
    F: { skills: [[A('mental', 'defensiveIQ'), 0.25], [A('mental', 'offensiveIQ'), 0.25], [A('mental', 'positioning'), 0.25], [A('mental', 'workRate'), 0.25]], specialty: 'Two-way conscience', does: 'plays both ends and never cheats' },
    D: { skills: [[A('mental', 'positioning'), 0.3], [A('technical', 'passing'), 0.25], [A('mental', 'defensiveIQ'), 0.25], [A('physical', 'speed'), 0.2]], specialty: 'Steady two-way D', does: 'makes the safe first pass every time' },
  },
}

/**
 * Top bonus for a perfect specialist, per system, and the cost when his skills
 * fight the system. The bonus is largest where the system's skills are ones the
 * composite ratings under-read (legs, a first step, puck protection: a speed or
 * forechecking game pays for what a rating barely sees) and smallest where they
 * are already priced in (a trap's positioning and stick work ARE his defensive
 * rating), so a specialist out-plays a slightly better generalist in every
 * system and a player a full star worse never does. What a trap roster gets on
 * top it gets as a team (BUILT_BONUS).
 */
export const SYSTEM_FIT_BONUS: Record<CoachSystemId, number> = {
  aggressiveForecheck: 0.12,
  speedTransition: 0.21,
  runAndGun: 0.18,
  cyclePossession: 0.12,
  structuredTwoWay: 0.08,
  lowEventTrap: 0.05,
  defensiveShell: 0.05,
}
/** The largest bonus any system pays. */
export const FIT_BONUS = 0.21
export const FIT_COST = 0.05
/** Points of specialty (system skills over his own level) that make a full specialist. */
const FULL_SPECIALTY = 12

const ra = (p: Player, a: Attr): number => {
  const g = p.ratings[a.g] as unknown as Record<string, number> | undefined
  return g?.[a.k] ?? 50
}

/** His general level: the mean of the skater attributes (height and temper left out). */
function generalLevel(p: Player): number {
  let s = 0
  let n = 0
  for (const g of ['technical', 'physical', 'mental', 'defensive'] as const) {
    const grp = p.ratings[g] as unknown as Record<string, number>
    for (const k of Object.keys(grp)) {
      if (k === 'height' || k === 'aggression') continue
      s += grp[k]!
      n++
    }
  }
  return n ? s / n : 50
}

export interface SystemFitRead {
  system: CoachSystemId
  /** The weighted system skills (raw scale). */
  systemScore: number
  /** systemScore over his own general level (raw points). */
  specialty: number
  /** −1..1: −1 = his skills fight the system, +1 = a full specialist. */
  index: number
  /** The multiplier the sim applies to his skill composites. */
  multiplier: number
  /** The specialty name and what he does, when he is a real specialist (index ≥ 0.5). */
  label: string | null
  does: string | null
  /** His best system skill, for the "one thing he brings" line. */
  bestSkill: string
}

const SKILL_WORD: Record<string, string> = {
  speed: 'speed', acceleration: 'first step', checking: 'checking', workRate: 'work rate', stamina: 'stamina', takeaway: 'stick on pucks',
  passing: 'passing', anticipation: 'reads', vision: 'vision', stickhandling: 'hands', strength: 'strength', balance: 'balance',
  slapShot: 'point shot', positioning: 'positioning', stickChecking: 'stick work', defensiveIQ: 'defensive reads', discipline: 'discipline',
  shotBlocking: 'shot blocking', wristShot: 'release', offensiveIQ: 'hockey sense',
}

/** How a skater fits a system (null for goalies or an unknown system). */
export function systemFitRead(p: Player, system: string | null | undefined): SystemFitRead | null {
  if (p.position === 'G' || !system || !(system in SYSTEM_SKILLS)) return null
  const sys = system as CoachSystemId
  const set = SYSTEM_SKILLS[sys][p.position === 'D' ? 'D' : 'F']
  let score = 0
  let best: { k: string; v: number } = { k: '', v: -1 }
  for (const [a, w] of set.skills) {
    const v = ra(p, a)
    score += v * w
    if (v > best.v) best = { k: a.k, v }
  }
  const specialty = score - generalLevel(p)
  const index = Math.max(-1, Math.min(1, specialty / FULL_SPECIALTY))
  const multiplier = 1 + (index >= 0 ? SYSTEM_FIT_BONUS[sys] * index : FIT_COST * index)
  const real = index >= 0.5
  return { system: sys, systemScore: Math.round(score * 10) / 10, specialty: Math.round(specialty * 10) / 10, index: Math.round(index * 100) / 100, multiplier, label: real ? set.specialty : null, does: real ? set.does : null, bestSkill: SKILL_WORD[best.k] ?? best.k }
}

/**
 * A lineup built for the system (Max, 2026-12-23: "if the team is designed for players that work well in that system,
 * it should work"). A trap or a shell is five men holding the same shape: one specialist changes little, a lineup of
 * them makes it work, and then every man in it plays up, the plain ones too. It is the team's, not the specialist's, so
 * a weak specialist never passes a clearly better man because of it. An ordinary roster gets nothing and still pays the
 * small price of playing passively. The other systems pay their specialists enough one by one (SYSTEM_FIT_BONUS).
 */
export const BUILT_BONUS: Partial<Record<CoachSystemId, number>> = { lowEventTrap: 0.06, defensiveShell: 0.06 }
/** Mean fit index of the dressed skaters where it starts, and where it is all there. */
const BUILT_FROM = 0.2, BUILT_FULL = 0.45

/** How far this lineup is built for the system, 0..1. 0 for the systems that have no team part. */
export function lineupBuilt(skaters: readonly Player[], system: string | null | undefined): number {
  if (!system || !(system in BUILT_BONUS)) return 0
  const fits = skaters.map((p) => systemFitRead(p, system)?.index).filter((x): x is number => x !== undefined)
  if (fits.length === 0) return 0
  const mean = fits.reduce((a, b) => a + b, 0) / fits.length
  return Math.max(0, Math.min(1, (mean - BUILT_FROM) / (BUILT_FULL - BUILT_FROM)))
}

/** The multiplier on his skill composites in this system (1 for goalies / no system). */
export function systemFitMultiplier(p: Player, system: string | null | undefined): number {
  return systemFitRead(p, system)?.multiplier ?? 1
}

/* ───────────────────────── the one-line verdict ("System Fit") ───────────────────────── */

export type SystemFitTier = 'great' | 'good' | 'ok' | 'poor' | 'bad'

/** Where the tiers cut the combined multiplier. ±2% is a man playing to his rating. */
export const FIT_TIERS = { great: 1.06, good: 1.02, poor: 0.985, bad: 0.96 } as const

export interface SystemFitVerdict {
  tier: SystemFitTier
  /** How he plays against his rating in this job and this system. */
  plays: 'above' | 'level' | 'below'
  /** The job he has on the line, and whether it is his. */
  role: SkaterRole
  job: 'natural' | 'playable' | 'miscast'
  /** What the system does with his skills. */
  skills: 'specialist' | 'suits' | 'neutral' | 'against'
  /** His specialty, when he is a real specialist. */
  specialty?: string
}

/**
 * Role fit, specialty and system fit in one verdict (Max: "System Fit"). It is the same
 * number both sims play: the off-role cost (roles.ts fitMultiplier) times the system
 * multiplier above. The caller shows the words, never the number. Null for goalies and
 * clubs without a system.
 */
export function systemFitVerdict(p: Player, system: string | null | undefined): SystemFitVerdict | null {
  const read = systemFitRead(p, system)
  const role = effectiveRole(p)
  if (!read || !role) return null
  const m = fitMultiplier(p) * read.multiplier
  const T = FIT_TIERS
  const tier: SystemFitTier = m >= T.great ? 'great' : m >= T.good ? 'good' : m <= T.bad ? 'bad' : m <= T.poor ? 'poor' : 'ok'
  const word = roleFit(p, role).word
  return {
    tier,
    plays: m >= T.good ? 'above' : m <= T.poor ? 'below' : 'level',
    role,
    job: word === 'natural' ? 'natural' : word === 'good' || word === 'fair' ? 'playable' : 'miscast',
    skills: read.label ? 'specialist' : read.multiplier >= T.good ? 'suits' : read.multiplier <= T.poor ? 'against' : 'neutral',
    ...(read.label ? { specialty: read.label } : {}),
  }
}

const SKILL_KEYS = ['scoring', 'playmaking', 'puckControl', 'faceoffWin', 'hitting', 'blocking', 'takeaway', 'skating', 'defensiveZone'] as const

/**
 * Tonight's copy of a player with his system fit on his skill composites.
 * `raw` is the stored player (the fit reads his real ratings, never a
 * condition-scaled copy). `built`: how far his lineup is built for the system
 * (lineupBuilt). Returns `p` itself when the multiplier is 1.
 */
export function applySystemFit(p: Player, raw: Player, system: string | null | undefined, built = 0): Player {
  const team = built > 0 && raw.position !== 'G' ? 1 + (BUILT_BONUS[system as CoachSystemId] ?? 0) * built : 1
  const m = systemFitMultiplier(raw, system) * team
  if (m === 1) return p
  const composites = { ...p.composites }
  for (const k of SKILL_KEYS) composites[k] = Math.max(1, Math.min(99, Math.round(composites[k] * m)))
  const copy: Player = { ...p, composites }
  // the role layer's behaviour weights ride on the copy (roles.ts keys them by object)
  bindRoleShape(copy, raw)
  return copy
}
