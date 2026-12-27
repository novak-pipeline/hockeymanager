/**
 * What a skater does with himself when he is not in an action clip: how tall he stands, how he carries his stick,
 * which way he looks, when he pushes and when he glides.
 *
 * Counted on NHL broadcast footage (2026-12-22, 138 men in live play drawn at random from 22 clips, by eye):
 * standing tall 24%, medium 47%, low 29%; one hand on the stick 39%; blade off the ice 29% (4% within ~15 ft of the
 * puck, 38% away from it); gliding 55%; head turned off the way the skates point 30% (47% while gliding). Ours held
 * one crouch, two hands and the blade down at all times.
 * (Max, same day: the free arm looked awkward. Both hands stay on, relaxed; one comes off only in a full sprint.)
 *
 * Every habit is driven by the sim: how hard he works (skateEffort.ts), how near the puck is or is about to be, whether
 * a pass is on its way to him, how close an opponent is, whether he covers a man, whether play is dead. Men differ by
 * a stable number made from their id, never by a roll of the dice. The pose OWNS the trunk's lean and the hips' height
 * (athlete.ts settleTorso and footLock.ts read them): nothing is added on top of the old crouch.
 *
 * Pure (no THREE): unit-tested in skaterHabits.test.ts.
 */
import { ARM_DRIVE, armDrive } from './armDrive'
import { followStep, type Spring } from './springs'

export const HABITS = {
  /** Trunk lean from vertical (rad) and hip height (share of a straight leg) at posture 0 (low), 0.5 and 1 (tall). */
  lean: [0.86, 0.54, 0.13],
  hip: [0.8, 0.9, 0.985],
  /** Quick to drop, slower to rise (half-lives, s). */
  dropHl: 0.11,
  riseHl: 0.3,
  /** The stick comes down fast and goes up at leisure (half-lives, s). */
  stickDownHl: 0.09,
  stickUpHl: 0.24,
  /** The most force behind each change (value per s²): posture (its whole range is about 1.8 ft of head), stick, look (rad). */
  posturePush: 34,
  stickPush: 75,
  lookPush: 50,
  /** The puck this near (ft) has him fully in it / not at all. */
  puckFt: [10, 36],
  /** An opponent this near (ft) has him ready, only with the puck within puckFt[1]. */
  threatFt: [5, 13],
  /** How far ahead he reads the play (s). */
  aheadS: 0.6,
  /** A full sprint, the only time a hand comes off: skating this fast (ft/s) and driving this hard. Easier to stay in than to start. */
  sprintFt: [20, 17],
  sprintDrive: [0.65, 0.45],
  /** Free time needed before the blade comes up: his own mark lies in this band. */
  raiseAt: [0.42, 1.08],
  /** He settles into a carry: this long free before the stick goes loose, and this long either way before he changes again
   *  for less than real business (the puck near, a pass, the puck his: those bring both hands down at once) (s). */
  looseAfterS: 0.35,
  looseHoldS: 1.1,
  callAt: 0.72,
  /** How much the play has a man in the same end as the puck, and one who is open for a pass. */
  inPlayAt: 0.6,
  openAt: 0.9,
  /** Nobody this near him: he is open (ft). A pass this long still finds him outside the puck's end (ft). */
  openFoeFt: 6,
  openPassFt: 45,
  /** Chest and neck + head turn, at most (rad). A look further round than `loseRad` is not tried. */
  chestMax: 0.5,
  neckMax: 1.05,
  loseRad: 2.7,
  lookHl: 0.12,
  /** A look at the man he covers: when that man has moved this far (ft) since he last saw him, for this long (s). */
  glanceFt: 9,
  glanceS: 0.45,
  /** On the puck, how near an opponent is changes his stance: pressed at the first (ft), alone at the second. Alone he stands up this much, pressed he
   *  goes down this much (posture); and men differ by this much more on it than off it. */
  pressFt: [6, 15],
  carry: [0.24, 0.2],
  carryOwn: 0.35,
  /** Play dead: how much lower than upright the man who recovers bent over stands, and how far apart they look (rad). */
  breath: 0.45,
  idleLook: 1.8,
  /** The surge on each push (drawn only): how far the body runs ahead of / behind the sim's spot (ft). */
  surgeFt: 0.11,
} as const

