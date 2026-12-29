/**
 * League generation (build step #2). Produces a fully-populated, fictional
 * league: conferences, divisions, teams, complete rosters of generated players,
 * deployed lines, default tactics, and a balanced schedule.
 *
 * Everything is driven by a seeded Rng so the same seed always yields the same
 * league — required for reproducible sims and calibration.
 */
import {
  asPlayerId,
  asTeamId,
  asLeagueId,
  asGameId,
  type Conference,
  type Contract,
  type Division,
  type GoalieAttributes,
  type League,
  type Lines,
  type Player,
  type PlayerId,
  type Position,
  type RawAttributes,
  type ScheduledGame,
  type Standing,
  type Team,
  type TeamId,
  type TeamTactics
} from '@domain'
import { computeComposites, overall } from '@engine/ratings/composites'
import { deriveConsistency } from '@engine/league/consistency'
import { rollPersonality } from '@engine/league/personalityRoll'
import { Rng } from '@engine/shared/rng'
import type { PlayerRole } from '@domain'
import { CONFERENCE_NAMES, DIVISION_NAMES, FIRST_NAMES, FRANCHISES, LAST_NAMES, type CityName } from './names'
import { LEAGUE_RULES, SALARY_SCALE_BASE_CAP, editionCapFor, editionMinSalary, gamesForSeason, seasonDaysFor } from './leagueRules'

/** In-memory league database: the League plus its resolved entities. */
export interface LeagueData {
  league: League
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  /**
   * Pre-built staff complements from a mod import. Populated only when a
   * ModDatabase provides real staff data; absent for generated leagues.
   * Career.generateAllTeamStaff prefers these over generated staff. Farms and
   * other leagues' clubs are here too when the mod knows their staff.
   */
  staffByTeam?: Map<TeamId, import('@engine/league/staff').TeamStaff>
  /**
   * Real club/league history from a mod import (champions, franchise records).
   * Populated only when a ModDatabase provides a `history` block; absent for
   * generated leagues (which seed a fabricated past instead). Career seeds the
   * record book from this so records-chase news and the history screens cite
   * actual marks. Not serialized — the seeded RecordsState persists in saves.
   */
  importedHistory?: import('@engine/story/records').ImportedHistory
}

export interface GenerateOptions {
  seed: number
  /** Number of teams; must be even and ≥ 4. Default 32 (the NHL shape: 2 conferences × 4 divisions of 8). */
  teamCount?: number
  /** Forwards / defensemen / goalies per roster. Default 14 / 7 / 2. */
  forwardsPerTeam?: number
  defensePerTeam?: number
  goaliesPerTeam?: number
  /**
   * Full round-robins to play; each is (teamCount-1) games per team. When
   * omitted, a league of 24+ clubs gets the weighted NHL schedule (division /
   * conference / inter-conference; 82 games for 32 clubs in 2025-26, 84 from 2026-27) and a smaller one
   * gets 4 round-robins (60 games for 16 clubs).
   */
  roundRobins?: number
  /** Calendar year the season starts. Default 2025. */
  startYear?: number
  leagueName?: string
  /** How good and how old the men are. Default CALIBRATION_LEAGUE_LEVEL. */
  level?: LeagueLevel
}

/** Where a generated league sits on the rating scale, and how old its men are. */
export interface LeagueLevel {
  /** Mean club caliber of the big league (about its men's mean overall). */
  clubs: number
  /** How far a big-league goalie sits above his club's caliber (a rating point is not worth the same in net). */
  goalies: number
  /** Mean club caliber of the farm league. */
  farms: number
  /** Mean, spread and youngest age of a big-league man. */
  age: { mean: number; sd: number; min: number }
  /** What a forward's and a defenceman's skills look like against each other (points on each attribute). Absent: every man is
   *  as good at everything as he is overall, the shape the engines are calibrated on. */
  shape?: { forward: SkillShape; defence: SkillShape }
}
export type SkillShape = Partial<Record<'technical' | 'physical' | 'mental' | 'defensive', Record<string, number>>>

/** Adds a shape to a man's attributes in place (no dice). */
function applyShape(raw: RawAttributes, shape: SkillShape): void {
  for (const [g, by] of Object.entries(shape)) {
    const group = raw[g as keyof SkillShape] as unknown as Record<string, number>
    for (const [k, d] of Object.entries(by)) group[k] = clampRating(group[k]! + d)
  }
}

const FORWARD_ROLES: PlayerRole[] = ['sniper', 'playmaker', 'twoWay', 'powerForward', 'enforcer']
const FORWARD_ROLE_WEIGHTS = [3, 3, 3, 2, 1]
const DEFENSE_ROLES: PlayerRole[] = ['offensiveD', 'shutdownD', 'stayAtHomeD']

function weightedRole(rng: Rng, roles: PlayerRole[], weights: number[]): PlayerRole {
  const total = weights.reduce((a, b) => a + b, 0)
  let r = rng.float(0, total)
  for (let i = 0; i < roles.length; i++) {
    r -= weights[i]
    if (r <= 0) return roles[i]
  }
  return roles[roles.length - 1]
}

const clampRating = (v: number): number => Math.round(v < 1 ? 1 : v > 99 ? 99 : v)

/** One attribute drawn around a player's caliber. */
const attr = (rng: Rng, caliber: number, spread = 7): number =>
  clampRating(rng.normal(caliber, spread))

function makeRawAttributes(rng: Rng, caliber: number, position: Position): RawAttributes {
  const raw: RawAttributes = {
    technical: {
      wristShot: attr(rng, caliber),
      slapShot: attr(rng, caliber),
      stickhandling: attr(rng, caliber),
      passing: attr(rng, caliber),
      deflections: attr(rng, caliber),
      faceoffs: attr(rng, position === 'C' ? caliber + 5 : caliber - 10)
    },
    physical: {
      speed: attr(rng, caliber),
      acceleration: attr(rng, caliber),
      strength: attr(rng, caliber),
      balance: attr(rng, caliber),
      stamina: attr(rng, caliber),
      agility: attr(rng, caliber),
      height: clampRating(rng.normal(50, 15))
    },
    mental: {
      offensiveIQ: attr(rng, caliber),
      defensiveIQ: attr(rng, caliber),
      positioning: attr(rng, caliber),
      vision: attr(rng, caliber),
      aggression: clampRating(rng.normal(50, 18)),
      composure: attr(rng, caliber),
      workRate: attr(rng, caliber),
      discipline: clampRating(rng.normal(55, 18)),
      anticipation: attr(rng, caliber)
    },
    defensive: {
      checking: attr(rng, caliber),
      shotBlocking: attr(rng, caliber),
      stickChecking: attr(rng, caliber),
      takeaway: attr(rng, caliber)
    }
  }
  if (position === 'G') {
    const g: GoalieAttributes = {
      reflexes: attr(rng, caliber),
      positioningG: attr(rng, caliber),
      reboundControl: attr(rng, caliber),
      glove: attr(rng, caliber),
      blocker: attr(rng, caliber),
      recovery: attr(rng, caliber),
      puckHandlingG: attr(rng, caliber - 8)
    }
    raw.goalie = g
  }
  return raw
}

