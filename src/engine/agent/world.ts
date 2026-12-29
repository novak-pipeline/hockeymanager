/**
 * Shared state types for the agent engine: the two sides on the ice, the puck,
 * and who controls it. Kept separate so the brain (decisions) and the sim
 * (rules, events, physics loop) can both read it without a module cycle.
 */
import type { DekeKind, DekeOpen, TeamTactics, XY } from '@domain'
import type { Rng } from '@engine/shared/rng'
import type { TeamSim } from '@engine/full/fullSim'
import type { Body, MoveCmd, Puck } from './physics'
import type { Plan, TeamPlan } from './plans'
import type { Playbook } from '@engine/league/coachProfile'
import type { OriginMult } from '@engine/league/counters'

export interface Side {
  sim: TeamSim
  /** Attack sign this period: this side shoots at the net at x = a·89. */
  a: number
  /** On-ice skaters, aligned with sim.unit.skaters. */
  skaters: Body[]
  /** Formation slot per skater [0 LW, 1 C, 2 RW, 3 LD, 4 RD]. */
  slots: number[]
  goalie: Body
  tactics: TeamTactics
  /** W3 S4: the coach's system with the tactics on top (coachProfile.ts playbookFor). */
  playbook: Playbook
  /** EASE_OFF: how far the coach has slid the plan by the score (carrierTilt.ts easeOff; 0 = his own plan). */
  eased: number
  /** Current role per skater (template role name or 'ONPUCK'/'CHASE'). */
  roles: Map<Body, string>
  /** The skater assigned to pressure the carrier (defending), if any. */
  presser: Body | null
  /** SLOT_FORCE: since when each man in their slot has been open, as our carriers saw it. */
  openSince?: Map<Body, number>
  /** STAY_ON: the man on their carrier, since when he has been on him without a play, and until when he has let him go. */
  stay?: { b: Body; c: Body; t: number; off: number } | null
  /** HIGH_BLOCK: when each man last stepped onto a shooter's line. */
  stepped?: Map<Body, number>
  /** SLOT_MAN: the man who holds the middle of his own end. */
  slotMan?: Body | null
  /** Each skater's plan: role, job, mark (plans.ts). */
  plans: Map<Body, Plan>
  /** The side's shape state and sticky decisions (plans.ts). */
  team: TeamPlan
  /** Men skating to the bench in an on-the-fly change (the sim drives them). */
  leaving: Set<Body>
  /** Clock time of this side's last zone entry. */
  entryAt: number
  shorthanded: boolean
  powerPlay: boolean
  pulled: boolean
  /** 3-on-3 overtime. */
  ot: boolean
  /** Momentum: this side is surging (agentSim MOMENTUM_PUSH) - it presses harder and pinches deeper. */
  surge?: boolean
  /** docs/COUNTERS.md: the system matchup's multiplier on this side's even-strength chance quality per shot origin (null: no rule fires). */
  counter?: OriginMult | null
}

/** One read of the carrier's options (measurement only, slotLook.measure.test.ts): what each was worth when he chose, and what he chose. */
export interface CarrierRead {
  t: number
  id: string
  /** Seconds he has had it. */
  held: number
  pressure: number
  /** laneOpen from his body, xG there, DANGER's "the moment" (0..1). */
  lane: number
  xg: number
  moment: number
  /** SLOT_SHOOT's strict half applied (the shot, forward or in only). */
  strict: boolean
  pp: boolean
  chosen: CarrierAction['kind']
  /** Ft toward (+) or away from (-) their net the chosen pass / carry goes, and where it ends (ft from the net). */
  gain: number
  endFt: number
  evs: { kind: CarrierAction['kind']; ev: number; gain: number }[]
}

