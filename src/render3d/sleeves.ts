/**
 * The new skater's loose sleeves (docs/SKATER-REWORK.md). A cloth simulation hung them over his padded arm in the poses the
 * game uses (scripts/blender/skater/sleeves.py); here the folds of the nearest poses are blended, by where his upper arm and
 * forearm point from his chest and which way is down. follow.ts writes each arm's four poses and their shares into spare bone
 * slots, and the vertex shader moves the cloth before his bones do. The folds over his back and chest (trunk.py) work the same
 * way, by how his chest lies over his hips and where his arms are.
 */
import * as THREE from 'three'
import { PRESS_SLOTS } from './press'
import { CREASE_GLSL } from './creases'
import { swingGlsl } from './swing'
import { TROUSER_GLSL } from './trousers'

export interface Sleeves {
  /** Per point of the body: its row in the picture plus one, 0 = not a sleeve. */
  at: Uint16Array
  /** Each pose: upper arm, forearm (unit, chest's frame, as a left arm) and down (as DOWN_COUNTS). */
  poses: number[][]
  /** Which poses have no hung cloth but the plain sleeve. */
  plain: boolean[]
  /** Cloth point by cloth point, pose by pose: how far it moves (ft, before his bones; w: -1 deep in a fold, 1 high on one), and which way it faces. */
  tex: THREE.DataTexture
  /** The folds of back and chest: rows and poses likewise, `first` = where they start in the picture. */
  trunk?: { at: Uint16Array; poses: number[][]; first: number }
}

/** vec4s after the pressed cloth's: left poses, left shares, right poses, right shares, then the trunk's poses and shares, how worn he is (manWear.ts), and the creases of either arm (creases.ts). */
export const SLEEVE_SLOTS = 8
const DOWN_COUNTS = 0.4, ARMS_COUNT = 0.3
/** How near a pose has to be to count (feature space), squared and doubled. */
const NEAR = 2 * 0.2 ** 2
const WIDE = 2048

/** sleeves.py's file: a length, a JSON head, a row number for every point, then half floats. */
export function readSleeves(buf: ArrayBuffer): Sleeves {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { points: number; cloth: number; poses: number; at: number[][]; trunk?: { cloth: number; poses: number; at: number[][] } }
  const rows = Math.ceil(head.points / 2) * 4, from = 4 + n, half = from + rows, t = head.trunk, first = head.cloth * head.poses * 2, count = first * 4 + (t ? t.cloth * t.poses * 8 : 0)
  if (buf.byteLength !== half + count * 2 + (t ? rows : 0)) throw new Error('sleeves: file cut short')
  const data = new Uint16Array(WIDE * Math.ceil(count / 4 / WIDE) * 4)
  data.set(new Uint16Array(buf, half, count))
  const tex = new THREE.DataTexture(data, WIDE, data.length / 4 / WIDE, THREE.RGBAFormat, THREE.HalfFloatType)
  tex.needsUpdate = true
  // (a pose the bake left out has no fold in any point)
  const plain = head.at.map((_, k) => { for (let i = 0; i < head.cloth; i++) if (data[(i * head.poses + k) * 8 + 3]! & 0x7fff) return false; return true })
  return { at: new Uint16Array(buf, from, head.points), poses: head.at, plain, tex, ...(t ? { trunk: { at: new Uint16Array(buf, half + count * 2, head.points), poses: t.at, first } } : {}) }
}

