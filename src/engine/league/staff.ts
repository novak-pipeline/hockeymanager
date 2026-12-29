/**
 * Staff generation and AGM Report system.
 *
 * Mirrors EHM's Team > Report tab: the assistant GM evaluates the roster
 * through the lens of his own judgment quality (0–100). Low-judgment AGMs
 * mis-rank players; high-judgment AGMs read players accurately. The error
 * is deterministic (stable per player-id hash) so reports stay consistent
 * between saves.
 *
 * All functions are pure; no side-effects, no wall-clock, no unseeded RNG.
 */

import type { Player, PlayerId } from '@domain'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { Rng } from '@engine/shared/rng'
import { FIRST_NAMES, LAST_NAMES } from '@data/names'
import { retireeReads } from './retireeJobs'
import { aptitude, secondJudgment, secondRating, seasonsToward, type SecondJob, type SecondStint } from './retireeCareer'

/* ─────────────────────────── types ─────────────────────────── */

/** Per-discipline staff attributes (EHM 1–20). All optional; absent on fictional staff. */
export interface StaffAttributes {
  attacking?: number
  directness?: number
  freeRoles?: number
  lineMatching?: number
  penaltyKill?: number
  physical?: number
  powerplay?: number
  coachingGoaltenders?: number
  coachingDefensemen?: number
  coachingForwards?: number
  coachingTechnique?: number
  judgingPlayers?: number
  judgingPotential?: number
  tactics?: number
  physiotherapy?: number
  business?: number
  patience?: number
  resources?: number
  discipline?: number
  manManagement?: number
  motivating?: number
  developingYoungsters?: number
}

/**
 * Display names for the EHM discipline attributes. One source of truth so a
 * staff member's prose sketch and the personnel table call the same number by
 * the same name.
 */
export const STAFF_ATTRIBUTE_LABELS: Record<keyof StaffAttributes, string> = {
  attacking: 'attacking play',
  directness: 'direct play',
  freeRoles: 'free roles',
  lineMatching: 'line matching',
  penaltyKill: 'the penalty kill',
  physical: 'physical play',
  powerplay: 'the power play',
  coachingGoaltenders: 'coaching goaltenders',
  coachingDefensemen: 'coaching defensemen',
  coachingForwards: 'coaching forwards',
  coachingTechnique: 'technique',
  judgingPlayers: 'judging players',
  judgingPotential: 'judging potential',
  tactics: 'tactics',
  physiotherapy: 'physiotherapy',
  business: 'the business side',
  patience: 'patience',
  resources: 'working his resources',
  discipline: 'discipline',
  manManagement: 'man-management',
  motivating: 'motivating',
  developingYoungsters: 'developing young players',
}

/** A staff member's deal (docs/STAFF-CONTRACTS.md). */
export interface StaffContract {
  salary: number
  /** The last season it covers: 2027 runs out on June 30, 2028. */
  through: number
  /** The season he came to the club. Absent: he was here before the GM's records start. */
  since?: number
  /** His deal ran out and nobody settled it: he works the season on the old pay. */
  noDeal?: true
  /** Covering an empty desk for the season. */
  standIn?: true
}

export interface StaffMember {
  id: string
  name: string
  role: 'headCoach' | 'assistantCoach' | 'assistantGM' | 'scout' | 'physio' | 'owner' | 'dataAnalyst'
  /** Per-discipline attributes from the source DB (display-only). */
  attributes?: StaffAttributes
  /** 40–90 quality. Governs how effective the staff member is at their job. */
  rating: number
  /** 0–100. Higher = the AGM's player reads track closer to true values. */
  judgment: number
  /** Optional specialty label, e.g. "Defense", "Goaltending", "Prospects". */
  specialty?: string
  /** Set when a retired player was hired; links back to the player record. */
  formerPlayerId?: string
  /** A former player only: what his playing days left him, added to the drawn 1 to 20 sheet line by line. */
  leans?: Partial<Record<keyof StaffAttributes, number>>
  /** Facepack image key resolved to faces/<faceId>.png (from mod import). */
  faceId?: string
  /** The year he was born, for the age his portrait shows. Given with the portrait (career/faceDesk.ts); absent before. */
  born?: number
  /**
   * Personality hint for coach quotes and press reactions.
   * Derived deterministically from rating + judgment at generation time.
   * 'fiery' | 'calm' | 'analytical' | 'motivator' | 'pragmatic'
   */
  demeanor?: 'fiery' | 'calm' | 'analytical' | 'motivator' | 'pragmatic'
  /**
   * Tactical identity for head coaches. Derived (from EHM attributes or
   * synthesised) — see coachProfile.ts. Absent on non-coach staff and on old
   * saves; regenerated lazily. Type-only import to avoid a runtime cycle.
   */
  profile?: import('./coachProfile').CoachProfile
  /** Pay and term. Absent on the owner and on saves from before staff deals (filled in on load). */
  contract?: StaffContract
  /** Between jobs: the club he left, by name, and the season he left it. */
  lastClub?: string
  freeSince?: number
  /** A stand-in where a mod's farm or other league's club names nobody for the chair: the club's page leaves him out. */
  unlisted?: true
  /** The season he started in this line of work. Scouts are paid by it. Absent on old saves (filled in each summer). */
  startedYear?: number
}

