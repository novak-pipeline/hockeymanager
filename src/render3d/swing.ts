/**
 * The new skater's sweater moves with him (docs/SKATER-REWORK.md). Its skirt is a net of small weights hung round his waist
 * and each sleeve three more under the arm: they are left behind when he drives off, swing on past him when he stops, jump
 * when he is hit, are pressed to him on the side the wind comes from and flutter on the other, and pull at their neighbours,
 * so a swing runs round the hem as a wave. Each sock has one, behind the shin. Each weight's way off its place goes into
 * spare bone slots, and the vertex shader bends the cloth and its light between them.
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { FollowSkeleton } from './follow'

export const SWING = {
  /** Weights round the waist, and rows of them below the last still one (rest heights, ft). */
  cols: 14, rows: 3, top: 4.4, step: 0.35,
  /** How fast each row swings by itself (per second), how soon it dies out (of critical), how hard neighbours pull (ft/s² per ft). */
  hz: [3.6, 2.6, 1.9], damp: 0.34, pull: 260,
  /** How hard his body jerks the cloth at most (ft/s²), and how quickly it takes a jerk up (s): unfiltered, every stride threw it to its limit and it stood there stiff. */
  jerk: 38, ease: 0.05,
  /** Furthest off his body, into it, along it and up, by row (ft). */
  out: [0.07, 0.15, 0.24], into: 0.03, along: [0.03, 0.07, 0.11], up: 0.09,
  /** The wind at 25 ft/s: how far it holds the hem back, and its flutter there (ft). */
  wind: 0.14, flutter: 0.035,
  /** Along a sleeve: where the weights hang (rest distance from the middle of him, ft), and how far each goes. */
  /** How far the skirt hangs down by its own weight from where his body would carry it (0 to 1), how far that may take it (ft), and how thick what lies on the pants is. */
  hang: 0.75, fall: 0.5, clear: 0.07,
  sleeve: [1.3, 1.7, 2.1], sleeveHz: 2.7, sleeveOut: [0.05, 0.1, 0.13],
  /** A sock is loose behind and beside the shin pad (rest height of its weight; how far it goes, ft; its shiver at 25 ft/s). */
  sock: 1.25, sockHz: 4.2, sockOut: 0.07, sockFlutter: 0.018,
}
const { cols: COLS, rows: ROWS } = SWING, SKIRT = COLS * ROWS, SOCKS = SKIRT + 6, COUNT = SOCKS + 2, ALL = COUNT + COLS
/** vec4s: the skirt row by row from the front round his left, then the left sleeve's three and the right's, then the left sock and the right. */
export const SWING_SLOTS = Math.ceil(COUNT / 4) * 4

interface Patch { p: number[]; n: number[]; w: Array<[number, number]> }
/** His pants under the skirt, by column: what a hem that hangs comes to lie on. */
const seats = new WeakMap<object, Patch[][]>()
/** Heights the pants are felt at (rest, ft). */
const FELT = [3.42, 3.2, 2.95, 2.7, 2.45]

interface Hung { p: number[]; n: number[]; w: Array<[number, number]> }
const nets = new WeakMap<object, Hung[]>()