const best = new Float64Array(5), which = new Int32Array(5)
/** An arm this far from every hung pose (feature space) starts to lose the hung cloth, and at the second has the plain sleeve: cloth hung for another arm droops off it like a trunk. Skaters are nearer than 0.53 19 times out of 20. */
export const STRANGE = [0.6, 0.85] as const
/** The four nearest poses and their shares (they add up to 1 for an arm like the hung ones, less for a strange one, and one comes in or drops out at a share of nothing). */
export function sleeveShares(poses: number[][], arm: ArrayLike<number>, out: { [i: number]: number }, at: number, strange = false): void {
  best.fill(Infinity); which.fill(0)
  for (let k = 0; k < poses.length; k++) {
    const p = poses[k]!
    let d = 0, i = 4
    for (let j = 0; j < p.length; j++) d += (p[j]! - arm[j]!) ** 2
    if (d >= best[4]!) continue
    for (; i > 0 && best[i - 1]! > d; i--) { best[i] = best[i - 1]!; which[i] = which[i - 1]! }
    best[i] = d; which[i] = k
  }
  const share = (i: number): number => Math.exp((best[0]! - best[i]!) / NEAR), last = share(4)
  let sum = 0
  for (let i = 0; i < 4; i++) sum += share(i) - last
  const t = strange ? Math.min(1, Math.max(0, (Math.sqrt(best[0]!) - STRANGE[0]) / (STRANGE[1] - STRANGE[0]))) : 0, all = Math.max(1 - t * t * (3 - 2 * t), 1e-3) // (never quite nothing: the shares carry the light too)
  for (let i = 0; i < 4; i++) { out[at + i] = which[i]!; out[at + 4 + i] = all * (sum > 1e-9 ? (share(i) - last) / sum : i ? 0 : 1) }
}

/** How soon a sleeve has gone over to the shape its arm asks for (s, twice over: it sets off gently). Looked up afresh every picture it went over as fast as the arm crossed from one hung pose to the next: half a foot in a sixtieth. */
export const SETTLE = 0.04
/**
 * What one arm's cloth is on its way through: a share for every hung pose, which follows `sleeveShares`. `at` in `out` holds the four
 * shares asked for, and gets the four largest it has, less the fifth, so that here too one comes in or drops out at nothing.
 */
export class SleeveMemory {
  private readonly has: Float64Array
  private readonly half: Float64Array
  private known = false
  constructor(poses: number) { this.has = new Float64Array(poses); this.half = new Float64Array(poses) }
  /** (emptied, not only marked: an invalid number would stay for good) */
  forget(): void { this.known = false; this.has.fill(0); this.half.fill(0) }
  /** `dt` = the time since the last picture; 0 = the same picture once more. */
  go(out: { [i: number]: number }, at: number, dt: number): void {
    const { has, half } = this, on = this.known ? 1 - Math.exp(-dt / SETTLE) : 1
    this.known = true
    let all = 0
    for (let k = 0; k < has.length; k++) half[k]! *= 1 - on
    for (let i = 0; i < 4; i++) half[out[at + i]!]! += on * out[at + 4 + i]!
    for (let k = 0; k < has.length; k++) has[k]! += (half[k]! - has[k]!) * on
    best.fill(0); which.fill(0)
    for (let k = 0; k < has.length; k++) {
      const v = has[k]!
      all += v
      let i = 4
      if (v <= best[4]!) continue
      for (; i > 0 && best[i - 1]! < v; i--) { best[i] = best[i - 1]!; which[i] = which[i - 1]! }
      best[i] = v; which[i] = k
    }
    let sum = 0
    for (let i = 0; i < 4; i++) sum += best[i]! - best[4]!
    for (let i = 0; i < 4; i++) { out[at + i] = which[i]!; out[at + 4 + i] = sum > 1e-9 ? (all * (best[i]! - best[4]!)) / sum : i ? 0 : all }
  }
}

const X = new THREE.Vector3(), Q = new THREE.Quaternion(), arm = new Float64Array(9)
/** Reads one arm: his shoulder, elbow and wrist, how his chest is turned, and which way is down, all in one space. `s` = 1 left, -1 right. */
export function readArm(s: number, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, chest: THREE.Quaternion, down: THREE.Vector3): Float64Array {
  Q.copy(chest).invert()
  const put = (i: number, v: THREE.Vector3, by: number): void => { v.normalize().applyQuaternion(Q); arm[i] = v.x * s * by; arm[i + 1] = v.y * by; arm[i + 2] = v.z * by }
  put(0, X.subVectors(b, a), 1); put(3, X.subVectors(c, b), 1); put(6, X.copy(down), DOWN_COUNTS)
  return arm
}

