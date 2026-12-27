/**
 * A goalie's chest and arm protector under his sweater: a broad square block with the arms coming out of it, the cloth hanging
 * straight off it. His sweater is the skater's, so when the game loads its points are moved out at the flanks and the four
 * corners. The bones stay where they are. Rest pose: feet, y up, z ahead, arms straight out along x.
 */
/** Ft: `flank` = wider on each side; `front`, `back` = corners pushed out; `breast` = upper chest forward; `shoulder` = up; `arm` = upper sleeve thicker (share). */
export const CHEST = { flank: 0.19, front: 0.17, back: 0.07, breast: 0.13, shoulder: 0.07, arm: 0.15 }

const ease = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

/** One point of the sweater, moved in place at `at` (index of its x). The middle keeps its width: crest, name and number stay round. */
export function squareOff(p: Float32Array, at: number): void {
  const x = p[at]!, y = p[at + 1]!, z = p[at + 2]!, side = Math.sign(x), out = Math.abs(x)
  // the block: all of him below the armpit, above it only as far as the shoulder; nothing at the collar
  const trunk = Math.max(1 - ease(0.8, 1.35, out), 1 - ease(4.35, 4.7, y)) * (1 - ease(5.1, 5.4, y) * (1 - ease(0.4, 0.7, out)))
  const mid = z - 0.05, corner = ease(0.3, 0.68, out) * trunk * Math.max(-1, Math.min(1, mid / 0.35))
  p[at] = x + side * CHEST.flank * ease(0.28, 0.8, out) * trunk
  p[at + 2] = z + corner * (mid > 0 ? CHEST.front : CHEST.back)
    + CHEST.breast * ease(4.3, 4.85, y) * (1 - ease(4.95, 5.35, y)) * ease(-0.1, 0.3, z) * (1 - ease(0.8, 1.2, out))
  p[at + 1] = y + CHEST.shoulder * ease(0.4, 0.75, out) * (1 - ease(1.15, 1.6, out)) * ease(4.95, 5.25, y)
  // the arm out of it: thick at the shoulder, his own size again below the elbow
  const thick = CHEST.arm * ease(0.85, 1.15, out) * (1 - ease(1.45, 2.0, out)) * ease(4.45, 4.65, y)
  p[at + 1]! += (p[at + 1]! - 4.95) * thick
  p[at + 2]! += (p[at + 2]! + 0.17) * thick
}

/** The same for a run of points, their normals turned with the surface (what a small step along it becomes). */
export function squareChest(position: Float32Array, normal: Float32Array, start: number, count: number, wears: (i: number) => boolean): void {
  const q = new Float32Array(9), h = 0.01
  for (let i = start; i < start + count; i++) {
    if (!wears(i)) continue
    const n = [normal[i * 3]!, normal[i * 3 + 1]!, normal[i * 3 + 2]!]
    // two directions along the cloth
    const u = cross(n, Math.abs(n[0]!) < 0.7 ? [1, 0, 0] : [0, 1, 0]), v = cross(n, u)
    for (let c = 0; c < 3; c++) { const p = position[i * 3 + c]!; q[c] = p; q[3 + c] = p + u[c]! * h; q[6 + c] = p + v[c]! * h }
    squareOff(q, 0); squareOff(q, 3); squareOff(q, 6)
    const to = cross([q[3]! - q[0]!, q[4]! - q[1]!, q[5]! - q[2]!], [q[6]! - q[0]!, q[7]! - q[1]!, q[8]! - q[2]!]), long = Math.hypot(...to) || 1
    for (let c = 0; c < 3; c++) { position[i * 3 + c] = q[c]!; normal[i * 3 + c] = to[c]! / long }
  }
}
const cross = (a: readonly number[], b: readonly number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!]