/** Where each weight hangs on the body at rest, and which bones carry that spot. */
export function netOf(geo: THREE.BufferGeometry): Hung[] {
  const P = geo.getAttribute('position'), known = nets.get(P)
  if (known) return known
  const I = geo.getAttribute('skinIndex'), W = geo.getAttribute('skinWeight'), own = geo.getAttribute('uv2'), cloth = geo.groups.find((g) => g.materialIndex === 0)!
  const spots: Array<{ y?: number; a?: number; x?: number; sock?: number }> = []
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) spots.push({ y: SWING.top - (r + 1) * SWING.step, a: (c / COLS) * 2 * Math.PI })
  for (const s of [1, -1]) for (const x of SWING.sleeve) spots.push({ x: x * s })
  for (const s of [1, -1]) spots.push({ sock: s })
  for (let c = 0; c < COLS; c++) spots.push({ y: SWING.top, a: (c / COLS) * 2 * Math.PI }) // (the still row the skirt hangs from)
  const net = spots.map((s) => {
    const sum = new Map<number, number>(), p = [0, 0, 0]
    let all = 0
    for (let i = cloth.start; i < cloth.start + cloth.count; i++) {
      if (own && own.getX(i) >= 0.6665 !== (s.sock !== undefined)) continue
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i)
      let k: number
      if (s.sock !== undefined) k = Math.abs(y - SWING.sock) < 0.2 && x * s.sock > 0 ? 1 : 0
      else if (s.x !== undefined) k = Math.abs(x - s.x) < 0.12 && y > 4.3 ? 1 : 0
      else {
        if (y > 4.6 || Math.abs(x) > 1) continue
        const turn = Math.atan2(x, z + 0) - s.a!, d = Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.65
        k = Math.exp(-(d * d + (y - s.y!) ** 2) / 0.02)
      }
      if (k < 1e-3) continue
      all += k
      p[0]! += x * k; p[1]! += y * k; p[2]! += z * k
      for (let c = 0; c < 4; c++) sum.set(I.getComponent(i, c), (sum.get(I.getComponent(i, c)) ?? 0) + W.getComponent(i, c) * k)
    }
    const w = [...sum].map(([b, v]) => [b, v / (all || 1)] as [number, number]).sort((a, b) => b[1] - a[1]).slice(0, 4), long = w.reduce((a, q) => a + q[1], 0) || 1
    return { p: p.map((v) => v / (all || 1)), n: s.a === undefined ? [0, 0, 0] : [Math.sin(s.a), 0, Math.cos(s.a)], w: w.map(([b, v]) => [b, v / long] as [number, number]) }
  })
  nets.set(P, net)
  return net
}

/** Half of what sleeves.py draws in the top of his pants (its TUCK): with none his seat came through, with all of it the hem stood out. */
const TUCK = 0.15

/** The bones that carry the cloth round a spot, and where it lies. */
export function seatOf(geo: THREE.BufferGeometry): Patch[][] {
  const P = geo.getAttribute('position'), known = seats.get(P)
  if (known) return known
  const I = geo.getAttribute('skinIndex'), W = geo.getAttribute('skinWeight'), own = geo.getAttribute('uv2'), cloth = geo.groups.find((g) => g.materialIndex === 0)!
  const seat = Array.from({ length: COLS }, (_, c) => FELT.flatMap((y0) => {
    const a = (c / COLS) * 2 * Math.PI, sum = new Map<number, number>(), p = [0, 0, 0]
    let all = 0
    if (own) for (let i = cloth.start; i < cloth.start + cloth.count; i++) {
      if (own.getX(i) < 0.6665) continue
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), turn = Math.atan2(x, z) - a, d = Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.6
      // (the outside of a leg, not where it faces the other)
      const k = Math.hypot(x, z) < 0.3 ? 0 : Math.exp(-(d * d + (y - y0) ** 2) / 0.02)
      if (k < 1e-3) continue
      all += k
      p[0]! += x * k; p[1]! += y * k; p[2]! += z * k
      for (let q = 0; q < 4; q++) sum.set(I.getComponent(i, q), (sum.get(I.getComponent(i, q)) ?? 0) + W.getComponent(i, q) * k)
    }
    if (all < 0.01) return []
    const w = [...sum].sort((m, n) => n[1] - m[1]).slice(0, 3), long = w.reduce((m, q) => m + q[1], 0)
    // (the top of his pants is drawn in under the sweater, sleeves.py TUCK: the cloth lies near where his seat really is)
    const s = Math.min(1, Math.max(0, (p[1]! / all - 2.8) / 0.4)), out = 1 / (1 - TUCK * s * s * (3 - 2 * s))
    p[0]! *= out; p[2] = (0.03 + (p[2]! / all - 0.03) * out) * all
    return [{ p: p.map((v) => v / all), n: [Math.sin(a), 0, Math.cos(a)], w: w.map(([b, v]) => [b, v / long] as [number, number]) }]
  }))
  seats.set(P, seat)
  return seat
}

