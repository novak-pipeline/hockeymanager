/**
 * Snow off the skates (WORK-QUEUE 1f): shaved up by a hard stop or a sharp turn and thrown the way the real one goes. A stop
 * throws it ahead of him, along the way he was travelling, for as long as he still has speed to lose; a turn throws a low fan to
 * the outside, off the edge that carries him. How much comes from the speed and how hard he stops or turns, nothing else.
 * Flakes fly on the game clock, so a paused picture holds them and slow motion slows them.
 */
export const SPRAY = {
  /** Most flakes in the air. */
  max: 900,
  /** A stop: braking weight it starts at, speed it needs and is full at (ft/s), flakes a second off each skate. */
  stop: { from: 0.25, slow: 5, full: 20, rate: 420 },
  /** A turn: sideways pull it starts and is full at (ft/s2; 32 = 1 g), speed it needs and is full at (ft/s), flakes a second. */
  turn: { from: 20, full: 44, slow: 11, fast: 24, rate: 170 },
  /** The powder: how solid, how big it starts and how much it opens (times a grain). */
  puff: { alpha: 0.42, from: 2.2, grow: 5 },
  /** Time in the air at most (s), how fast the air stops it (1/s), and how quickly the turn's pull is believed (s). */
  life: 0.55, drag: 2.6, turnTau: 0.07,
} as const

export interface Skater {
  /** World ft/s. */
  vx: number; vz: number
  /** 0..1: how much of him is in a hockey stop. */
  brake: number
  /** Each skate on the ice (null = lifted): where its blade is and the way it points (flat, unit). */
  skates: ReadonlyArray<{ x: number; z: number; fx: number; fz: number } | null>
}

const s01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
const frac = (n: number): number => n - Math.floor(n)

/** Sideways pull of the turn he is in (ft/s2, + = to his left): the velocity turning from (ux, uz) to (vx, vz) in dt. */
export function turnPull(ux: number, uz: number, vx: number, vz: number, dt: number): number {
  const u = Math.hypot(ux, uz), v = Math.hypot(vx, vz)
  if (dt <= 0 || u < 1 || v < 1) return 0
  return (v * Math.asin(Math.max(-1, Math.min(1, (uz * vx - ux * vz) / (u * v))))) / dt
}
/** 0..1: how hard a stop shaves the ice. */
export const stopForce = (brake: number, speed: number): number => s01((brake - SPRAY.stop.from) / (1 - SPRAY.stop.from)) * s01((speed - SPRAY.stop.slow) / (SPRAY.stop.full - SPRAY.stop.slow))
/** 0..1: how hard a turn does. */
export const turnForce = (pull: number, speed: number): number => s01((Math.abs(pull) - SPRAY.turn.from) / (SPRAY.turn.full - SPRAY.turn.from)) * s01((speed - SPRAY.turn.slow) / (SPRAY.turn.fast - SPRAY.turn.slow))

/** Every flake in the air: born where, when and how fast. */
export class IceSpray {
  private readonly f = new Float32Array(SPRAY.max * 8) // x y z  vx vy vz  born life
  private next = 0
  private n = 0
  private seed = 0
  private last = -1
  private readonly men = new WeakMap<object, { vx: number; vz: number; pull: number; owed: number }>()

  /** Start a frame at game time `now`; the time since the last one (0 on a pause, a cut or a jump). */
  frame(now: number): number {
    const dt = this.last < 0 ? 0 : now - this.last
    this.last = now
    if (dt >= 0 && dt < 0.2) return dt
    this.clear()
    return 0
  }

  clear(): void { this.n = 0; this.next = 0 }

  /** What one man shaves up this frame; `share` 0..1 scales how many flakes. */
  shave(who: object, m: Skater, now: number, dt: number, share: number): void {
    let st = this.men.get(who)
    if (!st || dt <= 0) { if (dt > 0 || !st) this.men.set(who, (st = { vx: m.vx, vz: m.vz, pull: 0, owed: 0 })); return }
    const pull = turnPull(st.vx, st.vz, m.vx, m.vz, dt)
    // (put somewhere else, not turned)
    const jump = Math.hypot(m.vx - st.vx, m.vz - st.vz) / dt > 200
    st.pull = jump ? 0 : st.pull + (pull - st.pull) * (1 - Math.exp(-dt / SPRAY.turnTau))
    st.vx = m.vx; st.vz = m.vz
    const v = Math.hypot(m.vx, m.vz)
    const stop = stopForce(m.brake, v), turn = turnForce(st.pull, v) * (1 - stop)
    if (stop + turn < 0.02) { st.owed = 0; return }
    const dx = m.vx / (v || 1), dz = m.vz / (v || 1)
    // his left of travel is (dz, -dx); a pull to the left throws it out to the right
    const side = st.pull > 0 ? -1 : 1
    const on = m.skates.filter((s) => s !== null)
    if (!on.length) return
    st.owed += (stop * SPRAY.stop.rate * on.length + turn * SPRAY.turn.rate) * dt * share
    while (st.owed >= 1) {
      st.owed--
      const i = this.seed++
      const a = frac(i * 0.618034), b = frac(i * 0.754878 + 0.31), c = frac(i * 0.569840 + 0.17), d = frac(i * 0.381966 + 0.53)
      const sk = on[i % on.length]!
      const along = (a - 0.5) * 0.95
      // a stop: ahead of him and fanned to both sides; a turn: outward and a little on with him
      const isStop = frac(i * 0.271) * (stop + turn) < stop
      const go = isStop ? v * (0.3 + 0.55 * b) : v * (0.25 + 0.3 * b)
      const out = isStop ? (c - 0.5) * (2 + v * 0.35) : side * (2.5 + 7 * c) * (0.5 + 0.5 * turn)
      const up = isStop ? (1.5 + 7.5 * d * d) * (0.35 + 0.65 * stop) : (0.6 + 3 * d * d) * (0.4 + 0.6 * turn)
      const back = dt * frac(i * 0.137)
      this.put(sk.x + sk.fx * along, 0.05, sk.z + sk.fz * along, dx * go + dz * out, up, dz * go - dx * out, now - back, SPRAY.life * (0.5 + 0.5 * a))
    }
  }

  private put(x: number, y: number, z: number, vx: number, vy: number, vz: number, born: number, life: number): void {
    this.f.set([x, y, z, vx, vy, vz, born, life], this.next * 8)
    this.next = (this.next + 1) % SPRAY.max
    this.n = Math.min(SPRAY.max, this.n + 1)
  }

  /** The flakes in the air at `now`, through `put(x, y, z, fade, size)`: grains, and every third a puff of powder that opens as it flies. Returns how many. */
  draw(now: number, put: (x: number, y: number, z: number, fade: number, size: number) => void): number {
    let count = 0
    for (let i = 0; i < this.n; i++) {
      const o = i * 8
      const t = now - this.f[o + 6]!, life = this.f[o + 7]!
      if (t < 0 || t > life) continue
      const k = (1 - Math.exp(-SPRAY.drag * t)) / SPRAY.drag
      // (down on the ice it lies there and is gone)
      const y = Math.max(0.03, this.f[o + 1]! + this.f[o + 4]! * t - 16.1 * t * t)
      const puff = i % 3 === 0
      const u = t / life
      put(this.f[o]! + this.f[o + 3]! * k, puff ? y + 0.06 : y, this.f[o + 2]! + this.f[o + 5]! * k,
        Math.min(1, t / 0.03) * (1 - u * u) * (puff ? SPRAY.puff.alpha : 1), puff ? SPRAY.puff.from + SPRAY.puff.grow * u : 0.75)
      count++
    }
    return count
  }
}
