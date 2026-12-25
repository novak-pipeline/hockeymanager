/**
 * Men far from the puck, small in the picture, posed 20 times a second instead of every picture (posing is the largest part of
 * a frame's work). The play is known ahead of time, so such a man is posed a little ahead of the clock and drawn between his
 * last two real poses: no later than anybody else, and never further than where he really gets to. Before he is next posed his
 * real pose is put back to the last bit, and that pose is given all the time since, so the pose code never meets an in-between.
 * Going back to every picture is nothing special: the clock reaches a pose he already has, and he goes on from there.
 * Who may be posed ahead is the renderer's to say (Rink3dRenderer.mayRest).
 */
import * as THREE from 'three'

/** Seconds of play from one real pose to the next. (An object: half-truth.mjs --every= tries others.) */
export const POSE_EVERY = { s: 0.05 }
/** Moved further than this between two poses, he was put somewhere: nothing in between (ft). */
const JUMP_FT = 4

interface Man {
  parts: THREE.Object3D[]
  /** His last real pose, and the one before; the play clock of each. */
  now: Float64Array
  was: Float64Array
  at: number
  before: number
  /** Drawn in between: the bones do not hold `now`. */
  between: boolean
}

export class HalfRate {
  private readonly men = new Map<object, Man>()

  /** The moment a man is posed for when the clock stands at `t`: all of them have the same step, each his own turn in it (0..1). */
  static next(t: number, turn: number): number {
    const s = POSE_EVERY.s, T = (Math.floor(t / s - turn + 1e-6) + 1 + turn) * s
    return T - t < s * 0.2 ? T + s : T
  }

  /** He has a pose at or past `t`, so he need not be posed: he is drawn where he is at `t`. */
  covers(who: object, t: number): boolean {
    const m = this.men.get(who)
    if (!m || m.at < t - 1e-6 || m.before > t || m.at === m.before) return false
    this.draw(m, t)
    return true
  }

  /** He is posed now: his last real pose back on his bones. Returns the play clock it was for, or null when he was at the clock like anybody. */
  wake(who: object): number | null {
    const m = this.men.get(who)
    if (!m?.between) return null
    m.parts.forEach((o, i) => put(o, m.now, i * 7))
    m.parts[0]!.updateMatrixWorld(true)
    m.between = false
    return m.at
  }

  /** His finished pose, for the play clock `at`; the clock itself stands at `t`. */
  posed(who: object, root: THREE.Object3D, bones: Record<string, THREE.Object3D>, at: number, t: number): void {
    let m = this.men.get(who)
    if (!m) {
      const parts = [root, ...Object.values(bones)]
      this.men.set(who, (m = { parts, now: new Float64Array(parts.length * 7), was: new Float64Array(parts.length * 7), at, before: at, between: false }))
    }
    const old = m.was
    m.was = m.now
    m.now = old
    m.before = m.at
    m.at = at
    const a = m.now
    for (let i = 0; i < m.parts.length; i++) { const o = m.parts[i]!, p = o.position, q = o.quaternion, k = i * 7; a[k] = p.x; a[k + 1] = p.y; a[k + 2] = p.z; a[k + 3] = q.x; a[k + 4] = q.y; a[k + 5] = q.z; a[k + 6] = q.w }
    if (at > t + 1e-6) this.draw(m, t)
  }

  /** He was posed on the picture before, or has been drawn since: his last pose is one to go on from. */
  has(who: object): boolean { return this.men.has(who) }

  /** What he was doing says nothing about what comes now (a seek, another man in this body, a pose nobody kept). */
  drop(who: object): void { this.men.delete(who) }

  private draw(m: Man, t: number): void {
    const a = m.was, b = m.now, jump = Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!) > JUMP_FT
    const f = jump || m.at <= m.before ? 1 : Math.min(1, Math.max(0, (t - m.before) / (m.at - m.before)))
    for (let i = 0; i < m.parts.length; i++) mix(m.parts[i]!, a, b, i * 7, f)
    m.parts[0]!.updateMatrixWorld(true)
    m.between = true
  }
}

function put(o: THREE.Object3D, a: Float64Array, k: number): void {
  o.position.set(a[k]!, a[k + 1]!, a[k + 2]!)
  o.quaternion.set(a[k + 3]!, a[k + 4]!, a[k + 5]!, a[k + 6]!)
}

function mix(o: THREE.Object3D, a: Float64Array, b: Float64Array, k: number, f: number): void {
  if (f >= 1) { put(o, b, k); return }
  o.position.set(a[k]! + (b[k]! - a[k]!) * f, a[k + 1]! + (b[k + 1]! - a[k + 1]!) * f, a[k + 2]! + (b[k + 2]! - a[k + 2]!) * f)
  // (straight across and back to length: over so small a turn the same as slerp, and cheaper)
  const s = a[k + 3]! * b[k + 3]! + a[k + 4]! * b[k + 4]! + a[k + 5]! * b[k + 5]! + a[k + 6]! * b[k + 6]! < 0 ? -f : f, g = 1 - f
  o.quaternion.set(a[k + 3]! * g + b[k + 3]! * s, a[k + 4]! * g + b[k + 4]! * s, a[k + 5]! * g + b[k + 5]! * s, a[k + 6]! * g + b[k + 6]! * s).normalize()
}

/** The switch itself: on while the picture runs below the screen's rate, off when it holds it (or 120 a second). */
export class HalfRateSwitch {
  mode: 'auto' | 'on' | 'off' = 'auto'
  private on = false
  private avg = 0
  private screen = 1 / 30
  private calm = 0

  /** `gap`: seconds between this picture and the last. */
  step(gap: number): boolean {
    if (this.mode !== 'auto') return this.mode === 'on'
    if (gap <= 0.002 || gap > 0.25) return this.on
    this.avg = this.avg === 0 ? gap : this.avg + (gap - this.avg) * Math.min(1, gap / 0.5)
    // (the shortest gap seen is the screen's; it is forgotten slowly, the window may move to another screen)
    this.screen = Math.min(gap, this.screen + (1 / 30 - this.screen) * gap * 0.01)
    const goal = Math.max(this.screen, 1 / 120)
    if (this.avg > goal * 1.15) { this.on = true; this.calm = 0 }
    else if (this.on && this.avg < goal * 1.05 && (this.calm += gap) > 5) { this.on = false; this.calm = 0 }
    return this.on
  }
}