/** Ceiling = current plus age-scaled upside on every attribute. */
function makePotential(rng: Rng, current: RawAttributes, age: number): RawAttributes {
  const upsideRoom = Math.max(0, 26 - age) // youth → more headroom
  const bump = (v: number): number => clampRating(v + rng.float(0, upsideRoom * 0.9))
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

function makeContract(rng: Rng, ovr: number, startYear: number, age: number, cap: number): Contract {
  // Rough cap-era salary curve: replacement ~0.8M, stars ~12M against an $88M ceiling, priced as a SHARE of the
  // ceiling so a league opened under a bigger cap keeps the same payroll shape (YEARLY-UPDATES.md §4, item 3).
  const base = 0.7 + Math.pow(Math.max(0, ovr - 45) / 45, 2.2) * 11
  const salary = Math.round(base * 1e6 * (cap / SALARY_SCALE_BASE_CAP))
  const years = rng.range(1, 6)
  return {
    salary,
    yearsRemaining: years,
    expiryYear: startYear + years,
    // Trade protection is a veteran perk: a player only earns an NTC once he has
    // UFA leverage (28+ here). Entry-level and young RFAs never carry one — the
    // CBA forbids clauses on an ELC. (#185)
    noTradeClause: ovr > 80 && age >= 28 && rng.chance(0.4),
    twoWay: ovr < 55 && rng.chance(0.5)
  }
}

/**
 * Talent spread across clubs, calibrated against real NHL standings.
 *
 * A player's caliber is drawn around his club's caliber: player = club + noise.
 * The league-wide spread of player caliber is sqrt(clubSd² + playerSd²); the
 * original 5 / 8 split gives 9.43. That total is the per-player rating scale and
 * stays fixed. What changes is how it is dealt out: at clubSd 5 with free
 * per-player draws the generated league's points% ran sd .13–.20, best
 * .75–.88, worst .18–.35 — about twice the NHL's (best ~.70–.76, worst
 * ~.33–.40, sd ~.07–.09; NHL_STANDINGS_TARGETS in src/calibrate). Measured
 * (32 clubs, 82 games): even clubSd 0 with free draws left sd ~.10, because
 * roster luck alone (a club dealt mostly stars or mostly busts) spreads clubs.
 * So each club's skaters (one group) and goalies are now centred on the club
 * (centredOffsets) and clubSd is narrowed, with playerSd widened by the same
 * total so every player's rating distribution is unchanged. Result over 12
 * seeds (32 clubs, 82 games, clubSd 1.5): best .69–.77 (mean .73), worst
 * .34–.43 (mean .39), sd .063–.099 (mean .080), 3.08 goals per team-game,
 * payrolls 79–99% of the cap.
 */
export const TEAM_CALIBER_MEAN = 55
/** The bare league the engines are calibrated on. The league that ships sits higher (data/fictionalWorld.ts). */
export const CALIBRATION_LEAGUE_LEVEL: LeagueLevel = { clubs: TEAM_CALIBER_MEAN, goalies: 0, farms: 42, age: { mean: 26, sd: 4, min: 18 } }
export const TEAM_CALIBER_SD = 1.5
export const PLAYER_CALIBER_SD = Math.sqrt(5 * 5 + 8 * 8 - TEAM_CALIBER_SD * TEAM_CALIBER_SD)

/**
 * #176 Cap credibility. Per-player salaries are drawn independently from an
 * OVR curve, which leaves generated NHL rosters sitting at only ~40% of the cap
 * — nothing like the real league, where clubs run 88–99% of the ceiling.
 * That hollowed out the whole economy: trades were frictionless, offer sheets
 * always fit, free agency never competed for dollars.
 *
 * This rescales a finished roster to a realistic payroll band without flattening
 * it: everyone earns at least the league minimum, the star tier scales up the
 * most (preserving the top-heavy shape real cap sheets have), and no single hit
 * blows past ~18% of the cap. Contenders (higher caliber) spend closer to the
 * ceiling; rebuilders sit lower. Deterministic — driven by the same seeded rng.
 */
function calibrateRosterCap(roster: Player[], rng: Rng, teamCaliber: number, leagueCaliber: number, cap: number, NHL_MIN_SALARY: number): void {
  if (roster.length === 0) return
  const maxHit = Math.round(cap * 0.18)
  // Contenders push toward the ceiling; cellar clubs carry more slack.
  // Scaled to the club-caliber spread (±2 sd → 0..1), so payrolls keep the
  // original 78–99% band whatever TEAM_CALIBER_SD is.
  const caliberN = Math.max(0, Math.min(1, (teamCaliber - (leagueCaliber - 2 * TEAM_CALIBER_SD)) / (4 * TEAM_CALIBER_SD)))
  const frac = Math.max(0.78, Math.min(0.99, 0.83 + caliberN * 0.13 + (rng.range(-4, 4) / 100)))
  const target = cap * frac
  // Keep each player's market value as the shape; scale the portion above the
  // minimum so depth stays cheap and stars carry the sheet. Iterate a few times
  // so the max-hit clamp doesn't leave the roster short of the target.
  const orig = roster.map((p) => Math.max(NHL_MIN_SALARY, p.contract.salary))
  const floorSum = NHL_MIN_SALARY * roster.length
  let k = 1
  for (let iter = 0; iter < 5; iter++) {
    let freeCur = 0
    let clampedSum = 0
    for (const s of orig) {
      const scaled = NHL_MIN_SALARY + (s - NHL_MIN_SALARY) * k
      if (scaled >= maxHit) clampedSum += maxHit - NHL_MIN_SALARY
      else freeCur += s - NHL_MIN_SALARY
    }
    const freeTarget = target - floorSum - clampedSum
    if (freeCur <= 0) break
    const nextK = Math.max(0, freeTarget / freeCur)
    if (Math.abs(nextK - k) < 0.001) { k = nextK; break }
    k = nextK
  }
  roster.forEach((p, i) => {
    const scaled = NHL_MIN_SALARY + (orig[i]! - NHL_MIN_SALARY) * k
    const clamped = Math.max(NHL_MIN_SALARY, Math.min(maxHit, scaled))
    p.contract.salary = Math.round(clamped / 25_000) * 25_000
  })
  // CBA floor: a flat, star-less roster can't be lifted by the star-scaling
  // above (there's no top tier to inflate). Real clubs in that spot overpay
  // depth to clear the floor — so lift everyone uniformly to ~the floor.
  const floor = cap * 0.74
  let sum = roster.reduce((s, p) => s + p.contract.salary, 0)
  if (sum < floor) {
    const lift = floor / sum
    roster.forEach((p) => {
      const raised = Math.min(maxHit, p.contract.salary * lift)
      p.contract.salary = Math.round(raised / 25_000) * 25_000
    })
    // A second gentle pass in case max-hit clamps left us short again.
    sum = roster.reduce((s, p) => s + p.contract.salary, 0)
    if (sum < floor) {
      const lift2 = floor / sum
      roster.forEach((p) => {
        p.contract.salary = Math.round(Math.min(maxHit, p.contract.salary * lift2) / 25_000) * 25_000
      })
    }
  }
}

function makeName(rng: Rng): string {
  return `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`
}

/**
 * Caliber offsets for a group of n players of one club, drawn freely and then
 * centred on the club (their mean removed). Each player's offset is still
 * exactly Normal(0, sd) league-wide (the draw is widened by sqrt(n/(n-1)) to
 * pay for the centring), and the roster keeps its natural, lumpy shape — the
 * gaps that give a club real needs. What goes is the roster-luck shift of the
 * whole group (a club dealt mostly stars, or mostly busts), the noise that made
 * the generated standings twice as spread as the NHL's.
 */
function centredOffsets(rng: Rng, n: number, sd: number): number[] {
  if (n <= 1) return Array.from({ length: n }, () => rng.normal(0, sd))
  const wide = sd * Math.sqrt(n / (n - 1))
  const raw = Array.from({ length: n }, () => rng.normal(0, wide))
  const mean = raw.reduce((a, b) => a + b, 0) / n
  return raw.map((x) => x - mean)
}

function makePlayer(
  rng: Rng,
  id: PlayerId,
  position: Position,
  teamCaliber: number,
  startYear: number,
  caliberOffset?: number,
  cap: number = SALARY_SCALE_BASE_CAP,
  ages: LeagueLevel['age'] = CALIBRATION_LEAGUE_LEVEL.age,
  shape?: LeagueLevel['shape']
): Player {
  const caliber = clampRating(caliberOffset === undefined ? rng.normal(teamCaliber, 8) : teamCaliber + caliberOffset)
  const age = Math.round(Math.min(40, Math.max(ages.min, rng.normal(ages.mean, ages.sd))))
  const raw = makeRawAttributes(rng, caliber, position)
  if (shape && position !== 'G') applyShape(raw, position === 'D' ? shape.defence : shape.forward)
  const role: PlayerRole =
    position === 'G'
      ? 'starter'
      : position === 'D'
        ? rng.pick(DEFENSE_ROLES)
        : weightedRole(rng, FORWARD_ROLES, FORWARD_ROLE_WEIGHTS)
  const composites = computeComposites(raw, role, position)
  const ovr = overall(composites, position)
  const player: Player = {
    id,
    name: makeName(rng),
    age,
    position,
    handedness: rng.chance(0.65) ? 'L' : 'R',
    role,
    ratings: raw,
    potential: makePotential(rng, raw, age),
    composites,
    personality: rollPersonality(rng),
    contract: makeContract(rng, ovr, startYear, age, cap),
    stats: [],
    fatigue: 0,
    morale: rng.range(50, 80),
    injuryStatus: null,
    form: 0
  }
  // Derived AFTER the literal (no RNG draw) so the generation stream — and the
  // byte-identical sim calibration — is unchanged.
  player.consistency = deriveConsistency(id as string, raw.mental.composure, player.personality.determination)
  return player
}

export const DEFAULT_TACTICS: TeamTactics = {
  forecheck: '1-2-2',
  dZoneCoverage: 'zone',
  tempo: { pace: 0.5, passRisk: 0.5, shotEagerness: 0.5, defensivePinch: 0.4 },
  specialTeams: { powerPlay: 'umbrella', penaltyKill: 'box' },
  lineMatching: false
}

/** Build forward lines, D pairs, goalie depth, and special-teams units. */
export function buildLines(players: Player[]): Lines {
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
    const rw = wingers[line * 2 + 1] ?? wingers[wingers.length - 2] ?? wingers[wingers.length - 1]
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

  // PP1: top line + top pair. PK1: a checking line + top defensive pair.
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

/** Circle-method round robin: returns rounds, each a list of [home, away]. */
function roundRobin(ids: TeamId[]): [TeamId, TeamId][][] {
  const arr = [...ids]
  const n = arr.length
  const rounds: [TeamId, TeamId][][] = []
  for (let r = 0; r < n - 1; r++) {
    const round: [TeamId, TeamId][] = []
    for (let i = 0; i < n / 2; i++) {
      round.push([arr[i], arr[n - 1 - i]])
    }
    rounds.push(round)
    // Rotate everything except the first element.
    arr.splice(1, 0, arr.pop() as TeamId)
  }
  return rounds
}

/** Balanced circle-method schedule; exported so season rollover can rebuild it. */
export function buildSchedule(teamIds: TeamId[], roundRobins: number, season: number, opts: { evenOut?: boolean } = {}): ScheduledGame[] {
  // An odd number of clubs (a league with an expansion club): each round one club draws the empty seat and rests.
  const rest = '' as TeamId
  const seats = opts.evenOut && teamIds.length % 2 === 1 ? [...teamIds, rest] : teamIds
  const games: ScheduledGame[] = []
  let day = 0
  let gameNum = 0
  for (let rr = 0; rr < roundRobins; rr++) {
    const rounds = roundRobin(seats).map((r) => (seats === teamIds ? r : r.filter(([a, b]) => a !== rest && b !== rest)))
    for (const round of rounds) {
      // Stagger each round across TWO match days so not every club plays on the
      // same night — realistic off-days + a longer (≈8-month) season span. The
      // game-id ORDER is unchanged (ids still map to the same matchups), so game
      // seeds/results/totals are byte-identical — only the calendar spread changes.
      const half = Math.ceil(round.length / 2)
      round.forEach(([a, b], i) => {
        const [home, away] = rr % 2 === 0 ? [a, b] : [b, a]
        games.push({
          id: asGameId(`g${gameNum++}`),
          season,
          day: day + (i < half ? 1 : 2),
          homeTeamId: home,
          awayTeamId: away,
          result: null
        })
      })
      day += 2
    }
  }
  return games
}

/** One team's conference/division membership, for weighted scheduling. */
export interface ScheduleTeam {
  id: TeamId
  conferenceId: string
  divisionId: string
}

export interface WeightedScheduleOptions {
  /** Meetings vs a division rival (default 4). */
  divMeetings?: number
  /** Meetings vs a same-conference, other-division team (default 3). */
  confMeetings?: number
  /** Meetings vs an other-conference team (default 2). */
  interMeetings?: number
  /** Calendar days to spread the season across (default `seasonDaysFor` the season length: 184 ≈ Oct–early Apr at
   *  82 games, 188 at 84). */
  seasonDays?: number
  /** Games per club in the full 32-club shape (default: the rules edition's length for `season`, `gamesForSeason`:
   *  82 in 2025-26, 84 from 2026-27). A mod's own length (`League.gamesPerSeason`) is passed here. */
  gamesPerSeason?: number
  /** A league whose divisions are not all one size (an expansion club): every club still plays the season's length,
   *  and as many games at home as away. Off, the count is the full shape's and nothing here changes. */
  evenOut?: boolean
}

/**
 * Which side of each odd meeting hosts it, so that every club hosts as many as it travels for (within one when its
 * count is odd). Starts from the order given and turns whole chains of games round until nobody is ahead.
 */
function evenHosts(pairs: ReadonlyArray<readonly [string, string]>): Array<readonly [string, string]> {
  const out = pairs.map((p) => [...p] as [string, string])
  const net = new Map<string, number>()
  for (const [h, a] of out) { net.set(h, (net.get(h) ?? 0) + 1); net.set(a, (net.get(a) ?? 0) - 1) }
  for (const from of [...net.keys()].sort()) {
    while (net.get(from)! >= 2) {
      // The shortest chain of hostings from him to a club that travels more than it hosts.
      const via = new Map<string, number>([[from, -1]])
      const line = [from]
      let to: string | undefined
      for (let i = 0; i < line.length && to === undefined; i++) {
        out.forEach(([h, a], k) => { if (to === undefined && h === line[i] && !via.has(a)) { via.set(a, k); line.push(a); if (net.get(a)! < 0) to = a } })
      }
      if (to === undefined) break
      net.set(from, net.get(from)! - 2)
      net.set(to, net.get(to)! + 2)
      for (let at = to; at !== from;) { const k = via.get(at)!; const [h, a] = out[k]!; out[k] = [a, h]; at = h }
    }
  }
  return out
}

/**
 * How many division meetings each club drops so the full 32-club shape (7 division rivals, 8 same-conference and
 * 16 other-conference clubs) lands on `gamesPerSeason`: 84 untrimmed at 4/3/2, so 2 for an 82-game season and 0
 * for 84. Every league shape drops the same number, so a smaller or larger league keeps its own count moved by the
 * same games, exactly as before the season length became a rule.
 */
export function divisionMeetingsDropped(divM: number, confM: number, interM: number, gamesPerSeason: number): number {
  return Math.max(0, 7 * divM + 8 * confM + 16 * interM - gamesPerSeason)
}

/**
 * Meetings for a season too short for 4/3/2: a club can drop one game against each of its seven division rivals and
 * no more, so 4/3/2 stops at 77. Division games stay the most frequent; null when 4/3/2 covers it. (56: 4/2/1 less
 * four; 70: 4/2/2 less six.)
 */
function shortSeasonMeetings(games: number): { div: number; conf: number; inter: number } | null {
  if (games >= 77) return null
  for (const [div, conf, inter] of [[4, 3, 1], [4, 2, 2], [4, 2, 1], [3, 2, 1], [3, 1, 1]] as const) {
    const full = 7 * div + 8 * conf + 16 * inter
    if (full >= games && full - games <= 7) return { div, conf, inter }
  }
  return null
}

/**
 * Realistic NHL-style weighted schedule: teams play division rivals most often,
 * same-conference clubs next, and the other conference least. With the default
 * 4/3/2 weighting, a standard 2-conf × 4-div-of-8 league lands on exactly 84 per
 * team (28 division + 24 same-conf + 32 inter-conf, the NHL from 2026-27), and on
 * 82 with the division-neighbour thinning below (26 division, the NHL to 2025-26). Each pairing's meetings are spread
 * evenly across the calendar; home/away is balanced per pair (odd counts
 * alternate the extra home game so team totals stay even).
 *
 * Deterministic — no Rng. Falls back gracefully for any conference/division shape.
 */
export function buildWeightedSchedule(
  teams: ScheduleTeam[],
  season: number,
  opts: WeightedScheduleOptions = {},
): ScheduledGame[] {
  const fullShapeGames = opts.gamesPerSeason ?? gamesForSeason(season)
  const short = shortSeasonMeetings(fullShapeGames)
  const divM = opts.divMeetings ?? short?.div ?? 4
  const confM = opts.confMeetings ?? short?.conf ?? 3
  const interM = opts.interMeetings ?? short?.inter ?? 2
  // A short season keeps the full one's calendar (October to April) and rests more; closing in February would leave
  // the playoffs and the draft months behind the last game.
  const seasonDays = opts.seasonDays ?? seasonDaysFor(short ? 82 : fullShapeGames)
  const dropped = divisionMeetingsDropped(divM, confM, interM, fullShapeGames)

  // 1. Build pairings with meeting count + home/away split. For odd counts the
  //    "extra home" alternates per bucket so each team's home total stays even.
  interface PlannedGame { home: TeamId; away: TeamId; targetDay: number }
  const planned: PlannedGame[] = []
  // Track each team's running home−away balance so the odd "extra home" in
  // odd-meeting pairs goes to whoever is currently more away-heavy.
  const net = new Map<string, number>() // + = home-heavy
  const bump = (id: string, d: number): void => { net.set(id, (net.get(id) ?? 0) + d) }
  // Per-pairing phase offset (golden-ratio low-discrepancy) so different pairings'
  // meetings don't all target the same handful of days. Without it every "first
  // meeting" piles near one day and the schedule clusters mid-season, leaving
  // October sparse; the phase fans the targets evenly across the whole window.
  // Division rivalry sub-weighting: real NHL plays SOME division rivals 4× and
  // some 3× so the total lands on 82, not 84 (a flat 4× on 7 rivals = 28 div
  // games → 84). We reduce a cyclic subset of each division's pairs by one
  // meeting: order the division's teams and give each team exactly its two
  // cycle-neighbours 3 meetings, the rest 4 (8-team div → 5×4 + 2×3 = 26 div
  // games; +24 same-conf +32 inter = 82). Deterministic; degrades gracefully
  // for non-standard division sizes.
  const divMembers = new Map<string, ScheduleTeam[]>()
  for (const t of teams) {
    const k = String(t.divisionId)
    if (!divMembers.has(k)) divMembers.set(k, [])
    divMembers.get(k)!.push(t)
  }
  const divIndex = new Map<string, number>()
  for (const [, members] of divMembers) members.forEach((m, i) => divIndex.set(m.id as string, i))
  // Each club drops `dropped` division meetings (2 at 82 games): its nearest cycle-neighbours, one meeting each
  // (distance 1 on both sides for 2; an odd count adds the club straight across an even division).
  const isDivisionNeighbour = (a: ScheduleTeam, b: ScheduleTeam): boolean => {
    const members = divMembers.get(String(a.divisionId))
    if (!members || members.length <= 3) return false // too small to thin out
    const n = members.length
    const ia = divIndex.get(a.id as string)!, ib = divIndex.get(b.id as string)!
    const raw = Math.abs(ia - ib)
    const d = Math.min(raw, n - raw) // cyclic distance
    const drop = Math.min(dropped, n - 1)
    if (d <= Math.floor(drop / 2)) return true
    return drop % 2 === 1 && n % 2 === 0 && d === n / 2
  }

  // Divisions of different sizes: each works out for itself how many division meetings bring its clubs to the season's
  // length, and drops them round the cycle, nearest neighbours first (whole rounds of them in a short season).
  const divDrop = new Map<string, number>()
  const divisionMeetings = (a: ScheduleTeam, b: ScheduleTeam): number => {
    if (!opts.evenOut) return isDivisionNeighbour(a, b) ? divM - 1 : divM
    const members = divMembers.get(String(a.divisionId))!
    const n = members.length
    let drop = divDrop.get(String(a.divisionId))
    if (drop === undefined) {
      const conf = teams.filter((t) => t.conferenceId === a.conferenceId).length - n
      drop = Math.min((n - 1) * divM, Math.max(0, (n - 1) * divM + conf * confM + (teams.length - n - conf) * interM - fullShapeGames))
      divDrop.set(String(a.divisionId), drop)
    }
    const raw = Math.abs(divIndex.get(a.id as string)! - divIndex.get(b.id as string)!)
    const d = Math.min(raw, n - raw)
    const left = drop % (n - 1)
    const one = d <= Math.floor(left / 2) || (left % 2 === 1 && n % 2 === 0 && d === n / 2)
    return divM - Math.floor(drop / (n - 1)) - (one ? 1 : 0)
  }
  const meetingsOf = (a: ScheduleTeam, b: ScheduleTeam): number =>
    a.divisionId === b.divisionId ? divisionMeetings(a, b) : a.conferenceId === b.conferenceId ? confM : interM
  const extraHome = new Set<string>()
  if (opts.evenOut) {
    const odd = teams.flatMap((a, i) => teams.slice(i + 1).filter((b) => meetingsOf(a, b) % 2 === 1).map((b) => [a.id as string, b.id as string] as const))
    for (const [h, a] of evenHosts(odd)) extraHome.add(`${h}|${a}`)
  }

  let pairingIdx = 0
  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      const a = teams[i]!, b = teams[j]!
      const meetings = meetingsOf(a, b)
      if (meetings <= 0) continue
      // Base split: floor(m/2) home each (net-neutral). The odd one goes to the
      // currently more away-heavy team so league-wide home/away stays even.
      let aHome = Math.floor(meetings / 2)
      if (meetings % 2 === 1 && opts.evenOut) {
        if (extraHome.has(`${a.id}|${b.id}`)) aHome++
      } else if (meetings % 2 === 1) {
        const aNet = net.get(a.id as string) ?? 0
        const bNet = net.get(b.id as string) ?? 0
        if (aNet <= bNet) { aHome++; bump(a.id as string, 1); bump(b.id as string, -1) }
        else { bump(b.id as string, 1); bump(a.id as string, -1) }
      }
      const phase = (pairingIdx * 0.6180339887498949) % 1 // golden ratio
      pairingIdx++
      for (let k = 0; k < meetings; k++) {
        const aHosts = k < aHome
        const home = aHosts ? a.id : b.id
        const away = aHosts ? b.id : a.id
        // Spread this pairing's meetings across [1, seasonDays], offset by the
        // pairing phase so the league's games cover the full calendar evenly.
        const frac = (k + phase) / meetings
        const targetDay = Math.min(seasonDays, Math.max(1, Math.round(frac * (seasonDays - 1)) + 1))
        planned.push({ home, away, targetDay })
      }
    }
  }

  // 2. Assign each game to a day near its target, respecting REST so no club is
  //    booked on a long streak of consecutive nights. Real NHL clubs play ~3.5
  //    games/week with off-days between most of them and only a handful of
  //    back-to-backs; without a rest rule a greedy fill packs a team into a
  //    20-game streak. Constraints, in priority order:
  //      - never twice on the same calendar day,
  //      - never three nights in a row (hard limit),
  //      - prefer ≥1 rest day; allow a limited budget of back-to-backs/team.
  //    Determinism is preserved — no Rng, fully ordered placement.
  const total = planned.length
  const perDayCap = Math.max(4, Math.ceil(total / seasonDays) + 3)
  const B2B_BUDGET = 16 // back-to-backs allowed per team across the season
  const playsOn = new Map<string, Set<number>>() // teamId → set of days it plays
  const b2bUsed = new Map<string, number>()
  const countOnDay = new Map<number, number>()
  const plays = (t: string, d: number): boolean => playsOn.get(t)?.has(d) ?? false
  /** Length of the existing consecutive run a game on day `d` would extend into. */
  const runAround = (t: string, d: number): { left: number; right: number } => {
    let left = 0
    while (plays(t, d - 1 - left)) left++
    let right = 0
    while (plays(t, d + 1 + right)) right++
    return { left, right }
  }
  const restOk = (t: string, d: number, allowB2B: boolean): boolean => {
    if (plays(t, d)) return false
    const { left, right } = runAround(t, d)
    if (left + 1 + right >= 3) return false // never 3 nights in a row
    const isB2B = left + right >= 1
    if (isB2B && (!allowB2B || (b2bUsed.get(t) ?? 0) >= B2B_BUDGET)) return false
    return true
  }
  const place = (home: TeamId, away: TeamId, d: number): void => {
    for (const t of [home as string, away as string]) {
      const { left, right } = runAround(t, d)
      if (left + right >= 1) b2bUsed.set(t, (b2bUsed.get(t) ?? 0) + 1)
      let s = playsOn.get(t)
      if (!s) { s = new Set(); playsOn.set(t, s) }
      s.add(d)
    }
    countOnDay.set(d, (countOnDay.get(d) ?? 0) + 1)
  }
  /** First acceptable day searching outward from the target within the season
   *  window [1, seasonDays], or null. Bounding to the window forces the tail of
   *  the schedule to compress into back-to-backs rather than spilling past the
   *  end of the calendar. */
  const findDay = (g: PlannedGame, allowB2B: boolean, capped: boolean): number | null => {
    for (let step = 0; step <= seasonDays * 2 + 50; step++) {
      const d = step === 0 ? g.targetDay : g.targetDay + (step % 2 === 1 ? (step + 1) / 2 : -(step / 2))
      if (d < 1 || d > seasonDays) continue
      if (capped && (countOnDay.get(d) ?? 0) >= perDayCap) continue
      if (restOk(g.home as string, d, allowB2B) && restOk(g.away as string, d, allowB2B)) return d
    }
    return null
  }

  planned.sort((x, y) => x.targetDay - y.targetDay)
  const placed: Array<{ home: TeamId; away: TeamId; day: number }> = []
  const deferred: PlannedGame[] = []
  // Pass 1 — strict: spread with a rest day between games where possible.
  for (const g of planned) {
    const d = findDay(g, false, true)
    if (d === null) { deferred.push(g); continue }
    place(g.home, g.away, d)
    placed.push({ home: g.home, away: g.away, day: d })
  }
  // Pass 2 — allow back-to-backs (still never 3-in-a-row) for the leftovers.
  const stillDeferred: PlannedGame[] = []
  for (const g of deferred) {
    const d = findDay(g, true, true) ?? findDay(g, true, false)
    if (d === null) { stillDeferred.push(g); continue }
    place(g.home, g.away, d)
    placed.push({ home: g.home, away: g.away, day: d })
  }
  // Pass 3 — guarantee placement: only the same-day double-book rule remains.
  for (const g of stillDeferred) {
    let day = g.targetDay
    for (let step = 0; step <= seasonDays * 3 + 100; step++) {
      const d = step === 0 ? g.targetDay : g.targetDay + (step % 2 === 1 ? (step + 1) / 2 : -(step / 2))
      if (d >= 1 && !plays(g.home as string, d) && !plays(g.away as string, d)) { day = d; break }
    }
    place(g.home, g.away, day)
    placed.push({ home: g.home, away: g.away, day })
  }

  // 3. Emit in (day, then stable) order with sequential ids.
  placed.sort((x, y) => x.day - y.day || (x.home as string).localeCompare(y.home as string))
  return placed.map((g, i) => ({
    id: asGameId(`g${i}`),
    season,
    day: g.day,
    homeTeamId: g.home,
    awayTeamId: g.away,
    result: null,
  }))
}

