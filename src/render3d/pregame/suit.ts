/**
 * A real suit for the man whose number goes up: jacket with lapels and pockets, shirt and tie, trousers, leather shoes. Made here
 * from rings round the bones every man has (athlete.ts, rest pose, ft) and hung on his own skeleton, so it moves as he does.
 * The bench's suit is a player's body painted dark (nobody sees it below the chest there); out on a carpet he needs his own.
 */
import * as THREE from 'three'
import { BONE_NAMES, type AthleteRig, type BoneName } from '../athlete'
import { own } from '../cup/man'
import { smiling } from '../cup/heads'
import type { Legs } from './numberNight'

/** From his ankle down to the ice side of the sole, back to the heel and out to the toe (ft). */
export const SHOE = { ankle: 0.33, heel: 0.29, toe: 0.69 } as const

type P3 = [number, number, number]
/** Four of its own under the jacket: the thigh that comes forward takes the front of that side with it, the one that goes back the back. */
const PANELS = ['front_L', 'front_R', 'back_L', 'back_R'] as const
type Weight = Array<[BoneName | (typeof PANELS)[number], number]>
interface Rest { hips: P3; spine: P3; chest: P3; upperarm: P3; forearm: P3; hand: P3; thigh: P3; shin: P3; foot: P3 }
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** A row of numbers at `y` in a table sorted by its first column. */
const along = (t: ReadonlyArray<readonly number[]>, y: number): number[] => {
  let i = 1
  while (i < t.length - 1 && t[i]![0]! < y) i++
  const a = t[i - 1]!, b = t[i]!, k = Math.min(1, Math.max(0, (y - a[0]!) / (b[0]! - a[0]!)))
  return a.slice(1).map((v, j) => lerp(v, b[j + 1]!, k))
}

/** The same with no corner in it: rows run into one another as cloth does. */
const flow = (t: ReadonlyArray<readonly number[]>, y: number): number[] => {
  let i = 1
  while (i < t.length - 1 && t[i]![0]! < y) i++
  const a = t[i - 1]!, b = t[i]!, z = t[i - 2] ?? a, e = t[i + 1] ?? b, h = b[0]! - a[0]!, k = Math.min(1, Math.max(0, (y - a[0]!) / h)), k2 = k * k, k3 = k2 * k
  return a.slice(1).map((v, j) => { const w = b[j + 1]!, m = ((w - z[j + 1]!) / (b[0]! - z[0]!)) * h, n = ((e[j + 1]! - v) / (e[0]! - a[0]!)) * h; return (2 * k3 - 3 * k2 + 1) * v + (k3 - 2 * k2 + k) * m + (3 * k2 - 2 * k3) * w + (k3 - k2) * n })
}

/** The jacket by height above its hips: half its width, its front, its back, how square. */
const JACKET = [
  [-0.42, 0.65, 0.49, -0.48, 0.86], [-0.15, 0.612, 0.455, -0.46, 0.86], [0.15, 0.552, 0.405, -0.41, 0.86], [0.55, 0.49, 0.37, -0.355, 0.88], [1, 0.545, 0.405, -0.395, 0.88],
  [1.4, 0.61, 0.41, -0.44, 0.86], [1.62, 0.69, 0.36, -0.44, 0.86], [1.75, 0.705, 0.3, -0.415, 0.9], [1.85, 0.6, 0.25, -0.385, 0.95], [1.93, 0.45, 0.17, -0.365, 1], [2.0, 0.31, 0.13, -0.345, 1],
] as const
const HEM = -0.42, NECK = 2
/** His buttons, the notch of his lapels, and the top of the opening (above the hips, ft). */
const BUTTON = 0.62, NOTCH = 1.5
/** Half the opening his shirt shows in, and the lapel's outer edge, at a height. */
const opening = (y: number): number => (y < BUTTON ? 0 : 0.185 * Math.pow((y - BUTTON) / (NECK - BUTTON), 0.85))
const lapel = (y: number): number => (y < BUTTON ? 0 : y < NOTCH ? opening(y) + 0.205 * Math.pow((y - BUTTON) / (NOTCH - BUTTON), 0.8) : y < NOTCH + 0.05 ? opening(y) + 0.1 : opening(y) + 0.15)
/** Half the tie: a knot, narrow under it, widest at the button. */
const tie = (y: number): number => (y > 1.79 ? lerp(0.05, 0.068, (y - 1.79) / 0.14) : lerp(0.112, 0.045, (y - BUTTON) / (1.79 - BUTTON)))
/** Soft unevenness of worn cloth. */
const creases = (a: number, y: number, k: number): number => Math.sin(y * 9 + a * 3 + k) * Math.sin(a * 5 - y * 4 + k * 2) * 0.5 + Math.sin(y * 17 - a * 4 + k) * 0.25

