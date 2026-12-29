/**
 * What the men of the scenes after a game do with their bodies: gliding easy with empty hands, a handshake, cheering, the Cup in both
 * hands. Pure: a body for a man at a second. Nobody stands still like a post: each breathes, shifts his weight and looks about in his own time.
 */
import { ANKLE, bearing, ease, inRink, mixBody, own, type Arm, type Body, type Spot, type V3 } from './man'

const TAU = 2 * Math.PI
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
const flip = (v: V3): V3 => [-v[0], v[1], v[2]]
/** The same arm on his other side. */
export const other = (a: Arm): Arm => ({ at: flip(a.at), out: flip(a.out), ...(a.palm ? { palm: flip(a.palm) } : {}) })

/** An arm at his side, a little bent, the palm in to the thigh; `swing` -1..1 fore and aft. */
const side = (l: 1 | -1, swing = 0): Arm => ({ at: [l * 1.12, 2.86 + 0.07 * Math.abs(swing), 0.3 + 0.42 * swing], out: [l * 0.55, -0.35, -1], palm: [-l, 0, 0.15] })

/** How low his spirits are (0 the winner, 1 the beaten man): his back, his head, how he carries himself. */
export type Low = number

/** Gliding or standing with empty hands: soft knees, now and then a short push. `v` ft/s. */
export function easy(id: string, s: number, low: Low = 0, v = 0): Body {
  const a = own(id, 1), b = own(id, 2), sway = Math.sin(TAU * s * (0.16 + 0.08 * a) + a * 9), breath = Math.sin(TAU * s * 0.27 + b * 9)
  // (a push with one skate, then the other, a second and a half apart; standing he only shifts his weight)
  const beat = Math.sin(TAU * (s / (2.7 + 0.5 * b) + a)), go = clamp(v / 3, 0, 1), pl = Math.max(0, beat) ** 2 * go, pr = Math.max(0, -beat) ** 2 * go
  const stag = 0.16 * (a - 0.5)
  return {
    hip: [0.07 * sway * (1 - go) + 0.09 * (pr - pl), 2.98 - 0.05 * low - 0.05 * Math.abs(beat) * go, -0.06 - 0.06 * low, 0.05 * sway],
    trunk: [0.05 * sway + 0.06 * beat * go, 0.17 + 0.17 * low + 0.012 * breath, -0.025 * sway],
    look: [(0.22 - 0.12 * low) * Math.sin(s * (0.4 + 0.25 * b) + b * 9), 0.05 + 0.3 * low],
    footL: [0.42 + 0.2 * pl, ANKLE, stag - 0.34 * pl, 0.14 + 0.35 * pl, 0], footR: [-0.42 - 0.2 * pr, ANKLE, -stag - 0.34 * pr, -0.14 - 0.35 * pr, 0],
    L: side(1, -0.25 * beat * go - 0.05 * sway), R: side(-1, 0.25 * beat * go + 0.05 * sway), whole: 1,
  }
}

/** Both fists up beside his head, the elbows out and bent. `pump` 0..1. */
export function cheering(id: string, s: number, arms: 'both' | 'L' | 'R' = 'both'): Body {
  const b = easy(id, s), a = own(id, 3), hz = 1.05 + 0.35 * a, p = Math.sin(TAU * (s * hz + a)), up = 0.5 + 0.5 * p
  const arm = (l: 1 | -1): Arm => ({ at: [l * (1.32 + 0.1 * a), 5.75 + 0.42 * up, 0.55], out: [l, -0.35, 0.05], palm: [-l * 0.3, 0, 1] })
  // (down into his knees and up again with it, the skates on the ice)
  return {
    ...b, fists: true, hip: [b.hip[0], 2.86 + 0.2 * up, -0.04, b.hip[3]], trunk: [b.trunk[0] + 0.08 * Math.sin(TAU * s * 0.4 + a * 5), 0.06 + 0.1 * (1 - up), b.trunk[2]], look: [b.look[0], -0.12],
    ...(arms !== 'R' ? { L: arm(1) } : {}), ...(arms !== 'L' ? { R: arm(-1) } : {}),
  }
}