/** Points and the bones that carry each (four at most), in one flat list: 3 + 3 + 4 x (the bone's place in the matrices, its share). */
const FLAT = 14
const flats = new WeakMap<object, Float64Array>()
const flatOf = (list: Array<{ p: number[]; n: number[]; w: Array<[number, number]> }>): Float64Array => {
  let out = flats.get(list)
  if (!out) {
    flats.set(list, (out = new Float64Array(list.length * FLAT)))
    list.forEach((h, i) => { out!.set(h.p, i * FLAT); out!.set(h.n, i * FLAT + 3); h.w.forEach(([b, v], k) => { out![i * FLAT + 6 + k * 2] = b * 16; out![i * FLAT + 7 + k * 2] = v }) })
  }
  return out
}
const ring = new Float64Array(COLS)
/** The pants patches of one column where they are now: place and direction, six numbers each. */
let live = new Float64Array(6 * 64)
/** Every number in it is one. */
const sound = (a: Float32Array | Float64Array): boolean => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * 0; return s === 0 }
const soft = (x: number, most: number): number => most * Math.tanh(x / most)
const T = new THREE.Vector3(), N = new THREE.Vector3(), U = new THREE.Vector3(), A = new THREE.Vector3(), O = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3(), F = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0), I = new THREE.Matrix4()

export class Swing {
  private readonly net: Hung[]
  private readonly seat: Patch[][]
  private readonly netFlat: Float64Array
  private readonly seatFlat: Float64Array[]
  private readonly fall = new Float64Array(SKIRT * 3)
  private readonly was = new Float64Array(COUNT * 3)
  private readonly vel = new Float64Array(COUNT * 3)
  private readonly off = new Float64Array(COUNT * 3)
  private readonly rate = new Float64Array(COUNT * 3)
  private readonly pull = new Float64Array(COUNT * 3)
  private readonly at = new Float64Array(ALL * 3)
  private fresh = 2
  private t = Math.random() * 100
  /** How often an invalid number came in: his cloth hung still and started again. Anything but 0 is a fault in his pose. */
  broken = 0

  private constructor(readonly rig: AthleteRig, private readonly bones: FollowSkeleton) { this.goal = new Float32Array(bones.swing.length); this.net = netOf(rig.mesh.geometry); this.seat = seatOf(rig.mesh.geometry); this.netFlat = flatOf(this.net); this.seatFlat = this.seat.map(flatOf); if (rig.goalie) snugCuffs(rig, 0.7) } // (his go inside his blocker and catcher)

  /** Null when he is not the new skater. */
  static fit(rig: AthleteRig): Swing | null {
    return rig.mesh.skeleton instanceof FollowSkeleton && rig.mesh.skeleton.follow.hung ? new Swing(rig, rig.mesh.skeleton) : null
  }

  /** Nobody sees him: nothing is worked out, and when he is back his cloth starts from hanging still. */
  away(): void { this.fresh = 2; this.owed = 0; this.bones.forget() }
  /** Hang still. */
  still(): void { this.fresh = 2; this.rest(); this.bones.forget(); this.bones.swung() }
  /**
   * One invalid number (a broken pose, a time that is none) would stay in the weights for good, and spread to their neighbours: the
   * cloth it reaches is not drawn any more. Everything is forgotten, and he hangs from his pose as in his first frames.
   */
  private mend(): void {
    this.broken++
    for (const a of [this.was, this.vel, this.off, this.rate, this.pull, this.fall]) a.fill(0)
    this.owed = 0
    if (!Number.isFinite(this.t)) this.t = 0
    this.still()
  }
  private rest(): void { const s = this.bones.swing; for (let i = 0; i < s.length; i++) if (i % 4 < 3) s[i] = this.goal[i] = 0; this.left = 0 }
  /**
   * Where his cloth is on its way to. Far off it is worked out only every second or fourth picture, and it stood still in between and
   * then jumped, his hem by a third of a foot; a long lens shows that. Now it glides there over as many pictures as the last turn took.
   */
  private readonly goal: Float32Array
  private left = 0
  private since = 0
  private glide(): void {
    if (this.left < 1) return
    const s = this.bones.swing, by = 1 / this.left--
    for (let i = 0; i < COUNT * 4; i++) if (i % 4 < 3) s[i]! += (this.goal[i]! - s[i]!) * by
    this.bones.swung()
  }