/**
 * Full staff complement for one team.
 * headCoach and assistantGM are singular; the rest are arrays.
 */
export interface TeamStaff {
  headCoach: StaffMember
  assistantCoaches: StaffMember[]
  assistantGM: StaffMember
  scouts: StaffMember[]
  physios: StaffMember[]
  owner: StaffMember
}

/** One player in an AGM's depth chart or prospect list. */
export interface AgmRankedPlayer {
  playerId: string
  name: string
  position: string
  age: number
  /** The AGM's estimate of current overall (perturbed from truth by judgment). */
  judgedOverall: number
  /** The AGM's estimate of potential (perturbed from truth by judgment). */
  judgedPotential: number
  /** Classification the AGM assigns based on his judged values. */
  tier: 'nhl' | 'reserve' | 'prospect'
  /** Where the player currently plays, e.g. "NHL" / "AHL" (prospect rows). */
  location?: string
}

export interface AgmReport {
  depthChart: {
    goalies: AgmRankedPlayer[]
    defensemen: AgmRankedPlayer[]
    leftWings: AgmRankedPlayer[]
    centers: AgmRankedPlayer[]
    rightWings: AgmRankedPlayer[]
  }
  /**
   * EHM-style category bests: 'Biggest Star', 'Best Leader', etc.
   * Each entry names the player the AGM believes best fits that category.
   */
  categoryBests: Array<{ category: string; playerId: string; playerName: string }>
  /** Under-23 players sorted descending by the AGM's judged potential. */
  topProspects: AgmRankedPlayer[]
}

/* ─────────────────────────── deterministic judgment error ─────────────────────────── */

/**
 * Stable per-player hash — same algorithm as scouting.ts playerIdHash.
 * Produces a 0..1 float that is stable for a given (playerId, salt) pair.
 */
function stableFloat(playerId: string, salt: number): number {
  let h = 5381
  for (let i = 0; i < playerId.length; i++) {
    h = ((h << 5) + h + playerId.charCodeAt(i)) >>> 0
  }
  // Mix in the salt
  h = (Math.imul(h ^ (salt >>> 0), 0x9e3779b1) + 0x85ebca77) >>> 0
  return (h >>> 0) / 4294967296
}

/**
 * Return the AGM's judged value for a true rating.
 *
 * Error magnitude shrinks as judgment rises:
 *   judgment 100 → error ≤ 0 (exact)
 *   judgment  75 → max error ±5
 *   judgment  50 → max error ±12
 *   judgment   0 → max error ±25
 *
 * The error direction is stable (determined by playerId + a numeric salt),
 * so the same AGM always over/under-rates the same players.
 */
function judgedValue(
  trueValue: number,
  judgment: number,
  playerId: string,
  salt: number
): number {
  const maxError = 25 * (1 - judgment / 100)
  // Map stable float [0,1) → signed bias [-1, +1)
  const bias = stableFloat(playerId, salt) * 2 - 1
  const error = Math.round(bias * maxError)
  return Math.max(1, Math.min(99, trueValue + error))
}

/* ─────────────────────────── potential overall helper ─────────────────────────── */

/**
 * Derive an overall from a player's *potential* attributes so we can
 * compare potential vs current and produce prospect rankings.
 * We re-use the same overall() function but against the potential composites.
 */
function potentialOverall(player: Player): number {
  return ratedPotential(player)
}

/* ─────────────────────────── name pool helpers ─────────────────────────── */

function pickName(rng: Rng, existingNames: Set<string>): string {
  // Try up to 10 times to find a unique name; fall through with a duplicate if needed.
  for (let attempt = 0; attempt < 10; attempt++) {
    const first = FIRST_NAMES[rng.int(FIRST_NAMES.length)]!
    const last = LAST_NAMES[rng.int(LAST_NAMES.length)]!
    const name = `${first} ${last}`
    if (!existingNames.has(name)) return name
  }
  // Guaranteed unique via suffix
  const first = FIRST_NAMES[rng.int(FIRST_NAMES.length)]!
  const last = LAST_NAMES[rng.int(LAST_NAMES.length)]!
  return `${first} ${last} Jr.`
}

/* ─────────────────────────── staff generation ─────────────────────────── */

const HEAD_COACH_SPECIALTIES = [
  'Offense', 'Defense', 'Power Play', 'Penalty Kill', 'Player Development', 'System'
]

