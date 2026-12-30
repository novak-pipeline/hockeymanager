/**
 * THE AGENT ENGINE — a watched game where the hockey EMERGES.
 *
 * Built alongside the director engine (src/engine/full) behind a flag
 * (`watchedGame(..., { engine: 'agent' })`); both emit the same GameEvent
 * stream, so both renderers work unchanged. The game shell (lines, penalties
 * boxed, OT/shootout, outcome) is shared via runGame(); this file plays a
 * period:
 *
 *   every frame (0.25 s)   agents think (brain.ts): the carrier picks carry /
 *                          pass / shoot / dump from the situation and his
 *                          attributes; support skaters and defenders take
 *                          their role spots (templates.ts), press, cover,
 *                          block lanes, race loose pucks;
 *   every substep (0.05 s) physics (physics.ts): momentum skating, bodies in
 *                          contact, the puck carried on a blade or sliding,
 *                          bouncing off boards and nets; passes are caught or
 *                          picked off by whoever's stick the puck reaches;
 *   rules                  offside and icing are REAL (detected from positions
 *                          at the blue line / goal line), pucks over the glass
 *                          stop play, goalies freeze pucks, delayed penalties
 *                          run until the offending side touches the puck.
 *
 * Shot outcomes use the calibrated xG surface at the true release point, bent
 * by what is physically there (bodies in the lane block, traffic screens, a
 * goalie caught moving after a cross-ice pass is beaten more often).
 */
import { actsAsEnforcer } from '@engine/league/roles'
import type {
  FightWhy,
  GameEvent,
  GoalBeat,
  PassEvent,
  PassKind,
  DekeKind,
  SaveWith,
  StickMove,
  ShotSpot,
  ShotOrigin,
  ShotType,
  Player,
  PlayerId,
  SkaterSnapshot,
  InjuryCause,
  InjuryEvent,
  StoppageDetail,
  Team,
  XY,
  ScorePlan
} from '@domain'
import { Rng, deriveSeed } from '@engine/shared/rng'
import { approachSeconds, fightSpot, fighterCmds, fighterOf, planFight, ringCmd, type FightPlan } from './fight'
import type { GameOutcome } from '@engine/shared/outcome'
// (W3 S5: the score effect is the carrier's tilt now - carrierTilt.ts; scoreEffectMult stays the quick sim's)
import { benchTilt } from '@engine/shared/scoreEffects'
import { EASE_OFF, easeOff, planAt, S5_DEV, scorePlan } from './carrierTilt'
import { FIGHT_MAJOR_SECONDS } from '@engine/shared/fights'
import { fragilityWeight } from '@engine/shared/inGameInjury'
import { INJURY_PLAY, hurtCmds, hurts, type Hurt } from './injury'
import { coachFitMultiplier, playbookFor } from '@engine/league/coachProfile'
import { type CounterHit, foldHits, isNeutral, matchupEdges, type OriginMult, systemTonight } from '@engine/league/counters'
import { S4_DEV, systemLabel } from './systems'
import { byLeadForIt, GOALIE_GOAL, handsForIt } from '@engine/shared/goalieGoal'
import { changedFields, changesAt, type MatchChange, type StopPoint } from '@engine/shared/matchChanges'
import {
  budgetTactics,
  goaliePullWindow,
  pickAssists,
  runGame,
  sliderMult,
  stat,
  takerIdxOf,
  weightedIndex,
  type DeployKind,
  type FullSimOptions,
  type PeriodOutcome,
  type PeriodSpec,
  bringIn,
  netAtGoal,
  type TeamSim
} from '@engine/full/fullSim'
import type { Ctx, RSkater } from '@engine/full/types'
import {
  bladePoint,
  constrainBody,
  lastPuckContact,
  makeBody,
  SKATE_LEVEL,
  puckBounce,
  puckOffBodies,
  PUCK_BODY,
  resolveBodies,
  speedOf,
  stepBody,
  stepPuck,
  turnRate,
  type Body,
  type PuckContact,
  type Contact,
  type MoveCmd,
  type Puck
} from './physics'
import { planScrum, scrumCmds, type ScrumPlan } from './scrum'
import { SHOT_SPOT, arcZ, freezeK, pickSpot, reboundSurface, saveWithFor, spotHeight, spotSide } from './shotSpot'
import { BLUE_X, CREASE_R, DOT_EZ_X, DOT_NZ_X, DOT_Y, GOAL_X, HALF_X, HALF_Y, NET_HALF_W, boardsClamp, creasePush, distToBoards, netPush, routeRoundCrease, routeRoundNet } from './rink'
import { GOALIE_BEAT, bearing, opened } from './goalieBeat'
import { GOALIE_SPOT, goalieSpot } from './goalieSpot'
import { GOALIE_PUCK, goesOut, wayTo, type Out } from './goaliePuck'
import { S8_DEV } from './specialTeams'
import { playShootout } from './playShootout'
import { carryToBackhand, swayCarriedPuck } from './puckSway'
import { OPEN_DEKE } from './deke'
import { enIn, HIGH_BLOCK, laneBlock, TIP_PLAY, tipReach, LINE_HOLD, DANGER, FACE_PLAY, realDrop, PASS_PLAY, ZONE_PLAY, WALL_PRESS, stableDraw, DEKE_PLAY, FLOW_PLAY, S9_DEV, S10_DEV, NET_ROLES, PP_LANE, laneOpen, SHAPE_TUNING, DEKE, DEKE_LEVEL, REACH, S6_DEV, raceLeader, sharedPath, systemBlockK, enReach, decideCarrier, dekeDefRead, dekeGoalieRead, dekeSkill, pressureOn, realPressure, thinkSide, xgAt, type ThinkOut } from './brain'
import { HIT_CALLS, HEAT_PLAY, decideHit, resolveHit, type HitIntent } from './physical'
import { HeatTracker } from '@engine/shared/heat'
import { jobName, newTeamPlan, setJob } from './plans'
import { emptyAgentTelemetry, type AgentTelemetry } from './telemetry'
import { faceoffFacing, faceoffLineup } from './faceoff'
import { ALL_IN, allIn, CAUGHT, LANE_READ, laneRead, LINE_STAND, STAY_ON } from './brain'
import { ACTION_FLOOR, FOUL_COST, TRIP_FALL, PUCK_SPEED, settleFloor, windupFloor, type ActName } from './constraints'
import { pathAt } from './puckPath'
import { playFocus } from './focus'
import { LEVEL, levelDefOffset, levelOffset, rDef, rLevel, type CarrierAction, type Side, type World } from './world'

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
const r01 = rLevel
/** Distance from the origin to the segment (ax, ay)-(bx, by). */
function segDist(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const L2 = dx * dx + dy * dy
  const t = L2 < 1e-12 ? 0 : clamp(-(ax * dx + ay * dy) / L2, 0, 1)
  return Math.hypot(ax + dx * t, ay + dy * t)
}

export const FRAME_DT = 0.25
const SUBSTEPS = 5
const DT = FRAME_DT / SUBSTEPS
/** A received puck farther than this from the blade glides on (ft); at speed (ft/s, floor). */
const RECV_SNAP = 1.0
const RECV_SPEED = 30
/**
 * W3 S10 (VT21): a received puck slides to the blade round the receiver, never
 * through his skates: its path keeps this far (ft) from his centre (the skate
 * circle, PUCK_BODY.skateR, plus half a foot).
 */
const RECV_CLEAR_FT = PUCK_BODY.skateR + 0.5
/** ...and the arc (rad) of his skate circle one waypoint takes it round. */
const RECV_ARC_RAD = 0.8
/** Where a received puck at `p` heads next on its way to the blade `bp`: the blade, or first the side of him it is on. */
function recvWaypoint(c: Body, bp: { x: number; y: number }, p: { x: number; y: number }): { x: number; y: number } {
  if (segDist(p.x - c.x, p.y - c.y, bp.x - c.x, bp.y - c.y) >= RECV_CLEAR_FT) return bp
  // Round him the SHORT way toward the blade, a step of arc at a time (the
  // blade rides on his forehand side since 2026-12-06: "the side the puck is
  // on" sent a puck from his backhand side to a spot it could never leave,
  // the straight line from there to the blade crossing his skates).
  const ap = Math.atan2(p.y - c.y, p.x - c.x)
  let d = Math.atan2(bp.y - c.y, bp.x - c.x) - ap
  if (d > Math.PI) d -= 2 * Math.PI
  else if (d < -Math.PI) d += 2 * Math.PI
  const a = ap + clamp(d, -RECV_ARC_RAD, RECV_ARC_RAD)
  const R = RECV_CLEAR_FT + 0.3
  return { x: c.x + Math.cos(a) * R, y: c.y + Math.sin(a) * R }
}
/**
 * One substep of a received puck sliding onto the blade `bp` (W3 S10): it moves
 * with the receiver and closes on the blade at its arrival pace (never slower
 * than RECV_SPEED), round his body (recvWaypoint). True once it is on the blade.
 */
export function recvGlide(c: Body, bp: { x: number; y: number }, puck: Puck, dt: number, relative = true): boolean {
  if (relative) {
    puck.x += c.vx * dt
    puck.y += c.vy * dt
  }
  const way = relative ? recvWaypoint(c, bp, puck) : bp
  const dx = way.x - puck.x
  const dy = way.y - puck.y
  const d = Math.hypot(dx, dy)
  const step = Math.max(RECV_SPEED, Math.hypot(puck.vx - c.vx, puck.vy - c.vy)) * dt
  if (way === bp && d <= step + RECV_SNAP * 0.5) return true
  if (d > 1e-6) {
    const k = Math.min(1, step / d)
    puck.x += dx * k
    puck.y += dy * k
  }
  return false
}
/** A puck just won can't be taken straight back for this long (s). */
const SETTLE_S = 0.2
/** A knocked-down / pinned man is in the picture at least this long (s): the fall and the get-up. */
const DOWN_S = { knockdown: ACTION_FLOOR.contact.knockdown, pinned: ACTION_FLOOR.contact.pinned }

// ---------------------------------------------------------------------------
// Calibration constants (measured against the engine, then frozen — retune
// here, with the calibration test's numbers, never per-feature).
// ---------------------------------------------------------------------------
/** Facing the shot: past `sideRad` off the net he turns before he lets it go (the set lasts the turn, at most `maxS`); he keeps turning while his heading is more than acos(`turnCos`) off it. */
/** Finish from a sharp angle (Match logic 4d): x1 up to `fromDeg` off the net's line, down to `minK` at `toDeg` and beyond. */
export const SHARP_ANGLE = { on: true, fromDeg: 45, toDeg: 75, minK: 0.4 }
export const SHOT_FACE = { sideRad: 1.3, turnCos: -0.17, maxS: 0.6 }
/**
 * Nobody carries the puck through his own crease (rink.ts creasePush; Max, 2026-12-25). `offFt`: how wide of the paint he skates round the
 * front of it. `bodyFront` / `bodySide`: how near his hips may come, a blade's length off the front and past the post at the sides. `puckFt`: the
 * puck's own clearance. `outV`: how fast a man who picked it up in there comes out (ft/s).
 */
export const OWN_CREASE = { on: true, offFt: 3.2, bodyFront: 2.2, bodySide: 1.2, puckFt: 0.3, outV: 12 }
/** The delayed call: play goes on until the offenders control the puck (`on`), and the other goalie goes for an extra skater (`pull`).
 * `controlS`: the foul itself often knocks the puck loose beside the man who did it, and his side had it a quarter second later; or a man
 * going into a hit picks the puck up on the way (0 to 0.05 s before the foul). A touch, not control: it is whistled at once only if they had
 * the puck this long before the foul, and not sooner than this after it. From then on any touch by them ends it, and so does a shot.
 */
export const DELAYED_CALL = { on: true, pull: true, controlS: 0.35 }
/**
 * THE STICK OF THE MAN ON HIM (Max, 2026-12-25; docs/handoff/defending.md). `tryMoving` / `tryStill`: chance a quarter second that a man in reach
 * goes for it, times (`base` + his stick, 0..1). `winK`: how often it comes off, against the old scale (many more tries, about as many pucks
 * won). `foul`: a try that missed is a foul this often for an ordinary man, and which. `beaten`: what a man who has been
 * skated past is called for, at `beatenK` of the old rate. NHL: tripping 19%, hooking 11%, slashing 8% of 3.70 penalties a team-game.
 */
export const STICKS: {
  on: boolean; tryMoving: number; tryStill: number; base: number; winK: number; liftFt: number; whackFt: number; whackV: number; whackShare: number; beatenK: number
  beaten: string[]; foul: Record<StickMove, { p: number; main: string; mainShare: number; other: string }>
} = {
  on: true, tryMoving: 0.3, tryStill: 0.5, base: 0.5, winK: 0.5, liftFt: 4.6, whackFt: 5.5, whackV: 9, whackShare: 0.5, beatenK: 0.45,
  beaten: ['hooking', 'hooking', 'tripping', 'holding', 'high-sticking', 'holding the stick', 'interference', 'cross-checking'],
  foul: {
    poke: { p: 0.009, main: 'tripping', mainShare: 0.9, other: 'high-sticking' },
    lift: { p: 0.005, main: 'hooking', mainShare: 0.6, other: 'tripping' },
    whack: { p: 0.011, main: 'slashing', mainShare: 1, other: 'slashing' },
  },
}
/** A number 0..1 from a man and a moment: a choice that only the picture sees draws nothing from the game's own random numbers. */
const hash01 = (id: string, t: number): number => {
  let h = Math.round(t * 20) | 0
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}
/**
 * CLEAR_STEAL (29 December): what goes down as a takeaway. It was 12.2 a team (NHL 6.1): any puck a stick had knocked loose and his side had
 * within 2.5 s, and any pass a man had forced without touching it. Now, as the scorers do: his own stick or body takes it off the man, and he
 * or a mate has it within `withinS`. Counting only: the play and its random numbers are the same.
 */
export const CLEAR_STEAL = { on: true, withinS: 0.6 }
export const AGENT_TUNING = {
  /** Reconciles the empirical xG with this engine's shot mix → goals/game. */
  // 2026-12-13: 0.97 -> 1.10 (the wall press moves the puck to the points and the slot: ~5 more shots a team-game, lower in quality;
  // SHOT_CONTEST takes some of the in-tight finish); 1.08 with the after-whistle and star-deke extras (1.06 while the momentum
  // surge pushed, see brain.ts SURGE); Match logic 3: 1.08 -> 1.02 (sprints, the slot collapse, the surge lean and snipers
  // in the high slot: goals 3.25 a team-game at 1.08); 1.02 -> 0.88 with the rink-lab skating caps (physics.ts PHYS, owner
  // decision 2026-12-14: 6.97 goals a game at 1.02, 96 games); 0.88 -> 0.82 with the slot shot rule (brain.ts SLOT_SHOOT) and the
  // tighter rush gap (RUSH_GAP): more shots from the slot, ~+0.6 goals a game at 0.88 (8 games)
  // Match logic 5 (cycles, tighter gaps): fewer harmless shots from distance, more from in close: 6.51 goals a game and .902 at 0.9
  // over 96 games: 0.82. Match logic 6 (DANGER: two shots on goal in three from the slot): 0.68;
  // 0.82 once the point shot, the blocks and the misses under a checker were in (a fairer mix of chances)
  // 0.78 -> 0.72 with SLOT_LOOK (brain.ts): good looks are shot, not passed back, so the mix is better (3.45 goals at 0.78, 48 games)
  finishK: 0.89,
  /** A goal-scoring bonus per body (up to two) screening the goalie on the shot line (W3 S4: see the W3-LOG for its fit). */
  screenXg: 0.15,
  /** A checker this close (ft) to a stopped carrier, himself stopped, is tied up with him. */
  tieUpR: 5,
  /** Share of tipped shots credited to the tipper (the NHL scores a tip as the deflector's shot). */
  tipCredit: 1,
  /** Tip-chance scale for a stick on the line in front. */
  tipK: 2,
  /** How long a tie-up lasts before somebody wins it (s), and the burst (ft/s) a carrier who spins off it leaves with. */
  tieUpS: ACTION_FLOOR.contact.tieUp,
  spinV: 10,
  /** Share of won tie-ups the scorer logs as a takeaway. */
  tieUpTakeaway: 0.3,
  /** Share of the pucks a closed-down carrier is forced to move (FLOW_PLAY) and loses that the scorer logs as his checker's takeaway. */
  forcedTakeaway: 0.2,
  /** Share of intercepted passes the scorer logs as the passer's giveaway (bookkeeping only: play is unchanged). */
  interceptGiveaway: 0.05,
  /** Base share of unblocked attempts that miss the net. */
  // 0.36 -> 0.34 with HOUSE_CLEAR (4c2): near half of the unblocked attempts missed (NHL 32%) to hold shots on goal down while there were too many attempts
  // (0.34 until 2026-12-24: 38% of unblocked attempts missed the net, NHL 32% - docs/SHOT-REALISM.md)
  missBase: 0.29,
  /** ... and how much more a man with a checker on him misses (x1 + this at full pressure). Match logic 6: 0.35 -> 0.8, the slot is shot from with men on him. 0.8 -> 1.1 with SLOT_LOOK: he lets it go as the checker arrives (35.5 -> 32.4 shots on goal, import scorecard). 1.1 -> 0.5 with HOUSE_CLEAR (4c2): the attempts went, so the aim comes back. */
  missPress: 0.5,
  /** Poke-check success scale (takeaways). */
  pokeK: 0.04,
  /** Stick-check success multiplier on a carrier who is standing still. */
  pokeStill: 2.2,
  /** Chance per ready think that a defender stabs at a MOVING carrier in reach. */
  pokeTry: 0.08,
  pokeTryStill: 0.6,
  /** Below this speed (ft/s) a carrier counts as standing still for stick checks. */
  pokeStillV: 4.5,
  /** Success scale per real attempt (attempts are rarer than thinks). */
  pokeAttemptK: 6.5,
  /** Unforced fumble rate under pressure (giveaways). */
  fumbleK: 14.5,
  /** Per-think stick-foul chance when beaten (penalties). */
  // 1.9 → 1.6 (W3 S3): compensates for the stopped dead-time clock - 16% more
  // live play per game put penalties at 4.55 a team-game, over the band (4.46).
  // 1.6 → 1.3 (W3 S6): compensates for the S6 puck - more loose pucks played
  // at the feet and in races (at-feet chasers, the swept pickup, pucks dying on
  // bodies) put penalties at 4.71 a team-game, over the band (W3-LOG S6).
  stickFoulK: 1.2,
  /** Misc stoppages per second of live play ("other": net off, high stick…). */
  miscStopPerSec: 0.0028,
  /** The power play's finishing edge on the xG surface (was the const PP_SHOT_BOOST 1.12). */
  // 1.12 -> 1.42 (W3 S8): compensates for the 5-on-4 finish the all-situations
  // xG surface does not carry - the NHL power play scores ~1.3x more per shot
  // than 5-on-5 from the same spots (a goalie moving with the puck, screens set
  // with time) - and for the S8 kill (its lane and seam men, the box shading to
  // the puck). With the S8 set-ups, entries and the lane read in and the old
  // 1.12 the coach run read PP% 16.7 (S7 16.6): the play changed, not the finish.
  ppFinishK: 1.2
}

/**
 * SLOT_TIE (28 December; about half of the slot shots at even strength follow a pass in there, and the man who was on the receiver let him catch it):
 * a defender within `ft` of the man a slot feed is meant for works on his stick while the puck is on its way - lifts it, leans on it, gets his own
 * blade in front. The catch is `k` harder for each of them, more for one who reads and defends well (`readK`), less the further off he is; a feed
 * that comes in within `reactS` gives him no time. A man open in the slot still catches it and shoots. Even strength only.
 */
export const SLOT_TIE = { on: false, ft: 6, k: 0.4, readK: 0.6, reactS: 0.3 }
/**
 * HOUSE_STICK (Max's reel, 2026-12-25: the feed from the half wall is tried "even if it gets broken up"): a pass aimed into the ground a team
 * defends in front of its own net (`ft` of it, `halfW` off the middle) meets sticks that are down and waiting for it. Three in four got
 * through a crowded slot, because every passer over 0.45 lifted it clean over any stick in his way. Now
 *   - he gets it over them only as his hands allow (`saucerK` x his passing over 0.45, less `saucerMan` for each further man in the lane);
 *   - a stick in the lane picks it off x`pickK` as often (at most `max`) and gets a piece x`touchK`, more the longer it is on its way
 *     (from `reactLo` for one that is just off the blade to all of it after `reactS`);
 *   - a body in the way (`bodyFt`) stops most of what the stick misses (`bodyTouch`).
 * Picked off, it goes the other way; touched, it is a loose puck in front. At even strength; the kill has its own lane men.
 */
export const HOUSE_STICK = { on: true, ft: 45, halfW: 24, saucerK: 1.1, saucerMan: 0.15, pickK: 2, max: 0.6, touchK: 1.5, reactS: 0.35, reactLo: 0.4, bodyFt: 1.6, bodyTouch: 0.8 }
/** The power play's finishing edge over the 5-on-5 xG surface (W3 S8: AGENT_TUNING.ppFinishK, tunable by the harness). */
/**
 * Seconds from committing to a shot to the puck leaving the blade — a REAL sim
 * state (W2, owner: "shots happen instantly"): the shooter sets, slows and
 * loads with the puck on his blade, and defenders can close or get a stick in
 * during it; a slapper from distance winds up longer. It used to be SKIPPED for
 * a man who had carried the puck a while (most shots). Calibration note: a
 * 0.5 / 0.75 s wind-up cut goals 2.94 -> 2.28 per team-game (defenders close in
 * the extra beat), so the wrist wind-up is one think (0.25 s) and the slapper
 * 0.5 s: goals 3.00, no scalar changed. The renderer's swing (choreo) spans at
 * least 0.4 s and is timed so contact lands on this release.
 * One-timers and tips are catch-and-release and don't wind up here.
 */
export const VAL_WINDUP = { near: ACTION_FLOOR.shot.windup.wrist, far: ACTION_FLOOR.shot.windup.slap } // the rows live in constraints.ts (W3 S2)
const SHIFT_TARGET = 22
const PENALTY_SECONDS = 120
/** scrumOdds() on an ordinary night (team heat ~0.1 from the night's hits, no pair): the code's heat factor reads the excess over it. */
const SCRUM_ODDS_ORDINARY = 1.12
/**
 * Bench doors (ft) on the bench-side boards. Benches don't move between
 * periods: the home bench is on the home team's first-period defending half,
 * so the second period is the LONG change for both teams.
 */
const BENCH_GATE = { x: 22, y: 41 }
/** Into the ice from the bench boards (+1 / −1 in y). The benches are on the
 *  FAR side from the broadcast camera (+y = world +z), where the 3D arena
 *  builds them — they were on the near side here, so every change the sim
 *  made happened at boards the picture had no bench on (W2). */
const INTO_ICE = -Math.sign(BENCH_GATE.y)
/**
 * How close to his bench door a changing man must skate before he is off and
 * his replacement comes over the boards (ft). W3 S9b (exit period VT8, 7 of
 * 134 hand-overs red, all of them here): it was 8, exactly the edge of the
 * 8 ft the viewer judges a door by, so the man went off ~9.5 ft out from the
 * boards and the drawn rig's lag (0.1-0.3 ft) read as a man vanishing on the
 * open ice. At 6 the hand-over sits inside the door with 2 ft to spare. (5 was
 * tried: the longer walk to the boards left a changing man out of the play
 * longer - the S1 coverage gate read 5.5 against its 5 - and the fight gate's
 * stream shifted onto a pair the planned approach could not bring together.)
 */
const DOOR_HANDOVER_FT = 6
/**
 * After a goal (the owner, 2026-12-06: "after a goal they instantly skate away
 * for a line change"; and for the glove taps: "a shot of the player that scored
 * ... skating past bench taping gloves"). The scoring five gather on the
 * scorer, skate to the end of their own bench (paced so they get there
 * together whatever end they scored at), and go along it a stride off the
 * boards, the scorer first, gloves out to the men leaning over. Only then does
 * anyone change. Fixed lengths, so the broadcast can cut on them. It was 4 s on
 * the scorer and straight to the door.
 */
const GOAL_HUG_S = 3.6
const GOAL_GO_S = 4.6
const GOAL_TAPS_S = 3.4
/**
 * A goalie scored: the men on the ice go to him, wherever they are (at `v` ft/s), stand round him this far off (`ringFt`) and stay `stayS`; all of it between
 * `least` and `most` s. He comes out this far in front of his net to meet them.
 */
const GOALIE_SCORED = { v: 22, stayS: 5, least: 9.5, most: 12.5, ringFt: 6, outFt: 15 } as const
/**
 * He sets himself for the shot down the ice for `s`, the puck lying still for the last `still` of it, `behind` and `beside` it (ft); sooner with their first
 * man `rush` s away. He watches it go for `after` s more than he stands over any other puck. `free`: he does not try it with one of his own this near, or about to be (ft). `room`: his own men keep this far off him till the puck is down the ice, `alone` s after he lets it go (ft). `clearFt`: how far off the middle he plays it from behind his net. `lifts`: the share he gets in the air, for `air` s.
 */
const GOALIE_AIM = { s: 1.3, still: 0.45, after: 0.8, behind: 0.5, beside: 1.9, rush: 0.45, free: 6, room: 11, alone: 2.4, clearFt: 4.4, lifts: 0.75, air: 1.25 } as const
/** Half the bench's length either side of its middle (ft), and the middle (the benches are 30 ft, centred at x -/+26). */
const BENCH_HALF_FT = 13
const BENCH_MID_X = 26
const FACEOFF_MIN_WAIT = 1.5
const FACEOFF_MAX_WAIT = 12
/**
 * W3 S10 (VT7): how near his faceoff spot a man must stand to be set (ft). The
 * centre's spot is 3.1 ft off the dot (faceoff.ts), so 1.2 keeps the two of them
 * apart; everyone else 2, and he must also be outside the circle.
 */
const FACEOFF_SET_FT = { centre: 1.2, other: 2 }
/** Squaring up (2026-12-15): inside this of his spot (ft) he turns to his faceoff facing; set = within ~14 deg of it; the last inches onto the mark in the hold (ft/s). */
const FACEOFF_SQUARE_AT_FT = 8
const FACEOFF_SQUARE_COS = 0.97
const FACEOFF_SQUARE_FTS = 1.8
/** How long the two centres are locked up over the dot after the drop (s). */
const FACEOFF_LOCK_S = { clean: 0.35, tie: 0.55 }
/** W3 S10 (VT7): inside this of his faceoff spot (ft) a man shuffles onto it at this urgency (past the 0.85 glide deadband: he stops ON it). */
const FACEOFF_SHUFFLE = { ft: 4, urgency: 0.9 }
/** The faceoff circle's radius (ft, NHL rule 1.8); a man set outside it keeps half a foot clear (he settles a few tenths in the hold). */
const FACEOFF_CIRCLE_R = 15
/** Seconds between everyone being set and the drop (the linesman squares the centres up). */
const FACEOFF_HOLD: [number, number] = ACTION_FLOOR.faceoff.hold
/** Seconds a defender needs between two real stick checks. */
const POKE_RELOAD_S = ACTION_FLOOR.stick.poke.recover
/** Chance a carrier holds up at the line when a mate is still offside. */
const OFFSIDE_READ = 0.985
/**
 * EARLY_MATE (2026-12-25): a man coming at the line at speed (from `v0`, all of it at `v1` ft/s) cannot stop dead on it when a mate has gone in a
 * step too early (over the line less than `lateS` ago): he holds up `read` of the time, more with his vision (`readK`). He used to
 * hold up 98.5% of the time at any speed, and offsides were half the NHL's. A slow carrier, or a mate standing in there, is as before.
 */
export const EARLY_MATE = { on: true, v0: 12, v1: 20, lateS: 1.2, read: 0.05, readK: 0.25 }
/**
 * NO_TAG (2026-12-27): the puck is dumped or shot in with a man over the line ahead of it. He tags up; one who has just gone in early (EARLY_RUN)
 * now and then does not (`p`, less the better he reads the game, `readK`): he goes after the puck and the linesman blows it `s0` to
 * `s1` s later. Every man always tagged up.
 */
export const NO_TAG = { on: true, p: 0.65, readK: 0.6, s0: 0.5, s1: 1.2 }
/**
 * The blue line is 1 ft wide (centred on BLUE_X) and belongs to the zone the
 * puck is in (rule 83.1): the puck enters a zone, or leaves it, only when it
 * has COMPLETELY crossed the line - its centre half a line plus a puck radius
 * (0.125 ft) past the line's centre.
 */
const ZONE_EDGE_FT = 0.625
/** Seconds a carrier and a checker can lean on each other before one wins it. */
/** A skater who fumbles a touch gets another try this much later. */
const RETRY_S = 0.3
/**
 * W3 S6, the physical rebound (resolveShot): the share of non-frozen saves off
 * the chest and the blocker (the rest off a pad), and how far (degrees) each
 * angles the puck off square toward the boards - a pad by `padDeg` plus
 * `padCtrlDeg` × rebound control, the blocker `blockerDeg`; `sd` the spread.
 * Directions are ours (standard goaltending: pads kick to the corners, the
 * blocker steers wide, a chest save drops in front); sized so the rebound-shot
 * share stays in the NHL band (matchTargets shots.reboundShareProxy).
 */
/**
 * W3 S6, the goalie's read of a pass across his slot (stepGoalie): a pass of
 * theirs whose predicted path enters the slot (within `slotFt` of his net and
 * `slotHalfW` of the middle) inside `withinS` s; he tracks the predicted puck
 * `leadS + leadReadS × read` s ahead (no further than `beyondS` past where it
 * enters the slot), instead of a lagged read of where it is. `toMan` (GOALIE_SPOT): a pass to a man he can see is read
 * to where it reaches HIM, whatever its path, `manLeadS + manReadS x read` s ahead, within `manFt` of the net;
 * with the pass still on the blade he has already leaned `windK x read` of the way.
 */
export const GOALIE_READ = { withinS: 1.0, slotFt: 34, slotHalfW: 16, leadS: 0.1, leadReadS: 0.3, beyondS: 0.35, toMan: 1, manS: 1.4, manLeadS: 0.55, manReadS: 0.5, manFt: 75, windK: 0.45 }
export const REBOUND = { chest: 0.15, blocker: 0.25, padDeg: 6, padCtrlDeg: 30, blockerDeg: 32, sd: 14, chestSd: 18, maxDeg: 40 }
/**
 * FORECHECK_ONCE (29 December): two men in hard against an ordinary D made every cycle chance of the night up to 25% better (docs/COUNTERS.md,
 * forecheckPunishesD), on top of the pucks those two men win on the ice here: the same lever twice, and more goals against every club. On: the
 * watched game keeps the rule for the loose-puck chances the forecheck makes, and drops its share of the cycle. The quick sim, where no
 * forecheck is played, keeps both.
 */
export const FORECHECK_ONCE = { on: true }
/**
 * ALONE (29 December): a man in alone scored on 7% of his breakaways, hardly more than on any shot, so being caught up ice cost nothing. Having
 * skated it `holdS` s or more, inside `ft`, with none of theirs nearer the net than he is, he scores up to x`k`: all of it with nobody within
 * `roomFt`, a quarter of it with a man on his back. On top of his finish and the goalie's night, like every shot. Aim: 20 to 25% of the tries of a
 * man really alone (a cautious value, no source: neither the season files nor the 204 games mark breakaways or penalty shots).
 */
export const ALONE = { on: true, k: 3.2, ft: 35, backFt: 2, roomFt: 6, holdS: 0.6 }
/**
 * SECOND_SHOTS (docs/SHOT-REALISM.md, 2026-12-24): a team got 5.2 more attempts within 3 s of a save and 3.5 within 4.5 s of a
 * block (NHL 3.0 and 1.9): the rebound lay in front and their man was first to half of them. What changed is the play:
 * - `padDeg` / `padCtrlDeg` / `maxDeg`: a pad save is steered to the corner, further with better rebound control (REBOUND's own 6 / 30 / 40
 *   sent it back out at the shooter).
 * - `freeze*`: the goalie smothers it when somebody is there to jam at it (an attacker within `freezeFt` of the net) and plays it on
 *   when nobody is (x`freezeAlone`), where he used to hold on LESS the more bodies there were: 22 freezes a game, NHL 17.
 * - `cover`: his chance, each substep, to cover a puck lying at his pads.
 * - `tie*`: for `tieS` after a save or a block, within `tieNetFt` of the net, a man with a defender within `tieFt` has his stick tied up
 *   with a chance `tieP` each time he goes for it, and is out of it for `tieHoldS`: the box-out in front.
 * - `block*`: a blocked shot comes off the shins at an angle, wide of the man who shot it (it came straight back at him).
 */
export const SECOND_SHOTS = { on: true, padDeg: 12, padCtrlDeg: 45, maxDeg: 50, freezeBase: 0.175, freezeRc: 0.16, freezeFt: 16, freezeAlone: 0.55, cover: 0.07, tieS: 2.5, tieNetFt: 32, tieFt: 5, tieP: 0.5, tieHoldS: 0.7, blockDegLo: 25, blockDegHi: 85, blockLo: 12, blockHi: 30 }
/** A bench door nearer than this to a fight stays shut until the two are led off (ft; the others' ring starts at 20). */
const BOUT_ROOM_FT = 20
/** Two men who have hold of each other in a fight are never further apart than this (ft). */
const BOUT_HOLD_FT = 5.4
/** The goalie's chest never turns further than this off straight up the ice (cos of 65 degrees): the puck behind the net is a look over the shoulder. */
const GOALIE_TURN_COS = Math.cos((65 * Math.PI) / 180)
/** Loose-puck pickup: base chance, relative speed (ft/s) that is still easy, how fast it gets hard. */
export const LOOSE_PICK = { base: 0.85, easyRel: 22, relScale: 70 }

/**
 * The goalie as a body that plays the angle (2026-12-07, owner: "they look like
 * they actually beat the goal tender... the goalie couldnt get across in time").
 * A shot on target is weighed by how much of the mouth the goalie's body leaves
 * open FROM THE PUCK (netOpen), over what he would leave from his set spot:
 * `openK` x that extra opening multiplies the chance (a yawning net is worth
 * 1 + openK times the same shot at a set goalie), `moveK` more for a goalie in
 * lateral motion (he cannot set his feet: holes), `downK` on a rebound while he
 * is still in his save. `halfW` ft is what his body covers either side of his
 * middle. `movingGap`: the extra opening past which a goal is "he had not got
 * across". `vBase/vSpan/accBase/accSpan`: how fast he pushes across (stepGoalie).
 * `on: false` is the pre-2026-12-07 arithmetic (out of position by
 * distance, one-timer bonus) with the same labels, for before / after.
 * `finishK` rescales the whole so goals a game stay in the calibration band.
 */
/**
 * A contested shot in tight (2026-12-13; owner: "a player slowly skating close to the net then a goal"). Of the
 * goals scored from inside 20 ft, half came off a man going under 8 ft/s over the last 1.5 s - most with a checker
 * right on him (the goal-side checker's drag is what slowed him) - and his shot was scored as if he were alone:
 * those slow carry-ins scored 21%. A shot from inside `inFt` with an opponent within `onFt` of the shooter loses
 * up to `k` of its finish (all of it at `fullFt`): his stick is checked, he is hurried and off balance. And the
 * man on a carrier within `creaseFt` of the net is not held at the crease edge (he stood 7 ft off at the release).
 */
export const SHOT_CONTEST = { on: true, inFt: 25, onFt: 6, fullFt: 3, k: 0.6, creaseFt: 14 }
// 2026-12-13: accBase 36 -> 26, accSpan 16 -> 12, moveK 0.3 -> 0.6 (a pass across the slot beats his push: one-timers off it scored 10.9% -> 13.8%, he is 1.2 -> 1.4 ft off his spot at the release; with SHOT_CONTEST it holds goals in band).
export const GOALIE_PLAY = { on: true, halfW: 1.9, openK: 4, moveK: 0.6, downK: 1.15, movingGap: 0.12, movingFtS: 5, finishK: 0.74, vBase: 13, vSpan: 5, accBase: 36, accSpan: 12, tightFt: 10, depthTight: 1.9, depthBase: 2.9, depthPerFt: 0.1, depthMax: 5.2, dekeFinishFt: 4.5, dekeK: 1.8 }

/**
 * Line changes on the fly (2026-12-07, owner: "no breakaways from the whole
 * team just deciding to change"). A change was all five men turning for the
 * door on the same tick, with the puck anywhere outside their own zone. Now it
 * goes in ones and twos: at most `maxAtOnce` men are on their way off at a
 * time, the forwards nearest the door first, a defenceman only once a forward
 * is over the boards and never while his partner is going (or within `dGapS`
 * of his partner's replacement coming on). A man is released only while it is
 * safe - the puck in their end, or ours with control up the ice (`dAdv`: how
 * far up for a defenceman) and nobody of theirs behind our defence. When they
 * take the puck outside their own end, a man still more than `abandonFt` from
 * the door turns back and plays; he goes again when it is safe. Past
 * `overdueS` over the shift target the wait is dropped (never in their own
 * zone). `on: false` is the five-at-once change.
 */
/**
 * Speed changes (2026-12-13, owner: "skaters burst from glide to top speed - the stretch pass, the D jumping into the
 * rush, the backchecker diving for a stick-lift - and recover"). For `windowS` after a change of possession, a skater
 * whose target is `minFt`+ away up the ice (the side that won it) or back toward his own net (the side that lost it)
 * is sent at `speedK` of his top with full urgency. The energy model is the recovery.
 */
// Was OFF (Match logic 2): no change in speed - the physics tapered thrust to nothing near top speed. ON again with the
// sprint in physics.ts (SPRINT, Match logic 3), `minFt` 30 -> 40 (the 20+ mph bursts stay inside the scorecard band).
export const BURST = { on: true, windowS: 2.5, minFt: 40, speedK: 1 }
/**
 * Near misses as the stream says them (2026-12-13, owner): a save where the goalie covered `acrossFt`+ across the
 * shot (its flight, plus `slideS` of the push he was in at the release) carries `across` (he slid across for it); a
 * block `diveFt`+ out from the shooter by a man moving `diveV`+ ft/s carries `dive` (he went down into the lane); a stick check from behind on a man with nobody else goal-side carries `fromBehind` (the
 * breakaway stick-lift); a shot off the iron says `iron: 'post' | 'crossbar'` (`barShare` of them the bar).
 */
export const NEAR_MISS = { acrossFt: 3, slideS: 0.4, diveFt: 10, diveV: 9, barShare: 0.3 }
/**
 * Momentum swings (2026-12-13, owner): after a goal (`goalS`), a big hit (a knockdown or force over `hitForce`: `hitS`)
 * or `pinnedS` live seconds of keeping the other side in its own end (`pinS`), a side SURGES (brain.ts SURGE): its man on the puck
 * presses `pressure` harder and its defence may pinch `pinchFt` deeper (brain.ts reads Side.surge). One side at a
 * time; the frame says which (`FrameEvent.surge`) for the renderer.
 */
export const MOMENTUM_PUSH = { on: true, goalS: 35, hitS: 20, hitForce: 22, pinnedS: 35, pinS: 25 }
/**
 * After the whistle (2026-12-13, owner): a goalie freeze with men of both sides within `creaseFt` of the net turns
 * into a shove-and-jostle - `scrumShare` x (bodies - 1, at most 2) of the time, up to four men tied up for
 * `scrumMinS`-`scrumMaxS` s of dead time (`StoppageEvent.scrum`); a man sent off has a word with the referee
 * `jawShare` x (0.5 + temper) of the time, for `jawMinS`-`jawMaxS` s by temper (`StoppageEvent.jaw`). Hashed draws.
 * `hold` (2026-12-14): the men in it stay together (scrum.ts) - paired at arm's length, drifting, held on the ice
 * until it breaks up; off, they were skating to the next dot from the whistle and 15 ft apart inside 2 s.
 */
export const AFTER_WHISTLE = { on: true, creaseFt: 12, scrumShare: 0.3, scrumMinS: 1.5, scrumMaxS: 3.5, jawShare: 0.35, jawMinS: 1.5, jawMaxS: 4, hold: true }
export const CHANGE_PLAY = { on: true, maxAtOnce: 2, dGapS: 2.5, dAdv: 5, abandonFt: 16, overdueS: 22, overdueTheirs: true }
/**
 * Bodies in front of the net (2026-12-07, owner: "tie ups / scuffles in front
 * of the net... the 'float around' weirdness"). The box-out was a 0.5 s tag and
 * a shove: the loser was thrown off his spot at 5 ft/s and both skated on, so a
 * pair in front read as two men drifting past each other. Now the pair is TIED
 * UP for `holdS`: both plant (no faster than `walkV` ft/s), the defender on the
 * goal side of his man `gapFt` away with his stick on him, the forward facing
 * the puck with his stick on the ice; the one who loses the shove is walked
 * `giveFt` off the spot over the hold, not thrown. It ends early if the puck
 * leaves their end or either man gets the puck. And nobody in front of a net
 * travels sideways (across his own facing) faster than `sideV` ft/s for long:
 * the excess bleeds off in `sideTau` s. `on: false` is the shove.
 */
export const NET_FRONT = { on: true, holdS: 1.3, walkV: 3.5, gapFt: 2.7, giveFt: 2.2, sideV: 6, sideTau: 0.12 }

/**
 * How much of the goal mouth a body `halfW` ft wide at (gx, gy) leaves open,
 * seen from `from`: the open angle on the low-y and the high-y side of him and
 * the mouth's whole angle (rad), and the goal-line y the middle of each opening
 * points at. A goalie the puck is already past covers nothing.
 */
export function netOpen(from: XY, a: number, gx: number, gy: number, halfW: number): { lo: number; hi: number; total: number; yLo: number; yHi: number } {
  const netX = a * GOAL_X
  const fwd = Math.max((netX - from.x) * a, 0.3)
  const thLo = Math.atan2(-NET_HALF_W - from.y, fwd)
  const thHi = Math.atan2(NET_HALF_W - from.y, fwd)
  const total = Math.max(thHi - thLo, 1e-4)
  const gf = (gx - from.x) * a
  let lo: number
  let hi: number
  if (gf <= 0.2) {
    // the puck is level with him or past him: only the side he is on is his
    lo = gy < from.y ? 0 : total * 0.9
    hi = gy < from.y ? total * 0.9 : 0
  } else {
    const dG = Math.hypot(gf, gy - from.y)
    const thG = Math.atan2(gy - from.y, gf)
    const al = dG <= halfW ? Math.PI / 2 : Math.asin(halfW / dG)
    lo = clamp(thG - al - thLo, 0, total)
    hi = clamp(thHi - (thG + al), 0, total)
  }
  const yAt = (th: number): number => from.y + Math.tan(th) * fwd
  return { lo, hi, total, yLo: yAt(thLo + lo * 0.5), yHi: yAt(thHi - hi * 0.5) }
}

/**
 * Can a shot from `from` (ft) reach the mouth of the net `a` attacks? (W3 S3,
 * the goal-geometry invariant.) The mouth is the 6 ft between the posts on the
 * goal line; a puck goes in only by crossing it from IN FRONT. `behind`: on or
 * behind the goal line - no shot at all. `onNet`: in front, and the near post's
 * inside edge is within SHOT_GEOM.maxAngleDeg of straight on (the goal line
 * extended is not a shooting lane).
 */
export const SHOT_GEOM = { behindFt: 0.5, maxAngleDeg: 78 }
export function shotGeometry(from: XY, a: number): { behind: boolean; onNet: boolean; angleDeg: number } {
  const adv = from.x * a
  const behind = adv > GOAL_X - SHOT_GEOM.behindFt
  const dx = GOAL_X - adv
  const edge = Math.max(0, Math.abs(from.y) - (NET_HALF_W - 0.4))
  const angleDeg = behind ? 90 : (Math.atan2(edge, Math.max(dx, 1e-6)) * 180) / Math.PI
  return { behind, onNet: !behind && angleDeg < SHOT_GEOM.maxAngleDeg, angleDeg }
}

/**
 * Where a goal ends up: the puck crosses the goal line at (a·GOAL_X, yEntry),
 * inside the posts, travelling on the straight line from the release, and
 * stops a little past it, inside the side netting. (It used to aim at a point
 * 1.5 ft behind the line at a random height, so from a sharp angle the drawn
 * puck crossed the line outside the post.)
 */
export function goalPath(from: XY, a: number, yEntry: number): XY {
  const ex = a * GOAL_X
  const dx = ex - from.x
  const dy = yEntry - from.y
  const L = Math.max(Math.hypot(dx, dy), 1e-6)
  const ux = dx / L
  const uy = dy / L
  let k = 1.5 / Math.max(Math.abs(ux), 1e-6)
  const room = NET_HALF_W - 0.1 - Math.abs(yEntry)
  if (Math.abs(uy) > 1e-6 && Math.sign(uy) === Math.sign(yEntry || uy)) k = Math.min(k, Math.max(0, room) / Math.abs(uy))
  return { x: ex + ux * k, y: yEntry + uy * k }
}

interface Flight {
  kind: 'pass' | 'shot' | 'dump' | 'loose'
  side: Side | null
  from: Body | null
  passEv?: PassEvent | undefined
  to?: Body | undefined
  /** Release x in the shooting side's frame (icing needs it). */
  releaseAdv: number
  /** Nobody has touched it since release (icing). */
  untouched: boolean
  shot?: ShotPlan | undefined
  /** Skaters who already had their one try at this puck while it was near them. */
  /** Last clock time each skater tried to play this puck (one try per ~0.3 s). */
  tried: Map<Body, number>
}

interface ShotPlan {
  outcome: 'block' | 'miss' | 'save' | 'goal'
  shooter: Body
  side: Side
  blocker?: Body | undefined
  /** Where the outcome happens and after how many feet of travel. */
  at: XY
  travel: number
  travelled: number
  /** A goalie's shot the length of the ice: in the air this long (s), then along the ice. */
  lob?: number
  from: XY
  xg: number
  rebound: boolean
  /** W3 S6: a miss off the post / over the net / wide (as the missedShot event says). */
  miss?: 'post' | 'high' | 'wide' | undefined
  /** Release speed, ft/s (W3 S6: the rebound comes off the pads from it). */
  speed?: number
  /** W3 S9: a tip - the stick it is redirected off, and after how many feet of travel. */
  via?: XY | undefined
  viaAt?: number
  /** How the goalie was beaten (a goal), for the goal event. */
  beat?: GoalBeat | undefined
  /** A save: where on the goalie's line the puck meets him (he pushes to it while it flies). */
  saveAt?: XY | undefined
  /** The goalie at the release (near misses: how far he slid across to make the save). */
  gAt0?: XY | undefined
  /** ...and his speed across the shot line then (ft/s): a goalie already sliding when it left. */
  gLat0?: number
  /** WORK-QUEUE W (shotSpot.ts): the spot on the net, the height (ft) it reaches the goalie / goal line / blocker / glass at, and the save it makes. */
  spot?: ShotSpot | undefined
  aimZ?: number | undefined
  saveWith?: SaveWith | undefined
}

/** WORK-QUEUE W: a tipped puck is redirected off a stick this high (ft). */
const TIP_Z = 0.4

interface DelayedPenalty {
  offender: Body
  side: Side
  infraction: string
  drawnBy: Body | null
  /** He was tripped: when, where, how fast (PenaltyEvent.fell). */
  fell?: { playT: number; pos: XY; vel: XY }
  /** The foul itself (PenaltyEvent.fouled). */
  fouled?: { playT: number; pos: XY; vel: XY }
}

/** What carries over from period to period of one agent game (W3 S3). */
export interface AgentGame {
  /** Playback second at which this period starts (the stream's playT base). */
  playBase: number
  /** Stop points so far (whistles and goals), the index of the next. */
  stops: number
  /** What each bench was last told to do about the score (EASE_OFF; absent = his own plan). */
  scorePlans?: Map<TeamSim, ScorePlan>
  /** The bench's changes (src/engine/shared/matchChanges.ts), applied at their stop points. */
  changes?: readonly MatchChange[] | undefined
  /** Rivalry heat, live (shared/heat.ts): fed every event this engine emits, read by the hits, the code and the scrums. */
  heat?: HeatTracker
}

export function agentPeriod(ctx: Ctx, home: TeamSim, away: TeamSim, spec: PeriodSpec, tm: AgentTelemetry | null, game: AgentGame = { playBase: 0, stops: 0 }): PeriodOutcome {
  const { rng } = ctx
  const { period, lengthSeconds, suddenDeath, absBase, baseSkaters } = spec
  home.defendsPositive = period % 2 === 0
  away.defendsPositive = !home.defendsPositive
  // The rating level of tonight's two rosters (outcomes read ratings relative to it).
  {
    const dressed = [home, away].flatMap((t) => [...t.team.lines.forwards.flat(), ...t.team.lines.defensePairs.flat()].map((id) => t.resolve(id)))
    LEVEL.offset = levelOffset(dressed)
    LEVEL.def = levelDefOffset(dressed)
    const mean = (xs: number[]): number => xs.reduce((q, v) => q + v, 0) / Math.max(1, xs.length)
    SKATE_LEVEL.skating = mean(dressed.map((p) => p.composites.skating))
    SKATE_LEVEL.acceleration = mean(dressed.map((p) => p.ratings.physical.acceleration))
    SKATE_LEVEL.agility = mean(dressed.map((p) => p.ratings.physical.agility))
    LANE_READ.level = mean(dressed.map(laneRead))
    const bodies0 = dressed.map((p) => makeBody(p, 0, 0, 1))
    const goalies0 = [home, away].map((t) => makeBody(t.resolve(t.team.lines.goalies[0]), 0, 0, 1))
    DEKE_LEVEL.atk = mean(bodies0.filter((b) => b.player.position !== 'D').map(dekeSkill))
    DEKE_LEVEL.def = mean(bodies0.map(dekeDefRead))
    DEKE_LEVEL.goalie = mean(goalies0.map(dekeGoalieRead))
  }

  const bodies = new Map<PlayerId, Body>()
  const bodyFor = (r: RSkater): Body => {
    let b = bodies.get(r.player.id)
    if (!b) {
      b = makeBody(r.player, r.pos.x * HALF_X, r.pos.y * HALF_Y, 0)
      b.vx = r.vel.x
      b.vy = r.vel.y
      bodies.set(r.player.id, b)
    }
    return b
  }

  const gateOf = (s: Side): XY => ({ x: (s.sim === home ? -1 : 1) * BENCH_GATE.x, y: BENCH_GATE.y })
  // docs/COUNTERS.md: tonight's system matchup (a one-game plan the coach agreed to overrides his system).
  const edges = matchupEdges(home.team, away.team, home.resolve)
  const onceOnly = (m: OriginMult, hits: CounterHit[]): OriginMult =>
    !FORECHECK_ONCE.on ? m : foldHits(hits.map((h) => (h.id === 'forecheckPunishesD' ? { ...h, origins: { ...h.origins, cycle: 1 } } : h)))
  const otherId = (sim: TeamSim): string => (sim === home ? away : home).team.id as string
  const mkSide = (sim: TeamSim): Side => ({
    sim,
    a: sim.attackSign(),
    skaters: [],
    slots: [],
    goalie: null as unknown as Body,
    tactics: sim.team.tactics,
    playbook: playbookFor(systemTonight(sim.team, otherId(sim)), sim.team.tactics),
    eased: 0,
    counter: (() => { const m = sim === home ? onceOnly(edges.home, edges.homeHits) : onceOnly(edges.away, edges.awayHits); return isNeutral(m) ? null : m })(),
    roles: new Map(),
    presser: null,
    plans: new Map(),
    team: newTeamPlan(),
    leaving: new Set(),
    entryAt: -99,
    shorthanded: false,
    powerPlay: false,
    pulled: false,
    ot: baseSkaters === 3
  })
  const H = mkSide(home)
  const A = mkSide(away)
  const sides: [Side, Side] = [H, A]
  // Momentum (MOMENTUM_PUSH): the surging side and until when (live seconds), and how long the puck has been in one end.
  const surgeUntil = new Map<Side, number>()
  let pinnedIn: { side: Side; since: number } | null = null
  const startSurge = (s: Side | null | undefined, secs: number, why: string): void => {
    if (!MOMENTUM_PUSH.on || !s) return
    surgeUntil.delete(oppOf(s))
    oppOf(s).surge = false
    surgeUntil.set(s, Math.max(surgeUntil.get(s) ?? 0, now + secs))
    s.surge = true
    if (tm) tm.dbg['surge:' + why] = (tm.dbg['surge:' + why] ?? 0) + 1
  }
  const oppOf = (s: Side): Side => (s === H ? A : H)

  const puck: Puck = { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, carrier: null }
  const w: World = {
    t: 0,
    rng,
    puck,
    carrier: null,
    control: null,
    lastTouch: null,
    sides,
    passTo: null,
    flightSide: null,
    oneTimerFor: null,
    lastHad: new Map(),
    delayedOffside: null,
    possSince: 0,
    possStartAdv: 0,
    carrierSince: 0,
    nearSince: -1,
    closedSince: -1,
    closedBy: null,
    nearBy: null,
    progress: 0,
    fedBy: null,
    onRead: tm?.read ? (r) => tm.read!({ ...r, t: Math.round((game.playBase + r.t) * 100) / 100 }) : undefined
  }
  let flight = null as Flight | null
  // Two clocks (W3 S3, owner-approved): `now` is sim time within the period
  // and runs through everything (physics, acts, the line-up, the change, the
  // celebration); `clock` is the period clock, which stops at the whistle and
  // starts at the drop, as the NHL's does. The period is 20 minutes of CLOCK.
  // Events carry t = clock and playT = the playback second (game.playBase + now).
  let now = 0
  let clock = 0
  let ended = false
  let deadAt: XY | null = null
  let foSetAt = null as number | null
  /** W3 S10: when the lineup's last change was done (the linesman's patience runs from here). */
  let linedAt = null as number | null
  let foHold = 0
  /** The last time a side had the puck on a stick (blueLines: who let it over the line). */
  let lastHeld = null as { side: Side; t: number } | null
  let pending: { dot: XY; zone: 'offensive' | 'defensive' | 'neutral'; since: number; zoneFor: Side | null } | null = null
  let celebration = null as { scorer: Body; side: Side; flyAt: number; tapAt: number; until: number } | null
  let delayed: DelayedPenalty | null = null
  /** When the arm went up (-1 = no call coming). */
  let delayFrom = -1
  const touches: { b: Body; side: Side; t: number }[] = []
  let poke: { by: Body; from: Body; side: Side; t: number; how: 'stick' | 'body' | 'forced' } | null = null
  let fumble: { by: Body; side: Side; t: number } | null = null
  let lastSaveAt = -99
  let lastBlockAt = -99
  let boardPinSince = -1
  const lastShift = new Map<Side, number>([[H, 0], [A, 0]])
  const lastClock = new Map<Side, number>([[H, 0], [A, 0]])
  const cmds = new Map<Body, MoveCmd>()
  const smooth = new Map<Body, { x: number; y: number }>()
  const shaping = new Map<Body, { ox: number; oy: number; sf: number }>()
  // Blue lines (NHL rule 83). Per side: the puck is in that side's attacking
  // zone. It enters when it crosses the line and stays in until it COMPLETELY
  // leaves (over the line's far edge), so a puck riding the line is not a new
  // entry every substep. Re-read from the puck after every whistle.
  const overAt = new Map<Body, number>()
  /** NO_TAG: when the linesman blows the delayed offside. */
  let noTagAt = Infinity
  const zoneIn = new Map<Side, boolean>()
  let zoneKnown = false
  // The side that last PROPELLED the puck: a carrier, passer or shooter, and
  // also a blocker, a goalie's rebound, a poke or a tie-up. An entry the
  // defenders put in their own zone puts nobody offside, whatever moved it.
  let propelledBy: Side | null = null
  /** When the last pass / dump left a stick (W3 S6: the passer's own skates do not stop it). */
  let releasedAt = -99
  /** W3 S6: the last body a free puck bounced off since the last frame (FrameEvent.puckTouch). */
  let bodyTouch: Body | null = null
  /** W3 S6: the open loose-puck race and the man the predicted path said would win it. */
  let race: { b: Body; side: Side | null } | null = null
  // The carrier took the puck while he was already over the line (see gainControl).
  let aheadAtGain: Body | null = null
  const hitIntent = new Map<Body, HitIntent>()
  let codeDue: { answerer: Body; hitter: Body; victim: Body; penalty: string | null; side: Side } | null = null
  // A fight at this stoppage (fight.ts): due at the whistle, then the bout holds the drop until both are led off.
  let boutDue: { h: Body; a: Body; cause: 'code' | 'boilover'; rng: Rng; hit?: { by: Body; on: Body; penalty: string | null } } | null = null
  let bout: { plan: FightPlan; start: number; ang: number; spot: { x: number; y: number }; h: Body; a: Body } | null = null
  let battle: { start: number; x: number; y: number; kind: 'boards' | 'netFront' | 'loosePuck'; players: Set<Body>; last: number } | null = null
  let gotAt = 0
  /**
   * A reception in progress: the stick has the puck (control is decided) but
   * the puck is still travelling the last feet onto the blade. It glides there
   * (a few hundredths of a second) and the frames name the new carrier only
   * once it has arrived — a carrier change always follows the puck.
   */
  let recv = null as Body | null
  let gotHow = 'faceoff'
  let flightKindAtGain = 'faceoff'
  let gotPos: XY = { x: 0, y: 0 }
  let turnSnap = ""
  let tieUp = null as { c: Body; o: Body; since: number } | null
  /** A move on a defender that failed: whose, and when (OPEN_DEKE.lostS). */
  let dekeLost: { side: Side; t: number } | null = null
  let deke = null as { c: Body; on: Body; goalie: boolean; move: DekeKind; success: boolean; until: number; dir: number } | null
  let windup = null as { c: Body; at: number; from: number; x: number; y: number } | null
  /** Telemetry (danger.measure): where each shot was decided, and where and how the set ended. */
  const setEnd = (end: 'shot' | 'off' | 'pulled' | 'lost'): void => {
    if (!tm || !windup) return
    const q = windup.c
    const g = windup.x >= 0 ? 1 : -1
    tm.sets.push({ t: w.t, end, dx: GOAL_X - windup.x * g, dy: windup.y, rx: GOAL_X - q.x * g, ry: q.y, wait: w.t - windup.from })
  }
  // W3 S2 (constraints.ts): a pass released after its floor - the puck stays on
  // the passer's blade (the sweep) until `due`, then leaves at the pass event.
  let passWind = null as { c: Body; s: Side; kind: 'pass' | 'dump'; pk: PassKind; at: XY; speed: number; lift: number; to?: Body | undefined; oneTimer: boolean; from: number; due: number } | null
  // What each man is committed to (an ActName from constraints.ts) and since
  // when: he starts nothing new until it runs out; written on every frame.
  const acts = new Map<Body, { act: ActName; from: number; until: number }>()
  /** W3 S4: when each net-front defender last shoved for the spot (boxOuts). */
  const boxAt = new Map<Body, number>()
  /** NET_FRONT: the pairs tied up in front of a net (defender, forward, who wins, until when, the forward's spot and the way the loser goes). */
  const netPairs: { d: Body; f: Body; side: Side; dWins: boolean; until: number; fx: number; fy: number; ux: number; uy: number }[] = []
  const setAct = (b: Body, act: ActName, dur: number): void => {
    acts.set(b, { act, from: now, until: now + Math.max(0, dur) })
    b.down = act === 'down'
  }
  const actOf = (b: Body): { act: ActName; from: number; until: number } | null => {
    const a = acts.get(b)
    if (!a) return null
    if (now < a.until - 1e-9) return a
    acts.delete(b)
    return null
  }
  /** Committed to an action that leaves no hands for the puck or a new job (follow-through, a check, a lunge, on the ice...). */
  /** FACE_PLAY: how far (rad) a pass to `at` is beyond what he can play from his facing (forehand / backhand side limits); 0 = playable. */
  const passOff = (c: Body, at: XY): number => {
    const tx = at.x - c.x
    const ty = at.y - c.y
    const L = Math.max(Math.hypot(tx, ty), 0.1)
    const off = Math.acos(clamp((c.hx * tx + c.hy * ty) / L, -1, 1))
    const leftSide = c.hy * tx - c.hx * ty > 0
    const fore = (c.player.handedness === 'R') !== leftSide
    return Math.max(0, off - (fore ? FACE_PLAY.foreRad : FACE_PLAY.backRad))
  }
  /** FACE_PLAY hard rule for shots (owner: "should never be able to shoot if they're facing backwards"): is his body open to
   * the net - chest within 90 deg of the line to it, or within `shotBackRad` with the net on his backhand side. */
  const openToNet = (c: Body, s: Side): boolean => openAt(c, s, 0) && (!FACE_PLAY.spin || openAt(c, s, FACE_PLAY.spinS))
  /** ... and still is `ahead` s on at the rate he is turning (`FACE_PLAY.spin`): a man spinning through the net's line does not shoot in passing. */
  const openAt = (c: Body, s: Side, ahead: number): boolean => {
    const tx = s.a * GOAL_X - c.x
    const ty = -c.y
    const L = Math.max(Math.hypot(tx, ty), 0.1)
    const h = Math.atan2(c.hy, c.hx) + c.w * ahead
    const hx = Math.cos(h)
    const hy = Math.sin(h)
    const off = Math.acos(clamp((hx * tx + hy * ty) / L, -1, 1))
    if (off <= Math.PI / 2) return true
    const leftSide = hy * tx - hx * ty > 0
    const fore = (c.player.handedness === 'R') !== leftSide
    return !fore && off <= FACE_PLAY.shotBackRad
  }
  const handsFull = (b: Body): boolean => {
    const a = actOf(b)
    return a !== null && a.act !== 'windup' && a.act !== 'pass' && a.act !== 'receive' && a.act !== 'deke' && a.act !== 'set' && a.act !== 'save' && a.act !== 'boxOut'
  }
  let bite = null as { side: Side; dy: number; until: number } | null
  let prevPoss: { side: Side; since: number; adv: number } | null = null

  const pokeReady = new Map<Body, number>()
  /** Game flow: until when a carrier who spun off a tie-up cannot be tied up again. */
  const tieFreeUntil = new Map<Body, number>()
  const tries = (...bs: Body[]): Map<Body, number> => new Map(bs.map((b) => [b, now] as [Body, number]))
  // Rivalry heat, live: one tracker a game (it carries across periods), seeded
  // with the heat the clubs bring in (Ctx.heat) and fed every event we emit.
  const heatT = (game.heat ??= (() => {
    const sideOfId = new Map<string, 'home' | 'away'>()
    for (const id of home.team.roster) sideOfId.set(id as string, 'home')
    for (const id of away.team.roster) sideOfId.set(id as string, 'away')
    return new HeatTracker({ sideOf: (pid) => sideOfId.get(pid) ?? null, carried: { team: ctx.heat ?? 0, pairs: [] } })
  })())
  const pairHeat = (a: Body, b: Body): number => heatT.pair(a.player.id as string, b.player.id as string)
  const ev = (e: GameEvent): void => {
    if (e.playT === undefined) e.playT = P() // in place: some events are completed after the push (a pass's releaseS)
    ctx.stream.push(e)
    heatT.observe(e, e.playT)
  }
  const T = (): number => Math.round(clock * 100) / 100
  /** EASE_OFF: both coaches read the scoreboard at the whistle and set tonight's plan by it. */
  const gameShare = (): number => (period - 1 + clock / lengthSeconds) / 3
  const playTheScore = (at: StopPoint): void => {
    if (!EASE_OFF.on) return
    for (const s of [H, A]) {
      const lead = s.sim.goals - oppOf(s).sim.goals
      const told = scorePlan(lead, gameShare())
      const plans = (game.scorePlans ??= new Map())
      if (told !== (plans.get(s.sim) ?? 'own')) {
        plans.set(s.sim, told)
        ev({ t: T(), period, type: 'tacticChange', team: s.sim.team.id, what: 'score', plan: told, side: s === H ? 'home' : 'away', at })
      }
      const k = easeOff(lead, gameShare())
      if (k === 0 && s.eased === 0) continue
      const own = s.sim.team.tactics
      const plan = planAt(own, playbookFor(systemTonight(s.sim.team, oppOf(s).sim.team.id as string), own), k)
      s.tactics = plan.tactics
      s.playbook = plan.playbook
      s.eased = k
    }
  }
  /** The bench by the score: the shared rule, and the leader's top line rested sooner. */
  const tiltOf = (s: Side): number => {
    const lead = s.sim.goals - oppOf(s).sim.goals
    const base = benchTilt(lead, gameShare())
    return lead >= 3 ? Math.min(base, -EASE_OFF.bench * easeOff(lead, gameShare())) : base
  }
  /**
   * A stop point (W3 S3, src/engine/shared/matchChanges.ts): the bench's
   * changes due here take effect now, and only here — never in live play.
   * Returns the sides whose lines changed (they change at this whistle).
   * A list with nothing due draws no dice: the replay is the same stream.
   */
  const applyChanges = (at: StopPoint): Set<Side> => {
    const relined = new Set<Side>()
    for (const c of changesAt(game.changes, at)) {
      const s = c.team === 'home' ? H : A
      const sim = s.sim as unknown as { team: Team }
      if (c.what === 'tactics') {
        const fields = changedFields(sim.team.tactics, c.tactics)
        if (fields.length === 0) continue
        sim.team = budgetTactics({ ...sim.team, tactics: { ...sim.team.tactics, ...c.tactics } })
        s.tactics = sim.team.tactics
        s.playbook = playbookFor(systemTonight(sim.team, (s === H ? A : H).sim.team.id as string), sim.team.tactics)
        ev({ t: T(), period, type: 'tacticChange', team: sim.team.id, what: 'tactics', fields, at })
      } else {
        sim.team = { ...sim.team, lines: c.lines }
        relined.add(s)
        ev({ t: T(), period, type: 'tacticChange', team: sim.team.id, what: 'lines', at })
      }
    }
    playTheScore(at)
    return relined
  }
  /** A whistle (or a goal): the game's next stop point. */
  const atStop = (): Set<Side> => applyChanges({ kind: 'stop', index: game.stops++ })
  /** The playback second of `now` (absolute, from the opening faceoff). */
  const P = (): number => Math.round((game.playBase + now) * 100) / 100

  // -------------------------------------------------------------------------
  // Deployment / strength / line changes
  // -------------------------------------------------------------------------
  const goalieAtBench = new Set<TeamSim>()
  /** The man who relieved a shelled starter, on his way from the bench to the net: the draw waits for him. */
  const goalieComing = new Set<TeamSim>()
  /** When the starter of each side was told he is done for the night. */
  const hookedAt = new Map<TeamSim, number>()
  /** goalieSpot.ts: the spot each goalie has pushed to and holds. */
  /** Out of his net to play a puck (goaliePuck.ts). */
  const goalieOut = new Map<TeamSim, Out>()
  /** The loose puck he has already made up his mind about. */
  const goalieSaw = new Map<TeamSim, Flight>()
  /** When he last stopped one himself: that puck is for his defenceman, he does not fall on it. */
  const goalieStopAt = new Map<TeamSim, number>()
  /** He is setting himself to shoot it down the ice: when it goes, when he made up his mind, and from where. */
  const goalieAim = new Map<TeamSim, { at: number; drawn: number; from: XY }>()
  /** Until when his own men stay out of his way. */
  const goalieRoom = new Map<TeamSim, number>()
  /** The puck's bearing from his net over the last second or so, and the feet he has pushed lately (goalieBeat.ts). */
  const goalieTrail = new Map<TeamSim, { t: number; b: number }[]>()
  const goalieWork = new Map<TeamSim, number>()
  const goalieHold = new Map<TeamSim, { x: number; y: number; going: boolean }>()
  const desiredFor = (team: TeamSim, opp: TeamSim): { kind: DeployKind; count: number } => {
    // The extra attacker jumps on only once the goalie is at the bench door.
    const extra = team.pulled && goalieAtBench.has(team) ? 1 : 0
    if (baseSkaters === 3) {
      const adv = clamp(opp.penalties.length - team.penalties.length, 0, 1)
      return { kind: 'ot', count: 3 + adv + extra }
    }
    return { kind: team.shorthanded(opp) ? 'pk' : opp.shorthanded(team) ? 'pp' : 'ev', count: 5 - team.menShort() + extra }
  }

  const creditShift = (s: Side, upTo: number): void => {
    const dur = clock - (lastClock.get(s) ?? 0) // time on ice is CLOCK time (W3 S3)
    const kind = s.sim.deployKey.split(':')[0]
    for (const r of s.sim.unit.skaters) {
      const st = stat(ctx, r.player.id)
      st.toi += dur
      if (kind === 'pp') st.ppToi = (st.ppToi ?? 0) + dur
      else if (kind === 'pk') st.pkToi = (st.pkToi ?? 0) + dur
    }
    stat(ctx, s.sim.unit.goalie.player.id).toi += dur
    lastShift.set(s, upTo)
    lastClock.set(s, clock)
  }

  /** Re-read the side's on-ice bodies after a deploy. */
  /** Shift energy of skaters on the bench (recovers while sitting). */
  const benchEnergy = new Map<PlayerId, { e: number; at: number; x?: number; y?: number }>()
  const BENCH_RECOVER_PER_S = 0.012

  /**
   * Re-read the side's on-ice bodies after a deploy. A player who stays on
   * keeps his body (no jump); a new man takes the place of a departing
   * teammate of the same position (the renderers walk rigs through the bench
   * gate), keeping his momentum so the change is seamless.
   */
  const bindSide = (s: Side, departing: Body[] = []): void => {
    const unit = s.sim.unit
    const free = departing.filter((b) => !unit.skaters.some((r) => r.player.id === b.player.id))
    let newAtGate = 0
    s.skaters = unit.skaters.map((r) => {
      const had = bodies.get(r.player.id)
      if (had) return had
      const isD = r.player.position === 'D'
      const src = free.find((b) => (b.player.position === 'D') === isD) ?? free[0]
      if (src) free.splice(free.indexOf(src), 1)
      // Every new man comes over the boards at HIS bench door (W2: he used
      // to appear in the departing man's skates, mid-ice — "the lines switch
      // while people are still on the ice"). Several at once spread along it.
      void src
      const k = newAtGate++
      const rest = benchEnergy.get(r.player.id)
      // (W3 S6) a man who went off at the door a moment ago and is sent straight
      // back out comes on where he left the ice, not 10 ft along the boards
      const back = rest && rest.x !== undefined && rest.y !== undefined && now - rest.at < 2
      const gate = back ? { x: rest.x!, y: rest.y! } : { x: gateOf(s).x + (k % 3 - 1) * 3, y: BENCH_GATE.y + INTO_ICE * (1.5 + Math.floor(k / 3) * 2) }
      const b = makeBody(r.player, gate.x, gate.y, s.a)
      b.vy = back ? 0 : 6 * INTO_ICE
      if (rest) b.energy = clamp(rest.e + (now - rest.at) * BENCH_RECOVER_PER_S, 0, 1)
      bodies.set(r.player.id, b)
      return b
    })
    s.slots = [...unit.slots]
    s.goalie = bodyFor(unit.goalie)
  }

  // --- On-the-fly changes through the bench door. ------------------------
  // The tired men skate to the gate; each fresh man comes over the boards
  // there only when the man he replaces arrives (no too-many-men, no
  // teleports), so a change takes a few real seconds.
  interface Change {
    /** inId null: he goes off and nobody comes on (a strength change, liveShape). */
    swaps: { out: Body; inId: PlayerId | null }[]
    /** CHANGE_PLAY: the men still to go, not yet sent to the door (they play on until released). */
    queue?: { out: Body; inId: PlayerId | null }[]
    lastDAt?: number
    nextTry?: number
    swapped: number
    key: string
    /** On the fly (live play) or at a whistle (dead time). */
    fly: boolean
  }
  const changing = new Map<Side, Change>()
  const beginChange = (s: Side, fly = true): void => {
    const opp = oppOf(s)
    const d = desiredFor(s.sim, opp.sim)
    const tilt = tiltOf(s)
    const ids = (s.sim as unknown as { deployIds(r: Rng, k: DeployKind, c: number, o?: TeamSim, t?: number): PlayerId[] }).deployIds(rng, d.kind, d.count, opp.sim, tilt)
    const cur = new Set(s.skaters.map((b) => b.player.id))
    const incoming = ids.filter((id) => !cur.has(id))
    const outgoing = s.skaters.filter((b) => !ids.includes(b.player.id))
    if (incoming.length === 0 || incoming.length !== outgoing.length) {
      // Same men (a double shift) — or a shape change: reset the shift clock.
      creditShift(s, now)
      // (A different count is a strength change: syncStrength takes it
      // through the door, one man at a time. It used to redeploy here, which
      // swapped men in place mid-ice - VT8, W3 S3.)
      return
    }
    const swaps: Change['swaps'] = []
    const left = [...incoming]
    for (const b of outgoing) {
      const isD = b.player.position === 'D'
      let k = left.findIndex((id) => (s.sim.resolve(id).position === 'D') === isD)
      if (k < 0) k = 0
      swaps.push({ out: b, inId: left[k] })
      left.splice(k, 1)
    }
    if (CHANGE_PLAY.on && fly) {
      changing.set(s, { swaps: [], queue: swaps, swapped: 0, key: `${d.kind}:${d.count}`, fly })
      releaseChangers(s)
      return
    }
    changing.set(s, { swaps, swapped: 0, key: `${d.kind}:${d.count}`, fly })
  }
  /** Is it safe for `s` to send a man off (CHANGE_PLAY)? `forD`: a defenceman needs the puck further up. */
  const changeSafe = (s: Side, forD: boolean): boolean => {
    const adv = puck.x * s.a
    const opp = oppOf(s)
    if (adv < -BLUE_X) return false
    const theirs = w.control === opp || (w.control === null && propelledBy === opp && adv < BLUE_X)
    if (theirs && adv < BLUE_X) return false
    if (!(adv > BLUE_X || (w.control === s && adv > (forD ? CHANGE_PLAY.dAdv : -10)))) return false
    // nobody of theirs behind the defence that stays
    let deepD = Infinity
    for (const b of s.skaters) if (b.player.position === 'D' && !s.leaving.has(b)) deepD = Math.min(deepD, b.x * s.a)
    for (const o of opp.skaters) if (o.x * s.a < deepD + 4) return false
    return true
  }
  /** CHANGE_PLAY: send the next men to the door - ones and twos, forwards nearest the bench first, never both defencemen. */
  const releaseChangers = (s: Side): void => {
    const ch = changing.get(s)
    if (!ch || !ch.queue || ch.queue.length === 0) return
    // (once a think, not every substep)
    if (now < (ch.nextTry ?? -1)) return
    ch.nextTry = now + FRAME_DT - 1e-6
    const CP = CHANGE_PLAY
    const gate = gateOf(s)
    // (overdue or not, nobody goes to the door while THEY have the puck: 2026-12-13, ~10 changes a game started so - CP.overdueTheirs)
    const overdue = now - (lastShift.get(s) ?? 0) > SHIFT_TARGET + CP.overdueS && puck.x * s.a > -BLUE_X && !(CP.overdueTheirs && w.control === oppOf(s))
    ch.queue = ch.queue.filter((q) => s.skaters.includes(q.out))
    const dist = (q: { out: Body }): number => Math.hypot(q.out.x - gate.x, q.out.y - gate.y)
    const order = [...ch.queue].sort((p, q) => dist(p) - dist(q))
    for (const q of order) {
      if (ch.swaps.length >= CP.maxAtOnce) break
      const isD = q.out.player.position === 'D'
      if (isD) {
        // a forward goes first; one defenceman at a time, his partner's replacement settled
        if (ch.swapped === 0 && ch.queue.some((x) => x.out.player.position !== 'D')) continue
        if (ch.swaps.some((x) => x.out.player.position === 'D')) continue
        if (now - (ch.lastDAt ?? -99) < CP.dGapS) continue
      }
      if (q.out === w.carrier || (downUntil.get(q.out) ?? -1) > now || (bout && (q.out === bout.h || q.out === bout.a))) continue
      if (!overdue && !changeSafe(s, isD)) continue
      ch.swaps.push(q)
      ch.queue.splice(ch.queue.indexOf(q), 1)
    }
  }
  const stepChanges = (): void => {
    for (const [s, ch] of changing) {
      const gate = gateOf(s)
      // (a whistle sends the whole line; play is on again before they are all off: ones and twos from here, never both defencemen -
      // the one further from the door stays on and goes when his turn comes)
      if (CHANGE_PLAY.on && !pending && ch.swaps.length > 1) {
        const far = (q: { out: Body }): number => Math.hypot(q.out.x - gate.x, q.out.y - gate.y)
        const keep: Change['swaps'] = []
        for (const q of [...ch.swaps].sort((x, y) => far(x) - far(y))) {
          const isD = q.out.player.position === 'D'
          if (q.inId === null || (keep.length < CHANGE_PLAY.maxAtOnce && !(isD && keep.some((x) => x.out.player.position === 'D')))) keep.push(q)
          else (ch.queue ??= []).push(q)
        }
        if (keep.length < ch.swaps.length) ch.swaps = keep
      }
      for (let i = ch.swaps.length - 1; i >= 0; i--) {
        const sw = ch.swaps[i]
        const b = sw.out
        if (b === w.carrier) continue // he gets rid of it first
        if ((downUntil.get(b) ?? -1) > now) continue // gets up first
        if (inScrum(b) || withHurt(b)) continue // he has business at the net first (or with the man who is hurt)
        // (a fight right by the door: nobody comes over the boards into it, the change waits until they are led off)
        if (bout && Math.hypot(gate.x - bout.spot.x, gate.y - bout.spot.y) < BOUT_ROOM_FT) continue
        const dg = Math.hypot(b.x - gate.x, b.y - gate.y)
        // They've turned it over and are coming: a man still far from the
        // door stays on and plays (a change is abandoned, not completed into
        // an odd-man rush against).
        const oppS = oppOf(s)
        if (ch.queue && sw.inId !== null) {
          // CHANGE_PLAY: they have it outside their own end - he turns back and plays, and goes when it is safe again
          if (dg > CHANGE_PLAY.abandonFt && w.control === oppS && puck.x * s.a < BLUE_X - 8) {
            ch.swaps.splice(i, 1)
            ch.queue.push(sw)
            continue
          }
        } else if (sw.inId !== null && dg > 30 && w.control === oppS && w.carrier && (w.carrier.x - b.x) * s.a > -10 && w.carrier.vx * s.a < -8) {
          ch.swaps.splice(i, 1)
          continue
        }
        if (dg > DOOR_HANDOVER_FT) {
          cmds.set(b, { tx: gate.x, ty: gate.y, speed: b.caps.top * 0.88, arrive: false, urgency: 0.9 })
          continue
        }
        creditShift(s, now)
        const idx = s.skaters.indexOf(b)
        if (idx < 0) {
          ch.swaps.splice(i, 1)
          continue
        }
        if (sw.inId === null) {
          // through the door and off: one man fewer out there
          benchEnergy.set(b.player.id, { e: b.energy, at: now, x: b.x, y: b.y })
          bodies.delete(b.player.id)
          s.skaters.splice(idx, 1)
          s.sim.unit.skaters.splice(idx, 1)
          s.sim.unit.slots = s.sim.unit.slots.filter((_, k) => k !== idx)
          hitIntent.delete(b)
          s.plans.delete(b)
          s.leaving.delete(b)
          s.roles.delete(b)
          s.team.force = true
          if (w.passTo === b) w.passTo = null
          ch.swaps.splice(i, 1)
          ch.swapped++
          continue
        }
        const p = s.sim.resolve(sw.inId)
        const nb = makeBody(p, gate.x, gate.y + INTO_ICE * 2, s.a)
        nb.vy = 8 * INTO_ICE
        const rest = benchEnergy.get(p.id)
        if (rest) nb.energy = clamp(rest.e + (now - rest.at) * BENCH_RECOVER_PER_S, 0, 1)
        benchEnergy.set(b.player.id, { e: b.energy, at: now, x: b.x, y: b.y })
        bodies.delete(b.player.id)
        bodies.set(p.id, nb)
        s.skaters[idx] = nb
        s.sim.unit.skaters[idx] = { player: p, pos: { x: nb.x / HALF_X, y: nb.y / HALF_Y }, vel: { x: 0, y: 0 } }
        hitIntent.delete(b)
        // The new man has a job from his first frame: the departing man's
        // role, and the shape re-plans with him in it at the next think (the
        // pool changed), where he engages the puck if he is the man closest.
        const wasRole = s.plans.get(b)?.role || s.roles.get(b)
        s.plans.delete(b)
        s.leaving.delete(b)
        if (wasRole) {
          setJob(s.plans, nb, now, 'spot', null, wasRole)
          s.roles.set(nb, wasRole)
        }
        s.team.force = true
        if (w.passTo === b) w.passTo = null
        if (b.player.position === 'D') ch.lastDAt = now
        ch.swaps.splice(i, 1)
        ch.swapped++
      }
      if (ch.queue && ch.queue.length > 0) {
        if (!pending) releaseChangers(s)
        else {
          // a whistle: the rest go in the dead time
          ch.swaps.push(...ch.queue)
          ch.queue = []
        }
      }
      if (ch.swaps.length === 0 && !(ch.queue && ch.queue.length > 0)) {
        changing.delete(s)
        s.sim.deployKey = ch.key
        if (tm && ch.swapped > 0) tm.lineChanges++
        if (ch.swapped > 0) ev({ t: T(), period, type: 'lineChange', team: s.sim.team.id, onIce: s.skaters.map((q) => q.player.id), onTheFly: ch.fly })
      }
    }
  }

  /**
   * A man knocked down or pinned stays on the ice through his fall and get-up:
   * a line change that would take him off waits until he is back on his skates
   * (a penalty whistle on the hit does not make him vanish mid-fall).
   */
  const downUntil = new Map<Body, number>()
  /** The carrier whose puck stayed in at their line a substep ago (LINE_HOLD). */
  let lineHeld = null as Body | null
  /** The scrum on now (scrum.ts): its men stay in it, and on the ice, until it breaks up. */
  let scrumOn = null as ScrumPlan<Body> | null
  /** The man hurt now (injury.ts), from the moment he goes down until he is through the bench door. */
  let hurt = null as Hurt | null
  const inScrum = (b: Body): boolean => scrumOn !== null && !bout && now < scrumOn.until && scrumOn.men.has(b)
  const deferredDeploy = new Map<Side, { announce: boolean; onTheFly: boolean }>()
  const downOn = (s: Side): boolean => s.skaters.some((b) => (downUntil.get(b) ?? -1) > now)
  /** Nobody is swapped off in place while he is down, in a scrum, or with the hurt man. */
  const heldOn = (s: Side): boolean => downOn(s) || s.skaters.some((b) => inScrum(b) || withHurt(b))
  /** The hurt man and the men helping him: no change takes them until he is off. */
  const withHurt = (b: Body): boolean => hurt !== null && (hurt.b === b || hurt.helpers.includes(b))
  const runDeferredDeploys = (): void => {
    for (const [s, d] of [...deferredDeploy]) {
      if (heldOn(s)) continue
      deferredDeploy.delete(s)
      deploySide(s, d.announce, d.onTheFly)
    }
  }
  /** One of the men out there has a penalty to serve (or is off for the night). */
  const boxedOut = (s: Side): boolean => {
    const t = s.sim
    return t.unit.skaters.some((r) => t.penalties.some((p) => p.playerId === r.player.id) || t.sidelined.some((p) => p.playerId === r.player.id))
  }
  const deploySide = (s: Side, announce: boolean, onTheFly = false): void => {
    if (heldOn(s)) {
      const prev = deferredDeploy.get(s)
      deferredDeploy.set(s, { announce: announce || !!prev?.announce, onTheFly: onTheFly && (prev?.onTheFly ?? true) })
      return
    }
    deferredDeploy.delete(s)
    changing.delete(s)
    const opp = oppOf(s)
    const d = desiredFor(s.sim, opp.sim)
    const tilt = tiltOf(s)
    const old = s.skaters.slice()
    const inherit = old.map((b) => ({ x: b.x / HALF_X, y: b.y / HALF_Y }))
    const [curKind, curCount] = s.sim.deployKey.split(':')
    const unit0 = s.sim.unit
    if (unit0 && d.kind === curKind && d.count === Number(curCount) + 1 && s.sim.pulled && !boxedOut(s)) {
      // The extra attacker joins the five already out there (nobody else changes).
      const boxed = new Set([...s.sim.penalties, ...s.sim.sidelined].map((p) => p.playerId))
      const onIce = unit0.skaters.map((r) => r.player.id)
      const extraId = (s.sim as unknown as { bestExtraAttacker(on: PlayerId[], boxed: Set<PlayerId>): PlayerId | null }).bestExtraAttacker(onIce, boxed)
      if (extraId) {
        const p = s.sim.resolve(extraId)
        unit0.skaters.push({ player: p, pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 } })
        unit0.slots = [...unit0.slots, 1]
        s.sim.deployKey = `${d.kind}:${d.count}`
      } else s.sim.deploy(rng, d.kind, d.count, inherit.length ? inherit : undefined, opp.sim, tilt)
    } else s.sim.deploy(rng, d.kind, d.count, inherit.length ? inherit : undefined, opp.sim, tilt)
    const staying = new Set(s.sim.unit.skaters.map((r) => r.player.id))
    for (const b of old) {
      if (staying.has(b.player.id)) continue
      bodies.delete(b.player.id)
      benchEnergy.set(b.player.id, { e: b.energy, at: now, x: b.x, y: b.y })
    }
    bindSide(s, old)
    if (w.carrier && !s.skaters.includes(w.carrier) && old.includes(w.carrier)) {
      w.carrier = null
      puck.carrier = null
    }
    const sameMen = old.length === s.skaters.length && old.every((b) => s.skaters.includes(b))
    if (announce && !sameMen) {
      if (tm) tm.lineChanges++
      ev({ t: T(), period, type: 'lineChange', team: s.sim.team.id, onIce: s.skaters.map((b) => b.player.id), onTheFly })
    }
    s.shorthanded = s.sim.shorthanded(oppOf(s).sim)
    s.powerPlay = opp.sim.shorthanded(s.sim)
  }

  /**
   * A strength change in live play (a penalty runs out, the extra attacker
   * jumps on or comes off) goes through the bench door one man at a time, like
   * any change (VT8, W3 S3). One more man: he comes over the boards at the
   * door and joins the men out there. One fewer: the man nearest the door
   * skates off through it. Same count, new kind (PP → EV): the same men play
   * on and the next change brings the proper line.
   */
  const liveShape = (s: Side, d0: { kind: DeployKind; count: number }): void => {
    const cur = s.skaters.length
    // Two men at once (two penalties running out on the same tick): one now, the
    // next on the next look - each through the door. It used to redeploy the whole
    // side in place (agentSim.test VT8, seed 1301 P3 1167.2: three men gone mid-ice).
    const d = d0.count > cur + 1 ? { kind: d0.kind, count: cur + 1 } : d0.count < cur - 1 ? { kind: d0.kind, count: cur - 1 } : d0
    const unit = s.sim.unit
    const key = `${d.kind}:${d.count}`
    if (d.count === cur) {
      s.sim.deployKey = key
    } else if (d.count === cur + 1) {
      const boxed = new Set([...s.sim.penalties, ...s.sim.sidelined].map((p) => p.playerId))
      const onIce = unit.skaters.map((r) => r.player.id)
      const extraId = (s.sim as unknown as { bestExtraAttacker(on: PlayerId[], boxed: Set<PlayerId>): PlayerId | null }).bestExtraAttacker(onIce, boxed)
      if (!extraId) {
        creditShift(s, now)
        deploySide(s, true, true)
        return
      }
      creditShift(s, now)
      const p = s.sim.resolve(extraId)
      const gate = gateOf(s)
      const nb = makeBody(p, gate.x, gate.y + INTO_ICE * 2, s.a)
      nb.vy = 8 * INTO_ICE
      const rest = benchEnergy.get(p.id)
      if (rest) nb.energy = clamp(rest.e + (now - rest.at) * BENCH_RECOVER_PER_S, 0, 1)
      bodies.set(p.id, nb)
      const free = [0, 1, 2, 3, 4].find((k) => !unit.slots.includes(k)) ?? 1
      unit.skaters.push({ player: p, pos: { x: nb.x / HALF_X, y: nb.y / HALF_Y }, vel: { x: 0, y: 0 } })
      unit.slots = [...unit.slots, free]
      s.skaters.push(nb)
      s.team.force = true
      s.sim.deployKey = key
      if (tm) tm.lineChanges++
      ev({ t: T(), period, type: 'lineChange', team: s.sim.team.id, onIce: s.skaters.map((q) => q.player.id), onTheFly: true })
    } else if (d.count === cur - 1) {
      // the man nearest the door, never the carrier
      const gate = gateOf(s)
      const out = s.skaters.filter((b) => b !== w.carrier).sort((q, r) => Math.hypot(q.x - gate.x, q.y - gate.y) - Math.hypot(r.x - gate.x, r.y - gate.y))[0]
      if (!out) return
      changing.set(s, { swaps: [{ out, inId: null }], swapped: 0, key, fly: true })
    } else {
      creditShift(s, now)
      deploySide(s, true, true)
    }
    s.shorthanded = s.sim.shorthanded(oppOf(s).sim)
    s.powerPlay = oppOf(s).sim.shorthanded(s.sim)
  }

  const syncStrength = (): void => {
    for (const s of sides) {
      const d = desiredFor(s.sim, oppOf(s).sim)
      // (the same number of men can still be the wrong men: a third penalty at three against five, or one in three-on-three overtime, takes
      // nobody off by count, and the man just called stayed out for the draw - 29 December)
      if (`${d.kind}:${d.count}` !== s.sim.deployKey || ((pending || deadAt !== null) && boxedOut(s))) {
        if (!pending && !celebration && deadAt === null) {
          // Live play: the new strength comes through the door (VT8).
          if (!changing.has(s)) liveShape(s, d)
          continue
        }
        if (bout) continue // (the new strength goes out when the fighters are led off: endBout)
        // (... and after a goal, when the celebration is over: a power-play goal ended the penalty, the units were
        // swapped for five-on-five lines that instant, and the man who had just scored vanished from the ice)
        if (celebration) continue
        creditShift(s, now)
        deploySide(s, true)
      }
    }
    for (const s of sides) {
      s.shorthanded = s.sim.shorthanded(oppOf(s).sim)
      s.powerPlay = oppOf(s).sim.shorthanded(s.sim)
      s.pulled = s.sim.pulled
    }
  }

  const updatePull = (s: Side): void => {
    const t = s.sim
    // A call coming against the others: nothing they do with the puck counts, so his goalie goes for a sixth skater, once his side has it.
    if (DELAYED_CALL.on && DELAYED_CALL.pull && delayed && delayed.side !== s && pending === null && !celebration && deadAt === null) {
      if (!t.pulled && w.control === s) {
        t.pulled = true
        if (tm) tm.dbg['delay:pulls'] = (tm.dbg['delay:pulls'] ?? 0) + 1
      }
      if (t.pulled) return
    }
    if (period !== 3) {
      t.pulled = false
      return
    }
    const deficit = oppOf(s).sim.goals - t.goals
    const win = goaliePullWindow(deficit, t.team.tactics.aggressiveness)
    const wanted = win > 0 && lengthSeconds - clock <= win
    if (!wanted) {
      t.pulled = false
      return
    }
    // The goalie goes when it's safe: his team has the puck in the offensive
    // half, or play is stopped for a draw in the offensive half (then he's
    // already at the bench for it).
    // W3 S9b: a draw at centre or in his own half brings him back in for it,
    // as NHL coaches do - he goes again once they have it in the offensive
    // half. Before, ANY stoppage pulled him: after an empty-net goal the
    // centre-ice draw went with the net still empty, and a won draw was a shot
    // from the red line at it (sim ~1 empty-net goal a pull, NHL ~0.36).
    if (pending !== null) {
      t.pulled = pending.dot.x * s.a > 0
      return
    }
    if (!t.pulled && w.control === s && puck.x * s.a > 0) t.pulled = true
  }

  // -------------------------------------------------------------------------
  // Stoppages and faceoffs
  // -------------------------------------------------------------------------
  const stopPlay = (dot: XY, zone: 'offensive' | 'defensive' | 'neutral', zoneFor: Side | null, reason: 'offside' | 'icing' | 'goalieFreeze' | 'penalty' | 'other', detail: StoppageDetail, by: Side | null = null): void => {
    race = null
    endBattle(null)
    deke = null
    windup = null
    passWind = null
    // A delayed penalty is assessed at this whistle, and the draw goes to the
    // penalised side's end whatever stopped play (assessDelayed, rule 76.2).
    const penBy = delayed ? delayed.side : null
    const who = penBy ?? by
    // After-whistle stuff (AFTER_WHISTLE; its own hashed draw - the game's dice are untouched): a freeze with bodies
    // at the crease is a shove-and-jostle round the net; a man sent off has a word with the referee.
    let scrum: { players: PlayerId[]; s: number } | undefined
    let jaw: { player: PlayerId; s: number } | undefined
    if (AFTER_WHISTLE.on && detail === 'goalieFreeze' && by && !hurt) {
      const nx = -by.a * GOAL_X
      const near = (q: Body): boolean => Math.hypot(q.x - nx, q.y) < AFTER_WHISTLE.creaseFt
      const atk = oppOf(by).skaters.filter(near)
      const dfn = by.skaters.filter(near)
      const d = stableDraw(now, (atk[0]?.player.id as string) ?? 'x')
      if (atk.length > 0 && dfn.length > 0 && d < AFTER_WHISTLE.scrumShare * Math.min(2, atk.length + dfn.length - 1)) {
        const secs = Math.round((AFTER_WHISTLE.scrumMinS + (AFTER_WHISTLE.scrumMaxS - AFTER_WHISTLE.scrumMinS) * stableDraw(now + 1, 'scrum')) * 10) / 10
        scrumOn = AFTER_WHISTLE.hold ? planScrum(atk, dfn, now, secs) : null
        const men = scrumOn ? [...scrumOn.men] : [...atk, ...dfn].slice(0, 4)
        scrum = { players: men.map((q) => q.player.id), s: secs }
        for (const q of men) setAct(q, 'tieUp', secs)
        if (tm) tm.dbg['scrumFreeze'] = (tm.dbg['scrumFreeze'] ?? 0) + 1
      }
    }
    if (AFTER_WHISTLE.on && delayed) {
      const o = delayed.offender
      const temper = r01(o.player.ratings.mental.aggression) * 0.6 + ((o.player.agitation ?? 50) / 100) * 0.4
      if (stableDraw(now, o.player.id as string) < AFTER_WHISTLE.jawShare * (0.5 + temper)) {
        jaw = { player: o.player.id, s: Math.round((AFTER_WHISTLE.jawMinS + (AFTER_WHISTLE.jawMaxS - AFTER_WHISTLE.jawMinS) * temper) * 10) / 10 }
        if (tm) tm.dbg['jaw'] = (tm.dbg['jaw'] ?? 0) + 1
      }
    }
    const whistle: GameEvent = { t: T(), period, type: 'whistle', pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y }, reason, detail: penBy ? 'penalty' : detail, ...(who ? { team: who.sim.team.id } : {}), ...(scrum ? { scrum } : {}), ...(jaw ? { jaw } : {}) }
    ev(whistle)
    const relined = atStop()
    if (tm && reason) tm.stoppages[reason]++
    deadAt = { x: puck.x, y: puck.y }
    pending = { dot, zone, since: now, zoneFor }
    w.carrier = null
    puck.carrier = null
    w.control = null
    flight = null
    w.passTo = null
    w.flightSide = null
    w.oneTimerFor = null
    puck.vx = puck.vy = puck.vz = puck.z = 0
    w.delayedOffside = null
    zoneKnown = false
    hitIntent.clear()
    // A delayed penalty is assessed at the whistle.
    if (delayed) assessDelayed()
    // THE CODE: somebody answers for the dirty hit at this whistle.
    const answered = settleTheCode()
    if (!answered && !boutDue && !bout && !hurt) postWhistleScrum()
    if (boutDue) {
      // (the gloves are off: the shoving at the net is off with them, nobody is left holding thin air)
      if (scrumOn) {
        for (const q of scrumOn.men) acts.delete(q)
        scrumOn = null
        delete whistle.scrum
        if (tm) tm.dbg['scrumFreeze'] = (tm.dbg['scrumFreeze'] ?? 1) - 1
      }
      startBout()
    }
    // Tired lines change at the whistle (after a fight: when the fighters are led off, endBout).
    for (const s of sides) {
      if (bout) break
      // The team that iced it stays out there (NHL rule 81.1).
      if (reason === 'icing' && s === zoneFor && !answered && !relined.has(s)) continue
      const shift = now - (lastShift.get(s) ?? 0)
      if (shift > 20 || answered || relined.has(s)) {
        creditShift(s, now)
        if (answered) deploySide(s, true)
        else whistleChange(s)
      }
    }
  }

  /**
   * A change at a whistle goes through the bench door like one on the fly:
   * the tired man skates to the door and his replacement comes over the boards
   * there (stepChanges runs in dead time too). The clock is stopped, so the
   * walk costs no play (W3 S3). Reel S2's offsideCall: the old five vanished
   * at the whistle and the renderer walked their rigs to the door while the
   * new five already stood there - eight or nine sweaters in one pile.
   * A different count (a penalty, the extra attacker) is still a redeploy.
   */
  const whistleChange = (s: Side): void => {
    const d = desiredFor(s.sim, oppOf(s).sim)
    if (d.count !== s.skaters.length || downOn(s)) {
      deploySide(s, true)
      return
    }
    beginChange(s, false)
  }

  const dotFt = (x: number, y: number): XY => ({ x, y })
  /** The end-zone dot on the puck's side in `s`'s DEFENSIVE zone. */
  const dzDot = (s: Side, y: number): XY => dotFt(-s.a * DOT_EZ_X, y >= 0 ? DOT_Y : -DOT_Y)
  /**
   * The dot for a stoppage where the puck is (NHL rule 76.4): in an end zone,
   * that end's dot on the puck's side; in the neutral zone, the neutral-zone
   * dot on its half and side. (It was the NEAREST dot of all nine: with the
   * end dots on their real spot a stoppage at the top of the circles came out
   * to the neutral zone. Centre ice is for period starts and goals only.)
   */
  const nearestDot = (p: XY): XY => {
    const sx = p.x < 0 ? -1 : 1
    const sy = p.y < 0 ? -1 : 1
    return Math.abs(p.x) > BLUE_X ? { x: sx * DOT_EZ_X, y: sy * DOT_Y } : { x: sx * DOT_NZ_X, y: sy * DOT_Y }
  }
  const zoneOf = (dot: XY, s: Side): 'offensive' | 'defensive' | 'neutral' =>
    Math.abs(dot.x) <= 25 ? 'neutral' : dot.x * s.a > 0 ? 'offensive' : 'defensive'

  /**
   * Legal faceoff alignment (NHL rule 76): the two centres at the dot, every
   * other skater OUTSIDE the circle (faceoff.ts faceoffLineup), kept inside the boards.
   */
  const faceoffSpots = (s: Side, dot: XY): Map<Body, XY> => {
    const out = new Map<Body, XY>()
    const a = s.a
    const tk = s.skaters[takerIdxOf(s.sim.unit)]
    // (each man on his own side of the ice: `forwards[0]` is the boards' spot and `defence[0]` the one behind the centre, so the pairs
    // swap from dot to dot - the left winger stood on the boards at both. His left is (hy, -hx) here: -y going +x.)
    const fwd = s.skaters.filter((b) => b !== tk && b.player.position !== 'D')
    const dmen = s.skaters.filter((b) => b !== tk && b.player.position === 'D')
    if (dot.y * a > 0) {
      if (fwd.length === 2) fwd.reverse()
      if (dmen.length === 2) dmen.reverse()
    }
    const put = (b: Body, p: XY): void => {
      const h = boardsClamp(p.x, p.y, 2.5)
      out.set(b, { x: h.x, y: h.y })
    }
    const l = faceoffLineup(a, dot, fwd.length, dmen.length)
    if (tk) put(tk, l.centre)
    fwd.forEach((b, i) => put(b, l.forwards[i]!))
    dmen.forEach((b, i) => put(b, l.defence[i]!))
    return out
  }

  const faceoffTargets = (): void => {
    const p = pending!
    for (const s of sides) {
      const spots = faceoffSpots(s, p.dot)
      const tk = s.skaters[takerIdxOf(s.sim.unit)]
      s.skaters.forEach((b) => {
        if (foSetAt !== null) {
          // SET (W2, owner: "no one set and can't even tell there's a
          // faceoff"): from the linesman stepping in to the drop, nobody skates. The last inches
          // onto his mark are a shuffle (2026-12-15: the arrive stops half a foot short of a spot,
          // and a centre a foot and a half off his mark stood beside the other man's shoulder).
          b.vx *= 0.2
          b.vy *= 0.2
          const q = spots.get(b)
          if (q) {
            const gx = q.x - b.x
            const gy = q.y - b.y
            const g = Math.hypot(gx, gy)
            const k = g > 1e-3 ? Math.min(1, (FACEOFF_SQUARE_FTS * FRAME_DT) / g) : 0
            b.x += gx * k
            b.y += gy * k
          }
          const f = faceoffFacing(s.a, p.dot, q ?? b, b === tk)
          cmds.set(b, { tx: b.x, ty: b.y, speed: 0.5, arrive: true, urgency: 0.2, faceX: f.x, faceY: f.y })
          return
        }
        const spot = spots.get(b) ?? { x: b.x, y: b.y }
        let tx = spot.x
        let ty = spot.y
        // W3 S10 (VT7): from behind the net he goes round the post to his spot,
        // not into the back of the cage (two men stood pinned there 20 s and the
        // centre-ice draw went down with its centre 94 ft away).
        const gx = Math.sign(b.x) * GOAL_X
        if (S10_DEV.netRoute && Math.abs(b.x) > GOAL_X - 1 && Math.abs(b.y) < NET_HALF_W + 7 && (Math.abs(tx) < GOAL_X - 1 || Math.sign(tx) !== Math.sign(b.x))) {
          const sy = Math.abs(b.y) > 0.5 ? Math.sign(b.y) : Math.sign(ty || 1)
          // behind the cage: out to its side; beside it: up past the post (a
          // spot across the crease is reached from in front of the goal line)
          if (Math.abs(b.y) < NET_HALF_W + 5.5) {
            tx = gx + Math.sign(gx) * 1.5
            ty = sy * (NET_HALF_W + 6)
          } else if (Math.sign(ty) !== sy || Math.abs(ty) < NET_HALF_W + 5) {
            tx = gx - Math.sign(gx) * 4
            ty = sy * (NET_HALF_W + 6)
          }
        }
        const d = Math.hypot(tx - b.x, ty - b.y)
        // (skating there he watches the dot; coming onto his mark he squares up)
        const face = d < FACEOFF_SQUARE_AT_FT ? faceoffFacing(s.a, p.dot, spot, b === tk) : p.dot
        cmds.set(b, {
          tx,
          ty,
          speed: clamp(8 + d * 0.4, 8, b.caps.top * 0.8),
          arrive: true,
          // W3 S10 (VT7): the last few feet are shuffled onto the spot. At 0.45
          // the glide deadband (PHYS.glideDeadband) let every man coast to a stop
          // ~1.7 ft short of it, so a winger short of his hash mark stood inside
          // the circle and the centre 3 ft off the dot.
          urgency: S10_DEV.foSet && d < FACEOFF_SHUFFLE.ft ? FACEOFF_SHUFFLE.urgency : 0.45,
          faceX: face.x,
          faceY: face.y
        })
      })
    }
  }

  const conductFaceoff = (): boolean => {
    const p = pending!
    const waited = now - p.since
    const hC = H.skaters[takerIdxOf(H.sim.unit)]
    const aC = A.skaters[takerIdxOf(A.sim.unit)]
    // Everybody set before the drop (the linesman waits for them).
    const lined = deferredDeploy.size === 0 && changing.size === 0
    // W3 S10 (VT7): the linesman's patience runs from when the last change is
    // done, not from the whistle. A man who comes over the boards 6-8 s into the
    // lineup and has 100 ft to skate was still 7-42 ft off the dot when the
    // 12 s ran out, and the puck went down on an empty circle.
    if (!lined) linedAt = null
    else if (linedAt === null) linedAt = now
    let set = waited >= FACEOFF_MIN_WAIT && !!hC && !!aC && lined
    // (the backup coming in for a shelled starter: nobody drops the puck on an empty net)
    for (const s of sides) if (goalieComing.has(s.sim) && Math.hypot(s.goalie.x + s.a * GOAL_X, s.goalie.y) < 9) goalieComing.delete(s.sim)
    const noGoalie = sides.some((s) => s.sim.relief || goalieComing.has(s.sim))
    if (noGoalie) set = false
    if (set) {
      for (const s of sides) {
        const spots = faceoffSpots(s, p.dot)
        const tk = s.skaters[takerIdxOf(s.sim.unit)]
        for (const b of s.skaters) {
          const q = spots.get(b)
          // the centre square to his own spot (the dot); everyone else on his
          // and outside the circle (rule 76.4: a winger 3.5 ft short of the
          // hash marks stood inside it)
          if (q && Math.hypot(q.x - b.x, q.y - b.y) > (b === tk && S10_DEV.foSet ? FACEOFF_SET_FT.centre : FACEOFF_SET_FT.other)) set = false
          if (S10_DEV.foSet && b !== tk && Math.hypot(p.dot.x - b.x, p.dot.y - b.y) < FACEOFF_CIRCLE_R + 0.5) set = false
          // ...and stopped there (VT7: < 3 ft/s). W2 reverted this check because the
          // running clock paid for the wait in live play; the clock now stops at
          // the whistle, so the linesman waits for a real set (W3 S3).
          if (speedOf(b) > 2.5) set = false
          // ...and squared up (2026-12-15: draws went down with a centre 90-118 degrees off)
          if (q && waited < FACEOFF_MAX_WAIT) {
            const f = faceoffFacing(s.a, p.dot, q, b === tk)
            const l = Math.hypot(f.x - b.x, f.y - b.y) || 1
            if ((b.hx * (f.x - b.x) + b.hy * (f.y - b.y)) / l < FACEOFF_SQUARE_COS) set = false
          }
        }
      }
    }
    const patience = linedAt === null ? 0 : now - linedAt
    // (the linesman does not drop it on a centre who is still skating in: after an icing a centre
    // who had chased it 140 ft was a stride past the dot, still moving, when the 12 s ran out -
    // agentSim.test's faceoff-set gate, seed 1101 P3. The hard cap below still ends the wait.)
    let coming = noGoalie
    for (const [s, tk] of [[H, hC], [A, aC]] as const) {
      const q = tk ? faceoffSpots(s, p.dot).get(tk) : undefined
      if (tk && q && speedOf(tk) > 2.5 && Math.hypot(q.x - tk.x, q.y - tk.y) > FACEOFF_SET_FT.centre) coming = true
    }
    if (!set && (S10_DEV.foWait ? ((lined ? patience < FACEOFF_MAX_WAIT || coming : true) || waited < FACEOFF_MAX_WAIT) && waited < 2 * FACEOFF_MAX_WAIT : waited < FACEOFF_MAX_WAIT || (changing.size > 0 && waited < 2 * FACEOFF_MAX_WAIT))) {
      foSetAt = null
      return false
    }
    // Everyone is set: the linesman steps in, the centres square up and
    // lower their sticks — a short hold before the drop.
    if (foSetAt === null) {
      foSetAt = now
      foHold = rng.float(FACEOFF_HOLD[0], FACEOFF_HOLD[1])
      for (const s of sides) for (const b of s.skaters) setAct(b, 'set', foHold)
    }
    if (now - foSetAt < foHold) return false
    const setAt = foSetAt
    foSetAt = null
    if (!hC || !aC) return false
    const hw = hC.player.composites.faceoffWin
    const aw = aC.player.composites.faceoffWin
    const homeWins = rng.chance(hw / Math.max(1, hw + aw))
    const win = homeWins ? H : A
    const lose = homeWins ? A : H
    const winner = homeWins ? hC : aC
    deadAt = null
    pending = null
    linedAt = null
    puck.x = p.dot.x
    puck.y = p.dot.y
    puck.z = 0
    puck.vz = 0
    // The draw goes somewhere on purpose: back to a D (standard), to the
    // winger on the wall (wheel), straight at the net (quick-strike, offensive
    // zone), or it's a tie-up scrum. The zone play comes from the coach.
    const dx = p.dot.x * win.a
    const play = (dx > 30 ? win.tactics.offensiveFaceoff : dx < -30 ? win.tactics.defensiveFaceoff : undefined) ?? 'standard'
    const clean = rng.chance(0.72 + (Math.abs((homeWins ? hw : aw) - (homeWins ? aw : hw)) / 100) * 0.4)
    const tieUpDraw = !clean || play === 'tie-up'
    let target: Body | null = null
    let at: XY
    const spots = faceoffSpots(win, p.dot)
    const dList = win.skaters.filter((b) => b.player.position === 'D')
    const wList = win.skaters.filter((b) => b !== winner && b.player.position !== 'D')
    if (!clean || play === 'tie-up') {
      at = { x: p.dot.x + rng.float(-4, 4), y: p.dot.y + rng.float(-4, 4) }
    } else if (play === 'quick-strike' && dx > 30) {
      at = { x: win.a * (GOAL_X - 12), y: p.dot.y * 0.4 }
    } else if (play === 'wheel' && wList.length > 0) {
      // (the winger on the wall, whichever wing he is)
      target = wList.sort((q, r) => Math.abs(spots.get(r)?.y ?? r.y) - Math.abs(spots.get(q)?.y ?? q.y))[0]
      at = spots.get(target) ?? { x: target.x, y: target.y }
    } else {
      target = dList.sort((q, r) => Math.hypot(q.x - p.dot.x, q.y - p.dot.y) - Math.hypot(r.x - p.dot.x, r.y - p.dot.y))[0] ?? wList[0] ?? null
      at = target ? (spots.get(target) ?? { x: target.x, y: target.y }) : { x: p.dot.x - win.a * 10, y: p.dot.y }
    }
    const L = Math.max(Math.hypot(at.x - puck.x, at.y - puck.y), 1)
    const sp = clean ? clamp(Math.sqrt(2 * 4.5 * L) * 1.15 + 4, 10, 45) : rng.float(4, 9)
    puck.vx = ((at.x - puck.x) / L) * sp
    puck.vy = ((at.y - puck.y) / L) * sp
    w.carrier = null
    puck.carrier = null
    w.lastTouch = clean ? win : null
    propelledBy = clean ? win : null
    w.passTo = target
    w.drop = { t: now, by: [hC, aC], shoot: play === 'quick-strike' }
    flight = { kind: 'loose', side: clean ? win : null, from: winner, releaseAdv: -99, untouched: false, tried: tries(hC, aC) }
    void lose
    // The two who took it are in each other's sticks for a beat: over the dot with no stride in them until one gets
    // free (they used to skate straight through each other the instant it dropped). Same for both, so the draw's
    // winner keeps his edge; a tied-up puck is the wingers' to dig out.
    for (const b of [hC, aC]) b.stun = Math.max(b.stun, tieUpDraw ? FACEOFF_LOCK_S.tie : FACEOFF_LOCK_S.clean)
    touches.length = 0
    if (tm) tm.faceoffs++
    ev({
      t: T(),
      period,
      type: 'faceoff',
      zone: p.zone === 'neutral' ? 'neutral' : zoneOf(p.dot, win),
      winner: winner.player.id,
      pos: { x: p.dot.x / HALF_X, y: p.dot.y / HALF_Y },
      loser: (homeWins ? aC : hC).player.id,
      setAt: T(), // the clock is stopped while they line up: the set is at the drop clock
      setPlayT: Math.round((game.playBase + setAt) * 100) / 100,
      ...(tieUpDraw ? { tieUp: true } : {})
    })
    return true
  }

  // -------------------------------------------------------------------------
  // Possession changes
  // -------------------------------------------------------------------------
  /** CAUGHT: the side that just lost it in open play, and when. */
  let caught: { side: Side; t: number; seen: boolean } | null = null
  const gainControl = (b: Body, s: Side): void => {
    const picked = flight?.kind === 'pass' && flight.side !== s
    const stripped = !!poke && poke.side === s
    deke = null
    windup = null
    passWind = null
    // how hard it arrives on his stick (receive and settle, below)
    const arriveV = Math.hypot(puck.vx - b.vx, puck.vy - b.vy)
    const arrivingPass = flight?.kind === 'pass' && flight.side === s ? flight.passEv : undefined
    const prevSide = w.control ?? w.lastTouch
    flightKindAtGain = flight ? (flight.kind === 'pass' && flight.side === s ? 'pass' : flight.kind === 'shot' ? 'shotDeflect' : flight.side === s ? 'ownLoose' : 'oppLoose') : 'none'
    const gainKind = `${flightKindAtGain}:${flight?.kind ?? "-"}${poke ? "+poke" : ""}${fumble ? "+fumble" : ""}`
    // W3 S5: who fed him, from where (the carrier's no-gain return check)
    w.fedBy = flightKindAtGain === 'pass' && flight?.from && flight.from !== b
      ? { b: flight.from, t: now, x: flight.passEv ? flight.passEv.a.x * HALF_X : flight.from.x, y: flight.passEv ? flight.passEv.a.y * HALF_Y : flight.from.y }
      : null
    if (w.carrier !== b) w.carrierSince = now
    w.carrier = b
    puck.carrier = b
    w.control = s
    w.lastTouch = s
    propelledBy = s
    if (race && tm) {
      tm.puck.races++
      if (race.b === b) tm.puck.raceWonPredicted++
      if (race.side === s) tm.puck.raceSideWon++
    }
    race = null
    // He took it while already over the blue line, the puck still outside:
    // he is ahead of it, and carrying it in does not put him onside (the
    // possession exception is for a carrier who crosses WITH the puck).
    aheadAtGain = zoneKnown && !zoneIn.get(s) && b.x * s.a > BLUE_X + 1 ? b : null
    {
      const bp0 = bladePoint(b, now, 0)
      recv = Math.hypot(puck.x - bp0.x, puck.y - bp0.y) > RECV_SNAP ? b : null
    }
    puck.z = 0
    puck.vz = 0
    if (flight?.passEv && flight.passEv.completed === undefined as unknown as boolean) {
      // (unreachable: completed is always set at release)
    }
    if (flight?.kind === 'pass' && flight.passEv) {
      const done = flight.side === s
      flight.passEv.completed = done
      if (done && flight.to && b !== flight.to) flight.passEv.to = b.player.id
      // Scorers log an intercepted pass as a giveaway only some of the time
      // (the NHL's recorded giveaways are the egregious ones).
      if (!done) flight.passEv.interceptedBy = b.player.id
      if (!done && flight.from && rng.chance(AGENT_TUNING.interceptGiveaway)) {
        // Picked off: the passer gave it away.
        ev({ t: T(), period, type: 'giveaway', player: flight.from.player.id, pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y } })
        if (tm) tm.giveaways++
      }
      if (tm) {
        if (done) tm.passesCompleted++
        else tm.passesIntercepted++
      }
    }
    if (poke && poke.side === s && (CLEAR_STEAL.on ? poke.how !== 'forced' && now - poke.t < CLEAR_STEAL.withinS : now - poke.t < 2.5)) {
      ev({ t: T(), period, type: 'takeaway', by: poke.by.player.id, from: poke.from.player.id, pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y } })
      if (tm) tm.takeaways++
    } else if (fumble && fumble.side !== s && now - fumble.t < 2.5) {
      ev({ t: T(), period, type: 'giveaway', player: fumble.by.player.id, pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y } })
      if (tm) tm.giveaways++
    }
    poke = null
    fumble = null
    // One-timer: the receiver shoots on arrival (W3 S8: on the power play
    // only through a lane - a killer who slid into it gets a caught puck, not a shot in the shins).
    // (ZONE_PLAY: at even strength too - fired into the men in front of him it was a blocked shot and the cycle was over)
    const oneT = w.oneTimerFor === b && !(S8_DEV.pp && s.powerPlay && laneOpen(oppOf(s).skaters, b.x, b.y, s.a) < PP_LANE.oneTimer) &&
      !(ZONE_PLAY.on && !s.powerPlay && Math.hypot(s.a * GOAL_X - b.x, b.y) > ZONE_PLAY.farFt && laneOpen(oppOf(s).skaters, b.x, b.y, s.a) < ZONE_PLAY.otLane) &&
      // (nor from a sharp angle: 3-4 shots on goal a team-game came off passes to a man by the wall, 2026-12-23)
      !(ZONE_PLAY.on && !s.powerPlay && Math.atan2(Math.abs(b.y), Math.max(GOAL_X - b.x * s.a, 0.1)) * 57.3 > ZONE_PLAY.otDeg)
    // Receive and settle (constraints.ts): the puck is not his to use until it
    // is on his blade and quiet - longer off a hard pass, shorter for good
    // hands. A one-timer is caught on the release.
    if (oneT) {
      if (arrivingPass) arrivingPass.settleS = 0
    } else {
      const hands = 0.5 * r01(b.player.ratings.technical.stickhandling) + 0.5 * r01(b.player.composites.puckControl)
      const st = settleFloor(arriveV, hands)
      // (a man mid-move who gets his own puck back keeps the move's floor: it was cut short by the receive, VT12)
      if (actOf(b)?.act !== 'deke') setAct(b, 'receive', st)
      if (arrivingPass) arrivingPass.settleS = Math.round(st * 100) / 100
    }
    flight = null
    w.passTo = null
    w.flightSide = null
    w.oneTimerFor = null
    if (prevSide !== s) {
      if (tm) {
        const ls = oppOf(s)
        turnSnap = `${gainKind}@${(puck.x * s.a).toFixed(0)} | ` + ls.skaters.map((q) => `${q.player.position}:${ls.roles.get(q) ?? '?'}(${(q.x * ls.a).toFixed(0)},${(q.y * ls.a).toFixed(0)})`).join(' ')
        const tz = puck.x * s.a < -BLUE_X ? "DZ" : puck.x * s.a < BLUE_X ? "NZ" : "OZ"
        tm.dbg[`turn:${gainKind}:${tz}`] = (tm.dbg[`turn:${gainKind}:${tz}`] ?? 0) + 1
      }
      touches.length = 0
      // A possession the other side held for only an instant (a touch, a
      // bobble between frames) does not end ours: the rush we were on is
      // still the rush (the scorecard reads possession from the frames).
      const blip = prevPoss !== null && prevPoss.side === s && now - w.possSince < 0.3
      if (blip && prevPoss) {
        w.possSince = prevPoss.since
        w.possStartAdv = prevPoss.adv
      } else {
        if (prevSide) prevPoss = { side: prevSide, since: w.possSince, adv: w.possStartAdv }
        const offDeke = OPEN_DEKE.on && dekeLost !== null && dekeLost.side === prevSide && now - dekeLost.t < OPEN_DEKE.lostS
        if (CAUGHT.on && prevSide && prevSide !== s && (picked || stripped || offDeke || allIn(prevSide) > 0) && !s.powerPlay && !s.shorthanded) caught = { side: prevSide, t: now, seen: !(picked || stripped || offDeke) }
        w.possSince = now
        w.possStartAdv = puck.x * s.a
      }
    }
    touches.push({ b, side: s, t: now })
    gotAt = now
    gotHow = flightKindAtGain
    gotPos = { x: puck.x, y: puck.y }
    if (touches.length > 6) touches.shift()
    // Delayed offside: the offending side plays the puck in the zone before
    // every one of its men has cleared it (tagged up) - whistle, whoever
    // touched it, the offside man himself included (rule 83.3).
    if (w.delayedOffside === s && zoneIn.get(s)) {
      if (tm) tm.dbg["offDelayed"] = (tm.dbg["offDelayed"] ?? 0) + 1
      callOffside(s, false)
      return
    }
    // Delayed penalty: the offending side has it — whistle (in the first moments after the foul the frame loop does it, DELAYED_CALL.controlS).
    if (delayed && delayed.side === s && now - delayFrom >= DELAYED_CALL.controlS - 1e-9) {
      stopPlay(dzDot(s, puck.y), 'defensive', s, 'penalty', 'penalty', s)
      return
    }
    // (FACE_PLAY: a one-timer only with his body open to the net - turned away, he takes the pass and turns with it)
    if (oneT && puck.x * s.a > BLUE_X) {
      if (!FACE_PLAY.on || openToNet(b, s)) shoot(b, s, true)
      else {
        if (tm) tm.dbg['oneTimerTurned'] = (tm.dbg['oneTimerTurned'] ?? 0) + 1
        setAct(b, 'receive', settleFloor(arriveV, 0.5 * r01(b.player.ratings.technical.stickhandling) + 0.5 * r01(b.player.composites.puckControl)))
      }
    }
  }

  /** The puck comes free. `by`: the side whose stick / body / pads sent it (default: whoever had it). */
  const loosen = (vx: number, vy: number, side: Side | null, by?: Side | null): void => {
    if (by !== undefined) propelledBy = by
    w.carrier = null
    puck.carrier = null
    w.control = null
    puck.vx = vx
    puck.vy = vy
    flight = { kind: 'loose', side, from: null, releaseAdv: -99, untouched: false, tried: tries() }
  }

  // -------------------------------------------------------------------------
  // Passing, dumping, shooting
  // -------------------------------------------------------------------------
  /** A stick in the passing lane that a good passer lifts the puck over (a saucer). */
  /** HOUSE_STICK: the ground `s` defends in front of its own net. */
  const inHouse = (at: XY, s: Side): boolean => Math.hypot(at.x + s.a * GOAL_X, at.y) < HOUSE_STICK.ft && Math.abs(at.y) < HOUSE_STICK.halfW
  const saucerLane = (c: Body, s: Side, at: XY): boolean => {
    if (r01(c.player.ratings.technical.passing) <= 0.45) return false
    const dx = at.x - puck.x
    const dy = at.y - puck.y
    const L = Math.max(Math.hypot(dx, dy), 0.1)
    let men = 0
    for (const o of oppOf(s).skaters) {
      const t0 = ((o.x - puck.x) * dx + (o.y - puck.y) * dy) / (L * L)
      if (t0 < 0.15 || t0 > 0.85) continue
      if (Math.hypot(o.x - (puck.x + dx * t0), o.y - (puck.y + dy * t0)) < 3) men++
    }
    if (men === 0) return false
    // HOUSE_STICK: into the slot they defend he gets it over them only as his hands allow
    if (!HOUSE_STICK.on || oppOf(s).shorthanded || !inHouse(at, oppOf(s))) return true
    const p = HOUSE_STICK.saucerK * (r01(c.player.ratings.technical.passing) - 0.45) - HOUSE_STICK.saucerMan * (men - 1)
    return stableDraw(now, (c.player.id as string) + ':saucer') < p
  }
  const release = (c: Body, s: Side, at: XY, speed: number, liftIn: number, kind: 'pass' | 'dump', to?: Body, oneTimer = false, planned?: PassKind): void => {
    let lift = liftIn
    const passing = r01(c.player.ratings.technical.passing)
    const pressure = pressureOn(c, oppOf(s).skaters)
    // Aim error grows steeply as passing falls: the good passer hits the tape
    // under pressure, the poor one puts it in skates (completion shows it).
    // PASS_PLAY (Match logic 5, owner: "players 'miss' a pass a lot"): the median passer's aim was off by 0.12 rad - 5 ft wide of the
    // man on a 40 ft pass with nobody on him. Tighter for everybody; tired legs and a checker still cost him.
    const sigma = PASS_PLAY.on && kind === 'pass'
      ? (PASS_PLAY.aimBase + Math.pow(1 - passing, 1.5) * PASS_PLAY.aimSkill) * (1 + pressure * (c.x * s.a < -BLUE_X ? PASS_PLAY.aimForecheck : PASS_PLAY.aimPressure)) * (1 + (1 - c.energy) * PASS_PLAY.aimTired)
      : (0.02 + Math.pow(1 - passing, 1.5) * 0.36) * (1 + pressure * 0.8) * (kind === 'dump' ? 1.5 : 1)
    const dx = at.x - puck.x
    const dy = at.y - puck.y
    const L = Math.max(Math.hypot(dx, dy), 0.1)
    const ang = Math.atan2(dy, dx) + rng.normal(0, sigma)
    // W3 S6: never harder than a pass / rim can physically be sent (constraints.ts PUCK_SPEED)
    const sp = Math.min(speed * (1 + rng.normal(0, 0.05)), S6_DEV.bodies ? PUCK_SPEED.pass : Infinity)
    releasedAt = now
    puck.vx = Math.cos(ang) * sp
    puck.vy = Math.sin(ang) * sp
    if (lift > 0) {
      puck.z = 0.5
      puck.vz = lift
    }
    w.carrier = null
    puck.carrier = null
    w.control = null
    w.lastTouch = s
    propelledBy = s
    w.flightSide = s
    w.passTo = to ?? null
    w.oneTimerFor = oneTimer && to ? to : null
    // A stick in the lane: good passers saucer it over (the puck flies, sticks can't reach it).
    // (only when the release was a saucer's: the sweep that lifts it takes longer, constraints.ts)
    if (kind === 'pass' && lift === 0 && passing > 0.45 && (planned === undefined || planned === 'saucer')) {
      for (const o of oppOf(s).skaters) {
        const t0 = ((o.x - puck.x) * dx + (o.y - puck.y) * dy) / (L * L)
        if (t0 < 0.15 || t0 > 0.85) continue
        if (Math.hypot(o.x - (puck.x + dx * t0), o.y - (puck.y + dy * t0)) < 3) {
          lift = 6.5
          puck.z = 0.3
          puck.vz = lift
          break
        }
      }
    }
    const f: Flight = { kind, side: s, from: c, to, releaseAdv: puck.x * s.a, untouched: true, tried: tries(c) }
    if (kind === 'pass' && to) {
      const pe: PassEvent = {
        t: T(),
        period,
        type: 'pass',
        from: c.player.id,
        to: to.player.id,
        a: { x: puck.x / HALF_X, y: puck.y / HALF_Y },
        b: { x: clamp(at.x / HALF_X, -1, 1), y: clamp(at.y / HALF_Y, -1, 1) },
        completed: false,
        speedMph: Math.round(sp * 0.6818),
        kind: planned !== undefined && (planned !== 'saucer' || lift > 0) ? planned : passKind(c, to, at, s, oneTimer, lift > 0)
      }
      ev(pe)
      f.passEv = pe
      if (tm) {
        tm.passes++
        if (puck.x * s.a > 0) {
          tm.ozPasses++
          const back = (at.x - puck.x) * s.a < -6 && -(at.x - puck.x) * s.a > Math.abs(at.y - puck.y) * 0.36
          if (back) tm.ozBackPasses++
        }
      }
    } else if (tm) tm.dumps++
    void L
    flight = f
  }

  /** What kind of pass this is, for the stream (renderers animate by kind). */
  const passKind = (c: Body, to: Body, at: XY, s: Side, oneTimer: boolean, lifted: boolean): PassKind => {
    if (oneTimer) return 'oneTimerFeed'
    const dx = (at.x - puck.x) * s.a
    const dy = at.y - puck.y
    const L = Math.hypot(dx, dy)
    if (c.player.position === 'D' && to.player.position === 'D' && Math.abs(dx) < 15 && Math.abs(dy) > 15) return 'dToD'
    if (lifted) return 'saucer'
    if (L > 70 && dx > 30) return 'stretch'
    if (dx < -3 && L < 20 && realDrop(c, to, at, s.a)) return 'drop'
    return 'tape'
  }

  /** Where the goalie SHOULD be for a puck at (x,y) — the angle/depth ideal. */
  const goalieIdeal = (s: Side, x: number, y: number): XY => {
    const own = -s.a
    const gx = own * GOAL_X
    if (GOALIE_SPOT.on) {
      const c = puck.carrier
      const rush = c && oppOf(s).skaters.includes(c) ? clamp((c.vx * own - 10) / 10, 0, 1) : 0
      return goalieSpot(own, x, y, rush, r01(s.goalie.player.ratings.goalie?.positioningG ?? s.goalie.player.composites.goaltending), s.goalie)
    }
    if (x * own > GOAL_X - 0.5) return { x: gx - own * 0.9, y: y >= 0 ? NET_HALF_W - 0.4 : -(NET_HALF_W - 0.4) }
    const dx = x - gx
    const dy = y
    const d = Math.max(Math.hypot(dx, dy), 0.1)
    // Top of the crease for shots from distance, deeper in tight.
    // (GOALIE_PLAY: he comes out to challenge - the top of his crease is 6 ft
    // out - so a pass across is a real push, not a lean)
    const GP = GOALIE_PLAY
    const depth = GP.on ? (d < GP.tightFt ? GP.depthTight : clamp(GP.depthBase + (d - GP.tightFt) * GP.depthPerFt, GP.depthBase, GP.depthMax)) : d < 12 ? 1.6 : clamp(2.2 + (d - 12) * 0.08, 2.2, 4.6)
    return { x: gx + (dx / d) * depth, y: (dy / d) * depth }
  }

  const shoot = (c: Body, s: Side, oneTimer: boolean, beatGoalie = false, windupS?: number): void => {
    // (the arm is up against his own side: they had the puck, so it is dead)
    if (delayed && delayed.side === s) {
      stopPlay(dzDot(s, puck.y), 'defensive', s, 'penalty', 'penalty', s)
      return
    }
    const opp = oppOf(s)
    const a = s.a
    const from = { x: puck.x, y: puck.y }
    const geo = shotGeometry(from, a)
    // On or behind the goal line there is no shot (the net is in the way): he
    // keeps the puck and plays on - a wrap or a pass-out is his next read.
    if (geo.behind) {
      if (tm) tm.dbg['shotBehindLine'] = (tm.dbg['shotBehindLine'] ?? 0) + 1
      if (tm && beatGoalie) tm.dbg['dekeG:behindLine'] = (tm.dbg['dekeG:behindLine'] ?? 0) + 1
      return
    }
    const netX = a * GOAL_X
    const dist = Math.hypot(netX - from.x, from.y)
    const xg0 = xgAt(from.x, from.y, a)
    const tech = c.player.ratings.technical
    const pressure = pressureOn(c, opp.skaters)
    // a slapper needs its wind-up (constraints.ts): a short set is a snap or a wrister
    const slap = !oneTimer && dist > 45 && pressure < 0.3 && (windupS === undefined || windupS >= ACTION_FLOOR.shot.windup.slap - 1e-6) && rng.chance(0.45 * r01(tech.slapShot) + 0.1)
    const acc = slap ? r01(tech.slapShot) : r01(tech.wristShot)
    const shotType = (): ShotType => {
      if (oneTimer) return 'oneTimer'
      if (slap) return 'slap'
      const fx = (netX - c.x) / Math.max(dist, 1)
      const fy = -c.y / Math.max(dist, 1)
      if (c.hx * fx + c.hy * fy < 0.2) return 'backhand'
      return dist < 25 ? 'snap' : 'wrist'
    }
    // Release speed (constraints.ts): a jam or tuck in tight and a backhand
    // leave slower than a full forehand release. Speed is flight time only -
    // the outcome is decided at the release - so this changes what is seen,
    // not what is scored.
    const RS = ACTION_FLOOR.shot
    const speed = ((slap ? 118 : 96) + acc * 30 + (oneTimer ? 8 : 0)) *
      (oneTimer || slap ? 1 : S5_DEV.tightSpeed ? clamp(RS.inTightMin + (1 - RS.inTightMin) * Math.pow(Math.min(1, dist / RS.inTightFt), RS.inTightPow), RS.inTightMin, 1) : clamp(0.35 + 0.65 * (dist / RS.inTightFt), 0.35, 1)) *
      (!oneTimer && !slap && shotType() === 'backhand' ? RS.backhand : 1)
    const shotOrigin = (): ShotOrigin => {
      if (now - lastSaveAt < 2.5) return 'rebound'
      if (oneTimer) return 'oneTimer'
      if (now - s.entryAt < 6) return 'rush'
      if (c.player.position === 'D' && dist > 45) return 'point'
      if (now - gotAt < 0.6 && gotHow !== 'pass') return 'scramble'
      return 'cycle'
    }
    // docs/COUNTERS.md: the system matchup bends this kind of chance at even strength (xG and the finish together).
    const xg = s.counter && !s.powerPlay && !s.shorthanded && !s.ot && !opp.pulled ? xg0 * s.counter[shotOrigin()] : xg0
    const oddManNow = (): { attackers: number; defenders: number } => {
      const adv0 = c.x * a
      let atk = 0
      let def = 0
      for (const b of s.skaters) if (b.x * a >= adv0 - 10) atk++
      for (const o of opp.skaters) if (o.x * a > adv0) def++
      return { attackers: atk, defenders: def }
    }
    // In tight with a man on him: the defender lifts his stick / ties him up
    // before he can release (no attempt — the puck is loose).
    if (dist < 16 && !oneTimer && !beatGoalie) {
      for (const o of opp.skaters) {
        if (Math.hypot(o.x - c.x, o.y - c.y) > 3.4) continue
        const sc = rDef(o.player.ratings.defensive.stickChecking)
        const pc = r01(c.player.composites.puckControl)
        if (rng.chance(clamp(0.3 + (sc - pc) * 0.4, 0.1, 0.6))) {
          if (tm) tm.stickLifts++
          setAct(c, 'lifted', ACTION_FLOOR.stick.stickLift)
          loosen(c.vx * 0.5 + rng.float(-6, 6), c.vy * 0.5 + rng.float(-6, 6), null, opp)
          flight!.tried.set(c, now)
          return
        }
        break
      }
    }
    if (tm) {
      tm.shotAttempts++
      let nearest = 99
      let house = 0
      let bodies = 0
      for (const o of opp.skaters) {
        nearest = Math.min(nearest, Math.hypot(o.x - from.x, o.y - from.y))
        if (Math.hypot(o.x - netX, o.y) < 25) house++
        const s1 = ((o.x - from.x) * (netX - from.x) - (o.y - from.y) * from.y) / Math.max(dist, 1)
        if (s1 > 1.5 && s1 < dist - 4 && Math.abs((o.x - from.x) * from.y + (o.y - from.y) * (netX - from.x)) / Math.max(dist, 1) < 2.5) bodies++
      }
      tm.shotLog.push({ dist, nearest, house, poss: now - w.possSince, sinceEntry: now - s.entryAt, held: now - gotAt, carried: Math.hypot(from.x - gotPos.x, from.y - gotPos.y), src: now - lastSaveAt < 2.5 ? 'rebound' : gotHow, lane: laneOpen(opp.skaters, from.x, from.y, a), bodies, ang: (Math.atan2(Math.abs(from.y), Math.max(Math.abs(netX - from.x), 0.1)) * 180) / Math.PI, press: pressure, ot: oneTimer, pp: s.powerPlay, d: c.player.position === 'D', ...(windupS !== undefined ? { lead: windupS } : {}) })
    }

    // 1. Bodies in the lane.
    let blocker: Body | undefined
    const L = Math.max(dist, 1)
    const ux = (netX - from.x) / L
    const uy = -from.y / L
    for (const o of opp.skaters) {
      const s1 = (o.x - from.x) * ux + (o.y - from.y) * uy
      if (s1 < 3 || s1 > L - 5) continue
      const d0 = Math.abs(-(o.x - from.x) * uy + (o.y - from.y) * ux)
      // (at an empty net, a man down the lane steps into a long shot's path while it travels: W3 S9b)
      const d = opp.pulled ? Math.max(0, d0 - enReach(s1, speed, L)) : d0
      const pB = laneBlock(o, d, s1, L, slap, systemBlockK(opp.playbook, !opp.shorthanded && !opp.powerPlay && !opp.pulled && !s.pulled))
      if (pB > 0 && rng.chance(pB)) {
        blocker = o
        break
      }
    }
    // Traffic in front: screens (either team) near the goalie's sightline.
    let screen = 0
    for (const sk of [...s.skaters, ...opp.skaters]) {
      if (sk === c) continue
      const s1 = (sk.x - from.x) * ux + (sk.y - from.y) * uy
      if (s1 < L - 22 || s1 > L - 3) continue
      const d = Math.abs(-(sk.x - from.x) * uy + (sk.y - from.y) * ux)
      if (d < 2.5) screen++
    }
    // Tip: a stick in front of the net on the line.
    let tipper: Body | null = null
    for (const sk of s.skaters) {
      if (sk === c) continue
      // (his stick tied up in a box-out: no tip, W3 S4)
      if (actOf(sk)?.act === 'boxedOut') continue
      const dn = Math.hypot(sk.x - netX * 0.93, sk.y)
      if (dn > 12) continue
      // a stick behind the goal line, or with no angle, cannot tip it in (W3 S3)
      if (!shotGeometry({ x: sk.x, y: sk.y }, a).onNet) continue
      const s1 = (sk.x - from.x) * ux + (sk.y - from.y) * uy
      const d = Math.abs(-(sk.x - from.x) * uy + (sk.y - from.y) * ux)
      if (s1 > L - 16 && (TIP_PLAY.on ? tipReach(sk, from, ux, uy) : d < 3) && rng.chance((0.25 * r01(sk.player.ratings.technical.deflections) + 0.05) * AGENT_TUNING.tipK * (TIP_PLAY.on ? TIP_PLAY.k : 1))) tipper = sk
    }

    // A tipped shot is the tipper's (as the NHL scores it): his shot, from his
    // stick at the tip, the shooter's pass-like touch the assist.
    const tipped = tipper !== null && !blocker && rng.chance(AGENT_TUNING.tipCredit)
    const shooterB = tipped && tipper ? tipper : c
    const shotFrom = tipped && tipper ? { x: tipper.x, y: tipper.y } : from
    // A tip's event fires at the ORIGINAL release and is the tipper's: it also names the man who
    // shot it, from where and how, and how long the puck takes to reach the tipper's stick.
    const tipExtra = (): { tippedFrom?: { by: PlayerId; from: XY; shotType: ShotType; windupS?: number }; tipAfterS?: number } =>
      tipped && tipper
        ? {
          tippedFrom: { by: c.player.id, from: { x: from.x / HALF_X, y: from.y / HALF_Y }, shotType: shotType(), ...(windupS !== undefined ? { windupS: Math.round(windupS * 100) / 100 } : {}) },
          tipAfterS: Math.round((Math.hypot(shotFrom.x - from.x, shotFrom.y - from.y) / Math.max(speed, 1)) * 100) / 100
        }
        : {}
    if (tipped) touches.push({ b: c, side: s, t: now })
    let outcome: ShotPlan['outcome']
    let at: XY
    let travel: number
    let missKind: 'post' | 'high' | 'wide' | undefined
    let beat: GoalBeat | undefined
    let saveAt: XY | undefined
    let spot: ShotSpot | undefined
    let aimZ: number | undefined
    let saveWith: SaveWith | undefined
    const g = opp.goalie
    if (blocker) {
      outcome = 'block'
      at = { x: blocker.x, y: blocker.y }
      // (into his shins, his pants or his chest)
      if (SHOT_SPOT.on) aimZ = 0.3 + 2.4 * stableDraw(now + 0.53, (c.player.id as string) + ':bz')
      travel = Math.hypot(at.x - from.x, at.y - from.y)
    } else {
      const pMiss = clamp(
        AGENT_TUNING.missBase * (1.35 - acc * 0.7) * (0.75 + dist / 110) * (1 + pressure * AGENT_TUNING.missPress) * (tipper ? 1.25 : 1),
        0.08,
        0.65
      )
      // At an empty net the only question is accuracy over the distance.
      // No angle (W3 S3, owner reel S2 breakaway: "the puck went in from behind
      // the net at impossible angle"): from on or behind the goal line, or so
      // flat to it that no straight line reaches the mouth, the puck cannot be
      // on goal - it goes along the line or off the side of the net.
      // (W3 S9b: a man on him hurries it at an empty net too - the same pressure
      // term as every other shot; the empty net never asked, so a shot from the
      // slot with a backchecker on his hip went in 95% of the time, NHL ~72%)
      const miss = !geo.onNet || (opp.pulled ? rng.chance(clamp((1 - enIn(dist)) * (1 + pressure * 0.35), 0, 0.95)) : rng.chance(pMiss))
      if (tm) tm.unblocked++
      if (miss) {
        outcome = 'miss'
        // (no angle: it goes off the near side of the net, never across the mouth)
        const wide = (geo.onNet ? (rng.chance(0.5) ? 1 : -1) : from.y < 0 ? -1 : 1) * rng.float(NET_HALF_W + 1, NET_HALF_W + 9)
        at = { x: netX, y: wide }
        travel = Math.hypot(at.x - from.x, at.y - from.y)
        if (tm) tm.missed++
        const r = rng.next()
        missKind = r < 0.08 ? 'post' : r < 0.38 ? 'high' : 'wide'
        // (how high it goes by: a stable draw, the match dice untouched - over the bar, off the iron, or wide at any height)
        if (SHOT_SPOT.on) {
          const dz = stableDraw(now + 0.53, (shooterB.player.id as string) + ':mz')
          aimZ = missKind === 'high' ? 4.4 + 1.2 * dz
            : missKind === 'post' ? (stableDraw(now, c.player.id as string) < NEAR_MISS.barShare ? 3.95 : 0.3 + 1.5 * dz)
            : 2.4 * dz * dz
        }
        // W3 S6: off the post it rings off the iron (resolveShot), so it goes to the post
        if (S6_DEV.misses && missKind === 'post' && geo.onNet) {
          at = { x: netX, y: Math.sign(wide) * (NET_HALF_W + 0.15) }
          travel = Math.hypot(at.x - from.x, at.y - from.y)
        }
        ev({
          t: T(),
          period,
          type: 'missedShot',
          shooter: shooterB.player.id,
          from: { x: shotFrom.x / HALF_X, y: shotFrom.y / HALF_Y },
          target: { x: a, y: clamp(wide / HALF_Y, -1, 1) },
          result: r < 0.08 ? 'post' : r < 0.38 ? 'high' : 'wide',
          // (the iron: a stable draw off the release, so the sim's dice are untouched)
          ...(r < 0.08 ? { iron: stableDraw(now, c.player.id as string) < NEAR_MISS.barShare ? ('crossbar' as const) : ('post' as const) } : {}),
          shotType: tipped ? 'tip' : shotType(),
          speedMph: Math.round(speed * 0.6818),
          ...(windupS !== undefined && !tipped ? { windupS: Math.round(windupS * 100) / 100 } : {}),
          ...tipExtra()
        })
      } else {
        // On target: the goalie's read decides it.
        const ideal = goalieIdeal(opp, from.x, from.y)
        const err = Math.hypot(g.x - ideal.x, g.y - ideal.y)
        const gMoving = speedOf(g)
        const gRatings = g.player.ratings.goalie
        const goalieSkill = g.player.composites.goaltending
        // Shooter vs goalie on one scale (relative, so a league whose ratings
        // all sit lower or higher still scores NHL goals).
        const lvl = LEVEL.offset + 66.5
        const finish = clamp(1 + (c.player.composites.scoring - lvl) / 50 - (goalieSkill - (lvl + 6.5)) / 110, 0.4, 1.8)
        const cf = s.sim.team.coachFit === undefined ? 1 : coachFitMultiplier(s.sim.team.coachFit)
        // The geometry (GOALIE_PLAY): what his body leaves open from the puck,
        // over what it would leave from his set spot, and is he still travelling.
        const GP = GOALIE_PLAY
        const opn = netOpen(shotFrom, a, g.x, g.y, GP.halfW)
        const opn0 = netOpen(shotFrom, a, ideal.x, ideal.y, GP.halfW)
        const gap = clamp((opn.lo + opn.hi - opn0.lo - opn0.hi) / opn.total, 0, 1)
        // (his speed ACROSS the shot line, ft/s)
        const gLat = Math.abs(-g.vx * uy + g.vy * ux)
        const gDown = actOf(g)?.act === 'save'
        const onRebound = now - lastSaveAt < 1.6
        let eff = xg
        if (GP.on) {
          eff *= GP.finishK
          eff *= 1 + GP.openK * gap // the net he has left open
          eff *= 1 + GP.moveK * clamp(gLat / 12, 0, 1) // in motion: he cannot set
          if (onRebound) eff *= gDown ? GP.downK : 1.1 // still down from the first save
        } else {
          eff *= 1 + clamp(err, 0, 5) * 0.12 // caught out of position
          if (oneTimer && gMoving > 5) eff *= 1.35 // across the royal road, goalie moving
          if (onRebound) eff *= 1.3 // rebound, goalie scrambling
        }
        eff *= 1 + Math.min(screen, 2) * AGENT_TUNING.screenXg // can't see it
        // SHARP_ANGLE (owner: "shots from that close to the boards should have a lower chance of going in"): from a sharp angle
        // the goalie on his post covers the near side whatever the open-net / moving reads say - past `fromDeg` the finish
        // falls to `minK` at `toDeg` (it scored 5.1% from there, a fifth of all goals, against an NHL ~3%)
        if (SHARP_ANGLE.on && !opp.pulled) {
          const sdx = Math.abs(a * GOAL_X - shotFrom.x)
          const sAng = (Math.atan2(Math.abs(shotFrom.y), Math.max(sdx, 0.01)) * 180) / Math.PI
          if (sAng > SHARP_ANGLE.fromDeg) eff *= 1 - (1 - SHARP_ANGLE.minK) * clamp((sAng - SHARP_ANGLE.fromDeg) / (SHARP_ANGLE.toDeg - SHARP_ANGLE.fromDeg), 0, 1)
        }
        // A man ON him in tight (SHOT_CONTEST): his stick and body are on the shooter's hands - hurried, lifted, off balance.
        if (SHOT_CONTEST.on && !tipped && !opp.pulled && dist < SHOT_CONTEST.inFt) {
          let cd = Infinity
          for (const o of opp.skaters) if (o.stun <= 0) cd = Math.min(cd, Math.hypot(o.x - c.x, o.y - c.y))
          if (cd < SHOT_CONTEST.onFt) eff *= 1 - SHOT_CONTEST.k * clamp((SHOT_CONTEST.onFt - cd) / (SHOT_CONTEST.onFt - SHOT_CONTEST.fullFt), 0, 1)
          if (tm && cd < SHOT_CONTEST.onFt) tm.dbg['shotContested'] = (tm.dbg['shotContested'] ?? 0) + 1
        }
        if (tipper) eff *= 1.4
        else if (ALONE.on && !opp.pulled && dist < ALONE.ft && now - gotAt >= ALONE.holdS && opp.skaters.every((o) => o.stun > 0 || Math.hypot(a * GOAL_X - o.x, o.y) > Math.hypot(a * GOAL_X - c.x, c.y))) {
          eff *= 1 + (ALONE.k - 1) * clamp((Math.min(...opp.skaters.map((o) => (o.stun > 0 ? 99 : Math.hypot(o.x - c.x, o.y - c.y)))) - ALONE.backFt) / (ALONE.roomFt - ALONE.backFt), 0.25, 1)
          if (tm) tm.dbg['alone'] = (tm.dbg['alone'] ?? 0) + 1
        }
        // in the right place and still beaten: what opened him (goalieBeat.ts)
        let room = Infinity
        for (const o of opp.skaters) if (o.stun <= 0) room = Math.min(room, Math.hypot(o.x - c.x, o.y - c.y))
        const b1 = bearing(a, shotFrom.x, shotFrom.y)
        let swing = 0
        for (const q of goalieTrail.get(opp.sim) ?? []) swing = Math.max(swing, (Math.abs(q.b - b1) * 180) / Math.PI)
        const op = opened({ swing, push: gLat, screens: screen, tipped: !!tipper, work: goalieWork.get(opp.sim) ?? 0, room, dist, short: s.powerPlay })
        if (!opp.pulled) {
          eff *= op.k
          if (tm) for (const [k, v] of Object.entries(op)) tm.dbg['open:' + k] = (tm.dbg['open:' + k] ?? 0) + v
        }
        if (beatGoalie && GP.on) eff *= GP.dekeK // he went with the fake: the finish is into the side he left
        if (beatGoalie && !GP.on) eff *= DEKE.beatG // he bit on the deke: the net is open (GOALIE_PLAY: the geometry says so)
        if (slap) eff *= 1.05
        void gRatings
        void gMoving
        const strength = s.powerPlay ? AGENT_TUNING.ppFinishK : 1
        const loaded = ctx.loadedMan ? ((shooterB.player.id as string) === ctx.loadedMan.id ? ctx.loadedMan.k : ctx.loadedMan.rest) : 1
        const pGoal = opp.pulled
          ? 1
          : clamp(
              eff * AGENT_TUNING.finishK * finish * cf * opp.sim.goalieNight * (ctx.scoringMult ?? 1) * loaded * strength,
              0.004,
              0.9
            )
        const goal = rng.chance(pGoal)
        outcome = goal ? 'goal' : 'save'
        // Where it goes. A goal goes in where he is NOT: through the bigger
        // opening his body leaves from the puck (it went in on a random spot
        // of the mouth, through him as often as not). A save meets him on his
        // own line, a reach to one side of his middle.
        const gFwd = Math.max((g.x - shotFrom.x) * a, 0.1)
        const nFwd = Math.max((netX - shotFrom.x) * a, 0.3)
        /** his middle, projected from the puck onto the goal line */
        const gOnLine = shotFrom.y + ((g.y - shotFrom.y) * nFwd) / gFwd
        let yGoal = 0
        if (goal) {
          const r = rng.next()
          const noDaylight = opn.lo + opn.hi < opn.total * 0.06
          // (between his legs: more of them while he is pushing)
          const five = 0.12 + (GOALIE_BEAT.on ? GOALIE_BEAT.fiveHole * Math.min(1, op.push / GOALIE_BEAT.pushK) : 0)
          if (opp.pulled) yGoal = (r * 2 - 1) * 1.6
          else if (noDaylight) {
            // no daylight either side of him: it beats him clean, just inside a post (or through him)
            const sideY = gOnLine > 0 ? -1 : 1
            yGoal = r < five ? clamp(gOnLine, -1.2, 1.2) : (r < 0.75 ? sideY : -sideY) * (NET_HALF_W - 0.5 - r * 0.5)
          } else yGoal = (opn.hi * (0.7 + r * 0.6) > opn.lo ? opn.yHi : opn.yLo) + (r - 0.5) * 0.4
          yGoal = clamp(yGoal, -NET_HALF_W + 0.4, NET_HALF_W - 0.4)
          // (Match logic 3: a goalie on the move ends his push where he is going; a goal picked near that spot goes in
          // behind him, on the side he left. With the quicker skating, one goal in four read "through his middle" -
          // moving goals where he arrived on the puck's line. The five-hole picked above stays one.)
          if (GOALIE_PLAY.on && !opp.pulled && !(noDaylight && r < five) && Math.abs(g.vy) > 2) {
            const tF = Math.hypot(netX - shotFrom.x, shotFrom.y) / Math.max(speed, 40)
            const gPred = gOnLine + clamp(g.vy * (tF + 0.15), -4, 4)
            if (Math.abs(yGoal - gPred) < 0.9) yGoal = clamp(gPred - Math.sign(g.vy) * 1.6, -NET_HALF_W + 0.4, NET_HALF_W - 0.4)
          }
          const how: GoalBeat['how'] = opp.pulled ? 'emptyNet'
            : beatGoalie ? 'deked'
            : tipped ? 'tipped'
            : onRebound && gDown ? 'downAndOut'
            : gap >= GP.movingGap || (gLat >= GP.movingFtS && gap > 0.03) || op.cross + op.push > Math.max(0.3, op.screen) ? 'moving'
            : screen > 0 ? 'screened'
            : 'cleanBeat'
          beat = { how, side: yGoal >= gOnLine ? 1 : -1, goalieOffFt: Math.round(err * 10) / 10, y: Math.round((yGoal / HALF_Y) * 1000) / 1000 }
        } else if (!opp.pulled) {
          // (a save: inside his reach, mostly the side he is moving to)
          const r = rng.next()
          const reach = GP.halfW * (0.25 + 0.75 * r)
          const sgn = Math.abs(g.vy) > 2 ? Math.sign(g.vy) * (r < 0.8 ? 1 : -1) : rng.chance(0.5) ? 1 : -1
          if (GOALIE_SPOT.on) {
            // (across the shot's line and out in front of him, where a glove or a pad is: not in the middle of his body)
            const L = Math.max(Math.hypot(shotFrom.x - g.x, shotFrom.y - g.y), 0.1), fx = (shotFrom.x - g.x) / L, fy = (shotFrom.y - g.y) / L
            const k = sgn * reach * (gFwd > 3 ? 1 : 0.4) * (fx < 0 ? -1 : 1), out = Math.min(GOALIE_SPOT.front, L * 0.4)
            saveAt = { x: g.x + fx * out - fy * k, y: g.y + fy * out + fx * k }
          } else saveAt = { x: g.x, y: g.y + sgn * reach * (gFwd > 3 ? 1 : 0.4) }
        }
        at = goal
          // (a tip goes in on the line from the tip, W3 S6: from the shooter's
          // spot a tip at a sharp angle read as crossing outside the post)
          ? goalPath(shotFrom, a, yGoal)
          : saveAt ?? { x: g.x, y: g.y }
        const yAim = goal ? yGoal : clamp(shotFrom.y + (((saveAt?.y ?? g.y) - shotFrom.y) * nFwd) / gFwd, -NET_HALF_W, NET_HALF_W)
        travel = Math.hypot(at.x - from.x, at.y - from.y)
        // WORK-QUEUE W (shotSpot.ts): the spot on the net, drawn consistent with the call just made, and how high
        // it is when it gets there. Stable draws: the match dice are untouched.
        if (SHOT_SPOT.on) {
          const sid = shooterB.player.id as string
          if (opp.pulled) aimZ = 0.9 * stableDraw(now + 0.71, sid + ':sz')
          else {
            const side = spotSide(goal ? yGoal - gOnLine : (saveAt?.y ?? g.y) - g.y, a)
            const sDist = Math.hypot(netX - shotFrom.x, shotFrom.y)
            spot = pickSpot(
              { acc, dist: sDist, shotType: tipped ? 'tip' : shotType(), screen, goalieDown: onRebound && gDown, point: c.player.position === 'D' && dist > 45, deke: beatGoalie },
              goal,
              pGoal,
              side,
              stableDraw(now + 0.37, sid + ':spot')
            )
            aimZ = spotHeight(spot, stableDraw(now + 0.71, sid + ':sz'))
            if (!goal) saveWith = saveWithFor(spot, side)
          }
        }
        // Shot on goal: the stream's 'shot' event (danger drives renderer drama).
        ev({
          t: T(),
          period,
          type: 'shot',
          shooter: shooterB.player.id,
          from: { x: shotFrom.x / HALF_X, y: shotFrom.y / HALF_Y },
          target: { x: a, y: Math.round((yAim / HALF_Y) * 1000) / 1000 },
          danger: clamp(eff / 0.25, 0, 1),
          ...(opp.pulled ? {} : { goalieOffFt: Math.round(err * 10) / 10, goalieGap: Math.round(gap * 100) / 100 }),
          shotType: tipped ? 'tip' : shotType(),
          speedMph: Math.round(speed * 0.6818),
          origin: shotOrigin(),
          oddMan: oddManNow(),
          ...(windupS !== undefined && !tipped ? { windupS: Math.round(windupS * 100) / 100 } : {}),
          ...tipExtra(),
          ...(spot && aimZ !== undefined ? { spot, spotZ: aimZ } : {})
        })
        const st = stat(ctx, shooterB.player.id)
        st.shots++
        if (!opp.pulled) {
          const gs = stat(ctx, g.player.id)
          gs.shotsAgainst++
          gs.xgAgainst = (gs.xgAgainst ?? 0) + xg
        }
        if (tm) {
          tm.shotsOnGoal++
          tm.shotDanger += clamp(eff / 0.25, 0, 1)
          if (oneTimer) tm.oneTimers++
          if (now - s.entryAt < 6) tm.rushShots++
        }
      }
      const st = stat(ctx, shooterB.player.id)
      st.xg = (st.xg ?? 0) + xg
      // Expected assist: the last teammate to touch it set this chance up.
      const setup = [...touches].reverse().find((tc) => tc.side === s && tc.b !== shooterB)
      if (setup) {
        const fs = stat(ctx, setup.b.player.id)
        fs.xA = (fs.xA ?? 0) + xg
      }
    }
    // W3 S9: a tip is two legs - the shot to the tipper's stick, then off it to
    // where it ends up (it flew straight from the shooter to the net before: a
    // tip from a sharp angle crossed the goal line outside the post, VT19).
    const tipVia = tipped && Math.hypot(shotFrom.x - from.x, shotFrom.y - from.y) > 1 ? { x: shotFrom.x, y: shotFrom.y } : null
    const viaAt = tipVia ? Math.hypot(tipVia.x - from.x, tipVia.y - from.y) : 0
    if (tipVia) travel = viaAt + Math.hypot(at.x - tipVia.x, at.y - tipVia.y)
    if (tm && beatGoalie) {
      const k = `dekeG:${outcome}${outcome === 'miss' && !geo.onNet ? ':noAngle' : ''}`
      tm.dbg[k] = (tm.dbg[k] ?? 0) + 1
    }
    const aim = tipVia ?? at
    const ang = Math.atan2(aim.y - from.y, aim.x - from.x)
    puck.vx = Math.cos(ang) * speed
    puck.vy = Math.sin(ang) * speed
    puck.z = 0
    puck.vz = 0
    w.carrier = null
    puck.carrier = null
    w.control = null
    w.lastTouch = s
    propelledBy = s
    if (tm) tm.shotLog[tm.shotLog.length - 1]!.out = outcome
    // the follow-through: no new action for a beat (constraints.ts)
    setAct(c, 'release', ACTION_FLOOR.shot.followThrough)
    w.flightSide = s
    w.passTo = null
    w.oneTimerFor = null
    flight = {
      kind: 'shot',
      side: s,
      from: c,
      releaseAdv: puck.x * a,
      untouched: true,
      tried: tries(c),
      shot: { outcome, shooter: shooterB, side: s, blocker, at, travel, travelled: 0, from: shotFrom, xg, rebound: now - lastSaveAt < 1.6, miss: missKind, speed, ...(tipVia ? { via: tipVia, viaAt } : {}), beat, saveAt, gAt0: { x: opp.goalie.x, y: opp.goalie.y }, gLat0: Math.abs(-opp.goalie.vx * uy + opp.goalie.vy * ux), spot, aimZ, saveWith }
    }
  }

  /**
   * W3 S6: a rebound comes off the goalie physically. The save itself was
   * decided at the release (xG); here the puck meets the save surface - a pad
   * (most saves), the blocker (steered wide) or the chest (dies in front of
   * him), each a row of constraints.ts PUCK_SURFACE - squared to the shooter
   * and angled by the goalie's rebound control toward the boards, and leaves
   * with the speed the shot and the surface give it (a hard shot off a pad
   * kicks out further than a soft one; never faster than it came in).
   */
  function physicalRebound(sp: ShotPlan, g: Body, rc: number, opp: Side): void {
    const a = sp.side.a
    let vx = puck.vx
    let vy = puck.vy
    let V = Math.hypot(vx, vy)
    // the face squared to the shooter
    let nx = sp.from.x - g.x
    let ny = sp.from.y - g.y
    const nl = Math.max(Math.hypot(nx, ny), 1e-6)
    nx /= nl
    ny /= nl
    if (V < 1) {
      V = sp.speed ?? 60
      vx = -nx * V
      vy = -ny * V
    } else if (GOALIE_SPOT.on) {
      // (the pad or the hand that is out there squares to the puck coming at it, not his middle to the shooter: a shot from
      // close in to his side glanced off at nearly its own speed)
      nx = -vx / V
      ny = -vy / V
    }
    const u = rng.next()
    // (WORK-QUEUE W: the save type follows the height - glove and chest drop it in front, the blocker steers it wide, a pad or the stick kicks it out)
    const surface = SHOT_SPOT.on && sp.saveWith ? reboundSurface(sp.saveWith) : u < REBOUND.chest ? 'chest' : u < REBOUND.chest + REBOUND.blocker ? 'blocker' : 'pad'
    // steer toward the boards on the side the shot came from (a shot from the middle: either way)
    const away = Math.abs(sp.from.y) > 4 ? Math.sign(sp.from.y) : rng.chance(0.5) ? 1 : -1
    const deg = surface === 'chest'
      ? rng.normal(0, REBOUND.chestSd)
      : surface === 'blocker'
        ? REBOUND.blockerDeg + rng.normal(0, REBOUND.sd)
        : (SECOND_SHOTS.on ? SECOND_SHOTS.padDeg + rc * SECOND_SHOTS.padCtrlDeg : REBOUND.padDeg + rc * REBOUND.padCtrlDeg) + rng.normal(0, REBOUND.sd * (1.3 - rc * 0.6))
    // (a reflection turns the puck twice the face's angle: past 40° it would kick back at the goal line)
    const th = (clamp(deg, -15, SECOND_SHOTS.on ? SECOND_SHOTS.maxDeg : REBOUND.maxDeg) * Math.PI) / 180
    // rotate the face normal by th, the sense that turns it toward `away` (in y)
    const c0 = Math.cos(th)
    const s0 = Math.sin(th)
    const p1 = { x: nx * c0 - ny * s0, y: nx * s0 + ny * c0 }
    const p2 = { x: nx * c0 + ny * s0, y: -nx * s0 + ny * c0 }
    const f0 = p1.y * away >= p2.y * away ? p1 : p2
    const fx = f0.x
    const fy = f0.y
    puck.vx = vx
    puck.vy = vy
    puck.z = 0
    puck.vz = 0
    const c = puckBounce(puck, -fx, -fy, surface)
    if (c) notePuckContact(c)
    if (!c) {
      // a glancing touch it hardly changed: it dies off him
      puck.vx = fx * 4
      puck.vy = fy * 4
    }
    const ox = puck.vx
    const oy = puck.vy
    const ol = Math.max(Math.hypot(ox, oy), 1e-6)
    // it leaves from where it met him (no jump to a spot off his pads: VT20)
    let x = puck.x
    const y = puck.y
    // never inside the net
    if (x * a > GOAL_X - 0.6 && Math.abs(y) < NET_HALF_W + 0.6) x = a * (GOAL_X - 0.6)
    puck.x = x
    puck.y = y
    loosen(ox, oy, null, opp)
    if (tm) tm.puck.maxSpeed['rebound'] = Math.max(tm.puck.maxSpeed['rebound'] ?? 0, Math.round(ol * 10) / 10)
    if (tm) tm.dbg['rebound:' + surface] = (tm.dbg['rebound:' + surface] ?? 0) + 1
  }

  const resolveShot = (f: Flight): void => {
    const sp = f.shot!
    // A keyframe where the shot meets the pads / the blocker / the net: a shot
    // is over in a tenth of a second, inside one 4 Hz frame, and the picture
    // would otherwise draw the puck from the blade straight to the rebound
    // (VT3 flight: close-range rebound shots read as nothing; W3 S2).
    if (now > lastFrameT + 1e-6) emitFrame()
    // (it met the pads / the net / the glass at its height: from here the puck is on the ice again, unless it went over)
    puck.z = 0
    puck.vz = 0
    const s = sp.side
    const opp = oppOf(s)
    const a = s.a
    if (sp.outcome === 'block' && sp.blocker) {
      // (near misses: a block well out from the shooter is a man who laid out in the lane)
      const dive = Math.hypot(sp.blocker.x - sp.from.x, sp.blocker.y - sp.from.y) >= NEAR_MISS.diveFt && speedOf(sp.blocker) >= NEAR_MISS.diveV
      ev({ t: T(), period, type: 'blockedShot', shooter: sp.shooter.player.id, blocker: sp.blocker.player.id, pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y }, ...(dive ? { dive: true } : {}) })
      if (tm) tm.blocked++
      lastBlockAt = now
      if (SECOND_SHOTS.on) {
        const out = (rng.float(SECOND_SHOTS.blockDegLo, SECOND_SHOTS.blockDegHi) * Math.PI) / 180
        const v = rng.float(SECOND_SHOTS.blockLo, SECOND_SHOTS.blockHi)
        // (toward the boards he is nearer; from the middle, either way)
        const sy = Math.abs(puck.y) > 6 ? Math.sign(puck.y) : rng.chance(0.5) ? 1 : -1
        loosen(-a * Math.cos(out) * v, sy * Math.sin(out) * v, s, opp)
      } else loosen(-a * rng.float(8, 26), rng.float(-14, 14), s, opp)
      maybeHurt(sp.blocker, 'block', sp.shooter)
      return
    }
    if (sp.outcome === 'miss') {
      // Wide: the puck carries on, live, around the boards.
      flight = { kind: 'loose', side: s, from: sp.shooter, releaseAdv: sp.from.x * a, untouched: true, tried: tries() }
      if (S6_DEV.misses && sp.miss === 'post' && Math.abs(Math.abs(sp.at.y) - NET_HALF_W) < 0.5) {
        // W3 S6: off the post. The iron is a 2.4-inch pipe: the normal at the
        // contact points from the post to where the puck met it (the far side
        // of the pipe from the shooter, a little outside it), and it rings out.
        const py = Math.sign(sp.at.y) * NET_HALF_W
        let nx = sp.from.x - a * GOAL_X
        let ny = sp.from.y - py
        const nl = Math.max(Math.hypot(nx, ny), 1e-6)
        nx /= nl
        ny /= nl
        // the puck catches the outside half of the pipe (it missed): turn the normal outward
        const qx = nx
        const qy = ny + Math.sign(sp.at.y) * 0.45
        const ql = Math.hypot(qx, qy)
        const c = puckBounce(puck, -qx / ql, -qy / ql, 'post')
        if (c) notePuckContact(c)
        puck.x = a * GOAL_X - a * 0.4
        puck.y = py + Math.sign(sp.at.y) * 0.3
      } else if (S6_DEV.misses && sp.miss === 'high') {
        // over the net: in the air into the glass behind it (deader), then it drops
        puck.z = rng.float(4.2, 6.5)
        puck.vz = rng.float(-2, 3)
      }
      return
    }
    // A shot on goal during a delayed offside: the play is stopped (rule 83.3),
    // the faceoff in the offending side's end. Not a shot on goal, no goal.
    if (w.delayedOffside === s && zoneIn.get(s)) {
      stat(ctx, sp.shooter.player.id).shots--
      if (!opp.pulled) {
        const gs = stat(ctx, opp.goalie.player.id)
        gs.shotsAgainst--
        gs.xgAgainst = (gs.xgAgainst ?? 0) - sp.xg
      }
      if (tm) {
        tm.shotsOnGoal--
        tm.offsides++
        tm.dbg['offShotOnGoal'] = (tm.dbg['offShotOnGoal'] ?? 0) + 1
      }
      stopPlay(dzDot(s, puck.y), 'defensive', s, 'offside', 'offsideShot', s)
      return
    }
    const g = opp.goalie
    if (sp.outcome === 'goal') {
      s.sim.goals++
      const gs = opp.pulled ? null : stat(ctx, g.player.id)
      if (gs) gs.goalsAgainst++
      netAtGoal(ctx, s.sim, opp.sim, period, clock)
      stat(ctx, sp.shooter.player.id).goals++
      // Assists: the last two teammates to touch it before the scorer.
      const assists: PlayerId[] = []
      for (let i = touches.length - 1; i >= 0 && assists.length < 2; i--) {
        const tc = touches[i]
        if (tc.side !== s) break
        if (tc.b === sp.shooter) continue
        if (!assists.includes(tc.b.player.id)) assists.push(tc.b.player.id)
      }
      const onIceIds = new Set(s.skaters.map((b) => b.player.id))
      const credited = assists.filter((id) => onIceIds.has(id) || true)
      if (credited.length === 0 && touches.length === 0 && sp.shooter !== s.goalie) {
        // Off a faceoff scramble: fall back to the shared assist model.
        credited.push(...pickAssists(rng, s.sim.unit.skaters, sp.shooter.player.id))
      }
      for (const id of credited) stat(ctx, id).assists++
      // (a penalty that ran out within this very frame is over: the frame's own check comes after the shot)
      for (const x of sides) if (x.sim.penalties.some((q) => q.expiresAt <= absBase + clock)) x.sim.penalties = x.sim.penalties.filter((q) => q.expiresAt > absBase + clock)
      const strength = opp.pulled ? 'en' : opp.sim.shorthanded(s.sim) ? 'pp' : s.sim.shorthanded(opp.sim) ? 'sh' : 'ev'
      if (strength !== 'pp') {
        for (const b of s.skaters) stat(ctx, b.player.id).plusMinus += 1
        for (const b of opp.skaters) stat(ctx, b.player.id).plusMinus -= 1
      }
      puck.x = a * (GOAL_X + 1.8)
      puck.y = clamp(puck.y, -2.5, 2.5)
      ev({ t: T(), period, type: 'goal', scorer: sp.shooter.player.id, assists: credited, strength, pos: { x: sp.from.x / HALF_X, y: sp.from.y / HALF_Y }, ...(sp.beat ? { beat: sp.beat } : {}), ...(sp.spot && sp.aimZ !== undefined ? { spot: sp.spot, spotZ: sp.aimZ } : {}) })
      ev({ t: T(), period, type: 'whistle', reason: 'goal', detail: 'goal', team: s.sim.team.id, pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y } })
      atStop()
      if (tm) {
        tm.goals++
        tm.stoppages.goal++
      }
      if (strength === 'pp') opp.sim.clearEarliestPenalty(absBase + clock)
      // A goal while the arm is up wipes out the minor being called. On a power play it ends the one being served instead, and the
      // new one is called (rule 15.3).
      if (delayed && tm) tm.dbg['delay:goals'] = (tm.dbg['delay:goals'] ?? 0) + 1
      if (DELAYED_CALL.on && delayed && strength === 'pp' && !suddenDeath) assessDelayed()
      delayed = null
      delayFrom = -1
      if (suddenDeath) {
        ended = true
        return
      }
      deadAt = { x: puck.x, y: puck.y }
      w.carrier = null
      puck.carrier = null
      w.control = null
      flight = null
      puck.vx = puck.vy = 0
      if (sp.shooter === s.goalie) {
        const far = Math.max(0, ...s.skaters.map((b) => Math.hypot(b.x + a * (GOAL_X - GOALIE_SCORED.outFt), b.y)))
        const until = now + clamp(far / GOALIE_SCORED.v + GOALIE_SCORED.stayS, GOALIE_SCORED.least, GOALIE_SCORED.most)
        celebration = { scorer: sp.shooter, side: s, flyAt: until + 1, tapAt: until + 1, until }
      } else celebration = { scorer: sp.shooter, side: s, flyAt: now + GOAL_HUG_S, tapAt: now + GOAL_HUG_S + GOAL_GO_S, until: now + GOAL_HUG_S + GOAL_GO_S + GOAL_TAPS_S }
      startSurge(s, MOMENTUM_PUSH.goalS, 'goal')
      return
    }
    // Save.
    stat(ctx, g.player.id).saves++
    lastSaveAt = now
    const rc = r01(g.player.ratings.goalie?.reboundControl ?? g.player.composites.goaltending)
    let traffic = 0
    for (const b of s.skaters) if (Math.hypot(b.x - a * GOAL_X, b.y) < 13) traffic++
    let threat = false
    for (const b of s.skaters) if (Math.hypot(b.x - a * GOAL_X, b.y) < SECOND_SHOTS.freezeFt) threat = true
    const pFreeze0 = SECOND_SHOTS.on
      ? clamp((SECOND_SHOTS.freezeBase + rc * SECOND_SHOTS.freezeRc + (sp.rebound ? 0.08 : 0)) * (threat ? 1 : SECOND_SHOTS.freezeAlone), 0.04, 0.5)
      : clamp(0.17 + rc * 0.16 - traffic * 0.03 + (sp.rebound ? 0.08 : 0), 0.06, 0.5)
    // (WORK-QUEUE W: a glove save he catches, a pad save he kicks out - mean-preserving over the league's save mix)
    const pFreeze = SHOT_SPOT.on && sp.saveWith ? clamp(pFreeze0 * freezeK(sp.saveWith), 0.04, 0.85) : pFreeze0
    const freeze = rng.chance(pFreeze)
    // (the slide round the shot: what he covered in its flight plus the push he was already in when it left, over `slideS`)
    const across = sp.gAt0 ? Math.round((Math.abs(g.y - sp.gAt0.y) + (sp.gLat0 ?? 0) * NEAR_MISS.slideS) * 10) / 10 : 0
    ev({ t: T(), period, type: 'save', goalie: g.player.id, rebound: !freeze, pos: { x: g.x / HALF_X, y: g.y / HALF_Y }, at: { x: puck.x / HALF_X, y: puck.y / HALF_Y }, ...(across >= NEAR_MISS.acrossFt ? { across } : {}), ...(sp.spot ? { spot: sp.spot } : {}), ...(sp.saveWith ? { saveWith: sp.saveWith } : {}) })
    if (tm) tm.saves++
    // The shot / save pair (constraints.ts): the goalie's reaction holds him
    // on his spot - no push to a new one until it runs out.
    setAct(g, 'save', freeze ? ACTION_FLOOR.goalie.freeze : ACTION_FLOOR.goalie.saveReaction)
    if (freeze) {
      puck.x = g.x
      puck.y = g.y
      stopPlay(dzDot(opp, puck.y), zoneOf(dzDot(opp, puck.y), s), opp, 'goalieFreeze', 'goalieFreeze', opp)
      return
    }
    if (S6_DEV.rebound) {
      physicalRebound(sp, g, rc, opp)
      if (flight) flight.tried = tries(g)
      return
    }
    // Rebound: into the slot (a poor rebound) or steered to a corner.
    const poor = rng.chance(0.47 - rc * 0.28)
    const out = -a
    puck.x = g.x + out * 1.5
    puck.y = g.y
    if (poor) {
      loosen(out * rng.float(16, 34), rng.float(-14, 14), null, opp)
    } else {
      const side = rng.chance(0.5) ? 1 : -1
      loosen(out * rng.float(2, 8), side * rng.float(18, 32), null, opp)
    }
    if (flight) flight.tried = tries(g)
  }

  // -------------------------------------------------------------------------
  // Penalties
  // -------------------------------------------------------------------------
  /** How readily this man fouls: his discipline, his team's aggression, the night (1 = an ordinary man). */
  const foulLean = (d: Body, s: Side): number =>
    (d.player.composites.penaltyProne / 50) * (1.4 - r01(d.player.ratings.mental.discipline) * 0.8) * sliderMult(s.tactics.aggressiveness, 0.6, 1.5) * (1 + (ctx.intensity ?? 0) * 0.3)
  /** Down he goes (constraints.ts TRIP_FALL): the puck runs on ahead of him, he slides after it. */
  const tripped = (c: Body, call: DelayedPenalty): void => {
    call.fell = { playT: P(), pos: { x: c.x / HALF_X, y: c.y / HALF_Y }, vel: { x: Math.round(c.vx * 10) / 10, y: Math.round(c.vy * 10) / 10 } }
    c.stun = Math.max(c.stun, TRIP_FALL.downS)
    setAct(c, 'down', TRIP_FALL.downS)
    downUntil.set(c, now + TRIP_FALL.downS)
    loosen(c.vx * TRIP_FALL.puckK, c.vy * TRIP_FALL.puckK, null)
    flight!.tried.set(c, now)
    hitKey = true
  }
  /** The price of a stick foul (constraints.ts FOUL_COST): held up, off balance, and off the puck where the stick took it. */
  const pays = (c: Body, infraction: string): void => {
    const cost = FOUL_COST.kinds[infraction]
    if (!FOUL_COST.on || !cost || c.stun > 0) return
    c.stun = cost.s
    setAct(c, 'stagger', cost.s)
    heldBy.set(c, { until: now + cost.s, drag: cost.drag })
    if (cost.puck !== undefined && w.carrier === c) {
      loosen(c.vx * cost.puck, c.vy * cost.puck, null)
      flight!.tried.set(c, now)
    }
    hitKey = true
  }
  const heldBy = new Map<Body, { until: number; drag: number }>()
  const callPenalty = (offender: Body, s: Side, infraction: string, drawnBy: Body | null = null, atOnce = false): void => {
    if (delayed) return
    const b = drawnBy
    const fouled = b ? { fouled: { playT: P(), pos: { x: b.x / HALF_X, y: b.y / HALF_Y }, vel: { x: Math.round(b.vx * 10) / 10, y: Math.round(b.vy * 10) / 10 } } } : {}
    // Delayed call (rule 15.2): play goes on until the offenders have the puck under control. A puck nobody has stops nothing: the hit
    // that knocked it loose used to be whistled in the same instant (33 of 45 fouls on a man with the puck, 2026-12-25).
    if (!atOnce && (DELAYED_CALL.on ? w.control !== s || now - w.possSince < DELAYED_CALL.controlS - 1e-9 : w.control && w.control !== s)) {
      delayed = { offender, side: s, infraction, drawnBy, ...fouled }
      delayFrom = now
      if (tm) tm.delayedCalls++
      if (b) pays(b, infraction)
      return
    }
    if (tm) tm.dbg['delay:none'] = (tm.dbg['delay:none'] ?? 0) + 1
    delayed = { offender, side: s, infraction, drawnBy, ...fouled }
    stopPlay(dzDot(s, puck.y), 'defensive', s, 'penalty', 'penalty', s)
  }
  const assessDelayed = (): void => {
    const d = delayed!
    delayed = null
    if (tm && delayFrom >= 0) tm.dbg['delay:s'] = (tm.dbg['delay:s'] ?? 0) + now - delayFrom
    delayFrom = -1
    const absNow = absBase + clock
    const waitS = d.side.sim.sendOff(d.offender.player.id, absNow, PENALTY_SECONDS)
    stat(ctx, d.offender.player.id).penaltyMinutes += 2
    ev({ t: T(), period, type: 'penalty', player: d.offender.player.id, infraction: d.infraction, minutes: 2, ...(waitS > 0 ? { waitS } : {}), ...(d.drawnBy ? { drawnBy: d.drawnBy.player.id } : {}), ...(d.fell ? { fell: d.fell } : {}), ...(d.fouled ? { fouled: d.fouled } : {}) })
    if (tm) {
      tm.penalties++
      tm.infractions[d.infraction] = (tm.infractions[d.infraction] ?? 0) + 1
    }
    if (pending) {
      pending.dot = dzDot(d.side, pending.dot.y)
      pending.zone = 'defensive'
      pending.zoneFor = d.side
    }
  }

  // -------------------------------------------------------------------------
  // The frame loop
  // -------------------------------------------------------------------------
  // The intermission is a stop point: the bench's changes for this period.
  applyChanges({ kind: 'period', period })
  // Opening deployment + faceoff.
  for (const s of sides) {
    const d = desiredFor(s.sim, oppOf(s).sim)
    s.sim.deploy(rng, d.kind, d.count, undefined, oppOf(s).sim, 0)
    bindSide(s)
    if (s.sim.relief) relieve(s, true)
  }
  for (const s of sides) {
    s.shorthanded = s.sim.shorthanded(oppOf(s).sim)
    s.powerPlay = oppOf(s).sim.shorthanded(s.sim)
    const spots = faceoffSpots(s, { x: 0, y: 0 })
    s.skaters.forEach((b) => {
      const sp = spots.get(b) ?? { x: -s.a * 20, y: 0 }
      b.x = sp.x
      b.y = sp.y
      b.hx = s.a
      b.hy = 0
      // W3 S10 (VT7): placed standing still. A body made at the bench door
      // carries its hop over the boards (vy 6 ft/s into the ice, bindSide): put
      // on his spot with it, every man slid 2.5 ft toward -y before the set, and
      // two wingers stood inside the circle at every period's opening draw.
      if (S10_DEV.openStill) {
        b.vx = 0
        b.vy = 0
      }
    })
    s.goalie.x = -s.a * (GOAL_X - 1.5)
    s.goalie.y = 0
  }
  deadAt = { x: 0, y: 0 }
  pending = { dot: { x: 0, y: 0 }, zone: 'neutral', since: -FACEOFF_MIN_WAIT, zoneFor: null }

  let lastFrameT = -1
  /** A hit landed this substep: a keyframe at the contact follows (VT11). */
  let hitKey = false
  /**
   * W3 S10 (VT23): a man takes the puck on his blade (the stream's
   * puckCarrier becomes him) - a keyframe follows. A hand-off, a take-away or
   * a reception settling on the blade lands between two 4 Hz frames, and the
   * picture interpolated the puck straight from where it was to his blade
   * while the drawn carrier switched at the span's midpoint: the puck ran past
   * the man drawn carrying it. (Releases are not keyed: with a key at every
   * release too, VT3 read 10 of 28 shots with a one-frame drawn flight.)
   */
  let frameCarrier: Body | null = null
  const visibleCarrier = (): Body | null => (deadAt === null && !pending && w.carrier && recv !== w.carrier ? w.carrier : null)

  // -------------------------------------------------------------------------
  // Dekes and shot release
  // -------------------------------------------------------------------------
  interface Deke {
    c: Body
    on: Body
    goalie: boolean
    move: DekeKind
    success: boolean
    until: number
    dir: number
  }
  const DEKE_PATH: Record<DekeKind, { fwd: number; lat: number }> = {
    wide: { fwd: 12, lat: 10 },
    toeDrag: { fwd: 4, lat: 7 },
    shoulderFake: { fwd: 8, lat: 5 },
    forehandBackhand: { fwd: 6, lat: 8 }
  }
  function startDeke(c: Body, s: Side, act: Extract<CarrierAction, { kind: 'deke' }>): void {
    const success = rng.chance(act.p)
    // Good hands make the move quicker.
    const dur = clamp(DEKE.minS + (DEKE.maxS - DEKE.minS) * (1 - dekeSkill(c)) * rng.float(0.8, 1.4), DEKE.minS, DEKE.maxS)
    ev({ t: T(), period, type: 'deke', by: c.player.id, on: act.on.player.id, kind: act.move, success, pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y }, ...(act.open ? { open: act.open } : {}), exit: act.dir >= 0 ? 1 : -1, durS: Math.round(dur * 100) / 100 })
    if (tm) {
      tm.dekes++
      if (success) tm.dekesWon++
      if (act.goalie) tm.dekesOnGoalie++
      if (act.goalie && success) tm.dekesOnGoalieWon++
    }
    deke = { c, on: act.on, goalie: act.goalie, move: act.move, success, until: now + dur, dir: act.dir }
    setAct(c, 'deke', dur)
    if (success && !act.goalie) {
      // He bit: off balance for the move (no stick on it), carried the wrong way.
      act.on.stun = Math.max(act.on.stun, dur * 0.8 + 0.2)
      act.on.vy -= act.dir * 6
    } else if (success) {
      // The goalie goes with the fake, out across his crease.
      bite = { side: oppOf(s), dy: -act.dir * 3.5, until: now + dur + 0.5 }
    }
    stepDeke(deke, s)
  }
  /** A shooter loading his shot glides on with the puck - but he pulls up short of the goal line (W3 S3: no release from behind the net). */
  function shooterGlide(c: Body, s: Side, f: number): MoveCmd {
    let tx = c.x + c.vx * 0.6
    const ty = c.y + c.vy * 0.6
    const lim = GOAL_X - 3
    // W3 S5 (VT12): through a long set he opens up to the net (his forehand).
    // A man loading a slapper's wind-up while skating away from the net
    // released it as a backhand from 45+ ft, and the picture drew no wind-up.
    // (from the slapper's range only: in tight a man jams or tucks it from where he is)
    // Game flow (owner: "shot at the net by a player that's not facing it"): with his back to the
    // net he turns through the set - a backhand is taken side-on, not looking the other way
    // (flow.measure: 15.5 "backhands" a game were released facing 140-150 deg off the net).
    const dNet = Math.hypot(s.a * GOAL_X - c.x, c.y)
    const backTo = FLOW_PLAY.on && FLOW_PLAY.faceShot && (c.hx * (s.a * GOAL_X - c.x) - c.hy * c.y) / Math.max(dNet, 1) < SHOT_FACE.turnCos
    // (FACE_PLAY, owner: "the player isn't facing the net": through every set he opens up to the net)
    const face = (S5_DEV.face && dNet > ACTION_FLOOR.shot.farFt) || backTo || FACE_PLAY.on ? { faceX: s.a * GOAL_X, faceY: 0 } : {}
    // DANGER: from a good spot he digs in and shoots from THERE, he does not glide on through it to the corner
    if (DANGER.on && dNet < DANGER.ft && Math.abs(c.y) < 24 && (tx * s.a > lim || xgAt(tx, ty, s.a) < xgAt(c.x, c.y, s.a))) f *= DANGER.glideK
    if (tx * s.a > lim) {
      tx = s.a * Math.min(Math.max(lim, c.x * s.a), GOAL_X - SHOT_GEOM.behindFt - 0.7)
      return { tx, ty, speed: speedOf(c) * f * 0.5, arrive: true, urgency: 0.5, ...face }
    }
    return { tx, ty, speed: speedOf(c) * f, arrive: false, urgency: 0.5, ...face }
  }
  function stepDeke(d: Deke, s: Side): void {
    const c = d.c
    // A move on the goalie is finished before the goal line (GOALIE_PLAY: nine
    // in ten of the moves that beat him carried the puck behind the net, where
    // there is no shot - 3.4 a game ended in nothing).
    const atLine = GOALIE_PLAY.on && d.goalie && puck.x * s.a > GOAL_X - GOALIE_PLAY.dekeFinishFt
    if (now >= d.until - 1e-6 || atLine) {
      deke = null
      if (d.goalie) {
        if (d.success) shoot(c, s, false, true)
        else {
          // The goalie reads it: poke check / smother, the puck squirts free.
          const out = -s.a
          loosen(out * rng.float(4, 12) + c.vx * 0.2, (rng.chance(0.5) ? 1 : -1) * rng.float(6, 16), null, oppOf(s))
          flight!.tried.set(c, now)
          if (GOALIE_PUCK.on) setAct(oppOf(s).goalie, 'poke', ACTION_FLOOR.stick.poke.commit)
        }
      } else if (!d.success) {
        // The defender reads it and takes it off him.
        dekeLost = { side: s, t: now }
        ev({ t: T(), period, type: 'pokeCheck', by: d.on.player.id, on: c.player.id, success: true, pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y }, move: 'poke' })
        // (the scorer credits the takeaway by the defender's stick, as on a forced turnover: with
        // more moves tried - and tried on the weaker defenders - every failed one a takeaway took
        // the takeaway rating's correlation with takeaways from 0.3 to 0.23)
        const scD = 0.1 * rDef(d.on.player.ratings.defensive.stickChecking) + 0.9 * r01(d.on.player.composites.takeaway)
        if (!(FLOW_PLAY.on && FLOW_PLAY.dekes) || rng.chance(clamp(DEKE_PLAY.creditK * (0.02 + 3.2 * Math.pow(scD, 5)), 0, 1))) poke = { by: d.on, from: c, side: oppOf(s), t: now, how: 'stick' }
        // (already tied up with somebody, he takes it off him with his body: a poke cut the tie-up short of its floor, VT12)
        if (!handsFull(d.on)) setAct(d.on, 'poke', ACTION_FLOOR.stick.poke.commit)
        setAct(c, 'lifted', ACTION_FLOOR.stick.stickLift)
        const ang = Math.atan2(c.y - d.on.y, c.x - d.on.x) + rng.float(-0.8, 0.8)
        loosen(Math.cos(ang) * rng.float(6, 12), Math.sin(ang) * rng.float(6, 12), null, oppOf(s))
        flight!.tried.set(c, now)
      }
      return
    }
    if (OPEN_DEKE.on && d.success && !d.goalie && d.on.vx * s.a > 0) d.on.vx *= Math.exp(-OPEN_DEKE.bite * FRAME_DT)
    const pth = DEKE_PATH[d.move]
    cmds.set(c, {
      // the move carries him across, not past the goal line (a deke on the
      // goalie that ended behind the net became a goal from there: W3 S3)
      tx: s.a * Math.min(c.x * s.a + pth.fwd, Math.max(c.x * s.a, GOAL_X - (GOALIE_PLAY.on && d.goalie ? 7.5 : 6))),
      ty: clamp(c.y + d.dir * pth.lat, -HALF_Y + 3, HALF_Y - 3),
      speed: Math.max(speedOf(c), 12),
      arrive: false,
      urgency: 0.9
    })
  }
  while (clock < lengthSeconds - 1e-9 && !ended) {
    const absNow = absBase + clock
    home.prunePenalties(absNow)
    away.prunePenalties(absNow)
    updatePull(H)
    updatePull(A)
    if (!flight || flight.kind !== 'shot') syncStrength()
    w.t = now
    w.left = period === 3 ? lengthSeconds - clock : undefined
    w.progress = (period - 1 + clock / lengthSeconds) / 3

    // Line changes on the fly: a tired/long shift goes when it's safe — the
    // puck is up the ice or the team has it.
    if (!pending && !celebration) {
      for (const s of sides) {
        const shift = now - (lastShift.get(s) ?? 0)
        const avgE = s.skaters.reduce((q, b) => q + b.energy, 0) / Math.max(1, s.skaters.length)
        const safe = (w.control === s && puck.x * s.a > -10) || puck.x * s.a > BLUE_X
        // W3 S9 (S9_DEV.safeChange): nobody of theirs behind our deepest D - a man
        // loose behind the change is a breakaway the moment the puck turns over
        // (until the shift is badly overdue: then they go anyway).
        let exposed = false
        if (S9_DEV.safeChange && shift < SHIFT_TARGET + 20) {
          let deepD = Infinity
          for (const b of s.skaters) if (b.player.position === 'D' && !s.leaving.has(b)) deepD = Math.min(deepD, b.x * s.a)
          for (const o of oppOf(s).skaters) if (o.x * s.a < deepD + 4) exposed = true
        }
        // (CHANGE_PLAY: the change is called at the target; each man waits for his own safe moment - releaseChangers)
        const due = CHANGE_PLAY.on ? shift > SHIFT_TARGET : !exposed && (shift > SHIFT_TARGET + 8 || (safe && (shift > SHIFT_TARGET || (shift > 30 && avgE < 0.55))))
        void avgE
        // Never start a change with the puck in your own zone.
        const ownZone = puck.x * s.a < -BLUE_X
        if (due && !ownZone && !changing.has(s) && flight?.kind !== 'shot') beginChange(s)
      }
    }

    // Tonight's scheduled fight / injury (hash-derived plans, shared with the director engine).
    if (!pending && !celebration) {
      const fp = ctx.fights
      // W3 S10: only two men near enough to get to each other (HEAT_PLAY.codeNearFt,
      // the code answer's reach) - a pair 128 ft apart, one skating away, met
      // 2.4 s after the approach plan's grab. No pair that close yet: the fight
      // waits for one (the same rule the code answer keeps).
      const fw = (b: Body): number => 1 + b.player.composites.penaltyProne + (b.player.fighting ?? 0) * 0.5
      const pairs: [Body, Body][] = []
      if (fp && fp.next < fp.times.length && fp.times[fp.next] <= absNow && H.sim.menShort() + A.sim.menShort() === 0) {
        for (const h of H.skaters) for (const a of A.skaters) if (!S10_DEV.fightNear || Math.hypot(h.x - a.x, h.y - a.y) <= HEAT_PLAY.codeNearFt) pairs.push([h, a])
      }
      if (fp && pairs.length > 0 && !hurt) {
        fp.next++
        const [hF, aF] = pairs[weightedIndex(fp.rng, pairs.map(([h, a]) => fw(h) * fw(a)))]!
        if (hF && aF) {
          // The whistle, then the fight plays out at the stoppage (startBout / endBout).
          boutDue = { h: hF, a: aF, cause: 'boilover', rng: fp.rng }
          stopPlay(nearestDot({ x: puck.x, y: puck.y }), 'neutral', null, 'penalty', 'fight')
        }
      }
      const ij = ctx.injury
      // Nothing happened to a man of that side inside the window (injury.ts maybeHurt): one pulls up on his own.
      if (ij && !ij.done && absNow >= Math.min(ij.plan.atSecond + INJURY_PLAY.windowS, INJURY_PLAY.latestS) && flight?.kind !== 'shot') {
        const s = ij.plan.homeSide ? H : A
        const out = s.skaters.filter((b) => b !== w.carrier && b.stun <= 0 && speedOf(b) >= INJURY_PLAY.strideFt && !s.leaving.has(b))
        if (out.length > 0) goDown(out[weightedIndex(ij.rng, out.map((b) => fragilityWeight(b.player.ratings.physical.balance)))]!, 'nonContact')
      }
      // Play goes on over him until his side has the puck, or it plainly cannot.
      if (hurt && hurt.whistleAt === null) {
        const t = now - hurt.at
        const s = sideOf(hurt.b)
        if (flight?.kind !== 'shot' && (t > INJURY_PLAY.capS || (t >= INJURY_PLAY.ownPuckS && w.control !== null && w.control === s) || (hurt.serious && t >= INJURY_PLAY.seriousS))) {
          stopPlay(nearestDot({ x: puck.x, y: puck.y }), 'neutral', null, 'other', 'injury')
        }
      }
    }

    if (deferredDeploy.size > 0) runDeferredDeploys()
    // ---- Emit the frame for the state at `now`. ----
    // (role/job: the skater's role in the shape and the job he is executing;
    // additive snapshot fields read by the W3 detectors.)
    if (now > lastFrameT + 1e-6) emitFrame()

    // ---- Think. ----
    cmds.clear()
    const out: ThinkOut = { cmds, pokes: [] }
    // (flow trace, telemetry only: what the carrier is doing this think)
    let cWhy = ''
    if (celebration) {
      const cel = celebration
      // The way they go along the bench: so the scorer's bottom hand is on the bench side (the hand he can
      // take off his stick). The benches are on +y; skating toward -x a man's left is toward +y.
      const gate = gateOf(cel.side)
      const along = cel.scorer.player.handedness === 'R' ? 1 : -1
      const mid = Math.sign(gate.x) * BENCH_MID_X
      const benchY = BENCH_GATE.y + INTO_ICE * 1.1
      // the scorer first, then the others as near as they are
      const file = [...cel.side.skaters].sort((p, q) => (p === cel.scorer ? -1 : q === cel.scorer ? 1 : Math.hypot(p.x - mid, p.y - benchY) - Math.hypot(q.x - mid, q.y - benchY)))
      for (const s of sides) {
        s.skaters.forEach((b, i) => {
          if (s === cel.side) {
            if (now >= cel.flyAt) {
              const k = file.indexOf(b)
              if (now < cel.tapAt) {
                // to the end of the bench they will come along, each in his place in the file, to be there together
                const tx = mid - along * (BENCH_HALF_FT + 2 + k * 4.2)
                const d = Math.hypot(tx - b.x, benchY - b.y)
                cmds.set(b, { tx, ty: benchY, speed: clamp(d / Math.max(0.4, cel.tapAt - now), 9, 30), arrive: false, urgency: 0.75 })
              } else {
                cmds.set(b, { tx: mid + along * (BENCH_HALF_FT + 6 - k * 4.2), ty: benchY, speed: 11.5, arrive: true, urgency: 0.5 })
              }
              return
            }
            const ang = (i / Math.max(1, s.skaters.length - 1)) * Math.PI - Math.PI / 2
            if (cel.scorer === s.goalie) {
              // (in front of him, his net is at his back; each on the side he comes from)
              const place = s.skaters.filter((q) => q !== b && (q.y < b.y || (q.y === b.y && s.skaters.indexOf(q) < i))).length
              const at = (place / Math.max(1, s.skaters.length - 1)) * Math.PI - Math.PI / 2
              let tx = cel.scorer.x + s.a * Math.cos(at) * GOALIE_SCORED.ringFt, ty = cel.scorer.y + Math.sin(at) * GOALIE_SCORED.ringFt
              // (round him, not through him: the way there passes too near, so he goes out to the ring first and along it)
              const gx = cel.scorer.x - b.x, gy = cel.scorer.y - b.y, wx = tx - b.x, wy = ty - b.y, w2 = wx * wx + wy * wy
              const u = w2 > 0.01 ? clamp((gx * wx + gy * wy) / w2, 0, 1) : 0, ox = wx * u - gx, oy = wy * u - gy, off = Math.hypot(ox, oy)
              if (u > 0 && off < GOALIE_SCORED.ringFt - 1.5) {
                const from = Math.atan2(-gy, -gx), turn = Math.atan2(ty - cel.scorer.y, tx - cel.scorer.x) - from
                const on = from + clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -0.7, 0.7)
                tx = cel.scorer.x + Math.cos(on) * (GOALIE_SCORED.ringFt + 1)
                ty = cel.scorer.y + Math.sin(on) * (GOALIE_SCORED.ringFt + 1)
              }
              cmds.set(b, { tx, ty, speed: clamp(Math.hypot(tx - b.x, ty - b.y) * 1.1, 4, 24), arrive: true, urgency: 0.86, faceX: cel.scorer.x, faceY: cel.scorer.y })
              return
            }
            cmds.set(b, { tx: cel.scorer.x + Math.cos(ang) * 4, ty: cel.scorer.y + Math.sin(ang) * 3, speed: 18, arrive: true, urgency: 0.6 })
          } else {
            cmds.set(b, { tx: s.a * 22, ty: (i % 2 === 0 ? -1 : 1) * (10 + (i >> 1) * 8), speed: 10, arrive: true, urgency: 0.3 })
          }
        })
      }
      if (now >= cel.until) {
        celebration = null
        pending = { dot: { x: 0, y: 0 }, zone: 'neutral', since: now + 2.5, zoneFor: null }
        for (const s of sides) {
          creditShift(s, now)
          whistleChange(s)
        }
      }
    } else if (pending) {
      if (bout) stepBout()
      else {
        faceoffTargets()
        // (the men in a scrum stay in it; the rest go to their spots)
        if (scrumOn && now < scrumOn.until) for (const [b, c] of scrumCmds(scrumOn, now)) cmds.set(b, c)
        else scrumOn = null
        if (hurt) stepHurt()
      }
    } else {
      // Men on their way to the bench are the change's, not the shape's.
      for (const s of sides) {
        s.leaving.clear()
        for (const sw of changing.get(s)?.swaps ?? []) s.leaving.add(sw.out)
        // (a man lying hurt is nobody's passing option)
        if (hurt && s.skaters.includes(hurt.b)) s.leaving.add(hurt.b)
      }
      // W3 S6: a race for a free puck opens with the man the predicted path favours
      if (tm && !race && !w.carrier && flight && (flight.kind === 'loose' || flight.kind === 'dump') && puck.z <= 3) {
        const lead = raceLeader(w, [...H.skaters, ...A.skaters].filter((b) => b.stun <= 0 && !H.leaving.has(b) && !A.leaving.has(b)))
        if (lead) race = { b: lead.b, side: sideOf(lead.b) }
      }
      w.loading = windup?.c ?? null
      for (const s of sides) thinkSide(w, s, out)
      const late = caught as { side: Side; t: number; seen: boolean } | null
      const more = late ? allIn(late.side) * ALL_IN.lateS : 0
      if (late && (w.control === late.side || now - late.t > CAUGHT.max + more)) caught = null
      else if (late) {
        for (const b of late.side.skaters) {
          if (late.side.leaving.has(b) || b.stun > 0 || Math.hypot(b.x - puck.x, b.y - puck.y) < CAUGHT.nearFt) continue
          if (b.vx * late.side.a < CAUGHT.minV && !(more > 0 && b.x * late.side.a > ALL_IN.x0)) continue
          if (now - late.t >= (late.seen ? 0 : clamp(CAUGHT.s - (laneRead(b.player) - LANE_READ.level) * CAUGHT.readS, CAUGHT.min, CAUGHT.max)) + (b.x * late.side.a > ALL_IN.x0 ? more : 0)) continue
          cmds.set(b, { tx: b.x + b.vx * 0.6, ty: b.y + b.vy * 0.6, speed: speedOf(b), arrive: false, urgency: 0.4 })
        }
      }
      boxOuts()
      if (NET_FRONT.on) holdNetPairs()
      if (w.carrier && w.control) {
        const c = w.carrier
        const s = w.control
        if (deke && deke.c !== c) deke = null
        if (windup && windup.c !== c) {
          setEnd('lost')
          windup = null
        }
        if (passWind && passWind.c !== c) passWind = null
        const cAct = actOf(c)
        if (tm?.trace) cWhy = deke ? 'deke' : passWind ? 'passWind' : cAct && cAct.act !== 'windup' && cAct.act !== 'deke' && cAct.act !== 'pass' && cAct.act !== 'receive' ? `act:${cAct.act}` : windup ? 'windup' : ''
        if (deke) {
          stepDeke(deke, s)
        } else if (passWind) {
          // The pass is on its way off his blade (released in the substeps).
          // (FACE_PLAY: through the whole sweep he faces his target - it was set on the decision frame only, so the
          // turn before a pass behind him never happened and 27% of passes still left over 90 deg off his chest)
          const fp = FACE_PLAY.on && passWind.kind === 'pass' && passWind.pk !== 'rim' && passWind.pk !== 'drop'
          cmds.set(c, { tx: c.x + c.vx * 0.6, ty: c.y + c.vy * 0.6, speed: speedOf(c) * 0.9, arrive: false, urgency: 0.5, ...(fp ? { faceX: passWind.at.x, faceY: passWind.at.y } : {}) })
        } else if (cAct && cAct.act !== 'windup' && cAct.act !== 'deke' && cAct.act !== 'pass' && cAct.act !== 'receive') {
          // Receive and settle (constraints.ts): the puck is on his blade but
          // not his to use yet - he skates on with it.
          cmds.set(c, { tx: c.x + c.vx * 0.6, ty: c.y + c.vy * 0.6, speed: speedOf(c), arrive: false, urgency: 0.5 })
        } else if (windup) {
          // The release: the puck leaves the blade at the shot event (the
          // renderer swings in the lead-up, with the puck still on his stick).
          // (FACE_PLAY: the set lasts until he is open to the net - up to `shotWaitS` more - else the shot is off)
          if (now >= windup.at - 1e-6 && FACE_PLAY.on && !openToNet(c, s)) {
            // (not on the doorstep: in tight a man waiting to turn stood in the crease - VT16 camping - so there the shot is off at once)
            if (now - windup.from < FACE_PLAY.shotWaitS && Math.hypot(s.a * GOAL_X - c.x, c.y) > FACE_PLAY.shotWaitMinFt) windup.at = now + FRAME_DT
            else {
              if (tm) tm.dbg['shotCalledOff'] = (tm.dbg['shotCalledOff'] ?? 0) + 1
              setEnd('off')
              windup = null
              w.shotOff = { by: c, t: now }
            }
            if (windup) cmds.set(c, shooterGlide(c, s, 0.9))
          } else if (now >= windup.at - 1e-6 && ZONE_PLAY.on && !oppOf(s).pulled && Math.hypot(s.a * GOAL_X - c.x, c.y) > ZONE_PLAY.holdFt && laneOpen(oppOf(s).skaters, c.x, c.y, s.a) < ZONE_PLAY.holdLane && stableDraw(windup.from, (c.player.id as string) + ':pull') < (ZONE_PLAY.holdBase + ZONE_PLAY.holdK * r01(c.player.ratings.mental.composure)) * (HIGH_BLOCK.on ? HIGH_BLOCK.pullK : 1)) {
            // ZONE_PLAY: they got into the lane while he loaded it - he pulls it down and plays on (a third of all attempts were blocked)
            if (tm) tm.dbg['shotPulled'] = (tm.dbg['shotPulled'] ?? 0) + 1
            setEnd('pulled')
            windup = null
            cmds.set(c, shooterGlide(c, s, 0.9))
          } else if (now >= windup.at - 1e-6) {
            const ws = now - windup.from
            setEnd('shot')
            windup = null
            shoot(c, s, false, false, ws)
          } else cmds.set(c, shooterGlide(c, s, 0.9))
        } else {
        const act = decideCarrier(w, s, c)
        // receive and settle (constraints.ts) still running: what he does next can start, not finish
        const settleLeft = cAct && cAct.act === 'receive' ? cAct.until - now : 0
        if (tm) tm.carrierThinks++
        if (tm?.trace) cWhy = act.kind === 'carry' ? (act.protect ? 'protect' : 'carry') : act.kind === 'dump' ? 'dump' : act.kind === 'pass' ? 'pass' : act.kind === 'deke' ? 'dekeStart' : 'shoot'
        if (act.kind === 'deke') {
          startDeke(c, s, act)
        } else if (act.kind === 'carry') {
          // DANGER: coming into the slot he already has his body open to the net, so the shot needs no turn
          const dN = Math.hypot(s.a * GOAL_X - c.x, c.y)
          const open = DANGER.on && !act.protect && act.cmd.faceX === undefined && dN < DANGER.faceFt && Math.abs(c.y) < 26 && c.x * s.a < GOAL_X - 4 && (c.vx * (s.a * GOAL_X - c.x) - c.vy * c.y) > 0
          cmds.set(c, open ? { ...act.cmd, faceX: s.a * GOAL_X, faceY: 0 } : act.cmd)
          if (act.protect && tm) tm.protects++
        } else if (act.kind === 'pass' || act.kind === 'dump') {
          // The release takes its floor (constraints.ts): the sweep, with the
          // puck still on his blade; it leaves in the substeps at `due`.
          // (a stick in the lane: a good passer saucers it, and a saucer takes longer)
          const pk: PassKind = act.kind === 'dump' ? 'rim' : saucerLane(c, s, act.at) ? 'saucer' : passKind(c, act.to, act.at, s, act.oneTimer, false)
          // (catch and move it: the sweep starts as the puck settles - it leaves no sooner than both)
          let rs = Math.max(ACTION_FLOOR.pass.release[pk], settleLeft)
          // FACE_PLAY (Match logic 3, owner: "a no-look pass... they pass it when they're facing the wrong way"): a pass
          // leaves within `foreRad` of his chest on his forehand side or `backRad` on his backhand side; a rim / dump and
          // a short drop pass go from where he is. Anything else he turns to first - the release waits for the turn
          // (his yaw rate), up to `maxTurnS`, and he faces the target through it.
          let faceTo: XY | null = null
          if (FACE_PLAY.on && act.kind === 'pass' && pk !== 'rim' && pk !== 'drop') {
            const tx = act.at.x - c.x
            const ty = act.at.y - c.y
            const L = Math.max(Math.hypot(tx, ty), 0.1)
            const off = Math.acos(clamp((c.hx * tx + c.hy * ty) / L, -1, 1))
            // (his left is (hy, -hx) in these axes: bladePoint; a left shot's forehand is his left)
            const leftSide = c.hy * tx - c.hx * ty > 0
            const fore = (c.player.handedness === 'R') !== leftSide
            const lim = fore ? FACE_PLAY.foreRad : FACE_PLAY.backRad
            if (off > lim) {
              const rate = turnRate(c)
              rs += Math.min(FACE_PLAY.maxTurnS, (off - lim) / Math.max(rate, 0.5))
              if (tm) tm.dbg['passTurn'] = (tm.dbg['passTurn'] ?? 0) + 1
            }
            faceTo = act.at
          }
          passWind = act.kind === 'pass'
            ? { c, s, kind: 'pass', pk, at: act.at, speed: act.speed, lift: 0, to: act.to, oneTimer: act.oneTimer, from: now, due: now + rs }
            : { c, s, kind: 'dump', pk, at: act.at, speed: act.speed, lift: act.lift, oneTimer: false, from: now, due: now + rs }
          if (tm && act.kind === 'dump') tm.boards[act.play ?? 'other'] = (tm.boards[act.play ?? 'other'] ?? 0) + 1
          setAct(c, 'pass', rs)
          // Game flow: forced to move it by the man on him - if they come up with it, it is that man's takeaway
          if (FLOW_PLAY.on && FLOW_PLAY.forced && w.closedBy === c && w.closedSince >= 0) {
            let by: Body | null = null
            let bd = FLOW_PLAY.closedFt
            for (const o of oppOf(s).skaters) {
              const d = Math.hypot(o.x - c.x, o.y - c.y)
              if (d < bd) {
                bd = d
                by = o
              }
            }
            // (a man with a good stick forces more of them: as steep in his stick as his stick checks are)
            const sc = by ? 0.1 * rDef(by.player.ratings.defensive.stickChecking) + 0.9 * r01(by.player.composites.takeaway) : 0
            if (by && rng.chance(clamp(AGENT_TUNING.forcedTakeaway * (0.02 + 3.2 * Math.pow(sc, 5)), 0, 1))) poke = { by, from: c, side: oppOf(s), t: now + rs, how: 'forced' }
          }
          cmds.set(c, { tx: c.x + c.vx * 0.6, ty: c.y + c.vy * 0.6, speed: speedOf(c) * 0.9, arrive: false, urgency: 0.5, ...(faceTo ? { faceX: faceTo.x, faceY: faceTo.y } : {}) })
        } else {
          // Every shot winds up from the moment he commits (the puck on his
          // blade, the stick loading): the viewer sees the set, and the
          // defence gets the same beat to close or block.
          // (catch and shoot: the load starts as the puck settles - it is released no sooner than both)
          let need = Math.max(windupFloor(Math.hypot(s.a * GOAL_X - c.x, c.y)), settleLeft)
          // (with his back to it the set lasts as long as the turn to side-on takes)
          if (FLOW_PLAY.on && FLOW_PLAY.faceShot) {
            const dN = Math.hypot(s.a * GOAL_X - c.x, c.y)
            const off = Math.acos(clamp((c.hx * (s.a * GOAL_X - c.x) - c.hy * c.y) / Math.max(dN, 1), -1, 1))
            const rate = turnRate(c)
            if (off > SHOT_FACE.sideRad) need = Math.max(need, Math.min(SHOT_FACE.maxS, (off - SHOT_FACE.sideRad) / Math.max(rate, 0.5)))
          }
          windup = { c, at: now + need, from: now, x: c.x, y: c.y }
          setAct(c, 'windup', need)
          cmds.set(c, shooterGlide(c, s, 0.75))
        }
        }
        if (w.carrier === c && !cmds.has(c)) cmds.set(c, { tx: c.x + c.vx, ty: c.y + c.vy, speed: speedOf(c), arrive: false, urgency: 0.4 })
      }
      // PASS_PLAY: the man a pass is being wound up for holds his line and shows his stick - he went on with his support route
      // (a new patch of ice every look) and was not where he was led.
      if (PASS_PLAY.on && passWind?.to && !actOf(passWind.to) && !passWind.s.leaving.has(passWind.to)) {
        const r = passWind.to
        const v = speedOf(r)
        const k = v > 5 ? 1 : 0
        const keep = cmds.get(r)
        cmds.set(r, { tx: r.x + r.vx * k, ty: r.y + r.vy * k, speed: v * k, arrive: k === 0, urgency: 0.5, ...(v < 12 || !keep ? { faceX: passWind.c.x, faceY: passWind.c.y } : keep.faceX !== undefined ? { faceX: keep.faceX, faceY: keep.faceY } : {}) })
      }
      // The physical game: who is lining somebody up.
      for (const s of sides) {
        for (const b of s.skaters) {
          if (s.leaving.has(b)) continue
          if (handsFull(b)) continue
          const tgt = w.carrier === b ? null : decideHit(w, s, b, hitIntent, ctx.intensity ?? 0, pairHeat)
          // Claims: the carrier is the presser's job. A man covering somebody
          // else does not leave him open to line up the carrier (W3 S1).
          const plan = s.plans.get(b)
          if (tgt && tgt === w.carrier && plan?.job === 'mark' && plan.mark !== tgt) {
            hitIntent.delete(b)
            continue
          }
          if (tgt) {
            cmds.set(b, { tx: tgt.x + tgt.vx * 0.2, ty: tgt.y + tgt.vy * 0.2, speed: b.caps.top, arrive: false, urgency: 1, boardsOk: true })
          }
        }
      }
      // Stick checks: a defender with the puck in reach makes a real attempt
      // (poke, lift, sweep), then needs a moment to reload. A carrier who is
      // standing still in front of him is easy pickings — nobody stands off
      // a slow carrier in stick reach for long.
      // A puck just won is settled on the blade before anybody can take it back
      // (no carrier flip-flopping frame to frame in a scramble).
      const settling = now - gotAt < SETTLE_S
      for (const pk of out.pokes) {
        const c = w.carrier
        if (!c || !w.control || settling) break
        if (pk.stun > 0) continue // beaten on the deke: no stick on it
        if (handsFull(pk)) continue
        const dp = Math.hypot(pk.x - puck.x, pk.y - puck.y)
        if (dp > REACH) continue
        if (now < (pokeReady.get(pk) ?? 0)) continue
        // He picks his moment: a carrier standing still gets the stick at once;
        // one skating with it only now and then (a stab at a moving puck is how
        // you get beaten).
        const stillC = speedOf(c) < AGENT_TUNING.pokeStillV
        // (STICKS, Max 2026-12-25: "they're not really whacking at the stick or trying to poke it free, just floating near him": the man on
        // him keeps his stick busy; what a good stick has over a poor one is mostly that it gets there)
        // A player with a good stick picks more moments to go for it.
        const sc = 0.1 * rDef(pk.player.ratings.defensive.stickChecking) + 0.9 * r01(pk.player.composites.takeaway)
        const adv = c.x * w.control.a
        const stand = LINE_STAND.on && !w.control.powerPlay && !w.control.shorthanded && adv > LINE_STAND.x0 && adv < LINE_STAND.x1 && (pk.x - c.x) * w.control.a > 0 && Math.hypot(pk.x - c.x, pk.y - c.y) < LINE_STAND.frontFt
        const st = STAY_ON.on ? oppOf(w.control).stay : null
        const due = !!st && st.b === pk && st.c === c && now - st.t > STAY_ON.playS
        if (!rng.chance((stand ? LINE_STAND.tryK : 1) * (due ? STAY_ON.tryK : 1) * (STICKS.on ? (stillC ? STICKS.tryStill : STICKS.tryMoving) * (STICKS.base + sc) : (stillC ? AGENT_TUNING.pokeTryStill : AGENT_TUNING.pokeTry) * (0.1 + 2 * sc * sc * sc)))) continue
        pokeReady.set(pk, now + POKE_RELOAD_S * rng.float(0.8, 1.3))
        if (st && st.b === pk) st.t = now
        setAct(pk, 'poke', ACTION_FLOOR.stick.poke.commit)
        const pc = r01(c.player.composites.puckControl)
        const protect = (c.hx * (pk.x - c.x) + c.hy * (pk.y - c.y)) < 0 ? 0.6 : 1 // body between
        const still = stillC ? AGENT_TUNING.pokeStill : 1
        // (STAY_ON.lineK: he has committed to his line, the stick from beside or in front of him knows where the puck will be)
        const lined = STAY_ON.on && (c.vx * (pk.x - c.x) + c.vy * (pk.y - c.y)) / Math.max(speedOf(c), 1) > -1 ? 1 + (STAY_ON.lineK - 1) * clamp(speedOf(c) / STAY_ON.lineV, 0, 1) : 1
        const pSucc = clamp((0.004 + Math.pow(sc, 5) * 1.25 + (sc - pc) * 0.1) * protect * still * AGENT_TUNING.pokeK * AGENT_TUNING.pokeAttemptK * (STICKS.on ? STICKS.winK : 1) * (stand ? LINE_STAND.winK : 1) * lined, 0.001, 0.6)
        if (tm) tm.pokeAttempts++
        const won = rng.chance(pSucc)
        // (near misses: from behind a man alone - nobody else of ours goal-side of him - it is the breakaway stick-lift)
        const fromBehind = (pk.x - c.x) * w.control.a < 0 && !oppOf(w.control).skaters.some((o) => o !== pk && (o.x - c.x) * w.control!.a > 0)
        // what he does with it: under his stick from behind or beside him, a whack at the puck on a man who has stopped or is on the
        // boards, else the poke
        const dc = Math.hypot(pk.x - c.x, pk.y - c.y)
        const inFront = (c.hx * (pk.x - c.x) + c.hy * (pk.y - c.y)) / Math.max(dc, 0.01) > 0.35
        const move: StickMove = !inFront && dc < STICKS.liftFt ? 'lift'
          : dc < STICKS.whackFt && (speedOf(c) < STICKS.whackV || distToBoards(c.x, c.y) < 5) && hash01(pk.player.id, now) < STICKS.whackShare ? 'whack' : 'poke'
        ev({ t: T(), period, type: 'pokeCheck', by: pk.player.id, on: c.player.id, success: won, pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y }, ...(fromBehind ? { fromBehind: true } : {}), move })
        if (won) {
          const s = w.control
          const ang = Math.atan2(puck.y - pk.y, puck.x - pk.x) + rng.float(-0.8, 0.8)
          const sp = rng.float(6, 14)
          poke = { by: pk, from: c, side: oppOf(s), t: now, how: 'stick' }
          setAct(c, 'lifted', ACTION_FLOOR.stick.stickLift)
          loosen(Math.cos(ang) * sp, Math.sin(ang) * sp, null, oppOf(s))
          flight!.tried.set(c, now)
          if (tm) tm.pokeSuccess++
          break
        }
        // (deke.ts: his stick is out there and he is reaching - the carrier can see it)
        pk.jabAt = now
        pk.jabSide = puck.y >= pk.y ? 1 : -1
        // A stick that missed the puck now and then finds the man: his feet, his hands, his arms.
        if (STICKS.on && !delayed) {
          const foul = STICKS.foul[move]
          if (rng.chance(foul.p * (HIT_CALLS.on && move === 'whack' ? HIT_CALLS.slashK : 1) * foulLean(pk, oppOf(w.control)))) {
            callPenalty(pk, oppOf(w.control), rng.chance(HIT_CALLS.on && move === 'poke' ? 1 - HIT_CALLS.highStick : foul.mainShare) ? foul.main : foul.other, c)
            const call = delayed as DelayedPenalty | null
            if (TRIP_FALL.on && call?.infraction === 'tripping') tripped(c, call)
            break
          }
        }
      }
      // Stick fouls: beaten defenders reach — hook, trip, hold.
      if (w.carrier && w.control && !delayed) {
        const c = w.carrier
        const opp = oppOf(w.control)
        for (const d of opp.skaters) {
          const dd = Math.hypot(d.x - c.x, d.y - c.y)
          if (dd > 6) continue
          const beaten = (c.x - d.x) * w.control.a > 1 && speedOf(c) > speedOf(d) + 2
          if (!beaten) continue
          if (rng.chance(0.03 * AGENT_TUNING.stickFoulK * (STICKS.on ? STICKS.beatenK : 1) * foulLean(d, opp))) {
            // (most trips and slashes come off the stick checks above)
            const inf = rng.pick(STICKS.on ? STICKS.beaten : ['hooking', 'tripping', 'holding', 'slashing', 'hooking', 'tripping', 'high-sticking', 'holding the stick', 'interference', 'hooking', 'tripping', 'cross-checking'])
            callPenalty(d, opp, inf, c)
            const call = delayed as DelayedPenalty | null
            if (TRIP_FALL.on && inf === 'tripping' && call) {
              if (!handsFull(d)) setAct(d, 'poke', ACTION_FLOOR.stick.poke.commit)
              tripped(c, call)
            }
            break
          }
        }
      }
      // Tie-ups: a carrier and a checker leaning on each other (in contact,
      // neither moving) don't stay that way. After a moment somebody wins it —
      // the carrier's strength and hands spin him off the check, or the
      // checker's body and stick take the puck.
      if (w.carrier && w.control && !pending) {
        const c = w.carrier
        const os = oppOf(w.control)
        let tier: Body | null = null
        let tierD = AGENT_TUNING.tieUpR
        // (game flow: a man who has just spun off a tie-up is away from it - he is checked or stripped, not leaned on again)
        if (!(FLOW_PLAY.on && FLOW_PLAY.tieChain && now < (tieFreeUntil.get(c) ?? 0)))
        for (const o of os.skaters) {
          const dd = Math.hypot(o.x - c.x, o.y - c.y)
          if (o.stun <= 0 && dd < tierD && speedOf(o) < 7.3) {
            tier = o
            tierD = dd
          }
        }
        if (tier && speedOf(c) < 7.3) {
          // (A second checker stepping in does not restart the clock on the carrier.)
          if (!tieUp || tieUp.c !== c) {
            // The pair starts with both men in reach (constraints.ts): both are
            // committed - they lean on each other - until somebody wins it.
            tieUp = { c, o: tier, since: now }
            setAct(c, 'tieUp', AGENT_TUNING.tieUpS + FRAME_DT)
            setAct(tier, 'tieUp', AGENT_TUNING.tieUpS + FRAME_DT)
          } else if (now - tieUp.since > AGENT_TUNING.tieUpS && !settling) {
            const holdS = now - tieUp.since
            // the pair is over (a check or a pin since stays on him)
            for (const x of [c, tieUp.o, tier]) if (actOf(x)?.act === 'tieUp') acts.delete(x)
            const atk = r01(c.player.ratings.physical.strength) * 0.5 + r01(c.player.composites.puckControl) * 0.5
            const dfn = r01(tier.player.composites.takeaway) * 0.55 + rDef(tier.player.ratings.defensive.checking) * 0.2 + r01(tier.player.ratings.physical.strength) * 0.25
            tieUp = null
            if (rng.chance(clamp(0.5 + (atk - dfn) * 1.5, 0.15, 0.85))) {
              // He spins off it: the checker is left leaning on nothing.
              tieFreeUntil.set(c, now + FLOW_PLAY.tieFreeS)
              tier.stun = Math.max(tier.stun, 0.45)
              // Off the wall he spins out ALONG it (the boards are no way out).
              const ang = Math.atan2(c.y - tier.y, c.x - tier.x)
              let sx = Math.cos(ang)
              let sy = Math.sin(ang)
              if (Math.abs(c.y) > HALF_Y - 9 && sy * Math.sign(c.y) > 0) {
                sy = -sy * 0.3
                sx = (Math.abs(sx) > 0.2 ? Math.sign(sx) : w.control.a) * 1
              }
              const sl = Math.hypot(sx, sy)
              c.vx += (sx / sl) * AGENT_TUNING.spinV
              c.vy += (sy / sl) * AGENT_TUNING.spinV
            } else {
              ev({ t: T(), period, type: 'battle', kind: distToBoards(c.x, c.y) < 8 ? 'boards' : 'loosePuck', pos: { x: puck.x / HALF_X, y: puck.y / HALF_Y }, players: [c.player.id, tier.player.id], winner: tier.player.id, durationS: AGENT_TUNING.tieUpS, holdS: Math.round(holdS * 100) / 100 })
              // He came away with it: the scorer credits the checker a takeaway if
              // his side collects the loose puck (a battle won by aggression).
              if (rng.chance(AGENT_TUNING.tieUpTakeaway)) poke = { by: tier, from: c, side: oppOf(w.control), t: now, how: 'body' }
              const ang = Math.atan2(c.y - tier.y, c.x - tier.x) + rng.float(-1.2, 1.2)
              loosen(Math.cos(ang) * rng.float(4, 9), Math.sin(ang) * rng.float(4, 9), null, sideOf(tier))
              flight!.tried.set(c, now)
              maybeHurt(c, 'tangle', tier)
            }
          }
        } else tieUp = null
      }
      // A tie-up holds both men until it is won (constraints.ts): they lean on
      // each other, neither skates off to a new job.
      if (tieUp) {
        for (const b of [tieUp.c, tieUp.o]) if (actOf(b)?.act === 'tieUp') cmds.set(b, { tx: b.x, ty: b.y, speed: 0.5, arrive: true, urgency: 0.3 })
      }
      // Fumbles under pressure (unforced).
      if (w.carrier && w.control && !pending && !settling) {
        const c = w.carrier
        const pr = pressureOn(c, oppOf(w.control).skaters)
        const pc = r01(c.player.composites.puckControl)
        if (pr > 0.35 && rng.chance(0.006 * AGENT_TUNING.fumbleK * pr * 6.8 * Math.pow(Math.max(0, 1.15 - pc), 4))) {
          fumble = { by: c, side: w.control, t: now }
          const ang = rng.float(0, Math.PI * 2)
          loosen(c.vx + Math.cos(ang) * 6, c.vy + Math.sin(ang) * 6, w.control)
          flight!.tried.set(c, now)
          if (tm) tm.fumbles++
        }
      }
      // Committed men carry on with what they started (constraints.ts): the
      // shooter follows through, the hitter drives through, the lunge of a
      // poke check - no new job until it runs out.
      for (const s of sides) {
        for (const b of s.skaters) {
          if (b === w.carrier) continue
          const a = actOf(b)
          if (!a || (a.act !== 'release' && a.act !== 'hit' && a.act !== 'poke')) continue
          cmds.set(b, { tx: b.x + b.vx * 0.6, ty: b.y + b.vy * 0.6, speed: speedOf(b) * (a.act === 'poke' ? 0.85 : 1), arrive: false, urgency: 0.5 })
        }
      }
      // Miscellaneous stoppages (net off its moorings, high stick, hand pass…).
      if (!pending && rng.chance(AGENT_TUNING.miscStopPerSec * FRAME_DT)) {
        stopPlay(nearestDot({ x: puck.x, y: puck.y }), 'neutral', null, 'other', 'misc')
        const p = pending as unknown as { zone: 'offensive' | 'defensive' | 'neutral'; dot: XY } | null
        if (p) p.zone = Math.abs(p.dot.x) <= 25 ? 'neutral' : 'defensive'
      }
    }

    // (flow trace: the carrier, what he chose, and what the nearest checker is doing - telemetry only, reads state)
    if (tm?.trace && !celebration && !pending && w.carrier && w.control && recv !== w.carrier) {
      const c = w.carrier
      const os = oppOf(w.control)
      let near: Body | null = null
      let nd = Infinity
      for (const o of os.skaters) {
        const d = Math.hypot(o.x - c.x, o.y - c.y)
        if (d < nd) {
          nd = d
          near = o
        }
      }
      const cc = cmds.get(c)
      const nc = near ? cmds.get(near) : undefined
      const np = near ? os.plans.get(near) : undefined
      tm.trace({
        game: tm.traceGame ?? 0,
        t: now,
        id: c.player.id as string,
        x: c.x,
        y: c.y,
        a: w.control.a,
        v: speedOf(c),
        why: cWhy,
        cmdV: cc ? cc.speed : -1,
        cmdD: cc ? Math.hypot(cc.tx - c.x, cc.ty - c.y) : -1,
        cmdArrive: cc ? cc.arrive : false,
        cmdX: cc ? cc.tx : c.x,
        cmdY: cc ? cc.ty : c.y,
        held: w.t - w.possSince,
        oppD: nd,
        oppV: near ? speedOf(near) : 0,
        oppJob: near ? (os.leaving.has(near) ? 'change' : np ? jobName(np) : '?') : '',
        oppAct: near ? (actOf(near)?.act ?? '') : '',
        oppHit: near ? hitIntent.has(near) : false,
        oppCmdV: nc ? nc.speed : -1,
        oppCmdD: nc ? Math.hypot(nc.tx - c.x, nc.ty - c.y) : -1,
        oppStun: near ? near.stun : 0,
        oppX: near ? near.x : 0,
        oppY: near ? near.y : 0,
        stun: c.stun
      })
    }

    if (!celebration) stepChanges() // (at a whistle too: a change in dead time goes through the door - W3 S3)

    // Momentum upkeep: a surge runs out; a side kept in its own end `pinnedS` live seconds hands the other one a surge.
    if (MOMENTUM_PUSH.on && !pending && !celebration) {
      for (const s of sides) if (s.surge && now > (surgeUntil.get(s) ?? 0)) s.surge = false
      const inEnd = sides.find((s) => puck.x * s.a < -BLUE_X) ?? null
      if (!inEnd) pinnedIn = null
      else if (!pinnedIn || pinnedIn.side !== inEnd) pinnedIn = { side: inEnd, since: now }
      else if (now - pinnedIn.since > MOMENTUM_PUSH.pinnedS && !oppOf(inEnd).surge) startSurge(oppOf(inEnd), MOMENTUM_PUSH.pinS, 'pinned')
      if (tm) for (const s of sides) if (s.surge) tm.dbg['surgeS'] = (tm.dbg['surgeS'] ?? 0) + FRAME_DT
    }

    // Bursts (BURST): the first seconds after the puck changes hands, the men with ice to cover go flat out - the
    // side that won it up the ice (the stretch man, the D jumping in), the side that lost it back (the backcheck).
    if (BURST.on && !pending && !celebration && w.control && w.t - w.possSince < BURST.windowS) {
      const gain = w.control
      for (const s of sides) {
        for (const b of s.skaters) {
          if (b === w.carrier || s.leaving.has(b) || b.stun > 0) continue
          const raw = cmds.get(b)
          if (!raw || actOf(b)) continue
          const dx = (raw.tx - b.x) * s.a
          const far = Math.hypot(raw.tx - b.x, raw.ty - b.y)
          if (far < BURST.minFt) continue
          // up the ice for the side that won it, back toward his own net for the side that lost it
          if (s === gain ? dx < far * 0.5 : dx > -far * 0.5) continue
          cmds.set(b, { ...raw, speed: Math.max(raw.speed, b.caps.top * BURST.speedK), urgency: 1, arrive: raw.arrive && far < BURST.minFt * 1.5 })
          if (tm) tm.dbg['burst'] = (tm.dbg['burst'] ?? 0) + FRAME_DT
        }
      }
    }

    // Game flow: nobody skates into a cage - a line through a net goes round it.
    // (in a bout too: a fighter beside the cage skated at his man through its corner and stood there, fight.test seed 1)
    if (FLOW_PLAY.on && FLOW_PLAY.netRoute && (!pending || bout) && !celebration) {
      for (const s of sides) {
        for (const b of s.skaters) {
          const raw = cmds.get(b)
          if (!raw || Math.abs(b.x) < GOAL_X - 12) continue
          const wp = routeRoundNet(b.x, b.y, raw.tx, raw.ty, b.radius)
          if (wp) cmds.set(b, { ...raw, tx: wp.x, ty: wp.y, arrive: false })
        }
      }
    }
    // Nobody carries the puck through his own crease: his line goes round the front of it.
    if (OWN_CREASE.on && w.carrier && w.control && !pending) {
      const c = w.carrier
      const raw = cmds.get(c)
      const sg = -w.control.a
      if (raw && c !== w.control.goalie && c.x * sg > GOAL_X - 45) {
        const out = creasePush(raw.tx, raw.ty, sg, OWN_CREASE.offFt, OWN_CREASE.offFt)
        const to = out ?? { x: raw.tx, y: raw.ty }
        const wp = routeRoundCrease(c.x, c.y, to.x, to.y, sg, CREASE_R + OWN_CREASE.offFt)
        if (wp || out) cmds.set(c, { ...raw, tx: (wp ?? to).x, ty: (wp ?? to).y, arrive: false })
      }
    }

    // A goalie setting himself to shoot down the ice: that puck is his, and his own men get out of the way.
    for (const s of sides) if ((goalieRoom.get(s.sim) ?? -1) > now) {
      const g = s.goalie
      for (const b of s.skaters) {
        const raw = cmds.get(b), dx = b.x - g.x, dy = b.y - g.y, d = Math.max(0.01, Math.hypot(dx, dy)), R = GOALIE_AIM.room
        if (raw && (d < R || Math.hypot(raw.tx - g.x, raw.ty - g.y) < R)) cmds.set(b, { ...raw, tx: g.x + (dx / d) * (R + 1), ty: g.y + (dy / d) * (R + 1), arrive: true, urgency: 0.9 })
      }
    }

    // ---- Command shaping (once per frame). ----
    // Personal space: steer around teammates instead of bumping into them
    // (hard separation in physics made clustered men jitter). Tied up: a
    // defender goal-side and on the carrier slows him down.
    shaping.clear()
    for (const s of sides) {
      for (const b of s.skaters) {
        let ox = 0
        let oy = 0
        for (const o of s.skaters) {
          if (o === b) continue
          const dx = b.x - o.x
          const dy = b.y - o.y
          const d = Math.hypot(dx, dy)
          if (d < 7 && d > 0.01) {
            ox += (dx / d) * (7 - d) * 1.2
            oy += (dy / d) * (7 - d) * 1.2
          }
        }
        let sf = 1
        if (b === w.carrier && w.control) {
          const cs = w.control
          for (const o of oppOf(cs).skaters) {
            const od = Math.hypot(o.x - b.x, o.y - b.y)
            // (WALL_PRESS: on the wall a checker on his inside pins him against the boards too - he has nowhere to go)
            const wallPin = WALL_PRESS.on && od < WALL_PRESS.pinFt && distToBoards(b.x, b.y) < WALL_PRESS.pinBoardsFt && distToBoards(o.x, o.y) > distToBoards(b.x, b.y) + 0.5
            if (((o.x - b.x) * cs.a > 0 && od < 4.2) || wallPin) {
              const str = r01(b.player.ratings.physical.strength) - r01(o.player.ratings.physical.strength)
              sf = clamp(0.45 + str * 0.4, 0.25, 0.75)
              break
            }
          }
        }
        // No camping in the crease: a target inside it is moved to its edge.
        const raw = cmds.get(b)
        // (SHOT_CONTEST.creaseFt: the man on a carrier in tight takes him where he is, crease or not - held at its edge
        // he stood 7 ft off a shooter walking in at a crawl, 2026-12-13)
        const onTight = SHOT_CONTEST.on && b === s.presser && w.carrier !== null && w.control !== null && w.control !== s && Math.hypot(w.carrier.x + s.a * GOAL_X, w.carrier.y) < SHOT_CONTEST.creaseFt
        if (raw && b !== w.carrier && !onTight) {
          for (const sg of [1, -1]) {
            const cx = sg * GOAL_X
            const ddx = raw.tx - cx
            if (ddx * sg > 0.5) continue // behind the goal line
            const dd = Math.hypot(ddx, raw.ty)
            if (dd < 7.2) {
              const f = (7.4 - dd) / Math.max(dd, 0.5)
              ox += (ddx === 0 && raw.ty === 0 ? -sg : ddx) * f
              oy += raw.ty * f
            }
          }
        }
        // (a man in a scrum stands where it puts him, bodies and crease or not)
        shaping.set(b, inScrum(b) || withHurt(b) || (celebration?.side === s && celebration.scorer === s.goalie) ? { ox: 0, oy: 0, sf: 1 } : { ox, oy, sf })
      }
    }

    // ---- Physics substeps. ----
    for (let k = 0; k < SUBSTEPS && !ended; k++) {
      const all: Body[] = []
      for (const s of sides) {
        for (const b of s.skaters) {
          const raw = cmds.get(b) ?? { tx: b.x, ty: b.y, speed: 0, arrive: true, urgency: 0.3 }
          // A player drifting into shape reads the play continuously: his
          // target glides (≈0.45 s lag) instead of jumping every think — no
          // twitch. Racing/pressing/carrying men react at once.
          let tx = raw.tx
          let ty = raw.ty
          const sm = smooth.get(b)
          if (raw.urgency < 0.85 && b !== w.carrier && sm && !pending) {
            const f = DT / SHAPE_TUNING.smooth
            sm.x += (raw.tx - sm.x) * f
            sm.y += (raw.ty - sm.y) * f
            tx = sm.x
            ty = sm.y
          } else if (sm) {
            sm.x = raw.tx
            sm.y = raw.ty
          } else smooth.set(b, { x: raw.tx, y: raw.ty })
          const sh = shaping.get(b)
          const cmd: MoveCmd =
            sh && (sh.ox !== 0 || sh.oy !== 0 || sh.sf !== 1 || tx !== raw.tx)
              ? { ...raw, tx: tx + sh.ox, ty: ty + sh.oy, speed: raw.speed * sh.sf }
              : raw
          stepBody(b, cmd, DT)
          const held = heldBy.get(b)
          if (held) {
            const v = speedOf(b)
            if (now >= held.until || v < 0.1) heldBy.delete(b)
            else {
              const k = Math.max(0, 1 - (held.drag * DT) / v)
              b.vx *= k
              b.vy *= k
            }
          }
          // NET_FRONT: in front of a net nobody slides sideways faster than a skate allows -
          // the part of his speed ACROSS his facing bleeds off (he has to turn to go that way)
          if (NET_FRONT.on && b.stun <= 0 && !bout && Math.abs(Math.abs(b.x) - (GOAL_X - 9)) < 10 && Math.abs(b.y) < 14) {
            const lat = -b.vx * b.hy + b.vy * b.hx
            if (Math.abs(lat) > NET_FRONT.sideV) {
              const cut = (Math.abs(lat) - NET_FRONT.sideV) * Math.sign(lat) * Math.min(1, DT / NET_FRONT.sideTau)
              b.vx += b.hy * cut
              b.vy -= b.hx * cut
            }
          }
          all.push(b)
          if (tm) tm.noteAccel(b.accMag, speedOf(b))
        }
      }
      for (const s of sides) {
        stepGoalie(s)
        all.push(s.goalie)
      }
      const contacts: Contact[] = []
      resolveBodies(all, contacts)
      // A fight with hold taken: the two are tied by the jersey - nothing (a body brushing past,
      // a late stride) opens them past arm's length (it read 6.04 ft on one path against the bout's 6).
      const bt = bout as { plan: FightPlan; start: number; h: Body; a: Body } | null
      if (bt) {
        const grabAt = bt.plan.beats.find((q) => q.kind === 'grab')?.at
        if (grabAt !== undefined && now - bt.start > grabAt + 0.5) {
          const dxh = bt.h.x - bt.a.x
          const dyh = bt.h.y - bt.a.y
          const dh = Math.hypot(dxh, dyh)
          if (dh > BOUT_HOLD_FT) {
            const pull = (dh - BOUT_HOLD_FT) / 2 / dh
            bt.h.x -= dxh * pull
            bt.h.y -= dyh * pull
            bt.a.x += dxh * pull
            bt.a.y += dyh * pull
          }
        }
      }
      for (const b of all) constrainBody(b)
      // His own crease is shut to the man with the puck: what is left of a line into it slides round it, and a man who took the puck in
      // there is walked straight out.
      if (OWN_CREASE.on && w.carrier && w.control && w.carrier !== w.control.goalie) {
        const c = w.carrier
        const p = creasePush(c.x, c.y, -w.control.a, OWN_CREASE.bodyFront, OWN_CREASE.bodySide)
        if (p) {
          const step = Math.min(p.d, OWN_CREASE.outV * DT)
          c.x += p.nx * step
          c.y += p.ny * step
          const vn = c.vx * p.nx + c.vy * p.ny
          if (vn < 0) {
            c.vx -= vn * p.nx
            c.vy -= vn * p.ny
          }
        }
      }
      if (tm) tm.noteOverlap(all)
      // Contacts → hits (the physical game reads real collisions).
      for (const ct of contacts) {
        if (pending || celebration) break
        if (hurt && (ct.a === hurt.b || ct.b === hurt.b)) continue // nobody finishes a check on a man who is down
        const r = resolveHit(w, ct, hitIntent, rng, ctx.intensity ?? 0)
        if (!r) continue
        // this is the one (injury.ts): he goes down, and stays down
        const hurtBy = hitHurts(r)
        if (hurtBy) {
          r.knockdown = true
          r.pinned = false
        }
        hitKey = true
        // The contact pair (constraints.ts): the hitter drives through (or
        // holds the pin), the man hit staggers, goes down, or is pinned - both
        // committed for their share. Physics made the contact, so both bodies
        // are in range by construction.
        // (a stagger coasts at least its row: the stun IS the commit, physics.ts)
        if (!r.knockdown && !r.pinned) r.victim.stun = Math.max(r.victim.stun, ACTION_FLOOR.contact.stagger)
        const recvS = r.knockdown ? Math.max(r.victim.stun, DOWN_S.knockdown) : r.pinned ? Math.max(r.victim.stun, DOWN_S.pinned) : r.victim.stun
        setAct(r.hitter, r.pinned ? 'pin' : 'hit', r.pinned ? ACTION_FLOOR.contact.pinDoer : ACTION_FLOOR.contact.hitDoer)
        setAct(r.victim, r.knockdown ? 'down' : r.pinned ? 'pinned' : 'stagger', recvS)
        const pushFt = Math.max(0.1, Math.hypot(r.victim.x - r.hitter.x, r.victim.y - r.hitter.y))
        ev({
          t: T(),
          period,
          type: 'hit',
          push: { x: Math.round(((r.victim.x - r.hitter.x) / pushFt) * 100) / 100, y: Math.round(((r.victim.y - r.hitter.y) / pushFt) * 100) / 100 },
          by: r.hitter.player.id,
          on: r.victim.player.id,
          pos: { x: r.victim.x / HALF_X, y: r.victim.y / HALF_Y },
          force: Math.round(clamp((r.force - 4) / 26, 0, 1) * 100) / 100,
          kind: r.kind,
          targetHadPuck: r.hadPuck,
          ...(r.knockdown ? { knockdown: true } : {}),
          ...(r.pinned ? { pinned: true } : {}),
          receiverS: Math.round(recvS * 100) / 100
        })
        if (tm) tm.noteHit(r)
        // (momentum: a big hit lifts the hitter's bench)
        if (r.knockdown || r.force > MOMENTUM_PUSH.hitForce) startSurge(sideOf(r.hitter), MOMENTUM_PUSH.hitS, 'hit')
        if (r.knockdown || r.pinned) downUntil.set(r.victim, now + recvS)
        if (r.loosePuck && w.carrier === r.victim) {
          const ang = Math.atan2(r.victim.vy, r.victim.vx) + rng.float(-1, 1)
          loosen(Math.cos(ang) * rng.float(4, 10) + r.victim.vx * 0.3, Math.sin(ang) * rng.float(4, 10) + r.victim.vy * 0.3, null)
          flight!.tried.set(r.victim, now)
        }
        if (r.penalty && !delayed) callPenalty(r.hitter, sideOf(r.hitter)!, r.penalty, r.victim)
        maybeTheCode(r)
        if (hurtBy) goDown(r.victim, hurtBy, r.hitter)
      }
      now += DT
      // the period clock runs only in live play (stopped from the whistle to the drop)
      if (deadAt === null) clock += DT
      w.t = now
      w.left = period === 3 ? lengthSeconds - clock : undefined
      // A keyframe at the contact (W3 S4, VT11): a check lands between two 4 Hz
      // frames, and the picture interpolated straight from the bodies' approach
      // to their recoil, so the two men were drawn feet apart at the moment
      // of contact and the man hit seemed to slide on into the hitter.
      if (hitKey || (visibleCarrier() !== null && visibleCarrier() !== frameCarrier)) {
        hitKey = false
        if (now > lastFrameT + 1e-6) emitFrame()
      }
      const against = (delayed as { side: Side } | null)?.side // (the compiler cannot see that the calls above set it)
      if (against && !pending && deadAt === null && w.carrier && w.control === against && now - delayFrom >= DELAYED_CALL.controlS - 1e-9) stopPlay(dzDot(against, puck.y), 'defensive', against, 'penalty', 'penalty', against)
      if (deadAt !== null) continue
      if (k === SUBSTEPS - 1) battleTick()
      // The pass leaves the blade at the end of its release (constraints.ts).
      // (FACE_PLAY: still turned away from his target at the end of the sweep, he finishes the turn first - up to `maxWaitS`)
      // (PASS_PLAY: he leads his man from where he is NOW - the lead was drawn at the decision, up to 0.9 s before the release,
      // and the man had turned since; knocked down or off for a change, he is not ready: the pass is off)
      if (passWind && now >= passWind.due - 1e-9 && PASS_PLAY.on && passWind.to) {
        const r = passWind.to
        if (r.stun > 0 || passWind.s.leaving.has(r)) passWind = null
        else {
          const a = passWind.s.a
          let tf = Math.hypot(r.x - puck.x, r.y - puck.y) / passWind.speed
          tf = Math.hypot(r.x + r.vx * tf - puck.x, r.y + r.vy * tf - puck.y) / passWind.speed
          const wasIn = passWind.at.x * a > BLUE_X
          const ax = clamp(r.x + r.vx * tf, -97, 97)
          passWind.at = { x: wasIn && puck.x * a > BLUE_X ? a * Math.max(ax * a, BLUE_X + PASS_PLAY.lineFt) : ax, y: clamp(r.y + r.vy * tf, -40, 40) }
        }
      }
      if (passWind && now >= passWind.due - 1e-9 && FACE_PLAY.on && passWind.kind === 'pass' && passWind.pk !== 'rim' && passWind.pk !== 'drop' && passOff(passWind.c, passWind.at) > 0) {
        // (and if the turn never comes - he is held, or the man moved round behind him - the pass is off: he keeps it and
        // reads the play again; a blind one never leaves, owner: "blind backwards passes should nearly be 0")
        if (now - passWind.from < FACE_PLAY.maxWaitS && Math.hypot(passWind.s.a * GOAL_X - passWind.c.x, passWind.c.y) > FACE_PLAY.shotWaitMinFt) passWind.due = now + DT
        else {
          if (tm) tm.dbg['passCalledOff'] = (tm.dbg['passCalledOff'] ?? 0) + 1
          passWind = null
        }
      }
      if (passWind && now >= passWind.due - 1e-9) {
        const pw = passWind
        passWind = null
        if (w.carrier === pw.c && w.control === pw.s && !pending) {
          // His man kept skating through the sweep: lead him by that much more.
          const late = now - pw.from
          const at = PASS_PLAY.on ? pw.at : pw.to ? { x: pw.at.x + pw.to.vx * late, y: pw.at.y + pw.to.vy * late } : pw.at
          release(pw.c, pw.s, at, pw.speed, pw.lift, pw.kind, pw.to, pw.oneTimer, pw.pk)
          if (flight?.passEv) flight.passEv.releaseS = Math.round(late * 100) / 100
        }
      }
      if (zoneKnown) watchLine()
      if (w.delayedOffside) {
        const ds = w.delayedOffside
        // over when the puck leaves the zone or every attacker has cleared it (tag-up)
        if (!zoneIn.get(ds) || !anyOffside(ds)) w.delayedOffside = null
        else if (now >= noTagAt && deadAt === null) {
          noTagAt = Infinity
          callOffside(ds, false)
          continue
        }
      }

      // Puck.
      if (w.carrier) {
        const c = w.carrier
        w.lastHad.set(c, now)
        {
          const cs = w.control!
          const inClose = Math.hypot(cs.a * GOAL_X - c.x, c.y) < 30
          if (!inClose) w.nearSince = -1
          else if (w.nearBy !== c || w.nearSince < 0) {
            w.nearBy = c
            w.nearSince = now
          }
        }
        // Game flow: is he closed down (slow, with a checker on him), and since when
        {
          let nd = Infinity
          for (const o of oppOf(w.control!).skaters) nd = Math.min(nd, Math.hypot(o.x - c.x, o.y - c.y))
          if (!(speedOf(c) < FLOW_PLAY.closedV && nd < FLOW_PLAY.closedFt)) w.closedSince = -1
          else if (w.closedBy !== c || w.closedSince < 0) {
            w.closedBy = c
            w.closedSince = now
          }
        }
        const bp = bladePoint(c, now, speedOf(c) < 6 ? 1.3 : 0.8)
        const wasAt = { x: puck.x, y: puck.y }
        if (recv === c) {
          // Still arriving: it slides onto the blade at its own pace (never
          // slower than a soft pass), then sits there.
          // W3 S10 (VT21): the slide is his - the puck moves with him and
          // closes on the blade at that pace (it closed in the rink frame, so a
          // puck taken from behind a man skating 22 ft/s gained on him at 8 ft/s
          // and took 0.6 s to cross his skates); and it comes round his body
          // to the blade, never through his skates.
          if (recvGlide(c, bp, puck, DT, S10_DEV.glide)) recv = null
        } else recv = null
        if (recv !== c) {
          puck.x = bp.x
          puck.y = bp.y
        }
        // LINE_HOLD: his feet go over their line, the puck stays in at his stick's end while he digs in
        let holding = false
        if (LINE_HOLD.on && zoneKnown && !deke) {
          const s = w.control!
          const edge = BLUE_X - ZONE_EDGE_FT + 0.2
          const adv = c.x * s.a
          if (zoneIn.get(s) && c !== s.goalie && puck.x * s.a < edge && adv > BLUE_X - LINE_HOLD.reachFt && s.skaters.some((b) => b !== c && b.x * s.a > BLUE_X) &&
            stableDraw(w.carrierSince, (c.player.id as string) + ':hold') < LINE_HOLD.hold + LINE_HOLD.holdK * r01(c.player.ratings.technical.stickhandling)) {
            puck.x = s.a * edge
            holding = true
            if (c.vx * s.a < 0) c.vx += s.a * Math.min(-c.vx * s.a, c.caps.brake * LINE_HOLD.brakeK * DT)
          }
        }
        // (he lets it go over the line after all: it slides to his blade like a puck he takes, it jumped 7 ft to it)
        if (!holding && lineHeld === c && recv !== c && Math.hypot(bp.x - wasAt.x, bp.y - wasAt.y) > 1) {
          puck.x = wasAt.x
          puck.y = wasAt.y
          if (!recvGlide(c, bp, puck, DT, S10_DEV.glide)) recv = c
        }
        lineHeld = holding ? c : null
        // (nor does the puck on his blade go in there, or in through the cage; one he found in there only comes out)
        if (OWN_CREASE.on && c !== w.control!.goalie) {
          const sg = -w.control!.a
          const cage = netPush(puck.x, puck.y, sg, OWN_CREASE.puckFt)
          if (cage) {
            puck.x = cage.x
            puck.y = cage.y
          }
          const p = creasePush(puck.x, puck.y, sg, OWN_CREASE.puckFt, OWN_CREASE.puckFt)
          if (p) {
            const q = creasePush(wasAt.x, wasAt.y, sg, OWN_CREASE.puckFt, OWN_CREASE.puckFt)
            if (!q) {
              puck.x = p.x
              puck.y = p.y
            } else if (p.d > q.d) {
              const step = Math.min(q.d, OWN_CREASE.outV * DT)
              puck.x = wasAt.x + q.nx * step
              puck.y = wasAt.y + q.ny * step
            }
          }
        }
        puck.vx = c.vx
        puck.vy = c.vy
        // Offside: the puck carried over the blue line with a teammate ahead of it.
        const s = w.control!
        // A carrier reads the line: with a mate still in the zone he stops the
        // puck short of it (edges dug in) rather than walking it in offside —
        // offside is a mistake (a mate who didn't get out), not a habit.
        if (zoneKnown && !zoneIn.get(s) && puck.x * s.a >= BLUE_X + ZONE_EDGE_FT && anyOffside(s) && rng.chance(holdUp(s, c))) {
          const over = puck.x * s.a - (BLUE_X - 0.3)
          c.x -= s.a * over
          puck.x -= s.a * over
          if (c.vx * s.a > 0) c.vx = 0
          puck.vx = c.vx
        }
        lastHeld = { side: s, t: now }
        if (blueLines()) continue
      } else if (flight?.kind === 'shot' && flight.shot) {
        const sp = flight.shot
        const step = Math.hypot(puck.vx, puck.vy) * DT
        sp.travelled += step
        // WORK-QUEUE W: the puck flies a real arc to its height at the net (a tip: low to the stick, then on from there)
        if (sp.aimZ !== undefined) {
          const v = Math.max(sp.speed ?? 60, 1)
          const tipAt = sp.viaAt ?? 0
          if (sp.via) puck.z = arcZ(0, TIP_Z, tipAt / v, Math.min(sp.travelled, tipAt) / v)
          else {
            const z0 = sp.viaAt !== undefined ? TIP_Z : 0
            puck.z = arcZ(z0, sp.aimZ, (sp.travel - tipAt) / v, (Math.min(sp.travelled, sp.travel) - tipAt) / v)
          }
        }
        if (sp.lob) { const up = sp.travelled / Math.max(sp.speed ?? 60, 1); puck.z = up < sp.lob ? 16.1 * up * (sp.lob - up) : 0 }
        if (sp.via && sp.travelled >= (sp.viaAt ?? 0) && sp.travelled < sp.travel) {
          // off the tipper's stick: redirected at the same pace (a keyframe at the tip)
          const v = Math.hypot(puck.vx, puck.vy)
          puck.x = sp.via.x
          puck.y = sp.via.y
          const tl = Math.max(Math.hypot(sp.at.x - puck.x, sp.at.y - puck.y), 1e-6)
          puck.vx = ((sp.at.x - puck.x) / tl) * v
          puck.vy = ((sp.at.y - puck.y) / tl) * v
          sp.travelled = sp.viaAt ?? 0
          sp.via = undefined
          if (now > lastFrameT + 1e-6) emitFrame()
        } else if (sp.travelled >= sp.travel) {
          puck.x = sp.at.x
          puck.y = sp.at.y
          resolveShot(flight)
        } else {
          puck.x += puck.vx * DT
          puck.y += puck.vy * DT
          // a shot from outside the zone is an entry like any other
          if (blueLines()) continue
        }
      } else {
        // W3 S6: where the puck was before this step (the body contact and the
        // swept pickup check read its path, not just where it ends up)
        const px0 = puck.x
        const py0 = puck.y
        const res = stepPuck(puck, DT)
        if (lastPuckContact.c) notePuckContact(lastPuckContact.c)
        if (res === 'outOfPlay') {
          if (tm) tm.overGlass++
          // Shot over the glass from your own zone: delay of game.
          const fs0 = flight?.side
          if (fs0 && flight?.from && flight.releaseAdv < -BLUE_X && !delayed) {
            callPenalty(flight.from, fs0, 'delay of game', null, true)
            if (pending) continue
          }
          const dot = nearestDot({ x: puck.x, y: puck.y })
          stopPlay(dot, 'neutral', null, 'other', 'puckOutOfPlay')
          if (pending) pending.zone = Math.abs(dot.x) <= 25 ? 'neutral' : 'defensive'
          continue
        }
        const fs = flight?.side ?? null
        // Offside on any entry: pass, dump, chip, a puck knocked or bounced in.
        if (blueLines()) continue
        // Icing: shot from our side of the red line, crosses their goal line untouched.
        if (flight && flight.untouched && fs && flight.releaseAdv < 0 && puck.x * fs.a > GOAL_X && Math.abs(puck.y) > NET_HALF_W + 0.5) {
          if (!fs.shorthanded) {
            if (tm) tm.icings++
            puck.x = fs.a * GOAL_X
            stopPlay(dzDot(fs, puck.y), 'defensive', fs, 'icing', 'icing', fs)
            continue
          }
          flight.untouched = false
        }
        // Pickups and interceptions.
        // A loose puck at the goalie's pads: he smothers it (whistle) unless
        // an attacker gets a stick on it first.
        notePuckSpeed()
        if (coverByGoalie()) continue
        pickup(px0, py0)
        // W3 S6: a puck no stick took this substep meets skates, shins, bodies
        // and pads (a man cannot skate through a puck, nor a pass slide through him)
        if (S6_DEV.bodies && !w.carrier && flight && flight.kind !== 'shot' && puck.z <= 5.5) puckOnBodies(px0, py0)
        // Puck pinned on the boards in a scrum: whistle.
        if (!w.carrier && Math.hypot(puck.vx, puck.vy) < 3 && distToBoards(puck.x, puck.y) < 3.5) {
          let hN = 0
          let aN = 0
          for (const b of H.skaters) if (Math.hypot(b.x - puck.x, b.y - puck.y) < 5) hN++
          for (const b of A.skaters) if (Math.hypot(b.x - puck.x, b.y - puck.y) < 5) aN++
          if (hN > 0 && aN > 0) {
            if (boardPinSince < 0) boardPinSince = now
            else if (now - boardPinSince > 3) {
              boardPinSince = -1
              if (tm) tm.pinWhistles++
              const dot = nearestDot({ x: puck.x, y: puck.y })
              stopPlay(dot, 'neutral', null, 'other', 'boardPin')
              if (pending) pending.zone = Math.abs(dot.x) <= 25 ? 'neutral' : 'defensive'
              continue
            }
          } else boardPinSince = -1
        } else boardPinSince = -1
      }
    }

    if (pending && !celebration && !bout && !hurt) conductFaceoff()
    if (tm) {
      if (!pending && !celebration && deadAt === null) tm.liveSeconds += FRAME_DT
    }
  }

  // -------------------------------------------------------------------------
  // Helpers that close over the period state.
  // -------------------------------------------------------------------------
  /** The frame for the state at `now` (role/job and the W3 S2 act on every skater). */
  /**
   * W3 S4, the net-front box-out pair (constraints.ts contact.boxOut): the
   * defender who owns the net front (brain.ts NET_ROLES, on his man) and the
   * attacker he covers, both in reach in front of the net, shove for the spot.
   * Both are committed for the hold. The defender's strength and balance (and
   * his checking) against the screener's: the loser is moved off the spot - the
   * screener out of the goalie's eyes, or the defender back onto his crease.
   */
  function boxOuts(): void {
    if (!S4_DEV.boxOut) return
    const C = ACTION_FLOOR.contact
    for (const s of sides) {
      if (w.control === s || s.shorthanded) continue
      const opp = oppOf(s)
      const netX = -s.a * GOAL_X
      // only with the puck in our end (a shot can come)
      if (puck.x * s.a > -BLUE_X) continue
      for (const d of s.skaters) {
        const p = s.plans.get(d)
        if (!p || p.job !== 'mark' || !p.mark || !NET_ROLES.has(p.role)) continue
        const f = p.mark
        if (!opp.skaters.includes(f) || f === w.carrier || actOf(d) || actOf(f) || d.stun > 0 || f.stun > 0) continue
        // the man screening a shot from distance (brain.ts SCREEN), or parked on the crease
        if (opp.plans.get(f)?.job !== 'screen' && Math.hypot(f.x - netX, f.y) > 8) continue
        if (Math.hypot(f.x - netX, f.y) > C.boxOutNetFt || Math.hypot(d.x - f.x, d.y - f.y) > C.boxOutFt) continue
        if (now - (boxAt.get(d) ?? -99) < C.boxOutEvery) continue
        boxAt.set(d, now)
        const power = (b: Body, def: boolean): number =>
          0.55 * r01(b.player.ratings.physical.strength) + 0.3 * r01(b.player.ratings.physical.balance) + 0.15 * (def ? rDef(b.player.ratings.defensive.checking) : r01(b.player.ratings.technical.deflections))
        const dWins = rng.chance(clamp(0.5 + (power(d, true) - power(f, false)) * 1.2, 0.15, 0.85))
        // the loser goes off the spot: the screener away from the slot line, the defender back onto his crease
        const loser = dWins ? f : d
        const ux = dWins ? f.x - d.x : netX - d.x
        const uy = dWins ? f.y - d.y : -d.y
        const ul = Math.max(Math.hypot(ux, uy), 0.1)
        const holdS = NET_FRONT.on ? NET_FRONT.holdS : C.boxOut
        if (NET_FRONT.on) netPairs.push({ d, f, side: s, dWins, until: now + holdS, fx: f.x, fy: f.y, ux: ux / ul, uy: uy / ul })
        else {
          loser.vx += (ux / ul) * C.boxOutPush
          loser.vy += (uy / ul) * C.boxOutPush
        }
        // the winner's stick is free (a rebound is his to play), the loser's is tied up
        setAct(dWins ? d : f, 'boxOut', holdS)
        setAct(dWins ? f : d, 'boxedOut', holdS)
        ev({
          t: T(),
          period,
          type: 'battle',
          kind: 'netFront',
          pos: { x: (d.x + f.x) / 2 / HALF_X, y: (d.y + f.y) / 2 / HALF_Y },
          players: [d.player.id, f.player.id],
          // (the shove for the spot, not the puck: no winner, so no reader takes it for a puck touch - the offside judge would)
          winner: null,
          durationS: holdS,
          holdS
        })
      }
    }
  }
  /** NET_FRONT: the tied-up pairs hold their ground this think (planted, the defender goal-side, the loser walked off). */
  function holdNetPairs(): void {
    for (let i = netPairs.length - 1; i >= 0; i--) {
      const p = netPairs[i]!
      const { d, f, side: s } = p
      const opp = oppOf(s)
      const over = now >= p.until || puck.x * s.a > -BLUE_X || w.carrier === d || w.carrier === f || d.stun > 0 || f.stun > 0 ||
        !s.skaters.includes(d) || !opp.skaters.includes(f) || s.leaving.has(d) || opp.leaving.has(f) || pending !== null || bout !== null
      if (over) {
        netPairs.splice(i, 1)
        continue
      }
      const netX = -s.a * GOAL_X
      const k = clamp(1 - (p.until - now) / NET_FRONT.holdS, 0, 1)
      // the forward: on his spot (walked off it if he lost), chest to the puck
      const gx = p.fx + (p.dWins ? p.ux * NET_FRONT.giveFt * k : 0)
      const gy = p.fy + (p.dWins ? p.uy * NET_FRONT.giveFt * k : 0)
      cmds.set(f, { tx: gx, ty: gy, speed: NET_FRONT.walkV, arrive: true, urgency: 0.7, faceX: puck.x, faceY: puck.y })
      // the defender: goal-side of him, a stick's grip away, turned into him (walked back onto his crease if he lost)
      const nx = netX - gx
      const ny = -gy
      const nl = Math.max(Math.hypot(nx, ny), 0.1)
      const back = NET_FRONT.gapFt + (p.dWins ? 0 : NET_FRONT.giveFt * k)
      cmds.set(d, { tx: gx + (nx / nl) * back, ty: gy + (ny / nl) * back, speed: NET_FRONT.walkV, arrive: true, urgency: 0.7, faceX: f.x, faceY: f.y })
    }
  }

  /** W3 S4: each side's phase and system play (live 5v5 or not, as the brain last planned it). */
  function sysSnap(): { homeSystem?: string; awaySystem?: string } {
    if (deadAt !== null) return {}
    const h = systemLabel(H.team.table, H.playbook, H.team.breakout?.plan ?? null, H.team.ppEntry?.plan ?? null)
    const a = systemLabel(A.team.table, A.playbook, A.team.breakout?.plan ?? null, A.team.ppEntry?.plan ?? null)
    return { ...(h ? { homeSystem: h } : {}), ...(a ? { awaySystem: a } : {}) }
  }

  function emitFrame(): void {
    // W3 S2: the action he is committed to and how far into it (constraints.ts).
    const actSnap = (b: Body): { act?: string; actT?: number } => {
      const a = actOf(b)
      return a ? { act: a.act, actT: Math.round((now - a.from) * 100) / 100 } : {}
    }
    const snapOf = (s: Side, b: Body): SkaterSnapshot => {
      const plan = s.plans.get(b)
      const role = plan?.role || s.roles.get(b)
      const job = b === w.carrier ? 'carry' : s.leaving.has(b) ? 'change' : plan ? jobName(plan) : undefined
      return {
        player: b.player.id,
        pos: { x: clamp(b.x / HALF_X, -1, 1), y: clamp(b.y / HALF_Y, -1, 1) },
        facing: Math.round(Math.atan2(b.hy, b.hx) * 100) / 100,
        ...(role !== undefined ? { role } : {}),
        ...(job !== undefined ? { job } : {}),
        ...actSnap(b)
      }
    }
    for (const s of sides) {
      s.sim.unit.skaters.forEach((r, i) => {
        const b = s.skaters[i]
        if (!b) return
        r.pos.x = clamp(b.x / HALF_X, -1, 1)
        r.pos.y = clamp(b.y / HALF_Y, -1, 1)
        r.vel.x = b.vx
        r.vel.y = b.vy
      })
      const g = s.sim.unit.goalie
      g.pos.x = clamp(s.goalie.x / HALF_X, -1, 1)
      g.pos.y = clamp(s.goalie.y / HALF_Y, -1, 1)
    }
    const pk = deadAt ?? puck
    // W3 S7: the camera's focus (read-only: no state, no random numbers)
    const fc = deadAt === null && !pending
      ? playFocus({
        puck,
        carrier: w.carrier && recv !== w.carrier ? w.carrier : null,
        passTo: !w.carrier && w.passTo ? w.passTo : null,
        skaters: [...H.skaters, ...A.skaters],
      })
      : null
    ctx.stream.push({
      t: T(),
      playT: P(),
      period,
      type: 'frame',
      home: H.skaters.map((b) => snapOf(H, b)),
      away: A.skaters.map((b) => snapOf(A, b)),
      homeGoalie: { player: H.goalie.player.id, pos: { x: H.goalie.x / HALF_X, y: H.goalie.y / HALF_Y }, facing: Math.round(Math.atan2(H.goalie.hy, H.goalie.hx) * 100) / 100, ...actSnap(H.goalie) },
      awayGoalie: { player: A.goalie.player.id, pos: { x: A.goalie.x / HALF_X, y: A.goalie.y / HALF_Y }, facing: Math.round(Math.atan2(A.goalie.hy, A.goalie.hx) * 100) / 100, ...actSnap(A.goalie) },
      puck: { x: clamp(pk.x / HALF_X, -1, 1), y: clamp(pk.y / HALF_Y, -1, 1) },
      puckCarrier: deadAt === null && !pending && w.carrier && recv !== w.carrier ? w.carrier.player.id : null,
      ...(deadAt === null && puck.z > 0.05 ? { puckZ: Math.round(puck.z * 10) / 10 } : {}),
      ...(bodyTouch ? { puckTouch: bodyTouch.player.id } : {}),
      ...(w.delayedOffside ? { delayedOffside: w.delayedOffside === H ? 'home' as const : 'away' as const } : {}),
      ...(fc ? { focus: { x: Math.round(clamp(fc.x / HALF_X, -1, 1) * 1000) / 1000, y: Math.round(clamp(fc.y / HALF_Y, -1, 1) * 1000) / 1000 } } : {}),
      ...sysSnap(),
      ...(MOMENTUM_PUSH.on && H.surge ? { surge: 'home' as const } : MOMENTUM_PUSH.on && A.surge ? { surge: 'away' as const } : {})
    })
    bodyTouch = null
    lastFrameT = now
    frameCarrier = visibleCarrier()
    if (tm) tm.frames++
  }

  function sideOf(b: Body): Side | null {
    if (H.skaters.includes(b)) return H
    if (A.skaters.includes(b)) return A
    return null
  }

  function anyOffside(s: Side): boolean {
    for (const b of s.skaters) {
      if (b === w.carrier && b !== aheadAtGain) continue
      if (b.x * s.a > BLUE_X + 1) return true
    }
    return false
  }

  /**
   * The blue lines, after the puck moved this substep (whatever moved it: a
   * carry, a pass, a dump, a shot, a chip, a bounce). Returns true when the
   * play was whistled dead. An entry is judged for the side whose zone it is
   * only if that side propelled the puck in: carried in → offside now;
   * anything else → delayed offside (rule 83).
   */
  function blueLines(): boolean {
    if (!zoneKnown) {
      for (const s of sides) zoneIn.set(s, puck.x * s.a >= BLUE_X + ZONE_EDGE_FT)
      zoneKnown = true
      return false
    }
    for (const s of sides) {
      const adv = puck.x * s.a
      if (zoneIn.get(s)) {
        // out only once it has completely left (over the line's far edge)
        if (adv < BLUE_X - ZONE_EDGE_FT) {
          zoneIn.set(s, false)
          lineKeyframe()
        }
        continue
      }
      if (adv < BLUE_X + ZONE_EDGE_FT) continue
      zoneIn.set(s, true)
      lineKeyframe()
      const carried = w.carrier !== null && w.control === s
      // the defenders put it in their own zone: nobody is offside
      // (... unless they only knocked it off the man of `s` who had just let it out over the line himself: his mates inside are offside)
      if (!carried && propelledBy !== s && !(flight?.kind === 'loose' && lastHeld && lastHeld.side === s && now - lastHeld.t < 0.6)) continue
      if (checkOffside(s, carried)) return true
      s.entryAt = now
      if (!tm) continue
      if (!carried) {
        if (flight?.kind === 'dump') tm.entriesDump++
        else if (flight?.kind === 'pass') tm.entriesPass++
        continue
      }
      tm.entriesCarry++
      // Entry numbers (scorecard definition): attackers level/ahead vs defenders goal-side.
      const adv0 = puck.x * s.a
      let atk = 0
      let def = 0
      let caught = 0
      for (const b of s.skaters) if (b.x * s.a >= adv0 - 10) atk++
      for (const o of oppOf(s).skaters) {
        if (o.x * s.a > adv0) def++
        else if (o.x * s.a < adv0 - 20) caught++
      }
      const key = `${atk}v${def}${now - w.possSince <= 8 ? 'T' : ''} c${caught}`
      tm.entryNumbers[key] = (tm.entryNumbers[key] ?? 0) + 1
      if (def === 0 && tm.entryLog.length < 40) tm.entryLog.push(`P${period} ${now.toFixed(1)} ${key}`)
      if (atk > def && now - w.possSince <= 8) {
        const how = turnSnap.split('@')[0] + ':' + (Number(turnSnap.split('@')[1]?.split(' ')[0] ?? 0) < -BLUE_X ? 'DZ' : Number(turnSnap.split('@')[1]?.split(' ')[0] ?? 0) < BLUE_X ? 'NZ' : 'OZ')
        tm.dbg[`odd:${how}`] = (tm.dbg[`odd:${how}`] ?? 0) + 1
        const at = Number(turnSnap.split('@')[1]?.split(' ')[0] ?? 0)
        const zone = at < -BLUE_X ? 'DZ' : at < BLUE_X ? 'NZ' : 'OZ'
        tm.dbg[`oddZone:${zone}`] = (tm.dbg[`oddZone:${zone}`] ?? 0) + 1
        if (tm.dbgLog.length < 60) tm.dbgLog.push(`${key} poss ${(now - w.possSince).toFixed(1)}s | ${turnSnap}`)
      }
    }
    return false
  }

  /** EARLY_MATE: when each man went over their line ahead of the puck (one who was in there when the puck came out: long ago). */
  function watchLine(): void {
    for (const s of sides) {
      const inside = zoneIn.get(s)
      for (const b of s.skaters) {
        if (b.x * s.a <= BLUE_X) overAt.delete(b)
        else if (inside) overAt.set(b, -99)
        else if (!overAt.has(b)) overAt.set(b, now)
      }
    }
  }
  /** EARLY_MATE: the chance he holds up at the line with a mate offside. */
  function holdUp(s: Side, c: Body): number {
    if (!EARLY_MATE.on) return OFFSIDE_READ
    const fast = clamp((c.vx * s.a - EARLY_MATE.v0) / (EARLY_MATE.v1 - EARLY_MATE.v0), 0, 1)
    if (fast <= 0 || s.skaters.some((b) => b !== c && b.x * s.a > BLUE_X + 1 && now - (overAt.get(b) ?? -99) > EARLY_MATE.lateS)) return OFFSIDE_READ
    return OFFSIDE_READ + (EARLY_MATE.read + EARLY_MATE.readK * r01(c.player.ratings.mental.vision) - OFFSIDE_READ) * fast
  }

  /**
   * W3 S6: a keyframe when the puck enters or leaves a zone, so the stream (and
   * the offside judge, VT18) sees every crossing - a carried puck that dips over
   * the line and back between two 4 Hz frames was an entry the frames never
   * showed (the judge then read the next crossing as the entry).
   */
  function lineKeyframe(): void {
    if (S6_DEV.bodies && !pending && !celebration && deadAt === null && now > lastFrameT + 1e-6) emitFrame()
  }

  function callOffside(s: Side, carried: boolean): void {
    if (tm) tm.offsides++
    w.delayedOffside = null
    stopPlay(dotFt(s.a * DOT_NZ_X, puck.y >= 0 ? DOT_Y : -DOT_Y), 'neutral', null, 'offside', carried ? 'offsideCarried' : 'offsideTouch', s)
  }

  /**
   * The puck crossed `s`'s offensive blue line. Carried over with a teammate
   * ahead of it: offside, whistle. Passed or shot in: DELAYED offside — play
   * on while the offending men tag up; whistle only if the attackers touch
   * the puck in the zone before they all get back out (NHL rule 83).
   */
  function checkOffside(s: Side, carried: boolean): boolean {
    // W3 S8 (reel S7 VT18): a man the puck is still sliding to (the reception
    // glide, `recv`) is not yet in possession - over the line ahead of it he
    // is offside like anyone else (he used to be excused as its carrier, and
    // the frames, which name him only once it is on his blade, read it as a
    // man offside touching the puck unwhistled)
    const gliding = S8_DEV.glide && carried && w.carrier !== null && recv === w.carrier && w.carrier.x * s.a > BLUE_X + 1
    if (!anyOffside(s) && !gliding) return false
    if (carried) {
      if (tm) { const off = s.skaters.filter((b) => b !== w.carrier && b.x * s.a > BLUE_X + 1); const k = `offC:${off.length}:${off.map((b) => (b.vx * s.a < -2 ? "out" : b.vx * s.a > 2 ? "in" : "still")).join("")}:cv${Math.round((w.carrier ? w.carrier.vx * s.a : 0) / 10) * 10}`; tm.dbg[k] = (tm.dbg[k] ?? 0) + 1 }
      callOffside(s, true)
      return true
    }
    w.delayedOffside = s
    noTagAt = Infinity
    w.noTag = null
    if (NO_TAG.on) for (const b of s.skaters) {
      if (b.x * s.a <= BLUE_X + 1 || now - (overAt.get(b) ?? -99) > EARLY_MATE.lateS || !w.early?.has(b)) continue
      const u = stableDraw(now, (b.player.id as string) + ':tag') / (NO_TAG.p * (1 - NO_TAG.readK * r01(b.player.ratings.mental.anticipation)))
      const at = now + NO_TAG.s0 + (NO_TAG.s1 - NO_TAG.s0) * u
      if (u < 1 && at < noTagAt) {
        noTagAt = at
        w.noTag = b
      }
    }
    if (tm) tm.delayedOffsides++
    return false
  }

  function coverByGoalie(): boolean {
    if (puck.z > 1 || Math.hypot(puck.vx, puck.vy) > 7) return false
    for (const s of sides) {
      if (s.sim.pulled) continue
      const g = s.goalie
      if (Math.hypot(g.x - puck.x, g.y - puck.y) > 2.8) continue
      if (now - (goalieStopAt.get(s.sim) ?? -99) < 3) continue
      if (!rng.chance(SECOND_SHOTS.on ? SECOND_SHOTS.cover : 0.07)) continue
      // An attacker's stick right there keeps it alive.
      const opp = oppOf(s)
      let jam = false
      for (const b of opp.skaters) if (Math.hypot(b.x - puck.x, b.y - puck.y) < 2.2) jam = true
      if (jam && rng.chance(0.5)) return false
      const dot = dzDot(s, puck.y)
      stopPlay(dot, zoneOf(dot, opp), s, 'goalieFreeze', 'goalieFreeze', s)
      return true
    }
    return false
  }

  // --- The code: answering a dirty (or star-rattling) hit. ------------------
  function maybeTheCode(r: { hitter: Body; victim: Body; force: number; penalty: string | null }): void {
    if (codeDue) return
    const vs = sideOf(r.victim)
    if (!vs) return
    const dirty = r.penalty === 'boarding' || r.penalty === 'charging' || r.penalty === 'elbowing'
    const star = r.victim.player.composites.scoring >= 72 && r.force > 20
    if (!dirty && !star) return
    // The toughest man on the ice for the victim's side steps up.
    let ans: Body | null = null
    let best = -1
    for (const b of vs.skaters) {
      if (b === r.victim && !dirty) continue
      const tough = (b.player.fighting ?? b.player.composites.penaltyProne) + r01(b.player.ratings.mental.aggression) * 40 + (actsAsEnforcer(b.player) ? 40 : 0) + (Math.hypot(b.x - r.hitter.x, b.y - r.hitter.y) < HEAT_PLAY.codeNearFt ? HEAT_PLAY.codePairK * pairHeat(b, r.hitter) : 0)
      if (tough > best) {
        best = tough
        ans = b
      }
    }
    if (!ans) return
    // (a hot night makes an answer likelier: the heat over an ordinary night's, HEAT_PLAY.codeOdds at most)
    const hot = Math.min(HEAT_PLAY.codeOdds, Math.max(1, heatT.scrumOdds(P()) - SCRUM_ODDS_ORDINARY + 1))
    const p = clamp((best / 160) * (dirty ? 0.3 : 0.1) * (1 + (ctx.intensity ?? 0) * 0.8) * hot, 0, 0.6)
    if (rng.chance(p)) codeDue = { answerer: ans, hitter: r.hitter, victim: r.victim, penalty: r.penalty, side: vs }
  }
  /**
   * Rivalry heat after the whistle (HEAT_PLAY): the hottest pair on the ice,
   * if they are near each other when play stops, gets into it - a dead-time
   * tie-up, sometimes a roughing minor (or coincidental minors). Its own rng,
   * hashed from the moment and the two men: the game's main stream is untouched.
   */
  function postWhistleScrum(): void {
    if (period > 3 && suddenDeath) return
    let pick: { h: Body; a: Body; heat: number } | null = null
    for (const hb of H.skaters) {
      for (const ab of A.skaters) {
        const ph = pairHeat(hb, ab)
        if (ph < HEAT_PLAY.scrumPair || Math.hypot(hb.x - ab.x, hb.y - ab.y) > HEAT_PLAY.scrumFt) continue
        if (!pick || ph > pick.heat) pick = { h: hb, a: ab, heat: ph }
      }
    }
    if (!pick) return
    const idHash = (id: string): number => { let h = 2166136261; for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619); return h >>> 0 }
    const srng = new Rng(deriveSeed(Math.round(P() * 100), idHash(pick.h.player.id as string), idHash(pick.a.player.id as string), 31))
    if (!srng.chance(clamp(HEAT_PLAY.scrumK * heatT.scrumOdds(P()), 0, 0.6))) return
    if (tm) tm.scrums++
    // they go at each other and tie up (dead time: the clock is stopped)
    const { h, a } = pick
    // (a man already in the scrum at the net is where he is)
    if (!inScrum(h) && !inScrum(a)) {
      const d = Math.max(0.1, Math.hypot(a.x - h.x, a.y - h.y))
      const push = Math.min(8, d * 1.5)
      h.vx += ((a.x - h.x) / d) * push
      h.vy += ((a.y - h.y) / d) * push
      a.vx -= ((a.x - h.x) / d) * push
      a.vy -= ((a.y - h.y) / d) * push
      setAct(h, 'tieUp', HEAT_PLAY.scrumS)
      setAct(a, 'tieUp', HEAT_PLAY.scrumS)
    }
    const u = srng.float(0, 1)
    if (u >= HEAT_PLAY.rough + HEAT_PLAY.offset) return
    const absNow = absBase + clock
    const aggr = (b: Body): number => r01(b.player.ratings.mental.aggression) + b.player.composites.penaltyProne / 100
    const sit = (b: Body, drawn: Body): void => {
      const s = sideOf(b)!
      const waitS = s.sim.sendOff(b.player.id, absNow, PENALTY_SECONDS)
      stat(ctx, b.player.id).penaltyMinutes += 2
      ev({ t: T(), period, type: 'penalty', player: b.player.id, infraction: 'roughing', minutes: 2, drawnBy: drawn.player.id, ...(waitS > 0 ? { waitS } : {}) })
      if (tm) {
        tm.penalties++
        tm.infractions.roughing = (tm.infractions.roughing ?? 0) + 1
      }
    }
    if (u < HEAT_PLAY.offset) {
      sit(h, a)
      sit(a, h)
    } else {
      const instigator = aggr(h) >= aggr(a) ? h : a
      sit(instigator, instigator === h ? a : h)
    }
  }
  // --- A man hurt (injury.ts): he goes down, the whistle, off through the bench door. -------------------------
  /** Tonight's injury is due for a man of this side who is out there and up. */
  function injuryDue(b: Body): boolean {
    const ij = ctx.injury
    return !!ij && !ij.done && !hurt && !bout && !boutDue && !pending && absBase + clock >= ij.plan.atSecond && (ij.plan.homeSide ? H : A).skaters.includes(b)
  }
  function hitHurts(r: { victim: Body; force: number; boards: boolean; knockdown: boolean; pinned: boolean }): 'hit' | 'boards' | null {
    if (!injuryDue(r.victim)) return null
    if (!r.knockdown && !r.pinned && (r.force - 4) / 26 < INJURY_PLAY.hitForce) return null
    const cause = r.boards ? 'boards' : 'hit'
    return hurts(ctx.injury!.rng, cause, r.victim) ? cause : null
  }
  function maybeHurt(b: Body, cause: 'block' | 'tangle', by: Body): void {
    if (injuryDue(b) && hurts(ctx.injury!.rng, cause, b)) goDown(b, cause, by)
  }
  function goDown(b: Body, cause: InjuryCause, by?: Body): void {
    const s = sideOf(b)
    if (!s) return
    // (a fight's injury has no plan of its own: its draws are hashed from the moment, the game's dice untouched)
    const inFight = cause === 'fight'
    const serious = inFight || !ctx.injury ? stableDraw(now, b.player.id as string) < INJURY_PLAY.serious[cause] : ctx.injury.rng.chance(INJURY_PLAY.serious[cause])
    if (!inFight) {
      ctx.injury!.done = true
      stat(ctx, b.player.id).leftGame = true
      s.sim.sidelined.push({ expiresAt: Number.MAX_SAFE_INTEGER, playerId: b.player.id })
    }
    const e: InjuryEvent = {
      t: T(), period, type: 'injury', player: b.player.id, team: s.sim.team.id, pos: { x: b.x / HALF_X, y: b.y / HALF_Y }, cause,
      severity: serious ? 'serious' : 'light', ...(by ? { byPlayer: by.player.id } : {})
    }
    ev(e)
    hurt = { b, at: now, whistleAt: null, riseAt: Infinity, goAt: Infinity, serious, ev: e, helpers: [], mass: b.mass }
    hitIntent.delete(b)
    if (w.passTo === b) w.passTo = null
    if (inFight) return // on his feet already: the linesmen have them apart
    if (w.carrier === b) loosen(b.vx * 0.5, b.vy * 0.5, null)
    b.stun = 1e6
    // (men go round him: he is not shoved along the ice, nor held up on his way off)
    b.mass *= 20
    setAct(b, 'down', 1e6)
    downUntil.set(b, Infinity)
  }
  function stepHurt(): void {
    const h = hurt!
    const s = sideOf(h.b)
    if (!s) {
      hurt = null
      return
    }
    const sec = (t: number): number => Math.round((t - h.at) * 100) / 100
    const k = h.serious ? 1 : 0
    if (h.whistleAt === null) {
      h.whistleAt = now
      h.ev.whistleS = sec(now)
      h.riseAt = h.ev.cause === 'fight' ? now : now + INJURY_PLAY.lieS[k] + 1.5 * stableDraw(now, h.b.player.id as string)
      h.goAt = h.riseAt + (h.ev.cause === 'fight' ? 0.5 : INJURY_PLAY.riseS[k])
      h.ev.riseS = sec(h.riseAt)
      h.ev.goS = sec(h.goAt)
      h.helpers = s.skaters
        .filter((b) => b !== h.b && (downUntil.get(b) ?? -1) <= now)
        .sort((p, q) => Math.hypot(p.x - h.b.x, p.y - h.b.y) - Math.hypot(q.x - h.b.x, q.y - h.b.y))
        .slice(0, h.serious ? 2 : 1)
      h.ev.helpers = h.helpers.map((b) => b.player.id)
    }
    // the draw waits for him
    if (pending) pending.since = now
    if (now >= h.riseAt && h.b.stun > 0) {
      h.b.stun = 0
      h.b.vx = h.b.vy = 0
      acts.delete(h.b)
      downUntil.delete(h.b)
    }
    // (a light one: his team-mate sees him up and leaves him to it)
    if (!h.serious && now >= h.goAt) h.helpers = []
    const gate = gateOf(s)
    if (now >= h.goAt && (Math.hypot(h.b.x - gate.x, h.b.y - gate.y) <= DOOR_HANDOVER_FT || now - h.goAt > INJURY_PLAY.walkCapS)) {
      h.ev.offS = sec(now)
      h.b.mass = h.mass
      hurt = null
      // his place is taken at the door: by the change he is already part of, else a man sent on for him
      if (!changing.get(s)?.swaps.some((x) => x.out === h.b)) {
        creditShift(s, now)
        deploySide(s, true)
      }
      return
    }
    for (const [b, c] of hurtCmds(h, now, gate)) cmds.set(b, c)
  }
  function settleTheCode(): boolean {
    const c = codeDue
    codeDue = null
    // (a man is lying there: nobody drops the gloves over him)
    if (!c || hurt) return false
    const hs = sideOf(c.hitter)
    if (!hs || !c.side.skaters.includes(c.answerer) || !hs.skaters.includes(c.hitter) || boutDue || bout) return false
    const absNow = absBase + clock
    // Gloves off, or just a shove after the whistle (roughing).
    const willing = (c.hitter.player.fighting ?? 50) + r01(c.hitter.player.ratings.mental.aggression) * 40
    if (rng.chance(clamp(willing / 120, 0.2, 0.85))) {
      // (its own rng for the bout, hashed from the moment and the two men: the game's main stream is untouched)
      const idHash = (id: string): number => { let h = 2166136261; for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619); return h >>> 0 }
      const brng = new Rng(deriveSeed(Math.round(absNow * 100), idHash(c.hitter.player.id as string), idHash(c.answerer.player.id as string)))
      const hit = { by: c.hitter, on: c.victim, penalty: c.penalty }
      boutDue = c.side === H ? { h: c.answerer, a: c.hitter, cause: 'code', rng: brng, hit } : { h: c.hitter, a: c.answerer, cause: 'code', rng: brng, hit }
    } else {
      const waitS = c.side.sim.sendOff(c.answerer.player.id, absNow, PENALTY_SECONDS)
      stat(ctx, c.answerer.player.id).penaltyMinutes += 2
      ev({ t: T(), period, type: 'penalty', player: c.answerer.player.id, infraction: 'roughing', minutes: 2, drawnBy: c.hitter.player.id, ...(waitS > 0 ? { waitS } : {}) })
      if (tm) tm.penalties++
    }
    if (tm) tm.codeAnswers++
    return true
  }

  /** Why these two are going, read back from what this game's stream already holds (FightEvent.why; nothing is decided here). */
  function fightWhy(d: NonNullable<typeof boutDue>): FightWhy {
    const hId = d.h.player.id as string
    const aId = d.a.player.id as string
    const why: FightWhy = { score: { home: H.sim.goals, away: A.sim.goals }, hits: 0, ...(ctx.heat ? { carried: ctx.heat } : {}) }
    let answered: Extract<GameEvent, { type: 'hit' }> | null = null
    for (const e of ctx.stream) {
      if (e.type !== 'hit') continue
      why.hits++
      if (d.hit && (e.by as string) === (d.hit.by.player.id as string) && (e.on as string) === (d.hit.on.player.id as string)) answered = e
    }
    if (d.hit && answered) {
      why.hit = { by: answered.by, on: answered.on, period: answered.period, t: answered.t, ...(d.hit.penalty ? { penalty: d.hit.penalty } : {}), ...(answered.knockdown ? { knockdown: true } : {}) }
    }
    let count = 0
    let last: Extract<GameEvent, { type: 'hit' }> | null = null
    for (const e of ctx.stream) {
      if (e.type !== 'hit' || e === answered) continue
      const by = e.by as string
      const on = e.on as string
      if ((by === hId && on === aId) || (by === aId && on === hId)) { count++; last = e }
    }
    if (last) why.between = { by: last.by, on: last.on, period: last.period, t: last.t, count }
    return why
  }

  // --- A fight at the stoppage (fight.ts): the whole bout is planned at the drop. ---
  function startBout(): void {
    const d = boutDue!
    boutDue = null
    const spot = fightSpot(d.h, d.a, HALF_X, HALF_Y)
    // (W3 S9: a man still skating away from the spot at the whistle has to stop first - his
    // stopping distance at ~25 ft/s/s counts in the approach, or he is short of the grab)
    const toSpot = (b: Body): number => {
      const dd = Math.hypot(b.x - spot.x, b.y - spot.y)
      const away = dd > 0.1 ? Math.max(0, (b.vx * (b.x - spot.x) + b.vy * (b.y - spot.y)) / dd) : 0
      return dd + (away * away) / 25
    }
    const gap = Math.max(toSpot(d.h), toSpot(d.a))
    const plan = planFight(fighterOf(d.h.player, d.h.energy), fighterOf(d.a.player, d.a.energy), d.rng, approachSeconds(gap))
    bout = { plan, start: now, ang: Math.atan2(d.h.y - d.a.y, d.h.x - d.a.x), spot, h: d.h, a: d.a }
    // a fighter on his way to the bench for a change stays out: he has business first
    for (const ch of changing.values()) {
      for (let i = ch.swaps.length - 1; i >= 0; i--) if (ch.swaps[i].out === d.h || ch.swaps[i].out === d.a) ch.swaps.splice(i, 1)
      if (ch.queue) ch.queue = ch.queue.filter((q) => q.out !== d.h && q.out !== d.a)
    }
    for (const s of sides) for (const b of [d.h, d.a]) s.leaving.delete(b)
    for (const b of [d.h, d.a]) setAct(b, 'fight', plan.boxAt)
    const ref = (s: 'home' | 'away' | null) => (s === 'home' ? d.h.player.id : s === 'away' ? d.a.player.id : null)
    ev({
      t: T(), period, type: 'fight', home: d.h.player.id, away: d.a.player.id, pos: { x: spot.x / HALF_X, y: spot.y / HALF_Y },
      beats: plan.beats, separateAt: plan.separateAt, boxAt: plan.boxAt, durationS: plan.durationS, ending: plan.ending,
      winner: ref(plan.winner), down: ref(plan.down), thrown: plan.thrown, landed: plan.landed, injured: ref(plan.injured), cause: d.cause,
      why: fightWhy(d)
    })
  }
  function stepBout(): void {
    const b = bout!
    const tau = now - b.start
    // (both men stay on the ice for the bout; if one is somehow gone, it is over)
    if (tau >= b.plan.boxAt || !H.skaters.includes(b.h) || !A.skaters.includes(b.a)) return endBout()
    const fc = fighterCmds(b.plan, tau, b.ang, b.spot, b.h, b.a)
    cmds.set(b.h, fc.home)
    cmds.set(b.a, fc.away)
    for (const s of sides) s.skaters.forEach((x, i) => {
      if (x !== b.h && x !== b.a) cmds.set(x, ringCmd(b.spot, x, (i % 2 === 0) === (s === H) ? 1 : -1, HALF_X, HALF_Y))
    })
  }
  function endBout(): void {
    const b = bout!
    bout = null
    const hurtSide = b.plan.injured
    const absNow = absBase + clock
    for (const [s, x, side] of [[H, b.h, 'home'], [A, b.a, 'away']] as const) {
      const hurt = b.plan.injured === side
      s.sim.sidelined.push({ expiresAt: hurt ? Number.MAX_SAFE_INTEGER : absNow + FIGHT_MAJOR_SECONDS, playerId: x.player.id })
      stat(ctx, x.player.id).penaltyMinutes += 5
      if (hurt) stat(ctx, x.player.id).leftGame = true
      ev({ t: T(), period, type: 'penalty', player: x.player.id, infraction: 'fighting', minutes: 5 })
      acts.delete(x)
    }
    if (tm) tm.fights++
    // hurt in it (fight.ts): he is not led to the box, he is taken to his bench
    if (hurtSide) goDown(hurtSide === 'home' ? b.h : b.a, 'fight', hurtSide === 'home' ? b.a : b.h)
    for (const s of sides) {
      creditShift(s, now)
      deploySide(s, true)
    }
    // the draw waits while they are led off
    if (pending) pending.since = now + 3
  }

  // --- Battles: a contested puck both teams are fighting for. ---------------
  function battleTick(): void {
    if (pending || celebration) return
    const near = (s: Side): Body[] => s.skaters.filter((b) => Math.hypot(b.x - puck.x, b.y - puck.y) < 4.5)
    const nh = near(H)
    const na = near(A)
    const nearNet = Math.abs(Math.abs(puck.x) - GOAL_X) < 15 && Math.abs(puck.y) < 12
    const contested = nh.length > 0 && na.length > 0 && (w.carrier === null || distToBoards(puck.x, puck.y) < 8 || nearNet)
    if (contested) {
      if (!battle) {
        const kind = distToBoards(puck.x, puck.y) < 8 ? 'boards' : nearNet ? 'netFront' : 'loosePuck'
        battle = { start: now, x: puck.x, y: puck.y, kind, players: new Set(), last: now }
      }
      for (const b of [...nh, ...na]) battle.players.add(b)
      battle.last = now
    } else if (battle && now - battle.last > 0.5) {
      endBattle(w.carrier)
    }
  }
  function endBattle(winner: Body | null): void {
    if (!battle) return
    const b = battle
    battle = null
    const dur = b.last - b.start
    if (dur < 1) return
    ev({
      t: T(),
      period,
      type: 'battle',
      kind: b.kind,
      pos: { x: b.x / HALF_X, y: b.y / HALF_Y },
      players: [...b.players].map((p) => p.player.id),
      winner: winner && b.players.has(winner) ? winner.player.id : winner ? winner.player.id : null,
      durationS: Math.round(dur * 10) / 10
    })
    if (tm) tm.battles++
  }

  // --- W3 S6: the puck against bodies, and its speed sanity ----------------
  function notePuckContact(c: PuckContact): void {
    if (!tm) return
    tm.puck.contacts[c.surface] = (tm.puck.contacts[c.surface] ?? 0) + 1
    if (c.vOut > c.vIn + 0.5) tm.puck.gained++
  }
  /** Skates, shins, bodies and goalie pads in the free puck's path this substep. */
  function puckOnBodies(px0: number, py0: number): void {
    const f = flight
    const list: { b: Body; goalie: boolean }[] = []
    for (const s of sides) {
      for (const b of s.skaters) {
        // his own release (the blade is in front of him; a drop pass goes by his skates)
        if (f && f.from === b && now - releasedAt < 0.3) continue
        list.push({ b, goalie: false })
      }
      if (!s.sim.pulled) list.push({ b: s.goalie, goalie: true })
    }
    const hit = puckOffBodies(puck, px0, py0, DT, list)
    if (!hit) return
    notePuckContact(hit.c)
    bodyTouch = hit.b
    const hs = sideOf(hit.b) ?? (H.goalie === hit.b ? H : A.goalie === hit.b ? A : null)
    if (f) f.untouched = false
    if (hs) propelledBy = hs
    // a delayed offside: an attacker it bounced off in the zone has touched it (whistle)
    if (hs && w.delayedOffside === hs && zoneIn.get(hs) && hit.b !== hs.goalie) {
      if (tm) tm.dbg['offBounce'] = (tm.dbg['offBounce'] ?? 0) + 1
      callOffside(hs, false)
    }
  }
  /** Fastest free puck by what sent it, and any over the plausible cap for that action (constraints.ts PUCK_SPEED). */
  function notePuckSpeed(): void {
    if (!tm) return
    const v = Math.hypot(puck.vx, puck.vy)
    const k = flight ? flight.kind : 'none'
    if (v > (tm.puck.maxSpeed[k] ?? 0)) tm.puck.maxSpeed[k] = Math.round(v * 10) / 10
    // a wide shot carries on at shot speed (it came off a shooter's stick); anything else is a pass / rim / loose puck
    const shotBorn = flight?.kind === 'loose' && flight.from !== null && flight.untouched
    if (v > (shotBorn ? PUCK_SPEED.shot : PUCK_SPEED.pass) + 0.5) tm.puck.overCap++
  }

  /** HOUSE_STICK: a pass of theirs aimed into the ground `s` defends in front of its net. */
  function houseFeed(f: Flight, s: Side): boolean {
    return HOUSE_STICK.on && f.kind === 'pass' && f.side !== s && !s.shorthanded && !!f.passEv && inHouse({ x: f.passEv.b.x * HALF_X, y: f.passEv.b.y * HALF_Y }, s)
  }

  /** SLOT_TIE: what the men on him leave of the catch. */
  function tiedUp(f: Flight, b: Body, s: Side): number {
    const them = oppOf(s)
    if (!SLOT_TIE.on || !houseFeed(f, them) || s.shorthanded) return 1
    let keep = 1
    for (const o of them.skaters) {
      const d = Math.hypot(o.x - b.x, o.y - b.y)
      if (d >= SLOT_TIE.ft || o.stun > 0) continue
      const sure = 1 + (laneRead(o.player) - LANE_READ.level) * 2 * SLOT_TIE.readK
      keep *= 1 - clamp(SLOT_TIE.k * sure * (d < 3.5 ? 1 : 1 - (d - 3.5) / (SLOT_TIE.ft - 3.5)) * clamp((now - releasedAt) / SLOT_TIE.reactS, 0.4, 1), 0, 0.8)
    }
    return keep
  }

  function pickup(px0 = puck.x, py0 = puck.y): void {
    // (the puck is on the goalie's blade)
    if (!flight || goalieAim.size) return
    const f = flight
    const pvx = puck.vx
    const pvy = puck.vy
    const psp = Math.hypot(pvx, pvy)
    if (puck.z > 3) return
    // Who is within reach of the puck right now?
    const cands: { b: Body; s: Side; d: number }[] = []
    for (const s of sides) {
      for (const b of s.skaters) {
        if (b.stun > 0 || handsFull(b)) continue
        const dEnd = Math.hypot(b.x - puck.x, b.y - puck.y)
        // W3 S6: the closest the puck came to his stick over this substep (the
        // relative path, swept): a fast puck that went through his reach
        // between two substeps is his to try, not a puck he skated through
        const d = S6_DEV.swept ? Math.min(dEnd, segDist(px0 - (b.x - b.vx * DT), py0 - (b.y - b.vy * DT), puck.x - b.x, puck.y - b.y)) : dEnd
        if (tm && d <= REACH && dEnd > REACH) tm.puck.swept++
        if (d > REACH) {
          if (d > REACH + 1.5) f.tried.delete(b)
          continue
        }
        // FACE_PLAY.bladePick (Match logic 3, owner: "if the puck is near it sort of magnets to the player"): the puck is
        // taken where the BLADE reaches it - within `bladeFt` of the blade (its path swept over the substep), not anywhere
        // in a 5 ft circle round his body, from which the puck jumped onto the blade (up to ~4 ft, behind him included).
        if (FACE_PLAY.on && FACE_PLAY.bladePick) {
          const bp = bladePoint(b, now, 0)
          const bd = Math.min(Math.hypot(puck.x - bp.x, puck.y - bp.y), segDist(px0 - (bp.x - b.vx * DT), py0 - (bp.y - b.vy * DT), puck.x - bp.x, puck.y - bp.y))
          // (a pass: the stick reaches out to it - `bladePassFt`; a loose puck is collected at the blade)
          if (bd > (f.kind === 'pass' ? FACE_PLAY.bladePassFt : FACE_PLAY.bladeFt)) continue
        }
        // The man GOING for this puck (the chaser, the pass target) keeps his
        // stick on it — he gets a try every tenth of a second, not one pass.
        const going = s.roles.get(b) === 'CHASE' || w.passTo === b
        if (now - (f.tried.get(b) ?? -99) < (going ? 0.1 : RETRY_S)) continue
        // (PASS_PLAY: a mate it is not for lets it go by while it is still on its way to the man it is for - 27 a game were
        // picked off by our own man in the lane)
        if (PASS_PLAY.on && f.kind === 'pass' && f.side === s && f.to && b !== f.to && now - releasedAt < 1.2 && (f.to.x - puck.x) * pvx + (f.to.y - puck.y) * pvy > 0) continue
        // A saucer pass flies over the sticks in the lane.
        if (f.kind === 'pass' && f.side !== s && puck.z > 0.35) continue
        // Delayed offside: they know it — nobody touches it in the zone until
        // everyone is back onside.
        if (w.delayedOffside === s && puck.x * s.a > BLUE_X && anyOffside(s)) continue
        cands.push({ b, s, d })
      }
    }
    if (cands.length === 0) return
    cands.sort((p, q) => p.d - q.d)
    for (const cd of cands) {
      const { b, s, d } = cd
      f.tried.set(b, now)
      if (f.kind === 'loose' || f.kind === 'dump') f.untouched = false
      const rel = Math.hypot(pvx - b.vx, pvy - b.vy)
      const hands = (r01(b.player.ratings.technical.stickhandling) + r01(b.player.composites.puckControl)) / 2
      const reachF = d < 2.8 ? 1 : 1 - ((d - 2.8) / (REACH - 2.8)) * 0.55
      let p: number
      const mine = f.side === s
      const dStick = d < 2.6 ? 1 : 0.45
      // A defender draped on the receiver contests the reception.
      let cover = 0
      for (const o of (s === H ? A : H).skaters) if (Math.hypot(o.x - b.x, o.y - b.y) < 3.5) cover++
      // A good pass is easy to take (on the tape, the right weight); a poor
      // passer's puck arrives in the feet or bouncing.
      if (f.kind === 'pass' && b === f.to) p = clamp(0.94 - Math.max(0, rel - 55) / 140 + (hands - 0.5) * 0.12 + (r01(f.from?.player.ratings.technical.passing) - 0.55) * 0.3 - cover * 0.22, 0.3, 0.99) * tiedUp(f, b, s)
      else if (f.kind === 'pass' && mine) p = clamp(0.8 - Math.max(0, rel - 45) / 120, 0.4, 0.95)
      else if (f.kind === 'pass') {
        const read = (r01(b.player.ratings.mental.anticipation) + rDef(b.player.ratings.defensive.stickChecking)) / 2
        const more = LANE_READ.on ? (laneRead(b.player) - LANE_READ.level) * LANE_READ.k : 0
        p = clamp((0.08 + read * 0.3 + more) * dStick - Math.max(0, rel - 40) / 200, 0.02, 0.5)
        if (houseFeed(f, s)) p = Math.min(p * HOUSE_STICK.pickK, HOUSE_STICK.max) * clamp((now - releasedAt) / HOUSE_STICK.reactS, HOUSE_STICK.reactLo, 1)
      } else {
        // Loose or dumped puck: speed makes it hard, hands make it easy; a
        // contested puck is a battle.
        // A loose puck the stick reaches is usually taken: it is only genuinely
        // hard when it is fast relative to the stick (hands decide how fast).
        const going = s.roles.get(b) === 'CHASE'
        p = going
          ? clamp(LOOSE_PICK.base + (hands - 0.5) * 0.3 - Math.max(0, rel - LOOSE_PICK.easyRel - hands * 10) / LOOSE_PICK.relScale, 0.15, 0.97)
          : clamp(0.72 + (hands - 0.5) * 0.4 - Math.max(0, rel - 18) / 60, 0.08, 0.95)
        const rivals = cands.filter((q) => q.s !== s).length
        if (rivals > 0) {
          const str = r01(b.player.ratings.physical.strength)
          p *= 0.55 + str * 0.35
        }
      }
      p *= reachF
      // (SECOND_SHOTS: the second puck off a save or a block, with a defender on his hip - his stick is tied up)
      if (SECOND_SHOTS.on && f.kind === 'loose' && now - Math.max(lastSaveAt, lastBlockAt) < SECOND_SHOTS.tieS && Math.hypot(s.a * GOAL_X - puck.x, puck.y) < SECOND_SHOTS.tieNetFt && (s === H ? A : H).skaters.some((o) => o.stun <= 0 && Math.hypot(o.x - b.x, o.y - b.y) < SECOND_SHOTS.tieFt) && rng.chance(SECOND_SHOTS.tieP)) {
        f.tried.set(b, now + SECOND_SHOTS.tieHoldS)
        continue
      }
      if (rng.chance(p)) {
        f.untouched = false
        gainControl(b, s)
        return
      }
      // Missed it clean (the puck went by the stick) — or got a piece of it
      // and it changes course; the closer the stick, the likelier a touch.
      // The intended receiver who bobbles it keeps it near him.
      const house = !mine && houseFeed(f, s)
      const touch = b === f.to ? 0.7 : house && d < HOUSE_STICK.bodyFt ? HOUSE_STICK.bodyTouch : (d < 2.6 ? 0.45 : 0.15) * (house ? HOUSE_STICK.touchK : 1)
      if (!rng.chance(touch)) continue
      f.untouched = false
      if (PASS_PLAY.on && b === f.to) {
        // (off the heel of his blade it dies by his feet: it ran on at 60% of a 70 ft/s pass, out of his reach)
        puck.vx = b.vx + pvx * PASS_PLAY.bobbleK + rng.float(-6, 6)
        puck.vy = b.vy + pvy * PASS_PLAY.bobbleK + rng.float(-6, 6)
      } else {
        puck.vx = pvx * 0.6 + rng.float(-6, 6)
        puck.vy = pvy * 0.6 + rng.float(-6, 6)
      }
      if (f.kind === 'pass' && !mine && f.passEv) {
        // Tipped by a defender: the pass is broken up.
        f.kind = 'loose'
        f.passEv.completed = false
        w.passTo = null
        w.oneTimerFor = null
        if (tm) tm.passesDeflected++
      }
      return
    }
    void psp
  }

  /**
   * He has the puck on his stick, they are behind with nobody home, and he goes for it (shared/goalieGoal.ts). He stops it dead, takes it out
   * from behind his own net, gets both hands on the stick and lets it go. Draws of its own: a game where nobody tries plays on as it did.
   */
  function goalieShoots(s: Side): boolean {
    const G = GOALIE_GOAL, g = s.goalie, them = oppOf(s), a = s.a, id = g.player.id as string
    if (!G.on || !them.sim.pulled || s.sim.pulled || w.left === undefined || Math.abs(puck.y) > 38) return false
    if (tm) tm.dbg['goalieCould'] = (tm.dbg['goalieCould'] ?? 0) + 1
    if (stableDraw(now + 0.13, `${id}:goes`) >= G.tries * byLeadForIt(s.sim.goals - them.sim.goals) * handsForIt(g.player.ratings.goalie?.puckHandlingG)) return false
    // (with one of his own at his elbow, or on his way past him, there is no room for it)
    const crowds = (b: Body): boolean => {
      const dx = b.x - g.x, dy = b.y - g.y, v2 = b.vx * b.vx + b.vy * b.vy
      const u = v2 > 1 ? clamp(-(dx * b.vx + dy * b.vy) / v2, 0, GOALIE_AIM.s) : 0
      return Math.hypot(dx + b.vx * u, dy + b.vy * u) < GOALIE_AIM.free
    }
    if (s.skaters.some(crowds)) { if (tm) tm.dbg['goalieCrowded'] = (tm.dbg['goalieCrowded'] ?? 0) + 1; return false }
    if (tm) tm.dbg['goalieShot'] = (tm.dbg['goalieShot'] ?? 0) + 1
    // (the way down the ice goes by his own net, not through it)
    const side = Math.abs(puck.y) > 0.3 ? Math.sign(puck.y) : 1, behind = -puck.x * a > GOAL_X - 2
    loosen(0, 0, s, s)
    goalieRoom.set(s.sim, now + GOALIE_AIM.s + GOALIE_AIM.alone)
    goalieAim.set(s.sim, { at: now + GOALIE_AIM.s, drawn: now, from: { x: puck.x, y: behind ? side * Math.max(GOALIE_AIM.clearFt, Math.abs(puck.y)) : puck.y } })
    return true
  }
  /** The shot he set himself for: in, or wide and an icing. */
  function goalieLetsGo(s: Side, drawn: number): void {
    const G = GOALIE_GOAL, g = s.goalie, them = oppOf(s), a = s.a, id = g.player.id as string
    goalieAim.delete(s.sim)
    // (their man is back in the net: up the ice it goes, and it is no shot)
    if (!them.sim.pulled) { loosen(a * G.speedFtS * 0.8, 0, null, s); return }
    const goal = stableDraw(drawn + 0.29, `${id}:in`) < G.goesIn, r = stableDraw(drawn + 0.41, `${id}:where`)
    // (most of them he gets up over the men in the way, down on the ice again before the net)
    const lob = stableDraw(drawn + 0.53, `${id}:lift`) < GOALIE_AIM.lifts ? GOALIE_AIM.air : 0
    const from = { x: puck.x, y: puck.y }
    const y = goal ? (r * 2 - 1) * 1.6 : (r < 0.5 ? -1 : 1) * (NET_HALF_W + 1.5 + Math.abs(r - 0.5) * 18)
    const at = { x: a * GOAL_X, y }, travel = Math.hypot(at.x - from.x, at.y - from.y)
    const where = { t: T(), period, shooter: g.player.id, from: { x: from.x / HALF_X, y: from.y / HALF_Y }, target: { x: a, y: clamp(y / HALF_Y, -1, 1) }, shotType: 'wrist' as const, speedMph: Math.round(G.speedFtS * 0.6818) }
    if (goal) {
      ev({ ...where, type: 'shot', danger: 0.9 })
      stat(ctx, g.player.id).shots++
      if (tm) tm.shotsOnGoal++
    } else ev({ ...where, type: 'missedShot', result: 'wide' })
    puck.vx = ((at.x - from.x) / travel) * G.speedFtS
    puck.vy = ((at.y - from.y) / travel) * G.speedFtS
    puck.z = 0
    puck.vz = 0
    w.carrier = null
    puck.carrier = null
    w.control = null
    w.lastTouch = s
    propelledBy = s
    w.flightSide = s
    w.passTo = null
    w.oneTimerFor = null
    if (goal) touches.length = 0
    flight = {
      kind: 'shot', side: s, from: g, releaseAdv: from.x * a, untouched: true, tried: tries(g),
      shot: { outcome: goal ? 'goal' : 'miss', shooter: g, side: s, at, travel, travelled: 0, from, xg: 0, rebound: false, ...(goal ? { beat: { how: 'emptyNet' as const, side: y >= 0 ? 1 as const : -1 as const, goalieOffFt: 0, y: Math.round((y / HALF_Y) * 1000) / 1000 } } : { miss: 'wide' as const }), speed: G.speedFtS, ...(lob ? { lob } : {}) },
    }
  }

  /** Where he skates to when he is out playing a puck, or null: he is in his net. */
  function playsPuck(s: Side): XY | null {
    const P = GOALIE_PUCK, g = s.goalie, own = -s.a, them = oppOf(s)
    let o = goalieOut.get(s.sim) ?? null
    const free = !deadAt && !w.carrier && puck.z <= 1 && !!flight && (flight.kind === 'loose' || flight.kind === 'dump') && now - lastSaveAt > 2.5
    const theirs = (q: XY): number => Math.min(9, ...them.skaters.map((b) => Math.max(0, Math.hypot(b.x - q.x, b.y - q.y) - 4) / Math.max(18, speedOf(b) + 4)))
    if (!o) {
      // (one look at a puck, once it is in his end: a dump, a rim, one that is going behind his net)
      if (!free || !flight || goalieSaw.get(s.sim) === flight || puck.x * own < 30 || Math.hypot(puck.vx, puck.vy) < 14) return null
      const pp = sharedPath(w), hands = r01(g.player.ratings.goalie?.puckHandlingG ?? 50)
      o = goesOut(own, g, (t) => pathAt(pp, t), theirs, hands)
      if (!o || (flight.kind !== 'dump' && o.at.x * own < GOAL_X)) return null
      goalieSaw.set(s.sim, flight)
      // (a poor puck handler leaves most of them)
      if (stableDraw(now, g.player.id as string) > 0.35 + 0.65 * hands) return null
      o.since = now
      goalieOut.set(s.sim, o)
      if (tm) tm.dbg['goalieOut'] = (tm.dbg['goalieOut'] ?? 0) + 1
    }
    if (o.phase === 'go') {
      if (!free || theirs(puck) < P.giveUp || now - o.since > 3.2) o.phase = 'home'
      else if (Math.hypot(puck.x - g.x, puck.y - g.y) < P.reach) {
        goalieStopAt.set(s.sim, now)
        // stopped dead on his stick for the man coming back; with theirs nearer, up the boards and away
        const ours = Math.min(...s.skaters.map((b) => Math.hypot(b.x - puck.x, b.y - puck.y))), near = Math.min(...them.skaters.map((b) => Math.hypot(b.x - puck.x, b.y - puck.y)))
        if (goalieShoots(s)) { /* (down the ice, at their empty net) */ }
        else if (ours < near - 4) loosen(0, 0, null, s)
        else {
          const sy = Math.abs(puck.y) > 1 ? Math.sign(puck.y) : o.side
          loosen(-own * 14, sy * 44, null, s)
        }
        setAct(g, 'poke', ACTION_FLOOR.stick.poke.commit)
        o.phase = 'hold'
        o.since = now
        if (tm) tm.dbg['goalieStop'] = (tm.dbg['goalieStop'] ?? 0) + 1
      } else {
        const pp = sharedPath(w), q = pathAt(pp, 0.25)
        if (Math.hypot(q.x - g.x, q.y - g.y) < 6) o.at = { x: Math.min(97.2, q.x * own) * own, y: q.y }
      }
    }
    const aim = goalieAim.get(s.sim)
    if (aim) {
      o.phase = 'hold'
      o.since = now
      if (deadAt || w.carrier) { goalieAim.delete(s.sim); return { x: g.x, y: g.y } }
      if (now >= aim.at || theirs(puck) < GOALIE_AIM.rush) { goalieLetsGo(s, aim.drawn); o.since = now + GOALIE_AIM.after; return { x: g.x, y: g.y } }
      // on his blade to where he plays it from; his feet beside it, on the side a left shot has it
      const left = Math.max(DT, aim.at - GOALIE_AIM.still - now)
      puck.vx = clamp((aim.from.x - puck.x) / left, -14, 14)
      puck.vy = clamp((aim.from.y - puck.y) / left, -14, 14)
      return { x: aim.from.x - s.a * GOALIE_AIM.behind, y: aim.from.y + s.a * GOALIE_AIM.beside }
    }
    if (o.phase === 'hold' && now - o.since > P.hold) o.phase = 'home'
    if (o.phase === 'hold') return { x: g.x, y: g.y }
    const home = goalieIdeal(s, puck.x, puck.y)
    if (o.phase === 'home' && g.x * own < GOAL_X + 0.5 && Math.hypot(home.x - g.x, home.y - g.y) < 2.5) { goalieOut.delete(s.sim); return null }
    const side: 1 | -1 = o.phase === 'home' && Math.abs(g.y) > 1 ? (g.y > 0 ? 1 : -1) : o.side
    return wayTo(own, g, o.phase === 'home' ? home : o.at, side)
  }

  /** The shelled starter is at the door: the backup comes out of it (shared/goalieHook.ts). */
  function relieve(s: Side, atNet = false): void {
    const out = s.goalie
    creditShift(s, now)
    s.sim.unit.goalie.pos = atNet ? { x: (-s.a * (GOAL_X - 1.5)) / HALF_X, y: 0 } : { x: out.x / HALF_X, y: out.y / HALF_Y }
    s.sim.unit.goalie.vel = { x: 0, y: 0 }
    if (!bringIn(s.sim)) return
    bodies.delete(out.player.id)
    s.goalie = bodyFor(s.sim.unit.goalie)
    s.goalie.hx = s.a
    if (!atNet) goalieComing.add(s.sim)
    ev({ t: T(), period, type: 'tacticChange', team: s.sim.team.id, what: 'goalie', goalies: { out: out.player.id, in: s.goalie.player.id }, side: s === H ? 'home' : 'away', at: { kind: 'stop', index: Math.max(0, game.stops - 1) } })
  }

  function stepGoalie(s: Side): void {
    const g = s.goalie
    const hooked = s.sim.relief !== null && deadAt !== null
    // (he stands a moment before he looks to the bench and goes)
    if (hooked && !s.sim.pulled) {
      const since = hookedAt.get(s.sim) ?? now
      hookedAt.set(s.sim, since)
      if (now - since < 2.5) { g.vx = 0; g.vy = 0; return }
    } else hookedAt.delete(s.sim)
    if (s.sim.pulled || hooked) {
      // Skates hard for his bench door (never through the play: along the boards).
      const tx = gateOf(s).x
      const ty = BENCH_GATE.y
      const d = Math.hypot(tx - g.x, ty - g.y)
      if (hooked && d < 5) {
        relieve(s)
        return
      }
      if (d < 5) goalieAtBench.add(s.sim)
      const sp = Math.min(d / DT, hooked ? 17 : 22)
      if (d > 0.01) {
        g.vx = ((tx - g.x) / d) * sp
        g.vy = ((ty - g.y) / d) * sp
        g.x += g.vx * DT
        g.y += g.vy * DT
        // (he skates the way he is looking)
        g.hx = (tx - g.x) / Math.max(d, 1)
        g.hy = (ty - g.y) / Math.max(d, 1)
      }
      return
    }
    goalieAtBench.delete(s.sim)
    const trail = goalieTrail.get(s.sim) ?? []
    if (!deadAt) trail.push({ t: now, b: bearing(-s.a, puck.x, puck.y) })
    while (trail.length && now - trail[0]!.t > GOALIE_BEAT.crossS) trail.shift()
    goalieTrail.set(s.sim, trail)
    const pushed = deadAt ? 0 : speedOf(g)
    goalieWork.set(s.sim, (goalieWork.get(s.sim) ?? 0) * Math.exp(-DT / GOALIE_BEAT.legsS) + (pushed > 3 ? pushed * DT : 0))
    // The goalie tracks a lagged read of the puck — a cross-ice pass leaves
    // him moving (and slower readers further behind the play).
    const gr = g.player.ratings.goalie
    const read = r01(gr?.positioningG ?? g.player.composites.goaltending)
    const lag = 0.16 - read * 0.1
    const src = deadAt ?? puck
    let px = src.x - puck.vx * lag * (deadAt ? 0 : 1)
    let py = src.y - puck.vy * lag * (deadAt ? 0 : 1)
    // W3 S6: a pass of theirs whose predicted path crosses his slot: he reads
    // it and starts across with it, as far ahead as his read allows, instead
    // of trailing a lagged read of the puck (better goalies get there first).
    if (S6_DEV.goalieRead && !deadAt && flight?.kind === 'pass' && flight.side === oppOf(s) && puck.z <= 1) {
      const own = -s.a * GOAL_X
      const pp = sharedPath(w)
      const man = GOALIE_SPOT.on && GOALIE_READ.toMan ? flight.to : undefined
      let tCross = -1
      if (man) {
        // he reads it off the passer's blade: where it gets to the man it is for, and he goes there, not on past him with the puck
        let best = 12, tm = -1
        for (let t = 0; t <= GOALIE_READ.manS; t += 0.05) {
          const q = pathAt(pp, t), m = Math.hypot(q.x - man.x - man.vx * t, q.y - man.y - man.vy * t)
          if (m < best) { best = m; tm = t }
        }
        const own = -s.a * GOAL_X
        if (tm >= 0) {
          const q = pathAt(pp, Math.min(tm, GOALIE_READ.manLeadS + read * GOALIE_READ.manReadS))
          if ((q.x - own) * s.a > 0 && Math.hypot(q.x - own, q.y) < GOALIE_READ.manFt) { px = q.x; py = q.y }
        }
      } else
      for (let t = 0; t <= GOALIE_READ.withinS; t += 0.05) {
        const q = pathAt(pp, t)
        if ((q.x - own) * s.a > 0 && Math.hypot(q.x - own, q.y) < GOALIE_READ.slotFt && Math.abs(q.y) < GOALIE_READ.slotHalfW) {
          tCross = t
          break
        }
      }
      if (tCross >= 0) {
        const q = pathAt(pp, Math.min(tCross + GOALIE_READ.beyondS, GOALIE_READ.leadS + read * GOALIE_READ.leadReadS))
        px = q.x
        py = q.y
      }
    }
    // the pass is still on the passer's blade: he sees the shoulders open and leans that way, a good reader further
    if (GOALIE_SPOT.on && GOALIE_READ.toMan && !deadAt && passWind && passWind.kind === 'pass' && passWind.to && passWind.s === oppOf(s) && puck.x * -s.a > GOAL_X - GOALIE_READ.manFt) {
      const k = GOALIE_READ.windK * read
      px += (passWind.to.x - px) * k
      py += (passWind.to.y - py) * k
    }
    const ideal0 = goalieIdeal(s, px, py)
    // He bit on a deke: he goes with the fake, out across his crease.
    const bit = bite !== null && bite.side === s && now < bite.until
    const saving = actOf(g)?.act === 'save'
    let ideal = saving ? { x: g.x, y: g.y } : bit && bite ? { x: ideal0.x, y: GOALIE_PLAY.on ? clamp(ideal0.y + bite.dy * 0.75, -NET_HALF_W - 0.5, NET_HALF_W + 0.5) : clamp(ideal0.y + bite.dy, -NET_HALF_W - 3, NET_HALF_W + 3) } : ideal0
    // A shot is on its way at him (GOALIE_PLAY): he pushes across to its line.
    // A save: he gets there (the reach is the last of it). A goal: he is
    // going the right way and is not there - his body stops short of the line
    // the puck goes in on (it never goes in through a man who got across).
    const sh = GOALIE_PLAY.on && !saving && !deadAt && flight?.kind === 'shot' && flight.side === oppOf(s) && flight.shot && !flight.shot.via ? flight.shot : null
    if (sh && sh.outcome === 'save' && sh.saveAt) {
      const dyS = sh.saveAt.y - g.y
      const arm = GOALIE_SPOT.on ? GOALIE_SPOT.arm : 0.8
      ideal = { x: g.x, y: Math.abs(dyS) > arm ? sh.saveAt.y - Math.sign(dyS) * arm : g.y }
    } else if (sh && sh.outcome === 'goal') {
      const fwd = (sh.at.x - sh.from.x) * -s.a
      const yLine = fwd > 0.5 ? sh.from.y + ((sh.at.y - sh.from.y) * ((g.x - sh.from.x) * -s.a)) / fwd : sh.at.y
      const dyL = yLine - g.y
      const short = GOALIE_PLAY.halfW * 0.9
      // (Match logic 3: a goal that was not meant through him - not a five-hole picked at the release - never ends in his
      // middle: with the quicker skating he drifted onto the line in flight, and 26% of goals read "through him", 40 games)
      const fiveHole = sh.gAt0 ? Math.abs(sh.at.y - sh.gAt0.y) < 0.6 : true
      ideal = { x: g.x, y: Math.abs(dyL) > short || !fiveHole ? yLine - Math.sign(dyL || 1) * short : g.y - Math.sign(dyL || 1) * 0.05 }
      // (and short of where it crosses the goal line: on an angled shot the line at his depth is off the crossing point,
      // and stopping short of the one put him on the other)
      if (!fiveHole && Math.abs(ideal.y - sh.at.y) < 1) ideal = { x: g.x, y: sh.at.y - Math.sign(dyL || 1) * 1 }
    }
    // He holds his ground until the play has left his spot, then goes there in one push (he does not drift after the puck).
    if (GOALIE_SPOT.on && !saving && !bit && !sh) {
      const h = goalieHold.get(s.sim) ?? { x: ideal.x, y: ideal.y, going: true }
      const tol = GOALIE_SPOT.tol[0] + (GOALIE_SPOT.tol[1] - GOALIE_SPOT.tol[0]) * clamp((Math.hypot(-s.a * GOAL_X - px, py) - 25) / 60, 0, 1)
      if (!h.going && Math.hypot(ideal.x - g.x, ideal.y - g.y) > tol) h.going = true
      if (h.going) { h.x = ideal.x; h.y = ideal.y }
      if (h.going && Math.hypot(h.x - g.x, h.y - g.y) < 0.12) h.going = false
      goalieHold.set(s.sim, h)
      ideal = h.going ? { x: h.x, y: h.y } : { x: g.x, y: g.y }
    } else goalieHold.delete(s.sim)
    const out0 = GOALIE_PUCK.on && !saving && !sh ? playsPuck(s) : null
    if (celebration?.scorer === g) {
      // (he stops where the first of them is in front of him)
      const met = s.skaters.some((b) => (b.x - g.x) * s.a > -1 && Math.hypot(b.x - g.x, b.y - g.y) < GOALIE_SCORED.ringFt)
      ideal = met ? { x: g.x, y: g.y } : { x: -s.a * (GOAL_X - GOALIE_SCORED.outFt), y: 0 }
      goalieHold.delete(s.sim)
    }
    if (out0) { ideal = out0; goalieHold.delete(s.sim) } else if (sh || saving) goalieOut.delete(s.sim)
    // (a push across goes round the arc of his crease, not through it: the straight line left him a foot too deep on arrival)
    if (GOALIE_SPOT.on && !out0 && !saving && !sh && Math.abs(ideal.y - g.y) > 1) {
      // (out along the puck's own line, or being further out takes him off it)
      const k = 1 + Math.min(0.9, GOALIE_SPOT.round * (Math.abs(ideal.y - g.y) - 1)) / Math.max(2, Math.hypot(ideal.x + s.a * GOAL_X, ideal.y))
      ideal = { x: -s.a * GOAL_X + (ideal.x + s.a * GOAL_X) * k, y: ideal.y * k }
    }
    const dx = ideal.x - g.x
    const dy = ideal.y - g.y
    const d = Math.hypot(dx, dy)
    // T-push / shuffle. GOALIE_PLAY: a goalie's push across is a real one - he
    // gets up to `vBase..vBase+vSpan` ft/s (his recovery) at `accBase..+accSpan`
    // ft/s2 (his reflexes), and brakes on the same legs, so a pass through the
    // slot leaves him travelling (it was 11-18 ft/s at 70 ft/s2: he was set on
    // his new angle before a one-timer left the stick, 0.7 ft off at the median).
    const GP = GOALIE_PLAY
    const maxV = out0 ? GOALIE_PUCK.vMax : GP.on ? GP.vBase + r01(gr?.recovery ?? 50) * GP.vSpan : 11 + r01(gr?.recovery ?? 50) * 7
    const acc = GP.on ? GP.accBase + r01(gr?.reflexes ?? 50) * GP.accSpan : 70
    const want = GP.on ? Math.min(maxV, Math.sqrt(2 * acc * d) * 0.85) : Math.min(maxV, d * 6)
    const tvx = d > 0.01 ? (dx / d) * want : 0
    const tvy = d > 0.01 ? (dy / d) * want : 0
    let ax = (tvx - g.vx) / 0.08
    let ay = (tvy - g.vy) / 0.08
    const am = Math.hypot(ax, ay)
    if (am > acc) {
      ax *= acc / am
      ay *= acc / am
    }
    g.vx += ax * DT
    g.vy += ay * DT
    g.x += g.vx * DT
    g.y += g.vy * DT
    g.hx = s.a
    g.hy = 0
    const fx = px - g.x
    const fy = py - g.y
    const fl = Math.hypot(fx, fy)
    if (fl > 0.5) {
      g.hx = fx / fl
      g.hy = fy / fl
    }
    // The puck behind his goal line: he hugs the post on its side and keeps his
    // chest to the ice in front of him, turned toward that post - he looks at
    // it over his shoulder (owner, 2026-12-05: "he must not turn his back to
    // the play"). Never more than GOALIE_TURN_MAX off straight up the ice.
    const out = g.hx * s.a
    const v = speedOf(g)
    if (goalieComing.has(s.sim) && v > 3) {
      // A relief man on his way from the bench skates the way he is looking.
      g.hx = g.vx / v
      g.hy = g.vy / v
    } else if (out < GOALIE_TURN_COS) {
      const sy = Math.abs(py) > 0.3 ? Math.sign(py) : Math.sign(g.hy || 1)
      g.hx = s.a * GOALIE_TURN_COS
      g.hy = sy * Math.sqrt(1 - GOALIE_TURN_COS * GOALIE_TURN_COS)
    }
  }

  // Close out the period.
  if (!ended) clock = Math.min(clock, lengthSeconds)
  const endT = clock
  for (const s of sides) creditShift(s, now)
  ev({ t: Math.round(endT * 100) / 100, period, type: 'periodEnd' })
  // the next period starts where this one ended on the playback timeline
  game.playBase = Math.round((game.playBase + now) * 100) / 100
  void HALF_Y
  void realPressure
  return { ended }
}

export interface AgentSimOptions extends FullSimOptions {
  /** Optional agent-engine telemetry sink (motion, passing, rules, physical). */
  agentTelemetry?: AgentTelemetry
  /** The bench's changes, each applied at its stop point only (src/engine/shared/matchChanges.ts, W3 S3). */
  changes?: readonly MatchChange[]
}

/** Simulate a watched game with the agent engine. Same contract as fullSimGame. */
export function agentSimGame(
  home: Team,
  away: Team,
  resolve: (id: PlayerId) => Player,
  opts: AgentSimOptions
): GameOutcome {
  const tm = opts.agentTelemetry ?? null
  const game: AgentGame = { playBase: 0, stops: 0, changes: opts.changes }
  const out = runGame(home, away, resolve, opts, () => (c, h, a, spec) => agentPeriod(c, h, a, spec, tm, game),
    (c, h, a, p, t) => playShootout(c, h, a, p, t, opts.seed, FRAME_DT))
  // The game shell's own events (a shootout, gameEnd) come after the last
  // period. Untimed events follow the last staged frame.
  let last = 0
  for (const e of out.stream) {
    if (e.playT === undefined) e.playT = last
    else last = e.playT
  }
  // the carried puck handled side to side: the picture only, the game is over
  const live = out.decidedBy === 'shootout' ? out.stream.slice(0, out.stream.findIndex(e => e.type === 'shootoutStart')) : out.stream
  swayCarriedPuck(live, resolve)
  carryToBackhand(live, resolve)
  return out
}

export { emptyAgentTelemetry }
export type { AgentTelemetry }
export type { Rng }
