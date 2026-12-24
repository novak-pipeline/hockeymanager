/**
 * The four officials (owner, 2026-12-07: "refs need to be fixed in general lots of bugs with them"): two linesmen
 * and two referees, where a real crew stands. Pure (no THREE): the renderer skates each one to his spot
 * (rink3dRenderer updateOfficials) and turns his head after the puck.
 *
 * World feet: x along the rink (goal lines at +-89, blue lines at +-25), z across it (benches on +z).
 *  - Linesmen own a blue line each and work opposite boards: L1 the -x half from the far boards (-z), L2 the +x
 *    half from the bench side (+z). With the puck in a zone its linesman stands at that blue line, just outside
 *    it, and the other drops back to the red line (icing); in the neutral zone each holds his half.
 *  - Referees own an end each and work opposite boards: R1 the -x end from the far boards, R2 the +x end from
 *    the bench side. With the puck in his end a referee is DEEP, at the goal line by the boards (never in front
 *    of the net), and the other trails at the blue line he is coming toward; in the neutral zone both hang back
 *    either side of the play, near the boards.
 *  - A faceoff: the linesman of that half drops it (the renderer's faceoff code), the rest stand off the circle
 *    on their boards: nobody else crowds the dot.
 * Every spot is then pushed clear of the skaters (`clearSpot`) and kept inside the boards.
 */
import { clampToRink } from './math'

export type OfficialRole = 'L1' | 'L2' | 'R1' | 'R2'
export interface Spot { x: number; z: number }

export const OFFICIALS = {
  blueX: 25,
  goalX: 89,
  /** Off the boards (ft): linesmen along the side boards, referees by the goal line (the corner curves in there). */
  linesZ: 38.5,
  refZ: 37,
  deepX: 86,
  deepZ: 31,
  /** A linesman stands this far outside his blue line (ft), the trailing referee this far out from it. */
  lineOut: 1.5,
  trailOut: 6,
  /** Neutral zone: each referee this far either side of the puck (ft), never past these. */
  hangX: 26,
  hangMax: 62,
  /** Off the dot at a faceoff (ft): nobody but the man dropping it is nearer. */
  dotClear: 17,
  /** Clear of any skater (ft) and of a man lying on the ice. */
  clearFt: 5,
  lyingFt: 2.6,
} as const

/** Where each official stands for the puck at x = px (along the rink); `dot` = the faceoff about to be dropped (the dropping linesman is placed by the renderer). */
export function officialSpots(px: number, dot: Spot | null): Record<OfficialRole, Spot> {
  const O = OFFICIALS
  const ax = dot ? dot.x : px
  const zone = ax < -O.blueX ? -1 : ax > O.blueX ? 1 : 0
  let l1: Spot
  let l2: Spot
  if (zone < 0) {
    l1 = { x: -(O.blueX - O.lineOut), z: -O.linesZ }
    l2 = { x: -2, z: O.linesZ }
  } else if (zone > 0) {
    l2 = { x: O.blueX - O.lineOut, z: O.linesZ }
    l1 = { x: 2, z: -O.linesZ }
  } else {
    l1 = { x: Math.min(-4, Math.max(-(O.blueX - O.lineOut), ax - 10)), z: -O.linesZ }
    l2 = { x: Math.max(4, Math.min(O.blueX - O.lineOut, ax + 10)), z: O.linesZ }
  }
  let r1: Spot
  let r2: Spot
  if (zone < 0) {
    r1 = { x: -O.deepX, z: -O.deepZ }
    r2 = { x: -(O.blueX + O.trailOut), z: O.refZ }
  } else if (zone > 0) {
    r2 = { x: O.deepX, z: O.deepZ }
    r1 = { x: O.blueX + O.trailOut, z: -O.refZ }
  } else {
    r1 = { x: Math.max(-O.hangMax, ax - O.hangX), z: -O.refZ }
    r2 = { x: Math.min(O.hangMax, ax + O.hangX), z: O.refZ }
  }
  const out = { L1: l1, L2: l2, R1: r1, R2: r2 }
  if (dot) for (const k of ['L1', 'L2', 'R1', 'R2'] as const) out[k] = offDot(out[k], dot, O.dotClear)
  return out
}

/** Pushed out of a circle round the dot, along the boards (an official backs off along his own side). */
function offDot(s: Spot, dot: Spot, r: number): Spot {
  const dx = s.x - dot.x
  const dz = s.z - dot.z
  if (dx * dx + dz * dz >= r * r) return s
  // slide along x (his boards) until he is outside: the side he is already on, toward centre ice when level
  const along = Math.sqrt(Math.max(0, r * r - dz * dz))
  const sx = Math.abs(dx) > 0.5 ? Math.sign(dx) : -Math.sign(dot.x) || 1
  return { x: dot.x + sx * along, z: s.z }
}

/**
 * A spot pushed clear of the skaters (`bodies`, upright) and of anyone lying on the ice (`lying`), then kept
 * inside the boards. A few relaxation passes: the push from one man never puts him on another.
 */
export function clearSpot(s: Spot, bodies: readonly Spot[], lying: readonly Spot[], inset = 2): Spot {
  let x = s.x
  let z = s.z
  for (let it = 0; it < 4; it++) {
    let moved = false
    for (const [pts, r] of [[bodies, OFFICIALS.clearFt], [lying, OFFICIALS.lyingFt]] as const) {
      for (const p of pts) {
        const dx = x - p.x
        const dz = z - p.z
        const d = Math.hypot(dx, dz)
        if (d >= r) continue
        // (dead on top of him: away from centre ice, toward the boards he works)
        const nx = d > 1e-3 ? dx / d : 0
        const nz = d > 1e-3 ? dz / d : Math.sign(z) || 1
        x += nx * (r - d)
        z += nz * (r - d)
        moved = true
      }
    }
    const c = clampToRink(x, z, inset)
    // (pushed into the boards and held there: he slides along them instead, away from the man)
    if (moved && Math.hypot(c.x - x, c.z - z) > 0.05) {
      for (const p of bodies) {
        const dz = c.z - p.z
        const d = Math.hypot(c.x - p.x, dz)
        if (d >= OFFICIALS.clearFt) continue
        const need = Math.sqrt(Math.max(0, OFFICIALS.clearFt * OFFICIALS.clearFt - dz * dz))
        c.x = p.x + (c.x >= p.x ? 1 : -1) * need
      }
    }
    x = c.x
    z = c.z
    if (!moved) break
  }
  return { x, z }
}

/** The facing a renderer angle `a` (atan2(dx, dz)) is in the sim's convention, for updatePose's simFacing. */
export function simFacingOf(a: number): number {
  return Math.PI / 2 - a
}

/** How hard an official pushes off (ft/s²), and over how long his drawn speed is smoothed (s: updatePose). */
const OFFICIAL_PUSH = 26
const SPEED_LAG_S = 0.12
/** The fastest he may go this step toward (dx, dz): what he already carries that way, plus one push. */
export function officialSpeed(vx: number, vz: number, dx: number, dz: number): number {
  const d = Math.hypot(dx, dz) || 1
  return Math.max(0, (vx * dx + vz * dz) / d) + OFFICIAL_PUSH * SPEED_LAG_S
}
