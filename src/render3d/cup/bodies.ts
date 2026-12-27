/**
 * What the men of the scenes after a game do with their bodies: gliding easy with empty hands, a handshake, cheering, the Cup in both
 * hands. Pure: a body for a man at a second. Nobody stands still like a post: each breathes, shifts his weight and looks about in his own time.
 */
import { ANKLE, bearing, ease, own, type Arm, type Body, type Spot, type V3 } from './man'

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
  const b = easy(id, s, low), a = own(id, 4), open = 0.08 + 0.34 * (0.5 + 0.5 * Math.cos(TAU * (s * (2.1 + 0.4 * a) + a)))
  const arm = (l: 1 | -1): Arm => ({ at: [l * open, 4.42 + 0.25 * (a - 0.5) + 0.1 * l * (a - 0.5), 1.72], out: [l * 0.75, -1, -0.15], palm: [-l, 0, 0] })
  return { ...b, L: arm(1), R: arm(-1) }
}

/** Bent over, his hands on his knees: he watches, or cannot. */
export function spent(id: string, s: number): Body {
  const a = own(id, 5), breath = Math.sin(TAU * s * 0.42 + a * 7), up = 0.5 + 0.5 * Math.sin(s * 0.5 + a * 8)
  const arm = (l: 1 | -1): Arm => ({ at: [l * 0.62, 2.52, 0.86], out: [l, 0.1, -0.4], palm: [0, -1, -0.35] })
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
    L: { at: [0.5, 2.62, 1.0], out: [1, -0.2, -0.2], palm: [0, -1, 0] }, R: { at: [-0.85, 2.3, 0.35], out: [-0.7, -0.1, -1], palm: [1, -0.3, 0] },
  }
}

/** Where a pair's right hands meet, and how the shake goes. `d`: how far ahead of him the other man is (ft, against his way). */
export const SHAKE = { from: 3.5, full: 2.35, off: 0.35, gone: -0.75, high: 3.42, lane: 1.28 } as const
export const shakeK = (d: number): number => ease(SHAKE.from, SHAKE.full, d) * ease(SHAKE.gone, SHAKE.off, d)

/**
 * His right hand in the other man's, his eyes on him. `k` how much of it, `word` how much more it is than a handshake: he leans in
 * and his left hand goes to the other man's arm. Both men ask with the same numbers, so both hands come to one place.
 */
export function shaking(id: string, s: number, me: Spot, him: Spot, k: number, word: number, low: Low, v: number, beaten: boolean): Body {
  const b = easy(id, s, low, v), pump = 0.055 * Math.sin(TAU * 2.3 * s) * (1 - 0.6 * word)
  const mx = (me.x + him.x) / 2, mz = (me.z + him.z) / 2, dx = him.x - me.x, dz = him.z - me.z, dist = Math.hypot(dx, dz) || 1
  // (two right hands clasp thumbs up, each palm to its own man's left: his is a touch to his right of the middle, the other's to the other side)
  const rx = -Math.cos(me.yaw), rz = Math.sin(me.yaw), p: V3 = [mx + rx * 0.05, SHAKE.high + pump, mz + rz * 0.05], palm: V3 = [-rx, 0, -rz]
  const to = clamp(bearing(me, him.x, him.z), -1.25, 1.25), turn = to * k
  // (the outside of his right upper arm, which goes out and back from the shoulder to the clasp)
  const lx = him.x - (dx / dist) * 0.1, lz = him.z - (dz / dist) * 0.1, cr = Math.cos(him.yaw), sr = Math.sin(him.yaw), hr: V3 = [lx - cr * 1.24, 4.24, lz + sr * 1.24]
  const R: Arm = { ...b.R, out: [-0.75, -0.8, -0.45], world: { p, k, palm } }
  const L: Arm = word > 0 ? { ...b.L, out: [0.8 , -0.6, -0.1 + 0.2 * word], world: { p: hr, k: word, palm: [cr, 0, -sr] } } : b.L
  return {
    ...b, L, R,
    trunk: [b.trunk[0] + 0.3 * turn, b.trunk[1] + 0.05 * k + (beaten ? 0.06 : 0.1) * word, b.trunk[2]],
    look: [b.look[0] * (1 - k) + 0.85 * turn, b.look[1] * (1 - 0.6 * k) + 0.05 * k + 0.05 * word * Math.sin(TAU * 0.9 * s + own(id, 8) * 6)],
  }
}

/** The Cup in both hands by its handles: `lift` 0 before his chest, 1 over his head. Where it is in his own frame (the middle of its foot). */
export function cupHeld(lift: number, s: number): { at: V3; tilt: number } {
  const k = ease(0, 1, lift), bob = 0.05 * Math.sin(TAU * 0.7 * s) * k
  return { at: [0, 2.95 + 3.2 * k + bob, 1.22 - 0.72 * k + 0.42 * Math.sin(Math.PI * k)], tilt: 0.12 * (1 - k) - 0.06 * k }
}
/** His arms with it: `L` and `R` = its handles in the building. `whole`: standing (1) or skating with it (0). */
export function withCup(id: string, s: number, lift: number, L: V3, R: V3, yaw: number, whole: number): Body {
  const b = easy(id, s), k = ease(0, 1, lift), c = Math.cos(yaw), n = Math.sin(yaw)
  const arm = (l: 1 | -1, p: V3): Arm => ({ at: [l * 0.75, 4 + 2.7 * k, 1.1], out: [l * (0.55 + 0.45 * k), -0.9 + 0.35 * k, -0.2 + 0.35 * k], world: { p, k: 1, palm: [-l * c * (1 - 0.45 * k), 0.75 * k, l * n * (1 - 0.45 * k)] } })
  return { ...b, whole, fists: k < 0.6, hip: [b.hip[0], 2.94 + 0.08 * k, -0.08, 0], trunk: [b.trunk[0] * 0.4, 0.12 - 0.08 * k, 0], look: [b.look[0] * 0.5, 0.18 - 0.42 * k], L: arm(1, L), R: arm(-1, R) }
}