/** Clapping, hands in front of his chest. */
export function clapping(id: string, s: number, low: Low = 0): Body {
  const b = easy(id, s, low), a = own(id, 4), q = own(id, 16), high = low > 0.4 ? 0 : q > 0.82 ? 1.5 : q < 0.25 ? -0.55 : 0, open = 0.08 + 0.34 * (0.5 + 0.5 * Math.cos(TAU * (s * (2.1 + 0.4 * a) + a)))
  const arm = (l: 1 | -1): Arm => ({ at: [l * open, 4.42 + high + 0.25 * (a - 0.5) + 0.1 * l * (a - 0.5), 1.72 - 0.2 * Math.max(0, high)], out: [l * (high > 0 ? 1 : 0.75), high > 0 ? -0.4 : -1, -0.15], palm: [-l, 0, 0], hand: 'open' })
  return { ...b, L: arm(1), R: arm(-1) }
}

/** One arm up and a finger out: at the roof, at somebody up in the stands. */
export function pointing(id: string, s: number, l: 1 | -1 = 1): Body {
  const b = easy(id, s), a = own(id, 9), jab = 0.5 + 0.5 * Math.sin(TAU * 0.8 * s + a * 6)
  const up: Arm = { at: [l * (0.95 + 0.14 * Math.sin(s * 0.9 + a * 4)), 6.05 + 0.16 * jab, 0.85], out: [l, -0.3, 0.15], palm: [-l * 0.55, 0, 0.85] }
  const low: Arm = { at: [-l * 1.02, 3.35, 0.62], out: [-l, -0.3, -0.7], palm: [l, 0, 0.1] }
  return { ...b, point: l > 0 ? 'L' : 'R', trunk: [b.trunk[0] + 0.12 * l, 0.02, b.trunk[2] - 0.05 * l], look: [0.18 * l + 0.4 * b.look[0], -0.34 - 0.04 * jab], L: l > 0 ? up : low, R: l > 0 ? low : up }
}

/** Down on both knees, his fists up, his head back. */
export function onHisKnees(id: string, s: number): Body {
  const b = easy(id, s), a = own(id, 10), up = 0.5 + 0.5 * Math.sin(TAU * 0.62 * s + a * 6), rock = Math.sin(TAU * 0.31 * s + a * 5)
  const arm = (l: 1 | -1): Arm => ({ at: [l * (1.42 + 0.06 * rock), 4.35 + 0.42 * up, 0.62], out: [l, -0.5, 0], palm: [-l * 0.4, 0, 1] })
  return {
    ...b, fists: true, hip: [0.03 * rock, 1.86 + 0.05 * up, -0.12, 0], trunk: [0.06 * rock, -0.04 - 0.05 * up, 0.03 * rock], look: [0.12 * rock, -0.3 + 0.12 * (1 - up)],
    footL: [0.42, 0.5, -1.42, 0.08, 1.15], footR: [-0.42, 0.5, -1.42, -0.08, 1.15], kneeL: [0.12, -0.6, 1], kneeR: [-0.12, -0.6, 1], L: arm(1), R: arm(-1),
  }
}

