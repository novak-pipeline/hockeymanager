/**
 * The full swings, keyed by hand (WORK-QUEUE 1d): the SLAP SHOT and the one-timer hit off ONE KNEE. The baked clips had
 * no backswing (the blade never left the ice behind him) and no knee on it. Here the whole man is placed against the
 * time to the release: hands back and blade up at head height, the step onto the front leg, the blade down just behind
 * the puck and on it at the release, the follow-through at the net; the knee one-timer goes down onto the back knee
 * through the swing, glides on it and pushes back up. Poses and timing were read off NHL shots (0.4 s up, 0.24 s down).
 *
 * Written for a left shot in his own frame (feet): +x his left, the stick's side; +z the way he shoots; a right shot is the mirror image.
 * Pure: swingRig.ts puts it on the bones.
 */

export type SwingKind = 'slap' | 'knee'
export type Swing = { t: number; kind: SwingKind }

/** One key: [hips x y z yaw] [trunk: chest yaw, pitch, side lean] [look yaw, look down] [back skate x y z yaw toe-down] [front skate] [top hand off the shoulders' middle] [shaft, hand to blade] [blade's toe] [hands apart]. */
type Key = { u: number; hip: number[]; trunk: number[]; look: number[]; back: number[]; front: number[]; hand: number[]; shaft: number[]; toe: number[]; gap: number }

