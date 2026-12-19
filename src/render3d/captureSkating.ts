/**
 * Which captured take a skater is in, and where in it (?mc=1; docs/MOCAP-PLAN.md).
 *
 * Plain rules, read top to bottom in `want`: he strides while the sim speeds him up or holds him at speed, glides when
 * it lets him run, crosses over on a curve, and stops or turns tight only when the next second of the sim says so.
 * A glide is never a held frame: the coach's two quiet stretches (one after each push, his weight on the other skate)
 * play one after the other, at an uneven pace, each easing into the next.
 * A take is held for at least HOLD_S and hands over where both men have their skates in the same place (captureJoins.ts).
 * Stride and glide are ONE take: the coach glides on two skates between his pushes, so a glide is that take lingering
 * there, and there is no join between the two at all.
 */
import { JOINS } from './captureJoins'

/** What the sim does with him. Speeds ft/s in the rink, `turn` rad/s of his path (+ = to his left), accel ft/s². */
export interface SkateInput {
  speed: number
  /** The part of his speed along the way he faces. */
  forward: number
  turn: number
  accel: number
  /** Path change over the next 0.7 s (rad, signed as `turn`) and the next second's reversal, when the stream knows it. */
  swing?: number
  /** Seconds to a real stop-and-go back the other way (or to a dead stop from speed); null = none coming. */
  stopIn?: number | null
  reverse?: boolean
}

export type SkateMove = 'stride' | 'glide' | 'cross' | 'back' | 'stop' | 'tight'

export const SKATE = {
  holdS: 0.45,
  /** How long he waits for a good foot position before taking the best there is (s). */
  waitS: 0.4,
  /** A join this close needs no waiting (tenths of a foot). */
  goodGap: 13,
  /** Stride: the two-skate glides (frames) he lingers in, between the pushes. */
  glides: [[3, 16], [42, 58]] as ReadonlyArray<readonly [number, number]>,
  /** Curve that takes crossovers (rad/s), in and out. */
  crossIn: 0.36,
  crossOut: 0.2,
  crossMin: 6.5,
  /** Facing share of his speed below which he is skating backward, in and out. */
  backIn: -0.4,
  backOut: -0.1,
  stopFrame: 50,
  stopOut: 56,
  stopEnd: 73,
  tightEnd: 60,
}

/** Clip lengths (frames a cycle, or the last frame). */
const FRAMES: Record<string, number> = { mc_stride_loop: 77, mc_xover_loop: 50, mc_xover_mirror: 50, mc_back_loop: 66, mc_turnA: 74, mc_turnB: 78, mc_turnB_flip: 78 }
const FORWARD = ['mc_wide', 'mc_carryB', 'mc_approach', 'mc_strideIn'] as const
const mod = (x: number, n: number) => ((x % n) + n) % n
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

/** The frame of `to` that joins `frame` of `from`, and how far the skates are apart there (tenths of a foot). */
export function joinAt(from: string, to: string, frame: number): readonly [number, number] {
  const row = JOINS[`${from.slice(3)}>${to.slice(3)}`]
  if (!row) return [0, 99]
  return row[Math.min(row.length - 1, Math.round(frame / 4))]!
}

export class CaptureSkating {
  name = ''
  move: SkateMove = 'glide'
  /** Clip time (s). */
  time = 0
  /** Lean into the curve still to add to the take's own (rad, + = over to his left, before any mirror). */
  bank = 0
  /** Hips down (ft) and trunk forward (rad) from the take: a stander stands easier, a man backing up at speed sits lower. */
  drop = 0
  lean = 0
  get recover(): number {
    if (this.move !== 'tight') return 0
    const t = clamp((this.frame - 48) / 12, 0, 1)
    return t * t * (3 - 2 * t)
  }

  private frame = 9
  private accel = 0
  private curve = 0
  private rate = 0
  private held = 0
  private waited = 0
  private bankS = 0
  /** Counts the stretches of a glide: a change of it is a hand-off like a change of take. */
  leg = 0
  /** Off the mark: the first steps from a standstill. */
  private start = 0
  /** Skates swing this much wider than the coach's (backward, with pace). */
  wide = 1
  /** Stride effort 0..1, eased. */
  effort = 0
  private cool = 0
  /** Which way the crossovers he is in go round. */
  private side = 0
  /** Which tight turn: the coach's, or his mirrored. */
  private round = 'mc_turnB'
  constructor(private readonly seed = 0, readonly twoHands = false) {}

