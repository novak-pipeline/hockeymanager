/**
 * The authored skating movements, as key poses in ice space (docs/handoff/skating.md). Each push is one key-framed event over
 * `u` 0..1 (0 = the skate is under him and loads, TOE_OFF = the leg is straight and the toe leaves the ice, 1 = set down again).
 * Times and shapes were read by eye off broadcast footage and coaching stills; nothing is captured.
 * Pure data and maths (no THREE): moves.test.ts.
 */
export const TOE_OFF = 0.5

/** [u, value] keys; a smooth curve through them, flat at both ends, that never overshoots a key. */
export type Track = readonly (readonly [number, number])[]
export function track(k: Track, u: number): number {
  const n = k.length
  if (u <= k[0]![0]) return k[0]![1]
  if (u >= k[n - 1]![0]) return k[n - 1]![1]
  let i = 1
  while (k[i]![0] < u) i++
  const slope = (j: number): number => {
    if (j <= 0 || j >= n - 1) return 0
    const a = (k[j]![1] - k[j - 1]![1]) / (k[j]![0] - k[j - 1]![0])
    const b = (k[j + 1]![1] - k[j]![1]) / (k[j + 1]![0] - k[j]![0])
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }
  const [x0, y0] = k[i - 1]!, [x1, y1] = k[i]!
  const h = x1 - x0, t = (u - x0) / h, t2 = t * t, t3 = t2 * t
  return y0 * (2 * t3 - 3 * t2 + 1) + slope(i - 1) * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + slope(i) * h * (t3 - t2)
}

/** One push, all of the body. Shares of the full extension, ft and rad for a full-size push. */
export interface Push {
  /** The skate out to the side and back, as shares of the straight leg's reach. */
  out: Track
  back: Track
  /** The sole off the ice (ft); the heel up over the toe (rad). */
  lift: Track
  heel: Track
  /** The free knee driven ahead of its landing (ft). */
  drive: Track
  /** His weight toward the pushing leg's side (ft): over it as it loads, off it onto the other as it finishes. */
  sway: Track
  /** All of him, skates and all, carried across his line onto the leg he glides on (share of CORE.weaveFt; - = away from the push). */
  weave: Track
  /** The hips' height (ft), the pelvis opened toward the pushing leg, and the shoulders the other way (rad). */
  rise: Track
  open: Track
  twist: Track
  /** The push's direction, from straight out (0) toward straight back (rad). */
  angle: number
  /** Seconds, a whole event: the other leg starts at TOE_OFF. */
  secs: number
}

const STRIDE: Push = {
  out: [[0, 0], [0.16, 0.1], [0.36, 0.62], [0.5, 1], [0.58, 0.98], [0.76, 0.34], [0.92, 0.02], [1, 0]],
  back: [[0, 0], [0.16, 0.05], [0.36, 0.5], [0.5, 0.96], [0.6, 1], [0.76, 0.74], [0.9, 0.2], [1, 0]],
  lift: [[0, 0], [0.5, 0], [0.62, 0.32], [0.76, 0.38], [0.9, 0.1], [1, 0]],
  heel: [[0, 0], [0.38, 0], [0.5, 0.45], [0.62, 1.0], [0.76, 0.85], [0.93, 0], [1, 0]],
  drive: [[0, 0], [0.6, 0], [0.9, 0.22], [1, 0]],
  sway: [[0, 0], [0.16, 0.24], [0.32, 0.12], [0.5, -0.14], [0.66, -0.24], [0.84, -0.12], [1, 0]],
  weave: [[0, 0], [0.5, -1], [1, 0]],
  rise: [[0, 0], [0.18, -0.14], [0.5, 0.03], [0.68, -0.04], [1, 0]],
  open: [[0, 0], [0.2, -0.02], [0.5, 0.32], [0.62, 0.3], [0.85, 0], [1, 0]],
  twist: [[0, 0], [0.2, 0], [0.5, 0.36], [0.62, 0.36], [0.9, 0], [1, 0]],
  angle: 0.84, secs: 0.92,
}
/**
 * Five ways to stride. Each is a movement of its own: `push` (length, direction, recovery, beat), how deep he sits and how far his
 * back goes over between an easy stride and a hard one (`hip` = share of the leg, `lean` rad), how far apart his skates run (`half`, ft).
 */
