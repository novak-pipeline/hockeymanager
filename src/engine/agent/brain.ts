/**
 * M2 — AGENTS THAT THINK.
 *
 * Every skater re-reads the ice several times a second and picks what to do
 * from his ROLE (templates.ts) × the COACH'S SYSTEM (tactics) × the SITUATION
 * (puck, bodies, score state) × his ATTRIBUTES:
 *
 *   carrier   — evaluates carrying into space (8 headings), every pass option,
 *               a shot, a dump/chip; each valued as expected goal value using
 *               the xG surface in the zone and an advancement value elsewhere,
 *               minus the cost of losing the puck where it would be lost. His
 *               choice is a softmax whose sharpness is his decision-making, his
 *               read of options behind him depends on vision, and his execution
 *               error on skill and pressure — so mistakes EMERGE.
 *   support   — holds his role spot relative to the puck, stays onside, and
 *               picks the open ice around it with a lane from the carrier.
 *   defence   — one presser (forecheck F1 / DZ on-puck / NZ gap-control D),
 *               everyone else in a role of the system's shape, covering the
 *               attacker in his area (zone) or his man (man coverage) —
 *               each attacker claimed by one man — the lane man steps into
 *               shooting lanes, loose pucks are raced.
 *
 * W3 S1: roles and jobs persist between triggers (plans.ts); the 0.25 s think
 * checks the triggers and executes the jobs.
 *
 * Only decides; the sim executes (physics, pass/shot resolution, rules).
 */
import type { XY } from '@domain'
import { shotXg } from '@engine/full/fullSim'
import type { Body, MoveCmd } from './physics'
import { aloneBehind, EXPOSED, moveOnGoalie, moveOnMan, OPEN_DEKE, openingOf, reachIn } from './deke'
import { CARRY_AHEAD_FT, speedOf } from './physics'
import { BLUE_X, DOT_Y, GOAL_X, HALF_Y, boardsClamp, distToBoards, inSlotFt } from './rink'
import {
  BREAKOUT,
  CYCLE,
  CYCLE_POINT,
  FOUR_ATTACK,
  FOUR_DEFEND,
  PK_TRIANGLE,
  PP_5V3,
  DZ_ZONE,
  NZ_DEFENSE,
  OT_ATTACK,
  OT_DEFEND,
  RUSH,
  TRANSITION,
  forecheck,
  penaltyKill,
  powerPlay,
  spotTarget,
  type RoleSpot
} from './templates'
import { other, rDef, rLevel, type CarrierAction, type Side, type World } from './world'
import { PLAN, planOf, setJob, type JobKind, type Plan } from './plans'
import { ACTION_FLOOR, windupFloor } from './constraints'
import { pathAt, pathZ, predictPuck, type PuckPath } from './puckPath'
import {
  BREAKOUT_OUTLET,
  BREAKOUT_TABLES,
  DZ_GAP,
  DZ_TABLES,
  FORECHECK_CAP,
  MAN_COVER,
  SYSTEM_TILT,
  TRANSITION_STRETCH,
  breakoutShape,
  dZoneShape,
  forecheckShape,
  pickBreakout,
  transitionShape,
  S4_DEV
} from './systems'
import type { BreakoutPlan, Playbook } from '@engine/league/coachProfile'
import { IN_TIGHT, PP_PATIENCE, S5_DEV, carrierTilt, tilted } from './carrierTilt'
import {
  PK_PLAY,
  PK_TABLES,
  PK_UP_PRESS,
  PK_UP_STACK,
  PK_UP_TABLES,
  PP_ENTRY_TABLES,
  PP_TABLES,
  S8_DEV,
  ST_TILT,
  pickPpEntry,
  pkPresserCap,
  pkShape,
  pkSystemOf,
  ppEntryShape,
  ppShape,
  ppSystemOf
} from './specialTeams'
import { PK_PRESSURE_AGGRESSIVE } from '@engine/league/coachProfile'
import { NEUTRAL_SHAPE, roleShape } from '@engine/league/roles'
/** Offensive net-front spots and the high safety spots a GM-set role pulls a forward toward (feet of skating per unit of log-weight). */
const NET_FRONT_SPOTS = new Set(['NET_FRONT', 'NET_DRIVE', 'PP_NET'])
const HIGH_SPOTS = new Set(['F3_HIGH', 'NZ_F3', 'OT_HIGH'])
const ROLE_SPOT_FT = 14

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
const r01 = rLevel

// ---------------------------------------------------------------------------
// Tunables — measured against the realism scorecard / calibration suite.
// ---------------------------------------------------------------------------

/** Multiplier on the value of shooting (the shot-volume lever). */


/**
 * The offensive-zone value model. Holding the puck in their zone is worth the
 * CONTINUATION of the possession (a chance will come: VAL.oz) plus part of
 * what a shot from the spot is worth (VAL.kPos · xG, the spot's option value).
 * A shot is worth its finish (VAL.shoot · xG through the lane) plus what it
 * keeps: rebounds, tips and retrievals with bodies at the net (VAL.keep · oz).
 * So a carrier with a lane from a decent spot SHOOTS (it beats holding), and
 * a carrier who drives into a crowded house risks the whole continuation
 * value on a low-retention carry. That is what brings shots out to range.
 */
// W3 S5: VAL.shoot 0.66 -> 0.43 (the one scalar this slice changes; see W3-LOG S5).
// W3 S6: VAL.shoot 0.43 -> 0.35, compensates for the S6 puck keeping possessions
// alive: the swept pickup check (a puck through a man's reach between two
// substeps is his to try) and the lively boards (rims keep their pace) took the
// coach-systems run to 34.1 shots and 3.56 goals a team-game (see W3-LOG S6).
// Compensates for the S5 carrier no longer burning his possessions in ping-pong
// and for rushes that now attack the net (+3.6 shots, +0.45 goals a team-game on
// the coach-systems run), on top of the coach systems' own excess found in S4
// (3.49). The carrier values his own finish lower, so he passes up the
// marginal chance in the slot and keeps the puck.
// pointKeep 1.2 -> 0.4 (Match logic 4 calibration): a point shot's worth as a zone-keeper made the points shoot at will - with the
// slot shooting rule 34.4 shots a team-game at a .925 save%; at 0.4: 28.5 shots, 3.05 goals, .902 (32 games).
export const VAL = { keepRoute: 3, minCarry: 4, oneTimerV: 1.8, otMinX: 50, otMinY: 14, otMaxY: 32, otMaxFt: 40, nzBack: 0.0015, carryKeep: 0.004, oz: 0.5, ozRisk: 0.14, kPos: 0.15, shoot: 0.35, keep: 0.18, noise: 0.5, nz: 0.009, nzExp: 1, passShot: 0.5, tip: 0.012, tipKeep: 0.3, pointKeep: 0.4, laneRead: 0.95, angleZero: 90, behindNet: 0.85, transMaxX: 70, transBack: 0.003, rushNoBackX: 0, regroupMaxX: 20, ozBack: 0.008 }
/**
 * D safety (gap discipline): how far ahead a defenceman reads an attacker
 * coming at him (s), the base gap (ft) plus gap per ft/s of the attacker's
 * speed toward our net, and the margin (s) by which a D must win a loose-puck
 * race above the safety line before he steps up for it.
 */
export const D_SAFETY = { look: 2, gap: 12, gapPerV: 0.5, stepUpMargin: 1.3, pinchMaxX: 55, gapLead: 0.5, looseGuard: 1, holdGap: 4, holdLook: 0.5, rushLook: 1.5 }
/**
 * W3 S9, the rush defence (S5 found ~2.9 breakaways a team-game). `holdBack`:
 * with the puck ours in the neutral zone, a defenceman still never lets a man
 * of theirs behind him - goal-side of every man of theirs deeper than the puck
 * (`D_SAFETY.holdGap` / `holdLook`), so a turnover at the red line is not a
 * stretch man alone behind both D. `markSafety`: outside his own zone a
 * defenceman marking a man (the neutral-zone rush defence) is held to the same
 * line - goal-side of his man is not enough when another of theirs is deeper.
 * `safeChange` (agentSim): a line does not start a change on the fly while a
 * man of theirs is behind its deepest D. `rushLook`: outside his own zone a
 * D reads a man coming at him `D_SAFETY.rushLook` s ahead (3; `look` 2 stays
 * in his zone, where the S8 kill's pressure lives).
 */
export const S9_DEV = { holdBack: true, markSafety: true, safeChange: true, rushLook: true }
/**
 * W3 S10 switches (W3-LOG S10), all on: `glide` the receive glide moves with
 * the receiver and comes round him; `foSet` / `foWait` / `netRoute` /
 * `openStill` the faceoff set; `fightNear` the scheduled fight's pairing
 * distance; `weakLane` the weak-side man holds the far lane (thinkSide).
 * (The S10 rush-defence trials, a change guard and a D who turns
 * back from the door, were dropped: -0.13 breakaways a team-game for +0.3
 * far-side coverage cases a 60, 384 games each way.)
 */
export const S10_DEV = { glide: true, foSet: true, foWait: true, netRoute: true, openStill: true, fightNear: true, weakLane: true }
/** W3 S10: the weak-side man stays out wide only for a man of theirs this near him (ft: the VT14 coverage read's own "a man to cover" distance); else he holds the far lane at the dots. */
export const WEAK_LANE = { coverFt: 25 }
/** Shape tuning: where the breakout hands over to the neutral-zone lanes (x in the attack frame), and the target-smoothing time constant (s). */
export const SHAPE_TUNING = { breakoutX: -25, smooth: 0.45 }
/**
 * In close: the radius (ft) around their net where a carrier may not dawdle,
 * the seconds he may hold it there before he must act, the per-second cost of
 * holding, and his minimum carry speed there (share of top speed).
 */
/**
 * Support for the man with the puck on the wall or behind the net (2026-12-07;
 * the pace finding in the TEMPO note: he carried it there for over 2 s ~155
 * times a game because he had nowhere to put it). Settled in their zone, at
 * even strength:
 *   - the low forward COMES TO HIM: `lowFt` down the wall below him (the low
 *     cycle), or - with the carrier already deep or behind the net - to the
 *     near side of the low slot (`bumperAdv`, `bumperY`); the strong-side point
 *     man slides down the wall to be the outlet above him (`pointBackFt`);
 *   - a pass to a mate within `shortFt` who has `openFt` of ice and a lane
 *     (`lane`) is worth `bonus` more and needs no other gain (moving it IS the
 *     gain) - not straight back to the man who just fed him;
 *   - and with such a man there, keeping it costs `k` a second past `afterS`
 *     (to `max`): the tax TEMPO put on every carry, here only when he has
 *     somewhere to put it.
 */
export const SUPPORT_PLAY = { on: true, wallY: 30, afterS: 0.8, k: 0.05, max: 0.15, shortFt: 40, minFt: 8, openFt: 2.5, lane: 0.45, bonus: 0.05, lowFt: 15, deepAdv: 74, bumperAdv: 77, bumperY: 15, pointBackFt: 28 }
/**
 * Wall press (2026-12-13; the pace finding: a man skated it along their wall for over 2 s ~104 times a game,
 * 3.9 s on average, with the checker on him trailing ~8 ft off - the contain gap, because "on the wall" for
 * the man on the puck meant within 5 ft of the boards and the wall band runs 12 ft off them). Settled in our
 * end (`afterS` into their possession, `depthFt` inside our blue line), with him on the wall band (|y| >
 * `wallY`) or behind our net, the man on the puck does not contain: he takes the angle `leadS` ahead of where
 * the carrier is going, `gapFt` goal-side, at `speed` of his top - he angles him into the boards and pins him
 * there (the goal-side checker's slow-down in command shaping; on the wall, within `pinBoardsFt` of the boards,
 * a checker within `pinFt` on his inside pins him too), so the bump pass or the cycle is the play. And the carrier,
 * with a checker within `pressFt`, prices a carry `carryK` a second past `afterS` (to `carryMax`): not the TEMPO tax
 * on every carry (that pushed the puck at the net, ~7 goals a game), only the pinned man on the wall.
 */
export const WALL_PRESS = { on: true, wallY: 28, depthFt: 6, afterS: 0.8, leadS: 0.45, gapFt: 2.2, speed: 1, pinFt: 4.2, pinBoardsFt: 8, pressFt: 11, carryK: 0.04, carryMax: 0.1, passK: 0.06, passMax: 0.15, passComp: 0.6 }
/**
 * Momentum surge (Side.surge, set by agentSim MOMENTUM_PUSH): extra puck pressure on the forecheck (in their end only),
 * deeper pinch (ft). ZERO (2026-12-13): with either on, the S1 job-flip gate (under 28 a player-minute) read 28.06-28.43
 * (pinch only / both; 12 games), against 27.86 with the surge a signal only - more contested pucks, more re-plans. The
 * surge stays in the stream (FrameEvent.surge) for the renderer and the story layer.
 * `shiftFt` / `shiftD` (Match logic 3): the push that does work - the surging side's role spots lean up the ice (forwards
 * 5 ft, D 3 ft) while the puck is in the other half; positions only, no job changes (S1 passes with it, 27.88).
 */
export const SURGE = { pressure: 0, pinchFt: 0, shiftFt: 5, shiftD: 3 }
/**
 * HOUSE (Max, 2026-12-25: men left alone in front of our net). A man of theirs without the puck in the house (`adv` to `advIn` ft up ice, `halfW`
 * either side) had nobody within 9 ft half of the time, and in nine cases of ten he HAD a marker: one who drifted after him, or who had the
 * point man. At even strength, settled in our end: worst chance first, each gets a man, goal-side within `gapFt` and moving with him
 * (`leadS`), also one who will be there in `aheadS`; further than `turnFt` off him he turns and skates. One whose own man is outside the house leaves that one for it (within `reachFt`); so the far wing lets the far point go, more
 * readily the more he sags (`letGo`, by the playbook's coverage). What
 * keeps it honest is the man: he picks it up `lateS` late at worst, by his reading of the game, his defending and his legs, and each time one comes loose
 * he may miss it (`missK`; the clock starts when the man comes into our end). We have just won it in our own end: for `stayS` a defenceman (a forward
 * who had a man: `stayFS`) stays with the man within `stayFt` of him in the house - half of those shots came within 4 s of a puck we had won and lost
 * again. `shell`: the house of the collapse starts nearer the net (54 pulled its men out after the high man,
 * and with `letGo` 1 the zone sagged like it: the coaches' systems read alike, VT15).
 */
export const HOUSE = {
  on: true, adv: 46, shell: 64, advIn: 86, halfW: 22, aheadS: 0.8, turnFt: 4, gapFt: 2.6, leadS: 0.6, reachFt: 38, missK: 0.25, missMin: 0.04, lateS: 0.7, urgency: 1,
  stayS: 1.6, stayFS: 0.6, stayFt: 16,
  letGo: { zone: 0.6, man: 0.45, collapse: 1.2 } as Record<string, number>
}
/**
 * BOX_MATCH (28 December; five times a game a pass found a man alone in our slot: he HAD a marker nine times in ten, 9 to 15 ft away or more,
 * while two to four of ours had nobody near them). Who takes whom in front of the net is settled for all of ours at once, not man by man: the
 * worst chance weighs most, and what counts is how late each of ours would be at his side (`noneS`: nobody takes him). It is a switch, called out:
 * the one who was on him takes over the man the other one left. By role: a defenceman stays low (`dHighS` for a man above `highAdv`), a forward
 * leaves the crease to him (`fLowS`, a man lower than `lowAdv`), the wing on the far side only drops when the puck is below the goal line (`wingS`).
 * A man near it counts before he is in it (`edgeAdv`, `edgeHalf`, where he will be in `aheadS`, whichever way he comes): his man waits for him just
 * inside (`waitAdv`, `waitHalf`), so nobody in front of our net stands there with nobody to mind while one of theirs slides in behind him.
 * `held`: his man is the one he had a moment ago, not the one the zone gave him this tick (the two changed men back and forth between them);
 * `edgeKeep` ft further out before a man he has counts as gone.
 * By the coach's coverage: `leave` is what it costs to let your own man go. Who sees it is his own reading of the game (`lateS`, `missK`, `readK`
 * times how much better he reads than the men around him): the good defender is there first.
 */
export const BOX_MATCH = {
  on: true, noneS: 3, dHighS: 0.35, highAdv: 56, fLowS: 0.25, lowAdv: 76, wingS: 0.3, keepS: 1.5, lateS: 0.6, missK: 0.15, readK: 1.5, floor: 0.03,
  held: 1, edgeKeep: 12, edgeAdv: 36, edgeHalf: 32, aheadS: 1.2, waitAdv: 48, waitHalf: 18,
  leave: { zone: 0.35, man: 0.8, collapse: 0.15 } as Record<string, number>
}
/**
 * HIGH_KEEP (29 December 2026; Max: men in a good spot passing it backwards). SLOT_BACK holds for the slot; the man above it, in the middle
 * (`midFt`) between `minAdv` ft up ice and the slot, still gave it back to the point 9 times a team-game, 7 of them with nobody near him. With
 * `openFt` of room and less than `holdS` s on it he does not: he goes in with it, moves it across or down, or shoots.
 */
export const HIGH_KEEP = { on: true, midFt: 30, minAdv: 38, openFt: 3, holdS: 4, backFt: 3 }
/**
 * STAY_ON (Max: defenders glide beside the carrier; measured: within 10 ft he falls away from him a third of the time, or flies past). The man on a
 * moving carrier (`minV`) who is within `ft` skates WITH him: his speed, `leadS` ahead, coming in at `closeV` ft/s at most to `wantFt`, on the net side
 * of him. After `playS` s without a play he makes one (`tryK` times as ready with the stick); still behind and losing him after `peelS` he lets him go
 * and gets back inside (`offS`). A carrier at speed has committed to a line (CARRY_TURN): a stick beside or in front of him wins the puck up to
 * `lineK` times as often. A man the carrier has gone past is on him from `beatenFt` and comes up beside him (`sideFt`, `aheadFt` of his hip) on the way
 * to the net, not onto his back; the one goal side of him stays inside (sent out beside him too, 0.7 more tries a team came from the slot). The 6 ft and the second are what looks right on film, not NHL measurements.
 */
export const STAY_ON = { on: true, sideFt: 3, aheadFt: 2, sideIn: 9, beatenFt: 12, netSide: 0.2, ft: 6.5, minV: 8, leadS: 0.6, closeV: 5, wantFt: 2.8, playS: 0.8, tryK: 5, peelS: 1.5, offS: 1.2, lineK: 2, lineV: 20 }
/**
 * LATE_MAN (Max: men who get free in the slot). Half the open looks at even strength came to a man who was still outside the box a second
 * before, with a marker 15 ft off him or none while two or three of ours had nobody. A man of theirs coming in (`v` ft/s toward our net or
 * more) who will be in the house in `aheadS` is somebody's too: his man waits for him at the edge of it (`edge` ft up ice). And with the
 * puck in the house the man nearest to it goes at it (`near`), not the one who was on it before. A team that collapses waits deeper
 * (`shellEdge`, and SLOT_MAN's `shellAdv`): the coaches' systems must not read alike (VT15).
 */
export const LATE_MAN = { on: true, aheadS: 2.5, v: 5, edge: 44, shellEdge: 58, near: true }
/**
 * SLOT_MAN (Max: "slot = shoot" means the slot has to be held): in 46 looks a game nobody of ours was within 9 ft, though the man had a
 * marker on his way. With nobody of ours within `holdFt` of the middle (`adv` ft up ice), the nearest man without somebody in the house to
 * mind holds it, a point man let go if need be; he goes at one of theirs in there whom nobody has (`takeFt`).
 */
export const SLOT_MAN = { on: true, adv: 56, shellAdv: 68, shadeK: 0.25, holdFt: 7, reachFt: 40, takeFt: 24, freeFt: 7 }
/**
 * FAR_POST (Max: the back-door pass): with the puck on the half wall or low on the side (`wallY` off the middle, `x0` to `x1` ft up ice) the
 * net-front man slips to the far post (`x`, `y`), stick down, as often as he reads it (`base` + `k` x his offensive sense). Even strength.
 */
export const FAR_POST = { on: true, x0: 46, x1: 86, wallY: 20, x: 79, y: 8, base: 0.3, k: 0.7 }
/**
 * SLOT_SIDE (OFF: not enough in 18-game tests, docs/handoff/attack-decides.md) (Max: the man in the slot is free too often). Of 122 open looks a game 55 came by a pass to a man in there and 26 were walked in from
 * the point. The man on a carrier outside the box stood between him and the NET, up to 10 ft off, and the way into the slot was open. Now
 *   - he stands between him and the slot (`slotAdv` ft up ice, `shade` of his side), `gapFt` off, and goes to him at once (`leadS`): he may go wide;
 *   - a man in front of our net stays there (`homeFt`) unless the one on the puck is beaten: another within `otherFt` takes the carrier;
 *   - who has a man in the house stands on the puck's side of him as well (`deny`: how far round from the goal side), stick in the lane.
 */
export const SLOT_SIDE = { on: false, slotAdv: 66, shade: 0.15, gapFt: 5, leadS: 0.4, homeFt: 20, otherFt: 34, deny: 0.45 }
/**
 * HIGH_MAN (OFF: not enough in 18-game tests, docs/handoff/attack-decides.md): 22 of 54 open looks off a pass went to a man who was still above the box when it was sent, 16 of them with nobody within 15 ft
 * while three to five of ours stood in the house: a man at the point was covered from up to 24 ft off. One above the box and inside the
 * boards (`y`) is played from `gapFt`, slot side; and with the puck up there the man in the middle (SLOT_MAN) meets it at the top of the
 * box (`edge`, `shade` of its side).
 */
export const HIGH_MAN = { on: false, gapFt: 9, y: 28, urgency: 0.9, edge: 50, shade: 0.6, meet: true }
/** When each of theirs came into the house, for the man who has to notice (HOUSE). */
const houseSince = new WeakMap<Body, number>()
/** How well he sees a man come loose behind the play, 0..1 (HOUSE): his reading, his own-end game, what is left in his legs. */
/** BOX_MATCH: where a man of theirs is met: where he will be, or just inside the house while he is still outside it (the collapse waits deeper). */
function boxWait(o: Body, a: number, deep: boolean): XY {
  const adv = -(o.x + o.vx * HOUSE.leadS) * a, y = o.y + o.vy * HOUSE.leadS
  return { x: -a * Math.max(adv, deep ? LATE_MAN.shellEdge : BOX_MATCH.waitAdv), y: clamp(y, -Math.max(BOX_MATCH.waitHalf, Math.min(Math.abs(o.y), HOUSE.halfW)), Math.max(BOX_MATCH.waitHalf, Math.min(Math.abs(o.y), HOUSE.halfW))) }
}
export function houseRead(b: Body): number {
  const m = b.player.ratings.mental
  return clamp((r01(m.anticipation) * 0.3 + r01(m.positioning) * 0.35 + r01(m.defensiveIQ) * 0.35) * (0.6 + 0.4 * clamp(b.energy ?? 1, 0, 1)), 0, 1)
}
/**
 * SLOT_D (Match logic 3, 2026-12-13): the D collapse onto the slot man. With the puck within `dotsFt` of our goal
 * line (below the dots), an attacker in our slot with nobody of ours within DANGER_PLAY.tightFt goal-side of him is
 * taken by the nearest coverage man within `reachFt` whose own man is not nearer our net (by `moreDangerFt`); he
 * goes goal-side and tight at full urgency. `inHouse`: the man on a carrier (or a receiver) in the house goes at him
 * at full urgency too. `on: false` is the old coverage.
 */
/**
 * JOB_HOLD (Match logic 3): hysteresis on two job lines that flickered within a second (the S1 re-plan gate counted
 * ~0.7 flips a player-minute from them): the screen holds `screenFt` inside SCREEN.minShotFt, the shooting-lane man
 * holds down to an xG of `laneXg` (enters at 0.025).
 */
/** The breakaway carrier sprints (Match logic 3, with physics.ts SPRINT): his carry asks for his top speed at full urgency. */
export const SPRINT_CARRY = { breakaway: true }
export const JOB_HOLD = { on: true, screenFt: 6, laneXg: 0.018 }
/**
 * Body orientation (Match logic 3, owner 2026-12-14: "a defenseman will go retrieve the puck with his face to the boards and
 * pass it backwards, a no-look pass... the player receiving won't be facing the puck"). agentSim.ts: a pass leaves within
 * `foreRad` of the passer's chest on his forehand side, `backRad` on his backhand (a rim and a short drop pass excepted),
 * else he turns first (up to `maxTurnS` more on the release); a loose puck is taken only within `bladeFt` of the blade
 * (`bladePick`: it used to jump onto the blade from anywhere within 5 ft of his body). Here: the man going for a loose puck
 * opens up toward the ice inside `openFt` of it (his chest between the puck and up-ice, at most `openMaxRad` off his line to
 * it) and aims his blade, not his body, at it; the man a pass is going to faces the puck (or opens his blade side when he
 * is skating away from it). `on: false` is the old play.
 */
export const FACE_PLAY = { on: true, spin: true, spinS: 0.15, foreRad: 1.5, backRad: 1.1, maxTurnS: 0.45, maxWaitS: 0.9, shotWaitS: 1.0, shotWaitMinFt: 22, shotBackRad: 2.0, blindRad: 2.0, dropFt: 15, otNetK: 1.3, backPassK: 0.6, backPassFt: 10, backPassPressure: 0.4, bladePick: false, bladeFt: 2.2, bladePassFt: 5, settleFt: 8, openFt: 16, openK: 0.9, openMaxRad: 1.0 }
/** SLOT_SHOOT (Match logic 3): the slot / high slot (within `ft` of the net, inside `halfW` of the middle) with a shooting lane (laneOpen >= `lane`): shoot, or pass forward / across (no further back than `backFt`), or carry on in. */
/**
 * GAP_PLAY (Match logic 5, owner 2026-12-14: "fix the defensive gap as well so defensman arent miles away"). The cushion a D keeps off an
 * attacker coming at him: `base` (a stick length or two; less for a man who reads it well) plus `reactS` of the speed he is NOT yet
 * matching, `min`..`max` ft. Skating back at the attacker's pace he is tight; flat-footed, slow or tired he has to give ground - or
 * be beaten wide. It replaces a fixed line 1.5 s of the attacker's speed plus 12-22 ft behind the deepest of them (50 ft at 20 ft/s).
 * `standX` is as far up the ice as a D stands up without the puck near him.
 */
export const GAP_PLAY = { on: true, base: 5, read: 10, reactS: 1, leadS: 0.25, min: 4, max: 45, standX: 5, partnerS: 1.5, partnerFt: 14, numbers: true, trailFt: 15, holdToFt: 60, wallK: 0.95, takeFt: 28, keepS: 0.8 }
/**
 * PK_GAP (Max, 29 December 2026: "look how bad the gap is for defenders. they're all the way in our zone for no reason"). The kill was
 * left on the old line (1.5 s of the attacker's speed plus 12-22 ft): with the carrier at the blue line its two D were sent 50 ft inside it.
 * It keeps the matching-speed gap of GAP_PLAY now, `roomFt` looser, the two D side by side (`partnerFt`), and stands no higher than
 * `standX`. With fewer than `men` of the kill goal side of the puck, or one more rusher than `spare` over that, it backs off as before.
 */
export const PK_GAP = { on: true, roomFt: 4, partnerFt: 5, partnerS: 0.5, standX: -5, men: 3, spare: 2 }
/**
 * OPEN_ICE (Max, 29 December 2026: "players with the puck will glide too much instead of doing a fast break"): a carrier going up the ice
 * with nobody of theirs within `ft` ahead (inside `cos` of straight up it) skates it at full effort, `speedK` of his top. He asked for four fifths
 * of it at an easy effort, and an easy effort stops pushing 4.5 ft/s short (PHYS.glideDeadband): 63% of his top, coasting 4 frames in 10.
 * OFF until it is decided: over 158 watched games it adds 1.2 (`speedK` .82) to 2.1 (.9) shots a team, and the shots were to stay put.
 */
export const OPEN_ICE = { on: false, ft: 25, cos: 0.5, upCos: 0.35, speedK: 0.9, toAdv: 25 }
/** GAP_SKATE: the room he keeps once he goes at the carrier's pace: his reading of it and the system's gap setting. */
export function gapNeedMatched(b: Body, gapControl: number): number {
  const read = r01(b.player.ratings.mental.anticipation) * 0.5 + r01(b.player.ratings.mental.positioning) * 0.5
  return (GAP_SKATE.base + (0.5 - read) * GAP_PLAY.read) * (1.25 - gapControl * 0.5)
}
export function gapNeed(b: Body, o: Body, a: number): number {
  const read = r01(b.player.ratings.mental.anticipation) * 0.5 + r01(b.player.ratings.mental.positioning) * 0.5
  const closing = Math.max(0, -o.vx * a - Math.max(0, -b.vx * a))
  return clamp(GAP_PLAY.base + (0.5 - read) * GAP_PLAY.read * 2 + closing * GAP_PLAY.reactS, GAP_PLAY.min, GAP_PLAY.max)
}
/**
 * GAP_SKATE (Max, 29 December 2026): the D who has the rush skates back AT THE CARRIER'S PACE, a little faster or slower as the gap asks.
 * He was sent to a spot on the ice in front of the carrier and pulled up to arrive on it, while the spot went on at 25 ft/s: he slowed
 * from 15 to 7 ft/s with the man 20 ft off and was passed at his own blue line. From `fromAdv` ft up ice to `toAdv` ft inside our line, on a
 * carrier coming at `minV` or more. `gapK` ft/s for a foot too close (a foot too far off slows him), at most `upV` up ice; `readyS` s of the
 * speed between them is when he starts to go; `sideS` s to be in front of him; `outFt` more room when they have the numbers.
 */
export const GAP_SKATE = { on: true, fromAdv: 45, toAdv: 32, minV: 10, base: 7, gapK: 1.1, readyS: 1, upV: 6, sideS: 0.8, wallK: 0.85, outFt: 10, onFt: 7, beatFt: 2 }
/** RUSH_GAP (Match logic 3): the D on a carrier coming through the neutral zone holds `base` + `perV` per ft/s of the carrier's speed (x the system's gap setting), between `min` and `max` ft. D_SAFETY.rushLook 3 -> 1.5 s goes with it (the safety line read the rush 3 s ahead: 60 ft behind a man at 20 ft/s). */
export const RUSH_GAP = { on: true, base: 6, perV: 0.3, min: 7, max: 18 }
/** WIDE_SHOT (Match logic 4e): a shot from within `boardsFt` of the boards or over `deg` off the net, inside 50 ft, is worth x`k` (even strength / short). */
export const WIDE_SHOT = { on: true, k: 0.2, boardsFt: 12, deg: 55 }
/**
 * PASS_PLAY (Match logic 5, owner 2026-12-14: "players 'miss' a pass a lot"). Aim error (rad, sd) `aimBase` + (1 - passing)^1.5 x
 * `aimSkill`, up with a checker on him (`aimPressure`; `aimForecheck` in his own end: at 0.8 there breakouts
 * were 92% clean and a heavy forecheck kept them in a third less often) and tired legs (`aimTired`); the lead is drawn at the release; the man it is for
 * holds his line through the wind-up; a pass he bobbles keeps `bobbleK` of its speed. `on: false` is the old passing.
 */
export const PASS_PLAY = { on: true, aimBase: 0.014, aimSkill: 0.2, aimPressure: 1, aimForecheck: 2, aimTired: 0.5, bobbleK: 0.12, lineFt: 7 }
/** KEEP_IN (Match logic 5): a D at their line goes for a loose puck in the zone when he is there `marginS` before any of them, his partner behind him. */
export const KEEP_IN = { on: true, marginS: 0.3 }
/**
 * ZONE_PLAY (Match logic 5): even-strength shots from beyond `farFt` of the net are worth x`farK`, and x`shutK` with a lane under `lane`
 * (laneOpen); from the point with a lane over `pointLane` x`pointK`. After `patientS` of possession the shot climbs to x`lateK` over
 * `patienceS`. A one-timer needs `otLane`, a shot loaded from beyond `holdFt` is pulled down when the lane has shut under `holdLane`, if he
 * keeps his head (`holdBase` + `holdK` x composure, drawn once a shot; 0.05 and 28 ft until 2026-12-24, with a quarter of all attempts fired into a man in the way). `pointFt` is how far inside the line a point man stands.
 */
export const ZONE_PLAY = { on: true, farFt: 28, farK: 0.22, lane: 0.55, shutK: 0.25, otLane: 0.6, otDeg: 50, holdLane: 0.2, holdFt: 36, holdBase: 0.3, holdK: 0.8, pointFt: 6, patientS: 10, patienceS: 12, lateK: 1.5, pointLane: 0.7, pointK: 0.8 }
export const SLOT_SHOOT = { on: true, ft: 35, halfW: 22, lane: 0.5, backFt: 3, minXg: 0.2, longBackFt: 20, panicPressure: 0.6 }
/**
 * SLOT_LOOK (owner 2026-12-14 and again 2026-12-22: "a great position in the slot and pass it backwards instead of just shooting").
 * SLOT_SHOOT and DANGER above asked for an xG (0.2 / 0.09) the slot does not have: the xG map gives 0.2 only inside 8 ft and 0.04-0.06
 * from 30-35 ft, so SLOT_SHOOT's rule was off for every one of the passes back he saw, DANGER's for most, and the power play had
 * neither (analysis/slotLook.ts counts them; docs/SLOT-LOOKS.md). This one asks what a viewer sees: within `ft` of the net between the
 * dots (`halfW`), no sharper than `deg`, nobody within `laneFt` of the line to the net (or half the shots through, `lane`), nobody
 * within `roomFt` of him. Then he shoots, unless something better is really there:
 *   - a mate in there too, `openFt` open with a lane, whose chance is `passK` better than his own once the pass is counted, and never
 *     a man further out unless the carrier is wide (`wideDeg`) and the mate in the middle (`midDeg`);
 *   - open ice in front of him to a spot `carryK` better, for `carryS` seconds at most;
 *   - a playmaker's odd extra pass across or forward (`extra` at the top of the passing scale, nothing for an average passer).
 * Beyond `ringFt` he can afford to make it better first: a mate across needs less room (`ringOpenFt`); `ringK` < 1 also asks for a smaller
 * gain (0.6 until 2026-12-24: he passed up 45% of his looks from 28-35 ft).
 * `boxAdv` (Max's reel, 2026-12-25: "it should always be a shoot unless there's like a guaranteed good pass play"): the area is the box he
 * drew, between the dots and out to above the circles (ft up ice; their tops are at 54), not only `ft` from the net. From out there a pass
 * instead must be a sure one (`sureComp`). 46 is his box, 99 turns it off. HOUSE pays for it.
 * `ppFt`: man up he has the time to make it better, so there the rule reaches that far from the net and no further; beyond it his patience
 * decides (PP_PATIENCE). We shot 3.9 on goal a team from 30-50 ft with a man up, the NHL 1.6. 99 turns it off.
 * There he does not give it back either: in, across, or the shot (`ppKeep`).
 */
export const SLOT_LOOK = { on: true, ft: 35, halfW: 22, deg: 58, laneFt: 2.5, lane: 0.6, roomFt: 3.5, openFt: 8, passK: 1.35, carryK: 2.2, carryS: 1.5, betterFt: 2, wideDeg: 40, midDeg: 25, extra: 0.35, extraFrom: 0.5, ringFt: 28, ringK: 1, ringOpenFt: 6, boxAdv: 46, sureComp: 0.65, ppFt: 30, ppKeep: true }
/**
 * SLOT_BACK (Max, 2026-12-26: "still so many times a player will get a great position in the slot and pass it backwards instead of just
 * shooting"). With a clear lane as he decided he shot it nine times in ten; 14 times a game it went back out because a body had just slid into
 * the lane (SLOT_LOOK is off then), or the power play had taken the shot away (PP_LANE). In the slot with room, a pass away from the net is
 * worth `backK` x (1 - his reading of the game) of itself, and with `lane` of the way open he shoots where he would have passed it back
 * (with `carryLane` of it, where he would have skated out).
 */
export const SLOT_BACK = { on: true, backK: 0.5, passK: 0.4, lane: 0.3, carryLane: 0.4 }
/**
 * SLOT_STEP (Max: "slot = shoot"): two in three of the looks he skated out of had a body in the lane. For `s` seconds he may take one step or
 * pull it across (`ft`) to a spot with a lane, worth `k` times his best other choice; from there, or with no such spot and `lane` of the way
 * open, he shoots. Anything that takes it out of the slot counts as going back (SLOT_BACK); a pass to within `doorFt` of the net does not.
 */
export const SLOT_STEP = { on: true, s: 0.9, ft: 6, k: 1.2, lane: 0.2, doorFt: 14, fwd: 0 }
/** Where the step may go: (forward, across) in shares of `ft`. */
const SLOT_STEPS: ReadonlyArray<readonly [number, number]> = [[1, 0], [0.7, 0.7], [0.7, -0.7], [0.2, 1], [0.2, -1]]
/**
 * FAR_SHOT (Max, 2026-12-27: slot = shoot stays, the weak shots from distance pay for it; the NHL has 16.1 a team from 30-55 ft, we had 20).
 * Two in three of ours from there came with a man on him or no lane. From `minFt` to `maxFt` of the net at even strength, with a man within
 * `roomFt`, less than `lane` of the way open, or from `screenFt` with nobody of ours in front of the goalie, a shot is worth `k` of itself: he
 * holds it, moves it or puts it deep (in the slot with room he still takes his step, and shoots with `stepLane` of the way open). A one-timer stays, and so does the point (beyond `maxFt`).
 * `slotRoomFt`: never a good look from the slot (SLOT_LOOK) with this much room. A collapsed shell has bodies all round the lane, so with the line to the net clear and
 * 10 ft of room the shot still read as weak: he skated about with it until he was closed down and passed it back (17 of 82 passes back, 8 games).
 * 6 ft is "open" as we count it (READ.openFt): at 3.5 it cost 1.3 shots on goal a team, at 10 he passed it back against a shell again (8.6 a game,
 * 5.5 without). What it adds, the weaker shots from out there pay (`roomFt` 6 -> 8, `lane` 0.5 -> 0.7, `screenFt` 42 -> 36, `k` 0.1 -> 0).
 */
export const FAR_SHOT = { on: true, minFt: 30, maxFt: 55, roomFt: 8, lane: 0.7, screenFt: 36, netFt: 14, k: 0, stepLane: 0.35, slotRoomFt: 6 }
/**
 * FAR_LANE (28 December 2026, the shot map: 2.8 a team from 40-50 ft against the NHL's 5.6, 1.0 against 3.8 from 30-50 ft wide of 45 degrees, 1.1
 * tips against 4.5). FAR_SHOT stays for the hopeless ones. With a mate at the net (`netFt`), `lane` of the way open and `roomFt` to the nearest
 * man, a shot from outside the slot is a play for a tip or a rebound: no longer weak, and a man who means to (once per touch: `point` or `wall`
 * chance; `pp` on the power play) puts it there, worth `k` times his best other play. `farFt` is how far out that goes.
 */
export const FAR_LANE = { on: true, netFt: 14, lane: 0.3, roomFt: 4, farFt: 64, point: 0.03, wall: 0.1, pp: 0.1, k: 1.1 }
/**
 * RUSH_SHOT (29 December 2026: a try that comes back the other way inside 9 s is 1.16 a team-game in the NHL, half of them from beyond 30 ft; ours
 * 0.53, nearly all in tight - five times a game he carried it in 5.5 s after their try, pulled up and waited). Coming in on a quick one (won
 * within `wonS`, outside their zone, over the line within `inS`, still at `minV` ft/s), `minFt` to `maxFt` out with `lane` of the way open and
 * `roomFt` to the nearest man: he shoots it in stride, `p` of the time, worth `k` times his best other play. No longer a weak one (FAR_SHOT).
 */
export const RUSH_SHOT = { on: true, wonS: 9, inS: 3.5, minV: 13, minFt: 22, maxFt: 52, lane: 0.35, roomFt: 3.5, p: 0.9, k: 1.1 }
/**
 * TIP_PLAY (the same map): the net-front man gets onto the line of a shot from `minFt` out, not only from the point, and gets a piece of a
 * puck that passes his stick (`tipReach`, the circle the drawing can reach: job 2); `k` scales the chance he gets a piece.
 */
export const TIP_PLAY = { on: true, minFt: 30, reachFt: 3, k: 2.6, aheadFt: 3.3, sideFt: 0.6, backFt: 1 }
/** Whether the line from `f` along (ux, uy) passes his stick: within `reachFt` of a point ahead of him on his stick side, no more than `backFt` across to his backhand. */
export function tipReach(sk: Body, f: XY, ux: number, uy: number): boolean {
  const r = sk.player.handedness === 'R' ? 1 : -1
  const sx = -sk.hy * r, sy = sk.hx * r
  const px = sk.x + sk.hx * TIP_PLAY.aheadFt + sx * TIP_PLAY.sideFt, py = sk.y + sk.hy * TIP_PLAY.aheadFt + sy * TIP_PLAY.sideFt
  const s = (px - f.x) * ux + (py - f.y) * uy
  const qx = f.x + ux * s, qy = f.y + uy * s
  return Math.hypot(qx - px, qy - py) < TIP_PLAY.reachFt && (qx - sk.x) * sx + (qy - sk.y) * sy > -TIP_PLAY.backFt
}
/**
 * HIGH_BLOCK (the same map: 1.3 blocks a team further than 30 ft from the net, the NHL 6.3; 11.7 within 20 ft, the NHL 5.3). On a shot from
 * beyond `minFt`: a free man steps into the line of a point man too (`laneXg`, the lane man used to be for closer shots only); one out in front
 * of the shooter (more than `frontFt` from his net) gets `reach` ft across into it, more the better he blocks; and the shooter believes he gets
 * it past him (`seen` of the odds). The bodies at the crease (`lowFt`) stop `lowK` of what they did (the shooter reads them as before).
 * Nobody further than `maxFt` off the line: he goes down where he stands, and the puck would bend to him (job 2); `k`: those near it stop more.
 * So he skates there first: while they hold it out there, up to `men` of ours out in front of the shooter and within `stepFt` of his line step
 * onto it. A man whose own check is in front of our net stays with him. When he loads it the ones within `loadFt`
 * of the line go flat out. The shooter who sees them get there pulls it down
 * `pullK` as often as he did (the NHL has 29% of its attempts blocked, we had 23%).
 * One who stepped within the last `holdS` keeps at it: every limit is `holdFt` wider for him. `job` 1 calls him a lane man too; the plan then gives
 * him that lane and the others swap (job changes a man-minute 33.0, 32.3 without), so 0.
 */
export const HIGH_BLOCK = { on: true, minFt: 30, frontFt: 20, reach: 1, maxFt: 3.5, k: 1.8, seen: 0.85, lowFt: 20, lowK: 0.8, laneXg: 0.008, stepFt: 20, men: 3, loadFt: 10, pullK: 0.4, job: 0, holdFt: 5, holdS: 0.6 }
/** blockChance with HIGH_BLOCK: `s1` ft down a line of `L` ft; `read`: the shooter's guess, not the shot itself. */
export function laneBlock(o: Body, d: number, s1: number, L: number, slap: boolean, sysK = 1, read = false): number {
  if (!HIGH_BLOCK.on || L < HIGH_BLOCK.minFt) return blockChance(o, d, slap, sysK)
  const net = L - s1
  if (net > HIGH_BLOCK.frontFt) {
    return read ? blockChance(o, d, slap, sysK) * HIGH_BLOCK.seen
      : d > HIGH_BLOCK.maxFt ? 0 : blockChance(o, Math.max(0, d - HIGH_BLOCK.reach * (0.5 + rDef(o.player.ratings.defensive.shotBlocking))), slap, sysK * HIGH_BLOCK.k)
  }
  return blockChance(o, d, slap, sysK) * (net < HIGH_BLOCK.lowFt && !read ? HIGH_BLOCK.lowK : 1)
}
/**
 * CARRY_TURN (28 December 2026, found by the skating job; Max: "the lurching forward"): the time a heading takes the carrier was worked out from
 * his speed alone, so straight back at 20 ft/s cost what straight on did. He stopped and set off again 136 times a game, two in three of
 * them for one needless order to turn round. Now the stop and the new start are in it: `k` x his speed x (1 - cos of the turn) / his brake.
 * Off until the slot is defended against it: at 0.5 slot shots go from 18.7 to 20.5 a team and shots on goal from 31.4 to 32.7 (240 games).
 */
export const CARRY_TURN = { on: true, k: 0.35 }
/**
 * OFF_DRAW (28 December 2026, the count of slot shots): on a tied-up draw the puck lay at the dot, and the centre who dug it out shot it 0.75 s
 * after the drop, from 29.5 ft with the other centre 4 ft away: 3.5 times a team-game, a quarter of all our shots from 20 to 30 ft. For `s`
 * seconds after the drop the two who took it move it (back to the point, out to the wall), unless the coach called the quick strike or he sees
 * the chance (`p`).
 */
export const OFF_DRAW = { on: true, s: 1.6, p: 0.12 }
/**
 * SHOT_OFF: past the net after a deke he has his back to it, in tight the shot is off at once, and with SLOT_LOOK leaving him nothing but the
 * shot he chose it again and again and stood there with the puck (VT16's camping). For `s` seconds he skates it or moves it (a pass from in tight comes first, by `passK`).
 * `turnS`: with room in the slot, and this long into his touch at most, he turns to the net instead (gliding on, `turnV` of his top speed) and
 * does not pass it back out: the pass that came first went 10-40 ft away from an open net (9 of the same 82).
 * One turn, early in the touch: at 2.5 s a second shot called off kept the puck on him in one spot (VT16 again).
 */
export const SHOT_OFF = { on: true, s: 0.8, passK: 0.1, turnS: 1.5, turnV: 0.45 }
/** The area a good look is had from (SLOT_LOOK), whatever is in the lane. */
function slotArea(x: number, y: number, a: number): boolean {
  const q = fromNet(x, y, a)
  return (q.d < SLOT_LOOK.ft || x * a > SLOT_LOOK.boxAdv) && Math.abs(y) < SLOT_LOOK.halfW && q.deg < SLOT_LOOK.deg && x * a < GOAL_X - 3
}
/** Nobody of theirs within `ft` of the line from (x, y) to the middle of the net (the goalie's own ground apart). */
function lineClear(opps: readonly Body[], x: number, y: number, a: number, ft: number): boolean {
  const nx = a * GOAL_X
  const L = Math.max(Math.hypot(nx - x, y), 1)
  for (const o of opps) {
    const s = ((o.x - x) * (nx - x) - (o.y - y) * y) / L
    if (s > 1.5 && s < L - 4 && Math.abs((o.x - x) * y + (o.y - y) * (nx - x)) / L < ft) return false
  }
  return true
}
/** Ft and degrees off the middle of the net, from (x, y). */
const fromNet = (x: number, y: number, a: number): { d: number; deg: number } => {
  const dx = GOAL_X - x * a
  return { d: Math.hypot(dx, y), deg: (Math.atan2(Math.abs(y), Math.max(dx, 0.1)) * 180) / Math.PI }
}
/** A spot in the slot with a lane to shoot through. */
function shootingSpot(opps: readonly Body[], x: number, y: number, a: number): boolean {
  return slotArea(x, y, a) && (lineClear(opps, x, y, a, SLOT_LOOK.laneFt) || laneOpen(opps, x, y, a) >= SLOT_LOOK.lane)
}
/**
 * HOUSE_CLEAR (WORK-QUEUE 4c2, docs/SLOT-LOOKS.md): a man with a checker on him who wins it within `ft` of his own net clears it for real -
 * hard and high (`speed` ft/s, `lift`), off the glass `upFt` up the ice, on the side with fewer of them in the way (a stick within `laneFt`
 * of the line costs up to `shutCost`). The chip he had left at 30 ft/s and dropped on their sticks 15-25 ft out: about 70 a team-game, and
 * a third of the shots we blocked and won came straight back within 4.5 s (NHL a tenth). That was most of the surplus attempts.
 * `speed` sets the icings: 8 a game at 58 (NHL 7.8), 12 at 70 and the faceoffs over their band, 4 at 50. 58 -> 55 with POINT_DEEP: a puck
 * sent deep is one more clear under a forecheck, and those gave 6.5 icings a game against 3.8.
 */
export const HOUSE_CLEAR = { on: true, ft: 40, upFt: 35, speed: 55, lift: 18, laneFt: 5, shutCost: 0.03 }
/**
 * DROP_PASS (Max: "blind backwards passes should nearly be 0"): a drop pass is a man skating up ice (`upV` ft/s) who leaves it for a mate coming
 * on behind him, within `ft`. Any short pass back used to count, and went out over his shoulder with no turn: 7 a game.
 */
export const DROP_PASS = { on: true, upV: 6, ft: 20, comeV: 3 }
export function realDrop(c: Body, to: Body, at: XY, a: number): boolean {
  const L = Math.max(Math.hypot(at.x - c.x, at.y - c.y), 0.1)
  if ((at.x - c.x) * a >= -3 || L > DROP_PASS.ft) return false
  return !DROP_PASS.on || (c.vx * a > DROP_PASS.upV && (to.vx * c.vx + to.vy * c.vy) / Math.max(speedOf(c), 0.1) > DROP_PASS.comeV)
}
/**
 * POINT_OUT (Max's team, 2026-12-24: a pressed man had an open point man 25 times a game, found him 4 times and lost the puck 8): low in their
 * zone, outside the slot, with a checker inside `pressFt`, he looks for a man at the point with `openFt` of room and a clean pass (`comp`). Whether he sees him is
 * his vision and composure, once per touch (`seeBase` + `seeK` x their mean); a man who does not plays on as before. Seen, it is his out: worth
 * x`k` his best other play short of a shot, and he may turn to it from any way he faces (it leaves only when he has).
 */
export const POINT_OUT = { on: true, pressFt: 7, lowAdv: 52, pointAdv: 50, openFt: 12, comp: 0.45, seeBase: -0.5, seeK: 1.9, k: 1.15 }
/**
 * WALL_FEED (Max's reel, 2026-12-25: "majority of the passes go back to the point... he doesn't try and make plays even if they get broken
 * up"): on the half wall (`x0`..`x1` ft up ice, more than `wallY` off the middle) he looks first for the man in the slot (`openFt` of room, a
 * pass that gets there `comp` of the time) and the one at the far post (`doorFt`, `doorComp`), where a goal comes from. DANGER's feedK took
 * nearly all of those away. Whether he sees it is his vision and hockey sense, once per touch and man (`seeBase` + `seeK` x their mean,
 * more in a system that plays the seam); seen, it is worth x`k` his best other play short of a shot. The point is still there for the rest.
 * He judges who can be there when the man shoots (`shotS` after the pass lands), not who is there now, and does not feed one who has more than
 * `leadFt` to go. Even strength only: the power play has its own plays (`pp`).
 * `seeBase` -0.1 -> 0 with LATE_MAN and SLOT_MAN: they leave fewer men free there, and the share that went to the slot had dropped from 24.6 to 22.8%.
 */
export const WALL_FEED = { on: true, x0: 48, x1: 78, wallY: 27, openFt: 6, comp: 0.45, doorFt: 3, doorComp: 0.3, doorX: 70, doorY: 16, seeBase: 0.12, seeK: 1.25, k: 1.15, leadFt: 10, doorK: 1.3, shotS: 0.3, reactS: 0.35, acc: 14, pp: false }
/**
 * POINT_DEEP (Max's reel, 2026-12-25: the point man "looking looking looking and then nothing"): held at their line (`x1` ft up ice at most) for
 * `afterS`..`afterS + spanS` s, sooner in a dump-and-chase team and with a man inside `pressFt`, he stops walking it. A pass that is on goes, and off
 * the boards (`shotY` ft off the middle at most) with half the shots getting through (`shotLane`) he shoots; with nothing on he bumps it down his own wall or rims it round to the far corner, whichever of the two a mate gets to first. It is
 * worth x`k` the carry he would go on with. Not the power play, which waits for its look. He had no such play at all: 0 of 37 long holds a game.
 */
export const POINT_DEEP = { on: true, x1: 46, afterS: 1.4, spanS: 1.8, shotY: 28, shotLane: 0.5, dumpS: 0.8, pressFt: 9, pressS: 0.7, k: 1.1, bumpX: 80, bumpY: 37, rimX: 91, rimY: 30, wallFt: 14, bumpK: 1.1, rimK: 1.25 }
/**
 * DUMP_SENSE (Max's reel, 2026-12-25: he "passes it into the man in front of him"; get it deep when there is no option or a change is coming,
 * and the good carries stay): coming to their line (`x0` ft up ice on) with a man in his way inside `frontFt` and no open mate ahead or level
 * (`openFt`, a pass that gets there `comp` of the time), it goes in behind them. Whether he does is his coach's dump-and-chase and his own sense
 * (`base` + `sysK` x dumping + `senseK` x reading; a man with the hands takes his man on, `handsK`), once a touch. Tired legs (`tired`) or
 * mates heading for the bench add `changeK`. Worth x`k` his best other play.
 */
export const DUMP_SENSE = { on: true, x0: 2, frontFt: 16, openFt: 8, comp: 0.6, base: 0.05, sysK: 0.7, senseK: 0.25, handsK: 0.5, tired: 0.45, changeK: 0.35, k: 1.1 }
/**
 * CAUGHT (28 December): a pass picked off or a puck stripped cost nothing extra - all five turned to defend in the instant it happened - so
 * risk paid. Now a man skating up ice (`minV` ft/s or more) when it goes the other way keeps going `s` seconds before he turns, `readS` less per
 * 1.0 of laneRead over tonight's average (`min`..`max`). Not the man within `nearFt` of the puck, and not after a dump-in, a clear or a shot:
 * those they have seen coming. Even strength.
 */
export const CAUGHT = { on: true, s: 0.6, readS: 3, min: 0.2, max: 1.2, minV: 5, nearFt: 8 }
/**
 * ALL_IN (29 December; the best club playing run-and-gun beat the worst 88% of the time, 24% by five or more: attacking with everybody won shots
 * and cost none). A coach who sends his defence (playbook pinch over `ref`) has his men deeper in their end with the puck: per point of
 * pinch the forwards `fFt` ft, the defence `dFt`. When it goes the other way they need `lateS` s per point longer to turn, whichever way they lost
 * it, those past `x0` ft up ice and not within CAUGHT.nearFt of the puck. The other side breaks out against fewer men. Even strength.
 * The system and the risk slider both feed the pinch: together they count for `max` at most (run-and-gun with a brave slider).
 */
export const ALL_IN = { on: true, ref: 0.45, fFt: 0, dFt: 24, lateS: 1.8, x0: 15, max: 0.3 }
export function allIn(me: Side): number {
  return ALL_IN.on && !me.powerPlay && !me.shorthanded && !me.ot && !me.pulled ? clamp(me.playbook.pinch - ALL_IN.ref, 0, ALL_IN.max) : 0
}
/**
 * LINE_STAND (28 December): blocked at their line with no pass on, a man who tried his man anyway out-shot the one who dumped it (0.23 to 0.16
 * in the next 25 s) and gave up less too (0.10 to 0.14), so a team that never dumps it in had it for free. A defender in front of a carrier
 * between `x0` and `x1` ft up ice (their line is 25), `frontFt` off at most, has the line behind him and his stick in the lane: he goes for the
 * puck `tryK` x as often and gets it `winK` x as often. Even strength.
 */
export const LINE_STAND = { on: true, x0: 14, x1: 34, frontFt: 7, tryK: 1.5, winK: 7 }
/**
 * LANE_READ (28 December): a club's defensive sense and sticks made no difference to the shots in a watched game (+-0.1 point of share for ten
 * rating points). A man in the lane picks a pass off by how he reads the play against tonight's average (`level`, set per game): `k` per 1.0 of
 * laneRead. The average chance does not move.
 */
export const LANE_READ = { on: true, k: 1, level: 0.5 }
export function laneRead(p: Body['player']): number {
  const m = p.ratings.mental
  return (m.anticipation + m.positioning + m.defensiveIQ + p.ratings.defensive.stickChecking + p.ratings.defensive.takeaway) / 500
}
/**
 * STYLE_PRICE (28 December): a coach's risk sliders were not read by the watched game, so an attacking style cost nothing. `pass` (passRisk):
 * a man in a high-risk team trusts a tight pass more than he should - it is judged at comp^(`passMid` - `passK` x (passRisk - 0.5) x 2) and picked off
 * at its real rate. `passPick`: that decides WHICH pass he likes (the longer one, the closing lane, the middle), not how often he passes. `pinch`: a D goes down the wall after their carrier `pinchFt` further per point of pinch over `pinchRef` (less under it),
 * and is `pinchS` s quicker to go; when they get by him he is behind the play.
 */
export const STYLE_PRICE = { pass: true, passMid: 1, passK: 1.6, passPick: true, pinch: true, pinchFt: 40, pinchS: 1, pinchRef: 0.45 }
/**
 * LINE_HOLD (Max, 2026-12-25: "forced to go offside to avoid somebody instead of just getting the puck deep"): 20 times a game a man skated
 * the puck back out over their line with his mates still in there, and a third of the offsides came of it. He always aimed back in; his feet
 * were taking him out, most often with a puck he had only just got. Now he leaves the puck in: it stays on the inside of the line while he is no
 * more than `reachFt` over it and digs in (`brakeK` x his stop), `hold` of the time, more with his hands (`holdK`). And with a man within
 * `manFt` and his feet going out (`outV` ft/s, within `nearFt` of the line) the point man sends it deep at once (POINT_DEEP).
 */
export const LINE_HOLD = { on: true, nearFt: 9, outV: 4, manFt: 16, reachFt: 5, brakeK: 1, hold: 0.6, holdK: 0.45 }
/**
 * EARLY_RUN (2026-12-25): a forward who would get to their line `minS` to `leadS` before the puck a carrier brings (at `carryV` ft/s or more, `soonS`
 * or less from it) should slow for it, and now and then does not: `p` of the time for a man who reads the game badly, down to `p` x
 * (1 - `readK`) for the best reader, once a possession of the puck. The carrier sees him go `see` of the time, more with his vision
 * (`seeK`), and holds up; if not he comes on and it is offside unless he can still stop (agentSim's EARLY_MATE). Gone is gone: he is
 * committed for `goS`. Nobody ever mistimed it, and offsides were below the NHL's.
 */
export const EARLY_RUN = { on: true, carryV: 12, soonS: 2, minS: 0.3, leadS: 1.4, p: 1, readK: 0.4, see: 0, seeK: 0.3, goS: 1.8 }
/** EARLY_RUN: `b` has gone in a step before the puck `c` brings. */
export function goesEarly(w: World, a: number, b: Body, c: Body): boolean {
  if (!EARLY_RUN.on || c === b) return false
  if ((w.early?.get(b) ?? -1) > w.t) return true
  if (b.player.position === 'D' || w.delayedOffside || c.vx * a < EARLY_RUN.carryV || b.x * a >= BLUE_X || c.x * a >= BLUE_X || b.vx * a < 4) return false
  const puckS = (BLUE_X - c.x * a) / (c.vx * a)
  const lead = puckS - (BLUE_X - b.x * a) / Math.max(b.vx * a, b.caps.top * 0.7)
  if (puckS > EARLY_RUN.soonS || lead < EARLY_RUN.minS || lead > EARLY_RUN.leadS) return false
  const goes = stableDraw(w.carrierSince, (b.player.id as string) + ':early') < EARLY_RUN.p * (1 - EARLY_RUN.readK * (r01(b.player.ratings.mental.anticipation) + r01(b.player.ratings.mental.offensiveIQ)) * 0.5)
  if (goes) (w.early ??= new Map()).set(b, w.t + EARLY_RUN.goS)
  return goes
}
/**
 * ENTRY_PASS (2026-12-26): the pass over their blue line to a man hitting it in stride (`v` ft/s in, `openFt` of room, taken no more than `maxIn`
 * ft inside). There was none: any pass that landed inside from outside was ruled out. The passer reads whether his man is still onside when
 * the puck crosses, and misreads it by up to `err` ft, less with his vision (`readK`); too early is a real offside.
 */
export const ENTRY_PASS = { on: true, maxIn: 16, v: 8, openFt: 4, err: 22, readK: 0.5 }
export const SLOT_D = { on: true, dotsFt: 64, reachFt: 26, moreDangerFt: 4, inHouse: true }
/**
 * PRESS_CLOSE (Match logic 3): the long touches left after WALL_PRESS were free men - no checker within 10 ft - skating
 * the wall in our end. Settled in our end (`afterS` into their possession), the man on the puck closes a carrier with
 * nobody within `freeFt` of him at a sprint (urgency 1, his top speed). Only him: carrying is not made worse for anyone.
 */
export const PRESS_CLOSE = { on: true, freeFt: 10, afterS: 0.5, faceFt: 7 }
/**
 * CLOSE_OUT (28 December 2026: of 12 shots a team from 18-31 ft, 6 came after he had walked in 8 ft or more; half way in, the nearest man was
 * still 7 ft off or more in half of them - the man on the puck contains at 6-10 ft and jogs there). Their carrier in front of our net (`ft`,
 * inside `halfW`): the man on the puck steps up at once, flat out, to `gapFt` between him and the net, and holds that on where he is going
 * (`leadS`). The gap is his reading and his feet: up to `readK` closer or further. Stepping up is not diving in: he stops at his gap.
 */
export const CLOSE_OUT = { on: true, ft: 52, halfW: 28, gapFt: 4.5, readK: 2.5, leadS: 0.35 }
export function closeOutGap(b: Body): number {
  const t = b.player.ratings
  const q = 0.35 * r01(t.mental.anticipation) + 0.35 * r01(t.mental.positioning) + 0.3 * r01(t.physical.agility)
  return CLOSE_OUT.gapFt + (0.5 - q) * 2 * CLOSE_OUT.readK
}
/**
 * SLOT_FORCE (the same map: 58 touches in the slot a team a game, two in three with a man of theirs within 5 ft): from outside it he does not
 * force the puck into a slot that is taken. A pass to a man there with one of theirs within `ft` of him is worth `passK` (fully open at
 * `openFt`: unchanged), a carry into it past a man within `ft` of where he is going `carryK`. An open lane is still taken.
 * And he has to see it: a man in our slot is alone an eighth of the time, mostly for under a second while his marker changes, and the passer found
 * him every time. He finds him when the man has been open, and he has had the puck, for `seeS` (less with vision and playmaking, `seeK`); before
 * that the pass is worth `seeV`. `zoneFt`: how far out from the net that slot goes. `seePp`: a set power play looks
 * for that man: it finds him sooner; so does the man on the half wall (`wallSee`, `wallK`; for him it goes `wallFt` out).
 * On a rush (`rushS` after the entry) there is no wall of men in front and both read it at full speed (`rushSee`, no price on the slot); the
 * one-timer man of a set power play is where he expects him (`setSee`); and a man who calls for it, stick ready and square to him (`callCos`), is seen
 * sooner (`callSee`).
 */
export const SLOT_FORCE = { on: true, ft: 5, openFt: 10, passK: 0.6, carryK: 0.6, seeS: 0.9, seeK: 0.7, seeV: 0.15, seePp: 0.6, wallSee: 0.35, wallK: 0.75, wallFt: 34, rushS: 5, rushSee: 0.25, setSee: 0.35, callSee: 0.35, callCos: 0.4, zoneFt: 46 }
const inForce = (x: number, y: number, a: number): boolean => {
  const q = fromNet(x, y, a)
  return q.d < SLOT_FORCE.zoneFt && Math.abs(y) < SLOT_LOOK.halfW && q.deg < SLOT_LOOK.deg && x * a < GOAL_X - 3
}
/**
 * PK_TIGHT (the same map: 5.4 slot attempts a team on the power play, the NHL 2.2; 64% of them by a man with nobody within 9 ft when he got it).
 * The four men in their box (`y`, `x`: how much narrower, how many ft deeper the high men) and, in front of the net (`ft`, inside `halfW`), each
 * of theirs has the nearest free killer within `leashFt` of his own spot, `gapFt` from him on the side of the net and the puck (`puckK`). The point
 * and the flanks are given.
 */
export const PK_TIGHT = { on: true, y: 0.75, x: 6, ft: 44, halfW: 22, leashFt: 30, gapFt: 2.5, puckK: 0.5 }
/**
 * PASSIVE SYSTEMS (docs/COUNTERS.md §Agent engine balance, 2026-12-20): a low-event coach is a choice about WHERE a
 * team hunts the puck and how it moves it, not an order to play slower and softer everywhere. Before this the
 * watched engine read the trap's and the shell's low tempo and low puck pressure as effort, and both lost 40-50 points
 * an 82-game pace to every other system at equal talent (out-shot by 24-35 a game; the quick sim was balanced).
 * - `paceFree`: the coach's tempo sets a carrier's speed only up the ice while he has time (pressure under
 *   `paceFreeP`); a man with a checker on him, or breaking out of his own end, skates at least at the neutral team's
 *   speed whatever his coach's tempo.
 * - `ppOwnFloor`: in our own end every coach closes the carrier at least at this pressure; the low-pressure teams
 *   are low-pressure up the ice (the forecheck cap and the neutral zone), not in front of their own net.
 */
export const PASSIVE_PLAY = { paceK: 0.4, paceFree: true, paceFreeP: 0.35, paceNeutral: 0.5, ppOwnFloor: 0.5, trapNz: 0.75, rimPressure: 0.45 }
/**
 * Personality on the ice from the ratings (2026-12-13, owner): a forward whose scoring (league-relative, r01) is past
 * `sniperFrom` is pulled toward the high slot (`slotFt` out, within `slotHalfW` of the middle) by up to `slotPull` of
 * the way, in their zone without the puck; a carrier whose hands (dekeSkill) are past `starFrom` values the 1-on-1 move
 * on a skater up to `dekeBonus` more. (Hitters already hit by their hitting composite: physical.ts hitAppetite.)
 */
// slotPull 0 (2026-12-13): pulls of 0.35 / 0.7 / 0.8 moved snipers' high-slot share of their offensive-zone time 15.7% -> 16.9 /
// 18.2 / 17.0% and everyone else's with them (17.0 -> 16.1 / 18.0 / 17.0%): no separation - the role spots and getOpen decide where a
// forward stands. The star's 1-on-1 works: dekes on a skater per 60, stars 8.5 -> 10.7, the rest 2.6 -> 2.3.
// slotPull 0.8 (Match logic 3): the pull was too small to see - `sniperFrom` 0.6 on the raw composite gave a top-quarter
// forward (59-67) 10-20% of it - and ran only with a carrier on our stick, so every pass snapped him back to his spot. Now
// scaled from 0.58 over `sniperSpan` and held while the shape is ours: high-slot share, snipers vs the rest, 16.1 / 16.7% ->
// 26.2 / 21.3% (16 games).
export const PERSONA = { on: true, sniperFrom: 0.58, sniperSpan: 0.1, slotPull: 0.8, slotFt: 26, slotHalfW: 12, starFrom: 0.6, dekeBonus: 0.012 }
export const INCLOSE = { radius: IN_TIGHT.radiusFt, deadline: IN_TIGHT.capS, holdCost: 0.02, minSpeed: 0.8, protectSpeed: 0.72 }
/**
 * W3 S5, the carrier's pass has to GAIN something (owner: "pass ping-pong").
 * A pass gains if it moves the puck `gainFt` toward their net, or puts it on a
 * stick where it is worth `valueGain` more than on his own (a shot, the seam),
 * or gets it to a man `openGainFt` more open than he is, or bails him out of
 * real pressure. A pass that gains none of these costs `noGainK` of what it is
 * worth; handing it straight back to the man who fed him (within `backS`) and
 * gaining nothing costs `pingBackK` more. The carrier still makes the pass when
 * it is clearly his best play; the sideways give-and-take with nothing in it
 * goes.
 */
export const PROGRESS = { gainFt: 10, valueGain: 0.08, openGainFt: 6, reliefPressure: 0.55, noGainK: 0, pingBackK: 0.6, backS: 4 }
/**
 * W3 S5, rushes (owner: "breakaway skated into the corner"). On a breakaway
 * (nobody goal-side) and an odd-man rush the carrier attacks the net: his
 * carry headings aim at the slot from the red line on, each worth `netK` of the
 * chance waiting where it ends; a destination below the dots out wide
 * (`cornerAdv`, `cornerY`) or behind the goal line costs `cornerCost` (and on a
 * breakaway is not a carry at all); the move on the goalie is open to him with
 * a chaser behind (not goal-side) and is worth `dekeK` more; inside `finishFt`
 * of the net on a breakaway he finishes (shoot or deke) rather than skating on.
 */
// 2026-12-07: finishFt 24 -> 32 (with line changes in ones and twos the breakaways left are the contested ones, a man on the carrier's heels: skating on to 24 ft he was caught and stripped one time in seven - S5's net-attack share 0.81; finishing from 32 it reads 0.96).
// 2026-12-07: dekeK 1.5 -> 5 with DEKE.outFt (the move on the goalie is now a breakaway's play from out front: 3 a game, one in three beats him; it was 12-14 a game from beside the net, nine in ten ending behind the goal line).
// Match logic 3: finishFt 32 -> 36 with the real NHL skating caps (physics.ts PHYS): the chaser closes faster, and from 32 ft a
// breakaway was caught and stripped more often - S5 net-attack share 0.91 -> 0.95 on 104 games (seeds 1200-1303).
export const RUSH_PLAY = { slotFt: 24, netK: 1.0, oddNetK: 0.25, cornerCost: 0.03, cornerY: 22, cornerAdv: 69, dekeK: 5, finishFt: 36, window: 4.5, trailFt: 15, finishK: 0.43 / 0.35 }
// W3 S10: RUSH_PLAY.netK 0.8 -> 1.0 compensates for the weak-side lane (S10_DEV.weakLane):
// a breakaway now has a man of theirs nearer the middle, and the carrier lost it more
// (generated league, 96 games: net-attack 0.947 -> 0.912; netK 1.0 -> 0.918, 1.2 -> 0.932
// but more breakaways). W3-LOG S10 follow-up 2.
// W3 S6: RUSH_PLAY.finishK = 0.43 / 0.35 keeps the S5 value of the finish on a
// breakaway (shot, move, the carry toward the chance) while VAL.shoot 0.43 -> 0.35
// trims the marginal in-zone shot: it compensates for that cut, so the S5
// breakaway play is unchanged (W3-LOG S6).
/**
 * Game flow (owner, 2026-12-05: "lull states where a player is basically
 * standing still holding the puck in a corner with a defender slowly standing
 * next to him"). Measured by flow.measure.test.ts; every part has a switch so
 * its effect can be read on its own.
 */
/*
 * What flow.measure found (96 games, before): 28 lulls a game; the carrier's
 * state on a lull's samples was a tie-up 45%, "protect" 29%, a carry that went
 * nowhere 19%, pinned 6%. Half the lulls START on protect: it was a heading
 * "away from their net", which in a corner is INTO the boards, and the skating
 * model drops speed into a wall - he stood on the puck. The checker then
 * stepped in (as he should), both were slow, the sim tied them up (0.7 s), half
 * the time he spun off and was tied up again at once.
 *   escape    protect is skating away from the CHECKER, along the wall when the wall is in the way
 *   closed    a closed-down carrier (under `closedV` ft/s, a man inside `closedFt`) reads his carry
 *             with the odds of the tie-up he is about to be in (`tieFt`, `tieV`), and after `actS`
 *             he moves it: a pass, a shot, the rim - no carry
 *   rim       closed down on the wall in their zone past that moment, the rim is a play: down
 *             behind the net or up the wall to the point, worth who gets to it first (open to
 *             any carrier under pressure on the wall it was thrown away 150 times a team-game
 *             and possessions fell from 5.2 s to 3.9 s)
 *   tieChain  a man who spun off a tie-up is not tied up again for `tieFreeS`
 *   netRoute  a skating line through a cage goes round it (rink.ts routeRoundNet)
 *   lineDrag  held up at their line by an offside mate he drags it along the line, he does not stand
 *   forced    a closed-down carrier who gives it away moving it: the scorer credits his checker a
 *             takeaway (AGENT_TUNING.forcedTakeaway of them)
 *   lineSafe  from inside their zone no pass that lands on their blue line (BACK_SENSE.lineInFt / lineOutFt)
 *   backSense no unpressured pass back past our blue line with a play in front of him (BACK_SENSE)
 *   danger    the slot (rink.ts inSlotFt, DANGER_PLAY): not skated or passed into / across his own
 *             with a forechecker about; from theirs no pass back to the point until his moment in
 *             tight is up; a man open in it is worth 0.8 of his look to the passer and stops any
 *             pass back; no pass to a man going off or coming over the boards; any carry holds
 *             their blue line (BACK_SENSE.holdFt)
 *   faceShot  with his back to the net he turns through the set (agentSim SHOT_FACE)
 *   dekes     the move on a defender is a real play (DEKE_PLAY); not in the power play's set-up
 *   clearSense the glass-and-out needs a forechecker on him (or the kill, or the rim breakout)
 *   commit    from a standstill he sticks with the carry he just chose (DANGER_PLAY.commitK)
 *   shape     a slot man counts as covered only with his marker inside DANGER_PLAY.tightFt; else the
 *             lane man does not collapse onto the carrier and the spare takes the slot man
 *
 * ON by default since 2026-12-05. 96 games (league 99, seeds 5000-5095), off -> on: lulls 25.2 ->
 * 7.7 a game (53 -> 13 s, longest 99 -> 3.8 s), bad offensive-zone back passes 18.6 -> 2.7 a game,
 * goals 2.41 -> 2.51, shots 27.2 -> 26.8, hits 24.3 -> 23.6, penalties 3.93 -> 3.90, takeaways
 * 5.59 -> 6.03 a team-game. Thin gates with it on: VT12 against-the-push 2.9% (bound 3%; 1.7% off),
 * the offensive-zone back-pass share 0.373 (bound 0.40; 0.380 off). Not on the power play (escape,
 * closed, rim, backSense): it runs its set-up. FLOW_SET=FLOW_PLAY.on=0 in flow.measure reads the old play.
 */
/**
 * A pass that gives up ground (`backFt` toward our net) with a play in front of
 * him: what counts as the man ahead being open (`openFt` from a checker, the
 * pass `lane` completing), as open ice (`iceFt` to the nearest man), and as the
 * low-to-high it still is (from below `lowAdv` to a man inside `pointAdv`, his
 * checker `pointOpenFt` off and half his shots through: `pointLane`). The same
 * lines flow.ts's detector draws on the stream.
 */
export const BACK_SENSE = { backFt: 8, openFt: 8, lane: 0.7, iceFt: 15, lowAdv: 55, pointAdv: 50, pointOpenFt: 10, pointLane: 0.5, lineInFt: 3, lineOutFt: 6, holdFt: 5 }
/** Danger areas and line changes (see decideCarrier): the forechecker's range for the own-slot rules, the point line a slot man does not pass back over, how open a slot man must be, what his look is worth to the passer, and the bench doors (`benchX`, `benchY`, within `benchFt`) where a man is coming on while his side changes. */
export const DANGER_PLAY = { forecheckFt: 25, pointAdv: 52, openFt: 6, tightFt: 9, commitK: 3, clearPressure: 0.35, lane: 0.6, slotOpenRef: 7, slotPassShot: 0.8, benchFt: 9, benchX: 22, benchY: 41 }
/**
 * The move on a defender: what being past him is worth (share of a zone possession), the hands it
 * takes to read it at all (2 x dekeSkill above `handsMin`), the level of the odds (`base`: an even
 * match beats his man about one time in four, a man with the hands about half; DEKE.base gave the
 * average carrier 6% and the ones who tried it 18%), and the odds below which nobody tries (`minP`).
 * Fitted to the rate in flow.measure.
 */
export const DEKE_PLAY = { creditK: 1, pastV: 0.1, entryFt: 10, handsMin: 0.8, base: -1.2, minP: 0.42 }
export const FLOW_PLAY = { on: true, danger: true, shape: true, faceShot: true, dekes: true, clearSense: true, commit: true, escape: true, closed: true, rim: true, tieChain: true, netRoute: true, backSense: true, lineDrag: true, forced: true, lineSafe: true, closedV: 6, closedFt: 8, actS: 0.75, tieFt: 6, tieV: 7.3, tieFreeS: 1.5, rimWallFt: 12 }
/** Defending the house: the on-puck man engages (no containing) inside this radius of our net (ft). */
export const DZ = { engageFt: 30 }
/**
 * Tempo (the owner, 2026-12-07, beside an NHL broadcast clip: "the pace of play in our game is way too slow
 * compared to the flow and pace i see in this clip"). The skaters were not slower than the broadcast's; the
 * puck was: a man skated it along the wall for over 2 s 109 times a game (4.0 s on average) and behind the
 * net 46 times (4.6 s) - two thirds of all the time the puck was on a stick (pace.measure.test.ts). A real
 * player has it for a second or two and it is gone. So keeping it is worth less the longer he has had it:
 * past `afterS` every carry loses `k` a second (to `max`), and the pass, the shot, the rim and the chip win
 * sooner. Not on a breakaway or a rush (he is going somewhere), nor the power play's set-up.
 *
 * OFF. Measured on 24 games (off / k 0.02 / k 0.03): longest tenth of touches 4.25 / 3.0 / 2.75 s, long wall
 * carries 106 / 95 / 86 a game, but goals 5.08 / 6.96 / 7.21 a game, and at 0.02 two gates fail (S1 job changes
 * 28.5 against 28; an S5 carrier case). Pricing the carry up only pushes the puck to the net: the wall carrier
 * needs somewhere to put it (a cycle pass low, a man coming to him), not a tax on keeping it.
 */
export const TEMPO = { on: false, afterS: 1.0, k: 0.02, max: 0.08 }
/** Seconds after a zone entry that play is still a "rush". */
const RUSH_WINDOW = 4.5
/** Stick reach from the body centre, ft. */
export const REACH = 5

/**
 * W3 S6: the loose puck. `atFeetS`: a man whose intercept on the puck's path
 * is this close in time has it at his feet and plays it (ahead of the claim
 * and the D safety line) when the claimed man is `atFeetMargin` s later.
 */
export const PUCK_PLAY = { atFeetS: 0.3, atFeetMargin: 0.5 }
/** W3 S6 dev switches (measurement only; all on in play). */
export const S6_DEV = { path: true, atFeet: true, bodies: true, swept: true, rebound: true, misses: true, goalieRead: true }

/**
 * W3 S6: the man who wins the race to a free puck by the predicted path (the
 * earliest intercept, stick reach included, over every skater offered), for
 * the race-won metric.
 */
export function raceLeader(w: World, bodies: readonly Body[]): { b: Body; t: number } | null {
  const pp = sharedPath(w)
  let best: { b: Body; t: number } | null = null
  for (const b of bodies) {
    let tb = Infinity
    for (let t = 0; t <= 2.4; t += 0.15) {
      if (pathZ(pp, t) > 3) continue
      const p = boardsClamp(pathAt(pp, t).x, pathAt(pp, t).y, 1.5)
      if (stickTime(b, p.x, p.y) <= t) {
        tb = t
        break
      }
    }
    if (tb === Infinity) {
      const p = pathAt(pp, 2.4)
      tb = 2.4 + reachTime(b, p.x, p.y)
    }
    if (!best || tb < best.t) best = { b, t: tb }
  }
  return best
}

/**
 * W3 S6: seconds for a body to get his stick (REACH) on point (x, y): his
 * skating time to the nearest point of the reach circle round it, so a man
 * already within reach is there now (the S5 form, reachTime - REACH/top, sent a
 * man standing 4 ft from the puck on a 0.5 s "race").
 */
export function stickTime(b: Body, x: number, y: number): number {
  const d = Math.hypot(x - b.x, y - b.y)
  if (d <= REACH) return 0
  const k = (d - REACH) / d
  return reachTime(b, b.x + (x - b.x) * k, b.y + (y - b.y) * k)
}

/** One predicted path per world tick (both sides think on the same puck). */
const pathCache = new WeakMap<World, { t: number; x: number; y: number; vx: number; vy: number; p: PuckPath }>()
export function sharedPath(w: World): PuckPath {
  const pk = w.puck
  const c = pathCache.get(w)
  if (c && c.t === w.t && c.x === pk.x && c.y === pk.y && c.vx === pk.vx && c.vy === pk.vy) return c.p
  const p = predictPuck(pk)
  pathCache.set(w, { t: w.t, x: pk.x, y: pk.y, vx: pk.vx, vy: pk.vy, p })
  return p
}

// ---------------------------------------------------------------------------
// Value model
// ---------------------------------------------------------------------------

export function xgAt(x: number, y: number, a: number): number {
  // The shared xG surface folds |dx|: a puck BEHIND the goal line read as the
  // mirror spot in front of it (6 ft behind the net = 6 ft in the slot). No
  // angle there (W3 S3).
  if (x * a > GOAL_X - 0.5) return 0.002
  return shotXg({ x: x / 100, y: y / 42.5 }, a)
}

/**
 * POINT_SHOT (Match logic 6): a D beyond `fromFt` of the net, inside `halfW`, with a lane of `lane` - or `screenLane` with a mate within
 * `screenFt` of the net - shoots: worth `add` more, x`screenK` with the screen. (Estimate, no source in our docs: D take about a quarter to
 * a third of a team's shots on goal.)
 */
/** Shot worth added for the re-creation's point shooter (TeamSim.pointShooter): enough to beat any pass from out there. */
export const RE_POINT_SHOT_EV = 5
export const POINT_SHOT = { on: true, fromFt: 40, halfW: 34, lane: 0.6, screenLane: 0.4, screenFt: 16, add: 0.3, screenK: 1.5 }
/** SAFE_BACK (Match logic 6): passes toward their blue line - `k` the price of a miss that runs out of the zone, `notReadyK` to a man not set for it. */
export const SAFE_BACK = { on: true, runFt: 40, highAdv: 55, faceRad: 1.3, marginFt: 5, outV: 6, openFt: 9, reachFt: 5, k: 0.06, notReadyK: 0.3 }
/**
 * DANGER (Match logic 6, owner 2026-12-14: "they'll get into the slot, but wont shoot until they're closer to the corner... it needs
 * that understanding of where the high danger areas are"). One map of the ice the carrier reads: the chance of a goal from a spot (xG by
 * distance and angle) through the bodies in the lane. He reads it where he is and where his stride takes him (0.3-1 s ahead): when it
 * is as good as it will get he shoots (`nowK`), and more so the better he reads the game (`readK`); skating out of a good spot costs
 * him the chance he leaves (`leaveK`), skating to a better one is worth part of it (`pathK`). `minXg` is where the danger area starts; past
 * `maxAng` rad off the net's middle it is no chance (x`wideK`). Nothing goes INTO the slot without `roomFt` ft or a lane there (x`feedK` a
 * pass, x`carryInK` a carry). `VAL.oz` 0.14 -> 0.5
 * with it: the possession is worth keeping, so the marginal shots from the wall went and the total stayed put.
 * 2026-12-23, with SLOT_LOOK: `lane` 0.36 -> 0.55 (a shot into two bodies is not the moment) and `roomFt` 18 -> 24 (fewer pucks forced
 * to a man about to be covered), so the good looks are shot in place of poor ones.
 */
export const DANGER = { on: true, minXg: 0.09, ft: 40, lane: 0.55, nowK: 6, readK: 7, fallK: 0.97, pathK: 0.2, leaveK: 1.2, glideK: 0.35, faceFt: 48, backK: 0.1, roomFt: 24, feedK: 0.02, carryInK: 0.03, maxAng: 0.87, wideK: 0.08, overdueK: 0.15 }
/** GET_OPEN (Match logic 6): a man idling (`stillV` ft/s) in their slot area cuts `stepFt` ft to the best open spot on the danger map, within `roamFt` of his place. */
export const GET_OPEN = { on: true, ft: 45, halfW: 26, stillV: 4, stepFt: 8, roamFt: 14, holdS: 1.6 }
/** Where each man is cutting to (by body: a game's bodies are its own). */
const cutTo = new WeakMap<Body, { x: number; y: number; until: number }>()
export function dangerAt(opps: readonly Body[], x: number, y: number, a: number, leadS = 0): number {
  return xgAt(x, y, a) * laneOpen(opps, x, y, a, leadS)
}

/** Expected value of having the puck at (x,y) for the side attacking `a`. */
/** `oz`: what their zone is worth as a base - VAL.oz for our own possession, VAL.ozRisk when it prices a puck LOST to the other side (raised
 * with VAL.oz, every man in his own end threw it away before a forecheck could set: 28 -> 18 settled forechecks per three games). */
export function posValue(x: number, y: number, a: number, oz: number = VAL.oz): number {
  const adv = x * a
  // In the zone: the possession is worth a base (a chance will come) plus
  // part of what a shot from here is worth — holding a spot is worth LESS
  // than shooting from it once the spot is dangerous enough, which is what
  // makes carriers shoot from range instead of skating everyone to the crease.
  if (adv >= BLUE_X) {
    // Behind the goal line nothing can be made (no shot, the net in the way):
    // it is worth less than the same puck in front — you pass through, you
    // don't set up shop there.
    if (adv > GOAL_X - 1) return oz * VAL.behindNet
    return oz + VAL.kPos * xgAt(x, y, a)
  }
  // Outside their zone: the value of territory rises toward their blue line
  // (joining the zone value there), so a turnover deep in your own end costs
  // the other side's whole zone possession.
  const f = clamp((adv + 100) / 125, 0, 1)
  return 0.004 + VAL.nz * Math.pow(f, VAL.nzExp)
}

/** Rough seconds for a body to reach a point (current momentum + thrust). */
export function reachTime(b: Body, x: number, y: number): number {
  const dx = x - b.x
  const dy = y - b.y
  const d = Math.hypot(dx, dy)
  if (d < 0.5) return 0
  const v0 = Math.max(0, (dx * b.vx + dy * b.vy) / d)
  const top = b.caps.top * 0.92
  const acc = b.caps.accel
  const ta = Math.max(0, (top - v0) / acc)
  const da = ((v0 + top) / 2) * ta
  if (d <= da) return (-v0 + Math.sqrt(v0 * v0 + 2 * acc * d)) / acc
  return ta + (d - da) / top
}

function nearestTo(bodies: readonly Body[], x: number, y: number): { b: Body | null; d: number } {
  let best: Body | null = null
  let bd = Infinity
  for (const b of bodies) {
    const d = Math.hypot(b.x - x, b.y - y)
    if (d < bd) {
      bd = d
      best = b
    }
  }
  return { b: best, d: bd }
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z))
}

/** Pressure on a carrier: 0 (free) … 1 (defender on him, closing). */
export function pressureOn(c: Body, opps: readonly Body[]): number {
  let p = 0
  for (const o of opps) {
    const d = Math.hypot(o.x - c.x, o.y - c.y)
    if (d > 16) continue
    const ux = (c.x - o.x) / Math.max(d, 0.1)
    const uy = (c.y - o.y) / Math.max(d, 0.1)
    const closing = (o.vx - c.vx) * ux + (o.vy - c.vy) * uy
    p = Math.max(p, clamp(1 - d / 16 + clamp(closing, 0, 12) / 40, 0, 1))
  }
  return p
}

/** Defender in stick reach and closing — the only license for an OZ back pass. */
export function realPressure(c: Body, opps: readonly Body[]): boolean {
  for (const o of opps) {
    const d = Math.hypot(o.x - c.x, o.y - c.y)
    if (d >= 8) continue
    if (d < 5) return true
    const ux = (c.x - o.x) / d
    const uy = (c.y - o.y) / d
    if ((o.vx - c.vx) * ux + (o.vy - c.vy) * uy > 1) return true
  }
  return false
}

/** Backward pass (same definition as the director engine's isBackwardPass, in ft). */
export function isBackFt(fx: number, fy: number, tx: number, ty: number, a: number, tanMargin = 0.364): boolean {
  // Same definition as the realism scorecard: ≥ 3 ft long and more than 110°
  // off the attack direction.
  const dx = (tx - fx) * a
  const dy = Math.abs(ty - fy)
  return Math.hypot(dx, dy) >= 3 && dx < 0 && -dx > dy * tanMargin
}

/**
 * Probability the carrier still has the puck when he arrives at q in `tc`
 * seconds: each defender who can get there first (plus stick reach) threatens.
 */
function retention(c: Body, q: XY, tc: number, opps: readonly Body[]): number {
  const skill = (r01(c.player.ratings.technical.stickhandling) + r01(c.player.composites.puckControl)) / 2
  let r = 1
  for (const o of opps) {
    const to = reachTime(o, q.x, q.y) - REACH / Math.max(o.caps.top, 1) + 0.2
    const margin = to - tc + (skill - 0.5) * 0.5
    r *= 1 - 0.93 * sigmoid(-margin * 3.5)
  }
  return r
}

/** Estimated completion probability of a pass from p to R at speed v. */
function passCompletion(p: XY, R: XY, v: number, passer: Body, opps: readonly Body[]): number {
  const dx = R.x - p.x
  const dy = R.y - p.y
  const L = Math.hypot(dx, dy)
  const tf = L / v
  let comp = clamp(0.97 - L / 380 + (r01(passer.player.ratings.technical.passing) - 0.5) * 0.08, 0.3, 0.99)
  for (const o of opps) {
    // Closest point of the lane to this defender.
    const s = L > 1e-6 ? clamp(((o.x - p.x) * dx + (o.y - p.y) * dy) / (L * L), 0.05, 1) : 1
    const qx = p.x + dx * s
    const qy = p.y + dy * s
    const dLane = Math.hypot(o.x - qx, o.y - qy)
    if (dLane > 22) continue
    const tDef = Math.max(0, dLane - REACH) / Math.max(o.caps.top * 0.8, 1) + 0.25
    const threat = sigmoid((s * tf - tDef) * 6)
    comp *= 1 - 0.55 * threat
  }
  return comp
}

/** Speed that sends a puck `d` ft to die around `at` (friction ≈ 4 ft/s²). */
function rimSpeed(c: Body, at: XY, k: number): number {
  const d = Math.hypot(at.x - c.x, at.y - c.y)
  return clamp(Math.sqrt(2 * 4 * d) * k + 6, 22, 80)
}

/**
 * What a shot by `c` from (x, y) is worth right now: the finish through the
 * lane, plus what a shot KEEPS (rebounds, retrievals — more with bodies at the
 * net), plus the tip/screen play a net-front teammate makes of a shot from
 * distance, minus the turnover a blocked shot hands back. Used for the
 * carrier's own shot and, at a pass target, for "pass it to the man who can
 * shoot" (low-to-high to the point, the seam one-timer).
 */
/** The share of shots from (x, y) at the net `a` attacks that get past the bodies in the lane, read with the sim's own block odds (bodies led `leadS` s). */
export function laneOpen(opps: readonly Body[], x: number, y: number, a: number, leadS = 0, enSpeed = 0): number {
  let lane = 1
  const nx = a * GOAL_X
  const L = Math.max(Math.hypot(nx - x, -y), 1)
  for (const o of opps) {
    const ox = o.x + o.vx * leadS
    const oy = o.y + o.vy * leadS
    const s1 = ((ox - x) * (nx - x) + (oy - y) * -y) / L
    if (s1 < 3 || s1 > L - 5) continue
    const d0 = Math.abs(-(ox - x) * (-y / L) + (oy - y) * ((nx - x) / L))
    const d = enSpeed > 0 ? Math.max(0, d0 - enReach(s1, enSpeed, L)) : d0
    lane *= 1 - laneBlock(o, d, s1, L, false, 1, true)
  }
  return lane
}

export function shotValue(me: Side, opps: readonly Body[], c: Body, x: number, y: number, eager: number, tight: boolean, goalie?: Body, leadS = 0): number {
  const a = me.a
  const xg = xgAt(x, y, a)
  // Bodies in the lane to the net take shots away.
  let lane = 1
  const nx = a * GOAL_X
  const L = Math.max(Math.hypot(nx - x, -y), 1)
  // (The shooter reads the lane with the same odds the sim will resolve it
  // by — so he walks the line to open a lane instead of firing into shins.)
  // (W3 S8: on the power play he reads it where they WILL be when the puck
  // leaves his stick - `leadS` on: the kill steps into a lane during a wind-up)
  for (const o of opps) {
    const ox = o.x + o.vx * leadS
    const oy = o.y + o.vy * leadS
    const s1 = ((ox - x) * (nx - x) + (oy - y) * -y) / L
    if (s1 < 3 || s1 > L - 5) continue
    const d = Math.abs(-(ox - x) * (-y / L) + (oy - y) * ((nx - x) / L))
    lane *= 1 - laneBlock(o, d, s1, L, false, 1, true) * VAL.laneRead
  }
  // A man on him in tight will lift his stick.
  if (tight) for (const o of opps) if (Math.hypot(o.x - x, o.y - y) < 3.4) lane *= 0.6
  // Jammed in on top of the goalie (no deke, no rebound): he has the angle.
  if (L < 7) lane *= DEKE.tightShot
  // The shooter reads his chance against THIS goalie (the scale of a league's
  // ratings cancels out: a sniper vs an average goalie is the same edge in
  // any league).
  const raw = (c.player.ratings.technical.wristShot + c.player.composites.scoring) / 2
  const shooter = clamp(0.5 + (raw - (goalie?.player.composites.goaltending ?? raw + 4.5) + 4.5) / 60, 0, 1)
  // From distance, a shot through traffic is a PLAY: a teammate at the
  // net-front makes tips, screens and rebounds, and the puck stays in the
  // zone. That is why D shoot from the point.
  let tips = 0
  if (L > 32) for (const b of me.skaters) if (b !== c && Math.hypot(b.x - nx, b.y) < 14) tips++
  tips = Math.min(tips, 2)
  // From the point every teammate is BELOW the shot: they are first to the
  // rebound and the retrieval, so a point shot keeps the puck in the zone
  // far more often than a shot from the half-wall.
  let below = 0
  if (L > 45) for (const b of me.skaters) if (b !== c && (b.x - x) * a > 15) below++
  const turnover = (1 - lane) * 0.6 * posValue(x, y, -a, VAL.ozRisk)
  // A shot from a bad angle makes no play: the goalie steers it to the
  // corner, nobody can tip it. The rebound/tip value fades past ~45°.
  const angle = (Math.atan2(Math.abs(y), Math.max(Math.abs(nx - x), 0.1)) * 180) / Math.PI
  const play = clamp((VAL.angleZero - angle) / (VAL.angleZero - 40), 0, 1)
  return (
    xg * lane * (0.7 + shooter * 0.6) * eager * VAL.shoot +
    (VAL.keep + tips * VAL.tipKeep + (L > 45 ? VAL.pointKeep * (below / 4) : 0)) * VAL.oz * lane * play +
    tips * VAL.tip * lane * play -
    turnover
  )
}

/**
 * Dekes. `base` / `baseG` set the average success against a defender / the
 * goalie; `k` is how steeply skill decides it; `value` scales how attractive
 * a move is to the carrier (the frequency lever); `beatG` is the finish
 * multiplier on a goalie who bit.
 */
/**
 * The breakaway deke (2026-12-13; the move on the goalie was ~0.4 a game and "deked" ~1 goal in 100: inside
 * `RUSH_PLAY.finishFt` (32 ft) every breakaway shot before the 22-ft move range). On a breakaway with his chaser
 * more than `chaseFt` behind, a man means to take it in and make the move with a chance `share` x (0.4 + 1.2 x his
 * hands, dekeSkill) - drawn once per possession. He then carries in to `finishFt` (not shooting from further out),
 * and the move is worth `k` more to him than to a man who has not decided.
 */
export const BREAKAWAY_DEKE = { on: true, share: 0.45, chaseFt: 9, finishFt: 18, k: 2 }
/** A stable 0..1 draw from a possession and a player (no RNG state touched: the sim's dice are unchanged). */
export function stableDraw(t: number, id: string): number {
  let h = Math.round(t * 1000) | 0
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x5bd1e995) >>> 0
  h ^= h >>> 15
  h = Math.imul(h, 0x27d4eb2d) >>> 0
  h ^= h >>> 13
  return (h >>> 0) / 4294967296
}
/** (`outFt`, 2026-12-07: a move on the goalie starts at least this far out from the goal line - from beside the net it ended behind it, with no shot.) */
export const DEKE = { base: -2.8, baseG: -1.6, k: 7, lunge: 0.02, belief: 0.25, valueS: 1.1, valueG: 0.35, goalieRoom: 10, beatG: 1.6, minS: ACTION_FLOOR.stick.deke.min, maxS: ACTION_FLOOR.stick.deke.max, creaseRet: 0.6, tightShot: 0.85, outFt: 9 }

/** The carrier's hands for a 1-on-1 move (0..1): stickhandling first, then feet and hockey sense. */
export function dekeSkill(c: Body): number {
  const t = c.player.ratings
  return 0.45 * r01(t.technical.stickhandling) + 0.25 * r01(c.player.composites.puckControl) + 0.15 * r01(t.physical.agility) + 0.15 * r01(t.mental.offensiveIQ)
}

/** Chance a deke beats `o` (a skater, or the goalie). */
/** A goalie's read of a deke (0..1): positioning and anticipation. */
export function dekeGoalieRead(o: Body): number {
  return 0.6 * r01(o.player.ratings.goalie?.positioningG ?? o.player.composites.goaltending) + 0.4 * r01(o.player.ratings.mental.anticipation)
}

/** A defender's read of a deke (0..1): positioning, stick, hockey sense, takeaway. */
export function dekeDefRead(o: Body): number {
  return 0.2 * rDef(o.player.ratings.mental.positioning) + 0.1 * rDef(o.player.ratings.defensive.stickChecking) + 0.1 * r01(o.player.ratings.mental.defensiveIQ) + 0.6 * r01(o.player.composites.takeaway)
}

/**
 * Tonight's average deke hands / defender read / goalie read (set per period
 * by the sim). A deke is decided by how much better the carrier's hands are
 * than THIS game's average, against how much better the defender's read is
 * than its average — so a league whose rating families sit at different
 * levels (the imported data vs the generated league) dekes the same way.
 * DEKE_REF holds the NHL (imported) gaps between the families.
 */
export const DEKE_LEVEL = { atk: 0.694, def: 0.626, goalie: 0.656 }
const DEKE_REF = { def: 0.694 - 0.626, goalie: 0.694 - 0.656 }

/** `shift` moves the odds against a skater on the logit scale (deke.ts: how open he is), `skillK` what the skill gap counts. */
export function dekeChance(c: Body, o: Body, goalie: boolean, shift = 0, skillK = 1): number {
  const atk = dekeSkill(c) - DEKE_LEVEL.atk
  if (goalie) {
    const g = dekeGoalieRead(o) - DEKE_LEVEL.goalie
    return sigmoid((atk - g + DEKE_REF.goalie) * DEKE.k + DEKE.baseG)
  }
  const d = dekeDefRead(o) - DEKE_LEVEL.def - DEKE_REF.def
  // A defender who is lunging at you (closing fast) is easier to beat.
  const ux = (c.x - o.x) / Math.max(Math.hypot(c.x - o.x, c.y - o.y), 0.1)
  const uy = (c.y - o.y) / Math.max(Math.hypot(c.x - o.x, c.y - o.y), 0.1)
  const closing = (o.vx - c.vx) * ux + (o.vy - c.vy) * uy
  return sigmoid((atk - d) * DEKE.k * skillK + (FLOW_PLAY.on && FLOW_PLAY.dekes ? DEKE_PLAY.base : DEKE.base) + clamp(closing - 6, 0, 10) * DEKE.lunge + shift)
}

/** Shot blocking: per-body chance scale for a body square in the lane. */
// (Match logic 6: 1.5 -> 2.1 with the point shots back and the slot shot from more: ~20 blocks a game, and lanes read open that were not)
export const SHOT_BLOCK = { base: 2.1 }
/**
 * W3 S9b, the long shot at an empty net: the puck takes ~1 s to get from the
 * red line to the goal, and a man down the lane steps into its path while it
 * travels - after a read (`reactS`), at `stepFtS`. A man `s1` ft down the lane
 * of a shot at `speed` ft/s covers this much more of it (ft) than where he
 * stood at the release. The 5-on-5 block model reads the release snapshot
 * (calibrated on shots from inside the zone, where nobody has time to move);
 * an empty-net attempt from 100-180 ft is the case it never saw. Before, a
 * shot from his own end past four men who were not exactly on the line went
 * through ~as often as from the slot: 1.65 neutral-zone attempts a pulled
 * minute (NHL ~0.16), and ~1 empty-net goal a pull (NHL ~0.36).
 */
export const EN_LANE = { reactS: 0.3, stepFtS: 8 }
/**
 * EN_SENSE (docs/SHOT-REALISM.md): the leaders' own read of the empty net. They threw it from the red line at the first look: 1.6
 * attempts and 0.57 goals a minute of empty net (NHL 0.8 and 0.37). A miss from beyond the red line is an icing, and with the lead that costs a
 * draw in our end against six (`iced`); and he takes the shot only when he likes it (`minIn`: his odds of finding the net past the men
 * in the way). Else he skates it out, moves it or gets it off the glass. In the last `lateS` seconds the draw costs little and he lets it go
 * (`lateIn`, `lateIced`): the NHL's empty net is hit twice as often in the last minute as before it (0.54 and 0.27 goals a minute).
 */
export const EN_SENSE = { on: true, minIn: 0.65, iced: 0.08, lateS: 60, lateIn: 0.33, lateIced: 0.02 }
/**
 * EN_PLAY (Max, 2026-12-27: "whenever there's an empty net, they're like cycling the puck ... if there's an empty net they just shoot it"):
 * holding their zone was worth more to the leaders than the goal, so a man with the whole net open carried it on nine times in ten, power
 * play or not. Every play is now worth its odds of ending in the net: the shot from here, the shot from where he can skate it (`carryK`),
 * the shot of the man he gives it to (`passK`). Under `minIn` nobody has a look and he plays on. A miss from short of centre is an icing: it
 * costs `iced`, or `icedOne` with a one-goal lead (a third of that in the last `lastS` seconds).
 * Between the lines few let it go (`midP`); a man with one of theirs inside `midFt` (`outFt` without a look) sends it deep (`deepP`).
 * In his own end with a man on him (`farPress`) and the lane open he tries the long one now and then (`farP`, `farOne` a goal up); else, with
 * one inside `outFt`, it goes off the glass and down the ice (`outP`), to die short of their goal line (`outX`).
 * Off the puck: the leaders go after a loose one past `sitX` only when they are there `sitS` before anybody (they do not chase their own
 * clear), and the trailing side's defence steps up for it when it is there `stepS` first (it hung back as if it led). Without these the
 * leaders had it back at centre after every second clear, and 0.7 goals a game went into the empty net (NHL 0.4).
 */
export const EN_PLAY = { on: true, minIn: 0.35, carryK: 0.9, passK: 0.88, openFt: 5, iced: 0.12, icedOne: 0.25, lastS: 20, farPress: 0.35, farLane: 0.7, farP: 0.3, farOne: 0.15, farAdv: -85, midP: 0.12, outFt: 20, outP: 0.9, outX: 50, outK: 1.1, outLift: 14, deepP: 0.95, midFt: 12, sitX: -25, sitS: 3, stepS: 0.4 }
/** `them` are behind late in the third with their goalie on the bench (not the pull on a delayed call). */
export function lateEmpty(w: World, us: Side, them: Side): boolean {
  return EN_PLAY.on && them.pulled && !us.pulled && w.left !== undefined && us.sim.goals > them.sim.goals
}
/** The odds of a shot at the empty net from here going in, as he reads them. */
export function emptyLook(opps: readonly Body[], x: number, y: number, a: number, pressure = 0): number {
  const dx = GOAL_X - x * a
  if (dx < 1) return 0
  const wide = (Math.atan2(Math.abs(y), dx) * 180) / Math.PI
  const miss = (1 - enIn(Math.hypot(dx, y))) * (1 + pressure * 0.35)
  return clamp(1 - miss, 0, 1) * laneOpen(opps, x, y, a, 0, EN_SHOT_SPEED) * clamp((85 - wide) / 20, 0, 1)
}
/**
 * EN_LONG (28 December; docs/handoff/attack-decides.md): the long one at an empty net goes in 32% of the time from the shooter's own end in the
 * NHL and 27% from between the lines; ours 11% and 15%. From beyond `fromFt` he has time and puts it on the net `inP` of the time, and it goes
 * up over the men in between: they get `reachK` of the way across to it. Between the lines `midP` of them let it go (it was EN_PLAY.midP).
 */
export const EN_LONG = { on: true, fromFt: 60, inP: 0.5, reachK: 0.75, midP: 0.5 }
/** Odds that a try at an empty net from `d` ft is on the net. */
export function enIn(d: number): number {
  const q = clamp(1.05 - d / 180, 0.3, 0.95)
  return EN_LONG.on && d > EN_LONG.fromFt ? Math.max(q, EN_LONG.inP) : q
}
export function enReach(s1: number, speed: number, L = 0): number {
  return Math.max(0, s1 / Math.max(speed, 1) - EN_LANE.reactS) * EN_LANE.stepFtS * (EN_LONG.on && L > EN_LONG.fromFt ? EN_LONG.reachK : 1)
}
/**
 * EN_LAST (coordinator for Max, 2026-12-28): the last man back at his own empty net drifted through the middle and neither went at the shooter nor
 * stood in his way. The goal-side man who is quickest there gets onto the line from the puck to the net (`leadS` on), and once he is on
 * it (`onFt`) he comes up it at the carrier, `closeFt` at a time, down to `gapFt` (from there the man on the puck plays him as ever).
 * From a carrier past `fromAdv` in the carrier's own attack frame; a pass of theirs is met at the man it goes to, and a loose puck they are
 * nearer to as if they had it (most of these looks come a second after a turnover).
 * Off until the long tries are settled: on, empty-net goals fall from 0.42 to 0.31 a game (NHL 0.39 to 0.41; docs/handoff/attack-decides.md).
 */
export const EN_LAST = { on: false, fromAdv: -30, leadS: 0.35, onFt: 3, closeFt: 14, gapFt: 6, faceFt: 9 }
function lastManBack(w: World, me: Side, out: ThinkOut): void {
  const opp = other(w, me)
  if (!lateEmpty(w, opp, me)) return
  let c: Body | null = w.carrier
  let racer: Body | null = null
  if (c) {
    if (!opp.skaters.includes(c)) return
  } else if (w.passTo) {
    if (!opp.skaters.includes(w.passTo)) return
    c = w.passTo
  } else {
    c = nearestTo(opp.skaters, w.puck.x, w.puck.y).b
    const ours = nearestTo(me.skaters, w.puck.x, w.puck.y)
    if (!c || Math.hypot(c.x - w.puck.x, c.y - w.puck.y) > ours.d) return
    racer = ours.b
  }
  if (c.x * opp.a < EN_LAST.fromAdv) return
  const px = c.x + c.vx * EN_LAST.leadS, py = c.y + c.vy * EN_LAST.leadS
  const nx = opp.a * GOAL_X
  const L = Math.hypot(nx - px, py)
  if (L < 14 || (nx - px) * opp.a < 4) return
  const ux = (nx - px) / L, uy = -py / L
  let best: { b: Body; s: number; d: number; t: number } | null = null
  for (const b of me.skaters) {
    if (b === racer || b.stun > 0 || me.leaving.has(b)) continue
    const s = (b.x - px) * ux + (b.y - py) * uy
    if (s < 2) continue
    const d = Math.abs(-(b.x - px) * uy + (b.y - py) * ux)
    // the spot on the line he is at first: level with him or nearer the net
    let at = clamp(s, EN_LAST.gapFt, L - 6), t = Infinity
    for (const q of [0, 0.3, 0.6, 0.9]) {
      const sq = clamp(s + d * q, EN_LAST.gapFt, L - 6)
      const tq = reachTime(b, px + ux * sq, py + uy * sq)
      if (tq < t) { t = tq; at = sq }
    }
    if (!best || t < best.t) best = { b, s: at, d, t }
  }
  if (!best || Math.hypot(best.b.x - c.x, best.b.y - c.y) < EN_LAST.gapFt) return
  const s = best.d < EN_LAST.onFt ? Math.max(EN_LAST.gapFt, best.s - EN_LAST.closeFt) : best.s
  const tx = px + ux * s, ty = py + uy * s
  out.cmds.set(best.b, {
    tx,
    ty,
    speed: best.b.caps.top,
    arrive: best.d < EN_LAST.onFt ? false : true,
    urgency: 1,
    ...(Math.hypot(tx - best.b.x, ty - best.b.y) < EN_LAST.faceFt ? { faceX: c.x, faceY: c.y } : {})
  })
}
/** The pace the carrier expects of his empty-net attempt (ft/s, a wrister from range: agentSim's release speed). */
export const EN_SHOT_SPEED = 100

/** Chance a body `d` ft off the shot line (between shooter and net) blocks it. */
export function blockChance(o: Body, d: number, slap: boolean, sysK = 1): number {
  const w = d < 2 ? 1 : d < 4 ? 0.5 : d < 6 ? 0.18 : 0
  if (w === 0) return 0
  return clamp(SHOT_BLOCK.base * w * (0.55 + rDef(o.player.ratings.defensive.shotBlocking) * 0.8) * (slap ? 1.1 : 1) * sysK, 0, 0.9)
}

/**
 * SYSTEM_BLOCK (docs/COUNTERS.md, agent balance): the low-event coaches ask their men to pay the price in the lane -
 * the shell's collapse and the trap ("block shots" is in both job descriptions) - so a man of theirs square to a
 * shooter at even strength gets in front of it more often. The kill keeps its own (no factor).
 */
export const SYSTEM_BLOCK = { on: true, collapse: 1.6, trap: 1.5 }

/** The block factor for the defending side's playbook (even strength). */
export function systemBlockK(pb: Playbook, evenStrength: boolean): number {
  if (!SYSTEM_BLOCK.on || !evenStrength) return 1
  return pb.dZone === 'collapse' ? SYSTEM_BLOCK.collapse : pb.forecheck === '1-3-1' ? SYSTEM_BLOCK.trap : 1
}

// ---------------------------------------------------------------------------
// Carrier
// ---------------------------------------------------------------------------

interface Option {
  ev: number
  act: CarrierAction
}

/**
 * The carrier's read. `me` is his side. Returns the chosen action.
 * `oneTimerReady` — he just took a pass in a shooting spot with his stick loaded.
 */
export function decideCarrier(w: World, me: Side, c: Body): CarrierAction {
  const opp = other(w, me)
  const a = me.a
  const opps = opp.skaters
  const m = c.player.ratings.mental
  const adv = c.x * a
  const pressure = pressureOn(c, opps)
  const pressed = realPressure(c, opps)
  const reading = (r01(m.offensiveIQ) + r01(m.vision) + r01(m.composure)) / 3
  const opts: Option[] = []
  /** POINT_OUT: passes to an open point man he has seen. */
  const outs: Option[] = []
  /** WALL_FEED: passes off the half wall to the slot and the back door he has seen. */
  const feeds: Option[] = []
  // STYLE_PRICE.passPick: what each pass looks worth to a man who dares, over what it is worth
  const dared: Array<{ o: Option; d: number }> = []
  const eager = (0.7 + me.tactics.tempo.shotEagerness * 0.6) * (me.powerPlay ? 1.1 : 1)
  const cur = posValue(c.x, c.y, a)
  const sp = speedOf(c)
  // Game flow: the man on him, and how long he has been closed down (FLOW_PLAY)
  let chk: Body | null = null
  let chkD = Infinity
  for (const o of opps) {
    const d = Math.hypot(o.x - c.x, o.y - c.y)
    if (d < chkD) {
      chkD = d
      chk = o
    }
  }
  // (not the power play: it runs its set-up, and its patience under the kill's pressure is the S8 design -
  // with these on, the aggressive kill never got near a carrier and stopped reading as aggressive)
  const flowC = FLOW_PLAY.on && !me.powerPlay
  const closedS = flowC && FLOW_PLAY.closed && w.closedBy === c && w.closedSince >= 0 ? w.t - w.closedSince : 0
  // the tie-up he is about to be in (agentSim's tie-up: both slow, in reach), and his odds of coming out of it with the puck
  let tieOdds = 1
  if (flowC && FLOW_PLAY.closed && chk && chkD < FLOW_PLAY.tieFt && sp < FLOW_PLAY.tieV && speedOf(chk) < FLOW_PLAY.tieV) {
    const atk = r01(c.player.ratings.physical.strength) * 0.5 + r01(c.player.composites.puckControl) * 0.5
    const dfn = r01(chk.player.composites.takeaway) * 0.55 + rDef(chk.player.ratings.defensive.checking) * 0.2 + r01(chk.player.ratings.physical.strength) * 0.25
    tieOdds = clamp(0.5 + (atk - dfn) * 1.5, 0.15, 0.85)
  }
  // DANGER AREAS (owner, 2026-12-05): the slot in front of each net. In his own end, outside his
  // slot, with a forechecker inside `DANGER_PLAY.forecheckFt`, he neither skates it nor passes it
  // into or across his own slot. In their slot he shoots or finds a better look in the zone.
  const dz = FLOW_PLAY.on && FLOW_PLAY.danger
  const ownSlotRule = dz && adv < -BLUE_X && !inSlotFt(c.x, c.y, -a) && chkD < DANGER_PLAY.forecheckFt
  const inTheirSlot = dz && inSlotFt(c.x, c.y, a)
  // W3 S4: the play his system calls (systems.ts): in our zone the breakout
  // this possession runs, in the neutral zone the regroup / stretch.
  const table = me.team.table
  const bo: BreakoutPlan | null = S4_DEV.tilts && table && BREAKOUT_TABLES.has(table) && adv < -BLUE_X ? (me.team.breakout?.plan ?? null) : null
  const outlet = bo ? BREAKOUT_OUTLET[bo] : null
  const stretchTable = S4_DEV.tilts && table === TRANSITION_STRETCH
  const pb = me.playbook
  const entryK = !S4_DEV.tilts ? 1 : pb.entry === 'dump' && !onCounter(w, me) ? SYSTEM_TILT.entryDump : pb.entry === 'carry' ? SYSTEM_TILT.entryCarry : 1
  // W3 S5: the situation tilt (score and time, PP/PK, pressure, zone: carrierTilt.ts)
  const tilt = carrierTilt({ lead: me.sim.goals - opp.sim.goals, progress: w.progress, powerPlay: me.powerPlay, shorthanded: me.shorthanded, pressure, adv }, pb)
  // (TRAP_READ: a carrier coming through the neutral zone into a SET trap - three or more of theirs between him and
  // their blue line, the 1-3-1 or the shell's 1-4 - reads it: the carry is worth less, the chip-in more)
  if (TRAP_READ.on && !me.powerPlay && !me.shorthanded && !opp.pulled && !me.ot && adv > -BLUE_X && adv < BLUE_X &&
    (opp.playbook.forecheck === '1-3-1' || (TRAP_SPRING.shell && opp.playbook.forecheck === '1-4'))) {
    let set = 0
    for (const o of opps) if (o.x * a > adv && o.x * a < BLUE_X + TRAP_READ.behindLineFt) set++
    if (set >= TRAP_READ.setN) {
      tilt.carry /= TRAP_READ.k
      tilt.dump *= TRAP_READ.k
    }
  }
  const counter = onCounter(w, me)
  if (counter) {
    tilt.carry *= PASSIVE_COUNTER.carryK
    tilt.pass *= PASSIVE_COUNTER.passK
    tilt.dump *= PASSIVE_COUNTER.dumpK
    tilt.chip *= PASSIVE_COUNTER.dumpK
  }
  // W3 S5: the rush read. A breakaway: nobody of theirs goal-side of him past
  // the red line. An odd-man rush: more of us in on it than them back, on the
  // way in or just in.
  // (goal-side: nearer their net than he is - by x alone, a man cycling in the
  // corner below their D read as "alone")
  let goalSideN = 0
  for (const o of opps) if (o.x * a > c.x * a) goalSideN++
  const dNetMe = Math.hypot(a * GOAL_X - c.x, c.y)
  let netSideN = 0
  for (const o of opps) if (Math.hypot(a * GOAL_X - o.x, o.y) < dNetMe + 2) netSideN++
  let inOnIt = 1
  for (const b of me.skaters) if (b !== c && b.x * a >= adv - RUSH_PLAY.trailFt && b.x * a > 0) inOnIt++
  // a rush: from the red line to the top of their circles, coming in (not a set play in their zone)
  const live = S5_DEV.rush && !opp.pulled && !me.powerPlay && adv > -10 && adv < GOAL_X - 4 && c.vx * a > 4
  const breakaway = live && netSideN === 0 && goalSideN === 0
  const heldS = w.carrier === c ? w.t - w.carrierSince : 0
  const myRoom = chkD
  // Breakaway: a man with the hands means to take it to the goalie (BREAKAWAY_DEKE) - decided once per possession
  // (a stable draw on it), and only with his chaser far enough behind to make the move.
  let chaseD = Infinity
  for (const o of opps) if (o.x * a < c.x * a) chaseD = Math.min(chaseD, Math.hypot(o.x - c.x, o.y - c.y))
  const dekeMind = BREAKAWAY_DEKE.on && breakaway && chaseD > BREAKAWAY_DEKE.chaseFt && stableDraw(w.possSince, c.player.id as string) < BREAKAWAY_DEKE.share * (0.4 + 1.2 * dekeSkill(c))
  const finishFt = dekeMind ? BREAKAWAY_DEKE.finishFt : RUSH_PLAY.finishFt
  let tempoCost = TEMPO.on && !breakaway && !me.powerPlay && !(w.t - w.possSince < RUSH_WINDOW && adv > 0) ? clamp((heldS - TEMPO.afterS) * TEMPO.k, 0, TEMPO.max) : 0
  // Support (SUPPORT_PLAY): on the wall or behind their net with a mate close, open and down a clear lane
  const onWall = SUPPORT_PLAY.on && !me.powerPlay && !opp.pulled && !breakaway && adv > BLUE_X + 4 && (Math.abs(c.y) > SUPPORT_PLAY.wallY || adv > GOAL_X - 1)
  const supportOf = (r: Body): boolean => {
    if (!onWall || r === c || me.leaving.has(r)) return false
    const d0 = Math.hypot(r.x - c.x, r.y - c.y)
    if (d0 < SUPPORT_PLAY.minFt || d0 > SUPPORT_PLAY.shortFt || r.x * a < BLUE_X + 6) return false
    if (w.fedBy && w.fedBy.b === r && w.t - w.fedBy.t < PROGRESS.backS) return false
    if (nearestTo(opps, r.x, r.y).d <= SUPPORT_PLAY.openFt) return false
    return passCompletion({ x: c.x, y: c.y }, { x: r.x, y: r.y }, 50, c, opps) >= SUPPORT_PLAY.lane
  }
  const supporters = onWall && heldS > SUPPORT_PLAY.afterS * 0.5 ? me.skaters.filter(supportOf) : []
  if (supporters.length > 0) tempoCost += clamp((heldS - SUPPORT_PLAY.afterS) * SUPPORT_PLAY.k, 0, SUPPORT_PLAY.max)
  // Wall press, the carrier's side (WALL_PRESS): pinned on their wall or behind their net with a checker on him, every
  // carry loses `carryK` a second past `afterS` (to `carryMax`) - he moves it (bump, cycle, rim) instead of skating away.
  // A pass on (completion `passComp`+) to a mate in their zone gains `passK` a second the same way (to `passMax`).
  const wallPinned = WALL_PRESS.on && !me.powerPlay && !opp.pulled && !breakaway && adv > BLUE_X + 4 && (Math.abs(c.y) > WALL_PRESS.wallY || adv > GOAL_X - 1) && chkD < WALL_PRESS.pressFt
  if (wallPinned) tempoCost += clamp((heldS - WALL_PRESS.afterS) * WALL_PRESS.carryK, 0, WALL_PRESS.carryMax)
  const wallPassBonus = wallPinned ? clamp((heldS - WALL_PRESS.afterS) * WALL_PRESS.passK, 0, WALL_PRESS.passMax) : 0
  const oddMan = live && !breakaway && adv < GOAL_X - RUSH_PLAY.slotFt && netSideN <= 2 && inOnIt > netSideN && (adv < BLUE_X || w.t - me.entryAt < RUSH_PLAY.window)
  const inCorner = (x: number, y: number): boolean => (x * a > RUSH_PLAY.cornerAdv && Math.abs(y) > RUSH_PLAY.cornerY) || x * a > GOAL_X - 2
  // W3 S8, special teams: the power play moves the puck the way its set-up
  // does (a small tilt to the next role, specialTeams.ts flow), runs the
  // entry this rush drew (the drop, the carry, the dump), and a killer with
  // open ice in front of him (one of theirs goal-side at most) goes.
  const ppSysC = S8_DEV.flow && me.powerPlay && table && PP_TABLES.has(table) ? ppSystemOf(table) : null
  const ppFlow = ppSysC ? (ppSysC.flow[me.roles.get(c) ?? ''] ?? null) : null
  const ppEntryPlan = S8_DEV.entry && me.powerPlay && table && PP_ENTRY_TABLES.has(table) ? (me.team.ppEntry?.plan ?? null) : null
  if (ppEntryPlan === 'dump') {
    tilt.dump *= ST_TILT.dump
    tilt.carry /= ST_TILT.carry
  } else if (ppEntryPlan !== null) {
    tilt.carry *= ST_TILT.carry
    tilt.dump /= ST_TILT.dump
  }
  if (S8_DEV.shRush && me.shorthanded && adv > -BLUE_X && goalSideN <= 1) {
    tilt.carry = Math.max(tilt.carry, ST_TILT.shOpen)
    tilt.shoot = Math.max(tilt.shoot, 1)
  }
  // The GM's role and duty for him (docs/ROLES.md): a sniper looks to shoot, a
  // playmaker to pass, a man told to attack carries it in. Neutral (all 1) for
  // a player whose role was never touched.
  const rs = roleShape(c.player)
  if (rs !== NEUTRAL_SHAPE) {
    tilt.shoot *= rs.shoot
    tilt.pass *= rs.pass
    tilt.seam *= rs.pass
    tilt.carry *= rs.carry
    tilt.deke *= rs.carry
  }

  // Teammates still offside: don't take the puck over the line yet.
  // (A mate gliding at the line counts: he will be over it before the puck.)
  // (EARLY_RUN: one who has just gone a step early he may not have seen)
  const missesEarly = EARLY_RUN.on && stableDraw(w.carrierSince, (c.player.id as string) + ':sees') > EARLY_RUN.see + EARLY_RUN.seeK * r01(m.vision)
  const offsideMate = adv < BLUE_X && me.skaters.some((b) => b !== c && b.x * a + Math.max(0, b.vx * a) * 0.5 > BLUE_X + 0.5 && !(missesEarly && goesEarly(w, a, b, c)))
  // He has to be able to STOP short of the line at his speed (a hockey stop
  // from 22 ft/s takes ~15 ft), so the cap moves back as he comes faster.
  const vIn = Math.max(0, c.vx * a)
  const capX = BLUE_X - 5 - (vIn * vIn) / (2 * c.caps.brake * 0.5)
  const lineCap = (x: number): number => (offsideMate && x * a > capX ? a * capX : x)

  // --- Empty net: fire it from anywhere with a lane (mind the icing). ---
  // W3 S9b: read on the shot model's own scale (shotValue): the goal is worth
  // VAL.shoot, the lane is read with the odds the sim blocks it by (laneOpen),
  // and a shot that does not go in - blocked, or wide (from our half an icing:
  // the draw in our end against six) - hands them the puck where it ends up,
  // their possession in our end. Before, a flat 0.5 x on-target with a 4 ft
  // lane check and a 0.02 icing charge outbid every other option from any
  // range: the leader fired at the empty net ~3.8 times a pulled minute
  // (NHL ~0.8), half of it into bodies, ~1 empty-net goal a pull (NHL ~0.36).
  if (opp.pulled && adv > -60 && adv < GOAL_X - 1 && w.puck.x * a < GOAL_X - 1) {
    const nx0 = a * GOAL_X
    const dist = Math.hypot(nx0 - c.x, c.y)
    const lane = laneOpen(opps, c.x, c.y, a, 0, EN_SHOT_SPEED)
    const onTarget = clamp(1.05 - dist / 180, 0.3, 0.95)
    const pIn = onTarget * lane
    // where the failed attempt leaves them the puck: off a block where he
    // stands; wide from our half it is iced back to our end
    const iced = adv < 0 && !me.shorthanded
    const lost = (1 - lane) * posValue(c.x, c.y, -a, VAL.ozRisk) + lane * (1 - onTarget) * (iced ? posValue(-a * (GOAL_X - 20), 0, -a, VAL.ozRisk) : posValue(nx0, 0, -a, VAL.ozRisk))
    const late = w.left !== undefined && w.left <= EN_SENSE.lateS
    if (!EN_SENSE.on || pIn >= (late ? EN_SENSE.lateIn : EN_SENSE.minIn)) opts.push({ ev: pIn * VAL.shoot - lost - (EN_SENSE.on && iced ? (1 - pIn) * (late ? EN_SENSE.lateIced : EN_SENSE.iced) : 0), act: { kind: 'shoot' } })
  }

  const danger = DANGER.on && adv > BLUE_X && adv < GOAL_X - 1 && !opp.pulled && !breakaway
  const xgHere = danger ? xgAt(c.x, c.y, a) : 0
  const dangNow = danger ? dangerAt(opps, c.x, c.y, a) : 0
  /** DANGER: 0..1, how much this is the moment: in a dangerous spot with a lane, and it gets no better along his stride. */
  let moment = 0
  const netAng = Math.abs(Math.atan2(c.y, Math.max(GOAL_X - adv, 0.1)))
  if (danger && xgHere >= DANGER.minXg && netAng < DANGER.maxAng && Math.hypot(a * GOAL_X - c.x, c.y) < DANGER.ft && laneOpen(opps, c.x, c.y, a) >= DANGER.lane) {
    let ahead = 0
    for (const t of [0.3, 0.6, 1]) ahead = Math.max(ahead, dangerAt(opps, c.x + c.vx * t, c.y + c.vy * t, a, t))
    moment = ahead < dangNow * DANGER.fallK ? 1 : clamp(1 - (ahead / Math.max(dangNow, 1e-6) - DANGER.fallK) * 2, 0, 1)
  }

  // --- Shoot ---
  // (the puck on his blade, not his body, has to be in front of the line: the sim takes no shot from behind it, and a man
  // reaching past the post with it chose a shot that never left, every half second, stood in the crease - VT16 camping)
  if (adv > BLUE_X && adv < GOAL_X - 1 && w.puck.x * a < GOAL_X - 1 && !opp.pulled) {
    // (the power play's patience: the weight follows the quality of the chance)
    const patience = me.powerPlay && S5_DEV.tilt ? clamp(xgAt(c.x, c.y, a) / PP_PATIENCE.xgRef, PP_PATIENCE.lo, PP_PATIENCE.hi) : 1
    const ppLead = me.powerPlay && S8_DEV.pp ? windupFloor(Math.hypot(a * GOAL_X - c.x, c.y)) : 0
    // W3 S8: the power play does not shoot into the kill's shins - with no
    // lane he moves it (the set-up) and shoots when one opens.
    // (a breakaway he means to deke is not shot from out at the finish range: he skates in to make the move)
    if (!(dekeMind && Math.hypot(a * GOAL_X - c.x, c.y) > BREAKAWAY_DEKE.finishFt))
    if (!(ppLead > 0 && Math.hypot(a * GOAL_X - c.x, c.y) > PP_LANE.minFt && laneOpen(opps, c.x, c.y, a, ppLead) < PP_LANE.min))
    opts.push({ ev: tilted(shotValue(me, opps, c, c.x, c.y, eager, true, opp.goalie, ppLead) * (breakaway ? RUSH_PLAY.finishK : 1), tilt.shoot * patience), act: { kind: 'shoot' } })
  }

  // --- Carry (8 headings) ---
  {
    // (W3 S5: on a rush he goes at the net from the red line on, not up his own lane into the corner)
    const toNet = adv > BLUE_X || breakaway || oddMan
    // (alone, he cuts to the middle: his line is at the slot, not the post he is wide of)
    const aimX = breakaway && adv < GOAL_X - RUSH_PLAY.slotFt ? a * (GOAL_X - RUSH_PLAY.slotFt) : a * GOAL_X
    const aimY = breakaway ? clamp(c.y * 0.25, -6, 6) : 0
    const baseAng = toNet ? Math.atan2(aimY - c.y, aimX - c.x) : Math.atan2(0, a)
    const angs = breakaway ? [0, 0.3, -0.3, 0.6, -0.6] : [0, 0.5, -0.5, 1.05, -1.05, 1.7, -1.7, Math.PI]
    const netK = breakaway ? RUSH_PLAY.netK : oddMan ? RUSH_PLAY.oddNetK : 0
    const look = clamp(sp * 0.9 + 8, 10, 22)
    const puckSkill = r01(c.player.composites.puckControl)
    // In close (within 30 ft of their net) there is no dawdling: he keeps his
    // feet moving, and once he has had it there for INCLOSE.deadline seconds he
    // must shoot, deke, pass — or curl back out high with speed (the cycle),
    // never a slow circle in front of the goalie.
    const dNetC = Math.hypot(a * GOAL_X - c.x, c.y)
    const inClose = dNetC < INCLOSE.radius && !opp.pulled
    const heldClose = inClose && w.nearBy === c && w.nearSince >= 0 ? w.t - w.nearSince : 0
    const mustAct = heldClose > INCLOSE.deadline
    // OPEN_ICE: nobody of theirs in front of him - the break is on, he skates it
    const openUp = OPEN_ICE.on && !inClose && adv < OPEN_ICE.toAdv && !opps.some((o) => {
      const gx = adv < BLUE_X ? a : a * GOAL_X - c.x, gy = adv < BLUE_X ? 0 : -c.y
      const rx = o.x - c.x, ry = o.y - c.y, rl = Math.hypot(rx, ry)
      return rl < OPEN_ICE.ft && rx * gx + ry * gy > OPEN_ICE.cos * rl * Math.hypot(gx, gy)
    })
    // Game flow: protecting it is skating away from the MAN ON HIM with the
    // body between - straight away from him with room, along the wall (either
    // way) when the wall is in the way. It was "away from their net": in a
    // corner that is into the boards, and he stood there. Each way out is read
    // like any carry (who reaches it first), so he does not escape one checker
    // into the next, and the way back up the wall beats the way behind the net
    // when both are open.
    const heads: { ang: number; protect: boolean }[] = []
    for (const da of angs) {
      if (da !== Math.PI) heads.push({ ang: baseAng + da, protect: false })
      else if (flowC && FLOW_PLAY.escape && chk && chkD < 16) {
        const ex = (c.x - chk.x) / Math.max(chkD, 0.1)
        const ey = (c.y - chk.y) / Math.max(chkD, 0.1)
        const pr = boardsClamp(c.x + ex * look, c.y + ey * look, 3)
        if (!pr.hit) heads.push({ ang: Math.atan2(ey, ex), protect: true })
        else {
          // (never the way that takes him back past the man: with the checker to one side only the other way is out)
          const ways: { ang: number; away: number; up: number; going: boolean }[] = []
          for (const sg of [1, -1]) {
            const tx = -pr.ny * sg
            const ty = pr.nx * sg
            if (tx * ex + ty * ey >= -0.2) ways.push({ ang: Math.atan2(ty, tx), away: tx * ex + ty * ey, up: tx * a, going: c.vx * tx + c.vy * ty > 1 })
          }
          // (the way he is already going comes first: with the man square to him the more-away way
          // changed as he moved, and he rocked back and forth on the wall with nobody within 8 ft)
          // (from a standstill, or with the man still a stride or two off, he picks ONE way - the one more away from the man, else up ice - and
          // goes: offered both, he took one this look and the other the next and never left)
          if (ways.length === 2 && (sp <= 1.5 || chkD >= FLOW_PLAY.closedFt)) ways.sort((p, q) => (p.going !== q.going ? (p.going ? -1 : 1) : Math.abs(q.away - p.away) > 0.1 ? q.away - p.away : q.up - p.up)).length = 1
          for (const wy of ways) heads.push({ ang: wy.ang, protect: true })
        }
      } else heads.push({ ang: baseAng + da, protect: true })
    }
    for (const hd of heads) {
      const ang = hd.ang
      let qx = c.x + Math.cos(ang) * look
      let qy = c.y + Math.sin(ang) * look
      const h = boardsClamp(qx, qy, 3)
      qx = lineCap(h.x)
      qy = h.y
      // Game flow: held up at their line by a mate still offside, he does not
      // stand at the boards waiting - he drags it along the line toward the
      // middle with his feet moving until they have tagged up.
      // ... and getting away from a checker in their zone he holds the line: the way out is never
      // back over their blue line with his own men inside (flow.measure, seed 5069 P3: a point man
      // backed out over it and came straight back in on top of three mates who never tagged up)
      // (danger areas: any carry - nobody skates the zone away, change or no change; and by the PUCK,
      // `holdFt` inside: a man who had just carried it over walked the line with the puck on the
      // paint while a mate came in - legal by the sim's line, an offside to the eye and to the
      // stream's judge: seeds 5000 P3, 5090 P2, 5092 P1)
      if ((hd.protect || dz) && FLOW_PLAY.on && FLOW_PLAY.escape && (adv > BLUE_X || w.puck.x * a > BLUE_X) && qx * a < BLUE_X + BACK_SENSE.holdFt) qx = a * (BLUE_X + BACK_SENSE.holdFt)
      const heldUp = FLOW_PLAY.on && FLOW_PLAY.lineDrag && offsideMate && h.x * a > capX
      if (heldUp) {
        const dir = Math.abs(c.y) > 6 ? -Math.sign(c.y) : chk && chk.y > c.y ? -1 : 1
        const hh = boardsClamp(a * capX, c.y + dir * look, 3)
        qx = a * capX
        qy = hh.y
      }
      if (qx * a > GOAL_X - 2 && Math.abs(qy) < 6) qx = a * (GOAL_X - 4)
      // A heading the boards or the line cut to nothing is no carry at all
      // (it would be a man standing on the wall with the puck).
      if (Math.hypot(qx - c.x, qy - c.y) < VAL.minCarry) continue
      // Danger areas: in his own end he does not skate it into his own slot with a forechecker about
      if (ownSlotRule && inSlotFt(qx, qy, -a)) continue
      const far = Math.hypot(qx - c.x, qy - c.y)
      const round = CARRY_TURN.on && sp > 0.5 ? (CARRY_TURN.k * sp * (1 - ((qx - c.x) * c.vx + (qy - c.y) * c.vy) / (far * sp))) / c.caps.brake : 0
      const tc = far / Math.max(sp * 0.5 + c.caps.top * 0.45, 10) + round
      const ret = retention(c, { x: qx, y: qy }, tc, opps)
      const protect = hd.protect
      const qClose = Math.hypot(a * GOAL_X - qx, qy) < INCLOSE.radius
      const qCorner = inCorner(qx, qy)
      // Past the in-tight cap he shoots, passes or WALKS OUT: away from the
      // net by a stride, never behind the goal line (W3 S5: it used to be any
      // spot 30 ft out, and from below the dots that was the far corner).
      const dq = Math.hypot(a * GOAL_X - qx, qy)
      if (mustAct && (S5_DEV.walkOut ? protect || (qClose && dq < dNetC + IN_TIGHT.walkOutFt) || qx * a > GOAL_X - 2 || (qCorner && dq < dNetC + IN_TIGHT.walkOutFt) : protect || qClose)) continue
      // A breakaway is not taken to the corner, and inside the finish range he
      // shoots or makes his move on the goalie rather than skating on (W3 S5).
      if (breakaway && (qCorner || dNetC < finishFt)) continue
      // ... and he never drifts wider on one: every stride is toward the middle
      if (breakaway && Math.abs(c.y) > 8 && Math.abs(qy) > Math.abs(c.y) + 1) continue
      let retEff = protect ? clamp(ret + 0.25 * puckSkill, 0, 0.97) : ret
      // Skating the puck into the crease is skating it into the goalie: he
      // pokes it or smothers it. In close you deke him or you shoot.
      if (!opp.pulled && Math.hypot(a * GOAL_X - qx, qy) < 9) retEff *= DEKE.creaseRet
      // Game flow: closed down and slow he is not skating anywhere - the carry is the tie-up, at its odds
      if (tieOdds < retEff) retEff = tieOdds
      // (on a rush the chance waiting at the end of the carry is part of its
      // value - read at the finishing range, so it rewards the lane to the
      // middle, not skating the puck into the goalie)
      let rushV = 0
      if (netK > 0 && !qCorner) {
        const k = dq < RUSH_PLAY.finishFt ? RUSH_PLAY.finishFt / Math.max(dq, 0.5) : 1
        rushV = netK * xgAt(a * GOAL_X - (a * GOAL_X - qx) * k, qy * k, a) * VAL.shoot * (breakaway ? RUSH_PLAY.finishK : 1)
      }
      const v = posValue(qx, qy, a) + rushV
      // DANGER: what this heading does to his chance (read where he will be, the bodies moved on as far)
      let dangV = 0
      if (danger && !protect) {
        const dq1 = dangerAt(opps, qx, qy, a, Math.min(tc, 0.8))
        dangV = dq1 > dangNow ? DANGER.pathK * (dq1 - dangNow) * retEff : xgHere >= DANGER.minXg ? -DANGER.leaveK * (dangNow - dq1) : 0
      }
      const cost = posValue(qx, qy, -a, VAL.ozRisk)
      // Holding it in close costs a little more every moment (the box closes).
      let ev = retEff * v - (1 - retEff) * cost * 0.9 * tilt.risk - (inClose && qClose ? INCLOSE.holdCost * heldClose : 0)
      ev = tilted(ev, protect ? tilt.protect : tilt.carry) - (oddMan && qCorner ? RUSH_PLAY.cornerCost : 0)
      const paceSet = PASSIVE_PLAY.paceNeutral + (me.tactics.tempo.pace - PASSIVE_PLAY.paceNeutral) * PASSIVE_PLAY.paceK
      const paceK = PASSIVE_PLAY.paceFree && (counter || pressure >= PASSIVE_PLAY.paceFreeP || adv < -BLUE_X) ? Math.max(paceSet, PASSIVE_PLAY.paceNeutral) : paceSet
      const urg = paceK * 0.4 + (adv < BLUE_X ? 0.55 : 0.35) + (pressure > 0.5 ? 0.2 : 0) + (inClose ? 0.3 : 0)
      // Momentum: a man skating with it keeps going the way he is going
      // (a new heading every look is a man who never gets up to speed).
      let keep = sp > 4 ? VAL.carryKeep * Math.max(0, ((qx - c.x) * c.vx + (qy - c.y) * c.vy) / (Math.hypot(qx - c.x, qy - c.y) * sp + 1e-6)) : 0
      // (game flow: getting away along the wall he picks a way and goes - not one way this look and the other the next)
      if (protect && FLOW_PLAY.on && FLOW_PLAY.escape && sp > 1 && sp <= 4) keep = VAL.carryKeep * 2 * Math.max(0, ((qx - c.x) * c.vx + (qy - c.y) * c.vy) / (Math.hypot(qx - c.x, qy - c.y) * sp + 1e-6))
      // (game flow: from a standstill he sticks with the way he just chose. With nobody on him a
      // slow carrier on the wall took a new heading every look - back, up the wall, back - and
      // never got going: "standing on the puck with nobody near", 5 times a game.)
      if (FLOW_PLAY.on && FLOW_PLAY.commit && sp <= 4 && w.carryDir && w.carryDir.by === c && w.t - w.carryDir.t < 1) {
        const dl = Math.hypot(qx - c.x, qy - c.y) + 1e-6
        keep = Math.max(keep, VAL.carryKeep * DANGER_PLAY.commitK * Math.max(0, ((qx - c.x) * w.carryDir.dx + (qy - c.y) * w.carryDir.dy) / dl))
      }
      // the wheel: the D skates it round the net and up out of our end
      const wheel = bo === 'wheel' && c.player.position === 'D' && (qx - c.x) * a > 3 ? SYSTEM_TILT.wheelCarry : 0
      opts.push({
        ev: ev + dangV + keep + wheel + (protect ? -0.002 : 0) - tempoCost,
        act: {
          kind: 'carry',
          protect,
          cmd: {
            tx: qx,
            ty: qy,
            // Protecting is skating AWAY with the body between, not standing on it.
            // (SPRINT, Match logic 3: on a breakaway he goes flat out - the chasers sprint now, and at three quarters
            // of his speed he was caught and pushed wide: S5's net-attack share fell to 0.84, corner 0.25)
            speed: protect ? c.caps.top * INCLOSE.protectSpeed : breakaway && SPRINT_CARRY.breakaway ? c.caps.top : openUp && (qx - c.x) * a > OPEN_ICE.upCos * far && !(offsideMate && qx * a >= capX - 1) ? c.caps.top * OPEN_ICE.speedK : c.caps.top * clamp(0.55 + urg * 0.4, inClose ? INCLOSE.minSpeed : 0.55, 0.95),
            // Holding up at the line for a mate to tag up: stop short of it.
            arrive: offsideMate && qx * a >= capX - 1 && !heldUp,
            urgency: inClose || (breakaway && SPRINT_CARRY.breakaway) || (openUp && !protect && (qx - c.x) * a > OPEN_ICE.upCos * far && !(offsideMate && qx * a >= capX - 1)) ? 1 : clamp(urg, 0.3, 1),
            // (Protecting = skating away from the pressure with the body between:
            // he faces where he is going, never backpedals with the puck.)
          }
        }
      })
    }
  }

  // --- Deke: a 1-on-1 move on the man in his path, or on the goalie. ---
  if (adv > -BLUE_X && !offsideMate && !opp.pulled) {
    const inZone = adv > BLUE_X
    const toX = inZone ? a * GOAL_X - c.x : a
    const toY = inZone ? -c.y : 0
    const toL = Math.max(Math.hypot(toX, toY), 0.1)
    let man: Body | null = null
    let md = Infinity
    for (const o of opps) {
      const dx = o.x - c.x
      const dy = o.y - c.y
      const d = Math.hypot(dx, dy)
      if (d > 13 || d < 2 || dx * a < 1) continue
      // In his lane: the man is between him and where he is going.
      if ((dx * toX + dy * toY) / (d * toL) < 0.6) continue
      if (d < md) {
        md = d
        man = o
      }
    }
    // (not the power play's set-up: it moves the puck, and its killers are read by how near they get - S8)
    // (deke.ts: is he open to it just now? What the carrier sees sets the wish, how open he really is the odds)
    const op = man && OPEN_DEKE.on ? openingOf(man, c, w.t) : null
    let seen = 0
    let real = 0
    if (man && op) {
      const m = man.player.ratings.mental
      const cm = c.player.ratings.mental
      const sees = 0.5 * r01(cm.offensiveIQ) + 0.5 * r01(cm.vision)
      const covered = !aloneBehind(man, opps, a)
      real = op.open * (1 - OPEN_DEKE.wiseK * (0.5 * rDef(m.positioning) + 0.5 * r01(m.defensiveIQ)))
      seen = stableDraw(w.carrierSince, (c.player.id as string) + ':open') < OPEN_DEKE.see0 + OPEN_DEKE.seeK * sees ? (real + (op.open - real) * (1 - sees)) * (covered ? OPEN_DEKE.coverK : 1) : 0
    }
    const oddsAt = (m: Body, o: number): number => (op ? dekeChance(c, m, false, OPEN_DEKE.openOdds * o - OPEN_DEKE.setOdds, 1 - OPEN_DEKE.evenK * o) : dekeChance(c, m, false))
    const pSeen = man ? oddsAt(man, seen) : 0
    const tries = !(FLOW_PLAY.on && FLOW_PLAY.dekes) ? true
      : me.powerPlay && adv > BLUE_X ? false
        : !op ? pSeen >= DEKE_PLAY.minP
          : seen > OPEN_DEKE.seenAt ? pSeen >= OPEN_DEKE.minP
            : dekeSkill(c) > OPEN_DEKE.setFrom && pSeen >= OPEN_DEKE.setP && stableDraw(w.carrierSince, (c.player.id as string) + ':set') < OPEN_DEKE.setShare
    if (man && sp > 8 && !(op && reachIn(man, c) > OPEN_DEKE.soonS) && tries) {
      const p = op ? oddsAt(man, real) : pSeen
      // Beat him and the ice behind him is his; lose it and they have it here.
      const side = c.y >= man.y ? 1 : -1
      const bx = clamp(man.x + a * 12, -GOAL_X + 2, GOAL_X - 4)
      const by = clamp(man.y + side * 7, -38, 38)
      // Players trust their hands: the READ of a move is braver than its odds
      // (more so for the ones with the hands), so dekes get tried and fail too.
      const pb = clamp(pSeen + DEKE.belief * (0.5 + dekeSkill(c)), 0, 0.97)
      // Dekes as real plays (owner, 2026-12-05: "players should have a chance to deke past a
      // defender"): beating him is worth more than the 12 ft of ice behind him - he is PAST a man,
      // with speed. That is worth `pastV` of a zone possession to a man with the hands for it
      // (a grinder reads little in it and chips it in); the read was the territory alone, and a
      // carry round him was always worth as much, so nobody tried one (flow.measure: ~1 a game).
      // (on the way in - the neutral zone, their line: in the zone the ice behind him is read already)
      const past = FLOW_PLAY.on && FLOW_PLAY.dekes && !me.powerPlay && adv < BLUE_X + DEKE_PLAY.entryFt ? pb * DEKE_PLAY.pastV * VAL.oz * clamp(dekeSkill(c) * 2 - DEKE_PLAY.handsMin, 0, 1.4) : 0
      const ev = tilted((pb * posValue(bx, by, a) + past - (1 - pb) * posValue(c.x, c.y, -a, VAL.ozRisk) * 0.9 * tilt.risk) * DEKE.valueS, tilt.deke)
      // The move fits the space: wide around a man who is inside him with
      // room on the outside; a toe drag on a man in stick reach; otherwise a
      // shoulder fake or the forehand-backhand.
      const roomOut = distToBoards(c.x, c.y) > 9
      const { move, dir } = moveOnMan(c, man, seen > OPEN_DEKE.seenAt ? op : null, md < 6, roomOut, () => w.rng.next())
      // (PERSONA: a man with the hands looks for the 1-on-1 - the move is worth more to him the better his hands)
      const star = PERSONA.on ? clamp((dekeSkill(c) - PERSONA.starFrom) / (1 - PERSONA.starFrom), 0, 1) : 0
      opts.push({ ev: ev + PERSONA.dekeBonus * star + OPEN_DEKE.wish * (c.player.position === 'D' ? OPEN_DEKE.dK : 1) * seen * (OPEN_DEKE.wishAll + (1 - OPEN_DEKE.wishAll) * clamp(dekeSkill(c) * 2 - DEKE_PLAY.handsMin, 0, 1.4)), act: { kind: 'deke', on: man, goalie: false, move, p, dir, ...(op && seen > OPEN_DEKE.seenAt && op.open >= EXPOSED.at ? { open: op.why ?? undefined } : {}) } })
    }
    // The goalie: in close with nobody on him, or alone on a breakaway.
    const g = opp.goalie
    const dNet = Math.hypot(a * GOAL_X - c.x, c.y)
    let nearAny = Infinity
    for (const o of opps) nearAny = Math.min(nearAny, Math.hypot(o.x - c.x, o.y - c.y))
    // (W3 S5: alone with a chaser behind him - nobody goal-side - the move is still on)
    if (inZone && dNet < 22 && dNet > 7 && Math.abs(c.y) < 20 && GOAL_X - c.x * a > DEKE.outFt && (nearAny > DEKE.goalieRoom || breakaway)) {
      const p = dekeChance(c, g, true)
      // A goalie who bit is out of his net: the finish is from the doorstep.
      const xgIn = xgAt(a * (GOAL_X - 7), c.y >= 0 ? -3 : 3, a)
      const pb = clamp(p + DEKE.belief * (0.5 + dekeSkill(c)), 0, 0.97)
      const ev = tilted((pb * xgIn * DEKE.beatG * VAL.shoot * (breakaway ? RUSH_PLAY.finishK : 1) + (1 - pb) * 0.15 * VAL.oz) * DEKE.valueG * (breakaway ? RUSH_PLAY.dekeK : 1), tilt.deke) * (dekeMind ? BREAKAWAY_DEKE.k : 1)
      opts.push({ ev, act: { kind: 'deke', on: g, goalie: true, ...moveOnGoalie(c, () => w.rng.next()), p } })
    }
  }

  // --- Pass ---
  {
    // A regroup (back to the D, D-to-D) is allowed anywhere short of their
    // blue line — when it is not the rush.
    const backOkBase = adv <= VAL.regroupMaxX
    // (line changes: nobody passes to a man on his way to the bench, or to one coming over the boards)
    const mates = me.skaters.filter((b) => b !== c && !(PASS_PLAY.on && b.stun > 0) && !(dz && (me.leaving.has(b) || (me.leaving.size > 0 && b.y > DANGER_PLAY.benchY - DANGER_PLAY.benchFt && Math.abs(Math.abs(b.x) - DANGER_PLAY.benchX) < DANGER_PLAY.benchFt))))
    // W3 S5: what the puck is worth on HIS stick (the bar a pass has to clear) and how open he is
    const curV = adv > BLUE_X && adv < GOAL_X - 1 && !opp.pulled ? Math.max(cur, shotValue(me, opps, c, c.x, c.y, eager, false, opp.goalie) * VAL.passShot) : cur
    const myOpen = nearestTo(opps, c.x, c.y).d
    const infos = mates.map((r) => {
      const d0 = Math.hypot(r.x - c.x, r.y - c.y)
      const speed = clamp(38 + d0 * 0.6 + r01(c.player.ratings.technical.passing) * 10, 40, 88)
      const tf = d0 / speed
      const R = {
        x: clamp(r.x + r.vx * tf, -97, 97),
        y: clamp(r.y + r.vy * tf, -40, 40)
      }
      // Judged from the PUCK (on the blade, a stride ahead) and with a 10°
      // margin under the 110° line, so a "lateral" feed never reads as a back
      // pass on the scoresheet.
      const back = isBackFt(w.puck.x, w.puck.y, R.x, R.y, a, 0.176)
      const open = nearestTo(opps, R.x, R.y).d
      return { r, speed, R, back, open, d0 }
    })
    const hasForward = infos.some((f) => !f.back && f.open > 6)
    // Transition: we won it < 8 s ago and haven't set up in their zone yet —
    // the play goes forward (a back pass is only the pressured bail-out).
    // (Same test as the scorecard: won outside their zone, already moved ≥ 15
    // ft up ice — a D-to-D right after a retrieval is still allowed.)
    const transition = w.t - w.possSince < 8 && w.possStartAdv < BLUE_X && adv > w.possStartAdv + 12 && adv < VAL.transMaxX
    // In alone / numbers: nobody (or fewer of them) goal-side of the carrier.
    const alone = goalSideN === 0 && adv > -BLUE_X
    // Settled in their zone (not a rush), low-to-high to an open point man is
    // a real play (the scorecard's OZ back-pass band is 12–40%); on the rush
    // and in transition it is only the pressured bail-out.
    const settledOz = adv > BLUE_X && !transition
    // Past the red line on the rush there is no bail-out back pass at all:
    // a pressured carrier protects it, chips it in or takes the hit.
    const backOk = (backOkBase && !transition) || settledOz || (pressed && !hasForward && !alone && !(transition && adv > VAL.rushNoBackX))
    // Game flow, hockey sense (owner: "it passes backwards giving up useful
    // space in the zone for no reason"). Past our blue line a pass that gives
    // up ground is a play only when it IS one: the bail-out under real
    // pressure, D to D, the drop, or low-to-high to a point man with a lane to
    // shoot through. Otherwise, with a man ahead of or level with him open down
    // a clear lane, or open ice in front of him, he does not hand the ground
    // back (posValue is flat across their zone and an open point man reads as
    // the best stick on the ice, so the EV alone sent it back ~26 times a game).
    let aheadOpen = false
    // (danger areas: a mate open in their slot with a lane to him - then nothing goes back)
    let slotOpen = false
    if (dz && adv > BLUE_X) {
      for (const g of infos) {
        if (g.d0 < 7 || g.open <= DANGER_PLAY.openFt || !inSlotFt(g.R.x, g.R.y, a)) continue
        if (passCompletion({ x: c.x, y: c.y }, g.R, g.speed, c, opps) < DANGER_PLAY.lane) continue
        slotOpen = true
        break
      }
    }
    if (FLOW_PLAY.on && FLOW_PLAY.backSense && adv > -BLUE_X && !me.powerPlay) {
      for (const g of infos) {
        if (g.d0 < 7 || g.d0 > 70 || g.open <= BACK_SENSE.openFt) continue
        // (a man ahead of or level with him - or open in the slot, wherever the carrier is)
        if ((g.r.x - c.x) * a < -3 && !(FLOW_PLAY.danger && inSlotFt(g.R.x, g.R.y, a))) continue
        if (adv < BLUE_X - 0.5 && g.R.x * a > BLUE_X) continue
        if (passCompletion({ x: c.x, y: c.y }, g.R, g.speed, c, opps) < BACK_SENSE.lane) continue
        aheadOpen = true
        break
      }
      if (!aheadOpen && !pressed && myOpen > BACK_SENSE.iceFt && (adv < BLUE_X || adv < 60)) {
        let ahead = Infinity
        for (const o of opps) if ((o.x - c.x) * a > 0 && Math.abs(o.y - c.y) < 12) ahead = Math.min(ahead, (o.x - c.x) * a)
        if (ahead > 25) aheadOpen = true
      }
    }
    // POINT_OUT: the open point man, if he is the kind who sees him
    const seesPoint = POINT_OUT.on && adv > POINT_OUT.lowAdv && !slotArea(c.x, c.y, a) && !opp.pulled && !breakaway && chkD < POINT_OUT.pressFt &&
      stableDraw(w.carrierSince, (c.player.id as string) + ':point') < POINT_OUT.seeBase + POINT_OUT.seeK * (r01(m.vision) + r01(m.composure)) * 0.5
    const keepsHigh = HIGH_KEEP.on && !opp.pulled && !me.powerPlay && adv > HIGH_KEEP.minAdv && adv < 75 && Math.abs(c.y) < HIGH_KEEP.midFt && chkD > HIGH_KEEP.openFt && w.t - w.carrierSince < HIGH_KEEP.holdS
    const pointOut = (f: (typeof infos)[number]): boolean =>
      seesPoint && f.R.x * a > BLUE_X + BACK_SENSE.lineInFt && f.R.x * a < POINT_OUT.pointAdv && f.open > POINT_OUT.openFt && passCompletion({ x: c.x, y: c.y }, f.R, f.speed, c, opps) >= POINT_OUT.comp
    // WALL_FEED: the man in the slot or at the far post, if he sees him
    const halfWall = WALL_FEED.on && (WALL_FEED.pp || !me.powerPlay) && !opp.pulled && !breakaway && adv > WALL_FEED.x0 && adv < WALL_FEED.x1 && Math.abs(c.y) > WALL_FEED.wallY
    const wallFeed = (f: (typeof infos)[number], comp: number): boolean => {
      const x = f.R.x * a
      const door = x > WALL_FEED.doorX && x < GOAL_X - 1 && Math.abs(f.R.y) < WALL_FEED.doorY && f.R.y * c.y < 0
      if (!door && !slotArea(f.R.x, f.R.y, a)) return false
      // how far he is from the nearest of them when he can shoot, not now: they move while the puck does, and a man still far from the spot is no feed
      const tf = f.d0 / f.speed
      if (Math.hypot(f.R.x - f.r.x, f.R.y - f.r.y) > WALL_FEED.leadFt) return false
      const T = tf + WALL_FEED.shotS
      const step = 0.5 * WALL_FEED.acc * Math.max(0, T - WALL_FEED.reactS) ** 2
      let room = f.open
      for (const q of opps) room = Math.min(room, Math.hypot(q.x + q.vx * T - f.R.x, q.y + q.vy * T - f.R.y) - step)
      if (room < (door ? WALL_FEED.doorFt : WALL_FEED.openFt) || comp < (door ? WALL_FEED.doorComp : WALL_FEED.comp)) return false
      return stableDraw(w.carrierSince, (c.player.id as string) + (f.r.player.id as string) + ':feed') < (WALL_FEED.seeBase + WALL_FEED.seeK * (r01(m.vision) + r01(m.offensiveIQ)) * 0.5) * tilt.seam
    }
    // ENTRY_PASS: a man onside now who hits their line in stride as the puck gets there, as the passer reads it
    const entryPass = (f: (typeof infos)[number]): boolean => {
      const x = f.r.x * a, X = f.R.x * a
      if (!ENTRY_PASS.on || x > BLUE_X || X > BLUE_X + ENTRY_PASS.maxIn || f.r.vx * a < ENTRY_PASS.v || f.open < ENTRY_PASS.openFt) return false
      const over = x + f.r.vx * a * (f.d0 / f.speed) * ((BLUE_X - adv) / Math.max(X - adv, 1)) - BLUE_X
      const off = ENTRY_PASS.err * (1 - ENTRY_PASS.readK * r01(m.vision)) * stableDraw(w.carrierSince, (c.player.id as string) + (f.r.player.id as string) + ':entry')
      return over < off
    }
    for (const f of infos) {
      // (W3 S8: the drop pass is a pass back by design)
      const dropTo = ppEntryPlan === 'drop' && me.roles.get(f.r) === 'PPE_DROP' && adv > -BLUE_X - 10 && adv < BLUE_X - 4
      if (f.back && !backOk && !dropTo) continue
      // (a pass that hands ground back and is no set play: not with a play in front of him, and never for the open man's bonus)
      let givesGround = false
      if (FLOW_PLAY.on && FLOW_PLAY.backSense && !me.powerPlay && !dropTo && adv > -BLUE_X && (c.x - f.R.x) * a >= BACK_SENSE.backFt) {
        const dToD = c.player.position === 'D' && f.r.player.position === 'D'
        const lowToHigh = pointOut(f) || (adv > BACK_SENSE.lowAdv && f.R.x * a < BACK_SENSE.pointAdv && f.R.x * a > BLUE_X && f.open > BACK_SENSE.pointOpenFt && laneOpen(opps, f.R.x, f.R.y, a) >= BACK_SENSE.pointLane)
        if (slotOpen) continue
        if (!dToD && !lowToHigh) {
          // (with a man open in front of him - or, closed down on the wall, the rim - that is the play)
          if (aheadOpen || (FLOW_PLAY.rim && closedS > FLOW_PLAY.actS && adv > BLUE_X + 4 && distToBoards(c.x, c.y) < FLOW_PLAY.rimWallFt)) continue
          givesGround = true
        }
      }
      // On a breakaway only a clearly forward pass (the 2-on-0 feed) is a play.
      if (alone && (f.R.x - c.x) * a < 4) continue
      // Offside: never feed a man already over the line ahead of the puck.
      if (f.R.x * a > BLUE_X && adv < BLUE_X - 0.5 && !entryPass(f)) continue
      // (read by the PUCK: backed up over the line with his body still inside and the puck out, he slid it straight back in on top of
      // mates who were now offside - most of the 13 delayed offsides a game)
      if (f.R.x * a > BLUE_X - 1 && w.puck.x * a < BLUE_X - 0.6 && me.skaters.some((b) => b !== c && b.x * a > BLUE_X + 1)) continue
      // Game flow: and from inside their zone no pass that lands ON their line
      // (a mate still coming over it): the puck slides back onto the line with
      // his own men inside (flow.measure: 3 touches in 96 games the stream's
      // offside judge reads as a missed delayed offside, e.g. seed 5004 P3 2550 s).
      // The pass back out to regroup and the point man set up inside are untouched.
      if (FLOW_PLAY.on && FLOW_PLAY.lineSafe && adv > BLUE_X && f.R.x * a < BLUE_X + BACK_SENSE.lineInFt && f.R.x * a > BLUE_X - BACK_SENSE.lineOutFt) continue
      if (f.d0 < 7) continue
      // Danger areas: never into or across his own slot from his own end (the D-to-D in front
      // of his net, the centring pass); the ways out are the wall, behind the net, the glass,
      // the short pass up the strong side
      if (dz && adv < -BLUE_X && !inSlotFt(c.x, c.y, -a)) {
        let across = inSlotFt(f.R.x, f.R.y, -a)
        for (let k = 1; k < 8 && !across; k++) across = inSlotFt(c.x + ((f.R.x - c.x) * k) / 8, c.y + ((f.R.y - c.y) * k) / 8, -a)
        if (across) continue
      }
      // ... and from their slot it does not go back out: not out of the zone, not to the point.
      // A man in the slot shoots, or moves it to a better look down low.
      // (past his moment in tight - INCLOSE.deadline - anything that gets it off his stick is on:
      // held to shoot-or-feed he stood on it inside the dots, VT16's crease camping)
      if (inTheirSlot && f.R.x * a < DANGER_PLAY.pointAdv && !(w.nearBy === c && w.nearSince >= 0 && w.t - w.nearSince > INCLOSE.deadline)) continue
      if (keepsHigh && (c.x - f.R.x) * a > HIGH_KEEP.backFt) continue
      // Vision: a mate behind the carrier's shoulders is seen only sometimes.
      const vx = f.r.x - c.x
      const vy = f.r.y - c.y
      const cosF = (vx * c.hx + vy * c.hy) / Math.max(f.d0, 0.1)
      if (cosF < -0.35 && !pointOut(f) && w.rng.next() > 0.25 + r01(m.vision) * 0.6) continue
      const comp = passCompletion({ x: c.x, y: c.y }, f.R, f.speed, c, opps)
      let v = posValue(f.R.x, f.R.y, a)
      // A pass to a man who can SHOOT from where he takes it is worth his shot
      // (low-to-high to a point man with a screen in front, the seam feed).
      const radv = f.R.x * a
      // (danger areas: a man open in the slot is the best stick on the ice - his look counts nearly whole)
      const slotMan = dz && f.open > DANGER_PLAY.openFt && inSlotFt(f.R.x, f.R.y, a)
      if (radv > BLUE_X && radv < GOAL_X - 1 && !opp.pulled) v = Math.max(v, shotValue(me, opps, f.r, f.R.x, f.R.y, eager, false, opp.goalie, me.powerPlay && S8_DEV.pp ? f.d0 / f.speed : 0) * (slotMan ? DANGER_PLAY.slotPassShot : VAL.passShot))
      // Across the royal road to a shooter: the one-timer look (goalie moving).
      const royal =
        f.R.x * a > VAL.otMinX && Math.abs(f.R.y) >= VAL.otMinY && Math.abs(f.R.y) < VAL.otMaxY && Math.hypot(GOAL_X - f.R.x * a, f.R.y) < VAL.otMaxFt && Math.sign(f.R.y || 1) !== Math.sign(c.y || 1) && Math.abs(c.y) > 8
      const oneTimer = royal && f.open > 7
      if (oneTimer) v *= VAL.oneTimerV * tilt.seam
      // W3 S5: does this pass GAIN anything (PROGRESS)? Territory, a better
      // stick for the puck to be on, a man more open than he is while he is
      // being closed down, or the bail-out under real pressure.
      const supportPass = supporters.includes(f.r)
      const gains =
        !S5_DEV.progress ||
        supportPass ||
        (f.R.x - c.x) * a >= PROGRESS.gainFt ||
        v >= curV * (1 + PROGRESS.valueGain) + 0.001 ||
        (myOpen < 12 && f.open - myOpen >= PROGRESS.openGainFt) ||
        (pressure >= PROGRESS.reliefPressure && f.open > 10) ||
        oneTimer
      // Open ice at the receiver is worth more (time to make the next play).
      // A covered man (a defender on his hip) is not really open: he'll be
      // tied up or stripped before he can do anything with it.
      // (nobody in the slot has eleven feet: there a stick's length is open)
      v *= clamp(f.open / (slotMan ? DANGER_PLAY.slotOpenRef : 11), 0.2, givesGround ? 1 : 1.2)
      const cost = posValue(f.R.x, f.R.y, -a, VAL.ozRisk)
      // (STYLE_PRICE: how good he believes the pass is)
      const dares = STYLE_PRICE.pass ? (me.tactics.tempo.passRisk - 0.5) * 2 : 0
      const sees = STYLE_PRICE.pass && !STYLE_PRICE.passPick ? Math.pow(comp, clamp(STYLE_PRICE.passMid - STYLE_PRICE.passK * dares, 0.1, 2)) : comp
      let ev = sees * v - (1 - sees) * cost * 0.8 * tilt.risk
      if (!gains) {
        ev -= PROGRESS.noGainK * tilt.progress * Math.max(v, 0)
        // straight back to the man who just gave it to him: the ping-pong
        if (w.fedBy && w.fedBy.b === f.r && w.t - w.fedBy.t < PROGRESS.backS) ev -= PROGRESS.pingBackK * tilt.progress * Math.max(v, 0)
      }
      if (supportPass) ev += SUPPORT_PLAY.bonus
      if (wallPassBonus > 0 && comp >= WALL_PRESS.passComp && f.R.x * a > BLUE_X + 2) ev += wallPassBonus
      ev = tilted(ev, tilt.pass)
      if (f.back) ev -= transition ? VAL.transBack : adv > BLUE_X ? VAL.ozBack : VAL.nzBack
      // W3 S4: the system's play — the breakout's outlet, the stretch man
      const role = me.roles.get(f.r)
      if (outlet !== null && role === outlet) ev += SYSTEM_TILT.outlet
      if (stretchTable && role === 'LANE_WEAK') ev += SYSTEM_TILT.stretch
      if (ppFlow && role !== undefined && ppFlow.includes(role)) ev += ST_TILT.flow
      if (dropTo) ev += ST_TILT.drop
      const o: Option = { ev, act: { kind: 'pass', to: f.r, at: f.R, speed: f.speed, oneTimer } }
      opts.push(o)
      if (STYLE_PRICE.pass && STYLE_PRICE.passPick) {
        const looks = Math.pow(comp, clamp(STYLE_PRICE.passMid - STYLE_PRICE.passK * dares, 0.1, 2))
        dared.push({ o, d: (looks - comp) * (v + cost * 0.8 * tilt.risk) })
      }
      if (pointOut(f)) outs.push(o)
      else if (halfWall && wallFeed(f, comp)) feeds.push(o)
    }
    // (the risk he runs decides WHICH pass he likes best, never whether he passes: his favourite is worth what the best pass was worth)
    if (dared.length > 1) {
      let best = -Infinity
      let liked = -Infinity
      for (const { o, d } of dared) {
        best = Math.max(best, o.ev)
        liked = Math.max(liked, o.ev + d)
      }
      for (const { o, d } of dared) o.ev += d + best - liked
    }
  }

  // --- Dump / chip / clear ---
  {
    const dumping = me.tactics.dumping ?? 0.5
    if (adv > 2 && adv < BLUE_X + 2 && !offsideMate) {
      // Dump it in: rim to the far corner (or strong corner) for the chase.
      const side = c.y >= 0 ? -1 : 1
      const at = { x: a * 88, y: side * 30 }
      let chase = 0
      for (const r of me.skaters) if (r !== c) chase = Math.max(chase, 1 - clamp(reachTime(r, at.x, at.y) / 4, 0, 1))
      const ev = (0.25 + chase * 0.25) * posValue(a * 80, side * 30, a) - 0.45 * posValue(a * 80, side * 30, -a, VAL.ozRisk) * 0.6
      // (W3 S4: the system's entry style and its dump-and-change regroup)
      const sysK = entryK * (S4_DEV.tilts && pb.regroup === 'dumpChange' && !counter ? SYSTEM_TILT.dumpChange : 1)
      opts.push({ ev: tilted(ev * (0.8 + dumping * 0.4) * (ev > 0 ? sysK : 1 / sysK), tilt.dump), act: { kind: 'dump', at, speed: rimSpeed(c, at, 1.35), lift: 0, play: 'dumpIn' } })
      // DUMP_SENSE: a man in his way and nobody to give it to - or a change on - and it goes deep
      if (DUMP_SENSE.on && adv > DUMP_SENSE.x0 && !me.powerPlay && !opp.pulled && !breakaway && !oddMan) {
        const front = opps.some((o) => (o.x - c.x) * a > 1 && (o.x - c.x) * a < DUMP_SENSE.frontFt && Math.abs(o.y + o.vy * 0.4 - c.y - c.vy * 0.4) < 7)
        const passOn = opts.some((o) => o.act.kind === 'pass' && (o.act.at.x - c.x) * a > -3 && nearestTo(opps, o.act.at.x, o.act.at.y).d > DUMP_SENSE.openFt && passCompletion({ x: c.x, y: c.y }, o.act.at, o.act.speed, c, opps) > DUMP_SENSE.comp)
        const change = c.energy < DUMP_SENSE.tired || me.leaving.size > 0
        const p = DUMP_SENSE.base + DUMP_SENSE.sysK * dumping + DUMP_SENSE.senseK * reading - DUMP_SENSE.handsK * clamp(dekeSkill(c) - 0.5, 0, 0.5) + (change ? DUMP_SENSE.changeK : 0)
        if (front && !passOn && stableDraw(w.carrierSince, (c.player.id as string) + ':dump') < p) {
          let top = 0.001
          for (const o of opts) top = Math.max(top, o.ev)
          opts[opts.length - 1]!.ev = top * DUMP_SENSE.k
        }
      }
    }
    if (adv >= -BLUE_X - 5 && adv <= 2 && pressure > 0.35 && !offsideMate) {
      // Met in the neutral zone: chip it past the man into the space behind
      // him and skate onto it (or for a teammate to chase) — the NZ chip.
      const side = c.y >= 0 ? 1 : -1
      const at = { x: c.x + a * 32, y: clamp(c.y + side * 6, -38, 38) }
      let chase = 0
      for (const r of me.skaters) chase = Math.max(chase, 1 - clamp(reachTime(r, at.x, at.y) / 3, 0, 1))
      const ev = (0.3 + chase * 0.35) * posValue(at.x, at.y, a) - 0.5 * posValue(at.x, at.y, -a, VAL.ozRisk)
      opts.push({ ev: tilted(ev, tilt.chip), act: { kind: 'dump', at, speed: rimSpeed(c, at, 1.2), lift: 4, play: 'nzChip' } })
    }
    if (adv < -BLUE_X) {
      // Get it out: chip it off the glass to the neutral-zone boards; a PK
      // (or a desperate man) fires it down the ice.
      const side = c.y >= 0 ? 1 : -1
      const chipAt = { x: a * 8, y: side * 40 }
      const ev = 0.4 * posValue(chipAt.x, chipAt.y, a) - 0.5 * posValue(chipAt.x, chipAt.y, -a, VAL.ozRisk) * 0.8
      // (W3 S4: the rim breakout takes it off the boards up the strong side)
      // The boards (owner: "not sure if we have any chip / clear up the boards that I see"): the
      // glass-and-out is the play of a man with a forechecker on him (or killing a penalty, or
      // running the rim breakout) - nobody with time flips it away (it was chosen ~150 times a
      // team-game, with or without a man on him).
      // (PASSIVE_PLAY.rimPressure: the rim breakout is the chip with a forechecker coming, not a puck thrown away by a man
      // with time - the shell ran it 60% of its breakouts and flipped the puck back to them unpressured)
      const rimBo = bo === 'rim' && pressure >= PASSIVE_PLAY.rimPressure
      // HOUSE_CLEAR: in front of his own net it is a hard one, off the glass on the side with fewer of them in the way
      if (HOUSE_CLEAR.on && Math.hypot(c.x + a * GOAL_X, c.y) < HOUSE_CLEAR.ft && c.x * a > -GOAL_X) {
        if (pressure >= DANGER_PLAY.clearPressure || me.shorthanded || rimBo) for (const sy of [1, -1]) {
          const at = { x: c.x + a * HOUSE_CLEAR.upFt, y: sy * (HALF_Y - 0.5) }
          let room = HOUSE_CLEAR.laneFt
          for (const o of opps) room = Math.min(room, segDist(o.x, o.y, c.x, c.y, at.x, at.y))
          opts.push({ ev: tilted(ev, tilt.chip) - (1 - room / HOUSE_CLEAR.laneFt) * HOUSE_CLEAR.shutCost + (rimBo ? SYSTEM_TILT.rim : 0), act: { kind: 'dump', at, speed: HOUSE_CLEAR.speed, lift: HOUSE_CLEAR.lift, play: 'clear' } })
        }
      } else if (!(FLOW_PLAY.on && FLOW_PLAY.clearSense) || pressure >= DANGER_PLAY.clearPressure || me.shorthanded || rimBo)
      opts.push({ ev: tilted(ev - (pressure < 0.4 ? 0.004 : 0), tilt.chip) + (rimBo ? SYSTEM_TILT.rim : 0), act: { kind: 'dump', at: chipAt, speed: rimSpeed(c, chipAt, 0.9), lift: 9, play: 'clear' } })
      if (me.shorthanded) {
        const at = { x: a * 90, y: clamp(c.y, -20, 20) }
        opts.push({ ev: tilted(0.012, tilt.chip), act: { kind: 'dump', at, speed: 85, lift: 0, play: 'pkClear' } })
      }
    }
  }

  // Game flow: the rim. Closed down or under pressure on the wall in their
  // zone, sending it round the boards is a play: down behind the net to the far
  // side, or up the wall to the point - worth who gets to it first.
  if (FLOW_PLAY.on && FLOW_PLAY.rim && adv > BLUE_X + 4 && !opp.pulled && distToBoards(c.x, c.y) < FLOW_PLAY.rimWallFt && closedS > FLOW_PLAY.actS) {
    const sy = c.y >= 0 ? 1 : -1
    const spots: XY[] = [{ x: a * (BLUE_X + 8), y: sy * (HALF_Y - 3) }]
    if (adv > 55) spots.push({ x: a * (GOAL_X + 4), y: -sy * 30 })
    for (const at of spots) {
      if (Math.hypot(at.x - c.x, at.y - c.y) < 18) continue
      let tUs = Infinity
      let tThem = Infinity
      for (const r of me.skaters) if (r !== c) tUs = Math.min(tUs, reachTime(r, at.x, at.y))
      for (const o of opps) tThem = Math.min(tThem, reachTime(o, at.x, at.y))
      const pUs = clamp(sigmoid((tThem - tUs) * 1.5), 0.1, 0.9)
      const ev = pUs * posValue(at.x, at.y, a) - (1 - pUs) * posValue(at.x, at.y, -a, VAL.ozRisk) * 0.8 * tilt.risk
      opts.push({ ev: tilted(ev, tilt.chip), act: { kind: 'dump', at, speed: rimSpeed(c, at, 1.2), lift: 0, play: 'rim' } })
    }
  }

  // POINT_DEEP: long enough at the line, he shoots it, moves it or sends it deep
  let shootNow = false
  // LINE_HOLD: his feet are taking him out with a man coming: no time to look, it goes deep (or to the net) now
  const leaving = LINE_HOLD.on && adv < BLUE_X + LINE_HOLD.nearFt && c.vx * a < -LINE_HOLD.outV && chkD < LINE_HOLD.manFt
  if (POINT_DEEP.on && !me.powerPlay && !opp.pulled && !breakaway && adv < POINT_DEEP.x1 && (adv > BLUE_X || (LINE_HOLD.on && w.puck.x * a > BLUE_X - 1 && adv > BLUE_X - LINE_HOLD.reachFt))) {
    const due = leaving ? 0 : POINT_DEEP.afterS + POINT_DEEP.spanS * stableDraw(w.carrierSince, (c.player.id as string) + ':deep') - POINT_DEEP.dumpS * ((me.tactics.dumping ?? 0.5) - 0.5) * 2 - (chkD < POINT_DEEP.pressFt ? POINT_DEEP.pressS : 0)
    if (heldS > due) {
      const sy = c.y >= 0 ? 1 : -1
      const spots = [{ at: { x: a * POINT_DEEP.bumpX, y: sy * POINT_DEEP.bumpY }, k: POINT_DEEP.bumpK }]
      if (distToBoards(c.x, c.y) < POINT_DEEP.wallFt) spots.push({ at: { x: a * POINT_DEEP.rimX, y: -sy * POINT_DEEP.rimY }, k: POINT_DEEP.rimK })
      let top = -Infinity
      for (const o of opts) if (o.act.kind === 'carry') top = Math.max(top, o.ev)
      let best: Option | null = null
      let lead = -Infinity
      for (const { at, k } of spots) {
        let tUs = Infinity
        let tThem = Infinity
        for (const q of me.skaters) if (q !== c) tUs = Math.min(tUs, reachTime(q, at.x, at.y))
        for (const o of opps) tThem = Math.min(tThem, reachTime(o, at.x, at.y))
        // (not onto the stick of a man standing in the way)
        if (opps.some((o) => segDist(o.x, o.y, c.x, c.y, at.x, at.y) < 3)) tThem -= 1.5
        if (tThem - tUs <= lead) continue
        lead = tThem - tUs
        best = { ev: Math.max(top, 0.001) * POINT_DEEP.k, act: { kind: 'dump', at, speed: rimSpeed(c, at, k), lift: 0, play: 'rim' } }
      }
      const moves = opts.filter((o) => o.act.kind !== 'carry')
      opts.length = 0
      opts.push(...moves)
      shootNow = Math.abs(c.y) < POINT_DEEP.shotY && laneOpen(opps, c.x, c.y, a) >= POINT_DEEP.shotLane
      if (best && !shootNow) opts.push(best)
    }
  }

  // Game flow: closed down past his moment, he moves it (a pass, a shot, the
  // rim, the chip) - he does not stand on it. With nothing else he keeps his feet moving.
  if (closedS > FLOW_PLAY.actS) {
    const moves = opts.filter((o) => o.act.kind !== 'carry')
    if (moves.length > 0) {
      opts.length = 0
      opts.push(...moves)
    }
  }

  // Nothing left (in close past his deadline, behind the net): curl out high.
  if (opts.length === 0) {
    return { kind: 'carry', protect: false, cmd: { tx: a * 50, ty: clamp(c.y * 0.6, -30, 30), speed: c.caps.top * 0.9, arrive: false, urgency: 0.9 } }
  }
  // WIDE_SHOT (Match logic 4e): from the boards / a sharp angle a shot is a low-danger play - a third of all shots on goal came
  // from there (NHL ~a fifth); its worth is x`k` so the winger drives wide, cuts in or moves it across, and the half-wall
  // goes low-to-high or to the slot, unless nothing else is on.
  if (WIDE_SHOT.on && adv > BLUE_X && !me.powerPlay) {
    const dxN = Math.abs(a * GOAL_X - c.x)
    const angW = (Math.atan2(Math.abs(c.y), Math.max(dxN, 0.01)) * 180) / Math.PI
    const dN = Math.hypot(dxN, c.y)
    if (dN <= 50 && (angW > WIDE_SHOT.deg || distToBoards(c.x, c.y) < WIDE_SHOT.boardsFt)) {
      for (const o of opts) if (o.act.kind === 'shoot' && o.ev > 0) o.ev *= WIDE_SHOT.k
    }
  }
  // ZONE_PLAY (Match logic 5, owner: "it limits the action moments when teams are really cycling it around"): settled at even strength
  // he does not fire it into shins or off the wall from distance - with no lane he moves it (a third of all attempts were blocked) -
  if (ZONE_PLAY.on && adv > BLUE_X && !opp.pulled && !breakaway && !oddMan) {
    const dNc = Math.hypot(a * GOAL_X - c.x, c.y)
    const shut = !me.powerPlay && dNc > ZONE_PLAY.farFt && laneOpen(opps, c.x, c.y, a) < ZONE_PLAY.lane
    // (and it is not passed round for ever: the longer they have had it, the more a shot from distance is the play; a point man with
    // a clear lane takes it)
    const wait = clamp((w.t - w.possSince - ZONE_PLAY.patientS) / ZONE_PLAY.patienceS, 0, 1)
    const farK = dNc > 48 && laneOpen(opps, c.x, c.y, a) > ZONE_PLAY.pointLane ? ZONE_PLAY.pointK : ZONE_PLAY.farK
    const distK = (shut ? ZONE_PLAY.shutK : farK) + (shut ? 0.35 : ZONE_PLAY.lateK - farK) * wait
    const others = opts.some((o) => o.act.kind === 'pass' || o.act.kind === 'carry')
    for (const o of opts) {
      const act = o.act
      if (act.kind === 'shoot' && others && o.ev > 0) o.ev *= !me.powerPlay && dNc > ZONE_PLAY.farFt ? distK : 1
    }
  }
  // POINT_SHOT: the point man with a lane, or with a body in front of the goalie, puts it on net (tips, screens, rebounds)
  if (POINT_SHOT.on && adv > BLUE_X && !opp.pulled && !me.powerPlay && c.player.position === 'D') {
    const dN = Math.hypot(a * GOAL_X - c.x, c.y)
    const lane = laneOpen(opps, c.x, c.y, a)
    const screen = me.skaters.some((b) => b !== c && Math.hypot(a * GOAL_X - b.x, b.y) < POINT_SHOT.screenFt)
    if (dN > POINT_SHOT.fromFt && Math.abs(c.y) < POINT_SHOT.halfW && lane >= (screen ? POINT_SHOT.screenLane : POINT_SHOT.lane)) {
      const q = 0.6 + 0.8 * r01(c.player.ratings.technical.slapShot ?? c.player.ratings.technical.wristShot)
      for (const o of opts) if (o.act.kind === 'shoot') o.ev = Math.max(o.ev, 0) + POINT_SHOT.add * q * lane * (screen ? POINT_SHOT.screenK : 1)
    }
  }
  // RE-CREATION point shot (highlights/reenact.ts): a defenceman's goal re-created from the game sheet. The sheet's D,
  // in the zone and out at the point, puts it on net whenever he has it there. Only reenact sets pointShooter.
  if (me.sim.pointShooter !== undefined && (c.player.id as string) === me.sim.pointShooter && adv > BLUE_X && !opp.pulled) {
    if (Math.hypot(a * GOAL_X - c.x, c.y) > POINT_SHOT.fromFt) {
      for (const o of opts) if (o.act.kind === 'shoot') o.ev = Math.max(o.ev, 0) + RE_POINT_SHOT_EV
    }
  }
  // FACE_PLAY hard rule (owner: "blind backwards passes should nearly be 0"): no pass to a man more than `blindRad` off his
  // chest - only a short drop pass (within `dropFt`, the trailer he has just looked at) and a rim / dump (not passes) remain.
  if (FACE_PLAY.on) {
    const keep = opts.filter((o) => {
      if (o.act.kind !== 'pass' || outs.includes(o) || feeds.includes(o)) return true
      const tx = o.act.at.x - c.x
      const ty = o.act.at.y - c.y
      const L = Math.max(Math.hypot(tx, ty), 0.1)
      const off = Math.acos(clamp((c.hx * tx + c.hy * ty) / L, -1, 1))
      return off <= FACE_PLAY.blindRad || (L <= FACE_PLAY.dropFt && realDrop(c, o.act.to, o.act.at, a))
    })
    if (keep.length > 0) {
      opts.length = 0
      opts.push(...keep)
    }
  }
  // FACE_PLAY (owner: "I still see them passing backwards"): not under pressure, with a pass forward or across on offer, a
  // pass back toward his own goal (over `backPassFt`) is worth `backPassK` of itself.
  if (FACE_PLAY.on && pressure < FACE_PLAY.backPassPressure && opts.some((o) => o.act.kind === 'pass' && (o.act.at.x - c.x) * a >= -3)) {
    for (const o of opts) if (o.act.kind === 'pass' && (o.act.at.x - c.x) * a < -FACE_PLAY.backPassFt) o.ev = o.ev >= 0 ? o.ev * FACE_PLAY.backPassK : o.ev / FACE_PLAY.backPassK
  }
  // SLOT_SHOOT (owner 2026-12-14: "if a player is in a high scoring area of the ice they should attempt to take the shot
  // unless it's a clear person to pass to that ISN'T behind them"): in the slot / high slot with a lane, the shot stands;
  // a pass only forward or across (not back behind him), a carry only on in toward the net, nothing out to the corner.
  let strict = false
  if (SLOT_SHOOT.on && !opp.pulled && !breakaway && !me.powerPlay && adv > BLUE_X) {
    const hd = (x: number, y: number): boolean => Math.hypot(a * GOAL_X - x, y) < SLOT_SHOOT.ft && Math.abs(y) < SLOT_SHOOT.halfW && x * a < GOAL_X - 2
    if (hd(c.x, c.y) && xgAt(c.x, c.y, a) >= SLOT_SHOOT.minXg && opts.some((o) => o.act.kind === 'shoot') && laneOpen(opps, c.x, c.y, a) >= SLOT_SHOOT.lane) {
      strict = true
      const dN = Math.hypot(a * GOAL_X - c.x, c.y)
      const keep = opts.filter((o) => {
        const act = o.act
        if (act.kind === 'shoot' || act.kind === 'deke') return true
        if (act.kind === 'pass') return (act.at.x - c.x) * a >= -SLOT_SHOOT.backFt
        if (act.kind === 'carry') return hd(act.cmd.tx, act.cmd.ty) && Math.hypot(a * GOAL_X - act.cmd.tx, act.cmd.ty) < dN - 1
        return false
      })
      opts.length = 0
      opts.push(...keep)
    } else if (hd(c.x, c.y) && pressure < SLOT_SHOOT.panicPressure) {
      // (no clean lane: still no long pass back out of the slot and no carry off to the corner unless he is swarmed)
      const dN = Math.hypot(a * GOAL_X - c.x, c.y)
      const keep = opts.filter((o) => {
        const act = o.act
        if (act.kind === 'pass') return (act.at.x - c.x) * a >= -SLOT_SHOOT.longBackFt
        if (act.kind === 'carry') return Math.hypot(a * GOAL_X - act.cmd.tx, act.cmd.ty) < Math.max(dN + 6, SLOT_SHOOT.ft)
        return true
      })
      if (keep.length > 0) {
        opts.length = 0
        opts.push(...keep)
      }
    }
  }
  // SAFE_BACK (Match logic 6, owner: "a lot of dumb missed passes or backwards passes that go out of the zone"): in their zone a pass
  // toward the line is priced by where a miss goes - out over it the whole possession is gone - and goes only to a man who is there:
  // set, his chest to it, well inside the line
  if (SAFE_BACK.on && adv > BLUE_X && !opp.pulled && !me.powerPlay) {
    const py = r01(c.player.ratings.technical.passing)
    const sig = (PASS_PLAY.aimBase + Math.pow(1 - py, 1.5) * PASS_PLAY.aimSkill) * (1 + pressure * PASS_PLAY.aimPressure)
    for (const o of opts) {
      const act = o.act
      if (act.kind !== 'pass') continue
      const dx = (act.at.x - c.x) * a
      const L = Math.max(Math.hypot(dx, act.at.y - c.y), 1)
      const end = act.at.x * a
      // (a miss runs on past him about `runFt` ft, with the spread of his aim: does that cross the line?)
      const past = end + (dx / L) * SAFE_BACK.runFt - sig * L * 2
      if (past > BLUE_X || end > SAFE_BACK.highAdv) continue
      const r = act.to
      const off = Math.acos(clamp((r.hx * (c.x - r.x) + r.hy * (c.y - r.y)) / Math.max(Math.hypot(c.x - r.x, c.y - r.y), 0.1), -1, 1))
      const ready = off < SAFE_BACK.faceRad && end > BLUE_X + SAFE_BACK.marginFt && r.vx * a > -SAFE_BACK.outV && nearestTo(opps, act.at.x, act.at.y).d > SAFE_BACK.openFt
      const miss = clamp(1 - passCompletion({ x: c.x, y: c.y }, act.at, act.speed, c, opps) + (sig * L) / SAFE_BACK.reachFt * 0.25, 0, 1)
      o.ev -= SAFE_BACK.k * miss
      if (!ready && o.ev > 0) o.ev *= SAFE_BACK.notReadyK
    }
  }
  // DANGER: the slot is their ground to defend - the puck goes in there to be shot. Into a covered man, or on his own stick with no
  // lane waiting there, it is not the play (the puck went through the slot 300 times a game and 11% of those were shots)
  // (past his moment in tight - INCLOSE.deadline - anything that gets it off his stick is on, and the shot first: VT16's crease camping)
  const overdue = w.nearBy === c && w.nearSince >= 0 && w.t - w.nearSince > INCLOSE.deadline && !opp.pulled
  // (over the best of the rest: a fixed lift was outbid by what holding the zone is worth, and he stood in the crease with it)
  if (overdue && netAng < DANGER.maxAng) {
    const top = Math.max(0, ...opts.map((o) => o.ev))
    for (const o of opts) if (o.act.kind === 'shoot') o.ev = top + DANGER.overdueK
  }
  if (danger && !me.powerPlay && !overdue) {
    const inD = (x: number, y: number): boolean => x * a < GOAL_X - 2 && Math.abs(y) < SLOT_SHOOT.halfW && Math.hypot(a * GOAL_X - x, y) < SLOT_SHOOT.ft
    const here = inD(c.x, c.y)
    for (const o of opts) {
      const act = o.act
      const q = act.kind === 'pass' ? act.at : act.kind === 'carry' ? { x: act.cmd.tx, y: act.cmd.ty } : null
      if (!q || here || o.ev <= 0 || !inD(q.x, q.y)) continue
      const lane = laneOpen(opps, q.x, q.y, a, 0.5)
      const room = nearestTo(opps, q.x, q.y).d
      if (act.kind === 'pass' ? room < DANGER.roomFt || lane < DANGER.lane : lane < DANGER.lane) o.ev *= act.kind === 'pass' ? DANGER.feedK : DANGER.carryInK
    }
  }
  if (danger && !me.powerPlay && netAng > DANGER.maxAng && opts.length > 1) for (const o of opts) if (o.act.kind === 'shoot' && o.ev > 0) o.ev *= DANGER.wideK
  // DANGER: the moment to shoot, as well as he reads it (sense and poise; a poor reader carries it through the slot)
  if (moment > 0) {
    const iq = reading * 0.7 + r01(m.composure) * 0.3
    for (const o of opts) {
      if (o.act.kind === 'shoot' && o.ev > 0) o.ev *= 1 + moment * (DANGER.nowK + DANGER.readK * iq)
      else if (o.act.kind === 'pass' && (o.act.at.x - c.x) * a < -3 && o.ev > 0) o.ev *= 1 - moment * (1 - DANGER.backK)
    }
  }
  if (shootNow) {
    let top = 0
    for (const o of opts) if (o.act.kind !== 'shoot') top = Math.max(top, o.ev)
    for (const o of opts) if (o.act.kind === 'shoot') o.ev = Math.max(o.ev, top * POINT_DEEP.k)
  }
  if (SLOT_FORCE.on) {
    // (how long each mate in the slot has been open, as the men on the puck have seen it)
    const seen = (me.openSince ??= new Map())
    for (const b of me.skaters) {
      if (b !== c && inForce(b.x, b.y, a) && nearestTo(opps, b.x, b.y).d > SLOT_FORCE.ft + 1) { if (!seen.has(b)) seen.set(b, w.t) } else seen.delete(b)
    }
  }
  if (SLOT_FORCE.on && adv > BLUE_X - 10 && !opp.pulled && !breakaway && !(moment > 0) && !slotArea(c.x, c.y, a)) {
    const eye = r01(c.player.ratings.mental.vision) * 0.5 + r01(c.player.composites.playmaking) * 0.5
    // (off the half wall that is the pass he is looking for: Max, 25 December, "he doesn't try and make plays")
    const fromWall = adv > WALL_FEED.x0 && adv < WALL_FEED.x1 && Math.abs(c.y) > WALL_FEED.wallY
    const need = SLOT_FORCE.seeS * (me.powerPlay ? SLOT_FORCE.seePp : 1) * (fromWall ? SLOT_FORCE.wallSee : 1) * (1 + (0.5 - eye) * 2 * SLOT_FORCE.seeK)
    const onRush = oddMan || w.t - me.entryAt < SLOT_FORCE.rushS
    for (const o of opts) {
      if (o.ev <= 0 || (o.act.kind !== 'pass' && o.act.kind !== 'carry')) continue
      const tx = o.act.kind === 'pass' ? o.act.at.x : o.act.cmd.tx, ty = o.act.kind === 'pass' ? o.act.at.y : o.act.cmd.ty
      if (!inForce(tx, ty, a) || (fromWall && o.act.kind === 'pass' && fromNet(tx, ty, a).d > SLOT_FORCE.wallFt)) continue
      const free = clamp((nearestTo(opps, tx, ty).d - SLOT_FORCE.ft) / (SLOT_FORCE.openFt - SLOT_FORCE.ft), 0, 1)
      const k = o.act.kind !== 'pass' ? SLOT_FORCE.carryK : fromWall ? SLOT_FORCE.wallK : SLOT_FORCE.passK
      if (!onRush) o.ev *= k + (1 - k) * free
      if (o.act.kind === 'pass') {
        let to: Body | null = null, td = 12
        for (const b of me.skaters) if (b !== c) { const d = Math.hypot(b.x - tx, b.y - ty); if (d < td) { td = d; to = b } }
        const since = to ? me.openSince?.get(to) : undefined
        const calls = o.act.oneTimer || (to !== null && to.hx * (c.x - to.x) + to.hy * (c.y - to.y) > SLOT_FORCE.callCos * Math.hypot(c.x - to.x, c.y - to.y))
        const see = Math.min(onRush ? SLOT_FORCE.rushSee : 1, me.powerPlay && o.act.oneTimer ? SLOT_FORCE.setSee : 1, calls ? SLOT_FORCE.callSee : 1)
        if (since === undefined || w.t - Math.max(since, w.carrierSince) < need * see) o.ev *= SLOT_FORCE.seeV
      }
    }
  }
  if (outs.length > 0) {
    let top = 0
    for (const o of opts) if (o.act.kind !== 'shoot' && !outs.includes(o)) top = Math.max(top, o.ev)
    for (const o of outs) o.ev = Math.max(o.ev, top * POINT_OUT.k)
  }
  if (feeds.length > 0) {
    let top = 0
    for (const o of opts) if (o.act.kind !== 'shoot' && !feeds.includes(o)) top = Math.max(top, o.ev)
    // (the far post first: he is alone with the net open)
    for (const o of feeds) o.ev = Math.max(o.ev, top * (o.act.kind === 'pass' && o.act.at.x * a > WALL_FEED.doorX && o.act.at.y * c.y < 0 && Math.abs(o.act.at.y) < WALL_FEED.doorY ? WALL_FEED.doorK : WALL_FEED.k))
  }
  // FAR_SHOT: from distance with a man on him, no lane or no screen, it is not thrown at the net
  let weakFar = false
  const farPlay = FAR_LANE.on && adv > BLUE_X && !(me.powerPlay && FAR_LANE.pp <= 0) && !opp.pulled && !me.pulled && !breakaway && dNetMe > FAR_SHOT.minFt && dNetMe < FAR_LANE.farFt &&
    !slotArea(c.x, c.y, a) && myRoom > FAR_LANE.roomFt && laneOpen(opps, c.x, c.y, a) >= FAR_LANE.lane &&
    me.skaters.some((b) => b !== c && b.x * a < GOAL_X && Math.hypot(b.x - a * GOAL_X, b.y) < FAR_LANE.netFt)
  const rushLook = RUSH_SHOT.on && adv > BLUE_X && !me.powerPlay && !opp.pulled && !me.pulled && !breakaway && w.t - w.possSince < RUSH_SHOT.wonS && w.possStartAdv < BLUE_X &&
    w.t - me.entryAt < RUSH_SHOT.inS && sp > RUSH_SHOT.minV && dNetMe > RUSH_SHOT.minFt && dNetMe < RUSH_SHOT.maxFt && myRoom > RUSH_SHOT.roomFt && laneOpen(opps, c.x, c.y, a) >= RUSH_SHOT.lane
  if (FAR_SHOT.on && adv > BLUE_X && !me.powerPlay && !opp.pulled && !me.pulled && !breakaway && !overdue && !(moment > 0) && dNetMe > FAR_SHOT.minFt && dNetMe < FAR_SHOT.maxFt) {
    weakFar = myRoom < FAR_SHOT.roomFt || laneOpen(opps, c.x, c.y, a) < FAR_SHOT.lane ||
      (dNetMe > FAR_SHOT.screenFt && !slotArea(c.x, c.y, a) && !me.skaters.some((b) => b !== c && Math.hypot(b.x - a * GOAL_X, b.y) < FAR_SHOT.netFt))
    if (weakFar && myRoom > Math.max(FAR_SHOT.slotRoomFt, SLOT_LOOK.roomFt) && shootingSpot(opps, c.x, c.y, a)) weakFar = false
    if (weakFar && (farPlay || rushLook)) weakFar = false
    if (weakFar) for (const o of opts) if (o.act.kind === 'shoot' && o.ev > 0) o.ev *= FAR_SHOT.k
  }
  if (farPlay && stableDraw(w.carrierSince, (c.player.id as string) + ':farLane') < (me.powerPlay ? FAR_LANE.pp : c.player.position === 'D' || dNetMe > 50 ? FAR_LANE.point : FAR_LANE.wall)) {
    let top = 0
    for (const o of opts) if (o.act.kind !== 'shoot') top = Math.max(top, o.ev)
    for (const o of opts) if (o.act.kind === 'shoot') o.ev = Math.max(o.ev, top * FAR_LANE.k)
  }
  if (rushLook && stableDraw(w.possSince, (c.player.id as string) + ':rushShot') < RUSH_SHOT.p) {
    let top = 0
    for (const o of opts) if (o.act.kind !== 'shoot') top = Math.max(top, o.ev)
    for (const o of opts) if (o.act.kind === 'shoot') o.ev = Math.max(o.ev, top * RUSH_SHOT.k)
  }
  // SLOT_LOOK: a good look is shot, unless something better is really there. Every option is scored against the shot (1).
  const shotOff = SHOT_OFF.on && !!w.shotOff && w.shotOff.by === c && w.t - w.shotOff.t < SHOT_OFF.s && opts.some((o) => o.act.kind !== 'shoot')
  const offDraw = OFF_DRAW.on && !!w.drop && !w.drop.shoot && w.drop.by.includes(c) && w.t - w.drop.t < OFF_DRAW.s && !opp.pulled &&
    stableDraw(w.drop.t, (c.player.id as string) + ':draw') >= OFF_DRAW.p && opts.some((o) => o.act.kind !== 'shoot')
  if (offDraw) {
    const rest = opts.filter((o) => o.act.kind !== 'shoot')
    opts.length = 0
    opts.push(...rest)
  } else if (shotOff) {
    const from = fromNet(c.x, c.y, a).d
    const turn = heldS < SHOT_OFF.turnS && myRoom > SLOT_LOOK.roomFt && slotArea(c.x, c.y, a)
    const rest = opts.filter((o) => o.act.kind !== 'shoot' && !(turn && o.act.kind === 'pass' && fromNet(o.act.at.x, o.act.at.y, a).d > from + SLOT_LOOK.betterFt))
    // (in tight he gives it up now, if there is anybody to give it to: skating it out from there takes longer than he has)
    const best = Math.max(0, ...rest.map((o) => o.ev))
    if (dNetMe < INCLOSE.radius) for (const o of rest) if (o.act.kind === 'pass') o.ev += best + SHOT_OFF.passK
    if (turn) rest.push({ ev: best + SHOT_OFF.passK, act: { kind: 'carry', protect: false, cmd: { tx: c.x + c.vx * 0.6, ty: (c.y + c.vy * 0.6) * 0.8, speed: c.caps.top * SHOT_OFF.turnV, arrive: false, urgency: 1, faceX: a * GOAL_X, faceY: 0 } } })
    opts.length = 0
    opts.push(...rest)
  } else if (SLOT_LOOK.on && !weakFar && adv > BLUE_X && !opp.pulled && !breakaway && w.puck.x * a < GOAL_X - 1 && myRoom > SLOT_LOOK.roomFt && !(me.powerPlay && dNetMe > SLOT_LOOK.ppFt) && shootingSpot(opps, c.x, c.y, a)) {
    const me0 = fromNet(c.x, c.y, a)
    const here = Math.max(dangerAt(opps, c.x, c.y, a), 0.01)
    const shot = opts.find((o) => o.act.kind === 'shoot')
    const bar = Math.max(shot?.ev ?? 0, 0) * (moment > 0 ? 1 : 1 + DANGER.nowK)
    const pass01 = r01(c.player.composites.playmaking)
    const extra = stableDraw(w.carrierSince, (c.player.id as string) + ':extra') < SLOT_LOOK.extra * clamp((pass01 - SLOT_LOOK.extraFrom) / (1 - SLOT_LOOK.extraFrom), 0, 1)
    // (from the top of the area he can afford to make it better first: closer, or a mate across; never back)
    const ring = me0.d > SLOT_LOOK.ringFt
    const k = ring ? SLOT_LOOK.ringK : 1
    const scored: Option[] = [{ ev: 1, act: { kind: 'shoot' } }]
    for (const o of opts) {
      const act = o.act
      if (act.kind === 'deke') {
        if (act.goalie && o.ev > bar) scored.push({ ev: 1 + o.ev - bar, act })
      } else if (act.kind === 'pass') {
        const q = fromNet(act.at.x, act.at.y, a)
        const room = nearestTo(opps, act.at.x, act.at.y).d
        const comp = passCompletion({ x: c.x, y: c.y }, act.at, act.speed, c, opps)
        if (me0.d > SLOT_LOOK.ft && comp < SLOT_LOOK.sureComp) continue
        const nearer = q.d < me0.d + SLOT_LOOK.betterFt || (me0.deg > SLOT_LOOK.wideDeg && q.deg < SLOT_LOOK.midDeg)
        if (nearer && room > (ring ? SLOT_LOOK.ringOpenFt : SLOT_LOOK.openFt) && shootingSpot(opps, act.at.x, act.at.y, a)) scored.push({ ev: (comp * dangerAt(opps, act.at.x, act.at.y, a) * (act.oneTimer ? 1.2 : 1)) / here / (SLOT_LOOK.passK * k), act })
        if (extra && (act.at.x - c.x) * a > -3 && room > DANGER_PLAY.openFt && comp > DANGER_PLAY.lane) scored.push({ ev: 1 + comp * 0.1, act })
      } else if (act.kind === 'carry' && !act.protect && heldS < SLOT_LOOK.carryS) {
        const q = fromNet(act.cmd.tx, act.cmd.ty, a)
        if (q.d > me0.d - 4 || q.d < 9 || !shootingSpot(opps, act.cmd.tx, act.cmd.ty, a)) continue
        const tc = Math.hypot(act.cmd.tx - c.x, act.cmd.ty - c.y) / Math.max(sp * 0.5 + c.caps.top * 0.45, 10)
        scored.push({ ev: (retention(c, { x: act.cmd.tx, y: act.cmd.ty }, tc, opps) * dangerAt(opps, act.cmd.tx, act.cmd.ty, a, Math.min(tc, 0.8))) / here / (SLOT_LOOK.carryK * k), act })
      }
    }
    opts.length = 0
    opts.push(...scored)
    strict = true
  } else if (SLOT_LOOK.ppKeep && me.powerPlay && dNetMe > SLOT_LOOK.ppFt && adv > BLUE_X && !opp.pulled && !breakaway && myRoom > SLOT_LOOK.roomFt && slotArea(c.x, c.y, a)) {
    const from = fromNet(c.x, c.y, a).d
    const keep = opts.filter((o) => !(o.act.kind === 'pass' && fromNet(o.act.at.x, o.act.at.y, a).d > from + SLOT_LOOK.betterFt))
    if (keep.length > 0) { opts.length = 0; opts.push(...keep) }
  } else if (SLOT_BACK.on && adv > BLUE_X && !opp.pulled && !breakaway && !overdue && myRoom > SLOT_LOOK.roomFt && !(me.powerPlay && dNetMe > SLOT_LOOK.ppFt) && slotArea(c.x, c.y, a) && w.puck.x * a < GOAL_X - 1) {
    // SLOT_BACK: a body in the way, but he is still in the slot with room: it does not go back out
    const from = fromNet(c.x, c.y, a).d
    const lane = laneOpen(opps, c.x, c.y, a)
    let back = 0
    for (const o of opts) {
      const act = o.act
      let away: boolean
      if (act.kind === 'pass') {
        const d = fromNet(act.at.x, act.at.y, a).d
        away = SLOT_STEP.on ? d > from + SLOT_LOOK.betterFt || (d > SLOT_STEP.doorFt && !slotArea(act.at.x, act.at.y, a)) : (act.at.x - c.x) * a <= -3 && d >= from
      } else if (act.kind === 'carry') {
        // (nor does he skate it back out himself, with most of the way open)
        const out = fromNet(act.cmd.tx, act.cmd.ty, a).d > from + 2
        away = SLOT_STEP.on ? act.protect || out || !slotArea(act.cmd.tx, act.cmd.ty, a) : out && lane >= SLOT_BACK.carryLane
      } else away = SLOT_STEP.on && act.kind === 'dump'
      if (!away) continue
      back = Math.max(back, o.ev)
      // (`passK`: the pass back the way it came, the one Max calls out, less still: FAR_SHOT took the shot through a body away and it went back)
      if (o.ev > 0) o.ev *= SLOT_BACK.backK * (1 - reading) * (act.kind === 'pass' && (act.at.x - c.x) * a <= -3 ? SLOT_BACK.passK : 1)
    }
    // SLOT_STEP: one step, or a pull, to where the puck gets through
    let step: Option | null = null
    if (SLOT_STEP.on && heldS < SLOT_STEP.s) {
      let bv = 0
      for (const [f, l] of SLOT_STEPS) {
        const tx = c.x + a * f * SLOT_STEP.fwd * SLOT_STEP.ft, ty = c.y + l * SLOT_STEP.ft
        if (!shootingSpot(opps, tx, ty, a) || nearestTo(opps, tx, ty).d < SLOT_LOOK.roomFt) continue
        // (the way he is going already comes quicker)
        const v = dangerAt(opps, tx, ty, a) * (1 + 0.02 * ((tx - c.x) * c.vx + (ty - c.y) * c.vy) / SLOT_STEP.ft)
        if (v <= bv) continue
        bv = v
        step = { ev: 0, act: { kind: 'carry', protect: false, cmd: { tx, ty, speed: c.caps.top * 0.7, arrive: false, urgency: 1 } } }
      }
    }
    let top = back
    if (SLOT_STEP.on) for (const o of opts) if (o.act.kind !== 'shoot') top = Math.max(top, o.ev)
    if (step && top > 0) opts.push({ ev: top * SLOT_STEP.k, act: step.act })
    // (the power play may wait for its lane: PP_LANE)
    // (FAR_SHOT: nor does he shoot from distance with a man on him; it still does not go back out)
    if (top > 0 && !(weakFar && myRoom < FAR_SHOT.roomFt) && (back > 0 || SLOT_STEP.on) && lane >= (weakFar ? FAR_SHOT.stepLane : SLOT_STEP.on ? SLOT_STEP.lane : SLOT_BACK.lane) && !me.powerPlay) {
      const shot = opts.find((o) => o.act.kind === 'shoot')
      if (shot) shot.ev = Math.max(shot.ev, top)
      else opts.push({ ev: top, act: { kind: 'shoot' } })
    }
  }
  // EN_PLAY: their net is empty and he goes for it
  if (lateEmpty(w, me, opp) && w.puck.x * a < GOAL_X - 1) {
    const last = w.left !== undefined && w.left <= EN_PLAY.lastS ? 1 / 3 : 1
    const oneUp = me.sim.goals - opp.sim.goals <= 1
    const here = emptyLook(opps, c.x, c.y, a, pressure) - (adv < 0 && !me.shorthanded ? (oneUp ? EN_PLAY.icedOne : EN_PLAY.iced) * last : 0)
    if (adv > -BLUE_X) {
      const lets = adv > BLUE_X || stableDraw(w.carrierSince, (c.player.id as string) + ':mid') < (EN_LONG.on ? EN_LONG.midP : EN_PLAY.midP)
      const scored: Option[] = lets ? [{ ev: here, act: { kind: 'shoot' } }] : []
      for (const o of opts) {
        const act = o.act
        if (act.kind === 'pass' && nearestTo(opps, act.at.x, act.at.y).d > EN_PLAY.openFt) {
          scored.push({ ev: EN_PLAY.passK * passCompletion({ x: c.x, y: c.y }, act.at, act.speed, c, opps) * emptyLook(opps, act.at.x, act.at.y, a), act })
        } else if (act.kind === 'carry' && !act.protect) {
          const q = { x: act.cmd.tx, y: act.cmd.ty }
          const tc = Math.hypot(q.x - c.x, q.y - c.y) / Math.max(sp * 0.5 + c.caps.top * 0.45, 10)
          scored.push({ ev: EN_PLAY.carryK * retention(c, q, tc, opps) * emptyLook(opps, q.x, q.y, a), act })
        }
      }
      // (between the lines: nobody lets it go who did not mean to, and with a man on him most send it deep)
      const deep = adv < BLUE_X && chkD < (scored.some((o) => o.ev >= EN_PLAY.minIn) ? EN_PLAY.midFt : EN_PLAY.outFt) && stableDraw(w.carrierSince, (c.player.id as string) + ':deep') < EN_PLAY.deepP ? opts.filter((o) => o.act.kind === 'dump') : []
      const rest = deep.length > 0 ? deep : scored.some((o) => o.ev >= EN_PLAY.minIn) ? scored : lets ? opts : opts.filter((o) => o.act.kind !== 'shoot')
      if (rest.length > 0 && rest !== opts) opts.splice(0, opts.length, ...rest)
    } else if (adv > EN_PLAY.farAdv && pressure >= EN_PLAY.farPress && laneOpen(opps, c.x, c.y, a, 0, EN_SHOT_SPEED) >= EN_PLAY.farLane &&
      stableDraw(w.carrierSince, (c.player.id as string) + ':far') < (oneUp && last === 1 ? EN_PLAY.farOne : EN_PLAY.farP)) {
      opts.length = 0
      opts.push({ ev: 1, act: { kind: 'shoot' } })
    } else if (chkD < EN_PLAY.outFt && stableDraw(w.carrierSince, (c.player.id as string) + ':out') < EN_PLAY.outP) {
      // (off the glass and down the ice, to die short of their goal line: they have to go back for it; from in front of his net the hard one)
      const at = { x: a * EN_PLAY.outX, y: (c.y >= 0 ? 1 : -1) * 40 }
      const outs = Math.hypot(c.x + a * GOAL_X, c.y) < HOUSE_CLEAR.ft ? opts.filter((o) => o.act.kind === 'dump') : []
      if (outs.length === 0) outs.push({ ev: 1, act: { kind: 'dump', at, speed: rimSpeed(c, at, EN_PLAY.outK), lift: EN_PLAY.outLift, play: 'clear' } })
      opts.length = 0
      opts.push(...outs)
    }
  }
  const choose = (act: CarrierAction): CarrierAction => {
    noteCarry(w, c, act)
    if (w.onRead) {
      const at = (q: CarrierAction): XY => (q.kind === 'pass' || q.kind === 'dump' ? q.at : q.kind === 'carry' ? { x: q.cmd.tx, y: q.cmd.ty } : c)
      const gain = (q: CarrierAction): number => dNetMe - Math.hypot(a * GOAL_X - at(q).x, at(q).y)
      w.onRead({ t: w.t, id: c.player.id as string, held: heldS, pressure, lane: laneOpen(opps, c.x, c.y, a), xg: xgAt(c.x, c.y, a), moment, strict, pp: me.powerPlay, chosen: act.kind, gain: gain(act), endFt: dNetMe - gain(act), evs: opts.map((o) => ({ kind: o.act.kind, ev: o.ev, gain: gain(o.act) })) })
    }
    return act
  }
  // Decision quality: good readers take the best option nearly every time.
  const T = (0.0004 + (1 - reading) * 0.0022 + pressure * 0.0012 * (1 - r01(m.composure))) * VAL.noise
  let best = opts[0]
  for (const o of opts) if (o.ev > best.ev) best = o
  let sum = 0
  const ws = opts.map((o) => {
    const e = Math.exp((o.ev - best.ev) / T)
    sum += e
    return e
  })
  let r = w.rng.next() * sum
  for (let i = 0; i < opts.length; i++) {
    r -= ws[i]
    if (r <= 0) {
      return choose(opts[i].act)
    }
  }
  void cur
  return choose(best.act)
}

/** The way a carry was just chosen to go (decideCarrier's commitment from a standstill). */
function noteCarry(w: World, c: Body, act: CarrierAction): void {
  if (act.kind !== 'carry') {
    w.carryDir = null
    return
  }
  const dx = act.cmd.tx - c.x
  const dy = act.cmd.ty - c.y
  const l = Math.hypot(dx, dy)
  w.carryDir = l > 1e-6 ? { by: c, dx: dx / l, dy: dy / l, t: w.t } : null
}

// ---------------------------------------------------------------------------
// Everyone else — W3 S1: plans, triggers and claims (plans.ts)
// ---------------------------------------------------------------------------

/** Pick the role table for a side with the puck at `px` (attack frame). */
function supportTable(w: World, me: Side, withPuck: boolean, px: number): RoleSpot[] {
  const opp = other(w, me)
  if (me.ot && !me.powerPlay) return withPuck ? OT_ATTACK : OT_DEFEND
  const n = me.skaters.length
  const m = opp.skaters.length
  // W3 S4: 5-on-5 the shapes come from the team's playbook (systems.ts);
  // special teams, 4-on-4 and 3-on-3 keep their own tables (S8).
  // (by strength, not head count: a change on the fly has a man too many for a moment)
  const evenFive = S4_DEV.tables && !me.powerPlay && !me.shorthanded && !me.pulled && !opp.pulled && !(n === 4 && m === 4) && n >= 5 && m >= 5
  if (withPuck) {
    if (me.powerPlay && px > BLUE_X) return n - m >= 2 ? PP_5V3 : S8_DEV.pp ? ppShape(me.playbook.pp) : powerPlay(me.tactics.specialTeams.powerPlay)
    // W3 S8: the power play's entry up the ice (drop, carry, dump), from our blue line on
    if (S8_DEV.entry && me.powerPlay && !opp.pulled && n - m === 1 && px >= -BLUE_X && px < BLUE_X) return ppEntryShape(me.team.ppEntry?.plan ?? 'carry')
    if (px < SHAPE_TUNING.breakoutX) return evenFive ? breakoutShape(me.team.breakout?.plan ?? 'up') : BREAKOUT
    if (px < BLUE_X) return evenFive ? transitionShape(PASSIVE_COUNTER.lanes && onCounter(w, me) ? 'stretch' : me.playbook.regroup, regrouping(w, me)) : TRANSITION
    if (w.t - me.entryAt < RUSH_WINDOW) return RUSH
    // 4-on-4: more ice — two D up top, two forwards working low and the slot.
    if (n === 4 && m === 4) return FOUR_ATTACK
    return px < 55 ? CYCLE_POINT : CYCLE
  }
  if (me.shorthanded && px < (S8_DEV.pkUp ? -BLUE_X : -10)) return n <= 3 ? PK_TRIANGLE : S8_DEV.pk ? pkShape(me.playbook.pk) : penaltyKill(me.tactics.specialTeams.penaltyKill)
  // W3 S8: the kill up ice - the aggressive kill forechecks, the passive one stands up at its blue line
  if (S8_DEV.pkUp && me.shorthanded && n === 4 && m === 5 && !me.pulled) return pkPresserCap(me.playbook) > 0 ? PK_UP_PRESS : PK_UP_STACK
  // (TRAP_SPRING.counterPress: the trap that has just lost it in their end - a rebound, a battle, their D on a dump-in -
  // hunts it for `retrieveS` the way a 1-2-2 would before it falls back into the 1-3-1)
  const counterPress = evenFive && TRAP_SPRING.on && TRAP_SPRING.counterPress && (me.playbook.forecheck === '1-3-1' || (TRAP_SPRING.shell && me.playbook.forecheck === '1-4')) && w.control === opp && w.t - w.possSince < TRAP_SPRING.retrieveS && w.possStartAdv < -BLUE_X
  if (px > BLUE_X) return evenFive ? (counterPress ? forecheck('1-2-2') : forecheckShape(me.playbook)) : forecheck(me.tactics.forecheck)
  // the trap holds its 1-3-1 (the shell its 1-4) until the puck is over the red line
  if (evenFive && S4_DEV.trapHold && px > 0 && FORECHECK_CAP[me.playbook.forecheck] < Infinity) return forecheckShape(me.playbook)
  if (px > -BLUE_X) return NZ_DEFENSE
  // 4-on-4 in our end: a tight box.
  if (n === 4 && m === 4) return FOUR_DEFEND
  return evenFive ? dZoneShape(me.playbook.dZone) : DZ_ZONE
}

/**
 * The neutral-zone regroup (W3 S4): a defenceman has it short of the red
 * line, or the carrier has turned back toward his own end. The forwards then
 * swing back to come again with speed (systems.ts REGROUP).
 */
function regrouping(w: World, me: Side): boolean {
  const c = w.carrier
  if (!c || w.control !== me) return false
  const cx = c.x * me.a
  if (cx > 8) return false
  return c.player.position === 'D' || c.vx * me.a < -2
}

/**
 * The shape, sticky across its thresholds: the puck must be PLAN.lineHyst ft
 * past a line (blue, red, the breakout handover, the top of the circles)
 * before the team changes shape — a puck sitting on a line no longer flips
 * five men between two tables every think.
 */
function pickTable(w: World, me: Side, withPuck: boolean): RoleSpot[] {
  const px = w.puck.x * me.a
  const t0 = supportTable(w, me, withPuck, px)
  const prev = me.team.table
  if (prev && t0 !== prev) {
    if (supportTable(w, me, withPuck, px + PLAN.lineHyst) === prev || supportTable(w, me, withPuck, px - PLAN.lineHyst) === prev) return prev as RoleSpot[]
  }
  return t0
}

const TABLE_IDS = new WeakMap<object, number>()
let tableSeq = 0
function tableId(t: readonly RoleSpot[]): number {
  const id = TABLE_IDS.get(t)
  if (id !== undefined) return id
  TABLE_IDS.set(t, ++tableSeq)
  return tableSeq
}

/** Role assignment: hysteresis on a man's current role (ft of skating it is worth keeping), and whether to solve the whole shape at once. */
export const ROLE_ASSIGN = { keep: 12, optimal: 1 }

/** Assign roles (the least total skating), with hysteresis on current roles. */
function assignRoles(me: Side, pool: Body[], table: readonly RoleSpot[], targets: Map<string, XY>): Map<Body, RoleSpot> {
  const out = new Map<Body, RoleSpot>()
  const free = new Set(pool)
  // Fewer men than roles (4-on-4, a shorthanded rush, the carrier is a D):
  // drop FORWARD roles first. The D roles are the safety valve — a table cut
  // from the end would otherwise send a defenceman to the net-front and
  // leave nobody back.
  let used: readonly RoleSpot[] = table
  if (pool.length < table.length) {
    const nD = pool.filter((b) => b.player.position === 'D').length
    let keepD = Math.min(nD, table.filter((s) => s.pos === 'D').length)
    let keepOther = pool.length - keepD
    used = table.filter((s) => {
      if (s.pos === 'D' && keepD > 0) {
        keepD--
        return true
      }
      if (s.pos !== 'D' && keepOther > 0) {
        keepOther--
        return true
      }
      return false
    })
  }
  const costOf = (b: Body, spot: RoleSpot): number => {
    const tgt = targets.get(spot.role)!
    const isD = b.player.position === 'D'
    let cost = Math.hypot(b.x - tgt.x, b.y - tgt.y)
    if (spot.pos === 'F' && isD) cost += 30
    if (spot.pos === 'D' && !isD) cost += 30
    if (me.plans.get(b)?.role === spot.role) cost -= ROLE_ASSIGN.keep
    // The GM's role and duty (docs/ROLES.md): a man sent to the net takes the
    // net-front spot, a man told to stay back takes the high one. Zero for an
    // untouched player.
    if (!isD) {
      const rs = roleShape(b.player)
      if (rs !== NEUTRAL_SHAPE) {
        if (NET_FRONT_SPOTS.has(spot.role)) cost -= ROLE_SPOT_FT * Math.log(rs.net)
        else if (HIGH_SPOTS.has(spot.role)) cost -= ROLE_SPOT_FT * Math.log(rs.high)
      }
    }
    return cost
  }
  // The shape as a whole: the assignment with the least total skating (all
  // permutations — five men at most), so nobody crosses the ice to take a
  // spot a teammate is standing next to.
  const men = [...free]
  if (ROLE_ASSIGN.optimal && men.length <= 5 && used.length <= 6 && men.length > 0 && men.length <= used.length) {
    const k = Math.min(men.length, used.length)
    let bestCost = Infinity
    let bestPick: number[] = []
    const pick: number[] = []
    const usedSpot = new Array(used.length).fill(false)
    const rec = (i: number, acc: number): void => {
      if (acc >= bestCost) return
      if (i === k) {
        bestCost = acc
        bestPick = pick.slice()
        return
      }
      for (let j = 0; j < used.length; j++) {
        if (usedSpot[j]) continue
        usedSpot[j] = true
        pick.push(j)
        rec(i + 1, acc + costOf(men[i], used[j]) + ROLE_ASSIGN.keep)
        pick.pop()
        usedSpot[j] = false
      }
    }
    rec(0, 0)
    for (let i = 0; i < k; i++) out.set(men[i], used[bestPick[i]])
    return out
  }
  for (const spot of used) {
    if (free.size === 0) break
    let best: Body | null = null
    let bc = Infinity
    for (const b of free) {
      const cost = costOf(b, spot)
      if (cost < bc) {
        bc = cost
        best = b
      }
    }
    if (best) {
      out.set(best, spot)
      free.delete(best)
    }
  }
  // Extra bodies (6 skaters vs a 5-role table) take the first role again.
  for (const b of free) out.set(b, table[0])
  return out
}

/**
 * W3 S4, the net-front screen: a shot from beyond `minShotFt` brings the
 * net-front man onto its line, `outFt` from the goal line (the goalie's
 * eyes); the box-out pair (agentSim) is the defence's answer. Calibrate.
 */
export const SCREEN = { minShotFt: 45, outFt: 6 }
/** W3 S8: a power-play shot from beyond `minFt` is taken only through a lane at least this open (laneOpen); a one-timer on the power play likewise (`oneTimer`), else he catches it. */
// (0.5 -> 0.38 with SHOT_BLOCK 1.5 -> 2.1: the same bodies in the lane as before)
export const PP_LANE = { min: 0.38, minFt: 22, oneTimer: 0.38 }
/** W3 S8: the power play's net-front man screens at least this hard (the playbook's screen is the 5-on-5 one). */
export const PP_SCREEN_K = 0.85

/**
 * W3 S4, the 2-1-2's second forechecker: with their carrier below `fromX`
 * (our attack frame), F2 sits in the lane to the carrier's nearest outlet
 * (beyond `outletX`), `laneK` of the way from the outlet to the carrier, and
 * never above `deepX` (two men in deep is what a 2-1-2 is).
 */
export const SYSTEM_HUNT = { fromX: 35, outletX: 30, laneK: 0.3, deepX: 66 }

/** Roles that own the net front (box out the man there when they cover nobody else). */
/**
 * ONE MAN GOES (Max, 2026-12-25: "why he's dragging two people ... this guy's marking him and then this guy gets pulled as well"). In our own
 * end, with a man of ours within `onFt` of their carrier, the spare man and the man in the shooting lane stay `supportFt` off him instead
 * of coming to him (5-7 ft), and the spare first takes a man of theirs within `pickFt` whom nobody has.
 * On a rush (past `rushX`) it is the defenceman within `takeFt` and not beaten by more than `beatFt` who has him, not the backchecker.
 * A defenceman with nobody of his own keeps `dFt` on the line to a spot off the near post (`postFt` out, up to `postY` over); a
 * forward goes to the middle, `midFt` out.
 */
export const ONE_GOES = { on: true, onFt: 12, supportFt: 13, pickFt: 24, dFt: 18, postFt: 9, postY: 6, rushX: 0, takeFt: 11, beatFt: 3, midFt: 24 }

export const NET_ROLES = new Set(['DZ_WD', 'PK_NET', 'PK_LOW_W', 'PK3_LOW_W', 'B4_LOW_W', 'OT_SLOT'])

/** Distance from p to the segment a→b. */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const L2 = dx * dx + dy * dy
  const s = L2 > 1e-9 ? clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1) : 0
  return Math.hypot(px - (ax + dx * s), py - (ay + dy * s))
}

/** Track where (and since when) a man has been standing: a move of more than 2.5 ft restarts it. */
function noteStill(p: Plan, b: Body, t: number): void {
  if (Math.hypot(b.x - p.stillX, b.y - p.stillY) > 2.5) {
    p.stillX = b.x
    p.stillY = b.y
    p.stillSince = t
  }
}

/**
 * Support: get open. Around his role spot a man picks the point with the most
 * room and the clearest lane from the carrier, and skates to it; he holds the
 * pick (PLAN.openHoldS) unless another is clearly better, and a man who has
 * been standing PLAN.idleS seconds moves on to the next best (no idling in
 * the slot). This replaces the old drift loops: motion with a purpose.
 */
function getOpen(w: World, me: Side, opps: readonly Body[], b: Body, base: XY, carrier: XY, lateralOnly: boolean): XY {
  const p = planOf(me.plans, b, w.t)
  const st = PLAN.openStep
  const cands = lateralOnly
    ? [{ dx: 0, dy: 0 }, { dx: 0, dy: 8 }, { dx: 0, dy: -8 }]
    : [{ dx: 0, dy: 0 }, { dx: st, dy: 0 }, { dx: -st, dy: 0 }, { dx: 0, dy: st }, { dx: 0, dy: -st }]
  const score = (c: { dx: number; dy: number }): number => {
    const x = base.x + c.dx
    const y = base.y + c.dy
    let room = 14
    let lane = 10
    for (const o of opps) {
      room = Math.min(room, Math.hypot(o.x - x, o.y - y))
      lane = Math.min(lane, segDist(o.x, o.y, carrier.x, carrier.y, x, y))
    }
    return room + lane * 0.5 - 0.12 * Math.hypot(x - b.x, y - b.y)
  }
  noteStill(p, b, w.t)
  const idle = w.t - p.stillSince > PLAN.supportIdleS
  const cur = p.open
  let best = cands[0]
  let bs = -Infinity
  for (const c of cands) {
    // Idle: move on — to open ice a real stride away, not the spot he is on.
    if (idle && Math.hypot(base.x + c.dx - b.x, base.y + c.dy - b.y) < 5) continue
    const s = score(c)
    if (s > bs) {
      bs = s
      best = c
    }
  }
  if (!cur || idle || (bs > score(cur) + PLAN.openMargin && w.t - cur.at >= PLAN.openHoldS)) {
    p.open = { dx: best.dx, dy: best.dy, at: w.t }
    if (idle) p.stillSince = w.t
  }
  return { x: base.x + p.open!.dx, y: base.y + p.open!.dy }
}

export interface ThinkOut {
  cmds: Map<Body, MoveCmd>
  /** Defender attempting a poke check this think. */
  pokes: Body[]
}

/**
 * Orders for every skater on `me` except the carrier (who is decided by
 * decideCarrier), given the current world.
 */
export function thinkSide(w: World, me: Side, out: ThinkOut): void {
  thinkSideCore(w, me, out)
  if (TRAP_SPRING.on) trapSpring(w, me, out)
  if (EN_LAST.on) lastManBack(w, me, out)
  if (HIGH_BLOCK.on && w.loading) stepIn(w, me, w.loading, out)
}

/** HIGH_BLOCK: he is loading a long one. Whoever is out in front of him and near his line goes onto it, flat out, stick first. */
function stepIn(w: World, me: Side, c: Body, out: ThinkOut): void {
  const opp = other(w, me)
  if (w.carrier !== c || !opp.skaters.includes(c) || c.x * opp.a < BLUE_X || me.pulled) return
  const nx = opp.a * GOAL_X
  const L = Math.hypot(nx - c.x, c.y)
  if (L < HIGH_BLOCK.minFt) return
  const lx = (nx - c.x) / L, ly = -c.y / L
  const near: { b: Body; d: number; s1: number }[] = []
  for (const b of me.skaters) {
    if (b.stun > 0 || me.leaving.has(b)) continue
    const s1 = (b.x - c.x) * lx + (b.y - c.y) * ly
    const d = Math.abs(-(b.x - c.x) * ly + (b.y - c.y) * lx)
    if (s1 < 3 || L - s1 < HIGH_BLOCK.frontFt || d > HIGH_BLOCK.loadFt) continue
    // (a man of theirs in front of the net with him: he does not leave him)
    if (opp.skaters.some((o) => o !== c && Math.hypot(o.x - nx, o.y) < HIGH_BLOCK.minFt && Math.hypot(o.x - b.x, o.y - b.y) < 6)) continue
    near.push({ b, d, s1 })
  }
  near.sort((p, q) => p.d - q.d)
  for (const { b, s1 } of near.slice(0, HIGH_BLOCK.men)) {
    out.cmds.set(b, { tx: c.x + lx * s1, ty: c.y + ly * s1, speed: b.caps.top, arrive: true, urgency: 1, faceX: c.x, faceY: c.y })
  }
}

/**
 * THE TRAP SPRINGS (docs/COUNTERS.md, agent balance): a 1-3-1 sits back and lets them come, and when the carrier
 * reaches the three men across the neutral zone the nearest of them jumps him with the man on the puck - two on the
 * carrier, the middle taken away, so he has to chip it in or lose it. Before this the three across only held their
 * spots, the carrier skated round them, and the trap gave up MORE carried entries than a 1-2-2 (71 a game to 58).
 * `retrieveS` (1.5 -> 2.5 on 29 December): how long F1 stays on the D who picks it up deep, before he falls back to the top of the circles. At 1.5
 * every club walked out of its own end against a trap and the trap won nothing back for it: speed beat it 57%, possession 60%, a two-way club
 * 55%. At 4 it was better against everybody, the clubs that should beat a trap included.
 * Even strength only; never the kill or the power play.
 */
export const TRAP_SPRING = { on: true, shell: true, shellFromX: 2, counterPress: true, lanes: true, laneAreaFt: 30, laneK: 0.3, laneUpFt: 12, retrieveS: 2.5, standUpK: 0.55, standUpFt: 20, standUpBackFt: 3, fromX: 34, toX: -27, reachFt: 26, insideFt: 3, behindFt: 8 }

/**
 * THE COUNTER (docs/COUNTERS.md, agent balance): what a passive team sits back for. When the 1-3-1 or the 1-4 wins the
 * puck with their men caught up ice (`fromAdv` or farther from its own net), for `windowS` the team goes: the carrier
 * skates it or moves it instead of dumping it back, and the wingers take the stretch lanes. Even strength only.
 */
export const PASSIVE_COUNTER = { on: true, windowS: 12, fromAdv: -90, carryK: 1.4, passK: 1.2, dumpK: 0.6, lanes: true }

/** A 1-3-1 or 1-4 side at even strength. */
function passiveEven(w: World, me: Side): boolean {
  const plan = me.playbook.forecheck
  if (plan !== '1-3-1' && plan !== '1-4') return false
  return !me.powerPlay && !me.shorthanded && !me.ot && !me.pulled && !other(w, me).pulled
}

function onCounter(w: World, me: Side): boolean {
  if (!PASSIVE_COUNTER.on || w.control !== me || w.t - w.possSince > PASSIVE_COUNTER.windowS || w.possStartAdv < PASSIVE_COUNTER.fromAdv) return false
  // (the play has turned back: the counter is over and he regroups the way his coach has it)
  return passiveEven(w, me) && !regrouping(w, me)
}

/** A carrier reading a set trap in front of him (decideCarrier): `setN` of theirs between him and their blue line (+ `behindLineFt`). */
export const TRAP_READ = { on: true, setN: 3, behindLineFt: 6, k: 1.3 }

/** The trap's wide men (systems.ts TRAP_131): each takes the outlet on his side. */
const TRAP_LANE_ROLES = new Set(['T_STRONG', 'T_WEAK'])

function trapSpring(w: World, me: Side, out: ThinkOut): void {
  const opp = other(w, me)
  const c = w.carrier
  const shell = me.playbook.forecheck === '1-4'
  if (!c || w.control !== opp || (me.playbook.forecheck !== '1-3-1' && !(shell && TRAP_SPRING.shell))) return
  if (me.powerPlay || me.shorthanded || me.ot || me.pulled || opp.pulled || me.skaters.length < 5 || opp.skaters.length < 5) return
  const a = me.a
  const cx = c.x * a
  if (cx > (shell ? TRAP_SPRING.shellFromX : TRAP_SPRING.fromX) || cx < TRAP_SPRING.toX) return
  let best: Body | null = null
  let bd = TRAP_SPRING.reachFt
  for (const b of me.skaters) {
    if (b === me.presser || me.leaving.has(b) || b.player.position === 'D') continue
    if (b.x * a > cx + TRAP_SPRING.behindFt) continue
    const d = Math.hypot(b.x - c.x, b.y - c.y)
    if (d < bd) {
      bd = d
      best = b
    }
  }
  if (!best) return
  const sy = c.y >= 0 ? 1 : -1
  out.cmds.set(best, {
    tx: c.x + c.vx * 0.3 - a * 2,
    ty: c.y + c.vy * 0.3 - sy * TRAP_SPRING.insideFt,
    speed: best.caps.top,
    arrive: false,
    urgency: 1,
    faceX: c.x,
    faceY: c.y
  })
  me.roles.set(best, 'TRAP')
  if (Math.hypot(best.x - w.puck.x, best.y - w.puck.y) < REACH && !out.pokes.includes(best)) out.pokes.push(best)
}

function thinkSideCore(w: World, me: Side, out: ThinkOut): void {
  const opp = other(w, me)
  const a = me.a
  const puck = w.puck
  const carrier = w.carrier
  const tp = me.team
  const plans = me.plans
  const weHaveIt = w.control === me && carrier !== null
  const theyHaveIt = w.control === opp && carrier !== null
  const loose = carrier === null
  // Shape follows the last team in control while the puck is loose/in flight.
  const shapeWithPuck = weHaveIt || (loose && (w.flightSide ?? w.lastTouch) === me)
  // The strong side is sticky: it flips only once the puck is well across the
  // middle (a puck on the dot line used to mirror the whole shape every think).
  if (Math.abs(puck.y) > PLAN.strongFlipFt) tp.strong = puck.y > 0 ? 1 : -1
  const side = tp.strong
  // W3 S4: each possession runs one breakout from the playbook, drawn when it starts.
  if (weHaveIt && tp.breakout?.poss !== w.possSince) tp.breakout = { plan: pickBreakout(me.playbook, Math.round(w.possSince * 20) * 2 + (a > 0 ? 1 : 0)), poss: w.possSince }
  // W3 S8: each power-play rush up the ice runs one entry from the playbook (drop, carry, dump)
  if (S8_DEV.entry && weHaveIt && me.powerPlay && tp.ppEntry?.poss !== w.possSince) tp.ppEntry = { plan: pickPpEntry(me.playbook, Math.round(w.possSince * 20) * 2 + (a > 0 ? 1 : 0)), poss: w.possSince }

  for (const b of [...plans.keys()]) if (!me.skaters.includes(b)) plans.delete(b)
  for (const b of me.leaving) setJob(plans, b, w.t, 'change')
  if (carrier && me.skaters.includes(carrier)) setJob(plans, carrier, w.t, 'carry')

  const pool = me.skaters.filter((b) => b !== carrier && !me.leaving.has(b))
  const cmds = out.cmds

  // The D safety line (x in OUR attack frame): goal-side of every attacker's
  // projected position, with a gap that grows with his speed toward our net.
  let safety = Infinity
  /** GAP_PLAY: on the rush each D has his own line - what he needs depends on how well he is matching their speed. */
  const rushSafety = new Map<Body, number>()
  let tightD: Body | null = null
  let outnumbered = false
  // (Also while the puck is loose outside their zone — not a pass of ours in
  // flight, not a rebound they must keep in: a D does not leave the goal side for a
  // puck nobody has yet — the other team may get to it first.)
  const holdBack = S9_DEV.holdBack && weHaveIt && Math.abs(puck.x) < BLUE_X
  const guard = !shapeWithPuck || (loose && (D_SAFETY.looseGuard === 1 || (D_SAFETY.looseGuard === 2 && w.passTo === null && puck.x * a < BLUE_X))) || holdBack
  if (holdBack) {
    for (const o of opp.skaters) {
      const ox = o.x * a
      if (ox >= puck.x * a) continue
      const vIn = Math.min(0, o.vx * a)
      safety = Math.min(safety, ox + vIn * D_SAFETY.holdLook - D_SAFETY.holdGap)
    }
  } else if (guard) {
    // W3 S9: the longer read (rushLook) is the rush defence's, outside our zone; in it (the kill, D-zone coverage) the S8 read stands
    const lookS = S9_DEV.rushLook && puck.x * a > -BLUE_X ? D_SAFETY.rushLook : D_SAFETY.look
    for (const o of opp.skaters) {
      const ox = o.x * a
      const vIn = Math.min(0, o.vx * a)
      safety = Math.min(safety, ox + vIn * lookS - (D_SAFETY.gap - vIn * D_SAFETY.gapPerV))
    }
    // (not shorthanded: the kill keeps the shape and the pressure its system calls for, W3 S8)
    const kill = me.shorthanded
    if (GAP_PLAY.on && (!kill || (PK_GAP.on && !me.ot && !opp.pulled && puck.x * a > -BLUE_X)) && puck.x * a > -GAP_PLAY.holdToFt) {
      // (the D on the puck's side is the tight one; his partner is the safety valve, `partnerFt` deeper and on the old, longer read)
      tightD = me.skaters.filter((b) => b.player.position === 'D').sort((p, q) => Math.hypot(p.x - puck.x, p.y - puck.y) - Math.hypot(q.x - puck.x, q.y - puck.y) + (p === me.presser ? -10 : q === me.presser ? 10 : 0))[0] ?? null
      // (outnumbered - more of them on the rush than men of ours goal-side of the puck: he gives ground on the old, deeper line and
      // keeps the middle, no gamble on a tight gap)
      const px = puck.x * a
      const goalSide = me.skaters.filter((q) => q.stun <= 0 && !me.leaving.has(q) && q.x * a < px - 2).length
      const rushers = opp.skaters.filter((o) => !opp.leaving.has(o) && o.x * a < px + GAP_PLAY.trailFt).length
      const covered = kill ? goalSide >= PK_GAP.men && goalSide >= rushers - PK_GAP.spare : goalSide >= rushers
      outnumbered = !covered
      const pS = kill ? PK_GAP.partnerS : GAP_PLAY.partnerS, pFt = kill ? PK_GAP.partnerFt : GAP_PLAY.partnerFt, room = kill ? PK_GAP.roomFt : 0
      for (const b of me.skaters) {
        if (b.player.position !== 'D') continue
        let line = Infinity
        for (const o of opp.skaters) if (!opp.leaving.has(o)) line = Math.min(line, o.x * a + Math.min(0, o.vx * a) * (b === tightD ? GAP_PLAY.leadS : pS) - gapNeed(b, o, a) - room - (b === tightD ? 0 : pFt))
        rushSafety.set(b, covered || !GAP_PLAY.numbers ? Math.max(line, safety) : safety)
      }
    }
    // A chip or rim coming up the ice: the D meet it from the goal side
    // (facing it), never chase it from behind with a winger on their heels.
    const pIn = Math.min(0, puck.vx * a)
    if (loose && pIn < -8) safety = Math.min(safety, puck.x * a + pIn * D_SAFETY.look * 0.5 - D_SAFETY.gap)
  }

  // --- Loose puck: the man with the earliest intercept races it.
  const chasers = new Set<Body>()
  /** Their pass we cannot beat to the puck: we play the man it is going to. */
  let receiver: Body | null = null
  if (loose) {
    // Read the puck's path: every skater finds the earliest point on it he
    // can get to first (an intercept — cutting off a rim, stepping up to keep
    // a chip in at the line), and the man with the earliest intercept goes.
    const psp = Math.hypot(puck.vx, puck.vy)
    // W3 S6: the real path (puckPath.ts: the sim's own puck physics, round the
    // corners and off the end boards and the glass), not a straight slide
    // clamped at the boards. The S5 straight path is kept behind S6_DEV.path.
    const pp = S6_DEV.path ? sharedPath(w) : null
    const path = (t: number): XY => {
      if (pp) {
        const q = pathAt(pp, t)
        const h = boardsClamp(q.x, q.y, 1.5)
        return { x: h.x, y: h.y }
      }
      if (psp < 0.5) return { x: puck.x, y: puck.y }
      const tt = Math.min(t, psp / 4.5)
      const d = psp * tt - 0.5 * 4.5 * tt * tt
      const h = boardsClamp(puck.x + (puck.vx / psp) * d, puck.y + (puck.vy / psp) * d, 1.5)
      return { x: h.x, y: h.y }
    }
    const intercept = (b: Body): { t: number; p: XY } => {
      for (let t = 0; t <= 2.4; t += 0.15) {
        // a puck in the air above the sticks cannot be played there (S6)
        if (pp && pathZ(pp, t) > 3) continue
        const p = path(t)
        if ((pp ? stickTime(b, p.x, p.y) : reachTime(b, p.x, p.y) - REACH / Math.max(b.caps.top, 1)) <= t) return { t, p }
      }
      const p = path(2.4)
      return { t: 2.4 + reachTime(b, p.x, p.y), p }
    }
    const eligible = pool.filter((b) => !(w.delayedOffside === me && b.x * a > BLUE_X - 1))
    const icpt = new Map(eligible.map((b) => [b, intercept(b)] as [Body, { t: number; p: XY }]))
    const sorted = [...eligible].sort((p, q) => icpt.get(p)!.t - icpt.get(q)!.t)
    // A defenceman steps up for a loose puck above the safety line only when
    // he wins it clearly; otherwise the chip gets by him and he's beaten.
    // (Their fastest man's intercept is the race he'd lose.)
    let theirBest = Infinity
    if (!shapeWithPuck || loose) for (const o of opp.skaters) theirBest = Math.min(theirBest, intercept(o).t)
    const mayChase = (b: Body): boolean => {
      // (EN_PLAY: the leaders do not go up the ice after a puck they may not get; the side with its goalie out goes for every one it can)
      if (lateEmpty(w, me, opp) && icpt.get(b)!.p.x * a > EN_PLAY.sitX && icpt.get(b)!.t + EN_PLAY.sitS >= theirBest) return false
      if (lateEmpty(w, opp, me) && guard && b.player.position === 'D') return icpt.get(b)!.p.x * a <= safety || icpt.get(b)!.t + EN_PLAY.stepS < theirBest
      if (b.player.position !== 'D' || !guard) return true
      const ip = icpt.get(b)!
      if (ip.p.x * a <= safety) return true
      // (KEEP_IN: in their zone the point man holds a rim or a wide shot in at the line when he is there first - the 1.3 s margin is
      // for a chip past him in open ice; not with nobody of ours behind the play)
      if (KEEP_IN.on && ip.p.x * a > BLUE_X && b.x * a > BLUE_X - 4 && me.skaters.some((q) => q !== b && q.player.position === 'D' && q.x * a < ip.p.x * a + 2)) return ip.t + KEEP_IN.marginS < theirBest
      return ip.t + D_SAFETY.stepUpMargin < theirBest
    }
    if (w.passTo && sorted.includes(w.passTo)) {
      // The intended receiver meets the pass.
      chasers.add(w.passTo)
    } else {
      let first = sorted.find(mayChase)
      // The race is claimed: the man already going keeps it unless another is clearly first.
      const prev = tp.chaser
      if (first && prev && prev !== first && icpt.has(prev) && mayChase(prev) && icpt.get(prev)!.t <= icpt.get(first)!.t + PLAN.chaseKeepS) first = prev
      // W3 S6 (owner: "players ignoring a puck right in front of them"): a
      // puck he can have on his stick in a beat is his to play, whoever had
      // the claim and whatever the D safety line says - nobody skates past a
      // puck at his feet.
      if (S6_DEV.atFeet) {
        // at his feet: the puck's path comes within stick reach of where he
        // is going within atFeetS (by distance - the intercept time's reach
        // correction is too crude for a man standing next to it)
        const feetT = (b: Body): number => {
          for (let t = 0; t <= PUCK_PLAY.atFeetS + 1e-9; t += 0.1) {
            if (pp && pathZ(pp, t) > 3) continue
            const q = path(t)
            if (Math.hypot(b.x + b.vx * t - q.x, b.y + b.vy * t - q.y) <= REACH) return t
          }
          return Infinity
        }
        let feet: Body | undefined
        let ft = Infinity
        for (const b of eligible) {
          const t = feetT(b)
          if (t < ft || (t === ft && feet && Math.hypot(b.x - puck.x, b.y - puck.y) < Math.hypot(feet.x - puck.x, feet.y - puck.y))) {
            ft = t
            feet = b
          }
        }
        // the man already on it keeps it while the puck is at his feet too (no flip-flopping claim)
        if (prev && prev === first && feetT(prev) < Infinity) feet = prev
        if (feet && feet !== first && ft < Infinity && (!first || icpt.get(first)!.t > ft + PUCK_PLAY.atFeetMargin)) first = feet
      }
      // Their pass in flight: race it only when we get there about when their
      // receiver does. Otherwise nobody chases a puck that is already his — we
      // play the man (W3-LOG: a D skating off to the far boards after a pass
      // that was never his).
      if (first && w.passTo && opp.skaters.includes(w.passTo) && icpt.get(first)!.t >= intercept(w.passTo).t + PLAN.contestS) {
        receiver = w.passTo
        first = undefined
      }
      if (first) chasers.add(first)
    }
    tp.chaser = chasers.size > 0 ? [...chasers][0] : null
    for (const b of chasers) {
      const ip = icpt.get(b)?.p ?? { x: puck.x, y: puck.y }
      let tx = ip.x
      let ty = ip.y
      let stride = false
      // A pass led to a man in motion: if he keeps skating his line the puck
      // meets him (it was aimed where he'd be) — he takes it in stride instead
      // of pulling up on the intercept point to wait for it.
      if (b === w.passTo && speedOf(b) > 6) {
        let miss = Infinity
        for (let tt = 0; tt <= 1.2; tt += 0.05) {
          const pp = path(tt)
          miss = Math.min(miss, Math.hypot(pp.x - (b.x + b.vx * tt), pp.y - (b.y + b.vy * tt)))
        }
        if (miss < VAL.keepRoute) {
          tx = b.x + b.vx
          ty = b.y + b.vy
          stride = true
        }
      }
      let h: XY = boardsClamp(tx, ty, 1.5)
      // A puck behind the net, a man in front of it: he goes round the post,
      // not into the back of the cage (two chasers pushing on the net while
      // the puck sits behind it, everybody else waiting, was a stall).
      const gx = Math.sign(h.x) * GOAL_X
      if (Math.abs(h.x) > GOAL_X - 0.5 && Math.abs(b.x) < GOAL_X + 0.5 && Math.sign(b.x) === Math.sign(h.x) && Math.abs(h.y) < 7 && Math.abs(b.y) < 9) {
        const sy = Math.abs(b.y) > 1 ? Math.sign(b.y) : Math.sign(h.y || 1)
        let wp = { x: gx + Math.sign(gx) * 1.5, y: sy * 7.5 }
        // W3 S6: wedged in the crease between the goalie and the cage: step out
        // to the side in front of the goal line first (he pressed on the cage
        // while the puck sat behind it)
        if (S6_DEV.atFeet && Math.abs(b.y) < 5.5 && Math.abs(b.x) > GOAL_X - 4) wp = { x: gx - Math.sign(gx) * 2.5, y: sy * 8 }
        if (Math.hypot(wp.x - b.x, wp.y - b.y) > 2) h = wp
      }
      const far = Math.hypot(h.x - b.x, h.y - b.y) > 45
      // FACE_PLAY: body orientation on the way to the puck
      let face: { faceX: number; faceY: number } | Record<string, never> = {}
      if (FACE_PLAY.on) {
        const dx = h.x - b.x
        const dy = h.y - b.y
        const dd = Math.hypot(dx, dy)
        if (b === w.passTo) {
          // the receiver: chest to the puck coming at him - or, skating away from it, his blade side open to it
          const qx = puck.x - b.x
          const qy = puck.y - b.y
          const q = Math.max(Math.hypot(qx, qy), 0.1)
          const sp = speedOf(b)
          const away = sp > 6 && (b.vx * qx + b.vy * qy) / (sp * q) < -0.3
          if (w.oneTimerFor === b) {
            // a one-timer: the stance between the pass and the net (owner: "the player isn't facing the net" - square to the
            // passer, 48% of one-timers left over 90 deg off the shot line)
            const nx = a * GOAL_X - b.x
            const ny = -b.y
            const n = Math.max(Math.hypot(nx, ny), 0.1)
            const ux = qx / q + (nx / n) * FACE_PLAY.otNetK
            const uy = qy / q + (ny / n) * FACE_PLAY.otNetK
            const u = Math.max(Math.hypot(ux, uy), 0.1)
            face = { faceX: b.x + (ux / u) * 10, faceY: b.y + (uy / u) * 10 }
          } else if (!away) face = { faceX: puck.x, faceY: puck.y }
          else {
            // halfway between where he skates and the puck, on his forehand side of his line
            const ux = b.vx / sp + qx / q
            const uy = b.vy / sp + qy / q
            const u = Math.max(Math.hypot(ux, uy), 0.1)
            face = { faceX: b.x + (ux / u) * 10, faceY: b.y + (uy / u) * 10 }
          }
        } else if (dd < FACE_PLAY.openFt && dd > 1) {
          // a loose puck: he opens up toward the ice (up-ice, the middle) as he gets to it, so he collects it on his
          // blade and can turn up with it - not nose to the boards with his back to the play
          const ux = dx / dd
          const uy = dy / dd
          const ox = a * 30 - h.x
          const oy = -h.y * 0.5
          const o = Math.max(Math.hypot(ox, oy), 1)
          const k = FACE_PLAY.openK * (1 - dd / FACE_PLAY.openFt)
          let fx = ux + (ox / o) * k
          let fy = uy + (oy / o) * k
          const fl = Math.max(Math.hypot(fx, fy), 1e-6)
          fx /= fl
          fy /= fl
          // (never more than openMaxRad off his line to it: he still skates to it, side-on at most)
          const off = Math.acos(clamp(fx * ux + fy * uy, -1, 1))
          if (off > FACE_PLAY.openMaxRad) {
            const sgn = Math.sign(ux * fy - uy * fx) || 1
            const a2 = Math.atan2(uy, ux) + sgn * FACE_PLAY.openMaxRad
            fx = Math.cos(a2)
            fy = Math.sin(a2)
          }
          face = { faceX: b.x + fx * 10, faceY: b.y + fy * 10 }
          // (he steers his BLADE onto it: the body goes to the spot a blade-length short of it along his facing)
          h = { x: h.x - fx * CARRY_AHEAD_FT * 0.8, y: h.y - fy * CARRY_AHEAD_FT * 0.8 }
        }
      }
      cmds.set(b, { tx: h.x, ty: h.y, speed: stride && PASS_PLAY.on ? speedOf(b) : b.caps.top * (far ? 1 : 0.9), arrive: false, urgency: 1, ...face })
      me.roles.set(b, 'CHASE')
      setJob(plans, b, w.t, 'chase', null, 'CHASE')
    }
  } else tp.chaser = null

  // --- The threat: their carrier, or the man their pass is going to.
  const threat: Body | null = theyHaveIt ? carrier : receiver
  const ownNetX = -a * GOAL_X
  let presser: Body | null = null
  // An odd-man rush with one man back: he plays the pass, not the carrier.
  let lone: Body | null = null
  let second: Body | null = null
  if (threat) {
    const tx = threat.x * a
    if (tx < 15 && tx > -70 && threat.vx * a < -4 && !me.shorthanded && !me.ot) {
      const back = pool.filter((b) => !chasers.has(b) && b.x * a < tx - 3)
      const rush = opp.skaters.filter((o) => o !== threat && o.x * a < tx + 12 && o.x * a > -82 && o.vx * a < 0)
      if (back.length === 1 && rush.length >= 1) {
        lone = back[0]
        second = rush.reduce((p, q) => (q.x * a < p.x * a ? q : p))
      }
    }
    // The man closest to him, right there, takes him (a man fresh off the
    // bench included: he reads the puck before he looks for his spot).
    let near: Body | null = null
    let nd = Infinity
    for (const b of pool) {
      if (chasers.has(b) || b === lone) continue
      const d = Math.hypot(b.x - threat.x, b.y - threat.y)
      if (d < nd) {
        nd = d
        near = b
      }
    }
    // (ONE_GOES: he comes down the wall with a backchecker on his hip and our defenceman beside him, and the three skated in together: the
    // backchecker was nearest and had him, the defenceman went to a spot that hangs on the puck. The defenceman takes him, the other
    // lets him go and has the middle.)
    if (ONE_GOES.on && near && nd < PLAN.engageFt && near.player.position !== 'D' && tx < ONE_GOES.rushX && threat.vx * a < -8 && !me.shorthanded) {
      let dman: Body | null = null
      let dd = ONE_GOES.takeFt
      for (const b of pool) {
        if (chasers.has(b) || b === lone || b.player.position !== 'D' || (b.x - threat.x) * -a < -ONE_GOES.beatFt || b.stun > 0) continue
        const d = Math.hypot(b.x - threat.x, b.y - threat.y)
        if (d < dd) {
          dd = d
          dman = b
        }
      }
      if (dman) near = dman
    }
    const boxed = LATE_MAN.on && LATE_MAN.near && !me.shorthanded && -tx > LATE_MAN.edge && -tx < HOUSE.advIn && Math.abs(threat.y) < HOUSE.halfW
    // SLOT_SIDE: the man at our net front does not go out to a carrier the others can still take
    const outside = SLOT_SIDE.on && !me.shorthanded && !me.powerPlay && !opp.pulled && tx < -BLUE_X && !(-tx > LATE_MAN.edge && Math.abs(threat.y) < HOUSE.halfW)
    const atHome = (b: Body): boolean => outside && Math.hypot(b.x - ownNetX, b.y) < SLOT_SIDE.homeFt && Math.hypot(threat.x - ownNetX, threat.y) > SLOT_SIDE.homeFt + 8
    if (near && atHome(near)) {
      let alt: Body | null = null
      let ad = SLOT_SIDE.otherFt
      for (const b of pool) {
        // (goal side of him: a man he has gone past does not count)
        if (chasers.has(b) || b === lone || atHome(b) || (b.x - threat.x) * -a < -3) continue
        const d = Math.hypot(b.x - threat.x, b.y - threat.y)
        if (d < ad) {
          ad = d
          alt = b
        }
      }
      if (alt) {
        near = alt
        nd = Math.min(ad, PLAN.engageFt - 0.1)
      }
    }
    if (near && (nd < PLAN.engageFt || boxed)) presser = near
    else if (GAP_PLAY.on && tightD && pool.includes(tightD) && !chasers.has(tightD) && tightD !== lone && threat.vx * a < -6 && tx < 5 && tx > -GAP_PLAY.holdToFt && !me.shorthanded && (tightD.x - threat.x) * -a > 0 && Math.hypot(tightD.x - threat.x, tightD.y - threat.y) < GAP_PLAY.takeFt) presser = tightD
    else if (!lone) {
      const pinchMore = STYLE_PRICE.pinch && !me.powerPlay && !me.shorthanded ? me.playbook.pinch - STYLE_PRICE.pinchRef : 0
      let bestT = Infinity
      for (const b of pool) {
        if (chasers.has(b) || b === lone) continue
        let tt = reachTime(b, threat.x, threat.y)
        // Men already between the carrier and our net are better pressers; a
        // man chasing from behind can't stop him (he backchecks instead).
        if ((b.x - threat.x) * -a > 0) tt -= 0.3
        else tt += 0.9
        // Deep in their end the forwards forecheck (F1) and the D hold the line.
        // A D may pinch down the wall to the top of the circles, never below
        // it (a D chasing into their corner leaves nobody back).
        if (b.player.position === 'D' && threat.x * a > 10) tt += 0.7 - pinchMore * STYLE_PRICE.pinchS
        if (b.player.position === 'D' && threat.x * a > D_SAFETY.pinchMaxX + pinchMore * STYLE_PRICE.pinchFt + (me.surge ? SURGE.pinchFt : 0) + roleShape(b.player).pinchFt && pool.some((q) => q.player.position !== 'D' && !chasers.has(q))) continue
        if (b === me.presser) tt -= 0.4
        // (GAP_PLAY: the D who has him through the neutral zone keeps him over the line, he does not peel off to a spot at the net)
        if (b === tightD && theyHaveIt && tx < 15 && threat.vx * a < -6 && (b.x - threat.x) * -a > -2) tt -= GAP_PLAY.keepS
        if (tt < bestT) {
          bestT = tt
          presser = b
        }
      }
    }
  }
  // W3 S8, the kill in our zone: the man nearest the puck is on it - the
  // passive kill only when it is in his area (on the perimeter the shape
  // holds and the puck stays outside), the aggressive kill further out.
  const pkZone = S8_DEV.pk && me.shorthanded && me.skaters.length >= 4 && threat !== null && threat.x * a < -BLUE_X
  const pkAggr = me.playbook.pkPressure >= PK_PRESSURE_AGGRESSIVE
  if (pkZone && threat) {
    let near: Body | null = null
    let nd = Infinity
    for (const b of pool) {
      if (chasers.has(b)) continue
      const d = Math.hypot(b.x - threat.x, b.y - threat.y) - (b === me.presser ? 3 : 0)
      if (d < nd) {
        nd = d
        near = b
      }
    }
    const perimeter = Math.hypot(ownNetX - threat.x, threat.y) > PK_PLAY.perimeterFt
    presser = near && (!perimeter || nd < (pkAggr ? PK_PLAY.areaAggressiveFt : PK_PLAY.areaFt)) ? near : null
    lone = null
    second = null
  }
  me.presser = presser
  if (presser && threat) {
    const cx = threat.x
    const cy = threat.y
    const dNet = Math.hypot(ownNetX - cx, -cy)
    const ux = (ownNetX - cx) / Math.max(dNet, 1)
    const uy = -cy / Math.max(dNet, 1)
    const cAdvForUs = cx * a // carrier position in OUR attack frame
    // (a surge is the forecheck: the extra pressure is in their end only)
    const ppBase = me.tactics.puckPressure ?? 0.5
    const trapEven = me.playbook.forecheck === '1-3-1' && !me.powerPlay && !me.shorthanded && !me.ot && !opp.pulled
    // (TRAP_SPRING.retrieveS: the trap's F1 goes in on a retrieval - their D picking up a puck deep in their end - to
    // turn him to one side, then falls back to the top of the circles)
    const retrieval = TRAP_SPRING.on && (trapEven || (TRAP_SPRING.shell && me.playbook.forecheck === '1-4' && !me.powerPlay && !me.shorthanded && !me.ot && !opp.pulled)) && theyHaveIt && w.t - w.possSince < TRAP_SPRING.retrieveS && w.possStartAdv < -BLUE_X
    const ppSet = cAdvForUs < -BLUE_X ? Math.max(ppBase, PASSIVE_PLAY.ppOwnFloor)
      : (trapEven && cAdvForUs <= BLUE_X) || retrieval ? Math.max(ppBase, PASSIVE_PLAY.trapNz) : ppBase
    const pp = clamp(ppSet + (me.surge && cAdvForUs > BLUE_X ? SURGE.pressure : 0), 0, 1)
    const gc = me.tactics.gapControl ?? 0.5
    const isD = presser.player.position === 'D'
    const behind = (presser.x - cx) * a > 2
    const dP = Math.hypot(presser.x - cx, presser.y - cy)
    // W3 S4: how deep this forecheck sends F1 (the trap steers from the top of
    // the circles, the shell waits at their blue line; 2-1-2 / 1-2-2 go in).
    const fcCap = S4_DEV.trapHold && !me.powerPlay && !me.shorthanded && !me.ot && !opp.pulled && !retrieval ? FORECHECK_CAP[me.playbook.forecheck] : Infinity
    // W3 S8: the passive kill's man on the puck goes no further than the red line
    const pkCap = S8_DEV.pkUp && me.shorthanded && !pkZone ? pkPresserCap(me.playbook) : Infinity
    if (pkCap < Infinity && cAdvForUs > pkCap - 3) {
      cmds.set(presser, { tx: a * (pkCap - 4), ty: clamp(cy * 0.4, -18, 18), speed: presser.caps.top * 0.85, arrive: true, urgency: 0.8, faceX: cx, faceY: cy })
    } else if (cAdvForUs > fcCap - 3 && cAdvForUs > BLUE_X) {
      // Contain: hold the middle at the cap, shaded to the puck side, facing
      // him — make him come up the ice into the system, take the middle away.
      cmds.set(presser, { tx: a * fcCap, ty: clamp(cy * 0.45, -22, 22), speed: presser.caps.top * 0.85, arrive: true, urgency: 0.8, faceX: cx, faceY: cy })
    } else if (behind && dP < 16 && cAdvForUs < BLUE_X) {
      // On him from behind (the backcheck on the puck): skate onto his hip,
      // stick on the puck — don't circle round to get in front.
      cmds.set(presser, { tx: cx + threat.vx * 0.35, ty: cy + threat.vy * 0.35, speed: presser.caps.top, arrive: false, urgency: 1 })
    } else if (cAdvForUs < BLUE_X && cAdvForUs > -BLUE_X - 5 && isD && !me.shorthanded) {
      // Neutral-ice gap control: back off at a gap that shrinks with the
      // system's gap setting, facing the carrier (backward skating).
      const csp = speedOf(threat)
      // (RUSH_GAP, Match logic 3, owner: "they leave a huge gap... standing next to the net when the player is entering
      // the zone": a stick-and-a-half to two sticks off him, wider only with his speed; it was 10 + 0.55 per ft/s, 21-30 ft)
      // (TRAP_SPRING.standUpK: the 1-3-1's D stands him up at our blue line - the trap is there to make him chip it in)
      const standUp = TRAP_SPRING.on && (trapEven || (TRAP_SPRING.shell && me.playbook.forecheck === '1-4' && !me.powerPlay && !me.shorthanded && !me.ot && !opp.pulled)) && cAdvForUs > -BLUE_X - TRAP_SPRING.standUpBackFt && cAdvForUs < -BLUE_X + TRAP_SPRING.standUpFt ? TRAP_SPRING.standUpK : 1
      const gap = GAP_PLAY.on ? gapNeed(presser, threat, a) * (1.25 - gc * 0.5) * standUp : RUSH_GAP.on
        ? clamp((RUSH_GAP.base + csp * RUSH_GAP.perV) * (1.25 - gc * 0.5), RUSH_GAP.min, RUSH_GAP.max)
        : clamp((10 + csp * 0.55) * (1.25 - gc * 0.5), 8, 30)
      // Hold the gap on where he is GOING (his speed carries him half a
      // second on while you react), and only read him backward while you
      // can still match his speed that way — a carrier coming faster than a
      // D can backpedal is met by a D who has pivoted and is skating.
      const lead = GAP_PLAY.on ? GAP_PLAY.leadS : D_SAFETY.gapLead
      const backOk = csp < presser.caps.topBack * 0.85
      // (a mate of the carrier open in the middle with him: the middle comes first, he stays inside)
      const beside = opp.skaters.some((o) => o !== threat && o.x * a < cx * a + 12 && Math.abs(o.y) < 18 && !me.skaters.some((q) => q !== presser && Math.hypot(q.x - o.x, q.y - o.y) < 12))
      cmds.set(presser, {
        tx: cx + threat.vx * lead + ux * gap,
        // (GAP_PLAY: a man coming down the wall is steered, but from a stick away - the D sat 15-18 ft inside him, most of the
        // entries with nobody near)
        ty: (cy + threat.vy * lead) * (GAP_PLAY.on && !beside ? GAP_PLAY.wallK : 0.8) + uy * gap,
        speed: presser.caps.top,
        arrive: true,
        urgency: 1,
        ...((dP > 16 && backOk) || csp < 10 ? { faceX: cx, faceY: cy } : {})
      })
    } else {
      // On the puck: take the inside (between him and the net). CONTAIN at a
      // stick-and-a-half gap, and only close to engage when the carrier is
      // vulnerable — pinned on the wall, slow, or turned away from our net
      // (the moment to strip him or finish him).
      const onWall = distToBoards(cx, cy) < 5
      const csp = speedOf(threat)
      const turnedAway = threat.hx * ux + threat.hy * uy < -0.2
      // Inside the house (near our net) there is no containing: the man on
      // the puck closes and takes the body/stick before the carrier can
      // walk in or circle the net for seconds.
      const inHouse = Math.hypot(ownNetX - cx, cy) < DZ.engageFt
      // Wall press (WALL_PRESS): settled in our end, on the wall band or behind our net, he is pinned, not contained.
      const wallPress = WALL_PRESS.on && !me.shorthanded && !pkZone && !opp.pulled && cAdvForUs < -(BLUE_X + WALL_PRESS.depthFt) && (Math.abs(cy) > WALL_PRESS.wallY || cAdvForUs < -GOAL_X + 1) && w.t - w.possSince > WALL_PRESS.afterS
      const vulnerable = onWall || csp < 7 || turnedAway || inHouse || wallPress
      // A carrier standing still gets no respect: the man on him steps INTO
      // him (body and stick) instead of waiting a stick-length away.
      // (W3 S8, the kill: on the perimeter the aggressive kill goes at him,
      // the passive one keeps the inside at a gap and takes the lane, and
      // closes only when he bobbles it or turns his back.)
      const perimeter = pkZone && Math.hypot(ownNetX - cx, cy) > PK_PLAY.perimeterFt
      const inside = pkZone && perimeter ? (pkAggr ? PK_PLAY.gapAggressive : turnedAway || csp < 4 ? PK_PLAY.close : PK_PLAY.gapPassive) : vulnerable ? 3.2 : clamp(10 - pp * 4, 6, 10)
      // SLOT_SIDE: outside the box he is kept from the slot, not only from the net
      const steer = SLOT_SIDE.on && !me.shorthanded && !me.powerPlay && !opp.pulled && !wallPress && cAdvForUs < -BLUE_X && cAdvForUs > -72 && !(cAdvForUs < -LATE_MAN.edge && Math.abs(cy) < HOUSE.halfW)
      const leadS = wallPress ? WALL_PRESS.leadS : steer ? SLOT_SIDE.leadS : CLOSE_OUT.on && cAdvForUs < -BLUE_X ? CLOSE_OUT.leadS : 0.25
      const sx = -a * SLOT_SIDE.slotAdv - cx, sy = cy * SLOT_SIDE.shade - cy
      const sl = Math.max(Math.hypot(sx, sy), 1)
      const closeOut = CLOSE_OUT.on && !me.powerPlay && !opp.pulled && !wallPress && !perimeter && !onWall && cAdvForUs < -BLUE_X && dNet < CLOSE_OUT.ft && Math.abs(cy) < CLOSE_OUT.halfW
      const gapNow = closeOut ? Math.min(inside, closeOutGap(presser)) : steer ? Math.min(inside, SLOT_SIDE.gapFt) : inside
      const vx = steer ? sx / sl : ux, vy = steer ? sy / sl : uy
      // (SLOT_D.inHouse: in the house and not yet on him, he goes at him flat out - a shooter there gets no time)
      // (not on the kill: its pressure is the PK system's own, S8 - the passive box read as aggressive with it)
      const houseRush = (SLOT_D.on && SLOT_D.inHouse && !me.shorthanded && inHouse && !perimeter && dP > inside + 1.5) ||
        // (PRESS_CLOSE: a free carrier in our end - nobody within freeFt - is closed down at a sprint, not jogged at)
        (PRESS_CLOSE.on && !me.shorthanded && cAdvForUs < -BLUE_X && dP > PRESS_CLOSE.freeFt && w.t - w.possSince > PRESS_CLOSE.afterS)
      cmds.set(presser, {
        tx: cx + vx * (wallPress ? WALL_PRESS.gapFt : gapNow) + threat.vx * leadS,
        ty: cy + vy * (wallPress ? WALL_PRESS.gapFt : gapNow) + threat.vy * leadS,
        // (the aggressive kill goes at him flat out)
        speed: presser.caps.top * (perimeter && pkAggr ? 1 : wallPress ? WALL_PRESS.speed : houseRush || closeOut ? 1 : 0.75 + pp * 0.25),
        arrive: closeOut ? dP > gapNow - 1 && !inHouse : !vulnerable && !(perimeter && pkAggr),
        urgency: (perimeter && pkAggr) || houseRush || closeOut ? 1 : 0.75 + pp * 0.25,
        // Face him while he's slow or still coming; once he has speed on
        // you, skate WITH him (angling him to the wall), not backward.
        // (closing at a sprint he skates forward to him - facing him from out there had him half backward, at 0.68 of his top)
        ...((csp < 12 || dP > 16) && !((houseRush || closeOut) && dP > PRESS_CLOSE.faceFt) ? { faceX: cx, faceY: cy } : {})
      })
    }
    if (STAY_ON.on && theyHaveIt && !pkZone) {
      const csp = speedOf(threat)
      // (`beatenFt`: a man he has gone past is on him from further off; the one goal side of him stays inside)
      const beaten = STAY_ON.beatenFt > 0 && Math.hypot(presser.x - ownNetX, presser.y) > dNet + 1
      const onFt = beaten ? STAY_ON.beatenFt : STAY_ON.ft
      if (dP > onFt + 2 || !me.stay || me.stay.b !== presser || me.stay.c !== threat) me.stay = dP < onFt ? { b: presser, c: threat, t: w.t, off: me.stay && me.stay.b === presser && me.stay.c === threat ? me.stay.off : -1 } : null
      const st = me.stay
      if (st && csp > STAY_ON.minV) {
        const rx = presser.x - cx, ry = presser.y - cy
        const losing = (rx * threat.vx + ry * threat.vy) / csp < -1.5 && ((presser.vx - threat.vx) * -rx + (presser.vy - threat.vy) * -ry) / Math.max(dP, 0.5) < 1
        if (st.off < w.t && losing && w.t - st.t > STAY_ON.peelS) st.off = w.t + STAY_ON.offS
        if (st.off > w.t) cmds.set(presser, { tx: cx + threat.vx * 0.5 + ux * Math.min(20, dNet * 0.5), ty: cy + threat.vy * 0.5 + uy * Math.min(20, dNet * 0.5), speed: presser.caps.top, arrive: false, urgency: 1 })
        else {
          // (half where he is, half the net side of him)
          let dx = rx / Math.max(dP, 0.5) + ux, dy = ry / Math.max(dP, 0.5) + uy
          const l = Math.hypot(dx, dy)
          if (l > 0.3) { dx /= l; dy /= l } else { dx = ux; dy = uy }
          const want = Math.max(STAY_ON.wantFt, dP - STAY_ON.closeV * STAY_ON.leadS)
          let tx = cx + threat.vx * STAY_ON.leadS + dx * want, ty = cy + threat.vy * STAY_ON.leadS + dy * want
          // (`sideFt`: not onto his back but up beside him, on the side the puck is, `aheadFt` ahead of his hip: from behind the carrier's
          // body lay between him and the puck)
          if (STAY_ON.sideFt > 0 && (STAY_ON.beatenFt > 0 ? beaten && dP < STAY_ON.beatenFt + 2 : dP < STAY_ON.sideIn) && (rx * threat.vx + ry * threat.vy) / csp < STAY_ON.aheadFt) {
            const hx = threat.vx / csp, hy = threat.vy / csp
            const off = -(puck.x - cx) * hy + (puck.y - cy) * hx, inner = -ux * hy + uy * hx
            // (beaten, he cuts the way to the net first; straight at the net, the puck's side)
            const sd = beaten && Math.abs(inner) > STAY_ON.netSide ? Math.sign(inner) : Math.abs(off) > 0.6 ? Math.sign(off) : Math.sign(inner || 1)
            tx = cx + threat.vx * STAY_ON.leadS + hx * STAY_ON.aheadFt - hy * sd * STAY_ON.sideFt
            ty = cy + threat.vy * STAY_ON.leadS + hy * STAY_ON.aheadFt + hx * sd * STAY_ON.sideFt
          }
          cmds.set(presser, { tx, ty, speed: Math.min(presser.caps.top, Math.hypot(tx - presser.x, ty - presser.y) / STAY_ON.leadS), arrive: false, urgency: 1 })
        }
      }
    }
    me.roles.set(presser, 'ONPUCK')
    setJob(plans, presser, w.t, 'puck', null, 'ONPUCK')
    // Stick check when the puck is on a blade within reach.
    if (theyHaveIt && Math.hypot(presser.x - puck.x, presser.y - puck.y) < REACH) out.pokes.push(presser)
  }
  if (lone && second && threat) {
    // The one man back on a 2-on-1: take away the pass and give the shooter
    // the outside — goal-side, between the two, shaded to the pass lane.
    const gap = clamp(10 + speedOf(threat) * 0.4, 10, 22)
    const mx = Math.max(Math.min(threat.x * a, second.x * a) - gap, -84)
    const my = clamp(threat.y * 0.4 + second.y * 0.6, -30, 30)
    cmds.set(lone, { tx: a * mx, ty: my, speed: lone.caps.top, arrive: true, urgency: 1, faceX: threat.x, faceY: threat.y })
    me.roles.set(lone, 'ODD_D')
    setJob(plans, lone, w.t, 'twoOnOne', null, 'ODD_D')
  }

  // --- Everyone else: a role in the shape, a job in the role.
  const rest = pool.filter((b) => !chasers.has(b) && b !== presser && b !== lone)
  if (rest.length === 0) return
  const table = pickTable(w, me, shapeWithPuck)
  const targets = new Map<string, XY>()
  for (const s of table) targets.set(s.role, spotTarget(s, a, side, puck.x, puck.y))
  if (PK_TIGHT.on && pkZone && PK_TABLES.has(table)) for (const [k, q] of targets) targets.set(k, { x: q.x * a < -70 ? q.x : q.x - a * PK_TIGHT.x, y: q.y * PK_TIGHT.y })
  // SURGE.shiftFt (Match logic 3): a surging side's whole shape leans up the ice while the puck is in the other half -
  // the forecheck in deeper, the points tight to the line - by moving the role SPOTS, not by changing who does what
  // (the old pressure / pinch push changed jobs and broke the S1 re-plan gate). The D spots move `shiftD`.
  if (me.surge && SURGE.shiftFt > 0 && puck.x * a > 0 && !me.shorthanded) {
    for (const s of table) {
      const q = targets.get(s.role)!
      const k = s.pos === 'D' ? SURGE.shiftD : SURGE.shiftFt
      const nx = Math.min(q.x * a + k, GOAL_X - 8)
      if (nx > q.x * a) targets.set(s.role, { x: a * nx, y: q.y })
    }
  }
  const deep = shapeWithPuck && puck.x * a > BLUE_X ? allIn(me) : 0
  if (deep > 0) for (const s of table) {
    const q = targets.get(s.role)!
    const nx = Math.min(q.x * a + deep * (s.pos === 'D' ? ALL_IN.dFt : ALL_IN.fFt), GOAL_X - 8)
    if (nx > q.x * a) targets.set(s.role, { x: a * nx, y: q.y })
  }
  // Support (SUPPORT_PLAY): our man has it on the wall or behind their net - the
  // low forward comes to him and the strong-side point slides down to be his outlet.
  if (SUPPORT_PLAY.on && weHaveIt && carrier && !me.powerPlay && targets.has('LOW_SUPPORT')) {
    const SP = SUPPORT_PLAY
    const cadv = carrier.x * a
    const sy = carrier.y >= 0 ? 1 : -1
    const wall = Math.abs(carrier.y) > SP.wallY
    if (cadv > BLUE_X + 4 && (wall || cadv > GOAL_X - 1)) {
      // (where he is GOING: a man skating down the wall is met below him, a man coming up it is trailed)
      const down = carrier.vx * a > -3
      const low = wall && cadv < SP.deepAdv
        ? { x: a * clamp(cadv + (down ? SP.lowFt + Math.max(0, carrier.vx * a) * 0.6 : -SP.lowFt * 0.8), BLUE_X + 8, GOAL_X - 4), y: sy * Math.min(Math.abs(carrier.y) + 1, 38) }
        : { x: a * SP.bumperAdv, y: sy * SP.bumperY }
      targets.set('LOW_SUPPORT', low)
      if (targets.has('POINT_S') && wall) targets.set('POINT_S', { x: a * clamp(cadv - (down ? SP.pointBackFt : SP.pointBackFt * 0.7), BLUE_X + 5, 56), y: sy * 36 })
    }
  }
  // The man on the puck (and the man back on an odd-man rush) vacate the
  // role nearest them, so the others keep the jobs that are left.
  let used: readonly RoleSpot[] = table
  if (!shapeWithPuck) {
    for (const m of [presser, lone]) {
      if (!m || used.length <= rest.length) continue
      const at = m === presser && threat ? threat : m
      let bi = -1
      let bd = Infinity
      used.forEach((s, i) => {
        const tg = targets.get(s.role)!
        const d = Math.hypot(tg.x - at.x, tg.y - at.y)
        if (d < bd) {
          bd = d
          bi = i
        }
      })
      if (bi >= 0) used = used.filter((_, i) => i !== bi)
    }
  }
  // W3 S8: on the power play the carrier IS one of the five (the quarterback,
  // the half-wall...): the role he stands in is his, the others keep theirs.
  if (shapeWithPuck && weHaveIt && carrier && PP_TABLES.has(table) && used.length > rest.length) {
    let bi = -1
    let bd = Infinity
    used.forEach((s, i) => {
      const tg = targets.get(s.role)!
      const d = Math.hypot(tg.x - carrier.x, tg.y - carrier.y)
      if (d < bd) {
        bd = d
        bi = i
      }
    })
    if (bi >= 0) {
      me.roles.set(carrier, used[bi]!.role)
      used = used.filter((_, i) => i !== bi)
    }
  }
  // Re-plan only on a trigger: possession, the shape, the carrier (or their
  // receiver), the men in the pool, a man lost far from his job, a man with
  // no role in this shape (fresh off the bench).
  const key = `${shapeWithPuck ? 'A' : 'D'}|${tableId(table)}|${(w.passTo ?? carrier)?.player.id ?? '-'}|${rest.map((b) => b.player.id).sort().join(',')}`
  const replan = tp.force || key !== tp.key || rest.some((b) => !used.some((s) => s.role === plans.get(b)?.role))
  let roles: Map<Body, RoleSpot>
  if (replan) {
    roles = assignRoles(me, rest, used, targets)
    tp.key = key
    tp.at = w.t
    tp.force = false
    tp.table = table
    for (const [b, s] of roles) planOf(plans, b, w.t).role = s.role
  } else {
    roles = new Map(rest.map((b) => [b, used.find((s) => s.role === plans.get(b)!.role)!] as [Body, RoleSpot]))
  }

  // --- Coverage claims: every attacker is covered by at most one man.
  const marks = new Map<Body, Body>()
  const covering = !shapeWithPuck && !me.shorthanded && (DZ_TABLES.has(table) || table === NZ_DEFENSE || table === FOUR_DEFEND)
  if (covering) {
    const rush = table === NZ_DEFENSE
    // W3 S4: the playbook's coverage (man rides the point men; the collapse is zone coverage held in the house)
    const pbz = !S4_DEV.man && me.playbook.dZone === 'man' ? 'zone' : me.playbook.dZone
    const mode = pbz === 'man' ? 'man' : pbz === 'collapse' ? 'zone' : (me.tactics.dZoneCoverage ?? 'zone')
    const gapK = DZ_GAP[pbz]
    // (JOB_HOLD: a man already marked stays in the pool `areaExitFt` further out - a point man straddling the line
    // 10 ft inside our blue line was marked and dropped every other think)
    const markedNow = (o: Body): boolean => JOB_HOLD.on && rest.some((b) => plans.get(b)?.job === 'mark' && plans.get(b)?.mark === o)
    const atts = opp.skaters.filter((o) => o !== threat && !opp.leaving.has(o) && (rush ? o.x * a < 30 + (markedNow(o) ? PLAN.areaExitFt : 0) : o.x * a < -BLUE_X + 10 + (markedNow(o) ? PLAN.areaExitFt : 0)))
    const danger = (o: Body): number => (rush ? -o.x * a : xgAt(o.x, o.y, opp.a) * 100)
    const anchorOf = (b: Body): XY => targets.get(roles.get(b)!.role) ?? b
    const feasible = (b: Body, o: Body): boolean => {
      // (a man already on him keeps him a little longer: exit radius > entry radius)
      const p0 = plans.get(b)
      const ex = p0?.job === 'mark' && p0.mark === o ? PLAN.areaExitFt : 0
      if (rush) return Math.hypot(b.x - o.x, b.y - o.y) < 45 + ex && (b.x - o.x) * a < 20 + ex
      const dNet = Math.hypot(o.x - ownNetX, o.y)
      const an = anchorOf(b)
      const dAn = Math.hypot(an.x - o.x, an.y - o.y)
      // Man coverage still keeps a man home: the net-front role only takes a man in the house.
      if (NET_ROLES.has(roles.get(b)!.role)) return dAn < PLAN.netArea + ex
      // the collapse leaves the points alone (W3 S4)
      if (dNet > gapK.reach + ex) return false
      // man-to-man (the playbook's) follows his man out to the point
      if (pbz === 'man') return dNet < MAN_COVER.pointFt + ex
      if (mode === 'man' || (mode === 'hybrid' && dNet < 30)) return dNet < (mode === 'man' ? 42 : 30) + ex
      // His area — or a man he is already on (a pick-up stays his).
      return dAn < PLAN.zoneArea + ex || Math.hypot(b.x - o.x, b.y - o.y) < PLAN.onManFt + ex
    }
    const cost = (b: Body, o: Body): number => {
      const an = rush || mode === 'man' ? b : anchorOf(b)
      const p = plans.get(b)
      return Math.hypot(an.x - o.x, an.y - o.y) - (p?.job === 'mark' && p.mark === o ? PLAN.markMargin : 0)
    }
    // A mark held for less than markHoldS stays (no flip-flopping).
    for (const b of rest) {
      const p = plans.get(b)
      if (p?.job === 'mark' && p.mark && atts.includes(p.mark) && feasible(b, p.mark) && w.t - p.since < PLAN.markHoldS) marks.set(b, p.mark)
    }
    const taken = new Set(marks.values())
    for (const o of atts.filter((q) => !taken.has(q)).sort((p, q) => danger(q) - danger(p))) {
      let best: Body | null = null
      let bc = Infinity
      for (const b of rest) {
        if (marks.has(b) || !feasible(b, o)) continue
        const c = cost(b, o)
        if (c < bc) {
          bc = c
          best = b
        }
      }
      if (best) marks.set(best, o)
    }
  }
  // A coverage man in our end with nobody in his area is the SPARE: he plays
  // the puck — the low support goal-side of the carrier (the designed second
  // man; never while a man is open, since an open man is somebody's mark), or
  // the support on a loose puck. Exit test "idle in a dangerous area"
  // (W3-DESIGN item 2): a spare who has stood PLAN.idleS seconds picks up the
  // nearest attacker nobody has. The net-front role keeps the net front.
  const spare = new Set<Body>()
  for (const b of rest) noteStill(planOf(plans, b, w.t), b, w.t)
  if (covering && table !== NZ_DEFENSE) {
    const taken = new Set(marks.values())
    for (const b of rest) {
      if (marks.has(b) || NET_ROLES.has(roles.get(b)!.role)) continue
      if (Math.hypot(b.x - ownNetX, b.y) > 40 || opp.skaters.some((o) => o !== threat && Math.hypot(o.x - b.x, o.y - b.y) < 8)) continue
      const p = plans.get(b)!
      if (w.t - p.stillSince >= PLAN.idleS) {
        let pick: Body | null = null
        let pd = PLAN.pickUpFt
        for (const o of opp.skaters) {
          if (o === threat || taken.has(o) || opp.leaving.has(o)) continue
          const d = Math.hypot(o.x - b.x, o.y - b.y)
          if (d < pd) {
            pd = d
            pick = o
          }
        }
        p.stillSince = w.t
        if (pick) {
          marks.set(b, pick)
          taken.add(pick)
          continue
        }
      }
      spare.add(b)
    }
  }

  // SLOT_D (Match logic 3): with the puck below the dots in our end, a man in our slot with nobody of ours on him
  // (within tightFt) is taken by the nearest coverage man whose own man is less dangerous - goal-side, tight,
  // flat out (`collapse`). Fully unchecked slow shots were mostly a receiver catching it from a standstill in the
  // slot while his marker stood off with a man further out (Match logic 2: 0.27 goals a game).
  const collapse = new Set<Body>()
  if (SLOT_D.on && covering && table !== NZ_DEFENSE && puck.x * a < -(GOAL_X - SLOT_D.dotsFt)) {
    const tightOn = (o: Body): boolean => me.skaters.some((m) => Math.hypot(m.x - o.x, m.y - o.y) < DANGER_PLAY.tightFt && (m.x - o.x) * a < 2)
    for (const o of opp.skaters) {
      if (o === threat || opp.leaving.has(o) || !inSlotFt(o.x, o.y, -a)) continue
      const held = [...marks].find(([, q]) => q === o)?.[0]
      // (already his: the man on him keeps him and goes at him flat out)
      if (held && Math.hypot(held.x - o.x, held.y - o.y) < SLOT_D.reachFt) {
        if (!tightOn(o)) collapse.add(held)
        continue
      }
      if (tightOn(o)) continue
      const dO = Math.hypot(o.x - ownNetX, o.y)
      let pick: Body | null = null
      let pd = SLOT_D.reachFt
      for (const b of rest) {
        if (collapse.has(b)) continue
        const mk0 = marks.get(b)
        // (never off a man nearer our net than this one)
        if (mk0 && Math.hypot(mk0.x - ownNetX, mk0.y) < dO + SLOT_D.moreDangerFt) continue
        const d = Math.hypot(b.x - o.x, b.y - o.y) - (plans.get(b)?.mark === o ? PLAN.markMargin : 0)
        if (d < pd) {
          pd = d
          pick = b
        }
      }
      if (!pick) continue
      if (held) marks.delete(held)
      marks.set(pick, o)
      spare.delete(pick)
      collapse.add(pick)
    }
  }

  // HOUSE: their men in front of our net, worst first.
  const house = new Set<Body>()
  const dzPlan = me.playbook.dZone
  if (HOUSE.on && covering && table !== NZ_DEFENSE && !me.powerPlay && !opp.pulled && puck.x * a < -BLUE_X) {
    const from = dzPlan === 'collapse' ? HOUSE.shell : HOUSE.adv
    const isIn = (x: number, y: number): boolean => -x * a > from && -x * a < HOUSE.advIn && Math.abs(y) < HOUSE.halfW
    const coming = (o: Body): boolean => LATE_MAN.on && -o.vx * a > LATE_MAN.v && o.x * a < -BLUE_X + 12 && [0.6, 1].some((k) => isIn(o.x + o.vx * LATE_MAN.aheadS * k, o.y + o.vy * LATE_MAN.aheadS * k))
    const near = (o: Body): boolean => [0, BOX_MATCH.aheadS].some((t) => {
      const x = -(o.x + o.vx * t) * a
      const k = BOX_MATCH.edgeKeep > 0 && rest.some((b) => plans.get(b)?.mark === o) ? BOX_MATCH.edgeKeep : 0
      return x > (dzPlan === 'collapse' ? BOX_MATCH.edgeAdv + 10 : BOX_MATCH.edgeAdv) - k && x < HOUSE.advIn && Math.abs(o.y + o.vy * t) < BOX_MATCH.edgeHalf + k
    })
    const inHouse = (o: Body): boolean => isIn(o.x, o.y) || (o.x * a < -BLUE_X && isIn(o.x + o.vx * HOUSE.aheadS, o.y + o.vy * HOUSE.aheadS)) || coming(o) || (BOX_MATCH.on && near(o))
    const theirs: Body[] = []
    for (const o of opp.skaters) {
      if (o.x * a > -BLUE_X + (LATE_MAN.on ? 12 : 0)) houseSince.delete(o)
      else if (!houseSince.has(o)) houseSince.set(o, w.t)
      if (o === threat || opp.leaving.has(o) || !inHouse(o)) continue
      theirs.push(o)
    }
    theirs.sort((p, q) => xgAt(q.x, q.y, opp.a) - xgAt(p.x, p.y, opp.a))
    if (BOX_MATCH.on && theirs.length > 0) {
      const M = BOX_MATCH
      const men = rest.filter((b) => !collapse.has(b))
      const was = new Map(marks)
      if (M.held) for (const b of men) {
        const p = plans.get(b)
        if (p?.job === 'mark' && p.mark && p.mark !== threat && opp.skaters.includes(p.mark) && !opp.leaving.has(p.mark)) was.set(b, p.mark)
      }
      const boxAt = (o: Body): XY => boxWait(o, a, dzPlan === 'collapse')
      const cost = theirs.map((o) => {
        const at = boxAt(o)
        const ox = at.x, oy = at.y
        const dm = Math.max(Math.hypot(ownNetX - ox, oy), 1), g = Math.min(HOUSE.gapFt, dm * 0.4)
        const tx = ox + ((ownNetX - ox) / dm) * g, ty = oy - (oy / dm) * g
        const danger = Math.max(M.floor, xgAt(ox, oy, opp.a)), adv = -ox * a, since = houseSince.get(o) ?? w.t
        return {
          none: danger * M.noneS,
          by: men.map((b) => {
            const mine = was.get(b)
            if (mine !== o) {
              const read = clamp(houseRead(b) + (laneRead(b.player) - LANE_READ.level) * M.readK, 0, 1)
              if (w.t - since < M.lateS * (1 - read) || stableDraw(since, (b.player.id as string) + (o.player.id as string)) < M.missK * (1 - read)) return Infinity
            }
            const isD = b.player.position === 'D'
            let t = reachTime(b, tx, ty)
            if (mine !== o) t += M.keepS
            if (mine && mine !== o && !theirs.includes(mine)) t += M.leave[dzPlan] ?? 0.35
            if (isD && adv < M.highAdv) t += M.dHighS
            if (!isD && adv > M.lowAdv) t += M.fLowS
            if (roles.get(b)?.role === 'DZ_F3' && puck.x * a > -GOAL_X && adv > M.highAdv) t += M.wingS
            return danger * Math.min(t, M.noneS - 0.01)
          })
        }
      })
      // (four of ours and at most four of theirs: every pairing is looked at)
      let best = Infinity
      let pairs: number[] = []
      const now: number[] = []
      const used = new Set<number>()
      const go = (i: number, sum: number): void => {
        if (sum >= best) return
        if (i === theirs.length) {
          best = sum
          pairs = [...now]
          return
        }
        const c = cost[i]!
        for (let j = 0; j < men.length; j++) {
          if (used.has(j) || c.by[j]! === Infinity) continue
          used.add(j)
          now.push(j)
          go(i + 1, sum + c.by[j]!)
          now.pop()
          used.delete(j)
        }
        now.push(-1)
        go(i + 1, sum + c.none)
        now.pop()
      }
      go(0, 0)
      for (const o of theirs) {
        const h = men.find((b) => was.get(b) === o)
        if (h) marks.delete(h)
      }
      pairs.forEach((j, i) => {
        if (j < 0) return
        const b = men[j]!
        marks.set(b, theirs[i]!)
        spare.delete(b)
        house.add(b)
      })
      // (the switch: the man he left goes to the one who had this one)
      pairs.forEach((j, i) => {
        if (j < 0) return
        const left = was.get(men[j]!)
        const h = men.find((b) => was.get(b) === theirs[i]!)
        if (left && !theirs.includes(left) && h && !marks.has(h)) marks.set(h, left)
      })
      theirs.length = 0
    }
    for (const o of theirs) {
      const since = houseSince.get(o) ?? w.t
      const sees = (b: Body): boolean => {
        const read = houseRead(b)
        return w.t - since >= HOUSE.lateS * (1 - read) && stableDraw(since, (b.player.id as string) + (o.player.id as string)) >= Math.max(HOUSE.missMin, HOUSE.missK * (1 - read))
      }
      const held = [...marks].find(([, q]) => q === o)?.[0]
      let pick: Body | null = null
      let pd = Infinity
      for (const b of rest) {
        if (house.has(b) || !sees(b)) continue
        const mk0 = marks.get(b)
        // (a man in the house already is not left for another one; the point man is, by how much this coverage sags)
        if (mk0 && mk0 !== o && inHouse(mk0)) continue
        const d = Math.hypot(b.x - o.x, b.y - o.y)
        if (d > HOUSE.reachFt * (mk0 && mk0 !== o ? (HOUSE.letGo[dzPlan] ?? 1) : 1)) continue
        const c = d - (b === held ? PLAN.markMargin : 0) + (mk0 && mk0 !== o ? 4 : 0)
        if (c < pd) {
          pd = c
          pick = b
        }
      }
      if (!pick) continue
      if (held && held !== pick) marks.delete(held)
      marks.set(pick, o)
      spare.delete(pick)
      house.add(pick)
    }
  }

  // SLOT_MAN: the middle of the house is never left empty.
  let slotMan: Body | null = null
  let slotAt: XY | null = null
  if (SLOT_MAN.on && covering && table !== NZ_DEFENSE && !me.powerPlay && !opp.pulled && puck.x * a < -BLUE_X) {
    const up = HIGH_MAN.on && HIGH_MAN.meet && -puck.x * a < HIGH_MAN.edge && Math.abs(puck.y) < HIGH_MAN.y
    const at = up ? { x: -a * HIGH_MAN.edge, y: puck.y * HIGH_MAN.shade } : { x: -a * (dzPlan === 'collapse' ? SLOT_MAN.shellAdv : SLOT_MAN.adv), y: puck.y * SLOT_MAN.shadeK }
    const held = me.skaters.some((m) => m !== me.slotMan && Math.hypot(m.x + m.vx * 0.4 - at.x, m.y + m.vy * 0.4 - at.y) < SLOT_MAN.holdFt)
    if (!held) {
      let bd = SLOT_MAN.reachFt
      for (const b of rest) {
        if (house.has(b) || collapse.has(b)) continue
        const mk = marks.get(b)
        const d = Math.hypot(b.x - at.x, b.y - at.y) + (mk ? 8 : 0) - (b === me.slotMan ? 8 : 0)
        if (d < bd) {
          bd = d
          slotMan = b
        }
      }
    }
    if (slotMan) {
      marks.delete(slotMan)
      spare.delete(slotMan)
      slotAt = at
      let od = SLOT_MAN.takeFt
      for (const o of opp.skaters) {
        if (o === threat || opp.leaving.has(o) || -o.x * a < (dzPlan === 'collapse' ? LATE_MAN.shellEdge : LATE_MAN.edge) || Math.abs(o.y) > HOUSE.halfW) continue
        if (me.skaters.some((m) => m !== slotMan && Math.hypot(m.x - o.x, m.y - o.y) < SLOT_MAN.freeFt)) continue
        const d = Math.hypot(o.x - at.x, o.y - at.y)
        if (d < od) {
          od = d
          const ox = o.x + o.vx * HOUSE.leadS, oy = o.y + o.vy * HOUSE.leadS
          const dm = Math.max(Math.hypot(ownNetX - ox, oy), 1)
          const g = Math.min(HOUSE.gapFt, dm * 0.4)
          slotAt = { x: ox + ((ownNetX - ox) / dm) * g, y: oy - (oy / dm) * g }
        }
      }
    }
  }
  me.slotMan = slotMan

  // The shooting-lane man: when their carrier can shoot, a man covering nobody steps into the lane.
  let laneMan: Body | null = null
  // W3 S8: the kill's lane and seam men (specialTeams.ts PK_SYSTEMS)
  const pkSys = pkZone && S8_DEV.lanes && PK_TABLES.has(table) ? pkSystemOf(table) : null
  if (pkSys && theyHaveIt && carrier && carrier.x * opp.a > BLUE_X + 5) {
    // the high man on the puck side takes the shooting lane (a point or flank shot)
    const m = rest.find((b) => roles.get(b)?.role === pkSys.lane)
    if (m && xgAt(carrier.x, carrier.y, opp.a) > 0.012) laneMan = m
  }
  // (JOB_HOLD: with their pass in flight the lane is read off the man it is going to - the lane man dropped it for
  // every pass round our zone and took it up again on the catch)
  const laneFrom = theyHaveIt ? carrier : JOB_HOLD.on && loose && threat ? threat : null
  if (!laneMan && laneFrom && laneFrom.x * opp.a > BLUE_X + 5) {
    const xg = xgAt(laneFrom.x, laneFrom.y, opp.a)
    // (JOB_HOLD: the lane man already in it holds it down to `laneXg` - he flickered lane <-> spot at the 0.025 line)
    const holdLane = JOB_HOLD.on && rest.some((b) => plans.get(b)?.job === 'lane' && !marks.has(b))
    const minXg = holdLane ? JOB_HOLD.laneXg : 0.025
    if (xg > (HIGH_BLOCK.on ? Math.min(minXg, HIGH_BLOCK.laneXg) : minXg)) {
      const lx = laneFrom.x + (ownNetX - laneFrom.x) * 0.3
      const ly = laneFrom.y * 0.7
      // (the man already in the lane keeps it unless another is clearly nearer)
      let bd = 25
      for (const b of rest) {
        if (marks.has(b) || b === slotMan) continue
        const d = Math.hypot(b.x - lx, b.y - ly) - (plans.get(b)?.job === 'lane' ? 8 : 0)
        if (d < bd) {
          bd = d
          laneMan = b
        }
      }
    }
  }

  // The seam: the weak-side killer sits on the pass to their one-timer man
  // (the open man across the slot from the puck), between him and the puck.
  let seamMan: Body | null = null
  let seamAt: XY | null = null
  if (pkSys && theyHaveIt && carrier && Math.abs(carrier.y) > 6) {
    const m = rest.find((b) => roles.get(b)?.role === pkSys.seam)
    let best: Body | null = null
    let bx = 0
    for (const o of opp.skaters) {
      if (o === carrier || opp.leaving.has(o) || Math.sign(o.y || 1) === Math.sign(carrier.y) || o.x * opp.a < PK_PLAY.seamMinX) continue
      const x = xgAt(o.x, o.y, opp.a)
      if (x > bx) {
        bx = x
        best = o
      }
    }
    if (m && m !== laneMan && best) {
      seamMan = m
      seamAt = { x: carrier.x + (best.x - carrier.x) * PK_PLAY.seamK, y: carrier.y + (best.y - carrier.y) * PK_PLAY.seamK }
    }
  }

  // Their man closest to our crease (within 18 ft) — the net-front threat.
  let netFront: Body | null = null
  {
    let bd = 18
    for (const o of opp.skaters) {
      if (o === carrier || opp.leaving.has(o)) continue
      const d = Math.hypot(o.x - ownNetX, o.y)
      if (d < bd) {
        bd = d
        netFront = o
      }
    }
  }
  // PK_TIGHT: each of theirs in front of the net has a killer
  const pkMan = new Map<Body, Body>()
  if (PK_TIGHT.on && pkSys && theyHaveIt) {
    const inFront = opp.skaters.filter((o) => o !== threat && !opp.leaving.has(o) && Math.hypot(o.x - ownNetX, o.y) < PK_TIGHT.ft && Math.abs(o.y) < PK_TIGHT.halfW)
      .sort((p, q) => xgAt(q.x, q.y, opp.a) - xgAt(p.x, p.y, opp.a))
    for (const o of inFront) {
      let best: Body | null = null
      let bd = Infinity
      for (const b of rest) {
        if (pkMan.has(b) || b === laneMan) continue
        const an = targets.get(roles.get(b)!.role)!
        if (Math.hypot(an.x - o.x, an.y - o.y) > PK_TIGHT.leashFt) continue
        const d = Math.hypot(b.x - o.x, b.y - o.y) - (plans.get(b)?.mark === o ? PLAN.markMargin : 0)
        if (d < bd) { bd = d; best = b }
      }
      if (best) pkMan.set(best, o)
    }
  }
  // HIGH_BLOCK: the men out in front of a shooter step onto his line
  const steps = new Map<Body, XY>()
  // (one who stepped a moment ago keeps at it: every limit `holdFt` wider for him)
  const kept = (b: Body): number => { const s = HIGH_BLOCK.holdFt > 0 ? me.stepped?.get(b) : undefined; return s !== undefined && w.t - s < HIGH_BLOCK.holdS ? HIGH_BLOCK.holdFt : 0 }
  if (HIGH_BLOCK.on && HIGH_BLOCK.stepFt > 0 && laneFrom && laneFrom.x * opp.a > BLUE_X) {
    const fx = laneFrom.x + laneFrom.vx * 0.25, fy = laneFrom.y + laneFrom.vy * 0.25
    const L = Math.hypot(ownNetX - fx, fy)
    if (L > HIGH_BLOCK.minFt - Math.max(0, ...rest.map(kept))) {
      const lx = (ownNetX - fx) / L, ly = -fy / L
      const near: { b: Body; d: number; at: XY }[] = []
      for (const b of rest) {
        if (b === slotMan || b === laneMan || pkMan.has(b)) continue
        const m = marks.get(b)
        const hold = kept(b)
        if (L <= HIGH_BLOCK.minFt - hold) continue
        if (m && Math.hypot(m.x - ownNetX, m.y) < HIGH_BLOCK.minFt - hold) continue
        const s1 = (b.x - fx) * lx + (b.y - fy) * ly
        if (s1 < 4 || L - s1 < HIGH_BLOCK.frontFt - hold) continue
        const at = { x: fx + lx * s1, y: fy + ly * s1 }
        const d = Math.hypot(b.x - at.x, b.y - at.y) - hold
        if (d < HIGH_BLOCK.stepFt) near.push({ b, d, at })
      }
      near.sort((p, q) => p.d - q.d)
      for (const n of near.slice(0, HIGH_BLOCK.men)) {
        steps.set(n.b, n.at)
        if (HIGH_BLOCK.holdFt > 0) (me.stepped ??= new Map()).set(n.b, w.t)
      }
    }
  }
  const inZone = puck.x * a >= BLUE_X
  /** One of ours is on their carrier already (ONE_GOES). */
  const onHim = ONE_GOES.on && covering && !!threat && !!presser && Math.hypot(presser.x - threat.x, presser.y - threat.y) < ONE_GOES.onFt

  for (const b of rest) {
    const spot = roles.get(b)!
    me.roles.set(b, spot.role)
    let t = targets.get(spot.role)!
    let urgency = spot.urgency
    let faceX: number | undefined
    let faceY: number | undefined
    let job: JobKind = 'spot'
    let gapRace = false
    let mk: Body | null = marks.get(b) ?? null
    if (mk) {
      job = 'mark'
      if (table === NZ_DEFENSE) {
        // Rush defence: goal-side and inside of the man, a gap that grows
        // with his speed at us — never out wide of him on the far boards.
        const gap = clamp(6 + Math.max(0, -mk.vx * a) * 0.4, 6, 16)
        t = { x: mk.x - a * gap, y: mk.y * 0.88 }
        urgency = 0.9
      } else {
        // In our zone: goal-side of him, tight in the house; a man further
        // out (the points) is covered from the slot side of his lane — the
        // winger stays between him and the house, he does not chase him to
        // the blue line and leave the slot empty.
        const d = Math.hypot(ownNetX - mk.x, mk.y)
        const gk = DZ_TABLES.has(table) && (S4_DEV.man || me.playbook.dZone !== 'man') ? DZ_GAP[me.playbook.dZone] : DZ_GAP.zone
        const gap = d < 18 ? 2.6 : clamp(3 + (d - 30) * PLAN.laneGapK * gk.k, 3, gk.cap)
        t = { x: mk.x + ((ownNetX - mk.x) / Math.max(d, 1)) * gap, y: mk.y + (-mk.y / Math.max(d, 1)) * gap }
        // (HIGH_MAN: above the box, in the middle: near enough to be on him when he gets it)
        const high = HIGH_MAN.on && !me.powerPlay && !opp.pulled && covering && puck.x * a < -BLUE_X && -mk.x * a > BLUE_X && -mk.x * a < HIGH_MAN.edge && Math.abs(mk.y) < HIGH_MAN.y
        if (high && gap > HIGH_MAN.gapFt) t = { x: mk.x + ((ownNetX - mk.x) / Math.max(d, 1)) * HIGH_MAN.gapFt, y: mk.y + (-mk.y / Math.max(d, 1)) * HIGH_MAN.gapFt }
        // (man-to-man: he goes WITH his man, at once - not a drift into a zone spot)
        urgency = d < 25 ? 0.85 : S4_DEV.man && me.playbook.dZone === 'man' && DZ_TABLES.has(table) ? MAN_COVER.urgency : 0.7
        if (high) urgency = Math.max(urgency, HIGH_MAN.urgency)
        if (collapse.has(b)) urgency = 1
        if (house.has(b)) {
          // (where he is going, not where he was; never past the post)
          const wait = BOX_MATCH.on ? boxWait(mk, a, dzPlan === 'collapse') : null
          const mx = wait ? wait.x : LATE_MAN.on ? -a * Math.max(-(mk.x + mk.vx * HOUSE.leadS) * a, dzPlan === 'collapse' ? LATE_MAN.shellEdge : LATE_MAN.edge) : mk.x + mk.vx * HOUSE.leadS
          const my = wait ? wait.y : mk.y + mk.vy * HOUSE.leadS
          const dm = Math.max(Math.hypot(ownNetX - mx, my), 1)
          const g = Math.min(HOUSE.gapFt, dm * 0.4)
          let gx = (ownNetX - mx) / dm, gy = -my / dm
          if (SLOT_SIDE.on) {
            // (SLOT_SIDE.deny: round toward the puck, still goal side)
            const dp = Math.max(Math.hypot(puck.x - mx, puck.y - my), 1)
            gx = gx * (1 - SLOT_SIDE.deny) + ((puck.x - mx) / dp) * SLOT_SIDE.deny
            gy = gy * (1 - SLOT_SIDE.deny) + ((puck.y - my) / dp) * SLOT_SIDE.deny
            const l = Math.hypot(gx, gy)
            if (l > 0.3) { gx /= l; gy /= l } else { gx = (ownNetX - mx) / dm; gy = -my / dm }
          }
          t = { x: mx + gx * g, y: my + gy * g }
          urgency = HOUSE.urgency
        }
      }
      faceX = puck.x
      faceY = puck.y
    } else if (pkMan.has(b)) {
      const o = pkMan.get(b)!
      const dn = Math.max(Math.hypot(ownNetX - o.x, o.y), 1), dp = Math.max(Math.hypot(puck.x - o.x, puck.y - o.y), 1)
      const gx = ((ownNetX - o.x) / dn) * (1 - PK_TIGHT.puckK) + ((puck.x - o.x) / dp) * PK_TIGHT.puckK, gy = (-o.y / dn) * (1 - PK_TIGHT.puckK) + ((puck.y - o.y) / dp) * PK_TIGHT.puckK
      const l = Math.max(Math.hypot(gx, gy), 0.3)
      t = { x: o.x + (gx / l) * PK_TIGHT.gapFt, y: o.y + (gy / l) * PK_TIGHT.gapFt }
      urgency = 0.9
      faceX = puck.x
      faceY = puck.y
      job = 'mark'
      mk = o
    } else if (!shapeWithPuck && NET_ROLES.has(spot.role) && netFront && ![...marks.values()].includes(netFront)) {
      // Box out the net-front man: goal-side of him, between him and the crease.
      const dx = ownNetX - netFront.x
      const dy = -netFront.y
      const d = Math.max(Math.hypot(dx, dy), 1)
      t = { x: netFront.x + (dx / d) * 2.6, y: netFront.y + (dy / d) * 2.6 }
      urgency = 0.8
      faceX = puck.x
      faceY = puck.y
      job = 'mark'
      mk = netFront
    } else if (S4_DEV.hunt && spot.role === 'F2_DEEP' && threat && threat.x * a > SYSTEM_HUNT.fromX) {
      // W3 S4, the 2-1-2's second man in deep: he takes away the carrier's
      // first outlet (the D-to-D, the man on the wall) — in that lane, close
      // to the outlet, so the carrier has nobody to move it to.
      let o: Body | null = null
      let od = Infinity
      for (const q of opp.skaters) {
        if (q === threat || opp.leaving.has(q) || q.x * a < SYSTEM_HUNT.outletX) continue
        const d = Math.hypot(q.x - threat.x, q.y - threat.y)
        if (d < od) {
          od = d
          o = q
        }
      }
      if (o) {
        // (two in deep: never above the deep line, wherever the outlet stands)
        const lx = Math.max((o.x + (threat.x - o.x) * SYSTEM_HUNT.laneK) * a, SYSTEM_HUNT.deepX)
        t = { x: a * lx, y: o.y + (threat.y - o.y) * SYSTEM_HUNT.laneK }
        urgency = 0.95
        faceX = threat.x
        faceY = threat.y
        job = 'lane'
        mk = o
      }
    } else if (TRAP_SPRING.on && TRAP_SPRING.lanes && TRAP_LANE_ROLES.has(spot.role) && threat && theyHaveIt && threat.x * a > 0 && me.playbook.forecheck === '1-3-1') {
      // The trap's wide men take away the outlet on their side: the man nearest their spot, read from the carrier's
      // side of him, never further up than `laneUpFt` past the spot (they hold the line, they don't chase in).
      let o: Body | null = null
      let od = TRAP_SPRING.laneAreaFt
      for (const q of opp.skaters) {
        if (q === threat || opp.leaving.has(q) || q.player.position === 'D') continue
        const d = Math.hypot(q.x - t.x, q.y - t.y)
        if (d < od) {
          od = d
          o = q
        }
      }
      if (o) {
        const lx = Math.min((o.x + (threat.x - o.x) * TRAP_SPRING.laneK) * a, t.x * a + TRAP_SPRING.laneUpFt)
        t = { x: a * lx, y: o.y + (threat.y - o.y) * TRAP_SPRING.laneK }
        urgency = 0.9
        faceX = threat.x
        faceY = threat.y
        job = 'lane'
        mk = o
      }
    } else if (b === seamMan && seamAt && carrier) {
      t = seamAt
      urgency = 0.85
      faceX = carrier.x
      faceY = carrier.y
      job = 'seam'
    } else if (b === laneMan && laneFrom) {
      const carrier = laneFrom
      // Take away the lane — and inside 35 ft, when every man in the slot is
      // covered, collapse ONTO the carrier (the shell: a body goal-side of
      // him, the designed second man on the puck). With a man open in the
      // slot he stays in the lane a third of the way in: two on the carrier
      // and nobody on the open man is the double-team the owner saw.
      const dN = Math.hypot(ownNetX - carrier.x, carrier.y)
      const covered = [...marks.values()]
      // Coverage holds its shape (owner: "3 defenders getting dragged to the puck carrier leaving
      // others wide open"): a slot man counts as covered only with his marker ON him. He counted
      // as covered the moment somebody was given him - his marker still 9-15+ ft away - and the
      // lane man collapsed onto the carrier: two on the puck, the slot man alone (flow.measure:
      // the open slot man was somebody's mark 95% of the time).
      const tight = (o: Body): boolean => {
        if (!(FLOW_PLAY.on && FLOW_PLAY.shape)) return covered.includes(o)
        for (const [m, q] of marks) if (q === o && Math.hypot(m.x - o.x, m.y - o.y) < DANGER_PLAY.tightFt) return true
        return false
      }
      const slotOpen = opp.skaters.some((o) => o !== carrier && Math.hypot(o.x - ownNetX, o.y) < 30 && !tight(o))
      // (ONE_GOES: with a man of ours on him already, the second does not come all the way)
      const f = dN < 35 && !slotOpen ? clamp((onHim ? ONE_GOES.supportFt : 5) / Math.max(dN, 1), 0.1, 0.5) : pkSys ? PK_PLAY.laneK : 0.3
      t = { x: carrier.x + (ownNetX - carrier.x) * f, y: carrier.y + (0 - carrier.y) * f }
      urgency = dN < 35 ? 1 : 0.85
      faceX = carrier.x
      faceY = carrier.y
      job = 'lane'
    } else if (spare.has(b) && (threat || loose)) {
      // The spare man: low support on the puck, goal-side of it.
      const q = threat ?? puck
      const dN = Math.max(Math.hypot(ownNetX - q.x, q.y), 1)
      const k = threat ? (onHim ? ONE_GOES.supportFt : 7) : 10
      t = { x: q.x + ((ownNetX - q.x) / dN) * k, y: q.y + (-q.y / dN) * k }
      // (the same for the spare: with a man in our slot whose marker is not on him yet, the spare
      // takes him - goal-side, tight - before he plays second man on the puck)
      if (FLOW_PLAY.on && FLOW_PLAY.shape) {
        let loose: Body | null = null
        let ld = Infinity
        for (const o of opp.skaters) {
          if (o === threat || opp.leaving.has(o)) continue
          // (ONE_GOES: not only in the slot - a man of theirs in his reach whom nobody has comes before a second man on the puck)
          const inSlot = inSlotFt(o.x, o.y, -a)
          if (!inSlot && !(onHim && o.x * a < -BLUE_X && Math.hypot(o.x - b.x, o.y - b.y) < ONE_GOES.pickFt)) continue
          let on = false
          for (const m of me.skaters) if (m !== b && Math.hypot(m.x - o.x, m.y - o.y) < DANGER_PLAY.tightFt) on = true
          const d = Math.hypot(o.x - b.x, o.y - b.y) + (inSlot ? 0 : ONE_GOES.pickFt)
          if (!on && d < ld) {
            ld = d
            loose = o
          }
        }
        if (loose) {
          const dl = Math.max(Math.hypot(ownNetX - loose.x, loose.y), 1)
          t = { x: loose.x + ((ownNetX - loose.x) / dl) * 2.6, y: loose.y + (-loose.y / dl) * 2.6 }
        }
      }
      urgency = 0.85
      faceX = q.x
      faceY = q.y
      job = 'lane'
    } else if (shapeWithPuck) {
      job = 'support'
      // A point man walks the LINE, holding the blue line from inside the
      // zone: he is the outlet and the shooter up top.
      const onPoint = inZone && b.player.position === 'D' && t.x * a < 45
      // (The net-front man holds the net front, and screens a shot from distance.)
      // W3 S8: on the power play the net-front role screens every shot from the top.
      const ppSys = S8_DEV.pp && PP_TABLES.has(table) ? ppSystemOf(table) : null
      const screenRole = spot.role === 'NET_FRONT' || (ppSys !== null && spot.role === ppSys.net)
      // (JOB_HOLD: with our pass in flight the screen reads the man it is going to - he dropped the screen for every
      // pass round the zone and took it up again on the catch)
      const shotFrom = carrier ?? (JOB_HOLD.on && loose && w.flightSide === me && w.passTo && me.skaters.includes(w.passTo) ? w.passTo : null)
      const far = FAR_POST.on && !me.powerPlay && spot.role === 'NET_FRONT' && inZone && shotFrom && shotFrom !== b && shotFrom.x * a > FAR_POST.x0 && shotFrom.x * a < FAR_POST.x1 && Math.abs(shotFrom.y) > FAR_POST.wallY &&
        stableDraw(w.possSince, (b.player.id as string) + ':far') < FAR_POST.base + FAR_POST.k * r01(b.player.ratings.mental.offensiveIQ)
      if (far) {
        t = { x: a * FAR_POST.x, y: -Math.sign(shotFrom.y) * FAR_POST.y }
        urgency = Math.max(urgency, 0.9)
        faceX = shotFrom.x
        faceY = shotFrom.y
      } else if (S4_DEV.screen && screenRole && inZone && shotFrom && shotFrom !== b && (me.playbook.screen > 0 || ppSys)) {
        // W3 S4: the screen. With the puck up top (a shot from distance) the
        // net-front man stands on the shot line a stride off the crease, his
        // back to the goalie: as far onto it as the system asks.
        const nx = a * GOAL_X
        const L = Math.hypot(shotFrom.x - nx, shotFrom.y)
        // (JOB_HOLD: a man already screening keeps it until the puck is `screenFt` inside the line - he flickered
        // screen <-> support as the carrier walked across 45 ft)
        if (L > (TIP_PLAY.on ? TIP_PLAY.minFt : SCREEN.minShotFt) - (JOB_HOLD.on && plans.get(b)?.job === 'screen' ? JOB_HOLD.screenFt : 0)) {
          const sx = nx + ((shotFrom.x - nx) / L) * SCREEN.outFt
          const sy = (shotFrom.y / L) * SCREEN.outFt
          const k = clamp(ppSys ? Math.max(me.playbook.screen, PP_SCREEN_K) : me.playbook.screen, 0, 1)
          t = { x: t.x + (sx - t.x) * k, y: t.y + (sy - t.y) * k }
          job = 'screen'
          urgency = Math.max(urgency, 0.8)
          faceX = shotFrom.x
          faceY = shotFrom.y
        }
      } else if (!(screenRole && inZone)) {
        // (a loose puck of ours: open ice relative to the puck)
        // (W3 S8: the power play holds its shape - open ice along the line of his spot, not a wander)
        t = getOpen(w, me, opp.skaters, b, t, carrier ?? puck, onPoint || ppSys !== null)
        if (ppSys && spot.role === ppSys.oneTimer && carrier && carrier !== b) {
          // the one-timer man: stick loaded, square to the passer
          job = 'oneTimer'
          faceX = carrier.x
          faceY = carrier.y
        }
        // He skates to his open ice with intent and stops on it — not a
        // creep that never quite arrives (the "standing" look).
        if (Math.hypot(t.x - b.x, t.y - b.y) > 3) urgency = Math.max(urgency, PLAN.supportUrgency)
      }
      if (onPoint && t.x * a < BLUE_X + (ZONE_PLAY.on ? ZONE_PLAY.pointFt : 3)) t = { x: a * (BLUE_X + (ZONE_PLAY.on ? ZONE_PLAY.pointFt : 3)), y: t.y }
      // Late to the line after the entry: get up there (the puck can come back).
      if (onPoint && b.x * a < BLUE_X + 2) urgency = Math.max(urgency, 0.95)
    }
    // (HOUSE: just won in our own end: the man in front of our net is not left yet)
    if (HOUSE.on && shapeWithPuck && !me.powerPlay && !me.shorthanded && puck.x * a < -BLUE_X && b.x * a < -BLUE_X && w.t - w.possSince < (b.player.position === 'D' ? HOUSE.stayS : HOUSE.stayFS)) {
      let man: Body | null = null
      let md = HOUSE.stayFt
      for (const o of opp.skaters) {
        if (opp.leaving.has(o) || -o.x * a < HOUSE.adv || -o.x * a > HOUSE.advIn || Math.abs(o.y) > HOUSE.halfW) continue
        const d = Math.hypot(o.x - b.x, o.y - b.y)
        // (one of ours nearer to him has him)
        if (d < md && !rest.some((m) => m !== b && Math.hypot(m.x - o.x, m.y - o.y) < d)) {
          md = d
          man = o
        }
      }
      if (man) {
        const dm = Math.max(Math.hypot(ownNetX - man.x, man.y), 1)
        const g = Math.min(HOUSE.gapFt + 1.5, dm * 0.4)
        t = { x: man.x + ((ownNetX - man.x) / dm) * g, y: man.y + (-man.y / dm) * g }
        urgency = Math.max(urgency, 0.9)
      }
    }
    if (b === slotMan && slotAt) {
      t = slotAt
      urgency = 1
      job = 'spot'
      mk = null
    }
    const step = steps.get(b)
    if (step) {
      t = step
      urgency = Math.max(urgency, 0.95)
      faceX = laneFrom!.x
      faceY = laneFrom!.y
      if (HIGH_BLOCK.job) job = 'lane'
    }
    // Delayed offside against us: everyone in the zone skates out to tag up.
    if (w.delayedOffside === me && b.x * a > BLUE_X - 1) {
      // (NO_TAG: this one is after the puck)
      t = w.noTag === b ? { x: clamp(puck.x, -92, 92), y: puck.y } : { x: a * (BLUE_X - 4), y: b.y }
      urgency = 1
    }
    // Onside discipline: while the puck is outside the zone, attackers stay
    // (or get back) onside — the tag-up.
    const early = shapeWithPuck && !inZone && !!carrier && goesEarly(w, a, b, carrier)
    if (early) {
      t = { x: a * (BLUE_X + 12), y: b.y }
      urgency = 1
    } else if (shapeWithPuck && !inZone && t.x * a > BLUE_X - 3) t = { x: a * (BLUE_X - 4), y: t.y }
    if (shapeWithPuck && !inZone && b.x * a + Math.max(0, b.vx * a) * 0.6 > BLUE_X - 1) urgency = Math.max(urgency, 0.95)
    // Defenders read the play facing the puck in their own half — but when a
    // carrier is coming with speed they pivot and skate (backward is slow).
    const rushing = theyHaveIt && carrier !== null && speedOf(carrier) > 15 && Math.hypot(carrier.x - b.x, carrier.y - b.y) < 40
    if (!shapeWithPuck && faceX === undefined && puck.x * a < 0 && !rushing) {
      faceX = puck.x
      faceY = puck.y
    }
    // D never let a man behind them: when they have it (or it's loose off
    // their stick), a defenceman stays goal-side of their deepest attacker —
    // where that attacker WILL be, not where he is.
    if (guard && b.player.position === 'D' && (!mk || (S9_DEV.markSafety && puck.x * a > -BLUE_X)) && safety < Infinity) {
      const line = theyHaveIt && puck.x * a > -BLUE_X ? (rushSafety.get(b) ?? safety) : safety
      // (GAP_PLAY: with the puck coming through the middle he stands up to it, on his side of it - he stood on a spot 15 ft inside
      // his own blue line, 40 ft off a carrier at the red line)
      const killUp = me.shorthanded && PK_UP_TABLES.has(table)
      if (GAP_PLAY.on && rushSafety.has(b) && theyHaveIt && carrier && (table === NZ_DEFENSE || killUp) && (!mk || b === tightD)) {
        // (the tight one has the carrier's lane whoever his check is - half the loose entries had the D across the ice)
        t = { x: a * clamp(Math.min(line, carrier.x * a - GAP_PLAY.min), -80, killUp ? PK_GAP.standX : GAP_PLAY.standX), y: b === tightD ? carrier.y * 0.75 : carrier.y * 0.2 - Math.sign(carrier.y || 1) * 8 }
        urgency = Math.max(urgency, 0.95)
      }
      if (t.x * a > line) {
        const back = t.x * a - line
        t = { x: a * Math.max(line, -84), y: t.y }
        if (back > 8) urgency = Math.max(urgency, 0.95)
        // (GAP_PLAY: he goes NOW, at full stride - the command below cut him to an easy 0.76, and he was still turning when they
        // were level with him)
        if (GAP_PLAY.on && back > 2 && theyHaveIt && puck.x * a > -BLUE_X) gapRace = true
      }
    }
    // W3 S10 (S10_DEV.weakLane, VT14 far side): defending in our half with
    // the puck on the strong side, the weak-side man holds the far lane - no
    // wider than the faceoff dots (DOT_Y) - unless a man of theirs out there
    // is near enough to be his (WEAK_LANE.coverFt). On the boards he was out
    // of the play: nobody to take, too far to help on a pass across or a man
    // at the far post.
    // (Not on the kill: the box / diamond is the PK system's own shape, S8.)
    if (S10_DEV.weakLane && !shapeWithPuck && !me.shorthanded && puck.x * a < 0 && t.x * a < 0 && Math.abs(puck.y) > 10 &&
      Math.abs(t.y) > DOT_Y && Math.sign(t.y) !== Math.sign(puck.y) &&
      !opp.skaters.some((o) => Math.abs(o.y) > DOT_Y && Math.sign(o.y) === Math.sign(t.y) && Math.hypot(o.x - b.x, o.y - b.y) < WEAK_LANE.coverFt)) {
      t = { x: t.x, y: Math.sign(t.y) * DOT_Y }
      // (out on the boards now: he skates in with intent, not a glide)
      if (Math.abs(b.y) > DOT_Y + 3) urgency = Math.max(urgency, PLAN.supportUrgency)
    }
    // (ONE_GOES: the spot of the strong-side defenceman hangs on the puck, so he skated along beside the man already on him - half of
    // the carries with two men after them. He lets him go and holds the near post and the ice in front of it, a stick-length goal-side.)
    if (onHim && threat && (b.player.position === 'D' || spot.role === 'DZ_SD' || spot.role === 'NZ_SD') && job === 'spot' && !mk && threat.x * a < -BLUE_X + 12 && Math.hypot(t.x - threat.x, t.y - threat.y) < ONE_GOES.dFt) {
      const wide = clamp(Math.abs(threat.y) / DOT_Y, 0, 1)
      const px = ownNetX + a * ONE_GOES.postFt
      const py = Math.sign(threat.y || 1) * ONE_GOES.postY * wide
      const dl = Math.max(Math.hypot(px - threat.x, py - threat.y), 0.1)
      // (in behind the net or in tight already: the post itself)
      const k = Math.min(1, ONE_GOES.dFt / dl)
      // (a forward lets him go altogether: into the middle, the top of the slot, where the next man of theirs comes)
      t = b.player.position === 'D'
        ? { x: threat.x + (px - threat.x) * k, y: threat.y + (py - threat.y) * k }
        : { x: ownNetX + a * ONE_GOES.midFt, y: Math.sign(threat.y || 1) * 4 }
      urgency = Math.max(urgency, 0.9)
    }
    // Caught up ice when they have it: BACKCHECK — sprint back goal-side.
    let backcheck = false
    if (gapRace) backcheck = true
    if (theyHaveIt && carrier && (b.x - carrier.x) * a > 6) {
      backcheck = true
      urgency = 1
    }
    // Any stick within reach of their puck can go for it.
    // (A second stick joins in on a carrier who is standing still.)
    if (theyHaveIt && carrier && speedOf(carrier) < 7 && Math.hypot(b.x - puck.x, b.y - puck.y) < REACH && out.pokes.length < 2) out.pokes.push(b)
    // (PERSONA: a sniper without the puck in their zone drifts to the high slot - where the shot is - in proportion
    // to how much of a shooter he is; not a screen or a set one-timer, not the power play's set-up)
    if (PERSONA.on && shapeWithPuck && puck.x * a > BLUE_X && b.player.position !== 'D' && job !== 'screen' && job !== 'oneTimer' && !me.powerPlay && !me.shorthanded) {
      const sn = clamp((r01(b.player.composites.scoring) - PERSONA.sniperFrom) / PERSONA.sniperSpan, 0, 1)
      if (sn > 0) {
        const k = PERSONA.slotPull * sn
        t = { x: t.x + (a * (GOAL_X - PERSONA.slotFt) - t.x) * k, y: t.y + (clamp(t.y, -PERSONA.slotHalfW, PERSONA.slotHalfW) - t.y) * k }
      }
    }
    // GET_OPEN: in their slot area without the puck he reads the same map as the carrier - standing there a moment, he cuts to the spot
    // around him with the best chance he can be fed at
    if (GET_OPEN.on && shapeWithPuck && carrier && carrier !== b && puck.x * a > BLUE_X && !me.powerPlay && !me.shorthanded && !opp.pulled && job !== 'screen' && job !== 'oneTimer' && b.x * a > BLUE_X + 8 && Math.hypot(a * GOAL_X - b.x, b.y) < GET_OPEN.ft && Math.abs(b.y) < GET_OPEN.halfW) {
      let cut = cutTo.get(b)
      if (cut && (w.t >= cut.until || Math.hypot(cut.x - b.x, cut.y - b.y) < 2)) {
        cutTo.delete(b)
        cut = undefined
      }
      if (!cut && speedOf(b) < GET_OPEN.stillV && Math.hypot(t.x - b.x, t.y - b.y) < GET_OPEN.stepFt) {
        let bs = 0
        for (let k = 0; k < 8; k++) {
          const qx = b.x + Math.cos((k * Math.PI) / 4) * GET_OPEN.stepFt
          const qy = b.y + Math.sin((k * Math.PI) / 4) * GET_OPEN.stepFt
          if (qx * a > GOAL_X - 8 || qx * a < BLUE_X + 8 || Math.abs(qy) > 28 || Math.hypot(qx - t.x, qy - t.y) > GET_OPEN.roamFt) continue
          if (me.skaters.some((m) => m !== b && Math.hypot(m.x - qx, m.y - qy) < 10)) continue
          const v = (0.02 + dangerAt(opp.skaters, qx, qy, a, 0.5)) * clamp(nearestTo(opp.skaters, qx, qy).d / 12, 0.2, 1) * passCompletion({ x: carrier.x, y: carrier.y }, { x: qx, y: qy }, 55, carrier, opp.skaters)
          if (v > bs) {
            bs = v
            cut = { x: qx, y: qy, until: w.t + GET_OPEN.holdS }
          }
        }
        if (cut) cutTo.set(b, cut)
      }
      if (cut) {
        t = { x: cut.x, y: cut.y }
        urgency = Math.max(urgency, PLAN.supportUrgency)
      }
    }
    const h = boardsClamp(t.x, t.y, 2)
    const dist = Math.hypot(h.x - b.x, h.y - b.y)
    // Exit test: a man who cannot get near his job for a while re-plans.
    const plan = setJob(plans, b, w.t, job, mk, spot.role)
    if (dist > PLAN.lostFt) {
      if (plan.lostSince < 0) plan.lostSince = w.t
      else if (w.t - plan.lostSince > PLAN.lostS) {
        tp.force = true
        plan.lostSince = -1
      }
    } else plan.lostSince = -1
    // (FACE_PLAY: a support man settling into his ice faces the puck carrier - stick ready for the pass, a shooter set
    // to one-time it - instead of the way he skated in)
    if (FACE_PLAY.on && job === 'support' && faceX === undefined && carrier && carrier !== b && weHaveIt && dist < FACE_PLAY.settleFt) {
      faceX = carrier.x
      faceY = carrier.y
    }
    // Far from the target → skate; close → settle into it.
    const speed = b.caps.top * (backcheck ? 0.97 : clamp(0.5 + urgency * 0.5 + dist / 120, 0.4, 0.96))
    cmds.set(b, {
      tx: h.x,
      ty: h.y,
      speed,
      arrive: true,
      // (support skating to new open ice keeps its intent: below 0.85 the
      // legs only glide — the creep that reads as a man standing still)
      urgency: gapRace || (house.has(b) && dist > 2) ? 1 : job === 'support' && dist > 3 && urgency >= PLAN.supportUrgency ? urgency : clamp(urgency * (dist > 25 ? 1.1 : 0.8), 0.2, 1),
      // (HOUSE: not on his man yet, he turns and skates with him; backing in, watching the puck, he was beaten to the slot)
      ...(faceX !== undefined && !(house.has(b) && dist > HOUSE.turnFt) ? { faceX, faceY } : {})
    })
  }
  // GAP_SKATE: the D who has the rush, whatever his spot was
  if (GAP_SKATE.on && tightD && theyHaveIt && threat && tightD !== lone && !chasers.has(tightD) && pool.includes(tightD) && tightD.stun <= 0) {
    const d = tightD
    const vIn = -threat.vx * a, adv = threat.x * a, gap = (threat.x - d.x) * a
    const need = gapNeedMatched(d, me.tactics.gapControl ?? 0.5) + (me.shorthanded ? PK_GAP.roomFt : 0) + (outnumbered ? GAP_SKATE.outFt : 0)
    const closing = Math.max(0, vIn + d.vx * a)
    if (vIn > GAP_SKATE.minV && adv < GAP_SKATE.fromAdv && adv > -GAP_SKATE.toAdv && gap > GAP_SKATE.beatFt && gap < need + closing * GAP_SKATE.readyS && Math.hypot(gap, threat.y - d.y) > GAP_SKATE.onFt) {
      const back = clamp(vIn + (need - gap) * GAP_SKATE.gapK, -GAP_SKATE.upV, d.caps.top)
      const side = clamp((threat.y * GAP_SKATE.wallK - d.y) / GAP_SKATE.sideS + threat.vy * 0.5, -14, 14)
      const v = Math.min(Math.hypot(back, side), d.caps.top)
      const face = back < d.caps.topBack * 0.9
      cmds.set(d, { tx: d.x - a * back * 1.5, ty: d.y + side * 1.5, speed: v, arrive: false, urgency: 1, ...(face ? { faceX: threat.x, faceY: threat.y } : {}) })
    }
  }
}