/** How far apart two men who hold each other stand (ft), and how far each is off the line between them: chest to chest, a head on either side. */
export const HUG = { near: 1.32, off: 0.5 } as const
/** His arms round the other man: one over the shoulder, one under the arm, a slap on the back now and then. Both do the same, so the arms cross. */
export function hugging(id: string, s: number, him: Spot, k: number): Body {
  const b = easy(id, s), a = own(id, 15), rock = Math.sin(TAU * 0.42 * s), slap = Math.max(0, Math.sin(TAU * (1.7 * s + a))) ** 6, c = Math.cos(him.yaw), n = Math.sin(him.yaw)
  const on = (x: number, y: number, z: number): V3 => [him.x + x * c + z * n, y, him.z - x * n + z * c]
  // (his right over the other's left shoulder; his left under the other's right arm; a palm on the back looks at its own man)
  // (the fingers go on the way the arm came: down his back from the shoulder, across it from under the arm)
  const R: Arm = { at: [-0.7, 4.6, 1.4], out: [-0.9, 0.1, 0.1], world: { p: on(0.36, 4.72, -0.6 - 0.1 * slap), k: 1, palm: [n * 0.8, -0.55, c * 0.8], fingers: [-n * 0.55, -0.8, -c * 0.55] } }
  const L: Arm = { at: [0.8, 3.7, 1.3], out: [0.95, -0.35, 0.1], world: { p: on(-0.58, 3.78, -0.5), k: 1, palm: [n * 0.75 + c * 0.6, 0, c * 0.75 - n * 0.6], fingers: [c * 0.7 - n * 0.6, 0.25, -n * 0.7 - c * 0.6] } }
  return mixArms({ ...b, hip: [b.hip[0], 2.96, 0, b.hip[3]], trunk: [b.trunk[0] + 0.05 * rock, 0.12 * k + 0.04, 0.05 * rock], look: [-0.34 * k, 0.16 * k] }, L, R, k)
}
const mixArms = (b: Body, L: Arm, R: Arm, k: number): Body => mixBody(b, { ...b, L, R }, k)

/** Bent over, his hands on his knees: he watches, or cannot. */
export function spent(id: string, s: number): Body {
  const a = own(id, 5), breath = Math.sin(TAU * s * 0.42 + a * 7), up = 0.5 + 0.5 * Math.sin(s * 0.5 + a * 8)
  const arm = (l: 1 | -1): Arm => ({ at: [l * 0.62, 2.52, 0.86], out: [l, 0.1, -0.4], palm: [0, -1, -0.35], fingers: [-0.25 * l, -0.3, 1] })
  return {
    ...easy(id, s, 1), hip: [0.02 * breath, 2.74, -0.62, 0], trunk: [0.05 * (a - 0.5), 0.92 + 0.03 * breath, 0], look: [0.25 * (a - 0.5), 0.75 - 0.5 * up],
    footL: [0.52, ANKLE, 0.02, 0.2, 0], footR: [-0.52, ANKLE, -0.02, -0.2, 0], L: arm(1), R: arm(-1),
  }
}

/** On his right knee, upright (the front row of a team picture). */
export function kneeling(id: string, s: number): Body {
  const b = easy(id, s), a = own(id, 6), breath = Math.sin(TAU * s * 0.27 + a * 9)
  return {
    ...b, hip: [0, 1.95, -0.1, 0], trunk: [0.04 * (a - 0.5), 0.05 + 0.012 * breath, 0], look: [0.03 * breath, 0.02],
    footL: [0.45, ANKLE, 0.95, 0.12, 0], footR: [-0.38, 0.5, -1.35, 0, 1.15], kneeR: [-0.1, -0.6, 1],
    L: { at: [0.5, 2.62, 1.0], out: [1, -0.2, -0.2], palm: [0, -1, 0], fingers: [-0.3, -0.2, 1] }, R: { at: [-0.85, 2.3, 0.35], out: [-0.7, -0.1, -1], palm: [1, -0.3, 0] },
  }
}

/**
 * Two men and their right hands. `d`: how far ahead of him the other man is (ft, along his own way): he puts his hand out from `from`, has
 * the other's at `full`, holds it until `off` and has let go at `gone`; the lines all but stand while it lasts (handshake.ts `progress`).
 */
export const SHAKE = { from: 3.5, full: 1.78, off: 0.56, gone: -0.8, mid: 1.17, high: 3.62, lane: 1.28 } as const
/**
 * The clasp, one for both of them: it lies halfway between their two right shoulders, palm on palm, thumbs up, webs together. Each man's
 * hand is the other's turned half round about the upright through it, so whoever asks gets his half of the same thing.
 */
