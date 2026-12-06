/**
 * A fight as a two-man motion, the pure part (no THREE; the bones are
 * fightPose.ts). The sim's `fight` event carries the beats (grab, each punch
 * with its hand and whether it landed, clinches, the fall, the linesmen); this
 * turns them into a script both men are posed from:
 *
 *   - keyed tracks per man: each arm (guard → hold of his sweater → cock →
 *     strike ON the beat → follow through → back; tied up in a clinch) and the
 *     body (stance, load and drive of a punch, the slip of one that misses);
 *   - the pair: how far apart they stand (a bent arm's reach holding sweaters,
 *     chest to chest in a clinch, jerked together by a punch), the extra turn
 *     of their line as they pull, the rock of a man who is hit;
 *   - the feet: planted skates that shuffle after the body in short steps.
 *
 * Everything is a function of the beats and the time since the gloves dropped,
 * so a replay or a seek shows the same fight; nothing here decides an outcome.
 */
import type { FightBeat } from '@domain'

export type FightSide = 'home' | 'away'
export type Hand = 'L' | 'R'
export const otherSide = (s: FightSide): FightSide => (s === 'home' ? 'away' : 'home')

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
/** 0 → 1 between the two edges, eased at both ends. */
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0 || 1e-9))
  return t * t * (3 - 2 * t)
}
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** Seconds: the cock is reached this long before the beat, and so on (one punch). */
export const PUNCH = { cock: 0.17, cockDur: 0.22, follow: 0.05, back: 0.3 } as const
/** The man who is grabbed has hold of his man this long after (s). */
export const GRAB_ANSWER_S = 0.3
/** A grab's reach, a tie-up closing, a tie-up let go (s). */
const REACH_S = 0.26
const TIE_S = 0.45
const UNTIE_S = 0.3
/** The gloves are off and the fists come up between these (s after the drop: the drop clip throws the gloves down first). */
export const GUARD_UP = [0.45, 1.0] as const
/** The solver takes the men over from this long before the grab to this long before it … */
export const BLEND_IN = [0.6, 0.1] as const
/** … and gives them back from this long before the linesmen have them apart to this long after. */
export const BLEND_OUT = [0.15, 0.7] as const

// ── keyed tracks ────────────────────────────────────────────────────────────

export type Ease = 'smooth' | 'in' | 'out' | 'linear'
export function ease(kind: Ease, u: number): number {
  const x = clamp01(u)
  if (kind === 'smooth') return x * x * (3 - 2 * x)
  if (kind === 'in') return x * x
  if (kind === 'out') return 1 - (1 - x) * (1 - x)
  return x
}

/**
 * One key: the pose is REACHED at `t`, after a move of `dur` seconds from
 * whatever was held before. A `soft` key is a return to rest: it gives way
 * (is squeezed, or dropped) when the next key has to start before it is there.
 */
export interface Key<P> {
  t: number
  dur: number
  pose: P
  ease: Ease
  soft?: boolean
  /** The punch this key belongs to (index into FightScript.punches). */
  punch?: number
}

const MIN_DUR = 0.03
/** A return to rest squeezed under this long is dropped instead (s). */
const MIN_SOFT = 0.12

/**
 * Sort the keys and make them a track with no gaps or overlaps: every move
 * starts at or after the key before it arrived. `first` is the pose held
 * before the first key.
 */
export function buildTrack<P>(first: P, keys: ReadonlyArray<Key<P>>): Array<Key<P>> {
  const sorted = keys.map((k, i) => ({ k, i })).sort((a, b) => a.k.t - b.k.t || a.i - b.i)
  const out: Array<Key<P>> = [{ t: -1e9, dur: 0, pose: first, ease: 'linear' }]
  for (const { k: k0 } of sorted) {
    const k: Key<P> = { ...k0 }
    let last = out[out.length - 1]!
    let start = k.t - k.dur
    // a return to rest still on its way when this move must start: squeeze it, or go straight on from the pose before it
    while (out.length > 1 && last.soft && last.t > start + 1e-9) {
      const s0 = last.t - last.dur
      if (start - s0 >= MIN_SOFT) {
        last.dur = start - s0
        last.t = start
        break
      }
      out.pop()
      last = out[out.length - 1]!
      start = Math.min(start, Math.max(last.t, s0))
    }
    if (k.t <= last.t + MIN_DUR) {
      // no room at all (a soft key after a hard one that arrives later): the later key wins
      if (k.soft) continue
      if (!last.soft && out.length > 1) continue
    }
    start = Math.max(start, last.t)
    k.dur = Math.max(MIN_DUR, k.t - start)
    out.push(k)
  }
  return out
}

