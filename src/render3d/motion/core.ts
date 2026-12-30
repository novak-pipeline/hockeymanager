/**
 * The skating core (docs/handoff/skating.md): one authored full-body movement owns a skater's hips, legs, skates, back and head.
 * The keys (moves.ts) say what a coach sees: where each skate is on the ice, how straight the leg, how high the hips, where the
 * weight. Code adds only what a clip cannot know: a skate runs along its own path, the lean comes from the sim's acceleration,
 * the head finds the play. The rig is solved to that once; nothing after it moves the body.
 *
 * Everything here is in his own frame, authored LEFT-handed like the rest of the rig: +x his blade side, +z ahead, ft and rad.
 * A right shot is mirrored afterwards, so his world is read through `m` = -1.
 */
import * as THREE from 'three'
import type { AthleteRig, BoneName } from '../athlete'
import { limbQuats } from '../fightPose'
import { followSpring } from '../footLock'
import { followStep } from '../springs'
import { solveTwoBone } from '../pose'
import { postureHip, postureLean } from '../skaterHabits'
import { unsm } from './tieStance'
import { GAITS, LEAD, PUSHES, SHAPES, TOE_OFF, track, type Push, type PushName, type Shape } from './moves'
import { noAsk, type BodyAsk } from './plugs'
import { Eased } from './lastWord'
import { soft, TRUNK_LIM } from './bodyWord'
import { ownNumber } from '../skaterHabits'
import { seedOf, styleFor, type Style } from './style'
import type { BodyBuild } from '../../domain/bodyBuild'

type Side = 'L' | 'R'
type Spring = [number, number]
const SIDES: readonly Side[] = ['L', 'R']
const sideOf = (h: Side): 1 | -1 => (h === 'L' ? 1 : -1)
const other = (h: Side): Side => (h === 'L' ? 'R' : 'L')
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const sm = (t: number): number => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x) }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const G = 32.2

export const CORE = {
  /** Work (ft/s² of speed asked for, plus what the ice takes) that is a full stride. */
  fullFt: 9,
  /** Below this much work (over half a second) he strides in runs with a ride between; above the second he never stops. */
  runTo: [0.8, 1.15],
  /** ...and under this he does not push at all. */
  coastAt: 0.12,
  /** A leg may leave its skate this far short of where it should be before the skate is told (ft). */
  shortFt: 0.08,
  /** A skate his hips have turned away from stays just off the ice this long (s). */
  skimS: 0.12,
  /** ...nor when he loses speed faster than this (ft/s²). */
  loses: -1,
  /** ...but a run he has begun gets its second push until he loses this much (ft/s²): one leg out alone between two glides is no way to skate. */
  runOut: -2,
  /** An easy push, as a share of a full one, and the work that has to last for a full one. */
  easyPush: 0.15,
  fullPush: 0.85,
  dragFt: 1.0,
  /** Going after the man with the puck he works this much harder than the sim's own speed asks (ft/s²): he digs, he does not ride along. */
  chaseFt: 4,
  /** On a rush with the puck (carrierRush.ts) he works this much harder (ft/s²), carries himself this much of his posture lower, his back goes this much
   *  further over (rad), and a run of strides ends only when he loses this much (ft/s², slowly followed: a push at the puck is not slowing down). */
  rush: [4.5, 0.85, 0.1, -2.5],
  /** ...and holding his speed there he takes longer over each push: by this share, none of it once he gains this much (ft/s²). */
  rushEasy: [0.35, 5],
  /** ...and a wide, heavy man has this much of all of it: digging without a rest his legs, out to the sides, ran through his own stick. */
  rushWide: 0.4,
  dragPerFt: 0.07,
  /** Losing speed faster than this (ft/s²) from faster than this (ft/s) is a stop on the edges; easier than the second it ends. */
  stopFt: [17, 7],
  stopFrom: 9,
  stopLost: 3.4,
  /** Sideways pull (ft/s²) where crossovers begin and are full; where a turn without work becomes a carve. */
  crossFt: [9, 17],
  carveFt: [9, 20],
  /** The lean into a pull (rad at most), and the share of it the skates give rather than the hips. */
  leanMax: 0.64,
  /** How much of a pull straight ahead of him or behind him he leans into (a curve takes all of it). */
  leanAhead: 0.62,
  feetShare: 0.38,
  /** How slowly his hips go forward or back over his skates as he gains or loses speed (half-life, s; a stop has its own pace): with a man on him his speed
   *  goes up and down twice a second, and leaning into every bit of it threw him a foot forward and back. 0 = at once. */
  foreS: 0.3,
  /** ...but he goes into his first strides at once, for the second number (s): after standing (slower than the first, ft/s) for the third (s), or just come on
   *  over the boards at any speed. One who only passes through slow, with a man on him, is not setting off: each dip would throw him forward again. */
  foreFrom: [2, 0.9, 0.5],
  /** How far his whole body goes to each side of his line on a full stride (ft), and the most a man stands still before he shifts his feet (s). */
  weaveFt: 0.5,
  /** How slowly he goes down into a harder pace and comes up out of it (half-life, s). */
  seatS: 0.4,
  /** The deepest he sits while he skates (hips over his ankles, share of a straight leg), and how softly he comes to it (ft). */
  sit: [0.6, 0.1],
  /** Riding between his pushes he stands up out of his seat: by this share of it, and this slowly (half-life, s). */
  rest: [0.5, 0.55],
  /** Alone on the puck and not gaining speed he stands up over it: by this much posture, this share of his seat and his lean; with a man on him he
   *  gets down over it by this much (ft; his hips and knees only: with his back too, every pass he made then lifted it again). This slowly down, and up (half-life, s). Gaining speed faster than the first (ft/s²) he goes down to it, all of it at the second. */
  gear: [0.3, 0.75, 0.14, 0.6, 1],
  /** ...and he only gets up while his legs are easy: from the first effort (0..1, slowly followed) less, at the second not at all. */
  gearEasy: [0.35, 0.75],
  gearFt: [1, 4],
  /** Of the bend of his back in a take and in a pass: this much is his own, the rest the pose's (swingRig.ts atOwnLean). */
  passLean: 0.8,
  /** An upright man carries himself upright while he is at ease. With the play on him this share of it is left; this slowly (half-life, s), between these postures. */
  carriage: [0.2, 0.8, 0.2, 0.6],
  /** How far his back goes down into each push (rad), and by when in the push it is up again (0..1 of the stride). */
  beat: [0.06, 0.7],
  /** At full speed his back goes further down while he strides: by this much (rad), from the first speed to the second (ft/s). NHL film: 47 degrees at 25 and over, ours 38. */
  fast: [0.1, 20, 26, 0.6],
  /** A skate left this far behind his hips begins to come along on its toe, and by the second he has no weight on it (ft): it does not pull him down to it. */
  trail: [1.2, 1.7],
  /** ...and that goes on into the push that leg begins, until it is this far along: by then the push itself gives him the room. */
  trailTo: 0.4,
  /** His weight goes down and comes up at a body's pace (half-life, s), whatever asked for it: a brake, a turn, setting off. 0 = as fast as the ask. */
  sinkS: 0.12,
  /** After a stop on the edges the work he is asked for NOW decides his first push, for this long (s): the slow memory of the brake kept him gliding. */
  againS: 0.8,
  /** ...and he gets down to that push this quickly (half-life, s), instead of standing up first. */
  againSeat: 0.12,
  /** 1 = in a stop his skates stand no further from his hips than his legs reach at the height he is at; a leg out of reach pulled him down to his knees. */
  stopReach: 1,
  /** How slowly his back and his height answer a crossover, and his back a turn to skate backward (half-life, s): one step across is not worth getting up for. 0 = at once. */
  crossS: 0.3,
  bendS: 0.25,
  /** The deepest he sits in a stop, and how softly he comes to it (as `sit`); 0 = no end to it: a stop, a deke and a man on him all let him down. */
  stopSit: [0.62, 0.12],
  /** 1 = a clip that keeps some of his own bend (plugs.ts `bend`) does so; 0 = every clip stands him at its own angle. */
  clipBend: 1,
  idleS: 0.9,
  /** The quickest a skate turns on the ice and in the air (rad/s). */
  turnIce: 13,
  turnAir: 13,
  /** How far his toes go from the way his hips face, out and in (rad): hip, knee and boot together. And how long a skate waits in the air for his hips (s). */
  toesOut: 1.4,
  toesIn: 0.8,
  wait: 0.5,
  /** Under the first speed his skates are pinned; over the second they run (ft/s). */
  stand: [1.7, 2.6],
  /** Gaining speed over this (ft/s) he steps off, and the step lands this far ahead of him (s of his speed). */
  setOff: 0.7,
  stepLead: 0.12,
} as const

interface Leg {
  /** The push: progress, or -1 = he stands or glides on it. Its kind, size and time are fixed when it starts. */
  u: number
  kind: PushName
  amp: number
  secs: number
  angle: number
  /** How far it was set down across the other skate (ft, toward the inside of the curve). */
  cross: Spring
  pin: { x: number; z: number; yaw: number } | null
  hold: number
  step: number
  from: { x: number; z: number; yaw: number }
  yaw: Spring
  /** The blade runs heel first over the ice. */
  back: boolean
  /** Picked up to be turned round (a pivot): progress, or -1. */
  round: number
  was: { x: number; z: number } | null
  /** Which way he was going when it began (rad, his frame), kept to a push his hips can make; heel first or not is settled then. */
  rev: boolean
  dir: Spring
  ease: Ease[]
  /** Where the pose wanted the skate last frame, and how far the ice keeps it from there (ft, world). */
  goal: { x: number; z: number } | null
  held: { x: number; z: number; vx: number; vz: number }
  /** How much further round than his leg goes the skate would have to be (rad, + = toes out), and how long it has waited for that (s). */
  past: number
  waited: number
  /** Which way the knee points off his hips (rad): it follows the skate, and does not spin with it. */
  knee: Spring
  /** The ice had it too far from where the push wanted it: the push is over and it comes off the ice. */
  letGo: boolean
  /** How far the boot is tipped onto its edge (rad): with his shin, but a skate he stands on keeps its edge while he moves over it. */
  tip: number
  /** The heel's rise as a push was cut short, and where in the step: it comes down over the step. */
  heel: [number, number]
  /** Off the ice last frame. */
  up: boolean
  /** In the air, past his body: no faster off or down than a leg can swing a boot. */
  boot: Eased
  /** How long yet it only skims the ice, because his hips turned further than the leg does (s). */
  skims: number
  /** How far his leg left it short of where it should be, last frame (ft, world). */
  short: { x: number; z: number }
  /** How fast it goes sideways over the ice (ft/s, its own left +). */
  side: number
}
/** Whatever makes a value jump, it does not jump: the step is taken out where it happens and given back over the next moments. */
/** The hardest his weight is thrown when he starts to do something new (ft/s², rad/s²): a body gathers speed, it does not have it at once. */
/**
 * A blade on the ice runs along its length and nowhere else. `slip` = the sideways creep it is allowed (ft/s), `steer` = how hard it
 * curves back toward where the pose wants it (1/s), `mid` = where along it that
 * holds (ft ahead of the ankle), `up` = off the ice (ft), `far` = held this far off (ft) it is picked up and set down again.
 */