  /** How far a weight is off where it hangs. */
  private loose(i: number, k: number): number { return this.off[i * 3 + k]! - this.fall[i * 3 + k]! }

  /**
   * Where the skirt hangs by its own weight. Bent over his skates, his back carries a stiff skirt out behind him like a
   * tail: each column hangs down from the still row instead, link by link, until it lies on his seat or his thighs.
   */
  private hang(M: Float32Array, at: Float64Array): void {
    for (let c = 0; c < COLS; c++) {
      const pants = this.seat[c]!
      if (live.length < pants.length * 6) live = new Float64Array(pants.length * 6)
      const L = this.seatFlat[c]!
      for (let q = 0; q < pants.length; q++) {
        const s = q * FLAT, px = L[s]!, py = L[s + 1]!, pz = L[s + 2]!, qx = L[s + 3]!, qz = L[s + 5]!
        let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0
        for (let k = s + 6; k < s + FLAT; k += 2) {
          const o = L[k]!, v = L[k + 1]!
          if (v === 0) break
          x += v * (M[o]! * px + M[o + 4]! * py + M[o + 8]! * pz + M[o + 12]!); y += v * (M[o + 1]! * px + M[o + 5]! * py + M[o + 9]! * pz + M[o + 13]!); z += v * (M[o + 2]! * px + M[o + 6]! * py + M[o + 10]! * pz + M[o + 14]!)
          nx += v * (M[o]! * qx + M[o + 8]! * qz); ny += v * (M[o + 1]! * qx + M[o + 9]! * qz); nz += v * (M[o + 2]! * qx + M[o + 10]! * qz)
        }
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1, to = q * 6
        live[to] = x; live[to + 1] = y; live[to + 2] = z; live[to + 3] = nx / l; live[to + 4] = ny / l; live[to + 5] = nz / l
      }
      A.fromArray(at, (COUNT + c) * 3)
      B.copy(A)
      for (let r = 0; r < ROWS; r++) {
        const j = (r * COLS + c) * 3
        N.fromArray(at, j)
        const long = N.distanceTo(B)
        T.subVectors(N, B).normalize()
        B.copy(N)
        T.lerp(DOWN, SWING.hang).normalize()
        O.copy(A).addScaledVector(T, long)
        let share = 1
        for (let q = 0; q < pants.length * 6; q += 6) {
          const x = live[q]!, y = live[q + 1]!, z = live[q + 2]!, nx = live[q + 3]!, ny = live[q + 4]!, nz = live[q + 5]!
          // where his body carries it, it lies outside his pants: on its way down from there it stops at them
          const from = (N.x - x) * nx + (N.y - y) * ny + (N.z - z) * nz - SWING.clear, to = (O.x - x) * nx + (O.y - y) * ny + (O.z - z) * nz - SWING.clear
          // (behind a patch already where his body has it: that one faces another way, and has no say)
          if (to >= 0 || to >= from || from < -SWING.clear - 0.04) continue
          const stop = Math.max(0, from) / (Math.max(0, from) - to)
          // (a patch speaks only for the cloth that comes down on it)
          const wide = P.copy(N).lerp(O, stop).distanceTo(F.set(x, y, z)), near = 1 - Math.min(1, Math.max(0, (wide - 0.35) / 0.3))
          share = Math.min(share, 1 - near * (1 - stop))
        }
        O.lerpVectors(N, O, share)
        A.copy(O)
        P.subVectors(O, N)
        const far = P.length()
        if (far > 1e-6) P.multiplyScalar(soft(far, SWING.fall) / far)
        P.toArray(this.fall, j)
      }
    }
    // no column hangs all by itself
    const f = this.fall
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < 3; k++) {
      for (let c = 0; c < COLS; c++) ring[c] = f[(r * COLS + c) * 3 + k]!
      for (let c = 0; c < COLS; c++) f[(r * COLS + c) * 3 + k] = ring[c]! * 0.5 + (ring[(c + 1) % COLS]! + ring[(c + COLS - 1) % COLS]!) * 0.25
    }
  }

  private owed = 0
  /** After the body's pose for this frame is final. `dt` 0 = the picture is held; `later` = far off, and not his turn. */
  step(dt: number, later = false): void {
    if (!this.rig.visible) return this.away()
    if (!Number.isFinite(dt)) { this.mend(); return }
    if (dt <= 0) return
    // (his sleeves go on in every picture, his swing only when it is his turn: they went over in stairs)
    if (this.fresh) this.bones.forget()
    this.bones.pass(dt)
    this.since++
    if (later && !this.fresh) { this.owed += dt; this.glide(); return }
    dt += this.owed
    this.owed = 0
    this.left = this.since
    this.since = 0
    this.rig.root.updateMatrixWorld(true)
    this.bones.update()
    this.t += dt
    const M = this.bones.boneMatrices!, { net, was, vel, off, rate, pull } = this
    let cut = false
    const at = this.at.fill(0), H = this.netFlat
    for (let i = 0; i < ALL; i++) {
      const s = i * FLAT, px = H[s]!, py = H[s + 1]!, pz = H[s + 2]!, j = i * 3
      for (let q = s + 6; q < s + FLAT; q += 2) {
        const o = H[q]!, v = H[q + 1]!
        if (v === 0) break
        at[j]! += v * (M[o]! * px + M[o + 4]! * py + M[o + 8]! * pz + M[o + 12]!); at[j + 1]! += v * (M[o + 1]! * px + M[o + 5]! * py + M[o + 9]! * pz + M[o + 13]!); at[j + 2]! += v * (M[o + 2]! * px + M[o + 6]! * py + M[o + 10]! * pz + M[o + 14]!)
      }
    }
    if (!sound(at)) { this.mend(); return }
    for (let k = 0; k < 3; k++) cut ||= Math.abs(at[k]! - was[k]!) / dt > 70
    if (cut) { this.fresh = 2; this.bones.forget() }
    // (a cut, a jump in time or his first frames: the cloth hangs still and starts again)
    const start = this.fresh > 0, take = 1 - Math.exp(-dt / SWING.ease)
    if (start) this.fresh--
    const n = Math.max(1, Math.ceil(dt * 75)), s = dt / n
    for (let i = 0; i < COUNT; i++) for (let k = 0; k < 3; k++) {
      const j = i * 3 + k, v = (at[j]! - was[j]!) / dt
      pull[j] = start ? 0 : pull[j]! + (soft((vel[j]! - v) / dt, SWING.jerk) - pull[j]!) * take
      vel[j] = start && cut ? 0 : v
      was[j] = at[j]!
      if (start) off[j] = rate[j] = 0
    }
    this.hang(M, at)
    // (he starts hanging, not falling)
    if (start) for (let j = 0; j < SKIRT * 3; j++) off[j] = this.fall[j]!
    const speed = Math.min(1.4, Math.hypot(vel[0]!, vel[1]!, vel[2]!) / 25)
    if (!start) for (let q = 0; q < n; q++) for (let i = 0; i < COUNT; i++) {
      const row = Math.floor(i / COLS), skirt = i < SKIRT, w = 2 * Math.PI * (skirt ? SWING.hz[row]! : i < SOCKS ? SWING.sleeveHz : SWING.sockHz), back = skirt ? SWING.wind * ((row + 1) / ROWS) : i < SOCKS ? SWING.sleeveOut[(i - SKIRT) % 3]! : SWING.sockOut
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k, o = off[j]! - (skirt ? this.fall[j]! : 0)
        let f = pull[j]! - w * w * o - 2 * SWING.damp * w * rate[j]! - w * w * back * speed * (vel[j]! / 25)
        if (skirt) {
          const c = i % COLS, ring = row * COLS
          f += SWING.pull * ((this.loose(ring + ((c + 1) % COLS), k) + this.loose(ring + ((c + COLS - 1) % COLS), k)) / 2 - o)
          if (row) f += SWING.pull * 0.35 * (this.loose(i - COLS, k) * 1.5 - o)
        }
        rate[j]! += f * s
      }
      for (let k = 0; k < 3; k++) off[i * 3 + k]! += rate[i * 3 + k]! * s
    }
    // onto his body's own directions: free to swing off it, not into it, and kept in the mesh's own space
    I.copy(this.rig.mesh.matrixWorld).invert()
    const out = this.goal, spine = net[0]!.w[0]![0] * 16
    U.set(M[spine + 4]!, M[spine + 5]!, M[spine + 6]!).normalize()
    for (let i = 0; i < COUNT; i++) {
      O.fromArray(off, i * 3)
      if (i < SKIRT) {
        F.fromArray(this.fall, i * 3); O.sub(F)
        const row = Math.floor(i / COLS), c = i % COLS, b = net[i]!.w[0]![0] * 16, [nx, , nz] = net[i]!.n as [number, number, number]
        N.set(M[b]! * nx + M[b + 8]! * nz, M[b + 1]! * nx + M[b + 9]! * nz, M[b + 2]! * nx + M[b + 10]! * nz).normalize()
        T.crossVectors(U, N).normalize()
        const lee = Math.max(0, -(N.x * vel[i * 3]! + N.z * vel[i * 3 + 2]!) / 25), flap = SWING.flutter * ((row + 1) / ROWS) * Math.min(1.2, lee * lee * 1.6 + 0.25 * speed * speed) * (Math.sin(this.t * 31 + c * 1.7 - row * 0.9) + 0.6 * Math.sin(this.t * 47 - c * 2.6))
        const o = O.dot(N) + flap, l = soft(O.dot(T), SWING.along[row]!), h = O.dot(U)
        A.copy(N).multiplyScalar(o > 0 ? soft(o, SWING.out[row]!) : soft(o, SWING.into)).addScaledVector(T, l).addScaledVector(U, soft(h + Math.max(0, o) * 0.25, SWING.up) * ((row + 1) / ROWS)).add(F)
      } else {
        const sock = i >= SOCKS, most = sock ? SWING.sockOut : SWING.sleeveOut[(i - SKIRT) % 3]!
        if (sock) { const v = Math.hypot(vel[i * 3]!, vel[i * 3 + 2]!), by = (SWING.sockFlutter * Math.min(1.3, (v / 25) ** 2) * Math.sin(this.t * 43 + i * 2.4)) / Math.max(v, 1); O.x -= vel[i * 3 + 2]! * by; O.z += vel[i * 3]! * by }
        const long = O.length(); A.copy(O).multiplyScalar(long > 1e-6 ? soft(long, most) / long : 0)
      }
      // (a turned copy, never a scaled one: his root is as big as he is)
      A.applyMatrix4(I).sub(O.setFromMatrixPosition(I)).toArray(out, i * 4)
    }
    if (!sound(out) || !sound(off) || !sound(rate) || !sound(pull)) { this.mend(); return }
    if (start) this.left = 1
    this.glide()
  }
}