/**
 * Fallback NHL salary ceiling, in dollars.
 *
 * The fictional/vanilla league generates its contracts against this number, so
 * it is internally consistent and must not move. Imported mods carry their own
 * ceiling in `ModDatabase.rules.salaryCap` (the real-roster DB is priced
 * against the real cap of its season); this is only the value used when a mod
 * does not say.
 */
export const DEFAULT_SALARY_CAP = LEAGUE_RULES.salaryCap

/** An owner's operating budget sits a little above the ceiling. Derived so the
 *  Finances screen shows a sane balance whatever the ceiling turns out to be. */
export const budgetForCap = (salaryCap: number): number => salaryCap + 2e6

export const freshStanding = (teamId: TeamId): Standing => ({
  teamId,
  gamesPlayed: 0,
  wins: 0,
  losses: 0,
  overtimeLosses: 0,
  regulationOtWins: 0,
  points: 0,
  goalsFor: 0,
  goalsAgainst: 0
})

/** Alias kept internal for callers that already used emptyStanding. */
const emptyStanding = freshStanding

export function generateLeague(opts: GenerateOptions): LeagueData {
  const {
    seed,
    teamCount = 32,
    forwardsPerTeam = 14,
    defensePerTeam = 7,
    goaliesPerTeam = 2,
    roundRobins,
    startYear = LEAGUE_RULES.startYear,
    leagueName = 'Continental Hockey League',
    level = CALIBRATION_LEAGUE_LEVEL
  } = opts

  if (teamCount % 2 !== 0 || teamCount < 4) {
    throw new Error(`teamCount must be even and ≥ 4, got ${teamCount}`)
  }
  // The fictional ceiling follows the real one: the edition's cap for the opening season ($95.5M in 2025-26,
  // $104.0M in 2026-27). Salaries are shares of it, so the payroll shape holds whatever it is.
  const salaryCap = editionCapFor(startYear)
  if (teamCount > FRANCHISES.length) {
    throw new Error(`only ${FRANCHISES.length} franchises defined; need ${teamCount}`)
  }

  const rng = new Rng(seed)

  const players = new Map<PlayerId, Player>()
  const teams = new Map<TeamId, Team>()
  let playerNum = 0

  // Conferences / divisions: 2 conferences, 2 divisions each (4 total) when the
  // team count divides cleanly; otherwise fall back to a single bucket.
  const divisionCount = teamCount % 4 === 0 ? 4 : 2
  const teamsPerDivision = teamCount / divisionCount
  const divisions: Division[] = []
  const conferences: Conference[] = []
  const conferenceCount = divisionCount >= 2 ? 2 : 1
  const divisionsPerConference = divisionCount / conferenceCount

  for (let d = 0; d < divisionCount; d++) {
    divisions.push({ id: `div${d}`, name: DIVISION_NAMES[d] ?? `Division ${d + 1}`, teamIds: [] })
  }
  for (let c = 0; c < conferenceCount; c++) {
    const divIds = divisions
      .slice(c * divisionsPerConference, (c + 1) * divisionsPerConference)
      .map((dv) => dv.id)
    conferences.push({ id: `conf${c}`, name: CONFERENCE_NAMES[c] ?? `Conference ${c + 1}`, divisionIds: divIds })
  }

  // Which franchise sits in slot t. A full 32-club league seats each franchise
  // in its authored division (fictional geography); any other size takes them in
  // list order, so a 16-club league draws the original 16 exactly as before.
  const franchiseOrder: CityName[] =
    teamCount === FRANCHISES.length && divisionCount === 4 && FRANCHISES.every((f) => f.division !== undefined)
      ? [0, 1, 2, 3].flatMap((d) => FRANCHISES.filter((f) => f.division === d))
      : FRANCHISES.slice(0, teamCount)

  const teamIds: TeamId[] = []
  for (let t = 0; t < teamCount; t++) {
    const teamId = asTeamId(`t${t}`)
    teamIds.push(teamId)
    const franchise = franchiseOrder[t]!
    const divisionIndex = Math.floor(t / teamsPerDivision)
    const division = divisions[divisionIndex]
    division.teamIds.push(teamId)
    const conference = conferences.find((cf) => cf.divisionIds.includes(division.id))!

    // Each team gets a caliber baseline so the league has contenders & cellar
    // dwellers rather than identical rosters. The spread is calibrated so a
    // season's standings match the NHL's (see TEAM_CALIBER_SD).
    const teamCaliber = clampRating(rng.normal(level.clubs, TEAM_CALIBER_SD))

    const roster: Player[] = []
    // Forwards: ~⅓ centers, rest wingers.
    const centerCount = Math.max(4, Math.round(forwardsPerTeam / 3))
    // Skaters are centred as one group, so a club's total talent is controlled
    // while its shape stays free — one club deep down the middle and thin on the
    // blue line, another the reverse. Goalies are centred as their own pair.
    const sOff = centredOffsets(rng, forwardsPerTeam + defensePerTeam, PLAYER_CALIBER_SD)
    const cOff = sOff.slice(0, centerCount)
    const wOff = sOff.slice(centerCount, forwardsPerTeam)
    const dOff = sOff.slice(forwardsPerTeam)
    const gOff = centredOffsets(rng, goaliesPerTeam, PLAYER_CALIBER_SD)
    for (let i = 0; i < forwardsPerTeam; i++) {
      const pos: Position = i < centerCount ? 'C' : 'W'
      const p = makePlayer(rng, asPlayerId(`p${playerNum++}`), pos, teamCaliber, startYear, i < centerCount ? cOff[i] : wOff[i - centerCount], salaryCap, level.age, level.shape)
      roster.push(p)
      players.set(p.id, p)
    }
    for (let i = 0; i < defensePerTeam; i++) {
      const p = makePlayer(rng, asPlayerId(`p${playerNum++}`), 'D', teamCaliber, startYear, dOff[i], salaryCap, level.age, level.shape)
      roster.push(p)
      players.set(p.id, p)
    }
    for (let i = 0; i < goaliesPerTeam; i++) {
      const p = makePlayer(rng, asPlayerId(`p${playerNum++}`), 'G', teamCaliber + level.goalies, startYear, gOff[i], salaryCap, level.age, level.shape)
      // Demote the second goalie's role label.
      if (i > 0) p.role = 'backup'
      roster.push(p)
      players.set(p.id, p)
    }

    const lines = buildLines(roster)
    const team: Team = {
      id: teamId,
      name: `${franchise.city} ${franchise.nickname}`,
      abbreviation: franchise.abbreviation,
      city: franchise.city,
      colors: {
        primary: franchise.primary,
        secondary: franchise.secondary,
        ...(franchise.tertiary !== undefined ? { tertiary: franchise.tertiary } : {})
      },
      conferenceId: conference.id,
      divisionId: division.id,
      roster: roster.map((p) => p.id),
      lines,
      tactics: structuredClone(DEFAULT_TACTICS),
      finances: { budget: budgetForCap(salaryCap), salaryCap, capUsed: 0, revenue: 0 },
      staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
      ...(franchise.identity ? { identity: structuredClone(franchise.identity) } : {})
    }
    // #176: rescale the roster to a realistic payroll band, then tally cap used.
    calibrateRosterCap(roster, rng, teamCaliber, level.clubs, team.finances.salaryCap, editionMinSalary(startYear))
    team.finances.capUsed = roster.reduce((s, p) => s + p.contract.salary, 0)
    teams.set(teamId, team)
  }

  // NHL shape (24+ clubs with divisions): the weighted NHL schedule at the season's length (82 or 84), the
  // same rule season rollover uses. Smaller leagues: flat round-robins.
  const schedule =
    roundRobins === undefined && teamCount >= 24 && divisionCount >= 2
      ? buildWeightedSchedule(
          teamIds.map((id) => {
            const tm = teams.get(id)!
            return { id, conferenceId: tm.conferenceId, divisionId: tm.divisionId }
          }),
          startYear
        )
      : buildSchedule(teamIds, roundRobins ?? 4, startYear)

  // Capture NHL player ids BEFORE AHL generation so league.players stays NHL-only.
  const nhlPlayerIds = [...players.keys()]

  // ─── AHL Affiliate Generation ─────────────────────────────────────────────
  // CRITICAL: All NHL content above is generated FIRST with `rng` to preserve
  // existing RNG draws. AHL content uses a SEPARATE Rng seeded from
  // `seed ^ 0xAHL_SEED` so adding affiliates never perturbs the NHL stream.
  // AHL teams/players use ids starting beyond the NHL namespace to avoid
  // collisions: teamIds like `ahl-t0`, playerIds like `ahl-p0`.

  const ahlRng = new Rng((seed ^ 0xa410) >>> 0)

  // AHL rosters: fewer players than NHL, lower CA, include young high-potential
  // prospects to make call-up decisions meaningful.
  const AHL_FORWARDS = 12
  const AHL_DEFENSE = 6
  const AHL_GOALIES = 2
  const AHL_TOTAL = AHL_FORWARDS + AHL_DEFENSE + AHL_GOALIES

  const ahlTeamIds: TeamId[] = []
  let ahlPlayerNum = 0
  let ahlTeamNum = 0

  for (let t = 0; t < teamCount; t++) {
    const nhlTeamId = teamIds[t]
    const nhlTeam = teams.get(nhlTeamId)!
    // Each franchise carries its own minor-league affiliate (fictional city near the parent).
    const farmArt = franchiseOrder[t]!.affiliate?.identity
    const ahlFranchise = franchiseOrder[t]!.affiliate ?? {
      city: `${nhlTeam.city} Farm`, nickname: franchiseOrder[t]!.nickname, abbreviation: `${nhlTeam.abbreviation.slice(0, 2)}F`
    }

    // AHL team caliber is meaningfully lower than NHL to distinguish tiers.
    const ahlTeamCaliber = clampRating(ahlRng.normal(level.farms, 6))

    const ahlTeamId = asTeamId(`ahl-t${ahlTeamNum++}`)
    ahlTeamIds.push(ahlTeamId)

    // Link NHL team to its affiliate (mutate the already-stored NHL team).
    nhlTeam.affiliateId = ahlTeamId

    const ahlRoster: Player[] = []

    // Build AHL roster: mix of depth players (lower caliber) and young prospects
    // (low current rating but high potential — these are the interesting call-up candidates).
    const prospectSlots = Math.round(AHL_TOTAL * 0.35) // ~35% are genuine prospects
    for (let i = 0; i < AHL_FORWARDS; i++) {
      const pos: Position = i < Math.max(3, Math.round(AHL_FORWARDS / 3)) ? 'C' : 'W'
      const isProspect = i < Math.round(prospectSlots * (AHL_FORWARDS / AHL_TOTAL))
      const p = makeAhlPlayer(ahlRng, asPlayerId(`ahl-p${ahlPlayerNum++}`), pos, ahlTeamCaliber, startYear, isProspect)
      ahlRoster.push(p)
      players.set(p.id, p)
    }
    for (let i = 0; i < AHL_DEFENSE; i++) {
      const isProspect = i < Math.round(prospectSlots * (AHL_DEFENSE / AHL_TOTAL))
      const p = makeAhlPlayer(ahlRng, asPlayerId(`ahl-p${ahlPlayerNum++}`), 'D', ahlTeamCaliber, startYear, isProspect)
      ahlRoster.push(p)
      players.set(p.id, p)
    }
    for (let i = 0; i < AHL_GOALIES; i++) {
      const p = makeAhlPlayer(ahlRng, asPlayerId(`ahl-p${ahlPlayerNum++}`), 'G', ahlTeamCaliber, startYear, false)
      if (i > 0) p.role = 'backup'
      ahlRoster.push(p)
      players.set(p.id, p)
    }

    const ahlLines = buildLines(ahlRoster)

    // AHL-level finances: minor-league budget, no NHL cap relevance.
    const ahlCapUsed = ahlRoster.reduce((s, p) => s + p.contract.salary, 0)

    // Colors: slightly shift the parent's palette so they look related but distinct.
    const ahlPrimary = nhlTeam.colors.secondary
    const ahlSecondary = nhlTeam.colors.primary

    const ahlTeam: Team = {
      id: ahlTeamId,
      name: `${ahlFranchise.city} ${ahlFranchise.nickname}`,
      abbreviation: ahlFranchise.abbreviation,
      city: ahlFranchise.city,
      colors: { primary: ahlPrimary, secondary: ahlSecondary, ...(nhlTeam.colors.tertiary !== undefined ? { tertiary: nhlTeam.colors.tertiary } : {}) },
      ...(farmArt ? { identity: farmArt } : {}),
      // AHL teams get a single shared AHL division/conference that does NOT
      // collide with NHL conference/division ids (which are conf0/conf1, div0-div3).
      conferenceId: 'ahl-conf',
      divisionId: 'ahl-div',
      roster: ahlRoster.map((p) => p.id),
      lines: ahlLines,
      tactics: structuredClone(DEFAULT_TACTICS),
      finances: { budget: 12e6, salaryCap, capUsed: ahlCapUsed, revenue: 0 },
      staff: { headCoachId: null, assistantCoachIds: [], scoutIds: [] },
      tier: 'ahl',
      parentTeamId: nhlTeamId,
    }

    teams.set(ahlTeamId, ahlTeam)
  }

  // AHL schedule: single round-robin (fewer games than NHL — minor-league pace).
  const ahlSchedule = buildSchedule(ahlTeamIds, 2, startYear)
  // AHL standings: one fresh row per affiliate.
  const ahlStandings = ahlTeamIds.map(freshStanding)
  // ─── End AHL Generation ───────────────────────────────────────────────────

  const league: League = {
    id: asLeagueId('lg0'),
    name: leagueName,
    conferences,
    divisions,
    teams: teamIds,
    // NHL players only — AHL players are on AHL team rosters, not in this list.
    players: nhlPlayerIds,
    schedule,
    draftClasses: [],
    season: {
      year: startYear,
      standings: teamIds.map(emptyStanding),
      news: []
    },
    ahlTeams: ahlTeamIds,
    ahlSchedule,
    ahlStandings,
    // Prices (minimum, entry-level, two-way, asks) are in $88M-ceiling dollars; a league opened under another
    // ceiling starts with the wage index that ceiling implies, exactly as a 2025 career has once its cap reaches it.
    ...(salaryCap !== SALARY_SCALE_BASE_CAP ? { economy: { baseCap: SALARY_SCALE_BASE_CAP } } : {}),
  }

  return { league, teams, players }
}