const AGM_SPECIALTIES = [
  'Prospects', 'Defense', 'Goaltending', 'Analytics', 'Contract Negotiation', 'Trade Deadline'
]

/* ─────────────────────────── demeanor derivation ─────────────────────────── */

/**
 * Derive a stable demeanor from rating + judgment.
 * High rating + high judgment → analytical; high rating + low judgment → fiery;
 * low rating + high judgment → pragmatic; high judgment + mid rating → motivator;
 * default → calm.
 */

export interface GenerateStaffArgs {
  rng: Rng
  /** Names already in use (scouts, etc.) — avoid duplicates. */
  existingScoutNames?: string[]
}

/* ─────────────────────────── role-specific pools ─────────────────────────── */

const ASSISTANT_COACH_SPECIALTIES = [
  'Forwards', 'Defensemen', 'Goaltending', 'Power Play', 'Penalty Kill', 'Special Teams'
]

const SCOUT_SPECIALTIES = [
  'North America', 'Europe', 'Prospects', 'College', 'Analytics', 'Defense', 'Goaltending'
]

const PHYSIO_SPECIALTIES = [
  'Sports Medicine', 'Rehabilitation', 'Conditioning', 'Nutrition', 'Mental Health'
]

const OWNER_SPECIALTIES = [
  'Revenue Growth', 'Community', 'Long-Term Build', 'Win-Now', 'Analytics', 'Traditions'
]

/* ─────────────────────────── demeanor helper (public) ─────────────────────────── */

/**
 * Derive a stable demeanor from rating + judgment + specialty + rng.
 * The specialty and rng parameters let callers add entropy so staff with
 * identical stats can still diverge in personality.
 *
 * High rating + high judgment → analytical
 * High rating + low judgment  → fiery
 * Low rating  + high judgment → pragmatic
 * Mid rating  + high judgment → motivator
 * default                     → calm
 */
export function demeanor(
  rating: number,
  judgment: number,
  specialty: string | undefined,
  rng: Rng
): NonNullable<StaffMember['demeanor']> {
  // Small entropy nudge (0–3) from specialty hash + rng draw, keeping it deterministic.
  const specialtyHash = specialty
    ? specialty.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) & 0xffff, 0)
    : 0
  const nudge = ((specialtyHash + rng.int(4)) % 4)
  const r = rating + nudge
  const j = judgment + nudge

  if (r >= 72 && j >= 72) return 'analytical'
  if (r >= 70 && j < 55)  return 'fiery'
  if (r < 55  && j >= 68) return 'pragmatic'
  if (j >= 68 && r >= 58) return 'motivator'
  return 'calm'
}

/**
 * A demeanour for a man with no other personality on file (a scout hired off the
 * market): stable from his id, leaning on judgment. A sharp judge is likelier
 * analytical or calm; a man with a weaker eye likelier fiery or a booster. Pure:
 * the same scout always gets the same one, so an old save derives what a new
 * hire is given.
 */
export function spreadDemeanor(id: string, rating: number, judgment: number): NonNullable<StaffMember['demeanor']> {
  let h = 2166136261
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  const roll = h % 100
  const table: Array<[NonNullable<StaffMember['demeanor']>, number]> =
    judgment >= 75 ? [['analytical', 35], ['calm', 25], ['pragmatic', 20], ['motivator', 10], ['fiery', 10]]
      : judgment < 60 ? [['fiery', 35], ['motivator', 25], ['pragmatic', 20], ['calm', 15], ['analytical', 5]]
        : rating >= 70 ? [['calm', 25], ['analytical', 20], ['fiery', 20], ['motivator', 15], ['pragmatic', 20]]
          : [['pragmatic', 25], ['motivator', 25], ['fiery', 20], ['calm', 20], ['analytical', 10]]
  let acc = 0
  for (const [d, w] of table) { acc += w; if (roll < acc) return d }
  return 'calm'
}

/* ─────────────────────────── generateTeamStaff ─────────────────────────── */

export interface GenerateTeamStaffOpts {
  /** Names already in use across the league — avoid duplicates. */
  existingNames?: Set<string>
  /** Scouts on top of the usual two or three: a world with junior, college and European
   *  leagues needs a department to cover it. Drawn last, so nobody else's roll moves. */
  extraScouts?: number
  /** Home markets the extra scouts may specialise in (nation names, repeats weight them). */
  scoutNations?: readonly string[]
}

/**
 * Build a full staff complement for one team:
 *   1 headCoach, 2–3 assistantCoaches, 1 assistantGM, 2–3 scouts, 1–2 physios, 1 owner.
 *
 * All randomness flows through the provided Rng; results are fully deterministic.
 * Ratings/judgment use the same normal/clamp patterns as generateStaff().
 */