const trunk = new Float64Array(15), CHEST = new THREE.Quaternion()
/** Reads his trunk as trunk.py does: from his hips to his chest (joints `hip`, `top`), how both are turned, down, and each upper arm (left shoulder, elbow, right shoulder, elbow). */
export function readTrunk(hip: THREE.Vector3, top: THREE.Vector3, hips: THREE.Quaternion, chest: THREE.Quaternion, down: THREE.Vector3, arms: readonly THREE.Vector3[]): Float64Array {
  Q.copy(hips).invert(); CHEST.copy(chest).invert()
  const put = (i: number, v: THREE.Vector3, q: THREE.Quaternion, by: number): void => { v.normalize().applyQuaternion(q).multiplyScalar(by).toArray(trunk, i) }
  put(0, X.subVectors(top, hip), Q, 1); put(3, X.set(0, 0, 1).applyQuaternion(chest), Q, 1); put(6, X.copy(down), CHEST, DOWN_COUNTS)
  put(9, X.subVectors(arms[1]!, arms[0]!), CHEST, ARMS_COUNT); put(12, X.subVectors(arms[3]!, arms[2]!), CHEST, ARMS_COUNT)
  return trunk
}

/** An official's cuff: his wrist (rest height and depth), how wide the end is against a player's, how much longer the sleeve, that ends on a player's glove (ft). */
const SNUG = { wrist: [5.06, -0.262], width: 0.5, longer: 0.115, /** a fighter's, whose fists were set where his sleeves ended */ fighter: 0.052 }

/** An official's legs, once `sleeveMove` is there (trousers.ts). A goalie's cuffs are snug too, but only by 0.7 (swing.ts): he keeps his pants. */
const legs = (slot: number, n: string): string => `float official_ = uv2.x >= 0.6665 ? step(0.9, swingAt(boneTexture, ${(slot + SLEEVE_SLOTS / 4) * 4}).w) : 0.0; if (official_ > 0.0) { vec3 leg_ = position + sleeveMove; trousers(leg_, ${n}, official_, uv2.y < 0.5); sleeveMove = leg_ - position; }`

