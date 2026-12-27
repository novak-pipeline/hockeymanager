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
/**
 * How he stops hard. How far the skates, the pelvis and the shoulders turn across his path (rad); `ahead` = the front skate further out in
 * front of him (ft: he sits back over the rear one); `one` = the rear skate held off the ice (ft: he stops on the front one alone);
 * `open` = the rear skate turned less than the front (rad); `plough` = at an easy speed he stays
 * square, skates wide and toes in (0..1), `wide` = how much of that he keeps in a hard one;
 * `secs` = half-life of going into it.
 */
export interface StopWay { skates: number; pelvis: number; chest: number; ahead: number; one: number; open: number; plough: number; wide: number; secs: number }
/**
 * How he turns from forward to backward and back: seconds a skate is in the air as it is set down the other way round, how high (ft),
 * how far his shoulders go round before the rest of him (rad), and what his seat adds while he is side on.
 */
export interface PivotWay { secs: number; lift: number; lead: number; seat: Shape }
/**
 * Five ways to stride. Each is a movement of its own: `push` (length, direction, recovery, beat), how deep he sits and how far his
 * back goes over between an easy stride and a hard one (`hip` = share of the leg, `lean` rad), how far apart his skates run (`half`, ft).
 * In a crossover `under` is his inside leg's push and `over` how far the outside skate comes across (share of 1 rad's reach), `turn` his
 * seat there; backward
 * `cut` is his push and `back` what his seat adds to the shape everybody has there. `start` is his first steps from slow, `first` how many.
 */