/** The move the track is in at `t`: from key `a` to key `b`, `u` of the way (eased). */
export function evalTrack<P>(track: ReadonlyArray<Key<P>>, t: number): { a: Key<P>; b: Key<P>; u: number } {
  let i = track.length - 1
  while (i > 0 && track[i]!.t - track[i]!.dur > t) i--
  const b = track[i]!
  const a = track[i > 0 ? i - 1 : 0]!
  return { a, b, u: i === 0 ? 1 : ease(b.ease, (t - (b.t - b.dur)) / b.dur) }
}

// ── the script ──────────────────────────────────────────────────────────────

export type PunchStyle = 'overhand' | 'straight' | 'hook'
export interface PunchPlan {
  index: number
  at: number
  by: FightSide
  hand: Hand
  landed: boolean
  heavy: boolean
  style: PunchStyle
}

export type ArmPose = 'guard' | 'hold' | 'cock' | 'strike' | 'follow' | 'tie' | 'low' | 'apart'
export type BodyPoseName =
  | 'stance' | 'load' | 'drive' | 'loadL' | 'driveL' | 'slipR' | 'slipL'
  | 'tie' | 'tired' | 'throw' | 'tipped' | 'over' | 'apart'

export interface FightScript {
  squareAt: number
  grabAt: number
  grabBy: FightSide
  /** The hold is over: the fall, else the linesmen have them apart. */
  endAt: number
  linesmenAt: number
  separateAt: number
  boxAt: number
  down: { at: number; side: FightSide; how: 'punch' | 'takedown' } | null
  tiredAt: number | null
  punches: PunchPlan[]
  /** Tie-ups: from the clinch beat until the arms are free again for the next punch (or the end). */
  clinches: Array<{ from: number; to: number }>
  arm: Record<FightSide, Record<Hand, Array<Key<ArmPose>>>>
  body: Record<FightSide, Array<Key<BodyPoseName>>>
  /** A phase for the idle sway, from the seed. */
  phase: number
}

/** A stable 0..1 from two integers (the fight's seed and a counter). */
export function hash01(a: number, b: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d) >>> 0
  h ^= h >>> 12
  return (h >>> 0) / 4294967296
}

/** The whole fight as tracks, from the event's beats. `seed` varies the punches (same fight = same seed). */
export function scriptFight(beats: ReadonlyArray<FightBeat>, separateAt: number, boxAt: number, seed = 1): FightScript {
  const find = (k: FightBeat['kind']): FightBeat | undefined => beats.find((b) => b.kind === k)
  const squareAt = find('square')?.at ?? 1
  const grab = find('grab')
  const grabAt = grab?.at ?? squareAt + 1.5
  const grabBy: FightSide = grab?.by ?? 'home'
  const downB = find('down')
  const down = downB && downB.by ? { at: downB.at, side: downB.by, how: downB.how ?? 'punch' } : null
  const endAt = down ? down.at : separateAt
  const linesmenAt = find('linesmen')?.at ?? separateAt - 0.8
  const tiredAt = find('tired')?.at ?? null
  const punches: PunchPlan[] = []
  for (const b of beats) {
    if (b.kind !== 'punch' || !b.by || b.at >= endAt + 0.3) continue
    const r = hash01(seed, punches.length)
    const hand: Hand = b.hand === 'L' ? 'L' : 'R'
    const style: PunchStyle = hand === 'R' ? (r < 0.45 ? 'overhand' : r < 0.7 ? 'straight' : 'hook') : r < 0.5 ? 'straight' : 'hook'
    punches.push({ index: punches.length, at: b.at, by: b.by, hand, landed: !!b.landed, heavy: !!b.heavy, style })
  }
  const clinches: FightScript['clinches'] = []
  for (const b of beats) {
    if (b.kind !== 'clinch' || b.at >= endAt) continue
    const next = punches.find((p) => p.at > b.at)
    clinches.push({ from: b.at, to: next ? Math.max(b.at + 0.5, next.at - UNTIE_S) : endAt + 5 })
  }
  const script: FightScript = {
    squareAt, grabAt, grabBy, endAt, linesmenAt, separateAt, boxAt, down, tiredAt, punches, clinches,
    arm: { home: { L: [], R: [] }, away: { L: [], R: [] } }, body: { home: [], away: [] },
    phase: hash01(seed, 977) * Math.PI * 2,
  }
  for (const side of ['home', 'away'] as const) {
    script.arm[side].L = armTrack(script, side, 'L')
    script.arm[side].R = armTrack(script, side, 'R')
    script.body[side] = bodyTrack(script, side)
  }
  return script
}