const ICE = { slip: 0.25, steer: 7, far: 0.42, home: 0.06, up: 0.05, mid: 0.15, bite: 330, most: 0.7, boot: 380 }
const EASE = { ft: 30, rad: 10, turn: 14, blade: 650, boot: 270 }
interface Ease { at: number; d: number; off: number; set: boolean; hit: boolean }
const ease = (): Ease => ({ at: 0, d: 0, off: 0, set: false, hit: false })
function smooth(e: Ease, to: number, dt: number, step: number, hl: number): number {
  if (!e.set || dt <= 0) { if (!e.set) { e.off = 0; e.d = 0 } e.set = true; e.at = to; return to + e.off }
  const jump = to - e.at - e.d * dt
  // (one step at a time: two frames running of it is not a step but how fast he moves)
  if (Math.abs(jump) > step && !e.hit) { e.off -= jump - Math.sign(jump) * step; e.hit = true }
  else { e.d = (to - e.at) / dt; e.hit = false }
  e.at = to
  e.off *= 0.5 ** (dt / hl)
  return to + e.off
}
export type MoveName = 'stand' | 'glide' | 'stride' | 'start' | 'cross' | 'carve' | 'stop' | 'back'
interface Man {
  id: string
  /** Where his body was drawn last frame (ft, world). */
  at: { x: number; z: number }
  style: Style
  legs: Record<Side, Leg>
  last: Side
  since: number
  /** Pushes since he last stood still (the first few are short running steps). */
  steps: number
  /** Every push he has made; the strides of this run, how many it has, and how long he rides after it (s). */
  pushes: number
  run: number
  runFor: number
  rideFor: number
  /** How he has been gaining or losing speed over the last half second (ft/s²): one twitch does not start him striding. */
  gain: Spring
  /** 1 = riding on both skates between runs of strides. */
  riding: Spring
  /** This glide's own shape, on top of his usual one, and what he was doing when it was last picked. */
  vary: { half: Spring; stagger: Spring; drop: Spring; lean: Spring; to: Shape; at: string; n: number }
  t: number
  seed: number
  vx: number
  vz: number
  v: Spring
  ax: Spring
  az: Spring
  /** Speed gained (ft/s²), and how hard he is turning, toward his blade side (-1..1), read a little early. */
  along: Spring
  turn: Spring
  need: Spring
  /** How deep he sits to it and how far his back is over (0..1): his legs change with every push, this over a few strides. */
  /** How long he has been riding without a push, as it shows in his legs (0..1). */
  rest: Spring
  /** ...and how he stands on the puck: up to 1 alone and easy, down to -1 with a man on him. */
  gear: Spring
  seat: Spring
  /** How far he is down from standing to skating (0..1), as slow as his seat. The curve is taken before the wait: after it, it made the slow way down quick again. */
  down: Spring
  /** His back in time with his pushes: down into each one, up again as the leg comes home (rad). */
  beat: Spring
  back: boolean
  backW: Spring
  travel: number
  weave: Spring
  /** 1 = he is in his own stride (or none), 0 = in a push everybody makes alike. */
  gaitW: Spring
  /** Standing: how long on the same two feet (s), how many times he has shifted them, and the stance he shifted to (ft). */
  still: number
  shifts: number
  stance: { half: number; stagger: number }
  pelvis: Spring
  stop: Spring
  stopping: boolean
  /** 0..1: how much of his own upright carriage shows (all of it at ease). */
  easy: Spring
  /** How far he is into top speed, slowly followed: a turn or one push does not take the lean out of his back. */
  fast: Spring
  /** What he has lost since he began to slow hard (ft/s): a stop is a real loss of speed, not one jolt. */
  lost: number
  stopSide: 1 | -1
  /** How much of this stop is a snowplough: settled as he goes into it. */
  plough: number
  /** Side on to the way he goes (0..1): turning to go backward, or back again. And which way round he is going. */
  pivot: Spring
  pivotWay: 1 | -1
  off: number
  /** His hips coming round between forward and backward (0..1, over a third to half a second), over which side, and where they are going. */
  round: number
  roundSide: 1 | -1
  hipsTo: number
  carve: Spring
  tight: Spring
  hx: Spring
  hy: Spring
  /** How low he carries himself (ft), before what a push, a deke or a lean add for a moment. */
  low: Spring
  /** `seat` and `down` as his hips have them. */
  hips: [Spring, Spring]
  /** What is left of the time after a stop in which he sets off at once (s). */
  again: number
  hz: Spring
  lean: Spring
  tilt: Spring
  twist: Spring
  counter: Spring
  look: Spring
  posture: Spring
  lead: Spring
  trunk: Spring
  /** How far his hips are let down because a leg is too short (ft). */
  short: Spring
  /** The most height the skates allowed his hips last frame (ft). */
  top: number
  crossDir: number
  /** The same as his back and his height have it, and `backW` as his back has it. */
  crossed: Spring
  /** The pull ahead or behind that he leans against (ft/s²). */
  fore: Spring
  /** 1 = he stands, has only just set off or has only just come on, down to 0. */
  setOff: number
  /** How long he has stood (s). */
  stood: number
  bends: Spring
  fresh: boolean
}
/** The movement of a push: his own, but for the first steps, which are everybody's. */
const pushOf = (s: Man, k: PushName): Push => (k === 'stride' ? GAITS[s.style.gait].push : k === 'under' ? GAITS[s.style.gait].under : k === 'cut' ? GAITS[s.style.gait].cut : k === 'start' ? GAITS[s.style.gait].start : PUSHES[k])
const leg = (): Leg => ({ u: -1, kind: 'stride', amp: 0, secs: 1, angle: 0, cross: [0, 0], pin: null, hold: 0, step: -1, from: { x: 0, z: 0, yaw: 0 }, yaw: [0, 0], back: false, round: -1, past: 0, waited: 0, was: null, rev: false, dir: [0, 0], ease: [ease(), ease(), ease()], goal: null, held: { x: 0, z: 0, vx: 0, vz: 0 }, boot: new Eased(), skims: 0, short: { x: 0, z: 0 }, side: 0, letGo: false, tip: 0, heel: [0, 0], up: false, knee: [0, 0] })
const s0 = (): Spring => [0, 0]

export interface CoreInput {
  id: string
  /** His skating, strength and height, when the game knows them. */
  build?: BodyBuild | null
  /** Game seconds since the last frame; `cut` = a seek. */
  dt: number
  cut: boolean
  /** Over the ice (world ft/s). */
  vx: number
  vz: number
  /** 0 low .. 1 tall (skaterHabits.ts), and what he looks at off his heading (rad, + = his left in the world). */
  posture: number
  /** On the puck: 1 = alone with it, -1 = a man on him, 0 = off it. */
  gear?: number
  /** Choreographed shootout pushes while the recorded path sheds speed. */
  approach?: number
  /** 0..1: he is after the man with the puck and does not have him yet. */
  chase?: number
  /** 0..1: the puck is his and there is ice in front of him (carrierRush.ts). */
  rush?: number
  look: number
  /** No new push begins (an action has set his feet). */
  set: boolean
  ask: Required<BodyAsk>
  /** The clip's share of his trunk (0..1). */
  trunk: number
  /** How much of the clip's bend forward is his own instead (0..1). */
  bend?: number
  /** How free his shoulders are to turn against his hips: 0.2 on the puck, 0.45 with both hands on the stick, 1 with one off it. */
  arms?: number
  /** 0..1 the core's share of him. */
  own: number
  /** Where his skates stand (world ft, the drawn left and right) as the core takes a standing man over from a tie-up. */
  feet?: Record<Side, { x: number; z: number; yaw: number; lift: number }> | null
}