const SK = 0.77
const SLAP: Key[] = [
  // set over the puck, stick still low
  { u: -0.66, hip: [0, 2.78, -0.1, 0.35], trunk: [0.6, 0.72, 0], look: [0.25, 0.3], back: [0.55, SK, -0.55, 0.3, 0], front: [-0.42, SK, 0.45, 0.1, 0], hand: [-0.1, -1.0, 0.75], shaft: [0.72, -0.62, 0.3], toe: [0.8, 0.5, 0], gap: 1.4 },
  // the draw: hands go back first, the blade trails up behind
  { u: -0.46, hip: [0.1, 2.62, -0.38, 0.65], trunk: [1.12, 0.86, 0.06], look: [0.45, 0.4], back: [0.62, SK, -0.95, 0.42, 0], front: [-0.36, SK + 0.05, 0.65, 0.1, 0], hand: [0.72, -0.85, 0.1], shaft: [0.6, -0.05, -0.8], toe: [0.45, 0.88, 0.1], gap: 1.6 },
  // the top: weight on the back leg, shoulders wound, blade over his head, eyes on the puck
  { u: -0.25, hip: [0.12, 2.52, -0.42, 0.85], trunk: [1.48, 0.94, 0.08], look: [0.6, 0.5], back: [0.64, SK, -1.1, 0.45, 0], front: [-0.36, SK + 0.16, 0.95, 0.12, 0], hand: [0.95, -0.4, -0.4], shaft: [0.16, 0.8, -0.62], toe: [0.5, 0.55, 0.66], gap: 1.7 },
  // down: the step lands, the hands lead and the blade is still high
  { u: -0.12, hip: [0.02, 2.5, -0.05, 0.72], trunk: [1.1, 0.88, 0.1], look: [0.6, 0.5], back: [0.6, SK, -1.25, 0.42, 0.15], front: [-0.3, SK, 1.15, 0.12, 0], hand: [0.8, -0.85, 0.2], shaft: [0.66, -0.02, -0.75], toe: [0.35, 0.92, 0.2], gap: 1.75 },
  { u: -0.05, hip: [-0.1, 2.56, 0.14, 0.52], trunk: [0.84, 0.82, 0.1], look: [0.5, 0.5], back: [0.58, SK, -1.32, 0.4, 0.22], front: [-0.28, SK, 1.18, 0.1, 0], hand: [0.4, -1.1, 0.5], shaft: [0.84, -0.42, -0.34], toe: [0.5, 0.85, 0.15], gap: 1.7 },
  // on the puck
  { u: 0, hip: [-0.2, 2.58, 0.32, 0.34], trunk: [0.58, 0.78, 0.1], look: [0.42, 0.46], back: [0.58, SK + 0.03, -1.35, 0.36, 0.3], front: [-0.28, SK, 1.15, 0.1, 0], hand: [-0.28, -1.12, 0.62], shaft: [0.8, -0.58, -0.1], toe: [0.62, 0.78, 0.05], gap: 1.6 },
  // through it
  { u: 0.1, hip: [-0.14, 2.5, 0.56, 0.02], trunk: [0.0, 0.84, 0.08], look: [0.08, 0.2], back: [0.52, SK + 0.22, -1.45, 0.25, 0.6], front: [-0.24, SK, 1.08, 0.06, 0], hand: [-0.22, -0.8, 1.15], shaft: [0.5, -0.3, 0.82], toe: [0.75, 0.6, -0.1], gap: 1.6 },
  // the finish: stick at the net at chest height, all of him on the front skate, the back leg out behind
  { u: 0.24, hip: [-0.05, 2.46, 0.68, -0.18], trunk: [-0.4, 0.82, 0.04], look: [-0.05, 0], back: [0.42, SK + 0.72, -1.5, 0.15, 1.05], front: [-0.22, SK, 0.92, 0.04, 0], hand: [-0.3, -0.36, 1.32], shaft: [0.2, 0.2, 0.96], toe: [0.62, 0.72, -0.3], gap: 1.55 },
  { u: 0.42, hip: [-0.03, 2.58, 0.52, -0.16], trunk: [-0.34, 0.7, 0], look: [-0.03, 0], back: [0.42, SK + 0.5, -1.2, 0.12, 0.7], front: [-0.26, SK, 0.72, 0.04, 0], hand: [-0.36, -0.6, 1.15], shaft: [0.28, -0.04, 0.95], toe: [0.75, 0.65, -0.2], gap: 1.45 },
  { u: 0.86, hip: [0, 2.74, 0.08, 0], trunk: [0.05, 0.66, 0], look: [0, 0], back: [0.44, SK, -0.3, 0.08, 0], front: [-0.42, SK, 0.28, -0.05, 0], hand: [-0.35, -0.98, 0.8], shaft: [0.55, -0.62, 0.55], toe: [0.85, 0.5, 0], gap: 1.37 },
]
const KNEE: Key[] = [
  { u: -0.66, hip: [0, 2.78, -0.1, 0.4], trunk: [0.65, 0.52, 0], look: [0.4, 0.25], back: [0.55, SK, -0.5, 0.35, 0], front: [-0.45, SK, 0.4, 0.1, 0], hand: [-0.05, -0.92, 0.7], shaft: [0.75, -0.62, 0.2], toe: [0.8, 0.5, 0], gap: 1.4 },
  { u: -0.46, hip: [0.1, 2.68, -0.3, 0.7], trunk: [1.2, 0.5, 0.05], look: [0.55, 0.32], back: [0.52, SK, -0.7, 0.42, 0], front: [-0.4, SK + 0.05, 0.6, 0.12, 0], hand: [0.62, -0.82, 0.05], shaft: [0.62, -0.05, -0.78], toe: [0.45, 0.88, 0.1], gap: 1.55 },
  { u: -0.26, hip: [0.12, 2.48, -0.32, 0.85], trunk: [1.5, 0.5, 0.08], look: [0.65, 0.4], back: [0.5, SK, -0.95, 0.42, 0.1], front: [-0.4, SK + 0.1, 0.9, 0.14, 0], hand: [0.8, -0.42, -0.4], shaft: [0.22, 0.6, -0.76], toe: [0.5, 0.62, 0.6], gap: 1.65 },
  // dropping onto the back knee as the stick comes down, the front skate out in front
  { u: -0.12, hip: [0.04, 2.1, -0.08, 0.7], trunk: [1.12, 0.62, 0.1], look: [0.6, 0.42], back: [0.5, SK - 0.1, -1.2, 0.3, 0.6], front: [-0.38, SK, 1.2, 0.14, 0], hand: [0.8, -0.85, 0.2], shaft: [0.7, 0, -0.7], toe: [0.35, 0.92, 0.2], gap: 1.75 },
  { u: -0.05, hip: [-0.06, 1.92, 0.02, 0.54], trunk: [0.86, 0.56, 0.1], look: [0.5, 0.4], back: [0.49, 0.6, -1.16, 0.22, 0.95], front: [-0.38, SK, 1.27, 0.13, 0], hand: [0.42, -1.05, 0.5], shaft: [0.88, -0.34, -0.32], toe: [0.45, 0.88, 0.1], gap: 1.7 },
  { u: 0, hip: [-0.14, 1.8, 0.1, 0.36], trunk: [0.6, 0.5, 0.1], look: [0.42, 0.35], back: [0.48, 0.55, -1.12, 0.16, 1.25], front: [-0.38, SK, 1.3, 0.12, 0], hand: [-0.28, -1.08, 0.62], shaft: [0.87, -0.48, -0.1], toe: [0.55, 0.83, 0.05], gap: 1.6 },
  { u: 0.1, hip: [-0.1, 1.76, 0.2, 0.05], trunk: [0.02, 0.62, 0.08], look: [0.1, 0.1], back: [0.46, 0.52, -1.05, 0.08, 1.4], front: [-0.36, SK, 1.38, 0.08, 0], hand: [-0.22, -0.82, 1.12], shaft: [0.52, -0.18, 0.84], toe: [0.75, 0.62, -0.1], gap: 1.55 },
  // the low finish: gliding on the knee, stick out at the net
  { u: 0.26, hip: [-0.03, 1.77, 0.26, -0.18], trunk: [-0.42, 0.66, 0.04], look: [-0.05, -0.05], back: [0.45, 0.52, -1.0, 0.04, 1.45], front: [-0.34, SK, 1.42, 0.05, 0], hand: [-0.34, -0.52, 1.2], shaft: [0.22, 0.14, 0.96], toe: [0.62, 0.74, -0.25], gap: 1.5 },
  { u: 0.58, hip: [-0.03, 1.79, 0.25, -0.12], trunk: [-0.3, 0.56, 0.02], look: [0, 0], back: [0.45, 0.52, -1.0, 0.04, 1.45], front: [-0.34, SK, 1.36, 0.05, 0], hand: [-0.36, -0.72, 1.05], shaft: [0.32, -0.08, 0.94], toe: [0.72, 0.68, -0.2], gap: 1.45 },
  // up over the front skate, the back one coming under him
  { u: 0.9, hip: [-0.08, 2.3, 0.62, 0], trunk: [0, 0.72, 0], look: [0, -0.1], back: [0.42, SK + 0.08, -0.8, 0.05, 0.7], front: [-0.32, SK, 0.95, 0.03, 0], hand: [-0.36, -0.95, 0.8], shaft: [0.5, -0.5, 0.7], toe: [0.82, 0.55, 0], gap: 1.4 },
  { u: 1.25, hip: [0, 2.78, 0.1, 0], trunk: [0.05, 0.52, 0], look: [0, 0], back: [0.44, SK, -0.2, 0.08, 0], front: [-0.42, SK, 0.3, -0.05, 0], hand: [-0.35, -0.95, 0.75], shaft: [0.55, -0.62, 0.55], toe: [0.85, 0.5, 0], gap: 1.37 },
]

