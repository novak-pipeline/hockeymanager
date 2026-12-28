/**
 * What the walk of the man in the suit is judged by (honoured.test.ts, and the picture page): how much of his trousers has come through his jacket, how his
 * feet and knees go. Measured on the cloth and the bones as they are drawn.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'

/** How many points of his trousers are outside his jacket now, and by how much at the worst (ft). */
export function through(suit: THREE.SkinnedMesh, rig: AthleteRig): { points: number; worst: number } {
  const g = suit.geometry, { jacket, legs } = g.userData.parts as Record<string, Array<[number, number]>>, B = 90, bins: number[][] = Array.from({ length: B }, () => [])
  const c = suit.worldToLocal(new THREE.Vector3().setFromMatrixPosition(rig.bones.hips.matrixWorld)), at = new Map<number, THREE.Vector3>(), P = g.getAttribute('position'), idx = g.index!
  suit.skeleton.update()
  const point = (i: number): THREE.Vector3 => { let v = at.get(i); if (!v) { v = suit.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(P, i)); v.x -= c.x; v.z -= c.z; at.set(i, v) } return v }
  const bin = (v: THREE.Vector3): number => Math.floor(((Math.atan2(v.z, v.x) / (2 * Math.PI) + 1) % 1) * B)
  const inPart = (i: number, p: Array<[number, number]>): boolean => p.some(([a, b]) => i >= a && i < b), top = c.y + 0.3
  for (let k = 0; k < idx.count; k += 3) {
    const t = [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)]
    if (!inPart(t[0]!, jacket!)) continue
    const v = t.map(point)
    if (v.every((q) => q.y > top)) continue
    const on = [...new Set(v.map(bin))].sort((a, b) => a - b), lo = on[0]!, hi = on.at(-1)!
    if (hi - lo > B / 2) for (const b of on) bins[b]!.push(k); else for (let b = Math.max(0, lo - 1); b <= Math.min(B - 1, hi + 1); b++) bins[b]!.push(k)
  }
  let points = 0, worst = 0
  const ray = new THREE.Ray(), hit = new THREE.Vector3()
  for (const [a, b] of legs!) for (let i = a; i < b; i++) {
    const v = point(i)
    if (v.y > c.y + 0.1 || v.y < c.y - 0.75) continue
    const r = Math.hypot(v.x, v.z)
    ray.origin.set(0, v.y, 0); ray.direction.set(v.x / r, 0, v.z / r)
    let near = Infinity
    for (const k of bins[bin(v)]!) if (ray.intersectTriangle(point(idx.getX(k)), point(idx.getX(k + 1)), point(idx.getX(k + 2)), false, hit)) near = Math.min(near, Math.hypot(hit.x, hit.z))
    if (near < r - 1e-4) { points++; worst = Math.max(worst, r - near) }
  }
  return { points, worst }
}

/** How he goes at this moment, off his bones: `apart` between his ankles across the way he faces (ft); for each leg how far its knee is outside the line from hip to ankle seen from the front (ft, - = inside), how far the knee is bent, and where the shoe is. */
export interface Gait { apart: number; L: Leg; R: Leg }
export interface Leg { out: number; bend: number; foot: THREE.Vector3; tip: number; /** Heel and toe on the ground, in the building. */ heel: THREE.Vector3; toe: THREE.Vector3 }
export function gait(rig: AthleteRig, B: { ankle: number; toe: number; heel: number }): Gait {
  const at = (n: 'thigh' | 'shin' | 'foot', h: 'L' | 'R'): THREE.Vector3 => rig.root.worldToLocal(new THREE.Vector3().setFromMatrixPosition(rig.bones[`${n}_${h}`].matrixWorld))
  const leg = (h: 'L' | 'R'): Leg => {
    const H = at('thigh', h), K = at('shin', h), A = at('foot', h), k = (K.y - A.y) / (H.y - A.y), q = rig.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rig.bones[`foot_${h}`].getWorldQuaternion(new THREE.Quaternion())), ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(q)
    const sole = (z: number): THREE.Vector3 => rig.bones[`foot_${h}`].localToWorld(new THREE.Vector3(0, -B.ankle, z))
    return { out: (h === 'L' ? 1 : -1) * (K.x - (A.x + (H.x - A.x) * k)), bend: Math.PI - H.clone().sub(K).angleTo(A.clone().sub(K)), foot: rig.root.localToWorld(A.clone()), tip: -Math.asin(ahead.y), heel: sole(-B.heel), toe: sole(B.toe) }
  }
  const L = leg('L'), R = leg('R')
  return { apart: at('foot', 'L').x - at('foot', 'R').x, L, R }
}
