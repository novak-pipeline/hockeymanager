/**
 * THE GOALIE'S SHAPES: every body position he can be in, as numbers, and how one turns into another.
 *
 * A shape says where his hips, trunk, ankles, knees, hands and stick are in his own frame: +x his left (the catching
 * glove), +y up, +z the way he faces, feet. goalieRig.ts puts one on the bones. Nothing here knows about time.
 *
 * Authored from standard goaltending (stance, butterfly, half butterfly, reverse VH, knee-up recovery); no captured data.
 */
export type V = [number, number, number]

export interface LegShape {
  /** Ankle joint. */
  a: V
  /** The point his knee goes toward. */
  k: V
  /** The way the pad's face looks. */
  f: V
  /** 1 = the skate stands flat on its blade; 0 = it lies along with the shin (down on the ice). */
  flat: number
  /** Toe turned out from where he faces (rad, + = to his left). */
  toe: number
  /** Heel lifted (rad): the end of a push. */
  heel: number
}

export interface HandShape {
  /** Where the hand is: the wrist, or (`c` = 1) the pocket of the glove / the middle of the blocker's board. */
  p: V
  c: number
  /** Fingers. */
  g: V
  /** The way the palm (glove) or the board (blocker) looks. */
  n: V
  /** Where the elbow goes, from the shoulder. */
  e: V
}

export interface Shape {
  hip: V
  /** Pelvis pitch (+ forward), yaw (+ left), roll (+ toward his left). */
  hipR: V
  /** The trunk on the pelvis: pitch, yaw, roll. */
  back: V
  /** Head: yaw and pitch off where he faces (down +), and how much of it is his eyes on the puck instead (0..1). */
  look: [number, number]
  eyes: number
  L: LegShape
  R: LegShape
  glove: HandShape
  block: HandShape
  /** The stick's heel. `ice` = 1: it is slid along its line until the blade is on the ice. */
  heel: V
  ice: number
  /** How far up the shaft from the top of the paddle the hand has slid (ft): a man who stands straight has the blade on the ice no other way. */
  grip?: number
  /** 1 = his catching glove is closed round the shaft under the blocker hand, wherever that has it. */
  two?: number
}

const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const mixV = (a: V, b: V, k: number): V => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]
const leg = (a: LegShape, b: LegShape, k: number): LegShape => ({ a: mixV(a.a, b.a, k), k: mixV(a.k, b.k, k), f: mixV(a.f, b.f, k), flat: mix(a.flat, b.flat, k), toe: mix(a.toe, b.toe, k), heel: mix(a.heel, b.heel, k) })
const hand = (a: HandShape, b: HandShape, k: number): HandShape => ({ p: mixV(a.p, b.p, k), c: mix(a.c, b.c, k), g: mixV(a.g, b.g, k), n: mixV(a.n, b.n, k), e: mixV(a.e, b.e, k) })

/** One shape on its way to another: legs and hips by `lower`, trunk and head by `trunk`, hands and stick by `hands`. */
export function blend(a: Shape, b: Shape, lower: number, trunk = lower, hands = lower): Shape {
  if (lower <= 0 && trunk <= 0 && hands <= 0) return a
  return {
    hip: mixV(a.hip, b.hip, lower), hipR: mixV(a.hipR, b.hipR, lower),
    back: mixV(a.back, b.back, trunk), look: [mix(a.look[0], b.look[0], trunk), mix(a.look[1], b.look[1], trunk)], eyes: mix(a.eyes, b.eyes, trunk),
    L: leg(a.L, b.L, lower), R: leg(a.R, b.R, lower),
    glove: hand(a.glove, b.glove, hands), block: hand(a.block, b.block, hands),
    heel: mixV(a.heel, b.heel, hands), ice: mix(a.ice, b.ice, hands), grip: mix(a.grip ?? 0, b.grip ?? 0, hands), two: mix(a.two ?? 0, b.two ?? 0, hands),
  }
}