export function clasp(me: Spot, him: Spot, up: number): { p: V3; palm: V3; fingers: V3 } {
  const sh = (m: Spot): V3 => inRink(m, [-0.64, 0, 0.12]), a = sh(me), b = sh(him), dx = b[0] - a[0], dz = b[2] - a[2], d = Math.hypot(dx, dz) || 1, x = dx / d, z = dz / d
  // (the fingers a little down, under the edge of the other hand)
  const down = 0.26, c = Math.cos(down), s = Math.sin(down)
  return { p: [(a[0] + b[0]) / 2 - x * 0.035, SHAKE.high + up, (a[2] + b[2]) / 2 - z * 0.035], palm: [z, 0, -x], fingers: [x * c, -s, z * c] }
}
/** ... and past a goalie: his blocker is out ahead of him, so the touch comes earlier, while there is still arm for it. */
export const TAP = { from: 4.1, full: 3.25, off: 2.35, gone: 1.6, at: [-1.1, 3.62, 1.55] as V3 } as const
export const tapK = (d: number): number => ease(TAP.from, TAP.full, d) * ease(TAP.gone, TAP.off, d)
export const shakeK = (d: number): number => ease(SHAKE.from, SHAKE.full, d) * ease(SHAKE.gone, SHAKE.off, d)

/**
 * How two men shake: `f` pumps a second, `a` how big (ft), `ph` where in it they start, `nod` how much they say with their heads, `hug` how
 * much of the left arm goes round the other's back. The two get the same one, so their hands stay together.
 */
export interface Manner { f: number; a: number; ph: number; nod: number; hug?: boolean }
const PLAIN: Manner = { f: 2.2, a: 0.085, ph: 0, nod: 0 }
/**
 * His right hand in the other man's, his eyes on him. `k` how much of it, `word` how much more it is than a handshake: he leans in
 * and his left hand goes to the other man's arm. Both men ask with the same numbers, so both hands come to one place.
 */
export function shaking(id: string, s: number, me: Spot, him: Spot, k: number, word: number, low: Low, v: number, beaten: boolean, pat = false, how: Manner = PLAIN): Body {
  // (two pumps and a bit in the time they have it; less while they talk)
  const b = easy(id, s, low, v), pump = how.a * Math.sin(TAU * (how.f * s + how.ph)) * (how === PLAIN ? 1 - 0.6 * word : 1) * k, dx = him.x - me.x, dz = him.z - me.z, dist = Math.hypot(dx, dz) || 1, mine = clasp(me, him, pump)
  const to = clamp(bearing(me, him.x, him.z), -1.25, 1.25), turn = to * k
  const toward = (a: V3, c: V3, q: number): V3 => a.map((v, i) => v + (c[i]! - v) * q) as V3
  const R: Arm = { ...b.R, out: toward(b.R.out, [-0.75, -0.8, -0.45], k), world: { ...mine, k } }
  // (the left hand: round the back of the other's hand and wrist, or two pats on his shoulder from outside and a hand that stays there. Both
  // with the palm in, which is how a hand comes across to a man in front; flat on his chest no wrist folds back far enough)
  const cr = Math.cos(him.yaw), sr = Math.sin(him.yaw), ux = dx / dist, uz = dz / dist, off = 0.2 * (0.5 - 0.5 * Math.cos(TAU * 1.55 * s)) * (1 - ease(0.8, 1, word) * 0.4)
  const pats: NonNullable<Arm['world']> = { p: [him.x - cr * (0.98 + off) - ux * 0.05, 4.5, him.z + sr * (0.98 + off) - uz * 0.05], k: word, palm: [cr, -0.15, -sr], fingers: [ux, 0.45, uz] }
  // (over the top of the clasp, across the back of his wrist: his elbow is out, so the forearm comes in from the side and the hand lies on along it)
  const m = mine.palm, both: NonNullable<Arm['world']> = { p: [mine.p[0] + m[0] * 0.13 + ux * 0.27, mine.p[1] + 0.16, mine.p[2] + m[2] * 0.13 + uz * 0.27], k: word, palm: [-m[0] * 0.72, -0.68, -m[2] * 0.72], fingers: [ux * 0.75 - m[0] * 0.6, 0.05, uz * 0.75 - m[2] * 0.6] }
  // (a quick hug: hands still clasped between them, the left arm round the outside of the other's shoulder, the hand flat behind it, and a slap there)
  const slap = 0.1 * Math.max(0, Math.sin(TAU * (1.9 * s + how.ph))) ** 4, on = (x: number, y: number, z: number): V3 => [x * cr + z * sr, y, z * cr - x * sr], back = on(-1.04 - slap, 0, -0.05)
  const round: NonNullable<Arm['world']> = { p: [him.x + back[0], 4.4, him.z + back[2]], k: word, palm: on(0.9, -0.1, 0.35), fingers: on(0.3, 0.3, -0.9) }
  const L: Arm = word > 0 ? { ...b.L, out: toward(b.L.out, [0.8, -0.6, 0.1], word), world: how.hug ? round : pat ? pats : both } : b.L
  return {
    ...b, L, R, hands: { L: (pat || how.hug) && word > 0.3 ? 'open' : 'soft', R: k > 0.55 ? 'clasp' : k > 0.05 ? 'open' : 'soft' },
    trunk: [b.trunk[0] + 0.3 * turn, b.trunk[1] + 0.05 * k + (beaten ? 0.06 : 0.1) * word, b.trunk[2]],
    look: [b.look[0] * (1 - k) + 0.85 * turn, b.look[1] * (1 - 0.6 * k) + 0.05 * k + 0.05 * word * Math.sin(TAU * 0.9 * s + own(id, 8) * 6) + 0.16 * how.nod * k * Math.max(0, Math.sin(TAU * (1.15 * s + how.ph + 0.2 * own(id, 8))))],
  }
}