export interface World {
  /** Seconds left in the third period (absent in the others): the leaders' read of the empty net (EN_SENSE). */
  left?: number | undefined
  /** Measurement only: called with every carrier read. Never read by play. */
  onRead?: ((r: CarrierRead) => void) | undefined
  t: number
  rng: Rng
  puck: Puck
  /** Skater carrying the puck (null = loose or in flight). */
  carrier: Body | null
  /** Side of the current carrier. */
  control: Side | null
  /** Last side to touch the puck (possession for shape purposes while loose). */
  lastTouch: Side | null
  sides: [Side, Side]
  /** A puck in flight that has an intended receiver (pass). */
  passTo: Body | null
  /** Side that owns a puck in flight (pass/shot/dump). */
  flightSide: Side | null
  /** A one-timer is set: the receiver shoots on arrival. */
  oneTimerFor: Body | null
  /** Clock time each skater last had the puck on his stick (interference, finishing checks). */
  lastHad: Map<Body, number>
  /** Delayed offside against this side: its men in the zone must tag up. */
  delayedOffside: Side | null
  /** Clock time the side in control won the puck (transition detection). */
  possSince: number
  /** The carrier loading a shot, while he does. */
  loading?: Body | null
  /** Where (x in the controlling side's attack frame, ft) that possession began. */
  possStartAdv: number
  /** Clock time the present carrier got the puck (how long he has had it: brain.ts TEMPO). */
  carrierSince: number
  /** EARLY_RUN (brain.ts): who has gone in a step before the puck, and until when he is committed. */
  early?: Map<Body, number>
  /** NO_TAG (agentSim.ts): the man who goes after the puck instead of tagging up, a delayed offside. */
  noTag?: Body | null
  /** His shot was called off, he could not face the net (brain.ts SHOT_OFF): when. */
  shotOff?: { by: Body; t: number } | null
  /** The last puck drop: when, the two who took it, and whether the winner's coach called the shot (brain.ts OFF_DRAW). */
  drop?: { t: number; by: [Body, Body]; shoot: boolean } | null
  /** Since when the current carrier has had the puck within 30 ft of the net he attacks (-1: not in close). */
  nearSince: number
  nearBy: Body | null
  /** Game flow: since when the current carrier has been closed down (slow, a checker on him; brain.ts FLOW_PLAY); -1: he is not. */
  closedSince: number
  closedBy: Body | null
  /** Game flow: the direction of the carry the carrier last chose (unit vector) and when. */
  carryDir?: { by: Body; dx: number; dy: number; t: number } | null
  /** W3 S5: share of regulation played on the period clock (0 at the opening draw, 1 at the end of the third), for the carrier's score and time tilt. */
  progress: number
  /** W3 S5: the team-mate who passed the carrier the puck, when (sim time) and from where the pass left (the no-gain return check). */
  fedBy: { b: Body; t: number; x: number; y: number } | null
}

export type BoardPlay = 'dumpIn' | 'nzChip' | 'clear' | 'pkClear' | 'rim' | 'wallChip' | 'bank'

export type CarrierAction =
  | { kind: 'carry'; cmd: MoveCmd; protect: boolean }
  | { kind: 'pass'; to: Body; at: XY; speed: number; oneTimer: boolean }
  | { kind: 'shoot' }
  /** `play` names the board play for telemetry: the dump-in, the neutral-zone chip, the clear off the glass, the kill's clear down the ice, the rim. */
  | { kind: 'dump'; at: XY; speed: number; lift: number; play?: BoardPlay }
  /** A 1-on-1 move on a defender (`goalie` false) or the goalie; `dir` is the side (±1) he goes to. */
  | { kind: 'deke'; on: Body; goalie: boolean; move: DekeKind; p: number; dir: number; open?: DekeOpen | undefined }

export function sideOf(w: World, b: Body): Side | null {
  for (const s of w.sides) if (s.skaters.includes(b) || s.goalie === b) return s
  return null
}

export function other(w: World, s: Side): Side {
  return w.sides[0] === s ? w.sides[1] : w.sides[0]
}

/**
 * The game's rating LEVEL. Outcomes that read a rating (pass aim, fumbles,
 * stick checks, blocks, misses…) read it relative to the level of the two
 * rosters on the ice, so a league whose ratings all sit lower (a fictional
 * or minor league) plays the same hockey as the NHL instead of a game full
 * of fumbles and missed passes. Set once per period by the sim; `REF` is the
 * NHL (imported real-roster) level.
 */
export const LEVEL = { offset: 0, def: 0 }
const LEVEL_REF = 66.5
/** NHL level of the checking family (stick checking, blocking, body checking, positioning). */
const LEVEL_DEF_REF = 59

export function levelOffset(players: readonly { composites: { scoring: number; puckControl: number; skating: number } }[]): number {
  if (players.length === 0) return 0
  let s = 0
  for (const p of players) s += (p.composites.scoring + p.composites.puckControl + p.composites.skating) / 3
  return s / players.length - LEVEL_REF
}

/**
 * Checking-family level: in the imported NHL data the defensive ratings sit
 * ~10 points under the offensive ones, in the generated league they do not,
 * so the two families get their own level (one offset would make the
 * generated league's checkers ten points too good).
 */
export function levelDefOffset(players: readonly { ratings: { defensive: { stickChecking: number; shotBlocking: number; checking: number }; mental: { positioning: number } } }[]): number {
  if (players.length === 0) return 0
  let s = 0
  for (const p of players) s += (p.ratings.defensive.stickChecking + p.ratings.defensive.shotBlocking + p.ratings.defensive.checking + p.ratings.mental.positioning) / 4
  return s / players.length - LEVEL_DEF_REF
}

/** A checking-family rating as 0..1, relative to the game's checking level. */
export function rDef(v: number | undefined): number {
  const x = ((v ?? 50) - LEVEL.def) / 100
  return x < 0 ? 0 : x > 1 ? 1 : x
}

/** A 0–100 rating as 0..1, relative to the game's level. */
export function rLevel(v: number | undefined): number {
  const x = ((v ?? 50) - LEVEL.offset) / 100
  return x < 0 ? 0 : x > 1 ? 1 : x
}
