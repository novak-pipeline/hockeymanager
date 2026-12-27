/**
 * The moment a man gets the puck: it keeps the speed and the way it came with and settles onto his blade, and the blade reaches for it.
 *
 * The gap between where a loose puck is drawn and his blade (a foot at the median, now and then ten) used to be closed at full force from
 * the first picture: 14 ft/s for every foot, often back the way it had come. Here it is a spring in HIS frame (he skates, the puck goes
 * with him), started at the puck's own speed, and never softer than stops it at the blade: a hard pass is not drawn through the stick.
 */
import { followStep, type Spring } from './springs'

export const GAIN = {
  /** Half the gap in this long (s); a puck coming in fast is stopped quicker, at most this quick. */
  hl: 0.07, hardHl: 0.015,
  /** All of it done by `endS`; from `blendS` on it is handed to the plain carry. */
  blendS: 0.18, endS: 0.36,
  /** Further than this from him it was never his to take in one move (ft). */
  farFt: 20,
  /** The blade goes to the puck for this long (s), by at most this much (ft). */
  reachS: 0.25, reachFt: 1.6,
  /** A touch: held shorter than `touchS` the puck keeps its own path and only the blade moves, up to `touchFt`; from `keepS` on it is a carry. */
  touchS: 0.18, keepS: 0.5, touchFt: 3,
  /** The blade is never sent nearer than this in front of him (ft). */
  nearFt: 2.4
} as const

/** `x`, `z`: the drawn puck from his drawn middle (ft, world axes) and its speed there. */
export interface Take { id: string; at: number; x: Spring; z: Spring; hl: number }

/** Begun as he gets it: the drawn puck, its drawn speed, him and his, and where it is to end up. Null when it is too far off. */
export function startTake(id: string, t: number, puck: { x: number; z: number; vx: number; vz: number }, man: { x: number; z: number; vx: number; vz: number }, goal: { x: number; z: number }): Take | null {
  const x = puck.x - man.x, z = puck.z - man.z
  const gx = goal.x - puck.x, gz = goal.z - puck.z
  const gap = Math.hypot(gx, gz)
  if (gap > GAIN.farFt) return null
  const vx = puck.vx - man.vx, vz = puck.vz - man.vz
  // (a critically damped spring runs past its goal only when it comes in faster than gap times its stiffness)
  const into = gap > 1e-3 ? (vx * gx + vz * gz) / gap : Math.hypot(vx, vz)
  const hl = into > 0 ? Math.min(GAIN.hl, Math.max(GAIN.hardHl, (2 * Math.LN2 * gap) / into)) : GAIN.hl
  return { id, at: t, x: [x, vx], z: [z, vz], hl }
}

/** One picture on: where the puck is drawn (world). `done` once the plain carry has it. */
export function stepTake(s: Take, t: number, dt: number, man: { x: number; z: number }, goal: { x: number; z: number }): { x: number; z: number; done: boolean } {
  followStep(s.x, goal.x - man.x, s.hl, dt)
  followStep(s.z, goal.z - man.z, s.hl, dt)
  const u = Math.min(1, Math.max(0, (t - s.at - GAIN.blendS) / (GAIN.endS - GAIN.blendS)))
  const w = u * u * (3 - 2 * u)
  const x = man.x + s.x[0], z = man.z + s.z[0]
  return { x: x + (goal.x - x) * w, z: z + (goal.z - z) * w, done: u >= 1 }
}

/** How much of a carry it becomes, held `stay` s: 0 a touch, 1 a carry. */
export function keeps(stay: number): number {
  const u = Math.min(1, Math.max(0, (stay - GAIN.touchS) / (GAIN.keepS - GAIN.touchS)))
  return u * u * (3 - 2 * u)
}

/** How far (ft) his blade goes from its own spot towards the drawn puck, `gap` away, `age` s after he got it; `keep` from keeps(). */
export function takeReach(gap: number, age: number, keep = 1): number {
  const u = Math.min(1, Math.max(0, age / GAIN.reachS))
  return Math.min(gap, GAIN.touchFt + (GAIN.reachFt - GAIN.touchFt) * keep) * (1 - keep * u * u * (3 - 2 * u))
}