export function generateTeamStaff(rng: Rng, opts?: GenerateTeamStaffOpts): TeamStaff {
  const taken: Set<string> = opts?.existingNames ?? new Set<string>()

  const name = (): string => pickName(rng, taken)

  const makeStaff = (
    role: StaffMember['role'],
    prefix: string,
    ratingMean: number,
    ratingSD: number,
    judgmentMean: number,
    judgmentSD: number,
    specialties: string[]
  ): StaffMember => {
    const n = name()
    taken.add(n)
    const r = Math.round(Math.max(40, Math.min(90, rng.normal(ratingMean, ratingSD))))
    const j = Math.round(Math.max(30, Math.min(95, rng.normal(judgmentMean, judgmentSD))))
    const spec = specialties[rng.int(specialties.length)]!
    const id = `${prefix}-${n.replace(/\s+/g, '-').toLowerCase()}`
    // demeanor() answers "calm" for nearly every ordinary rating, which gave clubs a staff of seven calm men.
    const d = demeanor(r, j, spec, rng)
    return {
      id,
      name: n,
      role,
      rating: r,
      judgment: j,
      specialty: spec,
      demeanor: d === 'calm' ? spreadDemeanor(id, r, j) : d,
    }
  }

  // Head coach
  const headCoachName = name()
  taken.add(headCoachName)
  const coachR = Math.round(Math.max(40, Math.min(90, rng.normal(62, 10))))
  const coachJ = Math.round(Math.max(30, Math.min(95, rng.normal(60, 14))))
  const coachSpec = HEAD_COACH_SPECIALTIES[rng.int(HEAD_COACH_SPECIALTIES.length)]!
  const headCoach: StaffMember = {
    id: `coach-${headCoachName.replace(/\s+/g, '-').toLowerCase()}`,
    name: headCoachName,
    role: 'headCoach',
    rating: coachR,
    judgment: coachJ,
    specialty: coachSpec,
    demeanor: demeanor(coachR, coachJ, coachSpec, rng),
  }

  // 2–3 assistant coaches
  const acCount = 2 + rng.int(2) // 2 or 3
  const assistantCoaches: StaffMember[] = []
  for (let i = 0; i < acCount; i++) {
    assistantCoaches.push(makeStaff('assistantCoach', 'ac', 58, 10, 56, 13, ASSISTANT_COACH_SPECIALTIES))
  }

  // Assistant GM
  const agmName = name()
  taken.add(agmName)
  const agmR = Math.round(Math.max(40, Math.min(90, rng.normal(60, 10))))
  const agmJ = Math.round(Math.max(30, Math.min(95, rng.normal(58, 16))))
  const agmSpec = AGM_SPECIALTIES[rng.int(AGM_SPECIALTIES.length)]!
  const assistantGM: StaffMember = {
    id: `agm-${agmName.replace(/\s+/g, '-').toLowerCase()}`,
    name: agmName,
    role: 'assistantGM',
    rating: agmR,
    judgment: agmJ,
    specialty: agmSpec,
    demeanor: demeanor(agmR, agmJ, agmSpec, rng),
  }

  // 2–3 scouts
  const scoutCount = 2 + rng.int(2)
  const scouts: StaffMember[] = []
  for (let i = 0; i < scoutCount; i++) {
    scouts.push(makeStaff('scout', 'scout', 55, 12, 62, 14, SCOUT_SPECIALTIES))
  }

  // 1–2 physios
  const physioCount = 1 + rng.int(2)
  const physios: StaffMember[] = []
  for (let i = 0; i < physioCount; i++) {
    physios.push(makeStaff('physio', 'physio', 57, 11, 50, 12, PHYSIO_SPECIALTIES))
  }

  // Owner (single)
  const ownerName = name()
  taken.add(ownerName)
  const ownerR = Math.round(Math.max(40, Math.min(90, rng.normal(65, 12))))
  const ownerJ = Math.round(Math.max(30, Math.min(95, rng.normal(55, 18))))
  const ownerSpec = OWNER_SPECIALTIES[rng.int(OWNER_SPECIALTIES.length)]!
  const owner: StaffMember = {
    id: `owner-${ownerName.replace(/\s+/g, '-').toLowerCase()}`,
    name: ownerName,
    role: 'owner',
    rating: ownerR,
    judgment: ownerJ,
    specialty: ownerSpec,
    demeanor: demeanor(ownerR, ownerJ, ownerSpec, rng),
  }

  // Two in three of the extra men know one country; the rest go where they are sent.
  const nations = opts?.scoutNations ?? []
  for (let i = 0; i < (opts?.extraScouts ?? 0); i++) {
    const regional = nations.length > 0 && rng.chance(0.67)
    scouts.push(makeStaff('scout', 'scout', 55, 12, 62, 14, regional ? [rng.pick([...nations])] : SCOUT_SPECIALTIES))
  }

  return { headCoach, assistantCoaches, assistantGM, scouts, physios, owner }
}