class Cloth {
  constructor(private readonly bones: number) {}
  private boneAt(n: Weight[number][0]): number { const own = PANELS.indexOf(n as (typeof PANELS)[number]); return own < 0 ? BONE_NAMES.indexOf(n as BoneName) : this.bones + own }
  readonly pos: number[] = []; readonly nor: number[] = []; readonly uv: number[] = []; readonly bone: number[] = []; readonly weight: number[] = []; readonly colour: number[] = []; readonly index: number[] = []
  readonly groups: Array<{ start: number; count: number; material: number }> = []
  /** The points of a piece by name, for whoever measures it: [first, one past the last]. */
  readonly parts: Record<string, Array<[number, number]>> = {}
  part(name: string, make: () => void): void { const from = this.pos.length / 3; make(); (this.parts[name] ??= []).push([from, this.pos.length / 3]) }
  /** A sheet of `rows` by `cols` points; `round` = the last column meets the first. */
  sheet(material: number, rows: number, cols: number, round: boolean, at: (r: number, c: number) => P3, skin: (p: P3) => Weight, colour: number, uv: (p: P3, c: number) => [number, number] = () => [0, 0], flip = false, shade: (p: P3) => number = () => 1): void {
    const base = this.pos.length / 3, start = this.index.length, grid: THREE.Vector3[] = [], n = cols + 1, tint = new THREE.Color(colour)
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) grid.push(new THREE.Vector3(...at(r / rows, c / cols)))
    const G = (r: number, c: number): THREE.Vector3 => grid[Math.min(rows, Math.max(0, r)) * n + (round ? (c + cols) % cols : Math.min(cols, Math.max(0, c)))]!
    const mid = new THREE.Vector3(), up = new THREE.Vector3(), over = new THREE.Vector3(), N = new THREE.Vector3()
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const p = grid[r * n + c]!, w = skin([p.x, p.y, p.z]).filter((q) => q[1] > 1e-3), sum = w.reduce((s, q) => s + q[1], 0)
      N.crossVectors(over.subVectors(G(r, c + 1), G(r, c - 1)), up.subVectors(G(r + 1, c), G(r - 1, c)))
      // (a pole, where a row is one point: straight out of the row beside it)
      if (N.lengthSq() < 1e-12) { const q = r ? r - 1 : 1; mid.set(0, 0, 0); for (let k = 0; k < cols; k++) mid.add(G(q, k)); N.copy(p).sub(mid.divideScalar(cols)); if (flip) N.negate() }
      N.normalize().multiplyScalar(flip ? -1 : 1)
      this.pos.push(p.x, p.y, p.z); this.nor.push(N.x, N.y, N.z); this.uv.push(...uv([p.x, p.y, p.z], c / cols)); const dim = shade([p.x, p.y, p.z]); this.colour.push(tint.r * dim, tint.g * dim, tint.b * dim)
      for (let k = 0; k < 4; k++) { this.bone.push(w[k] ? this.boneAt(w[k]![0]) : 0); this.weight.push(w[k] ? w[k]![1] / sum : 0) }
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = base + r * n + c, b = a + 1, d = a + n, e = d + 1
      this.index.push(...(flip ? [a, d, b, b, d, e] : [a, b, d, b, e, d]))
    }
    this.groups.push({ start, count: this.index.length - start, material })
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(a), n)
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('color', f(this.colour, 3)); g.setAttribute('skinWeight', f(this.weight, 4))
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(this.bone), 4))
    // (one run a material, or every sleeve is a draw of its own)
    const index: number[] = []
    for (const m of [...new Set(this.groups.map((q) => q.material))].sort()) { const start = index.length; for (const q of this.groups) if (q.material === m) for (let i = q.start; i < q.start + q.count; i++) index.push(this.index[i]!); g.addGroup(start, index.length - start, m) }
    g.setIndex(index)
    g.userData.parts = this.parts
    return g
  }
}

/** Where our bones stand in the pose his body was made in. */
export function restOf(rig: AthleteRig): Rest {
  const sk = rig.mesh.skeleton, at = (n: BoneName): P3 => { const i = sk.bones.indexOf(rig.bones[n]); return new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i]!.clone().invert()).toArray() as P3 }
  return { hips: at('hips'), spine: at('spine'), chest: at('chest'), upperarm: at('upperarm_L'), forearm: at('forearm_L'), hand: at('hand_L'), thigh: at('thigh_L'), shin: at('shin_L'), foot: at('foot_L') }
}

