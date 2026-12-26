import type { AthleteTemplate } from './gltfAthlete'

/** Resize the rigid boot once in the render template. Keep the runner
 * on the ice and taper into the shin above the ankle. Units are feet. */
export function fitBoot(t: AthleteTemplate, joint: number, ankle: { x: number; y: number; z: number }): void {
  const { position: p, normal: n, skinIndex, skinWeight } = t
  // The raised tendon guard projects behind the heel. Size the lower
  // shell only, measuring the rigid vertices in the unposed template.
  let heel = Infinity
  let toe = -Infinity
  for (let i = 0; i < p.count; i++) {
    if (skinIndex.getX(i) !== joint || skinWeight.getX(i) < 0.9 || p.getY(i) >= ankle.y) continue
    heel = Math.min(heel, p.getZ(i))
    toe = Math.max(toe, p.getZ(i))
  }
  const lengthM = (toe - heel) * 0.3048
  if (lengthM <= 0.30) return
  const trim = 1 - 0.296 / lengthM
  for (let i = 0; i < p.count; i++) {
    if (skinIndex.getX(i) !== joint) continue
    const y = p.getY(i)
    const w = skinWeight.getX(i) * Math.min(1, Math.max(0, 1 - (y - ankle.y) / 0.36))
    const sx = 1 - 0.12 * w
    const sz = 1 - trim * w
    const dy = Math.min(y * 0.32, Math.max(0, ankle.y - y) * 0.17)
    p.setXYZ(i, ankle.x + (p.getX(i) - ankle.x) * sx, y - w * dy, ankle.z + (p.getZ(i) - ankle.z) * sz)
    const nx = n.getX(i) / sx
    const ny = n.getY(i)
    const nz = n.getZ(i) / sz
    const length = Math.hypot(nx, ny, nz) || 1
    n.setXYZ(i, nx / length, ny / length, nz / length)
  }
}

/**
 * The goalie's skates were bound to our skeleton with their toes up: heel on the ice, the runner climbing three tenths of a foot to its
 * end, so he stood on his heels in every stance. Turned level about the ankle once, in the template, as far as each point goes with
 * the foot. `under` = how far the runner is below the ankle afterwards (the ice, in a stance).
 */
export function levelBoot(t: AthleteTemplate, joint: number, ankle: { x: number; y: number; z: number }, under = ankle.y): number {
  const { position: p, normal: n, skinIndex, skinWeight } = t
  const share = (i: number): number => { let w = 0; for (let k = 0; k < skinIndex.itemSize; k++) if (skinIndex.getComponent(i, k) === joint) w += skinWeight.getComponent(i, k); return w }
  const on: Array<[number, number]> = []
  let z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < p.count; i++) {
    const w = share(i)
    if (w <= 0) continue
    on.push([i, w])
    if (w > 0.9 && p.getY(i) < ankle.y - 0.35) { z0 = Math.min(z0, p.getZ(i)); z1 = Math.max(z1, p.getZ(i)) }
  }
  // the bottom of the runner: the lowest point of each piece of its length, and the line most of them are on (a gap in the holder is not)
  const low: Array<[number, number]> = Array.from({ length: 24 }, () => [0, Infinity])
  for (const [i, w] of on) {
    const k = Math.floor(((p.getZ(i) - z0) / (z1 - z0)) * 24)
    if (w > 0.9 && k >= 0 && k < 24 && p.getY(i) < low[k]![1]) low[k] = [p.getZ(i), p.getY(i)]
  }
  const run = low.slice(2, 22).filter((q) => Number.isFinite(q[1]))
  if (run.length < 6) return 0
  const mid = (a: number[]): number => a.sort((x, y) => x - y)[a.length >> 1]!
  const slope = mid(run.flatMap((a, k) => run.slice(k + 1).filter((b) => Math.abs(b[0] - a[0]) > 0.1).map((b) => (b[1] - a[1]) / (b[0] - a[0]))))
  const mz = ankle.z, my = mid(run.map((q) => q[1] - slope * (q[0] - ankle.z)))
  const tip = Math.atan(slope), c = Math.cos(tip), s = Math.sin(tip)
  const drop = -under - ((my - ankle.y) * c - (mz - ankle.z) * s)
  for (const [i, w] of on) {
    const y = p.getY(i) - ankle.y, z = p.getZ(i) - ankle.z
    p.setXYZ(i, p.getX(i), ankle.y + y + (y * c - z * s + drop - y) * w, ankle.z + z + (z * c + y * s - z) * w)
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), my1 = ny + (ny * c - nz * s - ny) * w, mz1 = nz + (nz * c + ny * s - nz) * w, l = Math.hypot(nx, my1, mz1) || 1
    n.setXYZ(i, nx / l, my1 / l, mz1 / l)
  }
  return tip
}
