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