const CLOTH = 0, PLAIN = 1, LINEN = 2, LEATHER = 3
/** Every piece of it, in the pose his body was made in. */
export function suitGeometry(b: Rest, look: { cloth: number; tie: number }, bones: number = BONE_NAMES.length): THREE.BufferGeometry {
  const s = new Cloth(bones), H = b.hips[1], TAU = Math.PI * 2, up = b.chest[1] - H
  const trunk = (p: P3): Weight => {
    const y = p[1] - H, legs = ease(0.3, -0.34, y), side = ease(-0.16, 0.16, p[0]), ahead = ease(-0.3, 0.3, p[2]), hs = ease(-0.05, 0.75, y), sc = ease(up - 0.45, up + 0.35, y)
    const arm = 0.8 * ease(0.34, 0.72, Math.abs(p[0])) * ease(1.05, 1.7, y)
    if (arm > 0) return [['chest', sc * (1 - arm)], ['spine', (1 - sc) * (1 - arm)], [p[0] > 0 ? 'upperarm_L' : 'upperarm_R', arm]]
    if (legs > 0) {
      const all: Weight = [['hips', (1 - legs) * (1 - hs)], ['spine', (1 - legs) * hs], ['front_L', legs * side * ahead], ['front_R', legs * (1 - side) * ahead], ['back_L', legs * side * (1 - ahead)], ['back_R', legs * (1 - side) * (1 - ahead)]], most = all.sort((a, c) => c[1] - a[1]).slice(0, 4), sum = most.reduce((n, q) => n + q[1], 0)
      return most.map(([n, w]) => [n, w / sum])
    }
    return [['hips', 1 - hs], ['spine', hs * (1 - sc)], ['chest', hs * sc]]
  }
  const seat = (p: P3): Weight => { const y = p[1] - H, legs = 0.4 * ease(-0.05, -0.45, y), side = ease(-0.22, 0.22, p[0]); return [['hips', 1 - legs], ['thigh_L', legs * side], ['thigh_R', legs * (1 - side)]] }
  // the jacket: front and back by themselves, for the two halves of its cloth (paintSuit)
  const shell = (a: number, y: number, shirt = false): P3 => {
    const [w, f, k, sq] = flow(JACKET, y) as [number, number, number, number], ca = Math.cos(a), sa = Math.sin(a), x = w * Math.sign(ca) * Math.abs(ca) ** sq
    let z = (sa > 0 ? f : -k) * Math.sign(sa) * Math.abs(sa) ** sq, out = 0
    if (sa > 0.05) {
      const m = Math.abs(x), v = opening(y), L = lapel(y)
      if (shirt) out -= 0.05
      else if (y > BUTTON) out += m < v && y > 1.88 ? -0.05 - 0.2 * ease(1.88, 1.95, y) * ease(0, 0.03, v - m) : m < v ? -0.05 * ease(0, 0.045, v - m) + (m < tie(y) ? 0.022 * Math.sqrt(1 - (m / tie(y)) ** 2) : 0) : 0.022 * ease(L + 0.013, L - 0.013, m)
      else out += 0.012 * ease(-0.03, -0.018, x) * ease(0.3, 0, x) // (left over right)
    }
    out += 0.009 * creases(a, y, 1) * ease(1.5, 0.9, y) + 0.012 * Math.sin(a * 6 + 1) * ease(0.1, HEM, y)
    z += out * Math.sign(sa) * Math.min(1, Math.abs(sa) * 2)
    return [x * (1 + 0.6 * out), H + y, z]
  }
  const row = (r: number): number => lerp(HEM, NECK, r)
  const flat = (half: number) => (p: P3): [number, number] => [half / 2 + (0.5 + (half ? -1 : 1) * p[0] / 1.6) / 2, (p[1] - H - HEM) / (NECK - HEM)]
  // (its columns run along the edge of the opening and of the lapel, or both come out as saw teeth)
  const round = (c: number, y: number): number => {
    const [w, , , sq] = flow(JACKET, y) as [number, number, number, number], ang = (x: number): number => Math.acos(Math.min(1, x / w) ** (1 / sq)), u = 2 * c - 1, q = Math.abs(u)
    const v = Math.max(0.03, opening(y)), L = Math.max(v + 0.05, y < NOTCH ? lapel(y) : opening(y) + lerp(0.205, 0.15, ease(NOTCH, NOTCH + 0.1, y))), stops = [[0, 0], [0.3, v], [0.34, v + 0.012], [0.62, L - 0.012], [0.66, L + 0.012]] as const
    const a = q >= 0.66 ? ang(L + 0.012) * (1 - (q - 0.66) / 0.34) : ang(along(stops, q)[0]!)
    return u > 0 ? a : Math.PI - a
  }
  s.part('jacket', () => s.sheet(CLOTH, 110, 100, false, (r, c) => shell(round(c, row(r)), row(r)), trunk, 0xffffff, flat(0)))
  // (as many rows as the front: where the two meet along his shoulder a coarser one leaves a slit the ice shines through)
  s.part('jacket', () => s.sheet(CLOTH, 110, 40, false, (r, c) => shell(Math.PI * (2 - c), row(r)), trunk, 0xffffff, flat(1)))
  // its hem turned in, so that nobody looks up into nothing
  s.sheet(PLAIN, 1, 64, true, (r, c) => { const p = shell(-c * TAU, HEM); return [p[0] * lerp(1, 0.9, r), p[1] + 0.03 * r, p[2] * lerp(1, 0.9, r)] }, trunk, 0x0a0a0c, undefined, true)

  const neckZ = -0.09, chest = (): Weight => [['chest', 1]]
  /** On his shirt rather than in it, this far out (his lapels lie over that again). */
  const over = (p: P3, by: number): P3 => { const y = Math.min(NECK, p[1] - H), w = flow(JACKET, y)[0]!; if (p[2] < 0 || Math.abs(p[0]) >= w) return p; const sq = flow(JACKET, y)[3]!; return [p[0], p[1], Math.max(p[2], shell(Math.acos(Math.sign(p[0]) * (Math.abs(p[0]) / w) ** (1 / sq)), y, true)[2] + by)] }
  // the shirt's collar stands round his neck and falls over itself to two points; the jacket's lies outside it at the back
  const collar = (a: number, k: number): P3 => { const f = Math.max(0, Math.sin(a)), top = 2.025 + 0.035 * Math.max(0, -Math.sin(a)) - 0.01 * f, y = lerp(1.82 + 0.02 * -Math.sin(a), top, k), w = lerp(0.318, 0.262, k); return [w * Math.cos(a), H + y, neckZ + w * 0.96 * Math.sin(a)] }
  s.sheet(LINEN, 6, 48, true, (r, c) => collar(-c * TAU, r), chest, 0xf1f1ee)
  const GAP = 0.24
  s.sheet(LINEN, 5, 44, false, (r, c) => {
    const a = Math.PI / 2 - GAP - c * (TAU - 2 * GAP), p = collar(a, 1), f = ease(0.45, 1, Math.sin(a)), drop = lerp(0.09, 0.2, f) * r, o = 1 + 0.05 * Math.sin(r * Math.PI * 0.6) + (0.08 + 0.2 * f) * r
    // (its points go in under the lapels)
    const y = p[1] + 0.006 - drop, most = opening(Math.min(1.93, y - H)) - 0.014 + 0.2 * ease(0.75, 0.35, Math.sin(a)), x = p[0] * o + Math.sign(p[0]) * f * 0.05 * r
    return over([Math.sign(x) * Math.min(Math.abs(x), most), y, neckZ + (p[2] - neckZ) * o + 0.02 * f * r], 0.006 + 0.016 * Math.sin(r * 2.2))
  }, chest, 0xf7f7f4, undefined, true)
  s.sheet(PLAIN, 5, 40, false, (r, c) => {
    const a = -0.42 - (c * (Math.PI - 0.84)), k = Math.sin(r * Math.PI * 0.75), w = 0.335 + 0.055 * r
    return [w * Math.cos(a), H + lerp(1.955, 1.8, r) + 0.03 * k + 0.02 * -Math.sin(a), neckZ + (w * 0.99 + 0.01 * k) * Math.sin(a)]
  }, chest, look.cloth, undefined, true)
  // the knot of his tie
  s.sheet(LINEN, 8, 16, true, (r, c) => { const a = -c * TAU, w = Math.sin(Math.max(0.02, Math.min(1, r * 1.15 + 0.05)) * Math.PI * 0.62) * lerp(0.05, 0.072, r) * (r === 1 ? 0.6 : 1); const y = lerp(1.72, 1.945, r); return [w * Math.cos(a), H + y, shell(Math.PI / 2, y, true)[2] + 0.022 + w * 0.62 * Math.sin(a)] }, chest, look.tie)

  for (const [l, S] of [[1, 'L'], [-1, 'R']] as const) {
    const U = `upperarm_${S}` as BoneName, F = `forearm_${S}` as BoneName, T = `thigh_${S}` as BoneName, B = `shin_${S}` as BoneName, foot = `foot_${S}` as BoneName
    const [sx, sy, sz] = b.upperarm, elbow = b.forearm[1], wrist = b.hand[1]
    // a sleeve: round over his shoulder joint, so it stays whole however he lifts the arm; an old elbow's creases in it
    const SLEEVE = [[wrist + 0.09, 0.126, 0.134], [wrist + 0.4, 0.142, 0.15], [elbow - 0.1, 0.156, 0.166], [elbow + 0.15, 0.162, 0.176], [sy - 0.35, 0.168, 0.2], [sy - 0.05, 0.142, 0.178]] as const
    const ROWS = 60, ROUND = 0.16
    s.sheet(PLAIN, ROWS, 28, true, (r, c) => {
      const a = -c * TAU, y0 = wrist + 0.09, y1 = sy - 0.05, h = Math.min(1, r / (1 - ROUND)), cap = Math.max(0, (r - 1 + ROUND) / ROUND) * Math.PI / 2, y = lerp(y0, y1, h), [w, d] = along(SLEEVE, y) as [number, number]
      const fold = 0.014 * creases(a, y * 1.5, 3) * ease(0.5, 0.1, Math.abs(y - elbow)) + 0.006 * creases(a, y, 5)
      return [l * (sx + (w + fold) * Math.cos(cap) * Math.cos(a)), y + 0.06 * Math.sin(cap), sz + (d + fold) * Math.cos(cap) * Math.sin(a)]
    }, (p) => { const k = ease(elbow + 0.17, elbow - 0.17, p[1]), t = 0.3 * ease(sy - 0.6, sy, p[1]) * ease(sx + 0.05, sx - 0.17, l * p[0]); return [[U, (1 - k) * (1 - t)], [F, k], ['chest', t * (1 - k)]] }, look.cloth, undefined, l < 0)
    s.sheet(PLAIN, 1, 28, true, (r, c) => { const w = lerp(0.127, 0.09, r); return [l * (sx + w * Math.cos(-c * TAU)), wrist + 0.09 + 0.03 * r, sz + w * 1.05 * Math.sin(-c * TAU)] }, () => [[F, 1]], 0x0a0a0c, undefined, l > 0)
    s.sheet(LINEN, 3, 28, true, (r, c) => { const w = [0.09, 0.108, 0.112, 0.112][Math.round(r * 3)]!; return [l * (sx + w * Math.cos(-c * TAU)), wrist + [0.04, 0.035, 0.05, 0.2][Math.round(r * 3)]!, sz + w * 1.08 * Math.sin(-c * TAU)] }, () => [[F, 1]], 0xf4f4f1, undefined, l < 0)
    for (let k = 0; k < 3; k++) s.sheet(LEATHER, 2, 8, true, (r, c) => { const w = 0.017 * (1 - r); return [l * (sx + 0.02 + k * 0.001 + w * Math.cos(c * TAU)), wrist + 0.15 + k * 0.055 + w * Math.sin(c * TAU), sz - 0.137 - 0.002 * k - 0.012 * r] }, () => [[F, 1]], 0x0d0d10, undefined, l > 0)

    // a trouser leg: to the middle at the top, pressed to a crease in front, a break where it meets the shoe
    const [hx, hy] = b.thigh, knee = b.shin[1], [fx, fy, fz] = b.foot, hem = fy - 0.15
    const LEG = [[hem, fx, 0.205, 0.235, fz + 0.015], [fy + 0.12, fx, 0.205, 0.225, fz], [knee - 0.3, fx, 0.228, 0.245, 0], [knee + 0.1, b.shin[0], 0.25, 0.262, 0], [hy - 0.45, lerp(hx, 0.3, 0.75), 0.27, 0.3, -0.01], [hy + 0.1, 0.24, 0.24, 0.3, -0.02]] as const
    s.part('legs', () => s.sheet(PLAIN, 56, 32, true, (r, c) => {
      const a = -c * TAU, y = lerp(hem, hy + 0.1, r), [x, w, d, z] = along(LEG, y) as [number, number, number, number], front = Math.sin(a) > 0 ? Math.exp(-((Math.cos(a) / 0.16) ** 2)) : 0
      const fold = 0.013 * creases(a, y * 1.4, 7 + l) * (0.4 + ease(0.45, 0.05, Math.abs(y - knee)) + ease(fy + 0.5, fy, y)) + 0.02 * front * ease(hy - 0.3, hy - 0.7, y)
      return [l * (x + (w + fold) * Math.cos(a)), y - 0.05 * ease(-0.2, -1, Math.sin(a)) * ease(0.1, 0, r), z + (d + fold) * Math.sin(a)]
    }, (p) => { const k = ease(knee + 0.18, knee - 0.18, p[1]), t = 0.7 * ease(hy - 0.32, hy + 0.08, p[1]); return [[T, (1 - k) * (1 - t)], [B, k], ['hips', t * (1 - k)]] }, look.cloth, undefined, l < 0, (p) => lerp(0.92, 0.45, ease(H + HEM - 0.22, H + HEM + 0.02, p[1])))) // (dark where the jacket hangs over them)

    // the shoe, from the heel out to the toe; under it a sole with a heel to it
    const base = fy - SHOE.ankle, z0 = fz - SHOE.heel, z1 = fz + SHOE.toe
    const LAST = [[0, 0.06, 0.2], [0.05, 0.125, 0.27], [0.2, 0.142, 0.33], [0.36, 0.14, 0.33], [0.5, 0.15, 0.25], [0.68, 0.17, 0.19], [0.84, 0.155, 0.15], [0.95, 0.105, 0.115], [1, 0.045, 0.075]] as const
    const last = (t: number): [number, number, number] => { const [w, h] = along(LAST, t) as [number, number]; return [fx + 0.025 * Math.sin(t * Math.PI) - 0.02 * t, w, h] }
    s.sheet(LEATHER, 40, 20, false, (r, c) => { const [x, w, h] = last(r), a = Math.PI * c, sq = 0.75; return [l * (x + w * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** sq), base + 0.05 + h * Math.sin(a) ** sq, lerp(z0, z1, r)] }, () => [[foot, 1]], 0x100c0a, undefined, l < 0)
    const under = (t: number): number => (t < 0.27 ? 0 : lerp(0.014, 0, ease(0.32, 0.62, t)))
    s.sheet(LEATHER, 24, 12, true, (r, c) => { const [x, w0] = last(r), a = c * TAU, end = r === 0 || r === 1, w = (w0 + 0.014) * (end ? 0.4 : 1), y = end ? base + 0.03 : Math.sin(a) > 0.1 ? base + 0.062 : base + under(r); return [l * (x + w * Math.max(-1, Math.min(1, Math.cos(a) * 1.35))), y, lerp(z0 - 0.012, z1 + 0.016, r)] }, () => [[foot, 1]], 0x060505, undefined, l < 0)
    // a dark sock where the trouser leg opens
    s.sheet(PLAIN, 4, 16, true, (r, c) => [l * (fx + 0.13 * Math.cos(-c * TAU)), lerp(base + 0.2, fy + 0.1, r), fz + 0.15 * Math.sin(-c * TAU)], () => [[foot, 1]], 0x0c0c10, undefined, l < 0)
  }
  // the seat of his trousers, between the legs and under the jacket
  s.sheet(PLAIN, 16, 40, true, (r, c) => { const a = -c * TAU, y = lerp(-0.42, 0.4, r), k = Math.sqrt(1 - (1 - Math.min(1, r / 0.5)) ** 2); return [0.46 * k * Math.cos(a), H + y, -0.02 + 0.31 * Math.max(0.35, k) * Math.sin(a) * (r === 0 ? 0 : 1)] }, seat, look.cloth)
  return s.build()
}

