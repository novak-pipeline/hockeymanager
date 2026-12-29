/**
 * Mod database format, validator, and loader.
 *
 * Community mods ship real-roster data as a self-contained JSON file that this
 * module loads into a sim-ready LeagueData. The game itself never ships real
 * player/team data (legal requirement — see docs/DATA-SOURCES.md and MODDING.md).
 *
 * Format version: 1
 *
 * JSON file layout:
 *   { formatVersion: 1, meta: {...}, conferences: [...] }
 *
 * See MODDING.md for the full documented schema with a worked example.
 */

import { isSkinTone } from '../domain/skinTone'
import { ERA_WISHES, isEraWish, type EraWish } from '../domain/classicEra'
import {
  asLeagueId,
  asPlayerId,
  asTeamId,
  type Conference,
  type Contract,
  type Division,
  type GoalieAttributes,
  type League,
  type Lines,
  type Player,
  type PlayerId,
  type RawAttributes,
  type ScheduledGame,
  type Standing,
  type Team,
  type TeamId
} from '@domain'
import { alignGoalieToRating, computeComposites, overall } from '@engine/ratings/composites'
import { lowerLeague } from '@engine/league/lowerFarm'
import { deriveConsistency } from '@engine/league/consistency'
import { rollPersonality } from '@engine/league/personalityRoll'
import { Rng, deriveSeed } from '@engine/shared/rng'
import type { PlayerRole } from '@domain'
import { buildSchedule, buildWeightedSchedule, freshStanding, DEFAULT_SALARY_CAP, budgetForCap, type ScheduleTeam } from './generate'
import { buildCompetitions, type RawCompetition } from './leagueWorld'
import type { Competition } from '@domain'
import type { LeagueData } from './generate'
import type { ClubIdentity } from '@domain/clubIdentity'
import { shippedCrest } from './shippedCrests'
import { LEAGUE_RULES } from './leagueRules'
import { FIRST_NAMES, LAST_NAMES } from './names'
import {
  demeanor,
  generateTeamStaff,
  type StaffMember,
  type TeamStaff,
} from '@engine/league/staff'

