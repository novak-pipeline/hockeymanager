/**
 * The catching glove's web: the model has two open gaps beside its middle strap that the crowd showed through. When the game loads
 * two small ovals of laced leather (goalieGear.ts paints them) are put there, hung on the glove hand.
 */
import * as THREE from 'three'
import { BONE_NAMES } from './athlete'
import type { AthleteTemplate } from './gltfAthlete'

/** Rest pose, ft: the middle of each oval and its two half axes. Wider than the gap, or the arena shows through in a pale line beside it. */
export const WEB = [
  { at: [0.44, 2.84, 0.50], along: [-0.176, -0.154, 0.165], across: [0.043, -0.127, -0.084] },
  { at: [0.58, 2.68, 0.27], along: [-0.125, -0.21, 0.09], across: [0.072, -0.072, -0.091] },
] as const
const ROUND = 10
/** Where on the gear sheet the laces are painted: middle and half size (u, v up). */
const LACED = { at: [0.958, 0.6315], half: [0.0235, 0.0098] } as const

/** His gear with the web in it: `today` itself is left alone. Two sides, so it shows from the back too. */
export function withWeb(today: AthleteTemplate): AthleteTemplate {
  const had = today.position.count, gear = today.groups?.find((g) => g.group === 'gear')
  if (!gear || gear.start + gear.count !== had) return today
  const more = WEB.length * ROUND * 2 * 3, n = had + more
  const grow = <A extends Float32Array | Uint16Array>(from: ArrayLike<number>, size: number, to: A): A => { for (let i = 0; i < had * size; i++) to[i] = from[i]!; return to }
  const position = grow(today.position.array, 3, new Float32Array(n * 3)), normal = grow(today.normal.array, 3, new Float32Array(n * 3)), uv = grow(today.uvLocal, 2, new Float32Array(n * 2))
  const bone = grow(today.skinIndex.array, 4, new Uint16Array(n * 4)), weight = new Float32Array(n * 4), hand = BONE_NAMES.indexOf('hand_L')
  for (let i = 0; i < had; i++) for (let k = 0; k < 4; k++) weight[i * 4 + k] = today.skinWeight.getComponent(i, k)
  let at = had
  for (const w of WEB) {
    const L = new THREE.Vector3(...w.along), W = new THREE.Vector3(...w.across), up = L.clone().cross(W).normalize()
    const put = (s: number, t: number, side: number): void => {
      for (let c = 0; c < 3; c++) { position[at * 3 + c] = w.at[c]! + L.getComponent(c) * s + W.getComponent(c) * t; normal[at * 3 + c] = up.getComponent(c) * side }
      uv[at * 2] = LACED.at[0] + LACED.half[0] * s; uv[at * 2 + 1] = LACED.at[1] + LACED.half[1] * t
      bone[at * 4] = hand; weight[at * 4] = 1
      at++
    }
    for (let k = 0; k < ROUND; k++) for (const side of [1, -1]) {
      const a = (k + (side > 0 ? 0 : 1)) / ROUND * Math.PI * 2, b = (k + (side > 0 ? 1 : 0)) / ROUND * Math.PI * 2
      put(0, 0, side); put(Math.cos(a), Math.sin(a), side); put(Math.cos(b), Math.sin(b), side)
    }
  }
  return {
    ...today, position: new THREE.BufferAttribute(position, 3), normal: new THREE.BufferAttribute(normal, 3), uvLocal: uv,
    skinIndex: new THREE.BufferAttribute(bone, 4), skinWeight: new THREE.BufferAttribute(weight, 4),
    groups: today.groups!.map((g) => (g === gear ? { ...g, count: g.count + more } : g)), triangles: today.triangles + more / 3,
  }
}
