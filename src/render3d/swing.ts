/**
 * The new skater's sweater moves with him (docs/SKATER-REWORK.md). Its skirt is a net of small weights hung round his waist
 * and each sleeve three more under the arm: they are left behind when he drives off, swing on past him when he stops, jump
 * when he is hit, are pressed to him on the side the wind comes from and flutter on the other, and pull at their neighbours,
 * so a swing runs round the hem as a wave. Each weight's way off its place goes into spare bone slots, and the vertex
 * shader bends the cloth and its light between them.
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { FollowSkeleton } from './follow'

export const SWING = {
  /** Weights round the waist, and rows of them below the last still one (rest heights, ft). */
  cols: 14, rows: 3, top: 4.4, step: 0.35,
  /** How fast each row swings by itself (per second), how soon it dies out (of critical), how hard neighbours pull (ft/s² per ft). */
  hz: [3.6, 2.6, 1.9], damp: 0.2, pull: 260,
  /** Furthest off his body, into it, along it and up, by row (ft). */
  out: [0.07, 0.15, 0.24], into: 0.03, along: [0.03, 0.07, 0.11], up: 0.09,
  /** The wind at 25 ft/s: how far it holds the hem back, and its flutter there (ft). */
  wind: 0.14, flutter: 0.035,
  /** Along a sleeve: where the weights hang (rest distance from the middle of him, ft), and how far each goes. */
  sleeve: [1.3, 1.7, 2.1], sleeveHz: 2.7, sleeveOut: [0.05, 0.1, 0.13],
}
const { cols: COLS, rows: ROWS } = SWING, SKIRT = COLS * ROWS, COUNT = SKIRT + 6
/** vec4s: the skirt row by row from the front round his left, then the left sleeve's three and the right's. */
export const SWING_SLOTS = Math.ceil(COUNT / 4) * 4

interface Hung { p: number[]; n: number[]; w: Array<[number, number]> }
const nets = new WeakMap<object, Hung[]>()