/** The jacket's cloth, front in the left half and back in the right: shirt, tie, lapels, pockets, buttons and seams, where the mesh has them. */
function paintSuit(look: { cloth: number; tie: number }): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas'), W = 2048, S = 1024
  c.width = W; c.height = S
  const g = c.getContext('2d')!, css = (h: number, k = 1): string => `#${new THREE.Color(h).multiplyScalar(k).getHexString()}`
  const X = (x: number): number => (0.5 + x / 1.6) * S, Y = (y: number): number => S * (1 - (y - HEM) / (NECK - HEM))
  const line = (pts: Array<[number, number]>, w: number, style: string): void => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.lineWidth = w; g.strokeStyle = style; g.lineJoin = 'round'; g.stroke() }
  const rows = (from: number, to: number, n = 60): number[] => Array.from({ length: n + 1 }, (_, i) => lerp(from, to, i / n))
  const fill = (pts: Array<[number, number]>, style: string): void => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.fillStyle = style; g.fill() }
  g.fillStyle = css(look.cloth); g.fillRect(0, 0, W, S)
  const dark = 'rgba(0,0,0,0.5)', soft = 'rgba(0,0,0,0.16)', lit = 'rgba(255,255,255,0.08)'
  // shirt and tie
  const up = rows(BUTTON, NECK)
  fill([...up.map((y): [number, number] => [opening(y), y]), ...[...up].reverse().map((y): [number, number] => [-opening(y), y])], '#eeeeeb')
  for (const q of [1, -1]) for (const [w, a] of [[26, 0.05], [15, 0.08], [7, 0.13]] as const) line(up.map((y) => [q * (opening(y) - 0.004), y]), w, `rgba(20,24,34,${a})`)
  line([[0, BUTTON], [0, NECK]], 3, 'rgba(0,0,0,0.12)')
  const T = rows(BUTTON, 1.93), half = (y: number): number => Math.min(tie(y), opening(y))
  for (const q of [1, -1]) line(T.map((y) => [q * half(y), y]), 9, 'rgba(20,24,34,0.22)')
  g.save(); g.beginPath(); [...T.map((y) => [half(y), y]), ...[...T].reverse().map((y) => [-half(y), y])].forEach(([x, y], i) => (i ? g.lineTo(X(x!), Y(y!)) : g.moveTo(X(x!), Y(y!)))); g.closePath(); g.fillStyle = css(look.tie); g.fill(); g.clip()
  for (let k = -8; k < 60; k++) line([[-0.15, BUTTON + k * 0.045], [0.15, BUTTON + k * 0.045 + 0.17]], 3, k % 2 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.14)')
  g.restore()
  // lapels: their shadow, their edge, the notch
  for (const q of [1, -1]) {
    const L = rows(BUTTON, NOTCH, 50)
    for (const [w, a] of [[22, 0.06], [12, 0.1]] as const) line(L.map((y) => [q * (lapel(y) + 0.008), y - 0.006]), w, `rgba(0,0,0,${a})`)
    line(L.map((y) => [q * lapel(y), y]), 3, dark); line(L.map((y) => [q * (lapel(y) - 0.006), y]), 2, lit)
    line([[q * lapel(NOTCH - 0.001), NOTCH], [q * (opening(NOTCH) + 0.1), NOTCH + 0.02], [q * (opening(NOTCH) + 0.155), NOTCH + 0.09]], 4, dark)
    line([[q * (opening(NOTCH) + 0.1), NOTCH + 0.02], [q * opening(NOTCH + 0.12), NOTCH + 0.12]], 2.5, dark)
    line(rows(NOTCH + 0.09, NECK, 12).map((y) => [q * (opening(y) + 0.155), y]), 3, dark)
    line(up.map((y) => [q * opening(y), y]), 3, 'rgba(0,0,0,0.55)')
    // the seam down his side, the pocket and its flap
    line([[q * 0.33, 1.05], [q * 0.3, 0.5], [q * 0.31, 0.02]], 2, soft)
    fill([[q * 0.17, 0.08], [q * 0.46, 0.11], [q * 0.46, -0.03], [q * 0.17, -0.06]], css(look.cloth, 1.04)); line([[q * 0.17, 0.08], [q * 0.46, 0.11]], 3, dark); line([[q * 0.46, 0.11], [q * 0.46, -0.03], [q * 0.17, -0.06], [q * 0.17, 0.08]], 2.5, 'rgba(0,0,0,0.3)')
  }
  // a folded handkerchief in his breast pocket, on his left
  line([[0.27, 1.2], [0.43, 1.23]], 5, dark); fill([[0.285, 1.206], [0.415, 1.232], [0.415, 1.262], [0.285, 1.236]], '#ecece8')
  // the front edge (left over right), turning away to the hem, and two buttons
  const edge = (y: number): number => -0.024 + 0.075 * ease(0.05, HEM, y) ** 2
  fill([...rows(HEM, 0.05, 20).map((y): [number, number] => [edge(y), y]), ...rows(0.05, HEM, 20).map((y): [number, number] => [-0.024 - 0.05 * ease(0.05, HEM, y) ** 2, y])], css(look.cloth, 0.55))
  for (const [w, a] of [[14, 0.1], [4, 0.5]] as const) line(rows(HEM, BUTTON, 40).map((y) => [edge(y), y]), w, `rgba(0,0,0,${a})`)
  for (const y of [0.56, 0.22]) { g.beginPath(); g.arc(X(0.005), Y(y), 10, 0, 7); g.fillStyle = '#0c0c10'; g.fill(); g.beginPath(); g.arc(X(0.005) - 1, Y(y) - 2, 7, 0, 7); g.fillStyle = '#24242a'; g.fill() }
  // the back: its middle seam and two vents
  g.save(); g.translate(S, 0); line([[0, NECK], [0, 0.1]], 2.5, 'rgba(0,0,0,0.3)'); for (const q of [1, -1]) line([[q * 0.34, 0], [q * 0.35, HEM]], 4, dark); g.restore()
  // the weave: seen only close
  const n = document.createElement('canvas'), N = 64
  n.width = n.height = N
  const q = n.getContext('2d')!, d = q.createImageData(N, N)
  for (let i = 0; i < d.data.length; i += 4) { const x = (i / 4) % N, y = Math.floor(i / 4 / N), v = (((x * 7919 + y * 104729) ^ (x * y)) & 15) / 15 - 0.5 + ((x + y) % 4 < 2 ? 0.25 : -0.25); d.data.fill(v > 0 ? 255 : 0, i, i + 3); d.data[i + 3] = Math.abs(v) * 14 }
  q.putImageData(d, 0, 0)
  g.fillStyle = g.createPattern(n, 'repeat')!; g.fillRect(0, 0, W, S)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