export interface Gait { push: Push; hip: readonly [number, number]; lean: readonly [number, number]; half: number }
export const GAITS = {
  /** the middle man */
  classic: { push: STRIDE, hip: [0.84, 0.74], lean: [0.58, 0.76], half: 0.25 },
  /** Long and low: sits deep, back nearly flat, the leg runs right out behind him and hangs there, then comes home low over the ice. */
  long: {
    push: {
      ...STRIDE,
      out: [[0, 0], [0.14, 0.1], [0.34, 0.62], [0.48, 1], [0.6, 1], [0.8, 0.4], [0.94, 0.02], [1, 0]],
      back: [[0, 0], [0.14, 0.05], [0.34, 0.5], [0.48, 0.96], [0.62, 1], [0.8, 0.74], [0.93, 0.2], [1, 0]],
      lift: [[0, 0], [0.5, 0], [0.62, 0.14], [0.78, 0.16], [0.92, 0.06], [1, 0]],
      heel: [[0, 0], [0.38, 0], [0.5, 0.5], [0.62, 0.72], [0.8, 0.45], [0.94, 0], [1, 0]],
      rise: [[0, 0], [0.2, -0.2], [0.5, 0.02], [0.7, -0.08], [1, 0]],
      open: [[0, 0], [0.2, -0.04], [0.5, 0.42], [0.64, 0.4], [0.88, 0], [1, 0]],
      twist: [[0, 0], [0.2, 0], [0.5, 0.42], [0.64, 0.42], [0.92, 0], [1, 0]],
      angle: 0.92, secs: 1.18,
    },
    hip: [0.78, 0.7], lean: [0.76, 0.9], half: 0.22,
  },
  /** Short and quick: on his toes, straight back, the heel kicks up and the knee drives through; never fully out. */
  quick: {
    push: {
      ...STRIDE,
      out: [[0, 0], [0.18, 0.2], [0.42, 0.9], [0.5, 1], [0.6, 0.7], [0.78, 0.1], [0.9, 0], [1, 0]],
      back: [[0, 0], [0.18, 0.2], [0.42, 0.9], [0.5, 1], [0.62, 0.9], [0.8, 0.25], [0.92, 0], [1, 0]],
      lift: [[0, 0], [0.5, 0], [0.64, 0.5], [0.78, 0.5], [0.92, 0.12], [1, 0]],
      heel: [[0, 0], [0.4, 0], [0.5, 0.5], [0.64, 1.3], [0.78, 0.9], [0.93, 0], [1, 0]],
      drive: [[0, 0], [0.55, 0], [0.86, 0.42], [1, 0.08]],
      sway: [[0, 0], [0.2, 0.1], [0.5, -0.1], [0.8, -0.05], [1, 0]],
      weave: [[0, 0], [0.5, -0.6], [1, 0]],
      rise: [[0, 0], [0.2, -0.05], [0.5, 0.03], [1, 0]],
      angle: 1.12, secs: 0.72,
    },
    hip: [0.88, 0.82], lean: [0.52, 0.62], half: 0.2,
  },
  /** Stands tall: one easy push out to the side, the skate set down soon, and a long ride on it. */
  tall: {
    push: {
      ...STRIDE,
      lift: [[0, 0], [0.5, 0], [0.6, 0.12], [0.74, 0.12], [0.86, 0.03], [1, 0]],
      heel: [[0, 0], [0.4, 0], [0.5, 0.3], [0.6, 0.42], [0.74, 0.2], [0.86, 0], [1, 0]],
      drive: [[0, 0], [0.6, 0], [0.84, 0.1], [1, 0]],
      rise: [[0, 0], [0.2, -0.1], [0.5, 0.05], [1, 0]],
      open: [[0, 0], [0.5, 0.18], [0.62, 0.16], [0.85, 0], [1, 0]],
      twist: [[0, 0], [0.5, 0.2], [0.62, 0.2], [0.9, 0], [1, 0]],
      angle: 0.55, secs: 1.2,
    },
    hip: [0.96, 0.9], lean: [0.16, 0.3], half: 0.3,
  },
  /** Heavy: square and wide, pushes nearly straight out, all his weight goes from skate to skate, the leg swings back round and flat. */
  heavy: {
    push: {
      ...STRIDE,
      out: [[0, 0], [0.16, 0.16], [0.38, 0.74], [0.5, 1], [0.64, 0.95], [0.82, 0.45], [0.95, 0.06], [1, 0]],
      back: [[0, 0], [0.2, 0], [0.5, 0.8], [0.6, 1], [0.74, 0.7], [0.88, 0.15], [1, 0]],
      lift: [[0, 0], [0.5, 0], [0.62, 0.13], [0.8, 0.15], [0.93, 0.05], [1, 0]],
      heel: [[0, 0], [0.4, 0], [0.5, 0.25], [0.62, 0.4], [0.8, 0.25], [0.93, 0], [1, 0]],
      drive: [[0, 0], [1, 0]],
      sway: [[0, 0], [0.16, 0.36], [0.32, 0.2], [0.5, -0.22], [0.66, -0.38], [0.84, -0.18], [1, 0]],
      weave: [[0, 0], [0.5, -1.35], [1, 0]],
      twist: [[0, 0], [0.2, 0], [0.5, 0.5], [0.64, 0.5], [0.92, 0], [1, 0]],
      angle: 0.2, secs: 1.0,
    },
    hip: [0.82, 0.73], lean: [0.36, 0.5], half: 0.52,
  },
} as const satisfies Record<string, Gait>
export type GaitName = keyof typeof GAITS
/** The first steps from a standstill: short, quick, straight back off a turned-out skate, knees driven up in front. */
const START: Push = {
  ...STRIDE,
  out: [[0, 0], [0.2, 0.25], [0.5, 1], [0.64, 0.6], [0.85, 0.05], [1, 0]],
  back: [[0, 0], [0.2, 0.22], [0.5, 1], [0.62, 0.86], [0.8, 0.2], [1, 0]],
  heel: [[0, 0], [0.4, 0], [0.54, 0.4], [0.7, 0.42], [0.9, 0], [1, 0]],
  lift: [[0, 0], [0.5, 0], [0.64, 0.22], [0.8, 0.25], [0.93, 0.08], [1, 0]],
  drive: [[0, 0], [0.55, 0], [0.84, 0.42], [1, 0.1]],
  weave: [[0, 0], [0.5, -0.35], [1, 0]],
  twist: [[0, 0], [0.2, 0], [0.5, 0.2], [0.62, 0.2], [0.9, 0], [1, 0]],
  angle: 0.96, secs: 0.58,
}
/** Backward: the skate cuts a C out in front, then comes back under him an inch or two over the ice, clear of it (it skimmed sideways). */
const C_CUT: Push = {
  out: [[0, 0], [0.2, 0.3], [0.45, 1], [0.62, 0.8], [0.85, 0.15], [1, 0]],
  back: [[0, 0], [0.2, -0.1], [0.45, 0.5], [0.6, 1], [0.82, 0.55], [1, 0]],
  lift: [[0, 0], [0.5, 0], [0.6, 0.12], [0.84, 0.14], [0.96, 0.04], [1, 0]],
  heel: [[0, 0], [1, 0]],
  drive: [[0, 0], [1, 0]],
  sway: [[0, 0], [0.16, 0.12], [0.45, -0.18], [0.66, -0.2], [1, 0]],
  weave: [[0, 0], [0.5, -0.6], [1, 0]],
  rise: [[0, 0], [0.2, -0.06], [0.5, 0.03], [1, 0]],
  open: [[0, 0], [0.45, 0.2], [0.62, 0.16], [1, 0]],
  twist: [[0, 0], [0.5, 0.1], [1, 0]],
  angle: 0.45, secs: 1.0,
}
/** In a curve, the inside leg: pushed away under him and behind the crossed one, then brought back out to the inside. */
const UNDER: Push = {
  ...STRIDE,
  out: [[0, 0], [0.2, 0.2], [0.5, 1], [0.62, 0.9], [0.82, 0.25], [1, 0]],
  back: [[0, 0], [0.2, 0.05], [0.5, 0.8], [0.64, 1], [0.82, 0.5], [1, 0]],
  lift: [[0, 0], [0.5, 0], [0.66, 0.14], [0.84, 0.12], [1, 0]],
  heel: [[0, 0], [0.4, 0], [0.54, 0.4], [0.7, 0.5], [0.92, 0], [1, 0]],
  sway: [[0, 0], [1, 0]],
  weave: [[0, 0], [1, 0]],
  angle: 0.5, secs: 0.84,
}
export const PUSHES = { stride: STRIDE, start: START, cut: C_CUT, under: UNDER } as const
export type PushName = keyof typeof PUSHES