/**
 * Generate an AHL-tier player. Prospects have lower current ability but
 * significantly higher potential — making call-up decisions meaningful.
 */
export function makeAhlPlayer(
  rng: Rng,
  id: PlayerId,
  position: Position,
  teamCaliber: number,
  startYear: number,
  isProspect: boolean
): Player {
  // Prospects: young (18–23), lower current caliber, high potential ceiling.
  // Depth players: typical AHL veteran range.
  const age = isProspect
    ? Math.round(Math.min(23, Math.max(18, rng.normal(20, 1.5))))
    : Math.round(Math.min(35, Math.max(21, rng.normal(26, 4))))

  const currentCaliber = isProspect
    ? clampRating(rng.normal(teamCaliber - 8, 5)) // raw, unpolished
    : clampRating(rng.normal(teamCaliber, 6))

  const raw = makeRawAttributes(rng, currentCaliber, position)
  const role: PlayerRole =
    position === 'G'
      ? 'starter'
      : position === 'D'
        ? rng.pick(DEFENSE_ROLES)
        : weightedRole(rng, FORWARD_ROLES, FORWARD_ROLE_WEIGHTS)
  const composites = computeComposites(raw, role, position)
  const ovr = overall(composites, position)

  // Prospects: potential can reach NHL-quality caliber (55–80+).
  // Depth veterans: potential is close to current.
  const potential = isProspect
    ? makePotentialAhl(rng, raw, age, rng.float(55, 82))
    : makePotential(rng, raw, age)

  const player: Player = {
    id,
    name: makeName(rng),
    age,
    position,
    handedness: rng.chance(0.65) ? 'L' : 'R',
    role,
    ratings: raw,
    potential,
    composites,
    personality: rollPersonality(rng),
    contract: makeAhlContract(rng, ovr, startYear),
    stats: [],
    fatigue: 0,
    morale: rng.range(50, 80),
    injuryStatus: null,
    form: 0,
  }
  player.consistency = deriveConsistency(id as string, raw.mental.composure, player.personality.determination)
  return player
}