const mv = (v: V): V => [-v[0], v[1], v[2]]
const mirLeg = (l: LegShape): LegShape => ({ a: mv(l.a), k: mv(l.k), f: mv(l.f), flat: l.flat, toe: -l.toe, heel: l.heel })
/** The same legs, hips and trunk to the other side. The hands stay: a catcher and a blocker are not each other's mirror. */
export function mirror(s: Shape): Shape {
  return { ...s, hip: mv(s.hip), hipR: [s.hipR[0], -s.hipR[1], -s.hipR[2]], back: [s.back[0], -s.back[1], -s.back[2]], look: [-s.look[0], s.look[1]], L: mirLeg(s.R), R: mirLeg(s.L) }
}
export type Part = Partial<Omit<Shape, 'L' | 'R' | 'glove' | 'block'>> & { L?: Partial<LegShape>; R?: Partial<LegShape>; glove?: Partial<HandShape>; block?: Partial<HandShape> }
export function withPart(s: Shape, p: Part): Shape {
  return { ...s, ...p, L: { ...s.L, ...p.L }, R: { ...s.R, ...p.R }, glove: { ...s.glove, ...p.glove }, block: { ...s.block, ...p.block } }
}

// ── standing ────────────────────────────────────────────────────────────────

/** Ankle height over a blade flat on the ice. */
export const ANKLE = 0.766

/** Set: hips back and low, weight on the balls of his feet, chest over his knees, hands out in front where he can see them. */
export const SET: Shape = {
  hip: [0, 2.3, -0.5], hipR: [0.42, 0, 0], back: [0.38, 0, 0], look: [0, 0.1], eyes: 1,
  L: { a: [0.98, ANKLE, 0], k: [0.95, 1.6, 1.6], f: [0.12, 0, 1], flat: 1, toe: 0.3, heel: 0 },
  R: { a: [-0.98, ANKLE, 0], k: [-0.95, 1.6, 1.6], f: [-0.12, 0, 1], flat: 1, toe: -0.3, heel: 0 },
  // (the elbow in at his side, so the forearm goes out to the glove and the wrist has little to do)
  glove: { p: [1.5, 2.5, 1.0], c: 0, g: [0.95, 0, 0.45], n: [-0.35, -0.1, 1], e: [0.35, -1, -0.4] },
  block: { p: [-1.52, 2.18, 0.95], c: 0, g: [-0.3, -0.3, 0.8], n: [-0.12, 0, 1], e: [-0.9, -0.8, -0.35] },
  heel: [-0.5, 0.02, 2.0], ice: 1,
}

/** Up and easy: the puck is at the other end or play is dead. */
export const EASY: Shape = {
  hip: [0, 2.68, -0.32], hipR: [0.3, 0, 0], back: [0.2, 0, 0], look: [0, 0.02], eyes: 1,
  L: { a: [0.7, ANKLE, 0], k: [0.78, 1.7, 1.6], f: [0.15, 0, 1], flat: 1, toe: 0.3, heel: 0 },
  R: { a: [-0.7, ANKLE, 0], k: [-0.78, 1.7, 1.6], f: [-0.15, 0, 1], flat: 1, toe: -0.3, heel: 0 },
  glove: { p: [1.0, 2.35, 0.72], c: 0, g: [0.1, -0.55, 0.8], n: [-0.6, -0.2, 0.75], e: [0.9, -0.8, -0.5] },
  block: { p: [-1.12, 2.3, 0.8], c: 0, g: [-0.2, -0.5, 0.8], n: [-0.35, 0, 0.9], e: [-0.9, -0.8, -0.5] },
  heel: [-0.45, 0.02, 1.85], ice: 1,
}

/** Up on his legs with his hands ready: the puck is live but far from his net. */
export const WATCH: Shape = withPart(EASY, {
  hip: [0, 3.02, -0.3], hipR: [0.26, 0, 0], back: [0.18, 0, 0],
  glove: { p: [1.2, 2.72, 0.85], g: [0.8, -0.35, 0.35], n: [-0.5, -0.1, 0.9], e: [0.6, -0.9, -0.45] },
  block: { p: [-1.25, 2.42, 0.85] },
})

/** Nearly straight, his knees soft, the blade on the ice and his hand up the shaft: the play is at the other end. */
export const STAND: Shape = withPart(EASY, {
  hip: [0, 3.25, -0.12], hipR: [0.16, 0, 0], back: [0.14, 0, 0], grip: 0.85,
  glove: { p: [0.95, 3.3, 0.8], g: [0.1, -0.7, 0.7], n: [-0.6, -0.2, 0.75], e: [0.7, -0.7, -0.6] },
  block: { p: [-1.25, 3.05, 0.75] }, heel: [-0.6, 0.02, 1.5],
})