const ANALYST_SPECIALTIES = ['Microstats / tracking', 'Projection modelling', 'Goalie analytics', 'Draft modelling', 'Cap & roster optimisation']
// (invented: none of these may be a real analyst's surname)
const ANALYST_FIRST = ['Owen', 'Tess', 'Marcus', 'Cole', 'Hanna', 'Meghan', 'Priya', 'Hadi', 'Evan', 'Lukas', 'Sasha', 'Renaud']
const ANALYST_LAST = ['Halvard', 'Wexcombe', 'Brindlay', 'Tamsett', 'Orrick', 'Pellisade', 'Raghunath', 'Sollander', 'Varkonyi', 'Quenby', 'Lindqvold', 'Marchetaux']

/**
 * A market of data analysts the GM can hire to unlock the analytics Data Hub.
 * Quality (rating/judgment) spreads from junior to elite; a better analyst means
 * sharper models. Deterministic from the rng so the candidate list is stable.
 */
export function generateDataAnalysts(rng: Rng, count = 4): StaffMember[] {
  const out: StaffMember[] = []
  const used = new Set<string>()
  for (let i = 0; i < count; i++) {
    let nm = ''
    for (let t = 0; t < 20; t++) {
      const cand = `${ANALYST_FIRST[rng.int(ANALYST_FIRST.length)]} ${ANALYST_LAST[rng.int(ANALYST_LAST.length)]}`
      if (!used.has(cand)) { nm = cand; break }
    }
    if (!nm) nm = `Analyst ${i + 1}`
    used.add(nm)
    const r = Math.round(Math.max(45, Math.min(92, rng.normal(64, 13))))
    const j = Math.round(Math.max(45, Math.min(97, rng.normal(70, 13))))
    out.push({
      id: `analyst-${nm.replace(/\s+/g, '-').toLowerCase()}`,
      name: nm,
      role: 'dataAnalyst',
      rating: r,
      judgment: j,
      specialty: ANALYST_SPECIALTIES[rng.int(ANALYST_SPECIALTIES.length)]!,
      demeanor: 'analytical',
    })
  }
  return out.sort((a, b) => b.rating - a.rating)
}

/**
 * Generate a head coach and assistant GM for a franchise.
 * Ratings/judgment are spread realistically (most staff are average; elite are rare).
 */
export function generateStaff(args: GenerateStaffArgs): {
  headCoach: StaffMember
  assistantGM: StaffMember
} {
  const { rng } = args
  const taken = new Set<string>(args.existingScoutNames ?? [])

  // Head coach
  const coachName = pickName(rng, taken)
  taken.add(coachName)
  const coachRating = Math.round(Math.max(40, Math.min(90, rng.normal(62, 10))))
  const coachJudgment = Math.round(Math.max(30, Math.min(95, rng.normal(60, 14))))
  const coachSpecialty = HEAD_COACH_SPECIALTIES[rng.int(HEAD_COACH_SPECIALTIES.length)]!

  const headCoach: StaffMember = {
    id: `coach-${coachName.replace(/\s+/g, '-').toLowerCase()}`,
    name: coachName,
    role: 'headCoach',
    rating: coachRating,
    judgment: coachJudgment,
    specialty: coachSpecialty,
  }

  // Assistant GM
  const agmName = pickName(rng, taken)
  taken.add(agmName)
  const agmRating = Math.round(Math.max(40, Math.min(90, rng.normal(60, 10))))
  const agmJudgment = Math.round(Math.max(30, Math.min(95, rng.normal(58, 16))))
  const agmSpecialty = AGM_SPECIALTIES[rng.int(AGM_SPECIALTIES.length)]!

  const assistantGM: StaffMember = {
    id: `agm-${agmName.replace(/\s+/g, '-').toLowerCase()}`,
    name: agmName,
    role: 'assistantGM',
    rating: agmRating,
    judgment: agmJudgment,
    specialty: agmSpecialty,
  }

  return { headCoach, assistantGM }
}

/* ─────────────────────────── hired retired player ─────────────────────────── */

/** The job title that fits what he was on the ice. Undefined where a skater's past points nowhere in particular. */
export function retireeSpecialty(p: Player, role: StaffMember['role']): string | undefined {
  if (p.position === 'G') return 'Goaltending'
  const c = p.composites
  if (role === 'assistantCoach') {
    if (p.position === 'D') return 'Defensemen'
    const attack = (c.scoring + c.playmaking) / 2
    const guard = (c.defensiveZone + c.takeaway) / 2
    return attack - guard >= 8 ? 'Power Play' : guard - attack >= 8 ? 'Penalty Kill' : 'Forwards'
  }
  if (role === 'headCoach') return p.position === 'D' ? 'Defense' : 'Offense'
  return role === 'scout' && p.position === 'D' ? 'Defense' : undefined
}