/** The vertex shader: `pars` before main, `main` once objectNormal is there, then `sleeveMove` is added to `transformed`. */
export function sleeveGlsl(slot: number, s: Pick<Sleeves, 'poses' | 'trunk'>): { pars: string; main: string } {
  return {
    pars: `
attribute float sleeve;
attribute float trunk;
varying float vFold;
varying vec3 vCrease;
uniform highp sampler2D tSleeves;
${swingGlsl((slot + SLEEVE_SLOTS / 4) * 4, slot * 4 - PRESS_SLOTS + 2)}
${TROUSER_GLSL}
${CREASE_GLSL}
vec4 sleeveTexel(int i) { return texelFetch(tSleeves, ivec2(i % ${WIDE}, i / ${WIDE}), 0); }
float goalieHere() { float hard_ = swingAt(boneTexture, ${(slot + SLEEVE_SLOTS / 4) * 4}).w; return step(0.5, hard_) * step(hard_, 0.9); }
void hangTrunk(mat4 T, inout vec3 move, inout vec3 nrm) {
  // (the creases of a bent arm in the plain sleeve: creases.ts)
  vec2 crook_ = position.x > 0.0 ? T[3].xy : T[3].zw;
  vCrease = vec3(cos(crook_.x), sin(crook_.x), sleeve < 0.5 ? 0.0 : crook_.y * step(0.8, abs(position.x)));
  move += nrm * creaseAt(position, vCrease);
  // (no hollow under a goalie's collar bones either: the block of his chest protector fills it)
  vFold *= 1.0 - goalieHere() * smoothstep(4.6, 4.9, position.y) * smoothstep(1.4, 1.1, abs(position.x));
  if (trunk < 0.5) return;
  vec3 n = vec3(0.0), hung_ = vec3(0.0);
  int row = ${s.trunk?.first ?? 0} + (int(trunk + 0.5) - 1) * ${(s.trunk?.poses.length ?? 0) * 2};
  for (int k = 0; k < 4; k++) if (T[1][k] > 0.0) {
    int i = row + int(T[0][k] + 0.5) * 2;
    vec4 m = T[1][k] * sleeveTexel(i);
    move += m.xyz; vFold += m.w; hung_ += m.xyz;
    n += T[1][k] * sleeveTexel(i + 1).xyz;
  }
  // (a goalie's lies taut over his chest protector: the hollows a skater has beside his chest are not there)
  float taut_ = 0.85 * goalieHere() * max(smoothstep(3.9, 4.4, position.y), smoothstep(-0.05, 0.3, position.z)) * (1.0 - smoothstep(0.72, 0.95, abs(position.x)));
  move -= taut_ * hung_; vFold *= 1.0 - taut_; n *= 1.0 - taut_;
  nrm = normalize(nrm + n);
}
void hangSleeve(mat4 S, out vec3 move, inout vec3 nrm) {
  move = vec3(0.0); vFold = 0.0;
  if (sleeve < 0.5) return;
  bool left = position.x > 0.0;
  vec4 which = left ? S[0] : S[2], share = left ? S[1] : S[3];
  vec3 n = vec3(0.0), plain_ = nrm;
  int row = (int(sleeve + 0.5) - 1) * ${s.poses.length * 2};
  for (int k = 0; k < 4; k++) if (share[k] > 0.0) {
    int i = row + int(which[k] + 0.5) * 2;
    vec4 m = share[k] * sleeveTexel(i);
    move += m.xyz; vFold += m.w;
    n += share[k] * sleeveTexel(i + 1).xyz;
  }
  nrm = normalize(n);
  // where it runs onto a goalie's chest it lies taut over his protector too, or it droops off him in a point when he bends over his pads
  float held_ = 0.85 * goalieHere() * smoothstep(-0.05, 0.25, position.z) * (1.0 - smoothstep(0.85, 1.1, abs(position.x)));
  move *= 1.0 - held_; vFold *= 1.0 - held_; nrm = normalize(mix(nrm, plain_, held_));
  // an official's sleeve narrows to a knit cuff on his bare wrist
  float snug = swingAt(boneTexture, ${(slot + SLEEVE_SLOTS / 4) * 4}).w;
  // (under a half it is a fighter with his gloves off: fightGear.ts has to stay under that, or he is taken for a goalie, and his cuffs stood open round bare wrists. Twice his number is what is meant)
  float bare_ = step(snug, 0.499);
  snug *= (1.0 + bare_) * smoothstep(1.55, 2.3, abs(position.x));
  if (snug > 0.0) {
    vec3 p = position + move, to = vec3(p.x + sign(p.x) * mix(${SNUG.longer.toFixed(3)}, ${SNUG.fighter.toFixed(3)}, bare_) * (1.0 - goalieHere()), ${SNUG.wrist.map((v) => v.toFixed(3)).join(', ')});
    to.yz += (p.yz - to.yz) * ${SNUG.width.toFixed(3)};
    move = mix(p, to, snug) - position;
  }
  // a goalie's catching glove closes over his cuff: the cuff stays inside its gauntlet, short of the pocket
  float in_ = goalieHere() * smoothstep(1.95, 2.25, position.x);
  if (in_ > 0.0) {
    vec3 p = position + move;
    move = mix(p, vec3(min(p.x, 2.1 + 0.15 * (p.x - 2.1)), mix(p.yz, vec2(${SNUG.wrist.join(', ')}), 0.35)), in_) - position;
  }
}`,
    main: `vec3 sleeveMove; hangSleeve(getBoneMatrix(${slot.toFixed(1)}), sleeveMove, objectNormal); hangTrunk(getBoneMatrix(${(slot + 1).toFixed(1)}), sleeveMove, objectNormal); ${legs(slot, 'objectNormal')}`,
  }
}

/** His shadow is cast by the same hung cloth, or the plain sleeve would shade the real one. */
export function sleeveDepth(s: Sleeves, slot: number): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial(), g = sleeveGlsl(slot, s)
  Object.defineProperty(m, 'map', { get: () => null, set: () => {}, configurable: true }) // (as shadowDepth.ts)
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tSleeves = { value: s.tex }
    shader.vertexShader = shader.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  if (sleeve >= 0.0 && (uv2.x < 0.6665 || position.y < 1.9)) transformed += swingCloth(boneTexture, position, sleeveN);').replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\nattribute vec2 uv2;\n${g.pars}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  vec3 sleeveN = vec3(0.0, 1.0, 0.0), sleeveMove; hangSleeve(getBoneMatrix(${slot.toFixed(1)}), sleeveMove, sleeveN); hangTrunk(getBoneMatrix(${(slot + 1).toFixed(1)}), sleeveMove, sleeveN); ${legs(slot, 'sleeveN')} transformed += sleeveMove;`)
  }
  m.customProgramCacheKey = () => `sleeve-depth5-${slot}-${s.poses.length}-${s.trunk?.poses.length ?? 0}`
  return m
}