/**
 * The still shapes he stands in between pushes, and what each does to the stance (ft, rad): hips lower, skates apart, the skates
 * fore and aft of each other, the back's lean.
 */
export interface Shape { drop: number; half: number; stagger: number; lean: number }
export const SHAPES = {
  stand: { drop: 0.14, half: 0.52, stagger: 0.06, lean: 0 },
  glide: { drop: 0.18, half: 0.68, stagger: 0.44, lean: -0.1 },
  stride: { drop: 0.16, half: 0.25, stagger: 0, lean: 0.1 },
  back: { drop: 0.32, half: 0.62, stagger: 0.05, lean: 0.14 },
  /** a tight turn on two edges, the inside skate well ahead */
  carve: { drop: 0.42, half: 0.4, stagger: 0.62, lean: 0.05 },
  /** across his path, sat back against it: `half` is along the path here */
  stop: { drop: 0.8, half: 0.84, stagger: 0.12, lean: 0.16 },
} as const satisfies Record<string, Shape>
/** A curve: how far the head, the chest and (the other way) the hips are turned as the shoulders lead him round (rad). */
export const LEAD = { look: 0.42, chest: 0.44, hips: 0.14 } as const
/** A stop: how far the skates, the pelvis and the shoulders turn across the path (rad). */
export const STOP = { skates: 1.45, pelvis: 1.0, chest: 0.42 } as const