function armTrack(s: FightScript, side: FightSide, hand: Hand): Array<Key<ArmPose>> {
  const keys: Array<Key<ArmPose>> = []
  const rest: ArmPose = hand === 'L' ? 'hold' : 'guard'
  if (hand === 'L') keys.push({ t: s.grabAt + (side === s.grabBy ? 0 : GRAB_ANSWER_S), dur: REACH_S, pose: 'hold', ease: 'out' })
  for (const p of s.punches) {
    if (p.by !== side || p.hand !== hand) continue
    keys.push({ t: p.at - PUNCH.cock, dur: PUNCH.cockDur, pose: 'cock', ease: 'smooth', punch: p.index })
    keys.push({ t: p.at, dur: PUNCH.cock, pose: 'strike', ease: 'in', punch: p.index })
    keys.push({ t: p.at + PUNCH.follow, dur: PUNCH.follow, pose: 'follow', ease: 'out', punch: p.index })
    // (the fist comes straight back off the helmet: quick at first, easing into the guard)
    keys.push({ t: p.at + PUNCH.follow + PUNCH.back, dur: PUNCH.back, pose: rest, ease: 'out', soft: true })
  }
  for (const c of s.clinches) {
    keys.push({ t: c.from + TIE_S, dur: TIE_S, pose: 'tie', ease: 'smooth', soft: true })
    if (c.to < s.endAt) keys.push({ t: c.to, dur: UNTIE_S, pose: rest, ease: 'smooth', soft: true })
  }
  // the man left standing lets go as the other goes down
  if (s.down && s.down.side !== side) keys.push({ t: s.down.at + 0.6, dur: 0.5, pose: 'low', ease: 'smooth', soft: true })
  keys.push({ t: s.separateAt + 0.45, dur: 0.5, pose: 'apart', ease: 'smooth' })
  return buildTrack<ArmPose>('guard', keys)
}

function bodyTrack(s: FightScript, side: FightSide): Array<Key<BodyPoseName>> {
  const keys: Array<Key<BodyPoseName>> = []
  for (const p of s.punches) {
    if (p.by === side) {
      const L = p.hand === 'L'
      keys.push({ t: p.at - PUNCH.cock, dur: PUNCH.cockDur, pose: L ? 'loadL' : 'load', ease: 'smooth', punch: p.index })
      keys.push({ t: p.at + 0.01, dur: PUNCH.cock + 0.01, pose: L ? 'driveL' : 'drive', ease: 'in', punch: p.index })
      keys.push({ t: p.at + 0.46, dur: 0.4, pose: 'stance', ease: 'smooth', soft: true })
    } else if (!p.landed) {
      // he sees it coming and gets his head out of the way
      keys.push({ t: p.at - 0.03, dur: 0.24, pose: p.hand === 'L' ? 'slipL' : 'slipR', ease: 'out', punch: p.index })
      keys.push({ t: p.at + 0.4, dur: 0.34, pose: 'stance', ease: 'smooth', soft: true })
    }
  }
  for (const c of s.clinches) {
    const tired = s.tiredAt !== null && c.to > s.tiredAt
    keys.push({ t: c.from + TIE_S + 0.05, dur: TIE_S + 0.05, pose: 'tie', ease: 'smooth', soft: true })
    if (tired) keys.push({ t: s.tiredAt! + 0.7, dur: 0.7, pose: 'tired', ease: 'smooth', soft: true })
    if (c.to < s.endAt) keys.push({ t: c.to + 0.05, dur: UNTIE_S + 0.05, pose: 'stance', ease: 'smooth', soft: true })
  }
  if (s.down) {
    if (s.down.how === 'takedown') keys.push({ t: s.down.at, dur: 0.5, pose: s.down.side === side ? 'tipped' : 'throw', ease: 'in' })
    if (s.down.side !== side) keys.push({ t: s.down.at + 0.75, dur: 0.6, pose: 'over', ease: 'smooth', soft: true })
  }
  keys.push({ t: s.separateAt + 0.4, dur: 0.5, pose: 'apart', ease: 'smooth' })
  return buildTrack<BodyPoseName>('stance', keys)
}