export type SwingPose = Omit<Key, 'u'> & {
  /** 0..1: how much of him is the swing's (eased in over the draw, out over the recovery). */
  w: number
  /** 0..1: the blade held to the ice at the puck (round the release). */
  ice: number
}

const s01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
const flat = (k: Key): number[] => [...k.hip, ...k.trunk, ...k.look, ...k.back, ...k.front, ...k.hand, ...k.shaft, ...k.toe, k.gap]

export type KeyTable = { u: number[]; v: number[][]; m: number[][] }
/** Monotone cubic through the keys, one channel at a time: smooth, and never past a key (no blade dipping under the ice). */
export function keyTable(u: number[], v: number[][]): KeyTable {
  const m = v.map((row) => row.map(() => 0))
  for (let c = 0; c < v[0]!.length; c++) {
    const d = u.slice(1).map((x, i) => (v[i + 1]![c]! - v[i]![c]!) / (x - u[i]!))
    for (let i = 1; i < u.length - 1; i++) {
      const a = d[i - 1]!, b = d[i]!
      if (a * b > 0) {
        const h0 = u[i]! - u[i - 1]!, h1 = u[i + 1]! - u[i]!
        m[i]![c] = (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b)
      }
    }
  }
  return { u, v, m }
}
/** Every channel at `u` (held at the ends). */
export function sampleKeys(T: KeyTable, at: number): number[] {
  const u = Math.max(T.u[0]!, Math.min(T.u.at(-1)!, at))
  let i = 0
  while (i < T.u.length - 2 && u > T.u[i + 1]!) i++
  const h = T.u[i + 1]! - T.u[i]!
  const x = (u - T.u[i]!) / h
  const x2 = x * x, x3 = x2 * x
  const a = 2 * x3 - 3 * x2 + 1, b = (x3 - 2 * x2 + x) * h, c = -2 * x3 + 3 * x2, d = (x3 - x2) * h
  return T.v[i]!.map((v0, k) => a * v0 + b * T.m[i]![k]! + c * T.v[i + 1]![k]! + d * T.m[i + 1]![k]!)
}
const table = (keys: Key[]): KeyTable => keyTable(keys.map((k) => k.u), keys.map(flat))
const TABLE = { slap: table(SLAP), knee: table(KNEE) }
/** From the first key to the last, how long each takes to have him and to give him back (s), and how long the blade is held on the ice either side of the release. */
export const SWING: Record<SwingKind, { t0: number; t1: number; inS: number; outS: number; ice: [number, number] }> = {
  slap: { t0: -0.66, t1: 0.86, inS: 0.2, outS: 0.42, ice: [0.07, 0.05] },
  knee: { t0: -0.66, t1: 1.25, inS: 0.2, outS: 0.36, ice: [0.07, 0.05] },
}