/** An official wears a knit cuff: his sleeve narrows to the wrist (sleeves.ts). */
export function snugCuffs(rig: AthleteRig, by = 1): void { if (rig.mesh.skeleton instanceof FollowSkeleton) rig.mesh.skeleton.swing[3] = by }

/** The vertex shader, after skinning and in the mesh's own space. `slot` = his first spare vec4, `up` = the vec4 that holds the way up his trunk. */
export function swingGlsl(slot: number, up: number): string {
  const f = (x: number): string => x.toFixed(4)
  return `
vec4 swingAt(highp sampler2D bones, int i) { int size = textureSize(bones, 0).x; return texelFetch(bones, ivec2(i % size, i / size), 0); }
/** How far the cloth at rest point \`r\` is off its place; \`n\` turns with it. */
vec3 swingCloth(highp sampler2D bones, vec3 r, inout vec3 n) {
  float side = abs(r.x);
  if (r.y < 1.9) {
    vec3 d = swingAt(bones, r.x > 0.0 ? ${slot + SOCKS} : ${slot + SOCKS + 1}).xyz;
    // (tight on the front of the pad and at both ends)
    float loose = smoothstep(0.7, 1.05, r.y) * (1.0 - smoothstep(1.5, 1.9, r.y)), to = dot(normalize(n), d) / max(length(d), 1e-4);
    return d * loose * mix(0.1, 1.0, smoothstep(-0.3, 0.8, to));
  }
  if (r.y > 4.3 && side > 1.0) {
    float x = clamp((side - ${f(SWING.sleeve[0]!)}) / ${f(SWING.sleeve[1]! - SWING.sleeve[0]!)}, -1.0, 2.0), g = clamp(floor(x), 0.0, 1.0);
    int first = ${slot + SKIRT} + (r.x > 0.0 ? 0 : 3) + int(g);
    vec3 d = mix(swingAt(bones, first).xyz, swingAt(bones, first + 1).xyz, clamp(x - g, 0.0, 1.0)) * smoothstep(-1.0, 0.0, x);
    // it swings off the arm on the side it goes to, and only comes to rest on the arm on the other
    float to = dot(normalize(n), d) / max(length(d), 1e-4);
    return d * mix(0.3, 1.0, smoothstep(-0.5, 0.7, to));
  }
  float v = (${f(SWING.top)} - r.y) / ${f(SWING.step)};
  if (v <= -0.5 || side > 1.0) return vec3(0.0);
  v = min(v, ${f(ROWS + 0.3)});
  float u = atan(r.x, r.z) * ${f(COLS / 2 / Math.PI)}, cu = floor(u + 0.5), cv = floor(v + 0.5), a = u - cu, b = v - cv;
  vec3 wu = vec3(0.5 * (0.5 - a) * (0.5 - a), 0.75 - a * a, 0.5 * (0.5 + a) * (0.5 + a)), du = vec3(a - 0.5, -2.0 * a, a + 0.5);
  vec3 wv = vec3(0.5 * (0.5 - b) * (0.5 - b), 0.75 - b * b, 0.5 * (0.5 + b) * (0.5 + b)), dv = vec3(b - 0.5, -2.0 * b, b + 0.5);
  vec3 d = vec3(0.0), along = vec3(0.0), down = vec3(0.0);
  for (int j = 0; j < 3; j++) {
    int row = int(cv) + j - 2; // (the row above the first is the still one)
    if (row < 0) continue;
    row = min(row, ${ROWS - 1});
    for (int i = 0; i < 3; i++) {
      int c = (int(cu) + i - 1 + ${COLS * 4}) % ${COLS};
      vec3 q = swingAt(bones, ${slot} + row * ${COLS} + c).xyz;
      d += q * wu[i] * wv[j]; along += q * du[i] * wv[j]; down += q * wu[i] * dv[j];
    }
  }
  vec3 m = normalize(n), t = normalize(cross(swingAt(bones, ${up}).xyz, m)), w = cross(m, t);
  n = normalize(m - t * dot(m, along) * ${f(COLS / 2 / Math.PI / 0.65)} + w * dot(m, down) * ${f(1 / SWING.step)});
  return d;
}`
}