// ── the body ────────────────────────────────────────────────────────────────

/**
 * A body pose as numbers, in his own frame (+Z his front, +X his left).
 * Angles in radians; a yaw is a turn to his LEFT (his right shoulder comes forward).
 */
export interface BodyParams {
  /** Chest turn off the way he faces. */
  yaw: number
  /** The pelvis' share of it. */
  hipYaw: number
  /** Forward lean of the torso (hips to neck). */
  lean: number
  /** Side bend, + toward his left. */
  side: number
  /** Hips below the stance height (ft). */
  crouch: number
  /** Pelvis shift (ft): + to his left, + forward. */
  hipX: number
  hipZ: number
  /** His whole body off the pair's line, + to his left (ft). */
  lat: number
  /** Added to the look at his man: turn (+ left), nod (+ down), tilt (+ toward his left shoulder). */
  headYaw: number
  headPitch: number
  headRoll: number
  /** Shoulders lifted (ft). */
  shrugL: number
  shrugR: number
}
const B = (p: Partial<BodyParams>): BodyParams => ({ yaw: 0, hipYaw: 0, lean: 0.6, side: 0, crouch: 0, hipX: 0, hipZ: -0.3, lat: 0, headYaw: 0, headPitch: 0, headRoll: 0, shrugL: 0, shrugR: 0, ...p })

/**
 * The key poses (tuned on the frame sheets; docs/3D-ANIM-HANDOFF.md, fights).
 * A man on skates fights sat back over his heels with his shoulders well
 * forward: the hips sit behind the skates (a skate boot gives the ankle about
 * 25 degrees, so the knees cannot come far over the toes).
 */