  /** The marked carries are full cycles. Keep the same push through short coasts.
   * Do not splice the old free-arm crossover onto a puck carry. */
  private carry(s: SkateInput, dt: number, turn: number): void {
    const back = s.speed > 2 && s.forward < -0.35 * s.speed
    const cut = Math.abs(turn) > 0.85 && s.speed > 6
    const slow = s.speed < (this.name === 'mc_carryA' ? 8 : 5)
    const next = back ? 'mc_back_loop' : slow ? 'mc_carryA'
      : cut ? (turn > 0 ? 'mc_edges' : 'mc_carryC')
      : FORWARD[this.seed % FORWARD.length]!
    if (next === this.name) this.waited = 0
    else this.waited += dt
    if (!this.name || (this.held > 1.5 && this.waited > 0.32)) {
      this.name = next
      this.held = this.waited = 0
      // Offset the starting phase so teammates do not push in lockstep.
      this.time = (this.seed * 0.381966) % 1
    }
    this.move = this.name === 'mc_back_loop' ? 'back' : cut ? 'cross' : slow ? 'glide' : 'stride'
    const speed = clamp(s.speed / 15 + s.accel / 60, 0.5, 1.3)
    this.rate += (speed - this.rate) * (1 - Math.exp(-dt / 0.15))
    this.time += dt * this.rate
    const bank = clamp(Math.atan2(s.speed * turn, 32.2), -0.11, 0.11)
    this.bank += (bank - this.bank) * (1 - Math.exp(-dt / 0.18))
  }
  /** The stop he is in turns him back the way he came. */
  private back = false

  private want(s: SkateInput): SkateMove {
    const { speed, forward, accel } = s
    const turn = Math.abs(s.turn)
    const along = speed > 0.5 ? forward / speed : 1
    // (he pushes off the stop only if he goes back the other way; otherwise it ends with his weight back over his skates)
    if (this.move === 'stop') { if (this.frame < (this.back && along > -0.2 ? SKATE.stopEnd : SKATE.stopOut)) return 'stop' }
    else if (this.move === 'tight') { if (this.frame < SKATE.tightEnd && speed > 3) return 'tight' }
    else if (!this.cool) {
      if (s.stopIn != null && speed > 5 && (s.stopIn < 0.25 || (s.stopIn < 0.5 && accel < -9)) && along > 0.2) { this.back = !!s.reverse; return 'stop' }
      if (Math.abs(s.swing ?? 0) > 1.25 && speed > 6 && speed < 20 && along > 0.5) return 'tight'
    }
    if (speed > 2.2 && along < (this.move === 'back' ? SKATE.backOut : SKATE.backIn)) return 'back'
    if (along > 0.45 && speed > (this.move === 'cross' ? SKATE.crossMin - 2 : SKATE.crossMin) && turn > (this.move === 'cross' && s.turn * this.side > 0 ? SKATE.crossOut : SKATE.crossIn) && Math.abs(s.swing ?? 1) > 0.17 && accel > (this.move === 'cross' ? -10 : -5)) return 'cross'
    // what the ice and the air take off a man who does nothing: holding his speed is work too
    const push = accel + 1 + speed * speed * 0.004
    const on = this.move === 'stride'
    return along > 0.3 && (speed > 2.5 || accel > 4) && push > (on ? -0.5 : 1.2) ? 'stride' : 'glide'
  }