/** Where each weight hangs on the body at rest, and which bones carry that spot. */
export function netOf(geo: THREE.BufferGeometry): Hung[] {
  const P = geo.getAttribute('position'), known = nets.get(P)
  if (known) return known
  const I = geo.getAttribute('skinIndex'), W = geo.getAttribute('skinWeight'), own = geo.getAttribute('uv2'), cloth = geo.groups.find((g) => g.materialIndex === 0)!
  const spots: Array<{ y?: number; a?: number; x?: number }> = []
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) spots.push({ y: SWING.top - (r + 1) * SWING.step, a: (c / COLS) * 2 * Math.PI })
  for (const s of [1, -1]) for (const x of SWING.sleeve) spots.push({ x: x * s })
  const net = spots.map((s) => {
    const sum = new Map<number, number>(), p = [0, 0, 0]
    let all = 0
    for (let i = cloth.start; i < cloth.start + cloth.count; i++) {
      if (own && own.getX(i) >= 0.6665) continue
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i)
      let k: number
      if (s.x !== undefined) k = Math.abs(x - s.x) < 0.12 && y > 4.3 ? 1 : 0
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

const soft = (x: number, most: number): number => most * Math.tanh(x / most)
const T = new THREE.Vector3(), N = new THREE.Vector3(), U = new THREE.Vector3(), A = new THREE.Vector3(), O = new THREE.Vector3(), I = new THREE.Matrix4()

export class Swing {
  private readonly net: Hung[]
  private readonly was = new Float64Array(COUNT * 3)
  private readonly vel = new Float64Array(COUNT * 3)
  private readonly off = new Float64Array(COUNT * 3)
  private readonly rate = new Float64Array(COUNT * 3)
  private readonly pull = new Float64Array(COUNT * 3)
  private fresh = 2
  private t = Math.random() * 100

  private constructor(readonly rig: AthleteRig, private readonly bones: FollowSkeleton) { this.net = netOf(rig.mesh.geometry) }

  /** Null when he is not the new skater. */
  static fit(rig: AthleteRig): Swing | null {
    return rig.mesh.skeleton instanceof FollowSkeleton && rig.mesh.skeleton.follow.hung ? new Swing(rig, rig.mesh.skeleton) : null
  }

  /** Hang still. */
  still(): void { this.fresh = 2; this.bones.swing.fill(0); this.bones.swung() }

  /** After the body's pose for this frame is final. `dt` 0 = the picture is held. */
  step(dt: number): void {
    if (!this.rig.visible) { this.fresh = 2; return }
    if (dt <= 0) return
    this.rig.root.updateMatrixWorld(true)
    this.bones.update()
    this.t += dt
    const M = this.bones.boneMatrices!, { net, was, vel, off, rate, pull } = this
    let cut = false
    const at = new Float64Array(COUNT * 3)
    for (let i = 0; i < COUNT; i++) {
      const { p, w } = net[i]!
      for (const [b, v] of w) for (let k = 0; k < 3; k++) at[i * 3 + k]! += v * (M[b * 16 + k]! * p[0]! + M[b * 16 + 4 + k]! * p[1]! + M[b * 16 + 8 + k]! * p[2]! + M[b * 16 + 12 + k]!)
    }
    for (let k = 0; k < 3; k++) cut ||= Math.abs(at[k]! - was[k]!) / dt > 70
    if (cut) this.fresh = 2
    // (a cut, a jump in time or his first frames: the cloth hangs still and starts again)
    const start = this.fresh > 0
    if (start) this.fresh--
    const n = Math.max(1, Math.ceil(dt * 120)), s = dt / n
    for (let i = 0; i < COUNT; i++) for (let k = 0; k < 3; k++) {
      const j = i * 3 + k, v = (at[j]! - was[j]!) / dt
      pull[j] = start ? 0 : -Math.max(-130, Math.min(130, (v - vel[j]!) / dt))
      vel[j] = start && cut ? 0 : v
      was[j] = at[j]!
      if (start) off[j] = rate[j] = 0
    }
    if (start) { this.bones.swing.fill(0); this.bones.swung(); return }
    const speed = Math.min(1.4, Math.hypot(vel[0]!, vel[1]!, vel[2]!) / 25)
    for (let q = 0; q < n; q++) for (let i = 0; i < COUNT; i++) {
      const row = Math.floor(i / COLS), skirt = i < SKIRT, w = 2 * Math.PI * (skirt ? SWING.hz[row]! : SWING.sleeveHz), back = skirt ? SWING.wind * ((row + 1) / ROWS) : SWING.sleeveOut[(i - SKIRT) % 3]!
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k, o = off[j]!
        let f = pull[j]! - w * w * o - 2 * SWING.damp * w * rate[j]! - w * w * back * speed * (vel[j]! / 25)
        if (skirt) {
          const c = i % COLS, ring = row * COLS
          f += SWING.pull * ((off[(ring + ((c + 1) % COLS)) * 3 + k]! + off[(ring + ((c + COLS - 1) % COLS)) * 3 + k]!) / 2 - o)
          if (row) f += SWING.pull * 0.35 * (off[j - COLS * 3]! * 1.5 - o)
        }
        rate[j]! += f * s
      }
      for (let k = 0; k < 3; k++) off[i * 3 + k]! += rate[i * 3 + k]! * s
    }
    // onto his body's own directions: free to swing off it, not into it, and kept in the mesh's own space
    I.copy(this.rig.mesh.matrixWorld).invert()
    const out = this.bones.swing, spine = net[0]!.w[0]![0] * 16
    U.set(M[spine + 4]!, M[spine + 5]!, M[spine + 6]!).normalize()
    for (let i = 0; i < COUNT; i++) {
      O.fromArray(off, i * 3)
      if (i < SKIRT) {
        const row = Math.floor(i / COLS), c = i % COLS, b = net[i]!.w[0]![0] * 16, [nx, , nz] = net[i]!.n as [number, number, number]
        N.set(M[b]! * nx + M[b + 8]! * nz, M[b + 1]! * nx + M[b + 9]! * nz, M[b + 2]! * nx + M[b + 10]! * nz).normalize()
        T.crossVectors(U, N).normalize()
        const lee = Math.max(0, -(N.x * vel[i * 3]! + N.z * vel[i * 3 + 2]!) / 25), flap = SWING.flutter * ((row + 1) / ROWS) * Math.min(1.2, lee * lee * 1.6 + 0.25 * speed * speed) * (Math.sin(this.t * 31 + c * 1.7 - row * 0.9) + 0.6 * Math.sin(this.t * 47 - c * 2.6))
        const o = O.dot(N) + flap, l = soft(O.dot(T), SWING.along[row]!), h = O.dot(U)
        A.copy(N).multiplyScalar(o > 0 ? soft(o, SWING.out[row]!) : soft(o, SWING.into)).addScaledVector(T, l).addScaledVector(U, soft(h + Math.max(0, o) * 0.25, SWING.up) * ((row + 1) / ROWS))
      } else { const most = SWING.sleeveOut[(i - SKIRT) % 3]!, long = O.length(); A.copy(O).multiplyScalar(long > 1e-6 ? soft(long, most) / long : 0) }
      // (a turned copy, never a scaled one: his root is as big as he is)
      A.applyMatrix4(I).sub(O.setFromMatrixPosition(I)).toArray(out, i * 4)
    }
    this.bones.swung()
  }
}

/** The vertex shader, after skinning and in the mesh's own space. `slot` = his first spare vec4, `up` = the vec4 that holds the way up his trunk. */
export function swingGlsl(slot: number, up: number): string {
  const f = (x: number): string => x.toFixed(4)
  return `
vec4 swingAt(highp sampler2D bones, int i) { int size = textureSize(bones, 0).x; return texelFetch(bones, ivec2(i % size, i / size), 0); }
/** How far the cloth at rest point \`r\` is off its place; \`n\` turns with it. */
vec3 swingCloth(highp sampler2D bones, vec3 r, inout vec3 n) {
  float side = abs(r.x);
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