export const BODY_POSES: Record<BodyPoseName, BodyParams> = {
  // bladed: the left shoulder leads, weight between the skates
  stance: B({ yaw: -0.3, hipYaw: -0.12, headPitch: 0.1 }),
  // the right hand: sit back, the shoulder wound back …
  load: B({ yaw: -0.62, hipYaw: -0.26, lean: 0.52, side: -0.05, crouch: 0.06, hipZ: -0.38, shrugR: 0.06 }),
  // … and through: hips and shoulder turn into it, weight onto the lead skate
  drive: B({ yaw: 0.42, hipYaw: 0.2, lean: 0.7, side: 0.07, crouch: -0.02, hipZ: -0.12, hipX: 0.05, headPitch: 0.06, shrugR: 0.12 }),
  // the left: he lets go of the sweater and throws it short
  loadL: B({ yaw: 0.02, hipYaw: 0.02, lean: 0.56, hipZ: -0.34 }),
  driveL: B({ yaw: -0.68, hipYaw: -0.3, lean: 0.68, side: -0.05, hipZ: -0.14, shrugL: 0.12 }),
  // a right hand coming at his left cheek: head back and to his right, chin behind the left shoulder
  slipR: B({ yaw: -0.12, hipYaw: -0.08, lean: 0.34, side: -0.22, crouch: 0.14, hipZ: -0.4, headYaw: -0.3, headPitch: 0.22, headRoll: -0.12, shrugL: 0.14 }),
  slipL: B({ yaw: -0.46, hipYaw: -0.18, lean: 0.34, side: 0.22, crouch: 0.14, hipZ: -0.4, headYaw: 0.3, headPitch: 0.22, headRoll: 0.12, shrugR: 0.14 }),
  // tied up: chests together, hips back, his head beside the other man's (each over the other's right shoulder)
  tie: B({ yaw: -0.05, hipYaw: -0.03, lean: 0.74, crouch: 0.1, hipZ: -0.5, lat: 0.3, headYaw: -0.25, headPitch: 0.2, headRoll: 0.1 }),
  tired: B({ yaw: 0, lean: 0.84, crouch: 0.18, hipZ: -0.58, lat: 0.3, headYaw: -0.2, headPitch: 0.34, headRoll: 0.12 }),
  // the takedown: he turns and hauls his man over his lead leg / the man going over
  throw: B({ yaw: 0.5, hipYaw: 0.3, lean: 0.74, side: 0.16, crouch: 0.1, hipZ: -0.25, lat: 0.25 }),
  tipped: B({ yaw: -0.3, lean: 0.95, side: -0.34, crouch: 0.3, hipX: -0.25, hipZ: -0.2, lat: 0.25, headPitch: 0.3 }),
  // standing over the man who went down, looking at him
  over: B({ yaw: -0.12, lean: 0.4, hipZ: -0.2, headPitch: 0.3 }),
  // the linesmen have him: upright, hands coming down
  apart: B({ yaw: 0, lean: 0.25, hipZ: -0.1 }),
}

const BODY_KEYS = Object.keys(BODY_POSES.stance) as Array<keyof BodyParams>

/** The keyed body of one man at `tau` (no reaction or sway on it yet), written into `out`. */
export function bodyAt(s: FightScript, side: FightSide, tau: number, out: BodyParams): BodyParams {
  const { a, b, u } = evalTrack(s.body[side], tau)
  const A = BODY_POSES[a.pose]
  const Bp = BODY_POSES[b.pose]
  for (const k of BODY_KEYS) out[k] = A[k] + (Bp[k] - A[k]) * u
  return out
}

/** The response to a jerk: 0 at 0, 1 at `tp` seconds, gone by about 6·tp. */
export function impulse(t: number, tp: number): number {
  return t <= 0 ? 0 : (t / tp) * Math.exp(1 - t / tp)
}

/**
 * The knock of a blow: it moves at once (a punch does not ease in), reaches 1
 * in `rise` seconds never faster than 2 / rise a second, and settles back over
 * about three times `fall`. The rise is what keeps a snapped head a fast move
 * and not a pop (the motion probe's line is 12 rad/s on a core bone).
 */
export function knock(t: number, rise: number, fall: number): number {
  if (t <= 0) return 0
  if (t < rise) {
    const u = 1 - t / rise
    return 1 - u * u
  }
  const x = (t - rise) / fall
  return 1 / ((1 + x * x) * (1 + x * x))
}

/** What landed punches are doing to a man right now (added to his body). */
export interface HitShake {
  headYaw: number
  headRoll: number
  headPitch: number
  yaw: number
  lean: number
  /** His body driven back along the pair's line (ft). */
  back: number
}

export function hitShake(s: FightScript, side: FightSide, tau: number, out: HitShake): HitShake {
  out.headYaw = out.headRoll = out.headPitch = out.yaw = out.lean = out.back = 0
  for (const p of s.punches) {
    const t = tau - p.at
    if (p.by === side || !p.landed || t <= 0 || t > 1.4) continue
    // a right hand lands on his left cheek: the face goes to his right
    const d = p.hand === 'R' ? -1 : 1
    const k = p.heavy ? 1 : 0.6
    out.headYaw += d * 0.62 * k * knock(t, 0.11, 0.2)
    out.headRoll += d * 0.26 * k * knock(t, 0.11, 0.2)
    out.headPitch -= 0.2 * k * knock(t, 0.11, 0.22)
    out.yaw += d * 0.2 * k * knock(t, 0.15, 0.26)
    out.lean -= 0.13 * k * knock(t, 0.16, 0.3)
    out.back += (p.heavy ? 0.3 : 0.1) * knock(t, 0.2, 0.35)
  }
  return out
}