/** What the renderer knows about him this frame. Distances in ft, speed in game ft/s. */
export interface HabitInput {
  /** 0 = gliding, 1 = driving (skateEffort.ts). */
  drive: number
  speedFt: number
  /** To the puck now, and in HABITS.aheadS where he and the puck will be. */
  puckFt: number
  puckAheadFt: number
  /** He has the puck, is about to pick it up, or a pass is on its way to him. */
  involved: boolean
  /** Nearest opponent. */
  foeFt: number
  /** In the same end as a live puck: he is part of the play however far off it is. */
  inPlay?: boolean
  /** His side has the puck, nobody is on him and it could come to him: knees bent, blade down, asking for it. */
  open?: boolean
  /** He covers a man or a lane, or chases the puck (the engine's job for him). */
  job: 'cover' | 'chase' | 'free'
  /** 0..1 skating backward. */
  backward: number
  /** Play is dead. */
  dead: boolean
  /** Backing up in front of the man with the puck, within a stick's length or two: one hand, the stick out at him (a poke check). */
  guard?: boolean
  /** Yaw from his heading to what he watches (rad), and to the man he covers with where that man is (null = nobody). */
  watch: number
  mark: { yaw: number; x: number; z: number } | null
}

export interface HabitState {
  /** His own numbers, 0..1 (stable per man). */
  own: { stance: number; hand: number; stick: number; foot: number; arm: number }
  posture: Spring
  raise: Spring
  oneHand: Spring
  look: Spring
  /** How far his arms go with his push (armDrive). */
  arms: Spring
  /** How much he is in the play, 0..1 (eased only through what it drives). */
  /** On the puck: 1 = alone with it, -1 = a man on him, 0 = off it. */
  gear: number
  engaged: number
  /** Which way round he last looked, for a target behind him. */
  side: number
  seen: { x: number; z: number } | null
  glance: number
  fresh: boolean
  /** The loose carries he is in (blade up, one hand), and how long each has been so / been asked otherwise (s). */
  up: Latch
  hand: Latch
}
interface Latch { on: boolean; t: number; ask: number }