export interface Gait { push: Push; hip: readonly [number, number]; lean: readonly [number, number]; half: number; under: Push; over: number; turn: Shape; cut: Push; back: Shape; start: Push; first: number; stop: StopWay; pivot: PivotWay }
export const GAITS = {
  /** the middle man */
  classic: { push: STRIDE, hip: [0.84, 0.74], lean: [0.58, 0.76], half: 0.25, under: UNDER, over: 0.8, turn: { drop: 0, half: 0, stagger: 0, lean: 0 }, cut: C_CUT, back: { drop: 0, half: 0, stagger: 0, lean: 0 },
    start: START, first: 3,
    // (by the book: both skates across, side by side)
    stop: { skates: 1.45, pelvis: 1.0, chest: 0.42, ahead: 0, one: 0, open: 0, plough: 0, wide: 0, secs: 0.085 },
    pivot: { secs: 0.34, lift: 0.13, lead: 0.12, seat: { drop: 0, half: 0, stagger: 0, lean: 0 } },
  },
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
    // (leans in and runs the inside leg right out under him)
    under: { ...UNDER, out: [[0, 0], [0.16, 0.12], [0.44, 0.9], [0.52, 1], [0.66, 0.92], [0.84, 0.3], [1, 0]], lift: [[0, 0], [0.5, 0], [0.66, 0.1], [0.84, 0.08], [1, 0]], angle: 0.62, secs: 1.04 }, over: 0.94, turn: { drop: 0.03, half: 0, stagger: 0.12, lean: 0.1 },
    // (sits back and carves long, deep Cs)
    cut: { ...C_CUT, out: [[0, 0], [0.18, 0.35], [0.45, 1], [0.6, 0.95], [0.84, 0.3], [1, 0]], sway: [[0, 0], [0.16, 0.18], [0.45, -0.26], [0.66, -0.28], [1, 0]], open: [[0, 0], [0.45, 0.3], [0.62, 0.26], [1, 0]], angle: 0.4, secs: 1.2 },
    back: { drop: 0.02, half: 0.06, stagger: 0.1, lean: 0.06 },
    // (dives into it: long low steps, the skate just over the ice)
    start: { ...START, out: [[0, 0], [0.18, 0.2], [0.48, 1], [0.62, 0.8], [0.84, 0.15], [1, 0]], lift: [[0, 0], [0.5, 0], [0.64, 0.12], [0.8, 0.14], [0.93, 0.05], [1, 0]], drive: [[0, 0], [0.55, 0], [0.86, 0.5], [1, 0.1]], rise: [[0, 0], [0.2, -0.16], [0.5, 0], [0.7, -0.06], [1, 0]], angle: 0.88, secs: 0.72 }, first: 3,
    // (sits right down over the rear skate, the front leg long and straight ahead of him)
    stop: { skates: 1.5, pelvis: 1.12, chest: 0.5, ahead: 0.45, one: 0, open: 0.2, plough: 0, wide: 0, secs: 0.09 },
    pivot: { secs: 0.42, lift: 0.07, lead: 0.05, seat: { drop: -0.04, half: 0.2, stagger: 0, lean: -0.1 } },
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
    // (runs round the turn: short steps, knees up)
    under: { ...UNDER, out: [[0, 0], [0.2, 0.25], [0.46, 1], [0.6, 0.7], [0.8, 0.12], [1, 0]], lift: [[0, 0], [0.48, 0], [0.62, 0.24], [0.82, 0.2], [1, 0]], drive: [[0, 0], [0.55, 0], [0.84, 0.28], [1, 0]], angle: 0.42, secs: 0.66 }, over: 0.68, turn: { drop: -0.1, half: -0.08, stagger: 0, lean: 0.12 },
    // (backward he runs too: quick little pushes, the skate picked up)
    cut: { ...C_CUT, out: [[0, 0], [0.2, 0.4], [0.42, 1], [0.58, 0.6], [0.8, 0.08], [1, 0]], lift: [[0, 0], [0.48, 0], [0.6, 0.18], [0.82, 0.18], [0.96, 0.04], [1, 0]], weave: [[0, 0], [0.5, -0.3], [1, 0]], angle: 0.75, secs: 0.72 },
    back: { drop: -0.04, half: -0.16, stagger: 0, lean: 0.02 },
    // (runs: on his toes, knees up, five or six of them before he skates)
    start: { ...START, heel: [[0, 0], [0.36, 0], [0.5, 0.5], [0.66, 0.85], [0.88, 0], [1, 0]], lift: [[0, 0], [0.48, 0], [0.62, 0.34], [0.8, 0.34], [0.93, 0.1], [1, 0]], drive: [[0, 0], [0.55, 0], [0.82, 0.5], [1, 0.08]], weave: [[0, 0], [0.5, -0.15], [1, 0]], angle: 1.12, secs: 0.5 }, first: 5,
    // (on the front skate alone, narrow, shoulders still the way he came: he is off again at once)
    stop: { skates: 1.5, pelvis: 0.86, chest: 0.12, ahead: 0.3, one: 0.32, open: 0.1, plough: 0, wide: 0, secs: 0.075 },
    pivot: { secs: 0.25, lift: 0.17, lead: 0.22, seat: { drop: -0.08, half: -0.2, stagger: 0, lean: 0 } },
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
    // (steps over upright, small and unhurried)
    under: { ...UNDER, out: [[0, 0], [0.24, 0.2], [0.5, 0.75], [0.62, 0.65], [0.82, 0.15], [1, 0]], twist: [[0, 0], [0.5, 0.18], [0.62, 0.18], [0.9, 0], [1, 0]], angle: 0.35, secs: 1.0 }, over: 0.58, turn: { drop: -0.24, half: -0.04, stagger: 0, lean: -0.24 },
    // (backward he stands up and wiggles: narrow, shallow Cs, hardly off the ice)
    cut: { ...C_CUT, out: [[0, 0], [0.22, 0.3], [0.45, 0.72], [0.62, 0.55], [0.85, 0.1], [1, 0]], lift: [[0, 0], [0.5, 0], [0.62, 0.07], [0.84, 0.07], [0.96, 0.03], [1, 0]], twist: [[0, 0], [0.5, 0.2], [1, 0]], angle: 0.6, secs: 1.1 },
    back: { drop: -0.18, half: -0.14, stagger: 0, lean: -0.12 },
    // (no hurry: one push out to the side, then another, back straight)
    start: { ...START, heel: [[0, 0], [0.4, 0], [0.54, 0.25], [0.7, 0.2], [0.88, 0], [1, 0]], lift: [[0, 0], [0.5, 0], [0.64, 0.1], [0.8, 0.1], [0.93, 0.04], [1, 0]], drive: [[0, 0], [0.55, 0], [0.84, 0.14], [1, 0]], weave: [[0, 0], [0.5, -0.6], [1, 0]], angle: 0.5, secs: 0.82 }, first: 2,
    // (stays up, skates together, all of him turned side on)
    stop: { skates: 1.38, pelvis: 1.22, chest: 0.86, ahead: -0.05, one: 0, open: 0, plough: 0.6, wide: 0, secs: 0.1 },
    pivot: { secs: 0.32, lift: 0.07, lead: 0, seat: { drop: -0.18, half: -0.26, stagger: 0, lean: -0.08 } },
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
    // (never far across: a wide, flat step, all his weight thrown into the turn)
    under: { ...UNDER, back: [[0, 0], [0.2, 0], [0.5, 0.45], [0.64, 0.7], [0.82, 0.35], [1, 0]], lift: [[0, 0], [0.5, 0], [0.66, 0.09], [0.84, 0.07], [1, 0]], sway: [[0, 0], [0.2, 0.14], [0.5, -0.12], [1, 0]], angle: 0.2, secs: 0.94 }, over: 0.5, turn: { drop: 0, half: 0.24, stagger: 0, lean: -0.12 },
    // (wide Cs from side to side)
    cut: { ...C_CUT, sway: [[0, 0], [0.16, 0.26], [0.45, -0.32], [0.66, -0.34], [1, 0]], weave: [[0, 0], [0.5, -1.2], [1, 0]], twist: [[0, 0], [0.5, 0.24], [1, 0]], angle: 0.15, secs: 1.06 },
    back: { drop: -0.02, half: 0.2, stagger: 0, lean: -0.04 },
    // (toes out, wide, from skate to skate)
    start: { ...START, heel: [[0, 0], [0.4, 0], [0.54, 0.3], [0.7, 0.3], [0.9, 0], [1, 0]], lift: [[0, 0], [0.5, 0], [0.64, 0.14], [0.8, 0.16], [0.93, 0.06], [1, 0]], drive: [[0, 0], [0.55, 0], [0.84, 0.2], [1, 0.05]], sway: [[0, 0], [0.16, 0.3], [0.5, -0.2], [0.66, -0.3], [1, 0]], weave: [[0, 0], [0.5, -0.9], [1, 0]], twist: [[0, 0], [0.2, 0], [0.5, 0.36], [0.62, 0.36], [0.9, 0], [1, 0]], angle: 0.42, secs: 0.66 }, first: 3,
    // (only half turned, skates far apart; coming slowly he does not turn at all)
    stop: { skates: 1.2, pelvis: 0.6, chest: 0.16, ahead: 0.12, one: 0, open: 0.3, plough: 1, wide: 0.45, secs: 0.095 },
    pivot: { secs: 0.4, lift: 0.1, lead: 0.32, seat: { drop: 0.04, half: 0.24, stagger: 0, lean: -0.04 } },
  },
} as const satisfies Record<string, Gait>
export type GaitName = keyof typeof GAITS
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