/** His own neck in a collar that fits him: the bench's coach has it spread to meet a wider shirt (wholeCoach.ts), with a piece of bare chest under it. */
function bareNeck(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const run = src.groups.find((q) => q.materialIndex === 3), P = src.getAttribute('position')
  if (!run) return src
  const g = new THREE.BufferGeometry(), p = new Float32Array(P.array as Float32Array)
  for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a)
  for (let k = run.start; k < run.start + run.count; k++) {
    const i = src.index?.getX(k) ?? k, y = P.getY(i), out = (1 + 0.35 * (1 - ease(5.15, 5.5, y))) * lerp(1.12, 1, ease(5.05, 5.35, y))
    const x = P.getX(i) / out, z = (P.getZ(i) + 0.05) / out + 0.04, r = Math.max(1e-3, Math.hypot(x, z)), jaw = ease(0.02, 0.14, z / r * 0.3)
    // (at the sides and the back the collar holds him in up to under his ears; in front his chin stands out over it)
    const most = lerp(0.24, 0.42, Math.max(jaw * ease(5.36, 5.44, y), ease(5.52, 5.6, y))), fit = y < 5.6 ? Math.min(1, most / r) : 1
    p[i * 3] = x * fit; p[i * 3 + 2] = z * fit - 0.09
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  // (the piece of chest under an open shirt is painted from hardly more than one spot of skin (wholeCoach.ts): in a closed collar it stands out round his neck as pale card, so it is folded away)
  const uv = src.getAttribute('uv'), at = src.index ? Array.from(src.index.array) : Array.from({ length: P.count }, (_, i) => i)
  if (uv) for (let k = run.start; k + 2 < run.start + run.count; k += 3) {
    const a = at[k]!, spot = (i: number): boolean => Math.hypot(uv.getX(i) - uv.getX(a), uv.getY(i) - uv.getY(a)) <= 0.056 * Math.hypot(P.getX(i) - P.getX(a), P.getY(i) - P.getY(a), P.getZ(i) - P.getZ(a))
    if (P.getY(a) < 5.5 && spot(at[k + 1]!) && spot(at[k + 2]!)) at[k + 1] = at[k + 2] = a
  }
  if (src.index) g.setIndex(at)
  for (const q of src.groups) g.addGroup(q.start, q.count, q.materialIndex)
  g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox
  g.setDrawRange(src.drawRange.start, src.drawRange.count)
  return g
}