/** A stable 0..1 from a man's id. */
export function ownNumber(id: string, salt: number): number {
  let h = 2166136261 ^ salt
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function newHabits(id: string): HabitState {
  return {
    own: { stance: ownNumber(id, 1), hand: ownNumber(id, 2), stick: ownNumber(id, 3), foot: ownNumber(id, 4), arm: ownNumber(id, 5) },
    posture: [0.5, 0], raise: [0, 0], oneHand: [0, 0], look: [0, 0], arms: [0, 0], engaged: 1, gear: 0, side: 1, seen: null, glance: 0, fresh: true,
    up: { on: false, t: 0, ask: 0 }, hand: { on: false, t: 0, ask: 0 },
  }
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const mix = (band: readonly [number, number] | readonly number[], k: number): number => band[0]! + (band[1]! - band[0]!) * k

/** How much the play has him, 0 (nothing to do) .. 1 (on the puck). */
export function engagement(i: HabitInput): number {
  if (i.dead) return 0
  if (i.involved) return 1
  const d = Math.min(i.puckFt, i.puckAheadFt)
  const near = 1 - smooth(HABITS.puckFt[0], HABITS.puckFt[1], d)
  const foe = (1 - smooth(HABITS.threatFt[0], HABITS.threatFt[1], i.foeFt)) * (1 - smooth(25, 55, d))
  const job = i.job === 'chase' ? 0.8 : i.job === 'cover' ? 0.45 * (1 - smooth(30, 60, d)) : 0
  // (Max: an uncovered point man wanting a pass is not relaxed; only a man surely out of the play is)
  return clamp(Math.max(near, 0.6 * foe, job, i.open ? HABITS.openAt : i.inPlay ? HABITS.inPlayAt : 0), 0, 1)
}

/** The posture he wants: 0 low, 1 tall. */
export function wantPosture(i: HabitInput, engaged: number, stance: number): number {
  const own = 0.3 * (stance - 0.5)
  // (a whistle: some stand up straight, some stay bent over their skates getting their breath)
  if (i.dead) return clamp(1 - HABITS.breath * (1 - stance) ** 2 - 0.35 * i.drive, 0, 1)
  // (Max: a carrier only ever skated in one relaxed stance. Alone he stands up over the puck, with a man on him he gets down over it)
  const free = i.involved ? smooth(HABITS.pressFt[0], HABITS.pressFt[1], i.foeFt) : 0
  const gear = i.involved ? mix([-HABITS.carry[1], HABITS.carry[0]], free) + HABITS.carryOwn * (stance - 0.5) * free : 0
  const rest = 1.03 + gear + own * (i.open ? 0.4 : 1) - 0.5 * engaged - 0.16 * i.backward - (i.open ? 0.12 : 0)
  return clamp(rest - (0.44 + 0.14 * engaged) * i.drive - 0.12 * smooth(20, 28, i.speedFt), 0, 1)
}

/** A carry he settles into: slow to take up, held a while, dropped at once when the play calls him. */
function settle(l: Latch, want: boolean, called: boolean, dt: number, fresh: boolean): number {
  l.t += dt
  l.ask = want !== l.on ? l.ask + dt : 0
  if (fresh || (l.on && called) || (want !== l.on && l.ask >= HABITS.looseAfterS && l.t >= HABITS.looseHoldS)) {
    const on = want && !called
    if (on !== l.on) { l.on = on; l.t = 0; l.ask = 0 }
  }
  return l.on ? 1 : 0
}

/** Step one man by `dt` game seconds. A seek (`fresh`) takes every value at once. */
export function stepHabits(s: HabitState, i: HabitInput, dt: number): HabitState {
  const e = (s.engaged = engagement(i))
  const free = 1 - e
  s.gear = i.involved && !i.dead ? 2 * smooth(HABITS.pressFt[0], HABITS.pressFt[1], i.foeFt) - 1 : 0
  const posture = wantPosture(i, e, s.own.stance)
  // both hands stay on the stick; one comes off only to pump the arm in a flat-out sprint
  const called = i.involved || e > HABITS.callAt
  const k = s.hand.on ? 1 : 0
  const sprint = !i.dead && i.backward < 0.3 && i.speedFt > HABITS.sprintFt[k]! && i.drive > HABITS.sprintDrive[k]!
  const hand = settle(s.hand, sprint || !!i.guard, called && !i.guard, dt, s.fresh)
  const up = settle(s.up, free - 0.3 * i.drive > mix(HABITS.raiseAt, s.own.stick), called, dt, s.fresh) * (1 - 0.35 * i.drive) * (1 - 0.5 * i.backward)

  // the head: the puck, but a look at the man he covers when that man has moved since he last saw him
  // (play dead: nobody has to watch the puck, so each man looks off his own way)
  let aim = i.watch + (i.dead ? HABITS.idleLook * (s.own.hand - 0.5) : 0)
  if (i.mark && !i.involved && !i.dead) {
    if (!s.seen) s.seen = { x: i.mark.x, z: i.mark.z }
    const moved = Math.hypot(i.mark.x - s.seen.x, i.mark.z - s.seen.z)
    if (s.glance <= 0 && moved > HABITS.glanceFt) s.glance = HABITS.glanceS
    if (s.glance > 0) {
      aim = i.mark.yaw
      s.glance -= dt
      s.seen.x = i.mark.x
      s.seen.z = i.mark.z
    }
  } else { s.seen = null; s.glance = 0 }
  // straight behind him, the head keeps the side it was on instead of swinging right round
  if (Math.abs(aim) > HABITS.loseRad) aim = s.side * HABITS.loseRad
  else if (Math.abs(aim) > 0.2) s.side = Math.sign(aim)
  const look = clamp(aim, -(HABITS.chestMax + HABITS.neckMax), HABITS.chestMax + HABITS.neckMax)

  const arms = armDrive(s.own.arm, i)
  if (s.fresh || dt <= 0) {
    if (s.fresh) {
      s.posture = [posture, 0]; s.raise = [up, 0]; s.oneHand = [hand, 0]; s.look = [look, 0]; s.arms = [arms, 0]
      s.fresh = false
    }
    return s
  }
  followStep(s.posture, posture, posture < s.posture[0] ? HABITS.dropHl : HABITS.riseHl, dt, HABITS.posturePush)
  followStep(s.raise, up, up < s.raise[0] ? HABITS.stickDownHl : HABITS.stickUpHl, dt, HABITS.stickPush)
  followStep(s.oneHand, hand, hand < s.oneHand[0] ? HABITS.stickDownHl : HABITS.stickUpHl, dt, HABITS.stickPush)
  followStep(s.look, look, HABITS.lookHl, dt, HABITS.lookPush)
  followStep(s.arms, arms, i.involved ? ARM_DRIVE.calledHl : arms > s.arms[0] ? ARM_DRIVE.upHl : ARM_DRIVE.downHl, dt)
  return s
}

/** The least his blade lies out to his forehand side (rad). */
const BLADE_OUT = 0.18
/**
 * Which way his blade lies when the puck is not his (rad round from straight ahead, + = out to his forehand): each man has
 * his own habit, from a little to his forehand side to well out beside him, and it turns toward the puck he is waiting for. On the
 * puck, and the harder he works, it comes back in front of him.
 */
export function bladeAim(own: number, look: number, engaged: number, drive: number, forehand: 1 | -1): number {
  const rest = (1 - 0.55 * clamp(drive, 0, 1)) * (1 - 0.6 * clamp(engaged, 0, 1))
  // (never straight ahead or across him: the stick held out like a lance, VT17)
  return clamp(BLADE_OUT + 0.92 * own * ((rest - 0.18) / 0.82) + clamp(look * forehand * 0.4, -0.45, 0.45), BLADE_OUT, 1.1)
}

const three = (v: readonly number[], p: number): number => {
  const k = clamp(p, 0, 1) * 2
  return k < 1 ? v[0]! + (v[1]! - v[0]!) * k : v[1]! + (v[2]! - v[1]!) * (k - 1)
}
/** The trunk's lean (rad) at a posture. */
export const postureLean = (p: number): number => three(HABITS.lean, p)
/** The hip joints' height over the ankle (ft) at a posture, for a leg this long. */
export const postureHip = (p: number, legFt: number): number => three(HABITS.hip, p) * legFt

/** Split a look between chest and neck: the neck goes first, the chest takes what is left and a share of a far look. */
export function splitLook(look: number, chestFree: number): { chest: number; neck: number } {
  const chest = clamp(look * 0.32, -HABITS.chestMax, HABITS.chestMax) * clamp(chestFree, 0, 1)
  return { chest, neck: clamp(look - chest, -HABITS.neckMax, HABITS.neckMax) }
}

/**
 * The surge on each push, drawn only: how far ahead of the sim's spot (ft, along his travel) the body is at this
 * stride phase. His speed rises through each push and falls on the glide between; over a push it adds up to nothing,
 * so he is never more than surgeFt off the sim. (It belongs here and not in the sim: the sim's positions are kept a
 * few times a second, too coarse to hold a 2-3 Hz ripple, and its averages must not move.)
 */
export const strideSurge = (phase: number, drive: number): number => HABITS.surgeFt * clamp(drive, 0, 1) * -Math.cos(2 * phase)
