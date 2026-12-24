/**
 * What a glove's hold on the shaft costs the arm: the wrist's bend and twist, a wrist out of reach, an arm folded shut.
 * athlete.ts weighs some sixty holds a man a frame, so this is plain numbers: no objects, no quaternions. The same sums as
 * AthleteRig.holdAt, which still places the arm in the hold that was chosen (holdCost.test.ts holds the two together).
 */
import type * as THREE from 'three'
import type { V3 } from './pose'

export interface HoldRules { faceW: number; wristBend: number; wristTwist: number; minReach: number; foldW: number }

/** One glove in one place: its three axes in the root's frame, then where its wrist goes. */
export const GLOVE = 12

/** Glove `at` in `out`: the hold `R0` turned `d` round the shaft `s` (unit), its palm (hand space) on `T`. */
export function gloveAt(out: Float64Array, at: number, R0: THREE.Quaternion, d: number, s: V3, palm: V3, T: V3): void {
  const { x, y, z, w } = R0, cs = Math.cos(d), sn = Math.sin(d), sx = s.x, sy = s.y, sz = s.z
  const turn = (k: number, vx: number, vy: number, vz: number): void => {
    const on = (sx * vx + sy * vy + sz * vz) * (1 - cs)
    out[at + k] = vx * cs + (sy * vz - sz * vy) * sn + sx * on
    out[at + k + 1] = vy * cs + (sz * vx - sx * vz) * sn + sy * on
    out[at + k + 2] = vz * cs + (sx * vy - sy * vx) * sn + sz * on
  }
  turn(0, 1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w))
  turn(3, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w))
  turn(6, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y))
  for (let k = 0; k < 3; k++) out[at + 9 + k] = (k === 0 ? T.x : k === 1 ? T.y : T.z) - (out[at + k]! * palm.x + out[at + 3 + k]! * palm.y + out[at + 6 + k]! * palm.z)
}

/** The cost of glove `at` for the arm (lengths `a`, `b`) from shoulder `sh`, its elbow drawn toward `pole`; `d` = its turn round the shaft. */
export function holdCost(g: Float64Array, at: number, d: number, sh: V3, pole: V3, a: number, b: number, H: HoldRules): number {
  // the arm to the wrist (pose.ts solveTwoBone)
  const tx = g[at + 9]! - sh.x, ty = g[at + 10]! - sh.y, tz = g[at + 11]! - sh.z
  const far = Math.sqrt(tx * tx + ty * ty + tz * tz)
  let k = far > 1e-6 ? 1 / far : 0
  const dx = tx * k, dy = k ? ty * k : -1, dz = tz * k
  const dist = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, far))
  const cosA = Math.min(1, Math.max(-1, (a * a + dist * dist - b * b) / (2 * a * dist)))
  const h = a * Math.sqrt(Math.max(0, 1 - cosA * cosA))
  const vx = pole.x - sh.x, vy = pole.y - sh.y, vz = pole.z - sh.z
  k = vx * dx + vy * dy + vz * dz
  let px = vx - dx * k, py = vy - dy * k, pz = vz - dz * k, l = Math.sqrt(px * px + py * py + pz * pz)
  if (l < 1e-6) {
    const lean = Math.abs(dy) < 0.9
    px = lean ? -dz : 1; py = 0; pz = lean ? dx : 0
    l = Math.sqrt(px * px + pz * pz)
  }
  let ux = dx * a * cosA + (px / l) * h, uy = dy * a * cosA + (py / l) * h, uz = dz * a * cosA + (pz / l) * h
  let fx = dx * dist - ux, fy = dy * dist - uy, fz = dz * dist - uz
  l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1
  ux /= l; uy /= l; uz /= l
  l = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1
  fx /= l; fy /= l; fz /= l
  // the forearm's frame (AthleteRig.aimArm)
  k = vx * ux + vy * uy + vz * uz
  let ax = ux * k - vx, ay = uy * k - vy, az = uz * k - vz
  l = Math.sqrt(ax * ax + ay * ay + az * az)
  if (l < 1e-6) {
    ax = -ux * uz; ay = -uy * uz; az = 1 - uz * uz
    l = Math.sqrt(ax * ax + ay * ay + az * az)
  }
  k = fx * ux + fy * uy + fz * uz
  const steady = 0.08 / (l || 1)
  let zx = fx - ux * k + ax * steady, zy = fy - uy * k + ay * steady, zz = fz - uz * k + az * steady
  l = Math.sqrt(zx * zx + zy * zy + zz * zz)
  if (l < 1e-6) { zx = ax; zy = ay; zz = az; l = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1 }
  zx /= l; zy /= l; zz /= l
  let xx = uz * zy - uy * zz, xy = ux * zz - uz * zx, xz = uy * zx - ux * zy
  l = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1
  xx /= l; xy /= l; xz /= l
  let wx = xz * fy - xy * fz, wy = xx * fz - xz * fx, wz = xy * fx - xx * fy
  l = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1
  wx /= l; wy /= l; wz /= l
  // the glove seen from the forearm: how far its own axis leans off the forearm's (bend), and its turn about that (twist)
  const bend = Math.acos(Math.min(1, Math.max(-1, -(fx * g[at + 3]! + fy * g[at + 4]! + fz * g[at + 5]!))))
  const m00 = xx * g[at]! + xy * g[at + 1]! + xz * g[at + 2]!, m22 = wx * g[at + 6]! + wy * g[at + 7]! + wz * g[at + 8]!
  const m02 = xx * g[at + 6]! + xy * g[at + 7]! + xz * g[at + 8]!, m20 = wx * g[at]! + wy * g[at + 1]! + wz * g[at + 2]!
  const twist = Math.abs(Math.atan2(m02 - m20, m00 + m22))
  return Math.max(0, H.minReach * (a + b) - far) * H.foldW + Math.abs(dist - far) * 8 + bend + twist * 0.35 + Math.abs(d) * H.faceW +
    Math.max(0, bend - H.wristBend) * 3 + Math.max(0, twist - H.wristTwist) * 3
}
