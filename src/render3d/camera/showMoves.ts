/**
 * Camera moves for a dark house (the pregame show, job 8), in the shape its shots take: seconds into the part and 0..1 of the
 * shot in, a pose out. Pure; every lens is clear of the stands, the boards and the scoreboard over centre ice.
 */
import type { CamPose } from './project'

export type ShowMove = (s: number, u: number) => CamPose
export type Track = (s: number) => { x: number; z: number }

const mix = (a: number, b: number, k: number): number => a + (b - a) * k
/** Sets off and arrives without a jerk. */
const eased = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }

/**
 * Wide on the light show: round the bowl between its two decks, a third of the way from the corner to centre ice, sinking and
 * closing in, so the beams cross in front of the lens and the picture on the ice turns under them. `side` +1 starts by +x.
 */
export function roundTheBowl(side: 1 | -1): ShowMove {
  return (_s, u) => {
    const k = eased(u)
    const a = mix(0.62, 0.12, k)
    return { px: side * Math.sin(a) * 110, py: mix(66, 57, k), pz: -Math.cos(a) * 110, lx: side * mix(-6, 0, k), ly: 0, lz: mix(6, 2, k), fov: mix(44, 38, k) }
  }
}

/**
 * The scoreboard counts the light show in, close; as it reaches nothing the picture falls away from it and opens on the whole
 * bowl, and goes on as roundTheBowl. One move, no cut. `countS` = when it lets go, `secs` = the whole shot.
 */
export function countThenBowl(side: 1 | -1, countS: number, secs: number): ShowMove {
  const bowl = roundTheBowl(side), after = secs - countS
  return (s, u) => {
    const b = bowl(s, Math.max(0, (u * secs - countS) / after)), k = eased((u * secs - countS + 0.25) / 1.3), near = 1 - 0.07 * eased((u * secs) / countS)
    return { px: b.px * mix(near, 1, k), py: mix(58, b.py, k), pz: b.pz * mix(near, 1, k), lx: mix(0, b.lx, k), ly: mix(61.5, b.ly, k), lz: mix(0, b.lz, k), fov: mix(21, b.fov, k) }
  }
}

/**
 * A man coming out of his gate at the `end` (+1/-1), small in his spot, and straight over him the scoreboard with his face on it: from
 * over the lower deck on the camera side, on the line through both. They stand right of the middle: his name plate is on the left.
 */
export function underTheBoard(end: 1 | -1): ShowMove {
  return (_s, u) => { const k = eased(u); return { px: end * mix(-50, -47, k), py: mix(42, 41, k), pz: mix(-86, -84, k), lx: 26, ly: mix(37, 36.6, k), lz: -15 * end, fov: mix(54, 52, k) } }
}

/**
 * One club's warm-up, low and tight: from the near boards at the blue line of the `end` (+1/-1) they shoot at, a little over a
 * man's head, across the shooters to the goalie, drifting slowly in. Both circles and the net fill the picture; the empty
 * neutral zone is behind the lens.
 */
export function overTheShooters(end: 1 | -1): ShowMove {
  return (_s, u) => {
    const k = eased(u)
    return { px: end * mix(33, 38, k), py: mix(8.5, 7.6, k), pz: -37.5, lx: end * 76, ly: 2.4, lz: 1, fov: mix(33, 31, k) }
  }
}

/**
 * Low by the gate the men come out of (world ft): at skate height a few strides out on the ice beside their way, looking back
 * into the light behind them, giving ground slowly. They grow, go by on one side and fill the picture as dark shapes.
 */
export function lowByTheGate(gate: { x: number; z: number }, by: 1 | -1 = 1): ShowMove {
  const out = -Math.sign(gate.z || 1)
  return (_s, u) => {
    const k = eased(u)
    return { px: gate.x + by * mix(8, 10, k), py: mix(1.9, 2.6, k), pz: gate.z + out * mix(17, 24, k), lx: gate.x - by * 1.5, ly: mix(3.6, 4, k), lz: gate.z, fov: 40 }
  }
}

/**
 * Ahead of a man on his lap, on the inside of it, going backwards at his speed with his face to the lens and the dark stands
 * running by behind him. `at` = his smoothed track. Inside the boards, and in front of the goal line, so behind the net he is
 * seen over the cage.
 */
export function aheadOfHim(at: Track, leadS = 0.75, inFt = 10): ShowMove {
  return (s, u) => {
    const p = at(s)
    const q = at(s + leadS)
    const r = Math.hypot(q.x * 0.45, q.z) || 1
    const px = q.x - ((q.x * 0.45) / r) * inFt
    const pz = q.z - (q.z / r) * inFt
    return { px: Math.max(-84, Math.min(84, px)), py: mix(5.6, 4.8, eased(u)), pz: Math.max(-38, Math.min(38, pz)), lx: p.x, ly: 3.9, lz: p.z, fov: 41 }
  }
}
