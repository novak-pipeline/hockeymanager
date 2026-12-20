import { clampToRink } from './math'

/** A captured carrier may reach toward the blade by at most one foot from the sim. */
export function carryShare(dx: number, dz: number): number {
  return 1 / Math.max(1, Math.hypot(dx, dz))
}

/** A tracker offset can outlive a pickup. Limit the final point as well as the target.
 * At rounded corners the sim point itself can be beyond the boards. Interpolate inside
 * the convex rink from the nearest legal point to the candidate, up to the one-foot limit. */
export function carryPoint(x: number, z: number, simX: number, simZ: number, radius: number): { x: number; z: number } {
  const dx = x - simX, dz = z - simZ
  const share = carryShare(dx, dz)
  const c = clampToRink(simX + dx * share, simZ + dz * share)
  if ((c.x - simX) ** 2 + (c.z - simZ) ** 2 <= 1 + 1e-9) return c
  const near = clampToRink(simX, simZ, radius)
  const a = near.x - simX, b = near.z - simZ
  const room = 1 - a * a - b * b
  if (room <= 0) return near
  const u = c.x - near.x, v = c.z - near.z
  const dot = a * u + b * v
  const len2 = u * u + v * v
  const k = (Math.sqrt(dot * dot + len2 * room) - dot) / len2
  return { x: near.x + k * u, z: near.z + k * v }
}