  step(s: SkateInput, dt: number, mirrored: boolean): void {
    if (dt <= 0) {
      // a seek: nothing to carry over
      if (dt < 0 || this.held > 0) { this.name = ''; this.held = this.waited = this.rate = this.bankS = this.cool = 0; this.frame = 9; this.move = 'glide' }
      return
    }
    this.cool = Math.max(0, this.cool - dt)
    this.held += dt
    // (what the sim asks for, without its jitter)
    this.accel += (s.accel - this.accel) * (1 - Math.exp(-dt / 0.12))
    this.curve += (s.turn - this.curve) * (1 - Math.exp(-dt / 0.12))
    s = { ...s, accel: this.accel, turn: this.curve }
    // the takes are a left-handed shot's: a right-handed man's turn to his left is the clip's turn to its right
    const turn = mirrored ? -s.turn : s.turn
    if (this.twoHands) return this.carry(s, dt, turn)
    const left = turn > 0
    const want = this.want(s)
    if (want === 'tight' && this.move !== 'tight') this.round = (mirrored ? -(s.swing ?? 0) : s.swing ?? 0) > 0 ? 'mc_turnB' : 'mc_turnB_flip'
    const glideLike = (m: SkateMove) => m === 'stride' || m === 'glide'
    let clip = want === 'cross' ? (left ? 'mc_xover_mirror' : 'mc_xover_loop')
      : want === 'back' ? 'mc_back_loop' : want === 'stop' ? 'mc_turnA' : want === 'tight' ? this.round : 'mc_stride_loop'
    if (!this.name) {
      this.name = clip = glideLike(want) || want === 'cross' || want === 'back' ? clip : 'mc_stride_loop'
      this.move = clip === 'mc_stride_loop' ? 'glide' : want
      this.frame = 9
    } else if (clip !== this.name) {
      const urgent = want === 'stop'
      const [to, gap] = joinAt(this.name, clip, this.frame)
      const free = this.held >= SKATE.holdS || urgent
      if (free) this.waited += dt
      if (free && (gap <= SKATE.goodGap || this.waited > (urgent ? 0.12 : SKATE.waitS))) {
        if (this.name.startsWith('mc_turn')) this.cool = 0.8
        this.name = clip
        this.move = want
        this.side = Math.sign(s.turn)
        this.frame = to
        this.held = this.waited = 0
        this.rate = 0
      }
    } else {
      this.waited = 0
      if (glideLike(want)) this.move = want
    }
    this.advance(s, dt)
    // the lean a curve takes at this speed, less what the coach already has in the take
    const g = Math.atan2(s.speed * turn, 32.2)
    const own = this.move === 'cross' ? (this.name === 'mc_xover_mirror' ? 0.46 : -0.46) : 0
    const full = this.move === 'stop' || this.move === 'tight' ? 0 : clamp(g, -0.62, 0.62) * clamp((s.speed - 2) / 8, 0, 1) * (this.move === 'back' ? 0.5 : 0.85)
    const add = own ? clamp(full - own, own > 0 ? -0.2 : -0.22, own > 0 ? 0.22 : 0.2) : full
    this.bankS += (add - this.bankS) * (1 - Math.exp(-dt / 0.14))
    this.bank = this.bankS
    // (braking he sits down over his skates)
    const brake = this.move === 'glide' ? clamp((-s.accel - 4) / 14, 0, 1) * clamp(s.speed / 10, 0, 1) : 0
    const slow = clamp(1 - s.speed / 7, 0, 1)
    const deep = this.start > 0 ? 0.2 : this.move === 'back' ? 0.5 * clamp(s.speed / 14, 0, 1) : this.move === 'stop' ? 0.3 : this.move === 'tight' ? 0.15 : this.move === 'cross' ? -0.12 : this.name === 'mc_stride_loop' ? -0.3 * slow + 0.3 * brake : 0
    const fwd = this.start > 0 ? 0.14 : this.move === 'back' ? 0.16 * clamp(s.speed / 12, 0, 1) : this.move === 'stop' ? 0.06 : this.move === 'cross' ? -0.1 : this.name === 'mc_stride_loop' ? -0.16 * slow - 0.08 * brake : 0
    const k = 1 - Math.exp(-dt / (this.start > 0 ? 0.12 : 0.25))
    this.wide += ((this.move === 'back' ? 1 + 0.45 * clamp((s.speed - 4) / 10, 0, 1) : 1) - this.wide) * k
    this.drop += (deep - this.drop) * k
    this.lean += (fwd - this.lean) * k
    this.time = this.frame / 30
  }

  private advance(s: SkateInput, dt: number): void {
    const n = FRAMES[this.name]!
    if (this.move === 'stride' && s.speed < 5 && s.accel > 4) this.start = 0.9
    else this.start = Math.max(0, this.start - dt)
    const e = this.start > 0 ? 1 : clamp((s.accel + 1.5 + s.speed * s.speed * 0.006) / 15, 0, 1)
    this.effort += (e - this.effort) * (1 - Math.exp(-dt / (this.start > 0 ? 0.06 : 0.25)))
    let r = 1
    if (this.name === 'mc_stride_loop') {
      const f = this.frame
      const w = SKATE.glides.find(([a, b]) => f >= a && f <= b)
      const push = 0.95 + 0.75 * this.effort
      if (!w) r = push
      else if (this.move === 'stride') r = push * (1 + 1.4 * this.effort)
      else {
        // coasting: his weight goes from one skate to the other, no two stretches at quite the same pace
        const h = Math.sin(this.leg * 12.9898 + this.seed) * 43758.5453
        r = 0.72 + 0.38 * (h - Math.floor(h))
        if (f > w[1] - 1) {
          this.frame = SKATE.glides[w === SKATE.glides[0] ? 1 : 0]![0]
          this.leg++
        }
      }
    } else if (this.move === 'cross') r = clamp(0.8 + 0.012 * s.speed + 0.35 * this.effort, 0.85, 1.4)
    else if (this.move === 'back') r = clamp(0.55 + s.speed / 16 + (s.accel > 3 ? 0.2 : 0), 0.7, 1.6)
    // (on his edges until the sim has him stopped, then away)
    else if (this.move === 'stop' && this.frame < SKATE.stopFrame + 4) r = s.stopIn != null && s.stopIn > 0.05 ? clamp((SKATE.stopFrame + 2 - this.frame) / (s.stopIn * 30), 0.45, 1.2) : 1
    // the clock itself never jerks
    this.rate = this.rate === 0 ? r : this.rate + (r - this.rate) * (1 - Math.exp(-dt / 0.09))
    this.frame += this.rate * dt * 30
    this.frame = this.move === 'stop' || this.move === 'tight' ? Math.min(n, this.frame) : mod(this.frame, n)
  }
}