/** Bent over with his hands on his pads: a long stoppage. */
export const REST: Shape = withPart(EASY, {
  hip: [0, 2.85, -0.78], hipR: [0.5, 0, 0], back: [0.36, 0, 0], look: [0, 0.18],
  // (the glove lies on the top edge of his pad, the blocker is beside the other: his trunk goes no lower than his arms are long over the pads)
  glove: { p: [0.72, 3.3, 0.76], g: [0.1, -0.45, 1], n: [-0.35, -0.9, -0.2], e: [0.9, -0.4, -0.3] },
  block: { p: [-1.5, 2.55, 0.85], n: [-0.5, 0.1, 0.8] },
  heel: [-0.75, 0.02, 1.7],
})

// ── down ────────────────────────────────────────────────────────────────────

/** Butterfly: knees down and together, pads flared flat along the ice, trunk tall, hands out in front of him. */
export const FLY: Shape = {
  hip: [0, 1.72, 0.05], hipR: [0.12, 0, 0], back: [0.22, 0, 0], look: [0, 0.2], eyes: 1,
  L: { a: [1.52, 0.46, 0.12], k: [0.62, 0.2, 1.4], f: [0.12, 0.1, 1], flat: 0, toe: 0.5, heel: 0 },
  R: { a: [-1.52, 0.46, 0.12], k: [-0.62, 0.2, 1.4], f: [-0.12, 0.1, 1], flat: 0, toe: -0.5, heel: 0 },
  glove: { p: [1.42, 1.95, 0.98], c: 0, g: [0.9, 0, 0.35], n: [-0.3, -0.05, 1], e: [0.35, -1, -0.35] },
  block: { p: [-1.2, 1.78, 0.95], c: 0, g: [-0.3, -0.3, 0.8], n: [-0.1, 0, 1], e: [-0.9, -0.8, -0.3] },
  heel: [-0.5, 0.02, 2.1], ice: 1,
}

/** The left pad out along the ice for one going by low on that side: that hip opens, he follows it with his chest. */
export const KICK_L: Shape = withPart(FLY, {
  hip: [0.3, 1.5, 0], hipR: [0.16, 0.18, 0.12], back: [0.28, 0.12, 0.12], look: [0.15, 0.32],
  L: { a: [2.35, 0.46, 0.18], k: [1.3, 0.75, 1.3], f: [0.05, 0.12, 1], toe: 0.35 },
  R: { a: [-1.2, 0.46, -0.25], k: [-0.45, 0.2, 1.4], f: [-0.2, 0.1, 1] },
})

/** Everything he has: the left leg as far as it goes, chest down after it. */
export const SPLIT_L: Shape = withPart(FLY, {
  hip: [0.55, 1.12, -0.05], hipR: [0.3, 0.22, 0.25], back: [0.42, 0.2, 0.32], look: [0.25, 0.35],
  L: { a: [2.95, 0.46, 0.28], k: [1.7, 0.85, 1.0], f: [0, 0.15, 1], toe: 0.3 },
  R: { a: [-1.15, 0.46, -0.65], k: [-0.35, 0.2, 1.3], f: [-0.4, 0.1, 0.9] },
})

/** Sliding to his left on his pads: the left one leads and seals, the right leg is still straightening from the push. */
export const SLIDE_L: Shape = withPart(FLY, {
  hip: [0.12, 1.55, 0], hipR: [0.16, 0.12, -0.1], back: [0.24, 0.05, 0.08], look: [0.1, 0.25],
  L: { a: [1.62, 0.46, 0.2], k: [0.7, 0.2, 1.4] },
  R: { a: [-2.0, 0.7, -0.35], k: [-1.0, 1.25, 1.2], f: [-0.35, 0.15, 1], flat: 0.55, toe: -0.9, heel: 0.3 },
})

/** Half up: the right skate is under him again, that knee raised, the left still down. The way every goalie gets up. */
export const KNEE_R: Shape = withPart(FLY, {
  hip: [-0.12, 1.86, -0.12], hipR: [0.36, 0, -0.06], back: [0.32, 0, 0], look: [0, 0.15],
  L: { a: [1.35, 0.46, -0.25], k: [0.5, 0.2, 1.4] },
  R: { a: [-0.95, ANKLE, 0.25], k: [-0.85, 1.95, 1.7], f: [-0.15, 0, 1], flat: 1, toe: -0.35 },
  glove: { p: [1.32, 2.1, 0.95] }, block: { p: [-1.4, 1.82, 0.95] },
})

/** One knee: the left leg stays up and out, the right knee is down (the half butterfly for a shot up on his left). */
export const HALF_L: Shape = withPart(FLY, {
  hip: [0.08, 1.92, -0.1], hipR: [0.22, 0.08, 0.06], back: [0.2, 0.08, 0.06], look: [0.1, 0.05],
  L: { a: [1.5, 0.66, 0.1], k: [1.0, 1.5, 1.5], f: [0.15, 0.05, 1], flat: 0.7, toe: 0.45 },
  R: { a: [-1.45, 0.46, -0.1], k: [-0.5, 0.2, 1.4] },
})