/** Fold case and accents so "Ambri" matches "Ambrì-Piotta". */
function foldName(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

/**
 * The club's display name from its city and nickname. EHM's European clubs
 * often carry the city (or part of it) AS the nickname, and joining them
 * blindly printed "Omsk Omsk", "Nizhny Novgorod Novgorod", "Hradec Kralove
 * Králové" and "Ambri Ambrì-Piotta" about 300 times a season (audit F12).
 */
export function clubDisplayName(city: string, nickname: string): string {
  const c = (city ?? '').trim()
  const n = (nickname ?? '').trim()
  if (!n) return c
  if (!c) return n
  const fc = foldName(c)
  const fn = foldName(n)
  if (fc.replace(/-/g, ' ') === fn.replace(/-/g, ' ')) return n
  // The nickname is the tail of the city: "Nizhny Novgorod" + "Novgorod".
  if (fc.endsWith(' ' + fn)) return c
  // The nickname already contains the city: "Ambri" + "Ambrì-Piotta".
  if (fn.startsWith(fc + ' ') || fn.startsWith(fc + '-') || fn.endsWith(' ' + fc)) return n
  return `${c} ${n}`
}

/* ─────────────────────────── Public schema types ─────────────────────────── */

/**
 * Flat attribute map accepted in ModPlayer.attributes.
 * All keys are optional overrides; omitted keys are synthesised from `overall`.
 */
export interface ModPlayerAttributes {
  // Technical
  wristShot?: number
  slapShot?: number
  stickhandling?: number
  passing?: number
  deflections?: number
  faceoffs?: number
  // Physical
  speed?: number
  acceleration?: number
  strength?: number
  balance?: number
  stamina?: number
  agility?: number
  height?: number
  // Mental
  offensiveIQ?: number
  defensiveIQ?: number
  positioning?: number
  vision?: number
  aggression?: number
  composure?: number
  workRate?: number
  discipline?: number
  anticipation?: number
  // Defensive
  checking?: number
  shotBlocking?: number
  stickChecking?: number
  takeaway?: number
  // Goalie
  reflexes?: number
  positioningG?: number
  reboundControl?: number
  glove?: number
  blocker?: number
  recovery?: number
  puckHandlingG?: number
}

export interface ModContract {
  /** Annual salary in dollars (e.g. 5_000_000). */
  salary: number
  years: number
  /** #185: real trade protection from the source DB. Present ⇒ used verbatim;
   *  absent ⇒ a realistic veteran-only fallback is synthesised. A no-movement
   *  clause implies a no-trade clause. */
  noTradeClause?: boolean
  noMovementClause?: boolean
  /** A two-way deal (farm pay in the minors, no waivers). Absent: rolled for depth players. */
  twoWay?: boolean
}

export interface ModPlayer {
  skinTone?: number
  /**
   * Mod-stable external key used to cross-reference between databases, e.g.
   * "nhl-8478402". Must be unique within the mod.
   */
  externalId: string
  name: string
  /** Age at season start. Must be 16–45. */
  age: number
  position: 'C' | 'W' | 'D' | 'G'
  handedness: 'L' | 'R'
  /** Optional facepack image key resolved to faces/<faceId>.png. */
  faceId?: string
  /**
   * Single 1–99 shorthand overall. When provided without `attributes`, the
   * loader synthesises a coherent RawAttributes spread centred on this value.
   * When `attributes` is also present, individual overrides are applied on top.
   */
  overall?: number
  /**
   * Optional flat per-attribute overrides (1–99 each). Keys that are omitted
   * are synthesised from `overall` (or 50 if `overall` is also absent).
   */
  attributes?: ModPlayerAttributes
  /**
   * Potential ceiling as a 1–99 overall. Omitted = synthesised from age
   * and overall (younger players get more headroom).
   */
  potential?: number
  /**
   * The ceiling attribute by attribute (1–99 each), as the game's own league carries it. Read when neither
   * `potential` nor `potentialRange` is given.
   */
  potentialAttributes?: ModPlayerAttributes
  /**
   * Potential RANGE [lo, hi] (1–99 overall) from an EHM negative-PA code. When
   * present the loader ROLLS the true ceiling within this band using the career
   * seed (option B) — so the same prospect booms or busts differently per save.
   * `potential` is the deterministic fallback midpoint.
   */
  potentialRange?: [number, number]
  contract?: ModContract
  /**
   * Optional explicit role (e.g. 'playmaker', 'shutdownD'). When omitted, the
   * loader picks a role at random weighted by position. Mods built from a real
   * DB should set this so a player's role matches reality.
   */
  role?: PlayerRole
  /**
   * Optional FM-style personality (each 1–20). Drives development, morale,
   * locker-room chemistry, and contract demands. Omitted = randomised.
   */
  personality?: {
    ambition: number
    professionalism: number
    loyalty: number
    temperament: number
    determination: number
  }
  /** Optional display-only bio fields from the source DB. */
  nationality?: string
  birthplace?: string
  jerseyNumber?: number
  heightCm?: number
  weightKg?: number
  /** Optional broadcast respelling ("MAR-tin NEH-chahs" or "NEH-chahs") — how
   *  the commentary booth said the name. Still accepted so existing mods load.
   *  @deprecated Unused since the voiced booth was removed (2026-12-13). */
  pronunciation?: string

  /**
   * Extended EHM-sourced gameplay attributes (1–99). Absent on thin/fictional
   * mods — all systems fall back to current behaviour when these are missing.
   */
  /** Durability tendency (1–99). Scales per-game injury chance in condition.ts. */
  injuryProneness?: number
  /** Fitness recovery rate (1–99). Boosts fatigue recovery in condition.ts. */
  naturalFitness?: number
  /** Puck-battle / fighting effectiveness (1–99). */
  fighting?: number
  /** Creative/unpredictable play tendency (1–99). Nudges playmaking composites. */
  flair?: number
  /** Agitator/instigator tendency (1–99). Nudges penalty minutes. */
  agitation?: number
  /** Skating mobility and positioning in motion (1–99). */
  movement?: number
  /** One-on-one effectiveness in tight spaces (1–99). */
  oneOnOnes?: number
  /** Positional flexibility across multiple roles (1–99). */
  versatility?: number
  /** Room leadership presence (1–99). Preferred over personality proxy for captaincy. */
  leadership?: number
  /** Team-first cooperative tendency (1–99). Feeds locker-room chemistry. */
  teamwork?: number

  /**
   * Personality-adjacent EHM attributes (1–20, matching EHM's native scale).
   */
  /** Ability to adapt to a new team/system (1–20). */
  adaptability?: number
  /** Composure in high-stakes situations (1–20). */
  pressure?: number
  /** Fair-play and respect-for-opponents trait (1–20). */
  sportsmanship?: number
  /** How reliably he plays to his ability night to night (1–20). Absent: derived. */
  consistency?: number

  /**
   * Career history counts. Absent on fictional players.
   */
  intlApps?: number
  intlGoals?: number
  intlAssists?: number
  stanleyCups?: number

  /**
   * Reputation ratings (0–200, stored as-is from the EHM DB).
   */
  homeReputation?: number
  currentReputation?: number
  worldReputation?: number

  /**
   * Draft status flags.
   */
  nhlDraftEligible?: boolean
  nhlDrafted?: boolean

  /** Preferred junior league / development pathway string. */
  juniorPreference?: string

  /** Entry-draft record from the source DB. */
  draftYear?: number
  draftRound?: number
  draftOverall?: number
  draftClub?: string
  /** The club that holds his unsigned rights when it is not the one that drafted him; "" when nobody does. Absent: his `draftClub`. */
  rightsClub?: string
  /** The draft year in which the unsigned rights his `draftClub` holds run out. Absent: worked out from where he plays. */
  rightsDeadlineYear?: number

  /** Real season-by-season career history (newest first). Display-only. */
  careerHistory?: ModCareerSeason[]
}

/** One historical season row as emitted by the EHM importer (raw field names). */
export interface ModCareerSeason {
  year: number
  club: string
  league: string
  gp: number
  g: number
  a: number
  pim: number
  plusMinus: number
  mins: number
  ga: number
  so: number
  w: number
  l: number
  otl: number
  saves: number
}

/**
 * A real non-player staff member imported from EHM or supplied by a mod.
 * Maps onto StaffMember — missing optional fields are synthesised by the loader.
 */
export interface ModStaff {
  name: string
  /** Must match one of the StaffMember role values. */
  role: StaffMember['role']
  /** 1–99 quality rating (from CA/2 in the EHM export). */
  rating: number
  /** 0–100 judgment (optional; synthesised if absent). */
  judgment?: number
  /** Optional specialty label, e.g. "Defense", "Prospects". */
  specialty?: string
  /** Per-discipline attributes (EHM 1–20) from the source DB. */
  attributes?: import('@engine/league/staff').StaffAttributes
  /** Facepack image key resolved to faces/<faceId>.png. */
  faceId?: string
}

/**
 * Optional AHL affiliate definition on a mod team.
 *
 * When present, the loader creates a linked AHL Team from this data.
 * When absent, the loader synthesises a small fictional affiliate so every
 * NHL team always has one.
 */
export interface ModAffiliate {
  city: string
  nickname: string
  /** Exactly 3 characters. */
  abbreviation: string
  /** Primary jersey color as '#RRGGBB'. */
  primary: string
  /** Secondary jersey color as '#RRGGBB'. */
  secondary: string
  /** Third colour as '#RRGGBB'. */
  tertiary?: string
  /** One of the game's own farm crests and sweater sets ("BOS-farm"). An unknown key is ignored. */
  crest?: string
  /**
   * Affiliate roster. Minimum 12 skaters (C/W/D) and 2 goalies.
   * Can be thin — the loader backfills from NHL overflow if fewer than 16 total.
   */
  players: ModPlayer[]
  /** The farm's own staff. Shown on its page, which leaves an empty chair out. */
  staff?: ModStaff[]
}

export interface ModTeam {
  /**
   * Mod-stable external key, e.g. "nhl-team-10". Must be unique within the
   * mod.
   */
  externalId: string
  city: string
  nickname: string
  abbreviation: string
  /** Primary jersey color as '#RRGGBB'. */
  primary: string
  /** Secondary jersey color as '#RRGGBB'. */
  secondary: string
  /** Third colour as '#RRGGBB'. */
  tertiary?: string
  /** One of the game's own crests and sweater sets, named by its club's tag ("BOS"). An unknown key is ignored. */
  crest?: string
  /** Optional logo image key resolved to logos/<logoId>.png. */
  logoId?: string
  /** Must include >= 17 skaters (C/W/D combined) and >= 2 goalies. */
  players: ModPlayer[]
  /**
   * Optional AHL affiliate. When present, loaded as a tier:'ahl' Team linked
   * to this NHL parent. When absent, a fictional affiliate is synthesised so
   * every NHL team always has one in the generated LeagueData.
   */
  affiliate?: ModAffiliate
  /**
   * externalId of the club one level under the farm this one works with: a team of a
   * competition with the abbrev "ECHL". One of those clubs may serve two big clubs. Absent
   * (or a club the mod does not have): the nearest with a place (engine/league/lowerFarm.ts).
   */
  lowerAffiliate?: string
  /**
   * Optional real non-player staff. When present the loader builds a TeamStaff
   * from these entries and stores it in LeagueData.staffByTeam. Missing roles
   * (e.g. no owner in the import) are synthesised so every slot is always filled.
   * On a club of another league: shown on its page, which leaves an empty chair out.
   */
  staff?: ModStaff[]
  /** Home arena name from the source DB. */
  arena?: string
  /** Home arena capacity from the source DB. */
  arenaCapacity?: number
  /** Retired jersey numbers from the source DB. */
  retiredNumbers?: Array<{ number: number; player: string }>
}

export interface ModDivision {
  name: string
  teams: ModTeam[]
}

export interface ModConference {
  name: string
  divisions: ModDivision[]
}

export interface ModMeta {
  name: string
  /** What the league is called in the game, when it is not the database's own name. */
  leagueName?: string
  author?: string
  /** Season label, e.g. "2024-25". Unless `rules.startYear` says otherwise, the career opens in this season (its
   *  first year); see {@link modStartYear}. */
  season?: string
}

/**
 * Top-level mod database. Serialise as JSON with formatVersion: 1.
 *
 * Structural requirements:
 *  - Total team count must be even and >= 4.
 *  - Each team must have >= 17 skaters (C + W + D) and >= 2 goalies.
 *  - Colors must be valid '#RRGGBB' hex strings.
 *  - All per-attribute overrides must be in 1–99.
 *  - age must be 16–45.
 */
/**
 * A wider-world league (#95): the NHL's feeders (AHL/ECHL/CHL/USHL/NCAA) and the
 * international leagues (KHL/SHL/Liiga/…). Imported as quick-sim/background
 * competitions; the loader builds their teams + players and assembles
 * League.competitions via buildCompetitions. Optional and additive.
 */
export interface ModCompetition {
  /** Stable id, e.g. "ontario-hockey-league". */
  id: string
  name: string
  /** League abbrev recognised by the NHLe strength model (e.g. "OHL", "KHL"). */
  abbrev: string
  nation: string
  /** Division level within its nation: 1 = top tier, 2, 3 … */
  level: number
  /** EHM league reputation (~0–20). */
  reputation: number
  parentId?: string
  /** Junior age cap, if a junior league. */
  upperAgeLimit?: number
  /** Member clubs. Each needs >= 2 G, 5 D, 9 F to ice quick-sim lines. */
  teams: ModTeam[]
}

/**
 * League-wide rules a mod can override. Additive and optional: anything absent
 * falls back to the engine default, so mods written before this block existed
 * load exactly as they did.
 */
export interface ModRules {
  /**
   * The NHL salary ceiling for the mod's opening season, in dollars.
   *
   * This matters because a real-roster database carries real contracts, and
   * real contracts are priced against the real cap of their season. Load a
   * 2026-27 roster under a hardcoded $88.0M ceiling and every club opens ~$16M
   * over a wall that does not exist — no signings, no trades, a GM who is not
   * passive but forbidden. Defaults to DEFAULT_SALARY_CAP.
   */
  salaryCap?: number
  /**
   * The calendar year the mod's opening season starts (2026 = the 2026-27 season). Absent: read from
   * `meta.season` ("2026-27"), else the shipped rules edition's opening year. A real-roster database is a
   * snapshot of one summer: its contracts count years from that season, its draft picks were made that June and
   * its ages follow EHM's calendar-year rule for that season (age = season's first year − birth year), so the
   * career has to open there, not in the shipped default (docs/YEARLY-UPDATES.md §4, item 2).
   */
  startYear?: number
  /**
   * Regular-season games per club, for every season of the career (an era database's 80, a 70-game lockout year
   * kept as a league's norm). Counted for the full 32-club, 2-conference, 4-division shape; another shape keeps its
   * own count moved by the same games. Absent: the shipped rules edition's length for each season (82 in 2025-26,
   * 84 from 2026-27).
   */
  gamesPerSeason?: number
  /**
   * The league minimum, in the opening season's dollars, kept for the whole career and moved with the ceiling.
   * Absent: the real figure season by season for a league at the real ceiling, else the shipped share of this
   * mod's own `salaryCap`.
   */
  minSalary?: number
  /**
   * The longest contract a club may give its own player (`maxTermOwnClub`) and another club's free agent
   * (`maxTermFreeAgent`), kept for the whole career. Absent: a league at the real ceiling follows the real rules
   * (8 and 7, then 7 and 6 from 2026-27); one with a ceiling of its own stays at 8 and 7.
   */
  maxTermOwnClub?: number
  maxTermFreeAgent?: number
  /**
   * Real trophy and award names for this league (The Office plaques read them). Keys:
   * 'championship', 'bestRecord', 'playoffMvp', and the engine's award ids ('Most Valuable
   * Player', 'Art Ross Trophy', 'Top Goal Scorer', 'Best Playmaker', 'Best Defenseman',
   * 'Rookie of the Year', 'Best Goaltender'). Absent → the fictional DB's own names.
   */
  trophyNames?: Record<string, string>
  /**
   * Watched games are shown as an old broadcast (src/domain/classicEra.ts): 'film', 'earlyColour', 'videotape', or 'byYear' to
   * follow the career's own seasons. The player can turn it off in Settings. Absent: today's picture.
   */
  era?: EraWish
}

export interface ModDatabase {
  formatVersion: 1
  meta: ModMeta
  conferences: ModConference[]
  /** Optional league-wide rule overrides (salary ceiling, …). Absent = engine
   *  defaults, which is what every mod written before this field did. */
  rules?: ModRules
  /** Optional wider-world leagues beyond the NHL. Absent on NHL-only mods. */
  competitions?: ModCompetition[]
  /** Optional real club/league history (champions + franchise records) exported
   *  from the source DB. Absent on mods without a history block. Additive. */
  history?: import('@engine/story/records').ImportedHistory
  /**
   * Written by the roster editor for a database made from the game's own league: the seed of the world it came from.
   * Its pay is on the generated scale, its youngest birth years are already in the junior leagues, and its clubs keep
   * the staff that world gave them (src/data/leagueDatabase.ts).
   */
  generated?: { seed: number }
}

/* ─────────────────────────── Validation ─────────────────────────── */

/** Parse a '#RRGGBB' string to a 0xRRGGBB integer, or return null. */
export function parseColor(s: string): number | null {
  if (typeof s !== 'string') return null
  const m = /^#([0-9a-fA-F]{6})$/.exec(s.trim())
  if (!m) return null
  return parseInt(m[1], 16)
}

function fail(msg: string): never {
  throw new Error(`ModDatabase validation error: ${msg}`)
}

function assertString(v: unknown, path: string): asserts v is string {
  if (typeof v !== 'string' || v.trim() === '') fail(`${path} must be a non-empty string`)
}

function assertNumber(v: unknown, path: string): asserts v is number {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${path} must be a finite number`)
}

function assertArray(v: unknown, path: string): asserts v is unknown[] {
  if (!Array.isArray(v)) fail(`${path} must be an array`)
}

function assertObject(v: unknown, path: string): asserts v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    fail(`${path} must be an object`)
}

const VALID_POSITIONS = new Set(['C', 'W', 'D', 'G'])
const VALID_HANDEDNESS = new Set(['L', 'R'])
const ATTR_KEYS = new Set<string>([
  'wristShot', 'slapShot', 'stickhandling', 'passing', 'deflections', 'faceoffs',
  'speed', 'acceleration', 'strength', 'balance', 'stamina', 'agility', 'height',
  'offensiveIQ', 'defensiveIQ', 'positioning', 'vision', 'aggression', 'composure',
  'workRate', 'discipline', 'anticipation',
  'checking', 'shotBlocking', 'stickChecking', 'takeaway',
  'reflexes', 'positioningG', 'reboundControl', 'glove', 'blocker', 'recovery', 'puckHandlingG'
])

const ROLE_KEYS = new Set<PlayerRole>([
  'sniper', 'playmaker', 'twoWay', 'powerForward', 'enforcer',
  'offensiveD', 'shutdownD', 'stayAtHomeD', 'starter', 'backup'
])

const STAFF_ROLE_KEYS = new Set<StaffMember['role']>([
  'headCoach', 'assistantCoach', 'assistantGM', 'scout', 'physio', 'owner'
])

function validatePlayer(raw: unknown, path: string, minAge = 16): ModPlayer {
  assertObject(raw, path)
  const r = raw as Record<string, unknown>

  assertString(r['externalId'], `${path}.externalId`)
  assertString(r['name'], `${path}.name`)
  assertNumber(r['age'], `${path}.age`)
  if ((r['age'] as number) < minAge || (r['age'] as number) > 45)
    fail(`${path}.age must be ${minAge}–45, got ${r['age']}`)

  if (!VALID_POSITIONS.has(r['position'] as string))
    fail(`${path}.position must be C | W | D | G, got ${JSON.stringify(r['position'])}`)
  if (!VALID_HANDEDNESS.has(r['handedness'] as string))
    fail(`${path}.handedness must be L | R, got ${JSON.stringify(r['handedness'])}`)

  if (r['skinTone'] !== undefined && !isSkinTone(r['skinTone'])) fail(path + '.skinTone must be an integer from 0 to 7')
  if (r['faceId'] !== undefined) assertString(r['faceId'], `${path}.faceId`)

  if (r['overall'] !== undefined) {
    assertNumber(r['overall'], `${path}.overall`)
    const ovr = r['overall'] as number
    if (ovr < 1 || ovr > 99) fail(`${path}.overall must be 1–99, got ${ovr}`)
  }

  if (r['potential'] !== undefined) {
    assertNumber(r['potential'], `${path}.potential`)
    const pot = r['potential'] as number
    if (pot < 1 || pot > 99) fail(`${path}.potential must be 1–99, got ${pot}`)
  }

  for (const block of ['attributes', 'potentialAttributes'] as const) {
    if (r[block] === undefined) continue
    assertObject(r[block], `${path}.${block}`)
    for (const [k, v] of Object.entries(r[block] as Record<string, unknown>)) {
      if (!ATTR_KEYS.has(k)) fail(`${path}.${block}: unknown key "${k}"`)
      assertNumber(v, `${path}.${block}.${k}`)
      const n = v as number
      if (n < 1 || n > 99) fail(`${path}.${block}.${k} must be 1–99, got ${n}`)
    }
  }

  if (r['contract'] !== undefined) {
    assertObject(r['contract'], `${path}.contract`)
    const c = r['contract'] as Record<string, unknown>
    assertNumber(c['salary'], `${path}.contract.salary`)
    assertNumber(c['years'], `${path}.contract.years`)
    if ((c['years'] as number) < 1 || (c['years'] as number) > 8)
      fail(`${path}.contract.years must be 1–8, got ${c['years']}`)
  }

  if (r['role'] !== undefined && !ROLE_KEYS.has(r['role'] as PlayerRole))
    fail(`${path}.role is not a valid PlayerRole: "${r['role']}"`)

  if (r['personality'] !== undefined) {
    assertObject(r['personality'], `${path}.personality`)
    const pe = r['personality'] as Record<string, unknown>
    for (const k of ['ambition', 'professionalism', 'loyalty', 'temperament', 'determination']) {
      assertNumber(pe[k], `${path}.personality.${k}`)
      const n = pe[k] as number
      if (n < 1 || n > 20) fail(`${path}.personality.${k} must be 1–20, got ${n}`)
    }
  }

  // Extended EHM gameplay attributes (1–99)
  for (const k of [
    'injuryProneness', 'naturalFitness', 'fighting', 'flair', 'agitation',
    'movement', 'oneOnOnes', 'versatility', 'leadership', 'teamwork'
  ]) {
    if (r[k] !== undefined) {
      assertNumber(r[k], `${path}.${k}`)
      const n = r[k] as number
      if (n < 1 || n > 99) fail(`${path}.${k} must be 1–99, got ${n}`)
    }
  }

  // Personality-adjacent attributes (1–20)
  for (const k of ['adaptability', 'pressure', 'sportsmanship', 'consistency']) {
    if (r[k] !== undefined) {
      assertNumber(r[k], `${path}.${k}`)
      const n = r[k] as number
      if (n < 1 || n > 20) fail(`${path}.${k} must be 1–20, got ${n}`)
    }
  }

  // History counts (non-negative integers)
  for (const k of ['intlApps', 'intlGoals', 'intlAssists', 'stanleyCups']) {
    if (r[k] !== undefined) {
      assertNumber(r[k], `${path}.${k}`)
      const n = r[k] as number
      if (!Number.isInteger(n) || n < 0) fail(`${path}.${k} must be a non-negative integer, got ${n}`)
    }
  }

  // Reputation ratings (non-negative integers, 0–200)
  for (const k of ['homeReputation', 'currentReputation', 'worldReputation']) {
    if (r[k] !== undefined) {
      assertNumber(r[k], `${path}.${k}`)
      const n = r[k] as number
      if (!Number.isInteger(n) || n < 0) fail(`${path}.${k} must be a non-negative integer, got ${n}`)
    }
  }

  // Draft flags (booleans)
  for (const k of ['nhlDraftEligible', 'nhlDrafted']) {
    if (r[k] !== undefined && typeof r[k] !== 'boolean')
      fail(`${path}.${k} must be a boolean, got ${JSON.stringify(r[k])}`)
  }

  // Bio: optional, but a wrong type here would break a screen later.
  for (const k of ['nationality', 'birthplace', 'draftClub', 'rightsClub']) {
    if (r[k] !== undefined && r[k] !== null && typeof r[k] !== 'string') fail(`${path}.${k} must be text, got ${JSON.stringify(r[k])}`)
  }
  for (const k of ['jerseyNumber', 'heightCm', 'weightKg', 'draftYear', 'draftRound', 'draftOverall', 'rightsDeadlineYear']) {
    if (r[k] !== undefined && r[k] !== null) assertNumber(r[k], `${path}.${k}`)
  }

  // Junior preference string
  if (r['juniorPreference'] !== undefined) assertString(r['juniorPreference'], `${path}.juniorPreference`)

  return r as unknown as ModPlayer
}

function validateStaff(raw: unknown, path: string): ModStaff {
  assertObject(raw, path)
  const r = raw as Record<string, unknown>
  assertString(r['name'], `${path}.name`)
  if (!STAFF_ROLE_KEYS.has(r['role'] as StaffMember['role']))
    fail(`${path}.role must be one of ${[...STAFF_ROLE_KEYS].join('|')}, got "${r['role']}"`)
  assertNumber(r['rating'], `${path}.rating`)
  const rating = r['rating'] as number
  if (rating < 1 || rating > 99) fail(`${path}.rating must be 1–99, got ${rating}`)
  if (r['judgment'] !== undefined) {
    assertNumber(r['judgment'], `${path}.judgment`)
    const j = r['judgment'] as number
    if (j < 0 || j > 100) fail(`${path}.judgment must be 0–100, got ${j}`)
  }
  if (r['specialty'] !== undefined) assertString(r['specialty'], `${path}.specialty`)
  if (r['faceId'] !== undefined) assertString(r['faceId'], `${path}.faceId`)
  return r as unknown as ModStaff
}

/** The optional staff list of a farm or a club of another league, checked like an NHL club's. */
function staffOf(r: Record<string, unknown>, path: string): { staff?: ModStaff[] } {
  if (r['staff'] === undefined) return {}
  assertArray(r['staff'], `${path}.staff`)
  return { staff: (r['staff'] as unknown[]).map((s, i) => validateStaff(s, `${path}.staff[${i}]`)) }
}

function validateAffiliate(raw: unknown, path: string): ModAffiliate {
  assertObject(raw, path)
  const r = raw as Record<string, unknown>

  assertString(r['city'], `${path}.city`)
  assertString(r['nickname'], `${path}.nickname`)
  assertString(r['abbreviation'], `${path}.abbreviation`)
  if ((r['abbreviation'] as string).length !== 3)
    fail(`${path}.abbreviation must be exactly 3 characters, got "${r['abbreviation']}"`)

  assertString(r['primary'], `${path}.primary`)
  if (parseColor(r['primary'] as string) === null)
    fail(`${path}.primary must be a '#RRGGBB' hex color, got "${r['primary']}"`)

  assertString(r['secondary'], `${path}.secondary`)
  if (parseColor(r['secondary'] as string) === null)
    fail(`${path}.secondary must be a '#RRGGBB' hex color, got "${r['secondary']}"`)

  assertArray(r['players'], `${path}.players`)
  const players: ModPlayer[] = (r['players'] as unknown[]).map((p, i) =>
    validatePlayer(p, `${path}.players[${i}]`)
  )

  // No roster-size minimum here: an affiliate may be thin or empty at any
  // position (imported real-roster DBs often have sparse AHL clubs). The loader
  // tops every affiliate up to valid minimums with synthesised depth fillers.

  return { ...r, players, ...staffOf(r, path) } as ModAffiliate
}

function validateTeam(raw: unknown, path: string): ModTeam {
  assertObject(raw, path)
  const r = raw as Record<string, unknown>

  assertString(r['externalId'], `${path}.externalId`)
  assertString(r['city'], `${path}.city`)
  assertString(r['nickname'], `${path}.nickname`)
  assertString(r['abbreviation'], `${path}.abbreviation`)
  if ((r['abbreviation'] as string).length !== 3)
    fail(`${path}.abbreviation must be exactly 3 characters, got "${r['abbreviation']}"`)

  assertString(r['primary'], `${path}.primary`)
  if (parseColor(r['primary'] as string) === null)
    fail(`${path}.primary must be a '#RRGGBB' hex color, got "${r['primary']}"`)

  assertString(r['secondary'], `${path}.secondary`)
  if (parseColor(r['secondary'] as string) === null)
    fail(`${path}.secondary must be a '#RRGGBB' hex color, got "${r['secondary']}"`)

  if (r['logoId'] !== undefined) assertString(r['logoId'], `${path}.logoId`)
  if (r['lowerAffiliate'] !== undefined) assertString(r['lowerAffiliate'], `${path}.lowerAffiliate`)

  assertArray(r['players'], `${path}.players`)
  const players: ModPlayer[] = (r['players'] as unknown[]).map((p, i) =>
    validatePlayer(p, `${path}.players[${i}]`)
  )

  // Roster minimums: >= 17 skaters + >= 2 goalies.
  const skaters = players.filter((p) => p.position !== 'G')
  const goalies = players.filter((p) => p.position === 'G')
  if (skaters.length < 17)
    fail(`${path} must have at least 17 skaters (C/W/D), found ${skaters.length}`)
  if (goalies.length < 2)
    fail(`${path} must have at least 2 goalies, found ${goalies.length}`)

  // Check for duplicate externalIds within team.
  const seen = new Set<string>()
  for (const p of players) {
    if (seen.has(p.externalId))
      fail(`${path}: duplicate player externalId "${p.externalId}"`)
    seen.add(p.externalId)
  }

  // Validate optional affiliate.
  let affiliate: ModAffiliate | undefined
  if (r['affiliate'] !== undefined) {
    affiliate = validateAffiliate(r['affiliate'], `${path}.affiliate`)
  }

  // Validate optional staff array.
  let staff: ModStaff[] | undefined
  if (r['staff'] !== undefined) {
    assertArray(r['staff'], `${path}.staff`)
    staff = (r['staff'] as unknown[]).map((s, si) =>
      validateStaff(s, `${path}.staff[${si}]`)
    )
  }

  return {
    ...r,
    players,
    ...(affiliate !== undefined ? { affiliate } : {}),
    ...(staff !== undefined ? { staff } : {}),
  } as ModTeam
}

/**
 * Validate an unknown value as a ModDatabase.
 *
 * Throws a descriptive Error on any structural or semantic violation.
 * Returns a typed ModDatabase on success.
 */
export function validateModDatabase(x: unknown): ModDatabase {
  assertObject(x, 'ModDatabase')
  const r = x as Record<string, unknown>

  if (r['formatVersion'] !== 1)
    fail(`formatVersion must be 1, got ${JSON.stringify(r['formatVersion'])}`)

  assertObject(r['meta'], 'ModDatabase.meta')
  const meta = r['meta'] as Record<string, unknown>
  assertString(meta['name'], 'ModDatabase.meta.name')
  if (meta['author'] !== undefined) assertString(meta['author'], 'ModDatabase.meta.author')
  if (meta['season'] !== undefined) assertString(meta['season'], 'ModDatabase.meta.season')
  if (meta['leagueName'] !== undefined) assertString(meta['leagueName'], 'ModDatabase.meta.leagueName')
  let generated: ModDatabase['generated']
  if (r['generated'] !== undefined) {
    assertObject(r['generated'], 'ModDatabase.generated')
    const seed = (r['generated'] as Record<string, unknown>)['seed']
    if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) fail('ModDatabase.generated.seed must be a whole number')
    generated = { seed: seed as number }
  }

  assertArray(r['conferences'], 'ModDatabase.conferences')
  const rawConfs = r['conferences'] as unknown[]
  if (rawConfs.length === 0) fail('conferences must not be empty')

  const conferences: ModConference[] = rawConfs.map((conf, ci) => {
    const cPath = `conferences[${ci}]`
    assertObject(conf, cPath)
    const c = conf as Record<string, unknown>
    assertString(c['name'], `${cPath}.name`)
    assertArray(c['divisions'], `${cPath}.divisions`)
    const rawDivs = c['divisions'] as unknown[]
    if (rawDivs.length === 0) fail(`${cPath}.divisions must not be empty`)
    const divisions: ModDivision[] = rawDivs.map((div, di) => {
      const dPath = `${cPath}.divisions[${di}]`
      assertObject(div, dPath)
      const d = div as Record<string, unknown>
      assertString(d['name'], `${dPath}.name`)
      assertArray(d['teams'], `${dPath}.teams`)
      const teams: ModTeam[] = (d['teams'] as unknown[]).map((t, ti) =>
        validateTeam(t, `${dPath}.teams[${ti}]`)
      )
      return { name: d['name'] as string, teams }
    })
    return { name: c['name'] as string, divisions }
  })

  // Count total teams.
  let totalTeams = 0
  for (const conf of conferences) {
    for (const div of conf.divisions) {
      totalTeams += div.teams.length
    }
  }
  if (totalTeams < 4) fail(`total team count must be >= 4, found ${totalTeams}`)
  if (totalTeams % 2 !== 0) fail(`total team count must be even, found ${totalTeams}`)

  // Check for duplicate team externalIds across the whole mod.
  const teamIds = new Set<string>()
  for (const conf of conferences) {
    for (const div of conf.divisions) {
      for (const team of div.teams) {
        if (teamIds.has(team.externalId))
          fail(`duplicate team externalId "${team.externalId}"`)
        teamIds.add(team.externalId)
      }
    }
  }

  // Optional league-wide rules. Strict about types (a bad ceiling silently
  // falling back to 88e6 is exactly the failure this field exists to end), but
  // absent is always fine.
  let rules: ModRules | undefined
  if (r['rules'] !== undefined) {
    assertObject(r['rules'], 'ModDatabase.rules')
    const raw = r['rules'] as Record<string, unknown>
    if (raw['salaryCap'] !== undefined) {
      const cap = raw['salaryCap']
      if (typeof cap !== 'number' || !Number.isFinite(cap) || cap <= 0)
        fail(`ModDatabase.rules.salaryCap must be a positive number, got ${JSON.stringify(cap)}`)
      rules = { salaryCap: cap }
    }
    if (raw['startYear'] !== undefined) {
      const y = raw['startYear']
      if (typeof y !== 'number' || !Number.isInteger(y) || y < 1900 || y > 2200)
        fail(`ModDatabase.rules.startYear must be a calendar year, got ${JSON.stringify(y)}`)
      rules = { ...(rules ?? {}), startYear: y }
    }
    if (raw['gamesPerSeason'] !== undefined) {
      const n = raw['gamesPerSeason']
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 40 || n > 100)
        fail(`ModDatabase.rules.gamesPerSeason must be a whole number from 40 to 100, got ${JSON.stringify(n)}`)
      rules = { ...(rules ?? {}), gamesPerSeason: n }
    }
    if (raw['minSalary'] !== undefined) {
      const n = raw['minSalary']
      if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0)
        fail(`ModDatabase.rules.minSalary must be a positive number, got ${JSON.stringify(n)}`)
      rules = { ...(rules ?? {}), minSalary: n }
    }
    for (const key of ['maxTermOwnClub', 'maxTermFreeAgent'] as const) {
      const n = raw[key]
      if (n === undefined) continue
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 10)
        fail(`ModDatabase.rules.${key} must be a whole number from 1 to 10, got ${JSON.stringify(n)}`)
      rules = { ...(rules ?? {}), [key]: n }
    }
    if (raw['era'] !== undefined) {
      if (!isEraWish(raw['era'])) fail(`ModDatabase.rules.era must be one of ${ERA_WISHES.join(', ')}, got ${JSON.stringify(raw['era'])}`)
      rules = { ...(rules ?? {}), era: raw['era'] }
    }
    if (raw['trophyNames'] !== undefined) {
      const tn = raw['trophyNames']
      assertObject(tn, 'ModDatabase.rules.trophyNames')
      const names: Record<string, string> = {}
      for (const [k, v] of Object.entries(tn as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim() !== '') names[k] = v.trim()
      }
      rules = { ...(rules ?? {}), trophyNames: names }
    }
    if (rules === undefined) rules = {}
  }

  // Optional wider-world competitions (lenient — these are quick-sim leagues).
  let competitions: ModCompetition[] | undefined
  if (r['competitions'] !== undefined) {
    assertArray(r['competitions'], 'ModDatabase.competitions')
    competitions = (r['competitions'] as unknown[]).map((c, i) =>
      validateCompetition(c, `competitions[${i}]`)
    )
  }

  // Optional real history (champions + franchise records). Lenient: it is
  // display/records-seed data, so a malformed row is dropped, not fatal.
  const history = r['history'] !== undefined ? validateHistory(r['history']) : undefined

  return {
    formatVersion: 1,
    meta: {
      name: meta['name'] as string,
      ...(meta['author'] !== undefined ? { author: meta['author'] as string } : {}),
      ...(meta['season'] !== undefined ? { season: meta['season'] as string } : {}),
      ...(meta['leagueName'] !== undefined ? { leagueName: meta['leagueName'] as string } : {})
    },
    conferences,
    ...(rules !== undefined ? { rules } : {}),
    ...(competitions !== undefined ? { competitions } : {}),
    ...(history !== undefined ? { history } : {}),
    ...(generated !== undefined ? { generated } : {})
  }
}

/** Lenient parse of the optional `history` block: skips any row that doesn't
 *  have the expected primitive shape rather than failing the whole import. */
function validateHistory(raw: unknown): import('@engine/story/records').ImportedHistory {
  const empty = { clubRecords: [], competitionHistory: [] }
  if (typeof raw !== 'object' || raw === null) return empty
  const r = raw as Record<string, unknown>
  const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
  const str = (x: unknown): string => (typeof x === 'string' ? x : '')
  const clubRecords = Array.isArray(r['clubRecords'])
    ? (r['clubRecords'] as unknown[])
        .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
        .map((x) => ({
          club: str(x['club']),
          type: str(x['type']),
          year: num(x['year']),
          value: num(x['value']),
          player: str(x['player']),
        }))
        .filter((x) => x.club && x.type)
    : []
  const competitionHistory = Array.isArray(r['competitionHistory'])
    ? (r['competitionHistory'] as unknown[])
        .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
        .map((x) => ({
          competition: str(x['competition']),
          year: num(x['year']),
          champion: str(x['champion']),
          runnerUp: str(x['runnerUp']),
          third: str(x['third']),
          regularChampion: str(x['regularChampion']),
        }))
        .filter((x) => x.competition && x.year > 0)
    : []
  const HALL_CATEGORIES = new Set(['player', 'builder', 'official'])
  const hallOfFame = Array.isArray(r['hallOfFame'])
    ? (r['hallOfFame'] as unknown[])
        .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
        .filter((x) => HALL_CATEGORIES.has(str(x['category'])) && str(x['name']) !== '' && num(x['year']) > 0)
        .map((x) => ({
          name: str(x['name']),
          year: num(x['year']),
          category: str(x['category']) as import('@engine/story/hall').HallCategory,
          ...(str(x['position']) !== '' ? { position: str(x['position']) } : {}),
        }))
    : []
  return { clubRecords, competitionHistory, ...(hallOfFame.length > 0 ? { hallOfFame } : {}) }
}

/** Lenient team parse for wider-world competitions: validates players and
 *  colors but imposes no roster-size minimum and pads short abbreviations. */
function validateCompetitionTeam(raw: unknown, path: string): ModTeam {
  assertObject(raw, path)
  const r = raw as Record<string, unknown>
  assertString(r['externalId'], `${path}.externalId`)
  assertString(r['city'], `${path}.city`)
  assertString(r['nickname'], `${path}.nickname`)
  assertString(r['abbreviation'], `${path}.abbreviation`)
  const abbr = (r['abbreviation'] as string).toUpperCase().padEnd(3, 'X').slice(0, 3)
  assertString(r['primary'], `${path}.primary`)
  assertString(r['secondary'], `${path}.secondary`)
  const primary = parseColor(r['primary'] as string) !== null ? (r['primary'] as string) : '#444444'
  const secondary = parseColor(r['secondary'] as string) !== null ? (r['secondary'] as string) : '#cccccc'
  assertArray(r['players'], `${path}.players`)
  const players: ModPlayer[] = (r['players'] as unknown[]).map((p, i) =>
    // A 15-year-old can play junior, nothing higher.
    validatePlayer(p, `${path}.players[${i}]`, 15)
  )
  return { ...(r as object), abbreviation: abbr, primary, secondary, players, ...staffOf(r, path) } as ModTeam
}

function validateCompetition(raw: unknown, path: string): ModCompetition {
  assertObject(raw, path)
  const r = raw as Record<string, unknown>
  assertString(r['id'], `${path}.id`)
  assertString(r['name'], `${path}.name`)
  assertString(r['abbrev'], `${path}.abbrev`)
  assertArray(r['teams'], `${path}.teams`)
  const teams = (r['teams'] as unknown[]).map((t, i) => validateCompetitionTeam(t, `${path}.teams[${i}]`))
  const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const comp: ModCompetition = {
    id: r['id'] as string,
    name: r['name'] as string,
    abbrev: r['abbrev'] as string,
    nation: typeof r['nation'] === 'string' ? (r['nation'] as string) : '',
    level: num(r['level'], 1),
    reputation: num(r['reputation'], 10),
    teams,
  }
  if (typeof r['parentId'] === 'string') comp.parentId = r['parentId']
  if (typeof r['upperAgeLimit'] === 'number') comp.upperAgeLimit = r['upperAgeLimit'] as number
  return comp
}

/* ─────────────────────────── Loader ─────────────────────────── */

/** "2026-27", "2026-2027" or "2026/27" → 2026 (the second year must follow the first); anything else → null. */
export function parseSeasonLabel(label: string | undefined): number | null {
  const m = /^\s*(\d{4})\s*[-/–]\s*(\d{2}|\d{4})\s*$/.exec(label ?? '')
  if (!m) return null
  const y = Number(m[1])
  const second = Number(m[2])
  const follows = m[2]!.length === 2 ? second === (y + 1) % 100 : second === y + 1
  return follows ? y : null
}

/**
 * The calendar year a mod's career opens in: `rules.startYear`, else the first year of `meta.season`, else the
 * shipped edition's `startYear`. A summer takeover opens one year earlier, because the summer leads into the season
 * after the career's year (the worker does that).
 */
export function modStartYear(mod: Pick<ModDatabase, 'meta' | 'rules'>): number {
  return modDeclaredSeason(mod) ?? LEAGUE_RULES.startYear
}

/** The season a mod says it is (`rules.startYear`, else `meta.season`), or null when it says nothing. */
export function modDeclaredSeason(mod: Pick<ModDatabase, 'meta' | 'rules'>): number | null {
  return mod.rules?.startYear ?? parseSeasonLabel(mod.meta?.season)
}

/**
 * The year to load a mod at for a career that starts in season or at a summer takeover. A mod that names its
 * season is a snapshot of that summer: in season it opens in that season; a summer takeover opens the year before,
 * because the summer leads into the season after the career's year (Career.startAtOffseason), so the GM arrives
 * the day after the draft the database reflects and then plays the named season. A mod that names no season loads
 * at the shipped edition's year both ways, as before.
 */
export function modCareerStartYear(mod: Pick<ModDatabase, 'meta' | 'rules'>, startAt: 'season' | 'offseason'): number {
  const declared = modDeclaredSeason(mod)
  if (declared === null) return LEAGUE_RULES.startYear
  return startAt === 'offseason' ? declared - 1 : declared
}

export interface LoadModOptions {
  seed: number
  /**
   * Calendar year the season starts. Defaults to the mod's own season ({@link modStartYear}).
   * Carries forward into contract expiry years and schedule generation.
   */
  startYear?: number
  /**
   * Number of full round-robins for the schedule. Each round-robin plays each
   * team pair once; default 4 (= 60 games per team in a 16-team league).
   */
  roundRobins?: number
}

const FORWARD_ROLES: PlayerRole[] = ['sniper', 'playmaker', 'twoWay', 'powerForward', 'enforcer']
const FORWARD_ROLE_WEIGHTS = [3, 3, 3, 2, 1]
const DEFENSE_ROLES: PlayerRole[] = ['offensiveD', 'shutdownD', 'stayAtHomeD']

function pickWeightedRole(rng: Rng, roles: PlayerRole[], weights: number[]): PlayerRole {
  const total = weights.reduce((a, b) => a + b, 0)
  let r = rng.float(0, total)
  for (let i = 0; i < roles.length; i++) {
    r -= weights[i]
    if (r <= 0) return roles[i]
  }
  return roles[roles.length - 1]
}

const clampAttr = (v: number): number => Math.round(v < 1 ? 1 : v > 99 ? 99 : v)

/**
 * Synthesise a RawAttributes object centred on `caliber`, with optional
 * per-attribute overrides applied on top. Mirrors the spirit of generate.ts's
 * makeRawAttributes but is self-contained here so generate.ts is never touched.
 */
export function synthesiseAttributes(
  rng: Rng,
  caliber: number,
  position: 'C' | 'W' | 'D' | 'G',
  overrides: ModPlayerAttributes = {}
): RawAttributes {
  const a = (base: number, spread = 7): number =>
    clampAttr(rng.normal(base, spread))

  const pick = (key: keyof ModPlayerAttributes, base: number, spread = 7): number =>
    overrides[key] !== undefined ? (overrides[key] as number) : a(base, spread)

  const raw: RawAttributes = {
    technical: {
      wristShot: pick('wristShot', caliber),
      slapShot: pick('slapShot', caliber),
      stickhandling: pick('stickhandling', caliber),
      passing: pick('passing', caliber),
      deflections: pick('deflections', caliber),
      faceoffs: pick('faceoffs', position === 'C' ? caliber + 5 : caliber - 10)
    },
    physical: {
      speed: pick('speed', caliber),
      acceleration: pick('acceleration', caliber),
      strength: pick('strength', caliber),
      balance: pick('balance', caliber),
      stamina: pick('stamina', caliber),
      agility: pick('agility', caliber),
      height: pick('height', 50, 15)
    },
    mental: {
      offensiveIQ: pick('offensiveIQ', caliber),
      defensiveIQ: pick('defensiveIQ', caliber),
      positioning: pick('positioning', caliber),
      vision: pick('vision', caliber),
      aggression: pick('aggression', 50, 18),
      composure: pick('composure', caliber),
      workRate: pick('workRate', caliber),
      discipline: pick('discipline', 55, 18),
      anticipation: pick('anticipation', caliber)
    },
    defensive: {
      checking: pick('checking', caliber),
      shotBlocking: pick('shotBlocking', caliber),
      stickChecking: pick('stickChecking', caliber),
      takeaway: pick('takeaway', caliber)
    }
  }

  if (position === 'G') {
    const g: GoalieAttributes = {
      reflexes: pick('reflexes', caliber),
      positioningG: pick('positioningG', caliber),
      reboundControl: pick('reboundControl', caliber),
      glove: pick('glove', caliber),
      blocker: pick('blocker', caliber),
      recovery: pick('recovery', caliber),
      puckHandlingG: pick('puckHandlingG', caliber - 8)
    }
    raw.goalie = g
  }

  return raw
}

/**
 * An imported goalie plays at the source DB's rating of him, not at the average of
 * his attribute columns. Needs both: a real attribute line to align and a rating to
 * align it to. A goalie with no attributes was synthesised flat at his caliber already.
 */
function alignImportedGoalie(raw: RawAttributes, mp: ModPlayer): void {
  if (mp.position !== 'G' || mp.attributes === undefined || mp.overall === undefined) return
  alignGoalieToRating(raw, clampAttr(mp.overall))
}

/**
 * Resolve a mod player's potential-ability ceiling (1–99 overall), rolling
 * within a potentialRange band using the career seed when present (option B:
 * the same prospect booms or busts differently per save). Returns null to fall
 * back to age-based synthesis.
 */
function rollPotentialOverall(mp: ModPlayer, currentOverall: number, rng: Rng): number | null {
  if (mp.potentialRange) {
    const lo = Math.max(mp.potentialRange[0], currentOverall)
    const hi = Math.max(mp.potentialRange[1], lo)
    if (hi <= lo) return lo
    // Center-weighted roll (mean of 3 uniform draws ≈ triangular/normal): the
    // outcome clusters near the EHM-assigned expectation, with full busts/booms
    // at the band edges being rare — matching how most prospects pan out roughly
    // to projection and only the tail over/under-performs. Not a coin-flip.
    const avg = (rng.range(lo, hi) + rng.range(lo, hi) + rng.range(lo, hi)) / 3
    return Math.round(avg)
  }
  if (mp.potential !== undefined) return Math.max(mp.potential, currentOverall)
  return null
}

function synthesisePotential(
  rng: Rng,
  current: RawAttributes,
  age: number
): RawAttributes {
  const upsideRoom = Math.max(0, 26 - age)
  const bump = (v: number): number => clampAttr(v + rng.float(0, upsideRoom * 0.9))
  const bumpGroup = <T extends object>(g: T): T =>
    Object.fromEntries(Object.entries(g).map(([k, v]) => [k, bump(v as number)])) as T
  const pot: RawAttributes = {
    technical: bumpGroup(current.technical),
    physical: bumpGroup(current.physical),
    mental: bumpGroup(current.mental),
    defensive: bumpGroup(current.defensive)
  }
  if (current.goalie) pot.goalie = bumpGroup(current.goalie)
  return pot
}

/** Optional display-only bio fields + extended EHM attrs, spread onto a Player
 *  when the mod has them. Uses conditional-spread idiom (exactOptionalPropertyTypes:
 *  omit absent keys rather than set undefined). */
function bioFields(mp: ModPlayer): Partial<Player> {
  return {
    ...(mp.nationality !== undefined ? { nationality: mp.nationality } : {}),
    ...(mp.birthplace !== undefined ? { birthplace: mp.birthplace } : {}),
    ...(mp.jerseyNumber !== undefined ? { jerseyNumber: mp.jerseyNumber } : {}),
    ...(mp.heightCm !== undefined ? { heightCm: mp.heightCm } : {}),
    ...(mp.weightKg !== undefined ? { weightKg: mp.weightKg } : {}),
    ...(typeof mp.pronunciation === 'string' && mp.pronunciation.trim() !== '' ? { pronunciation: mp.pronunciation.trim() } : {}),
    // Extended EHM gameplay attributes (1–99)
    ...(mp.injuryProneness !== undefined ? { injuryProneness: mp.injuryProneness } : {}),
    ...(mp.naturalFitness !== undefined ? { naturalFitness: mp.naturalFitness } : {}),
    ...(mp.fighting !== undefined ? { fighting: mp.fighting } : {}),
    ...(mp.flair !== undefined ? { flair: mp.flair } : {}),
    ...(mp.agitation !== undefined ? { agitation: mp.agitation } : {}),
    ...(mp.movement !== undefined ? { movement: mp.movement } : {}),
    ...(mp.oneOnOnes !== undefined ? { oneOnOnes: mp.oneOnOnes } : {}),
    ...(mp.versatility !== undefined ? { versatility: mp.versatility } : {}),
    ...(mp.leadership !== undefined ? { leadership: mp.leadership } : {}),
    ...(mp.teamwork !== undefined ? { teamwork: mp.teamwork } : {}),
    // Personality-adjacent (1–20)
    ...(mp.adaptability !== undefined ? { adaptability: mp.adaptability } : {}),
    ...(mp.pressure !== undefined ? { pressure: mp.pressure } : {}),
    ...(mp.sportsmanship !== undefined ? { sportsmanship: mp.sportsmanship } : {}),
    ...(mp.consistency !== undefined ? { consistency: mp.consistency } : {}),
    // History counts
    ...(mp.intlApps !== undefined ? { intlApps: mp.intlApps } : {}),
    ...(mp.intlGoals !== undefined ? { intlGoals: mp.intlGoals } : {}),
    ...(mp.intlAssists !== undefined ? { intlAssists: mp.intlAssists } : {}),
    ...(mp.stanleyCups !== undefined ? { stanleyCups: mp.stanleyCups } : {}),
    // Reputation
    ...(mp.homeReputation !== undefined ? { homeReputation: mp.homeReputation } : {}),
    ...(mp.currentReputation !== undefined ? { currentReputation: mp.currentReputation } : {}),
    ...(mp.worldReputation !== undefined ? { worldReputation: mp.worldReputation } : {}),
    // Draft flags
    ...(mp.nhlDraftEligible !== undefined ? { nhlDraftEligible: mp.nhlDraftEligible } : {}),
    ...(mp.nhlDrafted !== undefined ? { nhlDrafted: mp.nhlDrafted } : {}),
    // Junior preference
    ...(mp.juniorPreference !== undefined ? { juniorPreference: mp.juniorPreference } : {}),
    // Entry-draft record
    ...(mp.draftYear !== undefined ? { draftYear: mp.draftYear } : {}),
    ...(mp.draftRound !== undefined ? { draftRound: mp.draftRound } : {}),
    ...(mp.draftOverall !== undefined ? { draftOverall: mp.draftOverall } : {}),
    ...(mp.draftClub !== undefined ? { draftClub: mp.draftClub } : {}),
    ...(mp.rightsDeadlineYear !== undefined ? { rightsDeadlineYear: mp.rightsDeadlineYear } : {}),
    // Real season-by-season career history (importer raw names → domain names)
    ...(mp.careerHistory !== undefined ? {
      careerHistory: mp.careerHistory.map((s) => ({
        year: s.year,
        club: s.club,
        league: s.league,
        gamesPlayed: s.gp,
        goals: s.g,
        assists: s.a,
        penaltyMinutes: s.pim,
        plusMinus: s.plusMinus,
        minutes: s.mins,
        goalsAgainst: s.ga,
        shutouts: s.so,
        wins: s.w,
        losses: s.l,
        otLosses: s.otl,
        saves: s.saves,
      })),
    } : {})
  }
}

/** Build forward lines, D pairs, goalie depth, and special-teams units. */
function buildLinesFromRoster(players: Player[]): Lines {
  const byOverall = (a: Player, b: Player): number =>
    overall(b.composites, b.position) - overall(a.composites, a.position)

  const centers = players.filter((p) => p.position === 'C').sort(byOverall)
  const wingers = players.filter((p) => p.position === 'W').sort(byOverall)
  const defense = players.filter((p) => p.position === 'D').sort(byOverall)
  const goalies = players.filter((p) => p.position === 'G').sort(byOverall)

  const forwards: [PlayerId, PlayerId, PlayerId][] = []
  for (let line = 0; line < 4; line++) {
    const c = centers[line] ?? centers[centers.length - 1]
    const lw = wingers[line * 2] ?? wingers[wingers.length - 1]
    const rw =
      wingers[line * 2 + 1] ?? wingers[wingers.length - 2] ?? wingers[wingers.length - 1]
    forwards.push([lw.id, c.id, rw.id])
  }

  const defensePairs: [PlayerId, PlayerId][] = []
  for (let pair = 0; pair < 3; pair++) {
    const ld = defense[pair * 2] ?? defense[defense.length - 1]
    const rd = defense[pair * 2 + 1] ?? defense[defense.length - 1]
    defensePairs.push([ld.id, rd.id])
  }

  const goalieIds: [PlayerId, PlayerId] = [
    goalies[0].id,
    goalies[1]?.id ?? goalies[0].id
  ]

  const powerPlayUnits: PlayerId[][] = [
    [...forwards[0], ...defensePairs[0]],
    [...forwards[1], ...defensePairs[1]]
  ]
  const penaltyKillUnits: PlayerId[][] = [
    [forwards[2][1], forwards[2][0], ...defensePairs[0]],
    [forwards[3][1], forwards[3][2], ...defensePairs[1]]
  ]

  return { forwards, defensePairs, goalies: goalieIds, powerPlayUnits, penaltyKillUnits }
}

const DEFAULT_TACTICS = {
  forecheck: '1-2-2' as const,
  dZoneCoverage: 'zone' as const,
  tempo: { pace: 0.5, passRisk: 0.5, shotEagerness: 0.5, defensivePinch: 0.4 },
  specialTeams: { powerPlay: 'umbrella' as const, penaltyKill: 'box' as const },
  lineMatching: false
}

const emptyStanding = (teamId: TeamId): Standing => ({
  teamId,
  gamesPlayed: 0,
  wins: 0,
  losses: 0,
  overtimeLosses: 0,
  // ROW was added with the NHL realism pass but never reached this constructor,
  // so a career STARTED from an imported database began with it undefined —
  // `standing.regulationOtWins++` then produced NaN for the whole season and took
  // the ROW column and its tiebreaker with it. The load-time backfill only ever
  // covered saves, so a fresh imported game was the one path left broken.
  regulationOtWins: 0,
  points: 0,
  goalsFor: 0,
  goalsAgainst: 0
})

/**
 * Load a validated ModDatabase into a fully sim-ready LeagueData.
 *
 * Player construction:
 *  - `overall` drives the caliber spread when synthesising attributes.
 *  - `attributes` per-key overrides are applied on top of the synthesised base.
 *  - `potential` overrides the synthesised ceiling; absent = age-derived headroom.
 *  - `contract` overrides salary/years; absent = generated from overall.
 *  - externalId and faceId are carried through to Player.
 *
 * The schedule is built via buildSchedule (exported from generate.ts) so it
 * uses the same circle-method round-robin the rest of the engine uses.
 *
 * All randomness flows through the seeded Rng — same seed always gives the
 * same LeagueData.
 */
/** Build a full TeamStaff from a list of ModStaff entries, filling any missing
 *  roles with generated staff driven by `fillRng`. */
function buildTeamStaffFromMod(
  modStaff: ModStaff[],
  fillRng: Rng,
  teamKey: string,
  /** A farm or a club of another league: only the three chairs at the top are filled, by stand-ins no page shows, and the men travel light in saves. */
  small = false,
): TeamStaff {
  // Helper: turn a ModStaff into a StaffMember.
  const toMember = (ms: ModStaff, idx: number): StaffMember => {
    const r = Math.round(Math.max(1, Math.min(99, ms.rating)))
    const j = ms.judgment !== undefined
      ? Math.round(Math.max(0, Math.min(100, ms.judgment)))
      : Math.round(Math.max(30, Math.min(95, fillRng.normal(60, 14))))
    const spec = ms.specialty
    const dm = demeanor(r, j, spec, fillRng)
    const idBase = `${ms.role}-${ms.name.replace(/\s+/g, '-').toLowerCase()}-${idx}`
    return {
      id: idBase,
      name: ms.name,
      role: ms.role,
      rating: r,
      judgment: j,
      demeanor: dm,
      ...(spec !== undefined ? { specialty: spec } : {}),
      ...(ms.attributes !== undefined && !small ? { attributes: ms.attributes } : {}),
      ...(ms.faceId !== undefined ? { faceId: ms.faceId } : {}),
    }
  }

  // Separate by role.
  const byRole = (role: StaffMember['role']): ModStaff[] =>
    modStaff.filter((s) => s.role === role)

  const headCoaches = byRole('headCoach')
  const assistantCoachList = byRole('assistantCoach')
  const assistantGMs = byRole('assistantGM')
  const scoutList = byRole('scout')
  const physioList = byRole('physio')
  const owners = byRole('owner')

  // Use a sub-Rng so fills don't perturb the rest of the load.
  const genFill = new Rng((fillRng.int(0xffffffff) ^ 0x57AFF) >>> 0)
  // Fallback: generate a synthetic TeamStaff for any role not covered.
  const synthetic = generateTeamStaff(genFill, { existingNames: new Set(modStaff.map((s) => s.name)) })

  const standIn = (m: StaffMember): StaffMember => (small ? { ...m, unlisted: true } : m)

  // Head coach: best-rated (first) or fallback.
  const headCoach: StaffMember = headCoaches.length > 0
    ? toMember(headCoaches.sort((a, b) => b.rating - a.rating)[0], 0)
    : standIn(synthetic.headCoach)

  // Assistant coaches: up to 3 from mod; pad with synthetic if fewer than 2.
  const assistantCoaches: StaffMember[] = assistantCoachList.map((ms, i) => toMember(ms, i))
  while (!small && assistantCoaches.length < 2) {
    assistantCoaches.push(synthetic.assistantCoaches[assistantCoaches.length] ?? synthetic.assistantCoaches[0])
  }

  // Assistant GM: first or fallback.
  const assistantGM: StaffMember = assistantGMs.length > 0
    ? toMember(assistantGMs[0], 0)
    : standIn(synthetic.assistantGM)

  // Scouts: all from mod; pad to 2.
  const scouts: StaffMember[] = scoutList.map((ms, i) => toMember(ms, i))
  while (!small && scouts.length < 2) {
    scouts.push(synthetic.scouts[scouts.length] ?? synthetic.scouts[0])
  }

  // Physios: all from mod; pad to 1.
  const physios: StaffMember[] = physioList.map((ms, i) => toMember(ms, i))
  if (!small && physios.length === 0) physios.push(synthetic.physios[0])

  // Owner: first or fallback.
  const owner: StaffMember = owners.length > 0
    ? toMember(owners[0], 0)
    : standIn(synthetic.owner)

  // Ensure unique ids (unlikely collision but safe).
  const seen = new Set<string>()
  const dedup = (m: StaffMember): StaffMember => {
    if (!seen.has(m.id)) { seen.add(m.id); return m }
    const safe = { ...m, id: `${m.id}-${teamKey}` }
    seen.add(safe.id)
    return safe
  }

  return {
    headCoach: dedup(headCoach),
    assistantCoaches: assistantCoaches.map(dedup),
    assistantGM: dedup(assistantGM),
    scouts: scouts.map(dedup),
    physios: physios.map(dedup),
    owner: dedup(owner),
  }
}

/**
 * Build a domain Player from a ModPlayer. Shared by the NHL/affiliate paths and
 * the wider-world competition path so all imported players are constructed
 * identically. Determinism: callers must invoke this in roster order with the
 * same Rng so the attribute/role/contract rolls land in the same sequence.
 */
function buildModPlayer(modPlayer: ModPlayer, playerId: PlayerId, rng: Rng, startYear: number): Player {
  const caliber = clampAttr(modPlayer.overall ?? 55)
  const raw = synthesiseAttributes(rng, caliber, modPlayer.position, modPlayer.attributes ?? {})
  alignImportedGoalie(raw, modPlayer)

  const role: PlayerRole =
    modPlayer.role ??
    (modPlayer.position === 'G'
      ? 'starter'
      : modPlayer.position === 'D'
        ? rng.pick(DEFENSE_ROLES)
        : pickWeightedRole(rng, FORWARD_ROLES, FORWARD_ROLE_WEIGHTS))

  const composites = computeComposites(raw, role, modPlayer.position)
  const ovr = overall(composites, modPlayer.position)

  let potentialRaw: RawAttributes
  const paOverall = rollPotentialOverall(modPlayer, ovr, rng)
  if (paOverall !== null) {
    potentialRaw = synthesiseAttributes(rng, paOverall, modPlayer.position, {})
  } else if (modPlayer.potentialAttributes) {
    potentialRaw = synthesiseAttributes(rng, ovr, modPlayer.position, modPlayer.potentialAttributes)
  } else {
    potentialRaw = synthesisePotential(rng, raw, modPlayer.age)
  }

  // #185: prefer the real clause from the source DB; only synthesise when the
  // export carries no clause data, and then only for UFA-eligible vets (never an
  // entry-level kid — the CBA forbids it). A no-move implies a no-trade.
  const dbHasClause =
    modPlayer.contract !== undefined &&
    (modPlayer.contract.noTradeClause !== undefined || modPlayer.contract.noMovementClause !== undefined)
  const ntc = dbHasClause
    ? Boolean(modPlayer.contract!.noTradeClause || modPlayer.contract!.noMovementClause)
    : ovr > 80 && modPlayer.age >= 28 && rng.chance(0.4)
  const clause: Contract['clause'] = dbHasClause
    ? (modPlayer.contract!.noMovementClause ? 'full' : modPlayer.contract!.noTradeClause ? 'modified' : 'none')
    : ntc
      ? 'modified'
      : 'none'

  let contract: Contract
  if (modPlayer.contract) {
    contract = {
      salary: modPlayer.contract.salary,
      yearsRemaining: modPlayer.contract.years,
      expiryYear: startYear + modPlayer.contract.years,
      noTradeClause: ntc,
      twoWay: modPlayer.contract.twoWay ?? (ovr < 55 && rng.chance(0.5)),
      clause,
    }
  } else {
    const base = 0.7 + Math.pow(Math.max(0, ovr - 45) / 45, 2.2) * 11
    const salary = Math.round(base * 1e6)
    const years = rng.range(1, 6)
    contract = {
      salary,
      yearsRemaining: years,
      expiryYear: startYear + years,
      noTradeClause: ntc,
      twoWay: ovr < 55 && rng.chance(0.5),
      clause,
    }
  }

  const player: Player = {
    id: playerId,
    name: modPlayer.name,
    age: modPlayer.age,
    position: modPlayer.position,
    handedness: modPlayer.handedness,
    role,
    ratings: raw,
    potential: potentialRaw,
    composites,
    personality: modPlayer.personality ?? rollPersonality(rng),
    contract,
    stats: [],
    fatigue: 0,
    morale: rng.range(50, 80),
    injuryStatus: null,
    form: 0,
    externalId: modPlayer.externalId,
    ...(modPlayer.skinTone !== undefined ? { skinTone: modPlayer.skinTone } : {}),
    ...(modPlayer.faceId !== undefined ? { faceId: modPlayer.faceId } : {}),
    ...(modPlayer.overall !== undefined ? { baseOverall: modPlayer.overall } : {}),
    ...(paOverall !== null ? { basePotential: paOverall }
      : modPlayer.potential !== undefined ? { basePotential: modPlayer.potential } : {}),
    ...bioFields(modPlayer)
  }
  // Imported rosters rarely label a consistency column — derive a stable hidden
  // value (no RNG draw) so real players get the trait too. Keyed off the EHM
  // external id when present so it survives re-imports.
  if (player.consistency === undefined) {
    player.consistency = deriveConsistency(
      modPlayer.externalId ?? (playerId as string),
      raw.mental.composure,
      player.personality.determination
    )
  }
  return player
}

/** An optional third club colour; a bad one is dropped. */
function thirdColour(t: { tertiary?: string }): { tertiary?: number } {
  const c = typeof t.tertiary === 'string' ? parseColor(t.tertiary) : null
  return c === null ? {} : { tertiary: c }
}

/** The shipped crest and sweaters a club names, if any (src/data/shippedCrests.ts). */
function crestOf(t: { crest?: string; city: string; nickname: string }): { identity?: ClubIdentity } {
  const identity = typeof t.crest === 'string' ? shippedCrest(t.crest, clubDisplayName(t.city, t.nickname)) : undefined
  return identity ? { identity } : {}
}

export function loadModDatabase(mod: ModDatabase, opts: LoadModOptions): LeagueData {
  const { seed, startYear = modStartYear(mod), roundRobins = 4 } = opts
  const rng = new Rng(seed)

  // The ceiling comes from the data, not from a constant. A real-roster mod
  // prices its contracts against the real cap of its season; hardcoding one
  // number here put every imported club ~$16M over a wall that did not exist.
  const salaryCap = mod.rules?.salaryCap ?? DEFAULT_SALARY_CAP
  // A summer takeover opens the year before the season the mod names ({@link modCareerStartYear}). The ceiling it
  // declares is that season's, so July 1 must not raise it again.
  const declaredSeason = modDeclaredSeason(mod)
  const capSeason = mod.rules?.salaryCap !== undefined && declaredSeason !== null && startYear < declaredSeason ? { capSeason: declaredSeason } : {}

  const players = new Map<PlayerId, Player>()
  const teams = new Map<TeamId, Team>()
  const staffByTeam = new Map<TeamId, TeamStaff>()
  const conferences: Conference[] = []
  const divisions: Division[] = []
  const allTeamIds: TeamId[] = []

  let playerNum = 0
  let teamNum = 0
  let divNum = 0
  // Separate counter for staff-fill Rng (keeps NHL attribute rolls stable).
  let staffNum = 0

  // The staff of farms and other leagues' clubs, each on its own stream so nobody else's rolls move.
  const smallStaff = (teamId: TeamId, staff: ModStaff[] | undefined): void => {
    if (staff && staff.length > 0) staffByTeam.set(teamId, buildTeamStaffFromMod(staff, new Rng(deriveSeed(seed, 0x57aff, Number((teamId as string).slice(1)))), teamId as string, true))
  }
  const rightsSaid = new Map<PlayerId, string>()

  // Track NHL teams + their mod specs so we can build AHL affiliates after.
  const nhlTeamSpecs: Array<{ teamId: TeamId; modTeam: ModTeam; roster: Player[] }> = []

  for (let ci = 0; ci < mod.conferences.length; ci++) {
    const modConf = mod.conferences[ci]
    const confDivIds: string[] = []

    for (let di = 0; di < modConf.divisions.length; di++) {
      const modDiv = modConf.divisions[di]
      const divId = `div${divNum++}`
      const divTeamIds: TeamId[] = []

      for (const modTeam of modDiv.teams) {
        const teamId = asTeamId(`t${teamNum++}`)
        divTeamIds.push(teamId)
        allTeamIds.push(teamId)

        const primaryColor = parseColor(modTeam.primary)!
        const secondaryColor = parseColor(modTeam.secondary)!

        const roster: Player[] = []

        for (const modPlayer of modTeam.players) {
          const playerId = asPlayerId(`p${playerNum++}`)
          const player = buildModPlayer(modPlayer, playerId, rng, startYear)
          // Demote second+ goalie's role label.
          const goaliesBefore = roster.filter((p) => p.position === 'G').length
          if (modPlayer.position === 'G' && goaliesBefore > 0) {
            player.role = 'backup'
          }
          roster.push(player)
          players.set(playerId, player)
        }

        const lines = buildLinesFromRoster(roster)

        const team: Team = {
          id: teamId,
          name: clubDisplayName(modTeam.city, modTeam.nickname),
          abbreviation: modTeam.abbreviation,
          city: modTeam.city,
          colors: { primary: primaryColor, secondary: secondaryColor, ...thirdColour(modTeam) },
          ...crestOf(modTeam),
          conferenceId: `conf${ci}`,
          divisionId: divId,
          roster: roster.map((p) => p.id),
          lines,
          tactics: structuredClone(DEFAULT_TACTICS),
          finances: {
            budget: budgetForCap(salaryCap),
            salaryCap,
            ...capSeason,
            capUsed: roster.reduce((s, p) => s + p.contract.salary, 0),
            revenue: 0
          },
          staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
          externalId: modTeam.externalId,
          ...(modTeam.logoId !== undefined ? { logoId: modTeam.logoId } : {}),
          ...(modTeam.arena !== undefined ? { arena: modTeam.arena } : {}),
          ...(modTeam.arenaCapacity !== undefined ? { arenaCapacity: modTeam.arenaCapacity } : {}),
          ...(modTeam.retiredNumbers !== undefined ? { retiredNumbers: modTeam.retiredNumbers } : {})
        }

        teams.set(teamId, team)

        // Build staff from mod data when present.
        if (modTeam.staff !== undefined && modTeam.staff.length > 0) {
          const staffRng = new Rng(
            (seed ^ (0xBADCAFE + staffNum * 0x1337)) >>> 0
          )
          staffNum++
          const ts = buildTeamStaffFromMod(modTeam.staff, staffRng, teamId as string)
          staffByTeam.set(teamId, ts)
        }

        // Record the NHL team + its mod spec for AHL affiliate building below.
        nhlTeamSpecs.push({ teamId, modTeam, roster })
      }

      divisions.push({ id: divId, name: modDiv.name, teamIds: divTeamIds })
      confDivIds.push(divId)
    }

    conferences.push({ id: `conf${ci}`, name: modConf.name, divisionIds: confDivIds })
  }

  // Capture NHL player ids BEFORE building AHL so league.players stays NHL-only.
  const nhlPlayerIds = [...players.keys()]

  // Realistic NHL-style schedule (the season's length: the mod's own `rules.gamesPerSeason`, else the edition's,
  // 82 or 84; weighted division > conference > inter-conference) when the league has a conference/division
  // structure; falls back to round-robins for flat leagues.
  const scheduleTeams: ScheduleTeam[] = [...teams.values()].map((t) => ({
    id: t.id,
    conferenceId: t.conferenceId,
    divisionId: t.divisionId,
  }))
  const structured = new Set(scheduleTeams.map((t) => t.divisionId)).size >= 2 && scheduleTeams.length >= 24
  const schedule: ScheduledGame[] = structured
    ? buildWeightedSchedule(scheduleTeams, startYear, mod.rules?.gamesPerSeason !== undefined ? { gamesPerSeason: mod.rules.gamesPerSeason } : {})
    : buildSchedule(allTeamIds, roundRobins, startYear)

  // ─── AHL Affiliate Generation ─────────────────────────────────────────────
  // Uses a SEPARATE Rng seeded from `seed ^ 0xAHL_MOD` so NHL attribute rolls
  // are never perturbed. AHL team ids use prefix `ahl-mt` and players `ahl-mp`.
  const ahlRng = new Rng((seed ^ 0xa411) >>> 0)
  const ahlTeamIds: TeamId[] = []
  let ahlTeamNum = 0
  let ahlPlayerNum = 0

  // Synthesised AHL depth filler of a given position. Used to top a mod's
  // affiliate up to valid roster minimums when it is thin (or empty) at a
  // position — real players fill the rest. Registers the player in the map and
  // returns it. Never reuses NHL players (no double-rostering across teams).
  const makeAhlFiller = (pos: 'C' | 'W' | 'D' | 'G'): Player => {
    const playerId = asPlayerId(`ahl-mp${ahlPlayerNum++}`)
    const caliber = clampAttr(ahlRng.normal(40, 6))
    const raw = synthesiseAttributes(ahlRng, caliber, pos, {})
    const role: PlayerRole =
      pos === 'G'
        ? 'starter'
        : pos === 'D'
          ? ahlRng.pick(DEFENSE_ROLES)
          : pickWeightedRole(ahlRng, FORWARD_ROLES, FORWARD_ROLE_WEIGHTS)
    const composites = computeComposites(raw, role, pos)
    const ovr = overall(composites, pos)
    const age = Math.round(Math.min(35, Math.max(19, ahlRng.normal(24, 4))))
    const years = ahlRng.range(1, 3)
    const player: Player = {
      id: playerId,
      name: `${ahlRng.pick(FIRST_NAMES)} ${ahlRng.pick(LAST_NAMES)}`,
      age,
      position: pos,
      handedness: ahlRng.chance(0.65) ? 'L' : 'R',
      role,
      ratings: raw,
      potential: synthesisePotential(ahlRng, raw, age),
      composites,
      personality: rollPersonality(ahlRng),
      contract: {
        salary: Math.round((0.07 + Math.pow(Math.max(0, ovr - 40) / 50, 2) * 0.68) * 1e6),
        yearsRemaining: years,
        expiryYear: startYear + years,
        noTradeClause: false,
        twoWay: true
      },
      stats: [],
      fatigue: 0,
      morale: ahlRng.range(50, 80),
      injuryStatus: null,
      form: 0,
    }
    players.set(playerId, player)
    return player
  }

  // A player below this age can't realistically be in the AHL — he belongs in a
  // junior league. Some mod affiliate lists lump junior-age prospects in with the
  // farm club; we hold those and place them on a junior-league team below (only
  // when the mod actually ships junior competitions to route them into, so no
  // player is ever orphaned and NHL-only mods keep their current behaviour).
  const AHL_MIN_AGE = 18
  const JUNIOR_TARGET_ABBREVS = new Set([
    'OHL', 'WHL', 'QMJHL', 'LHJMQ', 'USHL', 'NTDP', 'USNTDP',
    'BCHL', 'NAHL', 'MHL', 'J20', 'U20SM', 'CZEJR', 'SVKJR', 'DNL',
  ])
  const hasJuniorComps = (mod.competitions ?? []).some(
    (c) => JUNIOR_TARGET_ABBREVS.has(c.abbrev.toUpperCase()) && c.teams.length > 0
  )
  const underageProspects: Player[] = []

  for (const { teamId: nhlTeamId, modTeam } of nhlTeamSpecs) {
    const nhlTeam = teams.get(nhlTeamId)!
    const ahlTeamId = asTeamId(`ahl-mt${ahlTeamNum++}`)
    ahlTeamIds.push(ahlTeamId)

    // Link the NHL team to its affiliate.
    nhlTeam.affiliateId = ahlTeamId

    const ahlRoster: Player[] = []

    if (modTeam.affiliate !== undefined) {
      // Mod provides an explicit affiliate roster — load it.
      const aff = modTeam.affiliate
      const affPrimaryColor = parseColor(aff.primary)!
      const affSecondaryColor = parseColor(aff.secondary)!

      for (const modPlayer of aff.players) {
        const playerId = asPlayerId(`ahl-mp${ahlPlayerNum++}`)
        const caliber = clampAttr(modPlayer.overall ?? 45)
        const raw = synthesiseAttributes(ahlRng, caliber, modPlayer.position, modPlayer.attributes ?? {})
        alignImportedGoalie(raw, modPlayer)
        const role: PlayerRole =
          modPlayer.role ??
          (modPlayer.position === 'G'
            ? 'starter'
            : modPlayer.position === 'D'
              ? ahlRng.pick(DEFENSE_ROLES)
              : pickWeightedRole(ahlRng, FORWARD_ROLES, FORWARD_ROLE_WEIGHTS))
        const composites = computeComposites(raw, role, modPlayer.position)
        const ovr = overall(composites, modPlayer.position)
        const affPaOverall = rollPotentialOverall(modPlayer, ovr, ahlRng)
        const potentialRaw =
          affPaOverall !== null
            ? synthesiseAttributes(ahlRng, affPaOverall, modPlayer.position, {})
            : modPlayer.potentialAttributes
            ? synthesiseAttributes(ahlRng, ovr, modPlayer.position, modPlayer.potentialAttributes)
            : synthesisePotential(ahlRng, raw, modPlayer.age)
        // A farm man the database gives no contract: one term, and the expiry
        // that term implies. (The two used to be drawn separately, so a deal
        // could read "3 years left, expires next summer". The second draw is
        // kept so every later roll for this league lands where it did.)
        const synthAhlDeal = (): Contract => {
          const salary = Math.round((0.07 + Math.pow(Math.max(0, ovr - 40) / 50, 2) * 0.68) * 1e6)
          const years = ahlRng.range(1, 3)
          ahlRng.range(1, 3)
          return { salary, yearsRemaining: years, expiryYear: startYear + years, noTradeClause: false, twoWay: true }
        }
        const contract: Contract = modPlayer.contract
          ? {
              salary: modPlayer.contract.salary,
              yearsRemaining: modPlayer.contract.years,
              expiryYear: startYear + modPlayer.contract.years,
              noTradeClause: false,
              twoWay: modPlayer.contract.twoWay ?? true
            }
          : synthAhlDeal()
        const player: Player = {
          id: playerId,
          name: modPlayer.name,
          age: modPlayer.age,
          position: modPlayer.position,
          handedness: modPlayer.handedness,
          role,
          ratings: raw,
          potential: potentialRaw,
          composites,
          personality: modPlayer.personality ?? rollPersonality(ahlRng),
          contract,
          stats: [],
          fatigue: 0,
          morale: ahlRng.range(50, 80),
          injuryStatus: null,
          form: 0,
          externalId: modPlayer.externalId,
          ...(modPlayer.skinTone !== undefined ? { skinTone: modPlayer.skinTone } : {}),
          ...(modPlayer.faceId !== undefined ? { faceId: modPlayer.faceId } : {}),
          ...bioFields(modPlayer)
        }
        if (hasJuniorComps && player.age < AHL_MIN_AGE) {
          // Too young for the AHL — hold him for junior-league placement below.
          players.set(playerId, player)
          underageProspects.push(player)
          continue
        }
        const goaliesBefore = ahlRoster.filter((p) => p.position === 'G').length
        if (modPlayer.position === 'G' && goaliesBefore > 0) player.role = 'backup'
        ahlRoster.push(player)
        players.set(playerId, player)
      }

      // Top the affiliate up to valid roster minimums with synthesised depth
      // fillers (real players from the mod fill the rest). This guarantees
      // buildLinesFromRoster yields valid, non-duplicated lines even when the
      // mod's affiliate is thin or empty at a position — common with imported
      // real-roster DBs whose AHL clubs are sparsely populated.
      const ensurePos = (pos: 'C' | 'W' | 'D' | 'G', min: number): void => {
        let have = ahlRoster.filter((p) => p.position === pos).length
        while (have < min) {
          ahlRoster.push(makeAhlFiller(pos))
          have++
        }
      }
      ensurePos('G', 2)
      ensurePos('D', 6)
      ensurePos('C', 4)
      ensurePos('W', 8)

      const ahlLines = buildLinesFromRoster(ahlRoster)
      const ahlTeam: Team = {
        id: ahlTeamId,
        name: clubDisplayName(aff.city, aff.nickname),
        abbreviation: aff.abbreviation,
        city: aff.city,
        colors: { primary: affPrimaryColor, secondary: affSecondaryColor, ...thirdColour(aff) },
        ...crestOf(aff),
        conferenceId: 'ahl-conf',
        divisionId: 'ahl-div',
        roster: ahlRoster.map((p) => p.id),
        lines: ahlLines,
        tactics: structuredClone(DEFAULT_TACTICS),
        finances: {
          budget: 12e6,
          salaryCap,
          capUsed: ahlRoster.reduce((s, p) => s + p.contract.salary, 0),
          revenue: 0
        },
        staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
        tier: 'ahl',
        parentTeamId: nhlTeamId,
      }
      teams.set(ahlTeamId, ahlTeam)
      smallStaff(ahlTeamId, aff.staff)
    } else {
      // No explicit affiliate — synthesise a small fictional one.
      // City: parent city + "AHL". Colors: swapped from parent.
      const synthCaliber = clampAttr(ahlRng.normal(42, 6))
      const positions: Array<{ pos: 'C' | 'W' | 'D' | 'G'; count: number }> = [
        { pos: 'C', count: 3 }, { pos: 'W', count: 9 }, { pos: 'D', count: 6 }, { pos: 'G', count: 2 }
      ]
      for (const { pos, count } of positions) {
        for (let i = 0; i < count; i++) {
          const playerId = asPlayerId(`ahl-mp${ahlPlayerNum++}`)
          const caliber = clampAttr(ahlRng.normal(synthCaliber, 6))
          const raw = synthesiseAttributes(ahlRng, caliber, pos, {})
          const role: PlayerRole =
            pos === 'G' ? 'starter' : pos === 'D' ? ahlRng.pick(DEFENSE_ROLES) : pickWeightedRole(ahlRng, FORWARD_ROLES, FORWARD_ROLE_WEIGHTS)
          const composites = computeComposites(raw, role, pos)
          const ovr = overall(composites, pos)
          const age = Math.round(Math.min(35, Math.max(19, ahlRng.normal(24, 4))))
          const years = ahlRng.range(1, 3)
          const player: Player = {
            id: playerId,
            name: `${ahlRng.pick(FIRST_NAMES)} ${ahlRng.pick(LAST_NAMES)}`,
            age,
            position: pos,
            handedness: ahlRng.chance(0.65) ? 'L' : 'R',
            role,
            ratings: raw,
            potential: synthesisePotential(ahlRng, raw, age),
            composites,
            personality: rollPersonality(ahlRng),
            contract: {
              salary: Math.round((0.07 + Math.pow(Math.max(0, ovr - 40) / 50, 2) * 0.68) * 1e6),
              yearsRemaining: years,
              expiryYear: startYear + years,
              noTradeClause: false,
              twoWay: true
            },
            stats: [],
            fatigue: 0,
            morale: ahlRng.range(50, 80),
            injuryStatus: null,
            form: 0,
          }
          if (pos === 'G' && ahlRoster.filter((p) => p.position === 'G').length > 0) {
            player.role = 'backup'
          }
          ahlRoster.push(player)
          players.set(playerId, player)
        }
      }

      const ahlLines = buildLinesFromRoster(ahlRoster)
      const abbr = nhlTeam.abbreviation.slice(0, 2) + 'A'
      const ahlTeam: Team = {
        id: ahlTeamId,
        name: `${nhlTeam.city} AHL`,
        abbreviation: abbr,
        city: nhlTeam.city,
        colors: { primary: nhlTeam.colors.secondary, secondary: nhlTeam.colors.primary },
        conferenceId: 'ahl-conf',
        divisionId: 'ahl-div',
        roster: ahlRoster.map((p) => p.id),
        lines: ahlLines,
        tactics: structuredClone(DEFAULT_TACTICS),
        finances: {
          budget: 12e6,
          salaryCap,
          capUsed: ahlRoster.reduce((s, p) => s + p.contract.salary, 0),
          revenue: 0
        },
        staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
        tier: 'ahl',
        parentTeamId: nhlTeamId,
      }
      teams.set(ahlTeamId, ahlTeam)
    }
  }

  const ahlSchedule: ScheduledGame[] = ahlTeamIds.length >= 2 ? buildSchedule(ahlTeamIds, 2, startYear) : []
  const ahlStandings = ahlTeamIds.map(freshStanding)
  // ─── End AHL Generation ───────────────────────────────────────────────────

  // ─── Wider-world competitions (#95) ─────────────────────────────────────
  // Build each competition's teams + players into LeagueData, then assemble
  // League.competitions (strength/tier/schedule/standings) via buildCompetitions.
  let competitions: Competition[] | undefined
  if (mod.competitions && mod.competitions.length > 0) {
    const rawComps: RawCompetition[] = []
    const membership: Array<{ teamId: TeamId; competitionId: string }> = []
    const juniorTeamIds: TeamId[] = []
    for (const mc of mod.competitions) {
      const isJuniorComp = JUNIOR_TARGET_ABBREVS.has(mc.abbrev.toUpperCase())
      rawComps.push({
        id: mc.id,
        name: mc.name,
        abbrev: mc.abbrev,
        nation: mc.nation,
        level: mc.level,
        reputation: mc.reputation,
        ...(mc.parentId !== undefined ? { parentId: mc.parentId } : {}),
        ...(mc.upperAgeLimit !== undefined ? { upperAgeLimit: mc.upperAgeLimit } : {}),
      })
      for (const mt of mc.teams) {
        const teamId = asTeamId(`t${teamNum++}`)
        const roster: Player[] = []
        for (const mp of mt.players) {
          const playerId = asPlayerId(`p${playerNum++}`)
          const player = buildModPlayer(mp, playerId, rng, startYear)
          if (mp.rightsClub !== undefined) rightsSaid.set(playerId, mp.rightsClub)
          const goaliesBefore = roster.filter((p) => p.position === 'G').length
          if (mp.position === 'G' && goaliesBefore > 0) player.role = 'backup'
          roster.push(player)
          players.set(playerId, player)
        }
        const team: Team = {
          id: teamId,
          name: clubDisplayName(mt.city, mt.nickname),
          abbreviation: mt.abbreviation,
          city: mt.city,
          colors: { primary: parseColor(mt.primary)!, secondary: parseColor(mt.secondary)! },
          conferenceId: mc.id,
          divisionId: mc.id,
          roster: roster.map((p) => p.id),
          lines: buildLinesFromRoster(roster),
          tactics: structuredClone(DEFAULT_TACTICS),
          finances: {
            budget: 20e6,
            salaryCap: 0,
            capUsed: roster.reduce((s, p) => s + p.contract.salary, 0),
            revenue: 0,
          },
          staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
          externalId: mt.externalId,
          tier: 'world',
        }
        teams.set(teamId, team)
        smallStaff(teamId, mt.staff)
        membership.push({ teamId, competitionId: mc.id })
        if (isJuniorComp) juniorTeamIds.push(teamId)
      }
    }

    // Place the held under-age prospects onto junior-league teams (round-robin),
    // then rebuild those teams' lines so the new bodies are slotted. This is what
    // keeps junior-age players out of the AHL — they now live in a junior loop
    // where they play, develop, and remain draft-eligible.
    if (underageProspects.length > 0 && juniorTeamIds.length > 0) {
      const touched = new Set<TeamId>()
      underageProspects.forEach((prospect, i) => {
        const tid = juniorTeamIds[i % juniorTeamIds.length]!
        teams.get(tid)!.roster.push(prospect.id)
        touched.add(tid)
      })
      for (const tid of touched) {
        const t = teams.get(tid)!
        t.lines = buildLinesFromRoster(t.roster.map((id) => players.get(id)!))
      }
    }

    competitions = buildCompetitions({ comps: rawComps, membership, season: startYear })

    // The second affiliates the mod names (the career ties the rest by distance).
    const lower = lowerLeague(competitions)
    if (lower) {
      const byExt = new Map([...teams.values()].flatMap((t) => (t.externalId ? [[t.externalId, t] as const] : [])))
      for (const mt of mod.conferences.flatMap((c) => c.divisions.flatMap((d) => d.teams))) {
        const club = mt.lowerAffiliate !== undefined ? byExt.get(mt.lowerAffiliate) : undefined
        const big = byExt.get(mt.externalId)
        if (big && club && lower.teamIds.includes(club.id)) big.lowerAffiliateId = club.id
      }
    }
  }

  // Link drafted-but-unsigned prospects to the NHL club that holds their rights,
  // so imported rosters show "in the system" players from game start — not only
  // after the first in-game draft. `draftClub` is a club name/abbr string from
  // the import. We only tag players who AREN'T on an NHL or AHL roster (so an
  // established or traded player is never mis-linked to his original draft club).
  {
    const nhlByKey = new Map<string, TeamId>()
    const proRostered = new Set<string>()
    for (const [tid, t] of teams) {
      // NHL teams are the top-tier clubs (tier is left unset for them; only AHL
      // and world/junior teams carry an explicit tier).
      const isNhl = t.tier === undefined || t.tier === 'nhl'
      if (isNhl) {
        nhlByKey.set(t.name.toLowerCase(), tid)
        nhlByKey.set(t.abbreviation.toLowerCase(), tid)
      }
      if (isNhl || t.tier === 'ahl') {
        for (const pid of t.roster) proRostered.add(pid as string)
      }
    }
    for (const p of players.values()) {
      if (p.rightsTeamId !== undefined) continue
      if (proRostered.has(p.id as string)) continue
      const club = rightsSaid.get(p.id) ?? p.draftClub
      if (!club) continue
      const tid = nhlByKey.get(club.toLowerCase())
      if (tid) p.rightsTeamId = tid
    }
  }

  const ownRule = <K extends 'minSalary' | 'maxTermOwnClub' | 'maxTermFreeAgent'>(k: K): { [P in K]?: number } =>
    (mod.rules?.[k] !== undefined ? { [k]: mod.rules[k] } : {}) as { [P in K]?: number }
  const own = { ...ownRule('minSalary'), ...ownRule('maxTermOwnClub'), ...ownRule('maxTermFreeAgent') }
  const ownContractRules = Object.keys(own).length > 0 ? own : undefined

  const league: League = {
    id: asLeagueId('lg0'),
    name: mod.meta.leagueName ?? mod.meta.name,
    ...(mod.rules?.trophyNames && Object.keys(mod.rules.trophyNames).length ? { trophyNames: { ...mod.rules.trophyNames } } : {}),
    ...(mod.rules?.gamesPerSeason !== undefined ? { gamesPerSeason: mod.rules.gamesPerSeason } : {}),
    ...(mod.rules?.era ? { era: mod.rules.era } : {}),
    ...(ownContractRules ? { ownContractRules } : {}),
    conferences,
    divisions,
    teams: allTeamIds,
    // NHL players only — AHL players are on AHL team rosters, not in this list.
    players: nhlPlayerIds,
    schedule,
    draftClasses: [],
    season: {
      year: startYear,
      standings: allTeamIds.map(emptyStanding),
      news: []
    },
    ahlTeams: ahlTeamIds,
    ahlSchedule,
    ahlStandings,
    ...(competitions !== undefined ? { competitions } : {}),
  }

  return {
    league,
    teams,
    players,
    ...(staffByTeam.size > 0 ? { staffByTeam } : {}),
    ...(mod.history !== undefined ? { importedHistory: mod.history } : {}),
  }
}
