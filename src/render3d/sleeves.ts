/**
 * The new skater's loose sleeves (docs/SKATER-REWORK.md). A cloth simulation hung them over his padded arm in the poses the
 * game uses (scripts/blender/skater/sleeves.py); here the folds of the nearest poses are blended, by where his upper arm and
 * forearm point from his chest and which way is down. follow.ts writes each arm's four poses and their shares into spare bone
 * slots, and the vertex shader moves the cloth before his bones do.
 */
import * as THREE from 'three'
import { PRESS_SLOTS } from './press'
import { swingGlsl } from './swing'

export interface Sleeves {
  /** Per point of the body: its row in the picture plus one, 0 = not a sleeve. */
  at: Uint16Array
  /** Each pose: upper arm, forearm (unit, chest's frame, as a left arm) and down (as DOWN_COUNTS). */
  poses: number[][]
  /** Cloth point by cloth point, pose by pose: how far it moves (ft, before his bones), and which way it faces. */
  tex: THREE.DataTexture
}

/** vec4s after the pressed cloth's: left poses, left shares, right poses, right shares. */
export const SLEEVE_SLOTS = 4
const DOWN_COUNTS = 0.4
/** How near a pose has to be to count (feature space), squared and doubled. */
const NEAR = 2 * 0.2 ** 2
const WIDE = 2048

/** sleeves.py's file: a length, a JSON head, a row number for every point, then half floats. */
export function readSleeves(buf: ArrayBuffer): Sleeves {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { points: number; cloth: number; poses: number; at: number[][] }
  const from = 4 + n, half = from + Math.ceil(head.points / 2) * 4, count = head.cloth * head.poses * 8
  if (buf.byteLength !== half + count * 2) throw new Error('sleeves: file cut short')
  const data = new Uint16Array(WIDE * Math.ceil(count / 4 / WIDE) * 4)
  data.set(new Uint16Array(buf, half, count))
  const tex = new THREE.DataTexture(data, WIDE, data.length / 4 / WIDE, THREE.RGBAFormat, THREE.HalfFloatType)
  tex.needsUpdate = true
  return { at: new Uint16Array(buf, from, head.points), poses: head.at, tex }
}

const best = new Float64Array(5), which = new Int32Array(5)
/** The four nearest poses and their shares (they add up to 1, and one comes in or drops out at a share of nothing). */
export function sleeveShares(poses: number[][], arm: ArrayLike<number>, out: { [i: number]: number }, at: number): void {
  best.fill(Infinity); which.fill(0)
  for (let k = 0; k < poses.length; k++) {
    const p = poses[k]!
    let d = 0, i = 4
    for (let j = 0; j < 9; j++) d += (p[j]! - arm[j]!) ** 2
    if (d >= best[4]!) continue
    for (; i > 0 && best[i - 1]! > d; i--) { best[i] = best[i - 1]!; which[i] = which[i - 1]! }
    best[i] = d; which[i] = k
  }
  const share = (i: number): number => Math.exp((best[0]! - best[i]!) / NEAR), last = share(4)
  let sum = 0
  for (let i = 0; i < 4; i++) sum += share(i) - last
  for (let i = 0; i < 4; i++) { out[at + i] = which[i]!; out[at + 4 + i] = sum > 1e-9 ? (share(i) - last) / sum : i ? 0 : 1 }
}

const X = new THREE.Vector3(), Q = new THREE.Quaternion(), arm = new Float64Array(9)
/** Reads one arm: his shoulder, elbow and wrist, how his chest is turned, and which way is down, all in one space. `s` = 1 left, -1 right. */
export function readArm(s: number, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, chest: THREE.Quaternion, down: THREE.Vector3): Float64Array {
  Q.copy(chest).invert()
  const put = (i: number, v: THREE.Vector3, by: number): void => { v.normalize().applyQuaternion(Q); arm[i] = v.x * s * by; arm[i + 1] = v.y * by; arm[i + 2] = v.z * by }
  put(0, X.subVectors(b, a), 1); put(3, X.subVectors(c, b), 1); put(6, X.copy(down), DOWN_COUNTS)
  return arm
}

/** An official's cuff: his wrist (rest height and depth), how wide the end is against a player's, how much shorter the sleeve (ft). */
const SNUG = { wrist: [5.06, -0.262], width: 0.5, shorter: 0.13 }

/** The vertex shader: `pars` before main, `main` once objectNormal is there, then `sleeveMove` is added to `transformed`. */
export function sleeveGlsl(slot: number, poses: number): { pars: string; main: string } {
  return {
    pars: `
attribute float sleeve;
uniform highp sampler2D tSleeves;
${swingGlsl((slot + SLEEVE_SLOTS / 4) * 4, slot * 4 - PRESS_SLOTS + 2)}
vec4 sleeveTexel(int i) { return texelFetch(tSleeves, ivec2(i % ${WIDE}, i / ${WIDE}), 0); }
void hangSleeve(mat4 S, out vec3 move, inout vec3 nrm) {
  move = vec3(0.0);
  if (sleeve < 0.5) return;
  bool left = position.x > 0.0;
  vec4 which = left ? S[0] : S[2], share = left ? S[1] : S[3];
  vec3 n = vec3(0.0);
  int row = (int(sleeve + 0.5) - 1) * ${poses * 2};
  for (int k = 0; k < 4; k++) if (share[k] > 0.0) {
    int i = row + int(which[k] + 0.5) * 2;
    move += share[k] * sleeveTexel(i).xyz;
    n += share[k] * sleeveTexel(i + 1).xyz;
  }
  nrm = normalize(n);
  // an official's sleeve narrows to a knit cuff on his bare wrist
  float snug = swingAt(boneTexture, ${(slot + SLEEVE_SLOTS / 4) * 4}).w * smoothstep(1.55, 2.3, abs(position.x));
  if (snug > 0.0) {
    vec3 p = position + move, to = vec3(p.x - sign(p.x) * ${SNUG.shorter.toFixed(3)}, ${SNUG.wrist.map((v) => v.toFixed(3)).join(', ')});
    to.yz += (p.yz - to.yz) * ${SNUG.width.toFixed(3)};
    move = mix(p, to, snug) - position;
  }
}`,
    main: `vec3 sleeveMove; hangSleeve(getBoneMatrix(${slot.toFixed(1)}), sleeveMove, objectNormal);`,
  }
}

/** His shadow is cast by the same hung cloth, or the plain sleeve would shade the real one. */
export function sleeveDepth(s: Sleeves, slot: number): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial(), g = sleeveGlsl(slot, s.poses.length)
  Object.defineProperty(m, 'map', { get: () => null, set: () => {}, configurable: true }) // (as shadowDepth.ts)
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tSleeves = { value: s.tex }
    shader.vertexShader = shader.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  if (sleeve >= 0.0 && (uv2.x < 0.6665 || position.y < 1.9)) transformed += swingCloth(boneTexture, position, sleeveN);').replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\nattribute vec2 uv2;\n${g.pars}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n  vec3 sleeveN = vec3(0.0, 1.0, 0.0), sleeveMove; hangSleeve(getBoneMatrix(${slot.toFixed(1)}), sleeveMove, sleeveN); transformed += sleeveMove;`)
  }
  m.customProgramCacheKey = () => `sleeve-depth-${slot}-${s.poses.length}`
  return m
}