/** What his playing days left him, on the 1 to 20 sheet: at most four either way. */
export function retireeLeans(p: Player): NonNullable<StaffMember['leans']> {
  const c = p.composites
  const by = (v: number): number => Math.max(-4, Math.min(4, Math.round(v)))
  const goalie = p.position === 'G'
  const lead = p.leadership ?? (p.personality.professionalism + p.personality.determination) * 2.5
  const attack = (c.scoring + c.playmaking) / 2 - (c.defensiveZone + c.takeaway) / 2
  return {
    coachingGoaltenders: goalie ? 3 : -4,
    coachingDefensemen: goalie ? -2 : p.position === 'D' ? 1 : -2,
    coachingForwards: goalie ? -2 : p.position === 'D' ? -2 : 2,
    powerplay: goalie ? -2 : by(attack / 7),
    penaltyKill: goalie ? 0 : by(-attack / 7),
    manManagement: by((lead - 60) / 8),
    motivating: by((lead - 60) / 8),
    discipline: by((p.personality.professionalism - 11) / 2),
    patience: by((p.personality.temperament - 11) / 2),
    // Nobody learns a cap sheet from the ice.
    business: -3,
  }
}

/** A man is ready to run a bench of his own this many seasons after his last as a player. */
export const HEAD_COACH_WAIT = 3

/** What the club knows of his career when it hires him. */
export interface RetireeRecord {
  /** The league's middle for a personality trait. */
  baseline: number
  captainYears: number
  clubs: number
  /** The staff jobs he has had, and the season it is now. */
  path: readonly SecondStint[]
  season: number
}

/** How he comes across, from who he was as a player. */
function retireeDemeanor(p: Player, r: ReturnType<typeof retireeReads>): NonNullable<StaffMember['demeanor']> {
  const pulls: Array<[NonNullable<StaffMember['demeanor']>, number]> = [
    ['fiery', 0.95 - r.temper], ['motivator', r.room], ['analytical', r.sense * 0.95], ['pragmatic', r.pro * 0.85], ['calm', r.temper * 0.9],
  ]
  return pulls.map(([d, x]): [NonNullable<StaffMember['demeanor']>, number] => [d, x + stableFloat(p.id as string, d.length * 131) * 0.35])
    .sort((x, y) => y[1] - x[1])[0]![0]
}

/**
 * A retired player as a staff member. How good he is comes from who he was (retireeCareer.ts: the room, the eye, the drive)
 * and from the seasons he has put in since, never from how well he skated at 38. His eye comes from how he read the game.
 */
export function hireRetiredPlayer(args: {
  player: Player
  role: StaffMember['role']
  rng: Rng
  record?: RetireeRecord
}): StaffMember {
  const { player, role, rng } = args
  const rec: RetireeRecord = args.record ?? { baseline: 10.5, captainYears: 0, clubs: 1, path: [], season: 0 }
  const job: SecondJob = role === 'headCoach' || role === 'assistantCoach' || role === 'assistantGM' ? role : 'scout'
  const reads = retireeReads({
    personality: player.personality, ...(player.leadership !== undefined ? { leadership: player.leadership } : {}),
    hockeySense: (player.ratings.mental.anticipation + player.ratings.mental.vision) / 2,
  }, rec.baseline)
  const seasons = seasonsToward(rec.path, rec.season, job)
  const rating = secondRating(player.id as string, job, aptitude(reads, job, rec), seasons)

  // Judgment from mental attributes + leadership personality traits
  const mentalAvg =
    (player.ratings.mental.anticipation +
      player.ratings.mental.vision +
      player.ratings.mental.composure) /
    3
  const leadershipBonus =
    (player.personality.determination + player.personality.professionalism) / 4
  const baseJudgment = Math.round(mentalAvg * 0.8 + leadershipBonus + rng.normal(0, 6))
  const judgment = secondJudgment(baseJudgment, job, seasons)
  const specialty = retireeSpecialty(player, role)

  return {
    id: `staff-${player.id as string}`,
    name: player.name,
    role,
    rating,
    judgment,
    formerPlayerId: player.id as string,
    ...(specialty !== undefined ? { specialty } : {}),
    leans: retireeLeans(player),
    demeanor: retireeDemeanor(player, reads),
    ...(player.faceId !== undefined ? { faceId: player.faceId } : {}),
  }
}

/* ─────────────────────────── AGM report ─────────────────────────── */

export interface BuildAgmReportArgs {
  /** The team's active roster — an array of Player objects. */
  roster: Player[]
  /** Full player map (used for any cross-roster lookups). */
  players: Map<PlayerId, Player>
  /** The AGM whose perspective shapes every judgment. */
  agm: StaffMember
  /** Seeded RNG — used only for tie-breaking when judged values are equal. */
  rng: Rng
  /**
   * Extra prospects outside the active roster (e.g. AHL affiliate / junior),
   * each tagged with where they currently play. Folded into Top Prospects so the
   * report shows the whole org's young talent and where it is.
   */
  prospectPool?: Array<{ player: Player; location: string }>
}