/** The Cup in both hands by its handles: `lift` 0 before his chest, 1 over his head. Where it is in his own frame (the middle of its foot). */
export function cupHeld(lift: number, s: number): { at: V3; tilt: number } {
  const k = ease(0, 1, lift), bob = 0.05 * Math.sin(TAU * 0.7 * s) * k
  return { at: [0, 2.95 + 3.2 * k + bob, 1.22 - 0.72 * k + 0.42 * Math.sin(Math.PI * k)], tilt: 0.12 * (1 - k) - 0.06 * k }
}
/** On its way up a hand lets go of its handle and goes under the foot, the left one first: 0 on the handle, 1 under the foot. */
export const regrip = (lift: number, l: 1 | -1): number => (l > 0 ? ease(0.16, 0.4, lift) : ease(0.3, 0.54, lift))
/**
 * His arms with it: `L` and `R` = where his two hands go in the building. Before him a fist is closed round each handle, thumb up; overhead
 * the flat of each hand is under the edge of the foot, its fingers up along it. `whole`: standing (1) or skating with it (0).
 */
export function withCup(id: string, s: number, lift: number, L: V3, R: V3, yaw: number, whole: number): Body {
  const b = easy(id, s), k = ease(0, 1, lift), c = Math.cos(yaw), n = Math.sin(yaw), up = ease(0.2, 0.75, lift)
  // (the fingers come up with the Cup, whatever the hand is on)
  const arm = (l: 1 | -1, p: V3, under: number): Arm => ({
    at: [l * 0.75, 4 + 2.7 * k, 1.1], out: [l * (0.55 + 0.45 * k), -0.9 + 0.35 * k, -0.2 + 0.1 * k],
    world: { p, k: 1, palm: [-l * c, 0.1 * up, l * n], fingers: [n * (1 - up) + 0.08 * l * c * up, 0.12 + 0.88 * up, c * (1 - up) - 0.08 * l * n * up], closed: under < 0.5 }, hand: under < 0.5 ? 'fist' : 'soft',
  })
  return { ...b, whole, hip: [b.hip[0], 2.94 + 0.08 * k, -0.08, 0], trunk: [b.trunk[0] * 0.4, 0.12 - 0.08 * k, 0], look: [b.look[0] * 0.5, 0.18 - 0.42 * k], L: arm(1, L, regrip(lift, 1)), R: arm(-1, R, regrip(lift, -1)) }
}