/**
 * Reverse VH on his left post: the left pad lies along the goal line with its skate on the post, the right skate stands
 * and presses him into it, his shoulder leans on the iron, the stick covers what is left.
 */
export const SEAL_L: Shape = withPart(FLY, {
  hip: [0.08, 1.62, -0.25], hipR: [0.22, 0.1, 0.2], back: [0.24, 0.12, 0.1], look: [0.35, 0.12],
  L: { a: [1.42, 0.46, -0.12], k: [0.2, 0.3, 1.3], f: [0.1, 0.12, 1], toe: 0.5 },
  R: { a: [-1.12, ANKLE, -0.25], k: [-0.85, 1.6, 1.5], f: [-0.25, 0, 1], flat: 1, toe: -0.55 },
  glove: { p: [1.34, 1.95, 0.62], g: [0.75, 0, 0.4], n: [-0.3, 0, 1] },
  block: { p: [-0.95, 1.85, 1.05] }, heel: [-0.35, 0.02, 1.95],
})

/** Over the puck: glove on it, chest down behind the glove, the paddle along the ice in front. His knees are drawn back, so his arms go over his pads. */
export const COVER: Shape = withPart(FLY, {
  hip: [0, 1.4, -0.85], hipR: [0.5, 0, 0], back: [0.9, 0, 0], look: [0, 0.35], eyes: 0,
  L: { a: [1.45, 0.46, -0.8], k: [0.6, 0.2, 0.6] }, R: { a: [-1.45, 0.46, -0.8], k: [-0.6, 0.2, 0.6] },
  glove: { p: [0.3, 0.55, 1.85], g: [-0.15, -0.45, 0.9], n: [0, -1, 0.1], e: [0.9, 0.4, 0.2] },
  block: { p: [-0.7, 0.75, 2.15], g: [-0.2, -0.2, 0.9], n: [-0.1, 0.35, 0.9], e: [-0.9, 0.4, 0.2] },
  heel: [1.8, 0.14, 2.75], ice: 0,
})

/** The puck held to his belly: both arms fold over it. */
export const TRAP: Part = {
  back: [0.62, 0, 0], look: [0, 0.75], eyes: 0.2,
  glove: { p: [0.28, 2.0, 0.75], g: [-0.8, -0.1, 0.35], n: [-0.1, 0, -1], e: [0.9, -0.6, 0.1] },
  block: { p: [-0.62, 1.7, 0.95], g: [0.3, -0.3, 0.6], n: [-0.3, 0, 1], e: [-0.9, -0.6, 0.1] },
  heel: [0.35, 0.02, 2.2],
}

/** Beaten: sat back on his heels, hands dropped, head down. */
export const SLUMP: Shape = withPart(FLY, {
  hip: [0, 1.12, -0.35], hipR: [0.2, 0, 0], back: [0.62, 0, 0], look: [0, 0.75], eyes: 0,
  L: { a: [1.15, 0.46, -0.55], k: [0.6, 0.2, 1.4] }, R: { a: [-1.15, 0.46, -0.55], k: [-0.6, 0.2, 1.4] },
  glove: { p: [0.72, 1.02, 0.85], g: [0, -0.5, 0.85], n: [-0.4, -0.7, 0.2] },
  block: { p: [-0.85, 1.1, 0.85], g: [-0.1, -0.4, 0.85], n: [-0.5, 0.4, 0.6] },
  heel: [-0.2, 0.02, 2.9],
})

/** Down on one knee with the other leg long to the side: the groin stretch every goalie does. */
export const STRETCH_L: Shape = withPart(FLY, {
  hip: [-0.3, 1.45, -0.2], hipR: [0.35, 0, -0.05], back: [0.45, 0.1, 0.05], look: [0.2, 0.2], eyes: 0,
  L: { a: [2.0, 0.55, 0.2], k: [0.9, 1.0, 1.2], f: [0.1, 0.5, 0.9], flat: 0, toe: 0.4 },
  R: { a: [-1.05, 0.46, -0.6], k: [-0.55, 0.2, 1.4] },
  glove: { p: [1.25, 1.4, 1.35], g: [0.2, -0.5, 0.8], n: [-0.3, -0.8, 0.2] },
  block: { p: [-1.15, 1.3, 1.15], n: [-0.3, 0.3, 0.9] }, heel: [-0.2, 0.02, 2.7],
})

