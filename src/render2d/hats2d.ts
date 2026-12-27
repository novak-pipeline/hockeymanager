/** The hats of a hat trick on the 2D rink, seen from above: the ones lying there under the men, the ones in the air over them. */
import type { Graphics } from 'pixi.js'
import { HAT_CLOTH, hatAt, type HatNight, type HatPose } from './hats'

const pose: HatPose = { x: 0, y: 0, z: 0, yaw: 0, tilt: 0, air: false }

export function drawHats(night: HatNight | null, t: number, clubs: readonly number[], ice: Graphics, air: Graphics, at: { x(n: number): number; y(n: number): number; ft: number }): void {
  const now = night?.at(t) ?? null
  if (!now && !ice.visible) return
  ice.clear()
  air.clear()
  ice.visible = air.visible = now !== null
  if (!now) return
  const cloth = (i: number): number => (i < 6 ? clubs[i < 3 ? 0 : 1] ?? 0x222222 : HAT_CLOTH[(i - 6) % HAT_CLOTH.length]!)
  for (const h of now.hats) {
    const p = hatAt(h, now.trick, t, pose)
    if (!p) continue
    const g = p.air ? air : ice
    // (nearer the eye the higher it is)
    const r = Math.max(2.6, at.ft * 0.75) * h.size * (1 + p.y * 0.035)
    const [x, y] = [at.x(p.x / 100), at.y(p.z / 42.5)]
    if (p.air) ice.circle(at.x(p.x / 100) + p.y * 0.25, y + p.y * 0.35, r * 0.8).fill({ color: 0x000000, alpha: 0.12 })
    if (h.kind === 'cap') g.circle(x + Math.sin(p.yaw) * r * 0.75, y + Math.cos(p.yaw) * r * 0.75, r * 0.72).fill(cloth(h.second))
    g.circle(x, y, r).fill(cloth(h.colour)).stroke({ color: 0x0c1016, width: 0.8, alpha: 0.6 })
    if (h.kind === 'toque') g.circle(x, y, r * 0.36).fill(cloth(h.second))
  }
}
