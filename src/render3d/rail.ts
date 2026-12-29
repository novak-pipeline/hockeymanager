/**
 * The top of the bench boards as an arm meets it (docs/handoff/arms.md): what a man standing there leans on, and what no arm goes
 * through. Read by the pose (benchArms.ts) and by the drawn man, who picks his own elbow (follow.ts).
 */
import * as THREE from 'three'

/** A point in the middle of the top, and the way across it to the ice (level), both in the space the arm is in. */
export interface Rail { at: THREE.Vector3; across: THREE.Vector3 }
/** From the middle of the top (ft): to the front, to the back, and back to the far edge of the shelf with the bottles behind it (arena.ts, arenaFit.ts). */
export const TOP = { front: 0.5, back: 0.33, shelf: 1.1 } as const
/** How high the middle of a wrist, and of the arm at the elbow, lies over what it rests on (ft): a glove and a hung sleeve are thick. */
export const RAIL = 0.32, THICK = 0.42

/** How deep an arm is in the boards (ft, negative = clear): its lower half from the shoulder down, and the forearm. */
export function inRail(b: Rail, S: THREE.Vector3, E: THREE.Vector3, W: THREE.Vector3): number {
  let most = -Infinity
  const at = (p: THREE.Vector3, q: THREE.Vector3, k: number, thick: number): void => {
    const x = p.x + (q.x - p.x) * k - b.at.x, y = p.y + (q.y - p.y) * k - b.at.y, z = p.z + (q.z - p.z) * k - b.at.z, a = x * b.across.x + z * b.across.z
    most = Math.max(most, Math.min(thick - y, a + TOP.back + thick, TOP.front + thick - a))
  }
  for (let i = 0; i <= 10; i++) { at(E, W, i / 10, THICK + (RAIL - THICK) * (i / 10)); if (i > 4) at(S, E, i / 10, THICK) }
  return most
}
/**
 * How far an elbow turns round the line from shoulder to wrist to be out of the boards: no further than it takes, or to where it is
 * least deep, `far` at most. `deep(k)` = how deep it is turned by `k`; `way` = from hanging
 * out to his own side and up (1 for a left arm, -1 for a right one: whichever way was shorter changed from one picture to the next).
 */
export function turnClear(deep: (k: number) => number, way: 1 | -1, far = 2.4): number {
  let k = 0, bad = 0, best = 0, least = deep(0)
  if (least <= 0) return 0
  while (least > 0 && k < far) { k += 0.08; const d = deep(way * k); if (d < least) { least = d; best = k; bad = k - 0.08 } }
  if (least <= 0) for (let i = 0; i < 6; i++) { const m = (best + bad) / 2; if (deep(way * m) > 0) bad = m; else best = m }
  return way * best
}