/** One knee down, the other leg shot out low with the toe turned up at it: the kick save. */
export const TOE_L: Shape = withPart(FLY, {
  hip: [-0.12, 1.72, -0.2], hipR: [0.2, 0.1, -0.08], back: [0.34, 0.1, 0.1], look: [0.2, 0.3],
  L: { a: [2.3, 0.62, 0.6], k: [1.3, 1.25, 1.6], f: [0.2, 0.5, 0.9], toe: 0.75 },
  R: { a: [-1.0, 0.46, -0.5], k: [-0.5, 0.2, 1.3] },
})

/** Paddle down: the shaft along the ice in front of his pads, chest over it, the glove low beside. The scramble. */
export const PADDLE: Shape = withPart(FLY, {
  hip: [0.05, 1.45, -0.85], hipR: [0.6, 0, 0], back: [0.8, 0, -0.05], look: [0, 0.3],
  L: { a: [1.52, 0.46, -0.7], k: [0.62, 0.2, 0.6] }, R: { a: [-1.52, 0.46, -0.7], k: [-0.62, 0.2, 0.6] },
  glove: { p: [1.65, 1.0, 1.3], g: [0.5, -0.2, 0.8], n: [0, 0.1, 1], e: [0.9, 0.4, 0.2] },
  block: { p: [-0.75, 0.7, 2.05], g: [-0.2, -0.2, 0.9], n: [-0.05, 0.35, 0.95], e: [-0.9, 0.4, 0.2] },
  heel: [1.75, 0.12, 2.2], ice: 0,
})

/** The last resort, feet first across to his left: down on his right side, one pad on top of the other. */
export const STACK_L: Shape = withPart(FLY, {
  hip: [0.15, 0.95, -0.15], hipR: [0.05, 0.1, -1.05], back: [0.18, 0.1, 0.12], look: [0.5, 0.15],
  L: { a: [2.65, 1.45, 0.2], k: [1.5, 1.9, 0.9], f: [0, 0.05, 1], toe: 0.3 },
  R: { a: [2.6, 0.5, 0.25], k: [1.4, 0.7, 0.9], f: [0, 0.05, 1], toe: 0.3 },
  glove: { p: [0.75, 2.15, 0.7], g: [0.8, 0.2, 0.4], n: [0, 0.1, 1] },
  block: { p: [-2.0, 0.55, 0.85], g: [-0.6, -0.2, 0.6], n: [-0.1, 0.2, 1], e: [-0.6, -0.8, -0.2] }, heel: [-0.35, 0.05, 2.35],
})

/** The poke check: the stick thrown out along the ice at the puck, the whole arm behind it. */
export const POKE: Shape = withPart(SET, {
  hip: [-0.1, 2.05, -0.5], hipR: [0.6, 0, 0], back: [0.65, 0.18, -0.08],
  block: { p: [-1.2, 1.35, 1.9], g: [-0.1, -0.3, 1], n: [-0.3, 0.1, 0.9], e: [-0.9, -0.5, 0.2] }, heel: [-0.35, 0.02, 4.1],
})

/** Every named shape (the gym and the tests read this). */
export const SHAPES: Record<string, Shape> = {
  SET, EASY, REST, FLY, KICK_L, KICK_R: withPart(mirror(KICK_L), { block: { p: [-1.25, 1.55, 0.85] } }), SPLIT_L, SPLIT_R: mirror(SPLIT_L), SLIDE_L, SLIDE_R: mirror(SLIDE_L), KNEE_R, KNEE_L: mirror(KNEE_R),
  HALF_L, HALF_R: mirror(HALF_L), SEAL_L, SEAL_R: withPart(mirror(SEAL_L), {
    // (blocker side: the blocker is in the corner over the post, the glove out in front)
    block: { p: [-1.5, 1.6, 0.85], g: [-0.3, -0.3, 0.8], n: [-0.55, 0, 1] }, glove: { p: [1.1, 1.85, 1.0], g: [0.75, -0.3, 0.5], n: [-0.35, 0, 1] }, heel: [-0.75, 0.02, 2.0],
  }), COVER, TRAP_FLY: withPart(FLY, TRAP), SLUMP, STRETCH_L, STRETCH_R: mirror(STRETCH_L),
  TOE_L, TOE_R: mirror(TOE_L), PADDLE, STACK_L, STACK_R: mirror(STACK_L), POKE,
}