const BODY = ['hips', 'spine', 'chest', 'neck', 'head', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R'] as const satisfies readonly BoneName[]
const rushOf = (s: Man, i: CoreInput): number => clamp(i.rush ?? 0, 0, 1) * (s.style.gait === 'heavy' ? CORE.rushWide : 1)
const V = (): THREE.Vector3 => new THREE.Vector3()
const Q = (): THREE.Quaternion => new THREE.Quaternion()
const _e = new THREE.Euler()
const _up = new THREE.Vector3(0, 1, 0)
const _hq = Q(), _tq = Q(), _wt = Q(), _ws = Q(), _fq = Q(), _p = Q()
const _hip = V(), _at = V(), _off = V(), _pole = V(), _hint = V(), _toe = V()
const TOE_FT = 0.55

export interface Read { support: Side | 'both'; push: number; need: number; move: MoveName }

export class SkatingCore {
  private readonly men = new WeakMap<AthleteRig, Man>()
  private readonly kept = new WeakMap<AthleteRig, { q: THREE.Quaternion[]; hip: THREE.Vector3; own: number }>()

  /** Forget him: something else had his whole body. */
  drop(rig: AthleteRig): void { this.men.delete(rig); this.kept.delete(rig) }

  read(rig: AthleteRig): Read {
    const s = this.men.get(rig)
    if (!s) return { support: 'both', push: 0, need: 0, move: 'stand' }
    const down = SIDES.filter((h) => s.legs[h].u < 0 || s.legs[h].u < TOE_OFF)
    const pushing = Math.max(0, ...SIDES.map((h) => (s.legs[h].u >= 0 && s.legs[h].u < TOE_OFF ? track(pushOf(s, s.legs[h].kind).out, s.legs[h].u) : 0)))
    const v = s.v[0]
    const move: MoveName = s.stop[0] > 0.4 ? 'stop' : v < CORE.stand[1] ? 'stand' : s.back ? 'back' : s.carve[0] > 0.4 ? 'carve'
      : SIDES.every((h) => s.legs[h].u < 0) ? 'glide' : Math.abs(s.crossDir) > 0.4 ? 'cross' : SIDES.some((h) => s.legs[h].kind === 'start' && s.legs[h].u >= 0) ? 'start' : 'stride'
    return { support: down.length === 1 ? down[0]! : 'both', push: pushing, need: s.need[0], move }
  }

  /** How hard he digs in to stop (0..1), and the beat of his stride for the hands (-1..1, + = the blade-side leg out), now or `ahead` s on: the hands lead the skate. That comes in with the push (a push is not known before it starts). */
  brake(rig: AthleteRig): number { return this.men.get(rig)?.stop[0] ?? 0 }
  beat(rig: AthleteRig, ahead = 0): number {
    const s = this.men.get(rig)
    return s ? SIDES.reduce((a, h) => a + (s.legs[h].u >= 0 ? sideOf(h) * s.legs[h].amp * (track(pushOf(s, s.legs[h].kind).twist, Math.min(1, s.legs[h].u + (ahead * Math.min(1, s.legs[h].u / 0.15)) / s.legs[h].secs)) / 0.36) : 0), 0) : 0
  }
  /** Where his hips are off his spot (ft, authored frame): the settled hold hangs from them. */
  readonly hipAt = V()
  /** How far his shoulders are turned (rad, authored frame): the hold goes with them. */
  chestAt = 0
  /** ...and how far forward his back is (rad). */
  leanAt = 0

  /** Write his body. The rig stands where it should, turned as it should; the arms and the stick are placed after this. */
  pose(rig: AthleteRig, i: CoreInput): void {
    let s = this.men.get(rig)
    if (!s || s.id !== i.id || i.cut) {
      const seed = seedOf(i.id)
      this.men.set(rig, (s = {
        id: i.id, style: styleFor(i.id, i.build ?? null), legs: { L: leg(), R: leg() }, last: seed % 2 ? 'L' : 'R', since: 9, t: seed * 3.7, seed,
        vx: i.vx, vz: i.vz, v: [Math.hypot(i.vx, i.vz), 0], ax: s0(), az: s0(), along: s0(), turn: s0(), need: s0(), seat: s0(), rest: s0(), gear: s0(), easy: s0(), fast: s0(), down: s0(), beat: s0(), back: false, backW: s0(), travel: 0,
        at: { x: 0, z: 0 }, steps: 0, pushes: 0, run: 0, runFor: 3, rideFor: 0.6, gain: s0(), riding: s0(), vary: { half: s0(), stagger: s0(), drop: s0(), lean: s0(), to: { half: 0, stagger: 0, drop: 0, lean: 0 }, at: '', n: 0 }, weave: s0(), plough: 0, pivot: s0(), pivotWay: 1, off: 0, round: 0, roundSide: 1, hipsTo: 0, gaitW: [1, 0], short: s0(), still: 0, shifts: 0, stance: { half: 0, stagger: 0 }, pelvis: s0(), stop: s0(), stopping: false, lost: 0, stopSide: 1, carve: s0(), tight: s0(), hx: s0(), hy: s0(), low: s0(), crossed: s0(), fore: s0(), setOff: 1, stood: 0, bends: s0(), hips: [s0(), s0()], again: 0, hz: s0(), lean: s0(), tilt: s0(), twist: s0(), counter: s0(), look: s0(), posture: [i.posture, 0], crossDir: 0, lead: s0(), trunk: s0(), top: 9, fresh: true,
      }))
    }
    const m: 1 | -1 = rig.rightHanded ? -1 : 1
    const dt = clamp(i.dt, 0, 0.1)
    const root = rig.root
    const yaw = root.rotation.y
    const sinY = Math.sin(yaw), cosY = Math.cos(yaw)
    const S = s.style
    const d = rig.dims
    const legFt = d.thigh + d.shin
    const snap = s.fresh
    const spring = (a: Spring, to: number, hl: number, most = Infinity): number => { if (snap) { a[0] = to; a[1] = 0 } else followStep(a, to, hl, dt, most); return a[0] }
    this.advance(s, i, dt, yaw, m, spring)
    const v = s.v[0]
    const go = sm((v - 1) / 4)
    // nobody stands on two still feet: he shifts one, then the other, on his own time
    if (v < CORE.stand[0] && !i.set && dt > 0) {
      s.still += dt
      if (s.still > CORE.idleS * (0.75 + 0.6 * Math.abs(Math.sin(s.seed * 1.7 + s.shifts * 2.3)))) {
        const l = s.legs[SIDES[s.shifts % 2]!], o = s.legs[SIDES[1 - (s.shifts % 2)]!]
        if (l.pin && o.pin && l.step < 0 && o.step < 0 && l.hold >= 1) {
          s.shifts++
          s.still = 0
          const n = Math.sin(s.seed * 3.1 + s.shifts * 1.9)
          s.stance = { half: 0.14 * n, stagger: 0.42 * Math.cos(s.seed + s.shifts * 2.6) }
          l.step = 0
          l.from = { ...l.pin }
        }
      }
    } else s.still = 0
    const gait = GAITS[S.gait], way = gait.stop, plough = s.plough, pivot = s.pivot[0] * (1 - s.stop[0])
    const need = clamp(s.need[0], 0, 1)
    const stop = s.stop[0], carve = s.carve[0] * (1 - stop), back = s.backW[0]
    s.stood = v < CORE.foreFrom[0]! ? s.stood + dt : 0
    s.setOff = s.stood > CORE.foreFrom[2]! ? 1 : Math.max(0, s.setOff - dt / CORE.foreFrom[1]!)
    // the pull he leans against, in his own frame (ft/s²)
    const pullX = m * (s.ax[0] * cosY - s.az[0] * sinY), ahead = (s.ax[0] * sinY + s.az[0] * cosY) * CORE.leanAhead
    const pullZ = CORE.foreS ? spring(s.fore, ahead, mix(CORE.foreS, 0.03, clamp(Math.max(stop, s.setOff * 2), 0, 1))) : ahead
    const pull = Math.hypot(pullX, pullZ)
    const tan = pull > 0.01 ? Math.tan(CORE.leanMax * Math.tanh(Math.atan(pull / G) / CORE.leanMax)) / pull : 0
    const leanX = pullX * tan, leanZ = pullZ * tan

    // ── the shape he stands in ──
    const ride = spring(s.riding, s.legs.L.u < 0 && s.legs.R.u < 0 && s.since > 0.2 ? 1 : 0, 0.12)
    const striding = go * sm(need * 1.7) * (1 - stop) * (1 - carve) * (1 - ride), seat = clamp(s.seat[0], 0, 1), settled = go * s.down[0] * (1 - stop) * (1 - carve)
    // (no two glides, turns or stops of his quite the same: picked as he goes into one)
    const Y = s.vary, doing = stop > 0.3 ? 'stop' : carve > 0.3 ? 'turn' : ride > 0.3 ? 'ride' : ''
    if (doing && doing !== Y.at) {
      const r = (salt: number): number => ownNumber(`${s.id}/${Y.n}`, salt) * 2 - 1
      Y.n++
      Y.to = { half: 0.1 * r(1), stagger: 0.2 * r(2), drop: 0.06 * r(3), lean: 0.06 * r(4) }
    }
    Y.at = doing
    const picked: Shape = { half: spring(Y.half, Y.to.half, 0.16), stagger: spring(Y.stagger, Y.to.stagger, 0.16), drop: spring(Y.drop, Y.to.drop, 0.16), lean: spring(Y.lean, Y.to.lean, 0.16) }
    const crossed = CORE.crossS ? spring(s.crossed, Math.abs(s.crossDir), CORE.crossS) : Math.abs(s.crossDir)
    const shape = (k: keyof Shape): number => {
      let x = mix(SHAPES.stand[k], SHAPES.glide[k] + S.glide[k] + picked[k], go)
      x = mix(x, k === 'half' ? GAITS[S.gait].half : SHAPES.stride[k], k === 'drop' || k === 'lean' ? settled : striding)
      // (an upright man gets up in a crossover only while he is at ease, like the rest of his carriage)
      const slow = k === 'drop' || k === 'lean'
      x += GAITS[S.gait].turn[k] * (slow ? crossed * (CORE.crossS ? calm : 1) : Math.abs(s.crossDir)) * go * (1 - back)
      x = mix(x, SHAPES.back[k] + GAITS[S.gait].back[k], back * go)
      x = mix(x, SHAPES.carve[k] + S.turn[k] + picked[k] * 0.7, carve)
      x += gait.pivot.seat[k] * pivot
      return mix(x, SHAPES.stop[k] + S.stop[k] + picked[k], stop)
    }
    const stopHalf = SHAPES.stop.half + S.stop.half + picked.half
    // (at speed nobody glides bolt upright, however far off the play)
    const tall = Math.max(0, s.gear[0]) * (1 - clamp(stop, 0, 1)) * mix(0.6, 1.25, ownNumber(s.id, 34)), pressed = Math.max(0, -s.gear[0])
    const p0 = spring(s.posture, i.posture * (1 - CORE.rush[1] * rushOf(s, i)) * (1 - 0.55 * sm((v - 11) / 10)), s.stopping ? 0.09 : CORE.seatS)
    const p = Math.min(1, p0 + CORE.gear[0] * tall)
    const work = go * s.down[0] * (1 - stop)
    // (his own seat, less of it in a crossover: the crossing leg needs the room; in the first steps he has yet to get down to it)
    const own = spring(s.gaitW, SIDES.some((h) => s.legs[h].u >= 0 && s.legs[h].kind === 'start') ? 0.6 : SIDES.some((h) => s.legs[h].u >= 0 && s.legs[h].kind === 'under') ? 0.8 : 1, 0.12)
    // (riding between pushes he stands: the bend of his posture is enough, his seat, the glide's own and his low habit let go)
    const eased = Math.min(1, CORE.gear[1] * tall), up = Math.max(CORE.rest[0] * s.rest[0], eased) * go
    // (only ever up: on the puck his posture alone is lower than an easy seat)
    // (an upright man's own height and back only while he is at ease: with the play on him he gets down like the rest)
    const calm = S.name === 'upright' ? mix(CORE.carriage[0], 1, clamp(s.easy[0], 0, 1)) : 1, mine = own * calm
    const ready = Math.min(postureHip(p, legFt), legFt * 0.965), deep = clamp(s.hips[0][0], 0, 1), seated = legFt * mix(mix(0.84, 0.72, deep), mix(gait.hip[0], gait.hip[1], deep), mine), sat = go * s.hips[1][0] * (1 - stop) * (1 - back)
    const lowHip = mix(ready, seated, sat) + up * sat * Math.max(0, ready - seated)
    const half = shape('half') + S.wide * (0.4 + 0.6 * go) + i.ask.width * 0.5 + s.stance.half * (1 - go)
    const stagger = shape('stagger') * (1 - striding) + s.stance.stagger * (1 - go)

    const bends = work * (1 - clamp(CORE.bendS ? spring(s.bends, back, CORE.bendS) : back, 0, 1)) * (1 - eased)

    // ── the pushes under way ──
    let sway = 0, weave = 0, rise = 0, open = 0, twist = 0
    for (const h of SIDES) {
      const l = s.legs[h]
      if (l.u < 0) continue
      const P = pushOf(s, l.kind), k = sideOf(h)
      sway += k * l.amp * track(P.sway, l.u) * S.sway
      weave += (k * l.amp * track(P.weave, l.u) * S.sway) / (S.quick * S.quick)
      rise += l.amp * track(P.rise, l.u)
      open += k * l.amp * track(P.open, l.u)
      twist -= k * l.amp * track(P.twist, l.u) * S.twist
    }
    const legsGive = 1 - stop
    // across the way he goes: his hips, his skates and so his whole path
    // (to the side of his hips, not of his travel: that one flips when he turns to skate backward)
    const wv = spring(s.weave, weave * CORE.weaveFt * legsGive * go, 0.06, EASE.ft)
    const wx = Math.cos(s.pelvis[0]) * wv, wz = -Math.sin(s.pelvis[0]) * wv
    const idle = (1 - go) * (Math.sin(s.t * 0.8) * 0.6 + Math.sin(s.t * 0.31 + 1.3) * 0.4)
    const pushing = Math.max(0, ...SIDES.map((h) => { const u = s.legs[h].u; return u >= 0 && u < CORE.beat[1] ? s.legs[h].amp * Math.sin((Math.PI * u) / CORE.beat[1]) ** 2 : 0 }))
    const beat = spring(s.beat, CORE.beat[0] * settled * (1 - back) * pushing, 0.03, EASE.rad)
    const lean = beat + spring(s.lean, clamp(mix(postureLean(p), mix(mix(0.62, 0.8, seat), mix(gait.lean[0], gait.lean[1], seat), mine), bends) + shape('lean') + S.lean * calm * (0.4 + 0.6 * go) * (1 - 0.8 * work * own) + 0.1 * seat * go * (1 - own) + CORE.fast[0] * s.fast[0] * go + CORE.rush[2] * rushOf(s, i) * go * (1 - stop) + i.ask.lean, 0.02, 0.98), 0.1, EASE.rad)
    // his weight over his skates: the further his back goes forward, the further his hips go behind
    const H = 3
    const hx = wx + spring(s.hx, leanX * H * (1 - CORE.feetShare) + sway * legsGive + 0.13 * idle + i.ask.side, 0.065, EASE.ft)
    const hz = wz + spring(s.hz, leanZ * H * (1 - CORE.feetShare) * (stop > 0.2 ? 0.85 : 1) - 0.68 * Math.sin(lean) + i.ask.ahead, 0.075, EASE.ft)
    const pelvis = s.pelvis[0] + open * legsGive * (1 - carve) - LEAD.hips * s.turn[0] + stop * way.pelvis * (1 - plough * 0.8) * s.stopSide + clamp(i.ask.hips, -1.05, 1.05)
    // (his seat, his stride, his own habit, a deke or a pass and the lean each let him down, and nothing held the sum: he ended up kneeling.
    // Near the deepest a skater sits, what more they ask counts for less and less. A stop is its own seat.)
    const low = lowHip - (shape('drop') + S.low * calm * (0.35 + 0.65 * go) * (1 - 0.8 * work * own)) * (1 - up) - CORE.gear[2] * pressed
    const sits = (CORE.sinkS ? spring(s.low, low, CORE.sinkS, EASE.ft) : low) + rise * legsGive - i.ask.drop - 0.12 * Math.hypot(leanX, leanZ)
    const spare = sits - legFt * CORE.sit[0], held = sits - spare + (spare + Math.hypot(spare, CORE.sit[1])) / 2
    const room = sits - legFt * CORE.stopSit[0], braced = CORE.stopSit[0] ? sits - room + (room + Math.hypot(room, CORE.stopSit[1])) / 2 : sits
    const carried = d.skate + mix(held, braced, clamp(stop, 0, 1))
    let hy = spring(s.hy, Math.min(s.top, carried), 0.06, EASE.ft)
    hy = Math.min(hy, legFt * 0.985 + d.skate)

    const B = rig.bones
    const rollHips = clamp(-0.35 * leanX - sway * 0.18, -0.4, 0.4)
    _hq.setFromEuler(_e.set(lean * 0.42, pelvis, rollHips, 'YXZ'))
    const joint = (h: Side): THREE.Vector3 => _hip.copy(B[`thigh_${h}`].position).applyQuaternion(_hq)

    // ── the skates ──
    const tx = Math.sin(s.travel), tz = Math.cos(s.travel)
    const px = Math.cos(pelvis), pz = -Math.sin(pelvis)
    const fx = Math.sin(pelvis), fz = Math.cos(pelvis)
    const feet = {} as Record<Side, { x: number; z: number; lift: number; heel: number; yaw: number; drive: number; on: boolean }>
    const giveX = wx - leanX * H * CORE.feetShare, giveZ = wz - leanZ * H * CORE.feetShare
    const leadSide = carve > 0.05 || Math.abs(s.crossDir) > 0.3 ? Math.sign(s.ax[0] * cosY * m - s.az[0] * sinY * m) || 1 : 0
    const lead = spring(s.lead, clamp(mix(s.last === 'L' ? -1 : 1, leadSide || (s.last === 'L' ? -1 : 1), sm(carve * 2)) + i.ask.lead * 2, -1, 1), 0.09)
    // a stop has its skates one ahead of the other along the path, the way he turned
    const sx = tx, sz = tz
    for (const h of SIDES) {
      const l = s.legs[h], k = sideOf(h)
      const P = pushOf(s, l.kind)
      const u = Math.max(0, l.u)
      const on = l.u < 0 || track(P.lift, u) < 0.02
      let x = giveX + px * k * half + fx * k * lead * stagger * 0.5
      let z = giveZ + pz * k * half + fz * k * lead * stagger * 0.5
      const c = l.cross[0]
      if (c) { x += c; z += Math.abs(c) * 0.42 }
      if (stop > 0) {
        const front = -k * s.stopSide
        const w = sm(stop)
        // (in a snowplough they stand side by side instead)
        const on = front * stopHalf * 0.62 * (1 - plough) + 0.1 + way.ahead * (front > 0 ? 1 : -0.35), apart = k * mix(0.05, stopHalf * 1.15, Math.min(1, plough * 2))
        x = mix(x, giveX + sx * on + px * apart, w)
        z = mix(z, giveZ + sz * on + pz * apart, w)
        if (CORE.stopReach) {
          const j = joint(h), dx = x - j.x - hx, dz = z - j.z - hz, off = Math.hypot(dx, dz)
          const far = Math.sqrt(Math.max(0.3, (legFt * 0.965) ** 2 - (carried + j.y - d.skate * 0.95) ** 2))
          if (off > far) { const by = (far / off - 1) * w * CORE.stopReach; x += dx * by; z += dz * by }
        }
      }
      let lift = 0, heel = 0, drive = 0
      if (l.u >= 0) {
        lift = track(P.lift, u) * mix(0.6, 1, l.amp) * mix(0.8, S.kick, 0.6) * legsGive
        heel = track(P.heel, u) * mix(0.6, 1, l.amp) * S.kick * legsGive
        drive = track(P.drive, u) * l.amp * S.kick
        // the straight leg: as far as it reaches from this hip, on this height, toe on the ice
        const j = joint(h)
        const jx = j.x + hx, jz = j.z + hz
        // (the heel coming up carries the ankle forward over the toe: the skate goes that much further)
        const up = track(P.heel, TOE_OFF) * l.amp
        const rolls = TOE_FT * (1 - Math.cos(up)) + d.skate * Math.sin(up)
        const ankle = d.skate * 0.75 + TOE_FT * Math.sin(up)
        const L = legFt * mix(0.98, 1.03, l.amp)
        const reach = Math.sqrt(Math.max(0.3, L * L - (hy + j.y - ankle) ** 2)) * mix(0.5, 1, l.amp) + rolls
        // out to his own side, square to the way he goes; the inside leg of a crossover goes the other way, under him
        const kk = l.kind === 'under' ? -k : k
        const dirX = Math.sin(l.dir[0]), dirZ = Math.cos(l.dir[0])
        const ox = dirZ * kk, oz = -dirX * kk
        // (after the push the leg comes back under him, or round and wide: his own way)
        const out = track(P.out, u) + (l.kind === 'stride' && u > TOE_OFF ? S.round * l.amp * Math.sin((Math.PI * (u - TOE_OFF)) / (1 - TOE_OFF)) ** 2 : 0), bk = track(P.back, u)
        const a = clamp(l.angle, 0.1, 1.3)
        const ex = jx + (ox * Math.cos(a) - dirX * Math.sin(a) * (l.rev ? -1 : 1)) * reach
        const ez = jz + (oz * Math.cos(a) - dirZ * Math.sin(a) * (l.rev ? -1 : 1)) * reach
        // (split into out and back so the two can keep their own time)
        const ddx = ex - x, ddz = ez - z
        const o = ddx * ox + ddz * oz, b = ddx * dirX + ddz * dirZ
        x += (ox * o * out + dirX * (b * bk + drive)) * legsGive
        z += (oz * o * out + dirZ * (b * bk + drive)) * legsGive
      }
      if (stop > 0 && k === s.stopSide) lift = Math.max(lift, way.one * sm((stop - 0.3) / 0.6))
      const kickW = Math.max(0, i.ask.kick * k)
      if (kickW > 0) { x -= fx * 1.1 * kickW; z -= fz * 1.1 * kickW; lift += 0.55 * kickW; heel += 0.9 * kickW }
      if (snap) l.ease = [ease(), ease(), ease()]
      x = smooth(l.ease[0]!, x, dt, 0.05, 0.05); z = smooth(l.ease[1]!, z, dt, 0.05, 0.05); lift = Math.max(0, smooth(l.ease[2]!, lift, dt, 0.03, 0.04))
      // the leg's own reach is settled here, before the ice has its say: after that nothing pulls the skate about
      if (dt > 0 || snap) {
        const far = this.ankle(d, { x, z, lift, heel, yaw: m * wrap(l.yaw[0] - yaw) }, joint(h).add(_off.set(hx, hy, hz)), 0.89, 0.968)
        x += far.x; z += far.z
      }
      feet[h] = this.skate(rig, s, h, { x, z, lift, heel, drive, on: on && kickW < 0.05 }, { dt, snap, yaw, sinY, cosY, m, v, stop, pelvis, at: i.feet?.[rig.rightHanded ? other(h) : h] ?? null })
    }

    s.at = { x: rig.root.position.x, z: rig.root.position.z }

    // ── never higher than the skates he stands on let him ──
    let top = 9
    for (const h of SIDES) {
      const f = feet[h]
      // (a skate that is pushing away or coming back gives him its share of room, in and out by degrees)
      const u = s.legs[h].u
      const slack = Math.max(u < 0 ? 0 : Math.min(sm((u - 0.08) / 0.24), sm((1 - u) / 0.12)), sm(f.lift / 0.05)) * 1.6
      const j = joint(h)
      const flat = Math.hypot(j.x + hx - f.x, j.z + hz - f.z)
      const L = legFt * 0.985
      const left = u < CORE.trailTo && (stop < 0.3 || (CORE.stopReach && !s.stopping)) ? sm((flat - CORE.trail[0]) / (CORE.trail[1] - CORE.trail[0])) * 1.6 : 0
      top = Math.min(top, d.skate * 0.95 + Math.sqrt(Math.max(1.2, L * L - flat * flat)) - j.y + Math.max(slack, left))
    }
    s.top = Math.max(1.5, top)
    // (his hips come down to it, they are not snatched down: a leg may be a touch short for a moment)
    if (snap) { hy = Math.min(hy, s.top); s.hy[0] = hy }
    // (nor does a leg that runs out snatch them: they gather speed downward like any weight, and the skate gives)
    else hy -= spring(s.short, Math.max(0, hy - s.top - 0.6), 0.05, EASE.ft)

    // ── the trunk, as directions in his own frame ──
    const look = spring(s.look, clamp(m * i.look + LEAD.look * s.turn[0], -1.7, 1.7), 0.07)
    // (his chest goes for where his hips are going: it leads them round, as far as a back lets it)
    const turned = spring(s.twist, s.hipsTo * 0.35 + LEAD.chest * s.turn[0] + i.ask.turn + look * 0.26 + stop * way.chest * (1 - plough) * s.stopSide + pivot * gait.pivot.lead * s.pivotWay, 0.07, EASE.turn)
    // (against his hips on each push: about his own spine, so his head stays where it is)
    const counter = spring(s.counter, twist * (i.arms ?? 0.5), 0.06)
    // (travel, look, the turn, a stop and an action can all turn his shoulders the same way: together no further off his hips than a back goes)
    const chestYaw = pelvis + soft(turned + counter - pelvis, TRUNK_LIM.turn[0], TRUNK_LIM.turn[1]) - counter
    const tilt = spring(s.tilt, clamp(-0.55 * leanX - 0.16 * sway, -0.5, 0.5), 0.07, EASE.rad)
    const w = clamp(i.own, 0, 1)
    const was = BODY.slice(0, 5).map((n) => B[n].quaternion.clone())
    const clipQ = [was[0]!.clone()]
    for (let n = 1; n < 5; n++) clipQ.push(clipQ[n - 1]!.clone().multiply(was[n]!))
    const t = clamp(spring(s.trunk, clamp(i.trunk, 0, 1), 0.055), 0, 1)
    // (how far a clip is bent over is one angle for every man: laid on one who is down in his seat it stood him up and let him down again)
    const bend = clamp(i.bend ?? 0, 0, 1) * CORE.clipBend
    if (bend > 0) for (let n = 1; n < 4; n++) { _e.setFromQuaternion(clipQ[n]!, 'YXZ'); _e.x += (lean * [0, 0.92, 1.1, 0.62][n]! - _e.x) * bend; clipQ[n]!.setFromEuler(_e) }
    const abs: THREE.Quaternion[] = [_hq.clone()]
    const set = (n: number, pitch: number, turn: number, roll: number, own = 0): void => { abs[n] = Q().setFromEuler(_e.set(pitch, turn, roll, 'YXZ')).multiply(_tq.setFromAxisAngle(_up, own)).slerp(clipQ[n]!, n < 3 ? t : t * 0.6) }
    set(1, lean * 0.92, mix(pelvis, chestYaw, 0.45), tilt * 0.6, counter * 0.3)
    set(2, lean * 1.1, chestYaw, tilt, counter)
    set(3, lean * 0.62, mix(chestYaw, look, 0.55), tilt * 0.4)
    set(4, 0.02 + lean * 0.16, look, tilt * 0.12)
    const goal: Record<string, THREE.Quaternion> = { hips: abs[0]! }
    for (let n = 1; n < 5; n++) goal[BODY[n]!] = abs[n - 1]!.clone().invert().multiply(abs[n]!)

    // ── the legs ──
    for (const h of SIDES) {
      const l = s.legs[h]
      const short = this.limb(rig, h, feet[h], joint(h).clone().add(_off.set(hx, hy, hz)), pelvis, goal, snap, l, dt)
      // (a skate in the air is where his leg let it be: left to run on past the end of it, it would come back into reach at full swing and
      // snatch the leg in with it)
      const far = Math.hypot(short.x, short.z)
      const sx = m * short.x * cosY + short.z * sinY, sz = -m * short.x * sinY + short.z * cosY
      let left = 1
      if (!snap && dt > 0 && l.up && l.was && !l.pin && far > CORE.shortFt) {
        left = CORE.shortFt / far
        const x = sx * (1 - left), z = sz * (1 - left)
        l.held.x += x; l.held.z += z; l.was.x += x; l.was.z += z
        l.boot.shift(x, z, (sx - l.short.x) / dt, (sz - l.short.z) / dt)
      }
      l.short = { x: sx * left, z: sz * left }
    }

    root.rotation.z *= 1 - w
    B.hips.position.lerp(_at.set(hx, hy, hz), w)
    this.hipAt.set(hx, hy, hz)
    this.chestAt = chestYaw + counter
    this.leanAt = lean
    for (const n of BODY) B[n].quaternion.slerp(goal[n]!, w)
    root.updateMatrixWorld(true)
    s.fresh = false
  }

  /** After the pose is finished (and mirrored): remember the body, so nothing after it has a say. */
  keep(rig: AthleteRig, own: number): void {
    let k = this.kept.get(rig)
    if (!k) this.kept.set(rig, (k = { q: BODY.map(() => Q()), hip: V(), own: 0 }))
    BODY.forEach((n, i) => k!.q[i]!.copy(rig.bones[n].quaternion))
    k.hip.copy(rig.bones.hips.position)
    k.own = own
  }
  /** Put it back over whatever the old layers did to it. */
  restore(rig: AthleteRig): void {
    const k = this.kept.get(rig)
    if (!k || k.own <= 0) return
    BODY.forEach((n, i) => rig.bones[n].quaternion.slerp(k.q[i]!, k.own))
    rig.bones.hips.position.lerp(k.hip, k.own)
    rig.root.updateMatrixWorld(true)
  }

  /** One skate: pinned while he stands, its blade along its own path over the ice, turned across it in a stop. */
  private skate(rig: AthleteRig, s: Man, h: Side, g: { x: number; z: number; lift: number; heel: number; drive: number; on: boolean }, c: { dt: number; snap: boolean; yaw: number; sinY: number; cosY: number; m: 1 | -1; v: number; stop: number; pelvis: number; at?: { x: number; z: number; yaw: number; lift: number } | null }): { x: number; z: number; lift: number; heel: number; yaw: number; drive: number; on: boolean } {
    const l = s.legs[h], k = sideOf(h), o = s.legs[other(h)]
    const { stop: way, pivot: turns } = GAITS[s.style.gait]
    const { dt, m, sinY, cosY } = c
    const R = rig.root.position
    const world = (x: number, z: number): { x: number; z: number } => ({ x: R.x + x * m * cosY + z * sinY, z: R.z - x * m * sinY + z * cosY })
    const at = world(g.x, g.z)
    // he was moved, he did not skate there: his skates come along
    if (dt > 0 && l.was && l.goal) {
      const mx = R.x - s.at.x - s.vx * dt, mz = R.z - s.at.z - s.vz * dt
      if (Math.hypot(mx, mz) > 0.3) for (const p of [l.was, l.goal, l.pin]) if (p) { p.x += mx; p.z += mz }
      // (carried off faster than he skates, a little every frame: no skate is ever left further behind than a leg)
      const far = Math.hypot(l.held.x, l.held.z)
      if (far > 1.6) {
        const k = 1 - 1.6 / far
        l.was.x -= l.held.x * k; l.was.z -= l.held.z * k
        l.held.x -= l.held.x * k; l.held.z -= l.held.z * k
      }
    }
    const toWorldYaw = (y: number): number => c.yaw + m * y
    const home = toWorldYaw(c.pelvis * (1 - c.stop) + k * 0.17)
    let { lift } = g
    // (as he is drawn: turning back on himself he is all but still for a moment, and so are his skates)
    const slow = dt > 0 && l.was ? Math.min(c.v, Math.hypot(R.x - s.at.x, R.z - s.at.z) / dt) : c.v
    // (all but still with a skate on its way back: it does not skim home over the ice, he picks it up and sets it down)
    if (slow < CORE.stand[0] && !l.pin && !c.snap && l.was && dt > 0 && (l.u >= TOE_OFF || l.letGo || (l.u < 0 && l.up)) && o.step < 0 && !o.up && o.round < 0) {
      l.pin = { x: l.was.x - ICE.mid * Math.sin(l.yaw[0]), z: l.was.z - ICE.mid * Math.cos(l.yaw[0]), yaw: l.yaw[0] }
      l.hold = 1
      l.u = -1; l.letGo = false; l.round = -1
      l.step = 0.3 * unsm(l.boot.at.y / 0.26)
      l.from = { ...l.pin }
      l.heel = [g.heel, 0]
    }
    if (slow < CORE.stand[0] && !l.pin && (c.snap || !l.up) && (l.u < 0 || (l.u < TOE_OFF && !l.letGo))) {
      // (a skate that is down stands where it is, at once; one in the air is set down first)
      const down = l.was && !l.up && !c.snap
      l.pin = c.snap ? { ...at, yaw: home } : down ? { x: l.was!.x - ICE.mid * Math.sin(l.yaw[0]), z: l.was!.z - ICE.mid * Math.cos(l.yaw[0]), yaw: l.yaw[0] } : { x: at.x + l.held.x, z: at.z + l.held.z, yaw: l.yaw[0] }
      if (down) l.hold = 1
    }
    if (l.pin) {
      // (the first push: the skate stays where it bit and he goes away from it, until his leg is out)
      // (a push that would begin with the skate far from under him is a step instead)
      if (l.u >= 0 && l.u < 0.25 && slow < CORE.stand[1] && l.step < 0 && o.step < 0 && !o.up && Math.hypot(l.pin.x - at.x, l.pin.z - at.z) > 0.6) { l.u = -1; l.step = 0; l.from = { ...l.pin } }
      const out = l.u >= 0 && Math.hypot(l.pin.x - at.x, l.pin.z - at.z) > 0.7
      // (his leg is out: the skate leaves the ice, it is not dragged after him)
      if (out && !o.up) l.letGo = true
      const off = Math.hypot(l.pin.x - at.x, l.pin.z - at.z)
      // setting off he steps: the skate furthest behind opens first and lands ahead of him, and the one he stood on is picked up once
      // the first is down and his hips are past it. It is never let go while the other is in the air.
      const free = !o.up && o.step < 0 && o.round < 0
      if ((slow > CORE.stand[1] && l.step < 0) || l.u >= TOE_OFF || out) {
        if (l.u < 0 && l.round < 0 && free && off > 0.35 && l.hold >= 1) l.round = 0
        if (o.step < 0 || l.u >= 0 || off > 0.9) l.hold = Math.max(0, l.hold - dt / 0.22)
        if (l.hold <= 0) { l.pin = null; l.step = -1 }
      }
      else {
        l.hold = c.snap ? 1 : Math.min(1, l.hold + dt / 0.2)
        const leaves = slow > CORE.setOff && s.along[0] > 2 && off > 0.08 && !o.up && (!o.pin || off >= Math.hypot(o.pin.x - (o.goal ?? o.pin).x, o.pin.z - (o.goal ?? o.pin).z) - 0.05)
        if (l.u < 0 && l.step < 0 && free && (l.hold >= 1 || leaves) && (leaves || off > 0.45 || Math.abs(wrap(l.pin.yaw - home)) > 0.55)) { l.step = 0; l.from = { ...l.pin } }
        if (l.step >= 0) {
          l.step += dt / mix(0.36, 0.3, sm((slow - CORE.setOff) / 3))
          // (up first, then across, then down)
          const w = sm((l.step - 0.16) / 0.64)
          // (once over its place it goes straight down: it does not follow him while it lands)
          if (l.step < 0.82) l.pin = { x: mix(l.from.x, at.x + s.vx * CORE.stepLead, w), z: mix(l.from.z, at.z + s.vz * CORE.stepLead, w), yaw: l.from.yaw + wrap(home - l.from.yaw) * w }
          lift = Math.max(lift, 0.26 * sm(l.step / 0.3) * sm((1 - l.step) / 0.3))
          if (l.step >= 1) l.step = -1
        }
      }
    }
    // (handed over standing: his skates are where they were, until they are all his again)
    if (c.at) { l.pin = { x: c.at.x, z: c.at.z, yaw: c.at.yaw }; l.hold = 1; l.step = -1; l.u = -1; l.round = -1; l.letGo = false; lift = c.at.lift }
    // (the heel comes down on its own clock: he may skate off before the step is done)
    if (c.at || c.snap) l.heel = [0, 0]
    const heel = Math.max(g.heel, l.heel[0] * (1 - sm(l.heel[1] / 0.4)))
    l.heel[1] += dt / 0.36
    if (l.pin) { const w = sm(l.hold); at.x = mix(at.x, l.pin.x, w); at.z = mix(at.z, l.pin.z, w) }
    // a pivot: each skate in its turn is picked up and set down the other way round
    const facing = Math.abs(wrap(toWorldYaw(s.travel) - l.yaw[0])) > Math.PI / 2 + (l.back ? -0.3 : 0.3)
    if (l.round < 0 && !l.pin && c.v > CORE.stand[1] && facing !== s.back && (l.u < 0 || l.u > TOE_OFF) && o.round < 0 && o.step < 0 && !o.up && (o.u < 0 || o.u < 0.2 || o.u > 0.9)) l.round = 0
    // (out of a stop he steps: one skate, then the other, is picked up and set down along his way)
    if (!s.stopping && c.stop > 0.25 && c.v > CORE.stand[1] && l.round < 0 && l.u < 0 && !l.pin && !o.up && o.round < 0 && Math.abs(Math.sin(l.yaw[0] - toWorldYaw(s.travel))) > 0.35) l.round = 0
    if (l.round >= 0) {
      l.round += dt / turns.secs
      // (his hips are not round yet: the skate stays up, turned as far as his leg goes, and lands when they are)
      if (l.round > 0.5 && Math.abs(l.past) > 0.12 && l.waited < CORE.wait) { l.round = 0.5; l.waited += dt }
      lift = Math.max(lift, turns.lift * Math.sin(Math.PI * clamp(l.round, 0, 1)) ** 2)
      if (l.round >= 1) l.round = -1
    } else {
      l.waited = 0
      // (his hips have left a skate behind on the ice, further than a leg turns: it is picked up, or goes round with them, hardly touching)
      // (off the ice it turns freely, so it would be down again at once and up the next frame: it stays off a moment)
      l.skims = Math.abs(l.past) > 0.12 ? CORE.skimS : Math.max(0, l.skims - dt)
      if (l.skims > 0 && !l.pin && !c.at && !c.snap && dt > 0) {
        if (Math.abs(l.past) > 0.12 && o.round < 0 && !o.up && (l.u < 0 || l.u > TOE_OFF)) l.round = 0
        else lift = Math.max(lift, 0.03)
      }
    }
    // held too far from where he needs it: a gliding skate is picked up and set down again, a pushing one lets go sooner
    const heldBy = Math.hypot(l.held.x, l.held.z)
    if (heldBy > ICE.far && c.stop < 0.3 && !l.pin && dt > 0) {
      if (l.u < 0 && !o.up && l.round < 0 && o.round < 0 && (o.u < 0 || o.u < 0.3)) l.round = 0
    }
    // (the push is over: the toe leaves the ice as the leg starts back)
    if (l.u < 0 || l.u > 0.9) l.letGo = false
    else if (l.u > 0.1 && l.u < TOE_OFF && heldBy > 0.8 && c.stop < 0.3 && !o.up) l.letGo = true
    // (and never while the other is up: he has one of them to stand on)
    const waits = !l.up && o.up && o.boot.at.y > 0.08 && !c.snap && !c.at
    const over = waits ? 0 : l.letGo ? 1 : l.u >= TOE_OFF && l.u < 0.9 ? sm((l.u - TOE_OFF) / 0.05 + 0.3) : 0
    if (l.letGo) lift = Math.max(lift, 0.15)
    // (not set down until it is about where he needs it)
    if (l.up && c.stop < 0.3 && !l.pin && !o.up && heldBy > 0.3) lift = Math.max(lift, 0.07)
    if (waits) lift = 0
    const air = Math.max(clamp(lift / 0.06, 0, 1), over)
    // (on the ice a blade runs whichever way round it lies; in the air it comes round to suit him)
    l.back = air > 0.3 ? s.back : facing
    let want = home
    if (l.was && dt > 0) {
      const back = ICE.steer * (1 - air)
      const vx = (at.x - (l.goal ?? at).x) / dt - l.held.x * back, vz = (at.z - (l.goal ?? at).z) / dt - l.held.z * back
      const run = Math.hypot(vx, vz)
      const travel = toWorldYaw(s.travel) + (l.back ? Math.PI : 0)
      // (never further across his way than a blade can push from)
      const path = travel + clamp(wrap(Math.atan2(vx, vz) + (l.back ? Math.PI : 0) - travel), -1.15, 1.15)
      // along its path; in the air it comes round to the way he is going; barely moving it stands turned out
      const outed = l.u >= 0 && l.u < TOE_OFF ? travel + m * k * mix(0.75, 0.2, sm(c.v / 14)) : travel + m * k * 0.05
      const free = outed + wrap(path - outed) * clamp((run - 1.5) / 3, 0, 1) * (1 - air)
      want = home + wrap(free - home) * sm((c.v - 0.6) / 1.6)
      const across = toWorldYaw(s.travel + mix(s.stopSide * (way.skates - (k === s.stopSide ? way.open : 0)) + k * 0.06, -k * 0.62, s.plough))
      want += wrap(across - want) * sm(c.stop * 1.15) * (s.stopping ? 1 : 1 - air)
    }
    if (l.pin) want += wrap(l.pin.yaw - want) * sm(l.hold)
    // (a leg turns only so far from his hips, and past the front of him, never behind)
    const hips = toWorldYaw(c.pelvis), toes = (y: number): number => m * k * wrap(y - hips)
    const asked = toes(want), reach = c.at ? asked : clamp(asked, -CORE.toesIn, CORE.toesOut)
    l.past = asked - reach
    if (l.pin && !c.at) l.pin.yaw += m * k * (reach - asked)
    if (c.snap) l.yaw = [want, 0]
    else {
      const from = l.yaw[0]
      followStep(l.yaw, from + m * k * (reach - toes(from)), mix(0.014, 0.04, air), dt, mix(EASE.blade, EASE.boot, air))
      const rate = mix(CORE.turnIce, CORE.turnAir, Math.max(air, c.stop))
      if (Math.abs(l.yaw[0] - from) > rate * dt) { l.yaw[0] = from + clamp(l.yaw[0] - from, -rate * dt, rate * dt); l.yaw[1] = clamp(l.yaw[1], -rate, rate) }
    }
    l.goal = { x: at.x, z: at.z }
    if (c.snap || !l.was) { l.held = { x: 0, z: 0, vx: 0, vz: 0 }; l.side = 0 }
    else if (dt > 0) {
      if (lift < ICE.up && over === 0) {
        const sy = Math.sin(l.yaw[0]), cy = Math.cos(l.yaw[0])
        const dx = at.x + ICE.mid * sy - l.was.x, dz = at.z + ICE.mid * cy - l.was.z
        const run = dx * sy + dz * cy, side = dx * cy - dz * sy
        // (set down moving sideways it bites over a frame or two, it does not stop dead)
        const may = mix((ICE.slip + 8 * Math.max(0, heldBy - ICE.most)) * dt, 9, sm(c.stop * 1.6 - (s.stopping ? 0 : 0.3))), had = l.side * dt, loses = ICE.bite * dt * dt
        const slid = clamp(side, Math.min(-may, had + loses), Math.max(may, had - loses))
        // (and along it he slides it in no harder than a leg can swing it, wherever the air left it)
        const hx = l.held.x, hz = l.held.z
        const drawn = l.boot.step(_toe.set(l.was.x + sy * (run - ICE.mid) + cy * slid - R.x, lift, l.was.z + cy * (run - ICE.mid) - sy * slid - R.z), dt, ICE.boot)
        at.x = drawn.x + R.x; at.z = drawn.z + R.z; lift = Math.max(0, drawn.y)
        l.side = ((at.x + ICE.mid * sy - l.was.x) * cy - (at.z + ICE.mid * cy - l.was.z) * sy) / dt
        l.held = { x: at.x - l.goal.x, z: at.z - l.goal.z, vx: 0, vz: 0 }
        l.held.vx = clamp((l.held.x - hx) / dt, -12, 12); l.held.vz = clamp((l.held.z - hz) / dt, -12, 12)
      } else {
        // (it leaves the ice with the speed it had)
        const a: Spring = [l.held.x, l.held.vx], b: Spring = [l.held.z, l.held.vz]
        followSpring(a, 0, ICE.home, dt); followSpring(b, 0, ICE.home, dt)
        const sy = Math.sin(l.yaw[0]), cy = Math.cos(l.yaw[0])
        // (a boot is heavy: past his body it changes speed only so fast, and what that leaves over is held like the rest)
        const drawn = l.boot.step(_toe.set(at.x + a[0] - R.x, lift, at.z + b[0] - R.z), dt, ICE.boot)
        at.x = drawn.x + R.x; at.z = drawn.z + R.z; lift = Math.max(0, drawn.y)
        l.held = { x: a[0], z: b[0], vx: a[1], vz: b[1] }
        l.side = ((at.x + ICE.mid * sy - l.was.x) * cy - (at.z + ICE.mid * cy - l.was.z) * sy) / dt
      }
    }
    if (c.snap || !l.goal) l.boot.reset()
    l.up = lift > 0.02
    if (dt > 0 || !l.was) {
      const x = at.x + ICE.mid * Math.sin(l.yaw[0]), z = at.z + ICE.mid * Math.cos(l.yaw[0])
      l.was = { x, z }
    }
    const dx = at.x - R.x, dz = at.z - R.z
    return { x: m * (dx * cosY - dz * sinY), z: dx * sinY + dz * cosY, lift, heel, yaw: m * wrap(l.yaw[0] - c.yaw), drive: g.drive, on: g.on && lift < 0.02 }
  }

  /** Where the ankle goes for a skate at `f` (left in _at), run out softly from `from` to `most` of the leg; returns how far that pulled it. */
  private ankle(d: AthleteRig['dims'], f: { x: number; z: number; lift: number; heel: number; yaw: number }, hip: THREE.Vector3, fromShare: number, mostShare: number, tip?: (r: number) => number): { x: number; z: number } {
    const legFt = d.thigh + d.shin
    const inward = ((hip.x - f.x) * Math.cos(f.yaw) - (hip.z - f.z) * Math.sin(f.yaw)) / Math.max(1, hip.y - d.skate)
    const own = clamp(-Math.atan(inward) * 0.85, -0.85, 0.85), roll = tip ? tip(own) : own
    _fq.setFromEuler(_e.set(f.heel, f.yaw, roll, 'YXZ'))
    // the toe stays where the skate was as the heel comes up off it
    _toe.set(0, -d.skate, TOE_FT).applyQuaternion(_fq)
    const tx = f.x + Math.sin(f.yaw) * TOE_FT, tz = f.z + Math.cos(f.yaw) * TOE_FT
    _at.set(tx - _toe.x, f.lift - _toe.y, tz - _toe.z)
    // a leg runs out to straight softly (the last inch of reach is thirty degrees of knee), and gives along the ice, not off it
    const from = fromShare * legFt, most = mostShare * legFt
    const mx = _at.x, mz = _at.z
    _off.copy(_at).sub(hip)
    const far = _off.length()
    if (far > from) {
      const len = from + (most - from) * (1 - Math.exp(-(far - from) / (most - from)))
      const flat = Math.hypot(_off.x, _off.z)
      const room = len * len - _off.y * _off.y
      const w = flat > 1e-4 ? Math.sqrt(Math.max(0, room)) / flat : 1
      const p = Math.min(1, Math.max(w, 0.3))
      _at.x = hip.x + _off.x * p; _at.z = hip.z + _off.z * p
      if (p > w) _at.y = hip.y + Math.sign(_off.y) * Math.sqrt(Math.max(0, len * len - p * p * flat * flat))
    }
    return { x: _at.x - mx, z: _at.z - mz }
  }

  /** A leg from its hip joint to a skate on (or over) the ice, the boot tipped with the shin onto its edge, the toe down as the heel comes up. */
  private limb(rig: AthleteRig, h: Side, f: { x: number; z: number; lift: number; heel: number; yaw: number; drive: number }, hip: THREE.Vector3, pelvis: number, goal: Record<string, THREE.Quaternion>, snap: boolean, l: Leg, dt: number): { x: number; z: number } {
    const d = rig.dims, { knee } = l
    const stands = l.pin && l.u < 0 ? sm(l.hold) * (1 - sm(f.lift / 0.12)) : 0
    const short = this.ankle(d, f, hip, 0.965, 0.992, (r) => (l.tip = snap ? r : r + (l.tip - r) * 0.5 ** (dt / mix(0.012, 0.6, stands))))
    const to = clamp(0.62 * wrap(f.yaw - pelvis), -1, 1)
    if (!snap) followStep(knee, to, 0.09, dt, 24)
    else { knee[0] = to; knee[1] = 0 }
    const ky = pelvis + knee[0] + sideOf(h) * 0.12
    _hint.set(Math.sin(ky), 0, Math.cos(ky))
    _pole.copy(hip).add(_at).multiplyScalar(0.5).addScaledVector(_hint, 3)
    const k = solveTwoBone(hip, _at, d.thigh, d.shin, _pole)
    limbQuats(hip.clone(), V().set(k.elbow.x, k.elbow.y, k.elbow.z), V().set(k.hand.x, k.hand.y, k.hand.z), _hint, -1, _wt, _ws)
    goal[`thigh_${h}`] = _tq.copy(goal.hips!).invert().multiply(_wt).clone()
    goal[`shin_${h}`] = _p.copy(_wt).invert().multiply(_ws).clone()
    goal[`foot_${h}`] = _p.copy(_ws).invert().multiply(_fq).clone()
    return short
  }

  /** What he does with his skates next: how hard he works, whether he stops, crosses or carves, and which leg pushes. */
  private advance(s: Man, i: CoreInput, dt: number, yaw: number, m: 1 | -1, spring: (a: Spring, to: number, hl: number, most?: number) => number): void {
    const v = Math.hypot(i.vx, i.vz)
    if (v > 0.6 || s.fresh) s.travel = v > 0.6 ? m * wrap(Math.atan2(i.vx, i.vz) - yaw) : 0
    if (v < 2.5) s.steps = 0
    const off = s.travel
    const wasBack = s.back
    s.back = v > 1.2 ? Math.abs(off) > (s.back ? 1.3 : 1.85) : s.back && v > 0.5
    if (s.back !== wasBack) s.roundSide = off < 0 ? -1 : 1
    // (his hips open through the turn and close again: their goal used to jump a hundred degrees in one frame)
    s.round = s.fresh ? (s.back ? 1 : 0) : clamp(s.round + ((s.back ? 1 : -1) * dt) / (0.3 + 0.45 * GAITS[s.style.gait].pivot.secs), 0, 1)
    const fold = s.back ? wrap(off - Math.PI) : off
    const go = sm((s.v[0] - 1) / 4)
    spring(s.backW, s.back ? 1 : 0, 0.1, EASE.turn)
    // (his own yaw going up takes the way he travels down, seen from him)
    if (s.pivot[0] < 0.05 && Math.abs(wrap(off - s.off)) > 1e-4) s.pivotWay = wrap(off - s.off) < 0 ? 1 : -1
    s.off = off
    // (only once he is under way: setting off side on, a skate still stands, and a wider seat would pull that leg out from under him)
    spring(s.pivot, sm((Math.min(Math.abs(off), Math.PI - Math.abs(off)) - 0.35) / 0.6) * sm((s.v[0] - 6) / 5), 0.07, EASE.turn)
    if (s.fresh) for (const h of SIDES) { s.legs[h].back = s.back; s.legs[h].yaw[0] = yaw }
    if (dt > 0) {
      s.t += dt
      followSpring(s.along, clamp((v - Math.hypot(s.vx, s.vz)) / dt, -60, 60), 0.075, dt)
      followSpring(s.gain, clamp((v - Math.hypot(s.vx, s.vz)) / dt, -20, 20), 0.4, dt)
      followSpring(s.v, v, 0.05, dt)
      followSpring(s.ax, clamp((i.vx - s.vx) / dt, -45, 45), 0.095, dt)
      followSpring(s.az, clamp((i.vz - s.vz) / dt, -45, 45), 0.095, dt)
      s.vx = i.vx; s.vz = i.vz
    }
    const ux = v > 0.3 ? i.vx / v : 0, uz = v > 0.3 ? i.vz / v : 0
    const along = s.along[0]
    const across = m * (s.ax[0] * uz - s.az[0] * ux) // + = curving to his blade side (authored left)
    spring(s.turn, s.back || s.stopping ? 0 : clamp(across / 20, -1, 1) * sm((v - 3) / 5), 0.06)
    // ── a stop ──
    spring(s.easy, sm((i.posture - CORE.carriage[2]) / (CORE.carriage[3] - CORE.carriage[2])), CORE.carriage[1])
    spring(s.fast, s.back || s.stopping ? 0 : sm((s.v[0] - CORE.fast[1]) / (CORE.fast[2] - CORE.fast[1])), CORE.fast[3])
    // (alone he goes down for it when he gains speed, not for a single push)
    const gaining = sm((s.gain[0] - CORE.gearFt[0]) / (CORE.gearFt[1] - CORE.gearFt[0]))
    const rush = rushOf(s, i)
    // (nor does he stand up over it with ice to skate into)
    const gear = mix(clamp(i.gear ?? 0, -1, 1), Math.min(0, i.gear ?? 0), rush)
    // (nor does he change it in the middle of a pass: the clip has his back then)
    spring(s.gear, i.trunk > 0.2 ? s.gear[0] : gear > 0 ? gear * (1 - Math.max(gaining, sm((s.seat[0] - CORE.gearEasy[0]) / (CORE.gearEasy[1] - CORE.gearEasy[0])))) : gear, gear > s.gear[0] ? CORE.gear[4] : CORE.gear[3])
    s.lost = along < -CORE.stopFt[1] ? s.lost - along * dt : 0
    if (!s.stopping) { if (along < -CORE.stopFt[0] && s.lost > CORE.stopLost && v > CORE.stopFrom && !s.back) { s.stopping = true; if (s.stop[0] < 0.04) s.stopSide = Math.abs(across) > 4 ? (across > 0 ? 1 : -1) : (Math.floor(s.t * 1.7) + s.seed) % 3 ? 1 : -1; if (s.stop[0] < 0.04) s.plough = mix(GAITS[s.style.gait].stop.wide, GAITS[s.style.gait].stop.plough, sm((19 - v) / 5)) } }
    else if (along > -CORE.stopFt[1] || v < 1.6) { s.stopping = false; s.again = CORE.againS }
    s.again = Math.max(0, s.again - dt)
    spring(s.stop, s.stopping ? 1 : 0, s.stopping ? GAITS[s.style.gait].stop.secs : 0.08, EASE.turn)
    const chase = CORE.chaseFt * clamp(i.chase ?? 0, 0, 1) * sm((v - 4) / 4) + CORE.rush[0] * rush
    const requested = v < 1.9 && along < 4 ? 0 : clamp((Math.max(along, Math.hypot(Math.max(0, along), across * 0.45 * sm((along + 3) / 3))) + (along > -1 || rush > 0.5 ? CORE.dragFt + CORE.dragPerFt * v + chase : along)) / CORE.fullFt - s.style.lazy, 0, 1)
    const work = Math.max(requested, i.approach ?? 0)
    spring(s.need, s.stopping || i.set ? 0 : work, work > s.need[0] ? 0.05 : 0.18)
    // (his back and his hips do not follow every push and every rest between: a stop holds what he had)
    const drops = s.again > 0 && work > s.hips[0][0] ? CORE.againSeat : CORE.seatS
    spring(s.seat, i.set || s.stopping ? s.seat[0] : work, CORE.seatS)
    spring(s.down, i.set || s.stopping ? s.down[0] : sm(work * 1.5), CORE.seatS)
    // (his hips are down for the first push at once, his back follows at its own pace: together they threw his chest forward)
    spring(s.hips[0], i.set || s.stopping ? s.hips[0][0] : work, drops)
    spring(s.hips[1], i.set || s.stopping ? s.hips[1][0] : sm(work * 1.5), drops)
    // (riding is not work: the drag of his speed kept him down in his seat long after the last push. A stop or a turn
    // begins from where he is: cut off at their pace, he dropped a quarter of a foot in a tenth of a second)
    spring(s.rest, i.set || s.stopping ? s.rest[0] : s.back || s.again > 0 || s.carve[0] > 0.4 || SIDES.some((h) => s.legs[h].u >= 0) ? 0 : 1, CORE.rest[1])
    // the way he goes, as his hips can push it: ahead of him, or heels first, never square across himself
    const heading = clamp(fold, -0.9, 0.9)
    const e = clamp(s.need[0], 0, 1)
    const cross = sm((Math.abs(across) - CORE.crossFt[0]) / (CORE.crossFt[1] - CORE.crossFt[0])) * sm((v - 5) / 4) * Math.sign(across)
    s.crossDir = cross
    spring(s.carve, sm((Math.abs(across) - CORE.carveFt[0]) / (CORE.carveFt[1] - CORE.carveFt[0])) * (1 - sm(e * 2.2)) * sm((v - 5) / 4), 0.11)
    // (the way he goes seen from hips that face it, and from hips that have their back to it: from the one to the other over the turn)
    const facingIt = s.back ? fold + Math.PI * s.roundSide : off, backToIt = s.back ? fold : off - Math.PI * s.roundSide
    s.hipsTo = mix(clamp(facingIt * 0.62, -1, 1), clamp(backToIt * 0.62, -1, 1), sm(s.round)) * go * (1 - 0.8 * s.stop[0])
    spring(s.pelvis, s.hipsTo, 0.09, 20)
    // ── the pushes ──
    s.since += dt
    for (const h of SIDES) {
      const l = s.legs[h], k = sideOf(h)
      const outside = cross * k < 0
      const dir = l.rev === s.back ? heading : clamp(l.rev ? wrap(off - Math.PI) : off, -0.9, 0.9)
      if (l.u >= 0) followSpring(l.dir, dir, 0.06, dt)
      if (l.u >= 0) {
        l.u += dt / l.secs
        // (the outside skate comes down across the inside one)
        if (l.u > TOE_OFF) followSpring(l.cross, outside ? -k * GAITS[s.style.gait].over * Math.abs(cross) : 0, 0.07, dt)
        else followSpring(l.cross, 0, 0.09, dt)
        if (l.u >= 1) l.u = -1
      } else if (dt > 0) followSpring(l.cross, 0, 0.28, dt)
    }
    const next = other(s.last), old = s.legs[s.last]
    if (!(dt > 0) || i.set || s.stop[0] > 0.3 || s.carve[0] > 0.55 || s.legs[next].u >= 0) return
    // holding his speed he takes a run of strides and rides it out; flat out he never stops
    const hard = (Math.max(s.gain[0], s.again > 0 ? along : -Infinity, Math.abs(across) * 0.3) + CORE.dragFt + CORE.dragPerFt * v + chase) / CORE.fullFt - s.style.lazy
    const owed = s.run === 1 && v > 5 && s.gain[0] > CORE.runOut
    // (and nobody strides while he is losing speed: he rides it off)
    if (!i.approach && (hard < CORE.coastAt || (rush > 0.5 ? s.gain[0] < CORE.rush[3] : along < CORE.loses)) && v > 5 && Math.abs(cross) < 0.7 && !owed) { s.run = s.runFor; return }
    const easy = 1 - sm((hard - CORE.runTo[0]) / (CORE.runTo[1] - CORE.runTo[0]))
    const rests = !i.approach && Math.abs(cross) < 0.8 && s.run >= s.runFor && easy > 0.05 && rush < 0.5
    const wait = (mix(1.35, 0, sm(e * 1.9)) / s.style.quick) * (s.run > 0 && s.run < s.runFor ? 0.3 : 1) + (rests ? (s.rideFor + old.secs * (1 - TOE_OFF)) * easy : 0)
    if ((e > 0.12 || owed) && (old.u < 0 ? s.since > old.secs * TOE_OFF + wait : old.u >= TOE_OFF && wait < 0.05)) {
      const l = s.legs[next], k = sideOf(next)
      const inside = cross * k > 0.35
      l.kind = s.back ? 'cut' : inside ? 'under' : s.steps < GAITS[s.style.gait].first && v < 11 && e > 0.45 && Math.abs(cross) < 0.3 ? 'start' : 'stride'
      s.steps++
      const r = (salt: number): number => ownNumber(`${s.id}:${s.pushes}`, salt) * 2 - 1
      s.pushes++
      if (s.run >= s.runFor && s.since > old.secs * TOE_OFF + 0.2) { s.run = 0; s.runFor = 2 + Math.floor(1 + r(1)); s.rideFor = (1.6 + 0.6 * r(2)) * (0.6 + 0.4 * s.style.ride) }
      s.run++
      const P = pushOf(s, l.kind)
      l.u = 0
      l.rev = s.back
      l.dir = [heading, 0]
      // (nor two strides. As long and as wide as the work that LASTS: what the sim asks of him comes in bursts shorter than a stride,
      // and a leg sent out in full for one was still on its way out as he slowed down. Setting off and crossing over he goes by the work now)
      const lasts = l.kind === 'stride' || l.kind === 'cut' ? Math.min(e, s.seat[0]) : e
      l.amp = clamp(mix(CORE.easyPush, 1.04, sm(lasts / CORE.fullPush)) * s.style.size * (1 + 0.07 * r(3)), CORE.easyPush, 1.03)
      // (the skate stands on the ice while he goes past it: a slow man has only a short push in him)
      l.amp *= l.kind === 'start' ? mix(0.3, 1, clamp(v / 10, 0, 1)) : mix(0.4, 1, sm(v / 11))
      // (easy and slow together still leave him a push to be seen)
      l.amp = Math.max(l.amp, CORE.easyPush)
      l.secs = ((P.secs * mix(1.16, 0.9, e)) / s.style.quick) * (1 + 0.08 * r(4)) * (1 + CORE.rushEasy[0] * rush * (1 - sm(s.gain[0] / CORE.rushEasy[1])))
      l.angle = P.angle + s.style.angle * (s.back ? 0 : 1) + (l.kind === 'start' ? -0.35 * sm((v - 3) / 6) : 0) + 0.08 * r(5)
      // (a leg still on its way back hurries: one skate is always down before the other leaves)
      if (old.u > TOE_OFF) old.secs = Math.min(old.secs, l.secs)
      s.last = next
      s.since = 0
      s.again = 0
    }
  }

  static ask = noAsk
}
