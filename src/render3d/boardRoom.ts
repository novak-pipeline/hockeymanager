/** Resolve overlapping board-side skater targets before the render followers run. */
import { clampToRink } from './math'

interface Skater { id: string; x: number; z: number }

export function boardRoom(men: Skater[]): Map<string, { dx: number; dz: number }> {
  const offsets = new Map<string, { dx: number; dz: number }>()
  const points = men.map(({ x, z }) => ({ x, z }))
  for (let pass = 0; pass < 5; pass++) {
    let moved = false
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!
      for (let j = i + 1; j < points.length; j++) {
        const b = points[j]!
        const dx = b.x - a.x, dz = b.z - a.z
        if (Math.abs(dx) >= 2.85 || Math.abs(dz) >= 2.85) continue
        const wall = Math.hypot(Math.max(0, Math.abs((a.x + b.x) / 2) - 72), Math.max(0, Math.abs((a.z + b.z) / 2) - 14.5))
        const gap = 2.85 * Math.min(1, Math.max(0, (wall - 16) / 3))
        const d = Math.hypot(dx, dz)
        if (d >= gap - 0.001) continue
        const push = (gap - d) / 2
        const x = d ? dx / d : Math.abs(a.x) > 95 ? 0 : 1
        const z = d ? dz / d : 1 - x
        Object.assign(a, clampToRink(a.x - push * x, a.z - push * z, 1))
        Object.assign(b, clampToRink(b.x + push * x, b.z + push * z, 1))
        moved = true
      }
    }
    if (!moved) break
  }
  points.forEach(({ x, z }, i) => {
    const m = men[i]!
    if (x !== m.x || z !== m.z) offsets.set(m.id, { dx: x - m.x, dz: z - m.z })
  })
  return offsets
}