/** EHM's category best labels. */
const CATEGORY_LABELS = [
  'Biggest Star',
  'Best Leader',
  'Best Skater',
  'Best Shooter',
  'Hardest Shot',
  'Best At Faceoffs',
  'Best Stickhandler',
  'Best Checker',
  'Best Enforcer',
  'Most Physical',
  'Most Overrated',
  'Most Underrated',
] as const

type CategoryLabel = (typeof CATEGORY_LABELS)[number]

/** Salts for each category (stable per-category, different from judgedOverall salt). */
const CATEGORY_SALT: Record<CategoryLabel, number> = {
  'Biggest Star': 100,
  'Best Leader': 101,
  'Best Skater': 102,
  'Best Shooter': 103,
  'Hardest Shot': 104,
  'Best At Faceoffs': 105,
  'Best Stickhandler': 106,
  'Best Checker': 107,
  'Best Enforcer': 108,
  'Most Physical': 109,
  'Most Overrated': 110,
  'Most Underrated': 111,
}

/**
 * Build the ranked AGM report.
 *
 * Key design choices:
 *  1. judgedOverall/judgedPotential are computed once per player then reused.
 *  2. Tier is assigned on judgedOverall/judgedPotential, so a low-judgment AGM
 *     can misclassify players.
 *  3. Category bests use category-specific stable salts — so "Best Skater"
 *     and "Biggest Star" can disagree (as in real life).
 *  4. Overrated/Underrated compare judged vs a reputation proxy derived from age
 *     and current contract salary (salary = proxy for public reputation).
 */