export function swingPose(kind: SwingKind, u: number): SwingPose | null {
  const S = SWING[kind]
  if (u <= S.t0 || u >= S.t1) return null
  const f = sampleKeys(TABLE[kind], u)
  let at = 0
  const take = (n: number): number[] => f.slice(at, (at += n))
  const p = { hip: take(4), trunk: take(3), look: take(2), back: take(5), front: take(5), hand: take(3), shaft: take(3), toe: take(3), gap: take(1)[0]! }
  return { ...p, w: s01((u - S.t0) / S.inS) * s01((S.t1 - u) / S.outS), ice: s01(1 - (u < 0 ? -u / S.ice[0] : u / S.ice[1])) }
}

/** The swing a man is in at `now` (the nearest release), or null. */
export function swingAt(list: readonly Swing[] | undefined, now: number): { kind: SwingKind; u: number; t: number } | null {
  let best: { kind: SwingKind; u: number; t: number } | null = null
  for (const s of list ?? []) {
    const u = now - s.t
    if (u <= SWING[s.kind].t0 || u >= SWING[s.kind].t1) continue
    if (!best || Math.abs(u) < Math.abs(best.u)) best = { kind: s.kind, u, t: s.t }
  }
  return best
}

/** Where the blade meets the ice at the release, off his root (left shot, ft): the puck is brought here, or he to it, within `room`. */
export const SWING_CONTACT: Record<SwingKind, { x: number; z: number; room: number }> = {
  slap: { x: 3.65, z: 1.3, room: 0.9 },
  knee: { x: 3.9, z: 1.2, room: 0.9 },
}
/** How far the drawn man may be set over from the sim's spot to have the puck where he swings (ft), eased over half a second. */
export const SWING_LEAD_FT = 0.9