// ── the pair ────────────────────────────────────────────────────────────────

/** 0 = at arm's length, 1 = tied up chest to chest. */
export function clinchWeight(s: FightScript, tau: number): number {
  let w = 0
  for (const c of s.clinches) {
    const end = Math.min(c.to, s.endAt + 5)
    w = Math.max(w, smoothstep(c.from, c.from + TIE_S + 0.05, tau) * (1 - smoothstep(end - 0.3, end + 0.08, tau)))
  }
  return w
}

const bell = (x: number, w: number): number => Math.exp(-(x / w) * (x / w))

/**
 * Root to root (ft) at `tau`: `grabGap` holding sweaters, `clinchGap` tied up;
 * a punch pulls them together as it is thrown (the man it lands on is driven
 * back by hitShake, on his own); and they never stand quite still.
 */
export function gapAt(s: FightScript, tau: number, grabGap: number, clinchGap: number): number {
  const c = clinchWeight(s, tau)
  let g = grabGap + (clinchGap - grabGap) * c
  for (const p of s.punches) {
    const t = tau - p.at
    if (t < -0.5 || t > 1.4) continue
    g -= 0.14 * (1 - c) * bell(t + 0.02, 0.2)
  }
  const tl = tau - s.grabAt
  return g + (0.05 * Math.sin(1.7 * tl + s.phase) + 0.03 * Math.sin(2.9 * tl + 2 * s.phase)) * (1 - 0.5 * c)
}

/**
 * The extra turn of the pair's line (rad) over what the sim gives it: a slow
 * wander and a jerk with every punch (the puncher hauls on the sweater). It
 * stays within about a third of a radian: the close-up's lens follows the sim's
 * line, not this.
 */
export function pairTurn(s: FightScript, tau: number): number {
  const tl = tau - s.grabAt
  if (tl <= 0) return 0
  let a = (0.13 * Math.sin(0.55 * tl + s.phase) + 0.07 * Math.sin(1.21 * tl + 2.3 * s.phase)) * smoothstep(0, 1.5, tl)
  for (const p of s.punches) {
    const t = tau - p.at
    if (t < 0 || t > 2.5) continue
    a += (p.by === 'home' ? 1 : -1) * (p.hand === 'R' ? 1 : -1) * 0.07 * impulse(t, 0.28)
  }
  return a
}

/**
 * How much of a man the solver owns at `tau`: `up` for his trunk, head and arms
 * (the fists are up from the moment the gloves are off, over the skating legs
 * that bring him in), `pose` for all of him, legs and skates too (from just before the grab),
 * `root` for where he stands (a man who goes down is the ragdoll's at once, but
 * the spot he stood on eases back to the sim's over a second so he does not slide).
 */
export function solverWeights(s: FightScript, tau: number, side: FightSide): { pose: number; root: number; up: number } {
  const upIn = smoothstep(GUARD_UP[0], GUARD_UP[1], tau)
  if (upIn <= 0) return { pose: 0, root: 0, up: 0 }
  const inW = smoothstep(s.grabAt - BLEND_IN[0], s.grabAt - BLEND_IN[1], tau)
  if (s.down && s.down.side === side && tau >= s.down.at) {
    const p = 1 - smoothstep(s.down.at, s.down.at + 0.12, tau)
    return { pose: p, root: 1 - smoothstep(s.down.at, s.down.at + 1.2, tau), up: p }
  }
  const outW = 1 - smoothstep(s.separateAt - BLEND_OUT[0], s.separateAt + BLEND_OUT[1], tau)
  return { pose: inW * outW, root: inW * outW, up: Math.max(inW, upIn) * outW }
}

// ── the feet ────────────────────────────────────────────────────────────────