/** Which points of his face a smile moves, where they are and how far they go. */
function lipsOf(g: THREE.BufferGeometry, his: boolean): { i: number[]; at: Float32Array; by: Float32Array } {
  const run = his ? g.groups.find((q) => q.materialIndex === 3) : undefined, P = g.getAttribute('position'), i: number[] = [], at: number[] = [], by: number[] = [], p = new THREE.Vector3(), q = new THREE.Vector3()
  if (run) for (const v of new Set(Array.from({ length: run.count }, (_, k) => g.index?.getX(run.start + k) ?? run.start + k))) {
    smiling(q.copy(p.fromBufferAttribute(P, v)), 1)
    if (q.distanceToSquared(p) > 1e-9) { i.push(v); at.push(p.x, p.y, p.z); by.push(q.x - p.x, q.y - p.y, q.z - p.z) }
  }
  return { i, at: new Float32Array(at), by: new Float32Array(by) }
}

const CLOTHS = [0x2a3350, 0x3a3c42, 0x23262e, 0x40434c] as const
/** The suit of the man with this id, on `rig`, its tie in the club's colour. His own clothes stay in the wardrobe until `off`. */
/** How far a thigh goes before it meets the cloth (rad): the jacket is wider than he is, more so behind. */
export const ROOM = { front: 0.17, back: 0.22 }