export function buildAgmReport(args: BuildAgmReportArgs): AgmReport {
  const { roster, agm } = args

  // ── 1. Compute judged values for every roster player ──────────────────────
  interface RosterEntry {
    player: Player
    trueOverall: number
    truePotential: number
    judgedOverall: number
    judgedPotential: number
    tier: 'nhl' | 'reserve' | 'prospect'
  }

  const entries: RosterEntry[] = roster.map((player) => {
    const trueOvr = ratedOverall(player)
    const truePot = potentialOverall(player)

    // Salt 1 = judgedOverall, Salt 2 = judgedPotential
    const jOvr = judgedValue(trueOvr, agm.judgment, player.id as string, 1)
    const jPot = judgedValue(truePot, agm.judgment, player.id as string, 2)

    // Tier classification based on judged values
    let tier: 'nhl' | 'reserve' | 'prospect'
    if (player.age < 23 && jPot > jOvr + 5) {
      tier = 'prospect'
    } else if (jOvr >= 70) {
      tier = 'nhl'
    } else if (jOvr >= 55) {
      // Could go either way — AGM classifies based on depth of roster need
      tier = jOvr >= 63 ? 'nhl' : 'reserve'
    } else {
      tier = 'reserve'
    }

    return { player, trueOverall: trueOvr, truePotential: truePot, judgedOverall: jOvr, judgedPotential: jPot, tier }
  })

  // ── 2. Depth chart (whole org: NHL roster + AHL/pool, tagged by location) ────
  const toRanked = (entry: RosterEntry, location: string): AgmRankedPlayer => ({
    playerId: entry.player.id as string,
    name: entry.player.name,
    position: entry.player.position,
    age: entry.player.age,
    judgedOverall: entry.judgedOverall,
    judgedPotential: entry.judgedPotential,
    tier: entry.tier,
    location,
  })

  // The wider org pool (AHL affiliate + other-team prospects), judged by the AGM.
  const poolRanked: AgmRankedPlayer[] = (args.prospectPool ?? []).map(({ player, location }) => ({
    playerId: player.id as string,
    name: player.name,
    position: player.position,
    age: player.age,
    judgedOverall: judgedValue(ratedOverall(player), agm.judgment, player.id as string, 1),
    judgedPotential: judgedValue(potentialOverall(player), agm.judgment, player.id as string, 2),
    tier: 'prospect' as const,
    location,
  }))

  const colFor = (pos: string): AgmRankedPlayer[] =>
    [
      ...entries.filter((e) => e.player.position === pos).map((e) => toRanked(e, 'NHL')),
      ...poolRanked.filter((p) => p.position === pos),
    ].sort((a, b) => b.judgedOverall - a.judgedOverall)

  // W maps to both LW and RW slots — split even/odd after merging NHL + pool wings.
  const allWings = [
    ...entries.filter((e) => e.player.position === 'W').map((e) => toRanked(e, 'NHL')),
    ...poolRanked.filter((p) => p.position === 'W'),
  ].sort((a, b) => b.judgedOverall - a.judgedOverall)

  const depthChart: AgmReport['depthChart'] = {
    goalies: colFor('G'),
    defensemen: colFor('D'),
    centers: colFor('C'),
    leftWings: allWings.filter((_, i) => i % 2 === 0),
    rightWings: allWings.filter((_, i) => i % 2 === 1),
  }

  // ── 3. Category bests ──────────────────────────────────────────────────────
  /**
   * Score each player for a category using the AGM's judgment (stable per salt).
   * The AGM doesn't see the raw attribute directly — he sees it with an error
   * whose magnitude is tied to his judgment.
   */
  function categoryScore(entry: RosterEntry, category: CategoryLabel): number {
    const p = entry.player
    const r = p.ratings
    const c = p.composites
    const salt = CATEGORY_SALT[category]

    // True score derived from the most relevant attribute(s)/composite
    let trueScore: number
    switch (category) {
      case 'Biggest Star':
        trueScore = entry.trueOverall
        break
      case 'Best Leader': {
        // Use the player's actual leadership attribute (0–100, from the DB) as
        // the backbone, with a small nudge from on-ice intangibles. Falls back to
        // a personality proxy for players without an imported leadership rating.
        const proxy = (p.personality.professionalism + p.personality.determination + p.personality.ambition) / 3 * 5
        const lead = p.leadership ?? proxy
        trueScore = Math.round(lead * 0.8 + proxy * 0.2)
        break
      }
      case 'Best Skater':
        trueScore = c.skating
        break
      case 'Best Shooter':
        trueScore = c.scoring
        break
      case 'Hardest Shot':
        trueScore = r.technical.slapShot
        break
      case 'Best At Faceoffs':
        trueScore = c.faceoffWin
        break
      case 'Best Stickhandler':
        trueScore = c.puckControl
        break
      case 'Best Checker':
        trueScore = c.defensiveZone
        break
      case 'Best Enforcer':
        trueScore = c.hitting
        break
      case 'Most Physical':
        trueScore = Math.round((c.hitting + r.physical.strength) / 2)
        break
      case 'Most Overrated': {
        // Overrated = AGM thinks you're worth less than your "reputation"
        // Reputation proxy: clamp salary-based assumption to 40–99 scale
        const repProxy = Math.min(99, Math.max(40, Math.round(entry.trueOverall * 0.9 + 5)))
        trueScore = Math.max(0, repProxy - entry.judgedOverall)
        break
      }
      case 'Most Underrated': {
        // Underrated = AGM thinks you're worth more than your "reputation"
        const repProxy = Math.min(99, Math.max(40, Math.round(entry.trueOverall * 0.9 + 5)))
        trueScore = Math.max(0, entry.judgedOverall - repProxy)
        break
      }
    }

    // Apply judgment error to the category score so a bad AGM is unreliable here too
    return judgedValue(Math.min(99, Math.max(1, trueScore)), agm.judgment, p.id as string, salt)
  }

  const skaters = entries.filter((e) => e.player.position !== 'G')
  const all = entries

  function bestInGroup(group: RosterEntry[], category: CategoryLabel): RosterEntry | undefined {
    if (group.length === 0) return undefined
    return group.reduce((best, entry) =>
      categoryScore(entry, category) > categoryScore(best, category) ? entry : best
    )
  }

  const categoryBests: AgmReport['categoryBests'] = []
  for (const category of CATEGORY_LABELS) {
    // Faceoffs → centers only; Hardest Shot → skaters; Enforcer/Physical → skaters
    let group: RosterEntry[]
    if (category === 'Best At Faceoffs') {
      group = entries.filter((e) => e.player.position === 'C')
      if (group.length === 0) group = skaters // fallback
    } else if (category === 'Best Enforcer' || category === 'Most Physical') {
      group = skaters.length > 0 ? skaters : all
    } else if (category === 'Biggest Star' || category === 'Best Leader') {
      group = all
    } else {
      group = skaters.length > 0 ? skaters : all
    }

    const winner = bestInGroup(group, category)
    if (winner) {
      categoryBests.push({
        category,
        playerId: winner.player.id as string,
        playerName: winner.player.name,
      })
    }
  }

  // ── 4. Top prospects — ranked by the AGM's view of overall VALUE ─────────────
  // Value weights ceiling most, current ability next, and rewards youth (a
  // younger player at the same ceiling is more valuable). Whole org: NHL kids +
  // AHL affiliate + other-team prospects.
  const rosterProspects = entries
    .filter((e) => e.player.age <= 23)
    .map((e) => toRanked(e, 'NHL'))
  const poolProspects = poolRanked.filter((p) => p.age <= 23)
  const prospectValue = (p: AgmRankedPlayer): number =>
    p.judgedPotential * 0.7 + p.judgedOverall * 0.3 + Math.max(0, 23 - p.age) * 0.6
  const topProspects = [...rosterProspects, ...poolProspects]
    .sort((a, b) => prospectValue(b) - prospectValue(a))
    .slice(0, 12)

  return { depthChart, categoryBests, topProspects }
}