export interface FootSpot {
  x: number
  z: number
  /** The way the toe points (rad, atan2(dx, dz) like every heading). */
  yaw: number
}
export interface FootState extends FootSpot {
  /** Off the ice (ft). */
  lift: number
  step: { t: number; dur: number; from: FootSpot } | null
  /** Seconds on the ice since its last step. */
  rested: number
}

/** The skates under a fighter, in his own frame: wide, the left a little ahead, toes turned out. */
export const STANCE: Record<Hand, FootSpot> = { L: { x: 0.56, z: 0.34, yaw: 0.22 }, R: { x: -0.58, z: 0, yaw: -0.42 } }
export const FEET = {
  /** A skate this far from where it belongs steps (ft; a turn of the foot counts `yawFt` ft a radian). */
  stepAt: 0.42, yawFt: 0.7,
  /** Step length in time (s): base + per foot of travel, and its limits. */
  dur: [0.15, 0.12, 0.17, 0.3] as const,
  lift: 0.2,
  /** A planted skate still gives a little on the ice: this share of what it is off by, a second. */
  glide: 0.5,
  rest: 0.06,
} as const

/** Where a man's skate belongs on the ice, given where he stands and faces. */
export function footHome(x: number, z: number, yaw: number, spot: FootSpot, out: FootSpot): FootSpot {
  const c = Math.cos(yaw)
  const sn = Math.sin(yaw)
  out.x = x + spot.x * c + spot.z * sn
  out.z = z - spot.x * sn + spot.z * c
  out.yaw = yaw + spot.yaw
  return out
}

export function newFoot(at: FootSpot): FootState {
  return { x: at.x, z: at.z, yaw: at.yaw, lift: 0, step: null, rested: 1 }
}

/**
 * Move the two skates after their homes: a planted skate stays where it is
 * (but for a little glide); the one further from home steps when it is more
 * than FEET.stepAt off, never both at once.
 */
export function stepFeet(feet: Record<Hand, FootState>, home: Record<Hand, FootSpot>, dt: number): void {
  if (!(dt > 0)) return
  for (const h of ['L', 'R'] as const) {
    const f = feet[h]
    const to = home[h]
    if (f.step) {
      f.step.t += dt
      const u = f.step.t / f.step.dur
      if (u >= 1) {
        f.x = to.x
        f.z = to.z
        f.yaw = to.yaw
        f.lift = 0
        f.step = null
        f.rested = 0
      } else {
        const e = u * u * (3 - 2 * u)
        f.x = f.step.from.x + (to.x - f.step.from.x) * e
        f.z = f.step.from.z + (to.z - f.step.from.z) * e
        f.yaw = f.step.from.yaw + wrap(to.yaw - f.step.from.yaw) * e
        f.lift = FEET.lift * Math.sin(Math.PI * u)
      }
    } else {
      f.rested += dt
      const k = 1 - Math.exp(-FEET.glide * dt)
      f.x += (to.x - f.x) * k
      f.z += (to.z - f.z) * k
      f.yaw += wrap(to.yaw - f.yaw) * k
    }
  }
  if (feet.L.step || feet.R.step) return
  const off = (h: Hand): number => Math.hypot(home[h].x - feet[h].x, home[h].z - feet[h].z) + FEET.yawFt * Math.abs(wrap(home[h].yaw - feet[h].yaw))
  const eL = off('L')
  const eR = off('R')
  const h: Hand = eL >= eR ? 'L' : 'R'
  const e = Math.max(eL, eR)
  if (e < FEET.stepAt || feet.L.rested < FEET.rest || feet.R.rested < FEET.rest) return
  const f = feet[h]
  f.step = { t: 0, dur: Math.min(FEET.dur[3], Math.max(FEET.dur[2], FEET.dur[0] + FEET.dur[1] * e)), from: { x: f.x, z: f.z, yaw: f.yaw } }
}

// ── reach ───────────────────────────────────────────────────────────────────

/** Shoulder to palm with the elbow at `deg` (ft), for an upper arm `a` and a forearm-to-palm `b`. */
export function reachAt(a: number, b: number, deg: number): number {
  return Math.sqrt(Math.max(0, a * a + b * b - 2 * a * b * Math.cos((deg * Math.PI) / 180)))
}