/**
 * Potential for a prospect: ceiling is driven by a target overall rather than
 * purely age-based headroom, so young AHL prospects can develop into NHL players.
 */
function makePotentialAhl(rng: Rng, current: RawAttributes, age: number, targetOverall: number): RawAttributes {
  // Compute how much bump is needed to reach targetOverall.
  const ageRoom = Math.max(0, 26 - age)
  const bump = (v: number): number => clampRating(v + rng.float(ageRoom * 0.3, Math.max(ageRoom * 0.3, targetOverall - 40)))
  const bumpGroup = <T extends object>(g: T): T =>
    Object.fromEntries(Object.entries(g).map(([k, v]) => [k, bump(v as number)])) as T
  const pot: RawAttributes = {
    technical: bumpGroup(current.technical),
    physical: bumpGroup(current.physical),
    mental: bumpGroup(current.mental),
    defensive: bumpGroup(current.defensive),
  }
  if (current.goalie) pot.goalie = bumpGroup(current.goalie)
  return pot
}

/**
 * AHL contracts: two-way deals, much lower salary (minor-league scale).
 */
function makeAhlContract(rng: Rng, ovr: number, startYear: number): Contract {
  // AHL-level salary: $70k–$750k range.
  const base = 0.07 + Math.pow(Math.max(0, ovr - 40) / 50, 2) * 0.68
  const salary = Math.round(base * 1e6)
  const years = rng.range(1, 3)
  return {
    salary,
    yearsRemaining: years,
    expiryYear: startYear + years,
    noTradeClause: false,
    twoWay: true,
  }
}