export class Suit {
  readonly legs: Legs
  private readonly mesh: THREE.SkinnedMesh
  private readonly hidden: THREE.Material[] = []
  private readonly body: THREE.BufferGeometry
  private readonly was: THREE.Material | THREE.Material[]
  constructor(readonly rig: AthleteRig, id: string, club: THREE.Color) {
    const hsl = club.getHSL({ h: 0, s: 0, l: 0 }), look = { cloth: CLOTHS[Math.floor(own(id, 81) * CLOTHS.length) % CLOTHS.length]!, tie: new THREE.Color().setHSL(hsl.h, hsl.s, Math.min(0.32, Math.max(0.07, hsl.l * 0.8))).getHex() }
    const map = paintSuit(look), std = (o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...o })
    this.mesh = new THREE.SkinnedMesh(suitGeometry(restOf(rig), look, rig.mesh.skeleton.bones.length), [std({ map, roughness: 0.86, ...(map ? {} : { color: look.cloth }) }), std({ roughness: 0.88 }), std({ roughness: 0.72 }) /* (one-sided like the rest: a two-sided one would have a shadow program of its own) */, std({ roughness: 0.32 })])
    const m = this.mesh
    m.name = 'number-suit'; m.castShadow = m.receiveShadow = true; m.frustumCulled = false
    m.boundingSphere = rig.mesh.boundingSphere; m.boundingBox = rig.mesh.boundingBox
    // (his own bones, and the four of the jacket after them)
    const sk = rig.mesh.skeleton, world = (n: BoneName): THREE.Matrix4 => sk.boneInverses[sk.bones.indexOf(rig.bones[n])]!.clone().invert(), hips = world('hips'), back = hips.clone().invert()
    this.rest = { hips: new THREE.Quaternion().setFromRotationMatrix(hips), thigh: { L: new THREE.Quaternion().setFromRotationMatrix(world('thigh_L')), R: new THREE.Quaternion().setFromRotationMatrix(world('thigh_R')) } }
    const stand = PANELS.map((n) => new THREE.Matrix4().copyPosition(world(n.endsWith('L') ? 'thigh_L' : 'thigh_R')))
    this.panels = PANELS.map((n, i) => { const o = new THREE.Bone(); o.name = `jacket-${n}`; back.clone().multiply(stand[i]!).decompose(o.position, o.quaternion, o.scale); rig.bones.hips.add(o); return o })
    m.bind(new THREE.Skeleton([...sk.bones, ...this.panels], [...sk.boneInverses, ...stand.map((q) => q.clone().invert())]), rig.mesh.bindMatrix)
    rig.mesh.add(m)
    // (only what his body wears is put away; his head and the hair on it are his)
    this.was = rig.mesh.material
    if (Array.isArray(this.was) && this.was.length > 3) for (const i of [0, 1]) this.hide(i)
    this.body = rig.mesh.geometry
    rig.mesh.geometry = bareNeck(this.body)
    this.lips = lipsOf(rig.mesh.geometry, rig.mesh.geometry !== this.body)
    this.legs = { ankle: SHOE.ankle, leg: rig.dims.thigh + rig.dims.shin, toe: SHOE.toe * 0.72, heel: SHOE.heel * 0.8, wide: restOf(rig).thigh[0] }
  }
  private readonly panels: THREE.Bone[]
  private readonly rest: { hips: THREE.Quaternion; thigh: Record<'L' | 'R', THREE.Quaternion> }
  /** The jacket below the waist, once his legs are where they are: a thigh pushes the cloth before it, and the cloth falls back when it goes. `room` = how much of the spare width there is (0..1): in a turn none, his legs are crosswise in it. */
  hang(room = 1): void {
    const { hips, thigh } = this.rest, off = hips.clone().invert()
    PANELS.forEach((n, i) => {
      const l = n.endsWith('L') ? 'L' : 'R', way = n.startsWith('front') ? 1 : -1
      // (how his thigh is turned from where it stood when the jacket was cut, seen from his hips)
      const d = new THREE.Vector3(0, -1, 0).applyQuaternion(hips.clone().multiply(this.rig.bones[`thigh_${l}`].quaternion).multiply(thigh[l].clone().invert())), f = way * Math.atan2(d.z, -d.y) - room * ROOM[way > 0 ? 'front' : 'back'], push = (f + Math.sqrt(f * f + 0.06 ** 2)) / 2, s = l === 'L' ? 1 : -1, a = s * Math.atan2(d.x, -d.y), wide = (a + Math.sqrt(a * a + 0.05 ** 2)) / 2
      this.panels[i]!.quaternion.copy(off).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), s * wide)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -way * push))
    })
  }
  private readonly lips: { i: number[]; at: Float32Array; by: Float32Array }
  private smiled = 0
  /** His mouth, 0 as it is at rest to 1 (cup/heads.ts smiling): the few points of his face it moves, only while it moves. */
  smile(k: number): void {
    const { i, at, by } = this.lips
    if (!i.length || Math.abs(k - this.smiled) < 0.004 && k !== 0 || k === this.smiled) return
    this.smiled = k
    const P = this.rig.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    let lo = Infinity, hi = 0
    i.forEach((v, n) => { P.setXYZ(v, at[n * 3]! + by[n * 3]! * k, at[n * 3 + 1]! + by[n * 3 + 1]! * k, at[n * 3 + 2]! + by[n * 3 + 2]! * k); lo = Math.min(lo, v); hi = Math.max(hi, v) })
    P.clearUpdateRanges(); P.addUpdateRange(lo * 3, (hi - lo + 1) * 3); P.needsUpdate = true
  }
  get pieces(): number { return (this.mesh.material as THREE.Material[]).length }
  /** Only this cloth of it is drawn; null = all of it. */
  only(piece: number | null): void { (this.mesh.material as THREE.Material[]).forEach((m, i) => { m.visible = piece === null || i === piece }) }
  /** Another of his mesh's groups put away till he has his own things back. */
  hide(group: number): void {
    const now = this.rig.mesh.material
    if (!Array.isArray(now) || !now[group]) return
    const c = new THREE.MeshBasicMaterial({ visible: false })
    this.hidden.push(c)
    this.rig.mesh.material = now.map((q, i) => (i === group ? c : q))
  }
  off(): void {
    this.rig.mesh.material = this.was
    const own = this.rig.mesh.geometry
    this.rig.mesh.geometry = this.body
    if (own !== this.body) { for (const k of Object.keys(own.attributes)) if (k !== 'position') own.deleteAttribute(k); own.dispose() }
    for (const h of this.hidden) h.dispose()
    for (const o of this.panels) o.removeFromParent()
    this.mesh.skeleton.dispose()
    this.mesh.removeFromParent(); this.mesh.geometry.dispose()
    for (const m of this.mesh.material as THREE.MeshStandardMaterial[]) { m.map?.dispose(); m.dispose() }
  }
}
