/**
 * A man hurt, and the two who see to him, keyed by hand: down he is never still (his head drops, he holds the place, sits back on his heels,
 * goes over again), then onto one knee, up slowly, and off on one leg between his helpers, who push for all three. injuryScene.ts has the times.
 *
 * Feet in his own frame: +x his left, +z ahead. `him*` are written for a left shot (the glove away from his stick holds the place) and mirrored
 * for a right shot; the helpers' are true left and right (`forRig` turns them). Pure: swingRig.ts keyWhole puts them on the bones.
 */
import type { DownBody } from './swingRig'
import { getupPose, type GetupKind } from './getupPose'

const SK = 0.77
const ss = (u: number): number => { const t = Math.min(1, Math.max(0, u)); return t * t * (3 - 2 * t) }
type Full = Required<Omit<DownBody, 'straight'>>
export type HurtPose = Full & { /** His hand on the ice, or on his own knee as he rises (own frame). */ prop: number[] }
const mixA = (a: number[], b: number[], k: number): number[] => a.map((v, i) => v + (b[i]! - v) * k)
const mix = <T extends Record<string, number[]>>(a: T, b: T, k: number): T => {
  if (k <= 0) return a
  if (k >= 1) return b
  const out: Record<string, number[]> = {}
  for (const n of Object.keys(a)) out[n] = mixA(a[n]!, b[n]!, k)
  return out as T
}

/** The leg he kneels on, for hips at this height and place: the knee and the whole shin on the ice, the skate's toe down behind him. */
const THIGH = 1.44, SHIN = 1.18, KNEE_Y = 0.36, SHIN_Y = 0.46
function kneel(x: number, y: number, z: number): { foot: number[]; knee: number[] } {
  const kz = z + Math.sqrt(Math.max(0.05, THIGH * THIGH - (y - KNEE_Y) ** 2)), fz = kz - Math.sqrt(SHIN * SHIN - (SHIN_Y - KNEE_Y) ** 2)
  return { foot: [x * 1.25, SHIN_Y, fz, Math.sign(x) * 0.08, 1.5], knee: [Math.sign(x) * 0.12, KNEE_Y - (y + SHIN_Y) / 2, kz - (z + fz) / 2] }
}
const onKnees = (y: number, z: number, seat: number, trunk: number[], look: number[], prop: number[], x = 0): HurtPose => {
  const a = kneel(0.36, y, z), b = kneel(-0.36, y, z)
  return { hip: [x, y, z, 0], pelvis: [seat, 0], trunk, look, back: a.foot, front: b.foot, kneeBack: a.knee, kneeFront: b.knee, prop }
}
/** Over his arm, his head down; his forehead nearly on the ice; sat back on his heels, bent over the place. */
const FOURS = onKnees(1.6, -0.55, 1.2, [0.06, 1.42, 0.06], [0.05, 1.6], [-0.62, 0.2, 1.35])
const HEAD_DOWN = onKnees(1.42, -0.6, 1.35, [0.12, 1.62, 0.1], [0.12, 1.95], [-0.7, 0.2, 1.3], 0.05)
const HEELS = onKnees(1.12, -0.75, 0.65, [-0.05, 0.95, 0.08], [-0.1, 1.25], [-0.72, 0.2, 0.55])
const HEELS_UP = onKnees(1.18, -0.72, 0.5, [-0.1, 0.72, 0.14], [-0.25, 0.75], [-0.74, 0.22, 0.5])
const LOOP: Array<[number, HurtPose]> = [[0, FOURS], [0.9, HEAD_DOWN], [2.1, HEAD_DOWN], [3.2, HEELS], [4.1, HEELS_UP], [4.9, HEELS], [5.9, FOURS]]
const LOOP_S = 5.9
/** His lower glove as he comes out of his fall (left shot's frame): on the ice in front of him, or on his belly when he is on his back. */
export const LOW_GLOVE = { front: [0.45, 0.25, 1.25], back: [0.35, 1.25, -0.75] } as const

const KNEE: HurtPose = (() => {
  const k = kneel(0.36, 1.76, -0.1)
  return { hip: [0.04, 1.76, -0.1, 0], pelvis: [0.55, 0], trunk: [0.05, 0.95, 0.06], look: [0.05, 1.1], back: k.foot, front: [-0.42, SK, 0.95, 0, 0], kneeBack: k.knee, kneeFront: [-0.2, 0.5, 1], prop: [-0.42, 2.05, 1.0] }
})()
const PUSH_UP: HurtPose = { hip: [-0.12, 2.12, 0.35, 0], pelvis: [0.75, 0], trunk: [0.05, 1.1, 0.05], look: [0, 1.2], back: [0.44, 0.92, -0.95, 0.05, 1.0], front: [-0.38, SK, 0.75, 0, 0], kneeBack: [0.1, 0, 1], kneeFront: [-0.2, 0.2, 1], prop: [-0.42, 2.2, 1.05] }
/** On his good leg, the other skate just off the ice behind it, bent over. */
const ONE_LEG: HurtPose = { hip: [-0.16, 2.66, 0, 0], pelvis: [0.3, 0.04], trunk: [0, 0.62, 0], look: [0, 0.85], back: [0.34, 1.02, -0.5, 0.05, 0.45], front: [-0.26, SK, 0.1, -0.02, 0], kneeBack: [0.12, 0, 1], kneeFront: [-0.12, 0, 1], prop: [-0.75, 2.7, 0.75] }

/** The pushes that take the three off: one every `everyS`, by one skate and then the other. */
export const PUSH = { everyS: 0.95, side: 0.56, inside: 0.18, back: 0.85, lift: 0.24 } as const

export interface HurtClock {
  /** Since the fall let go of him (s), until he starts to get up, how long that takes, and since he started to (s, negative before). */
  u: number
  riseS: number
  r: number
}
/** He is on one knee this long before he starts up (s). */
const KNEE_S = 1.1

/** The hurt man at this moment, from lying there to gliding off on one leg. */
export function himPose(kind: GetupKind, c: HurtClock, walkT: number): HurtPose {
  // on his back he lies a moment longer, sits up over his arm and rolls onto his knees; on his front he only has to draw them up
  const over = kind === 'back' ? 2.3 : 0.45, on = over + (kind === 'back' ? 0.9 : 0.75)
  const g = getupPose(kind, kind === 'back' ? 0.54 * Math.min(1, Math.max(0, (c.u - 0.8) / 1.5)) : Math.min(0.5, Math.max(0, c.u) * 0.6))!
  const lying: HurtPose = { hip: g.hip, pelvis: g.pelvis!, trunk: g.trunk, look: [g.look[0]!, g.look[1]! + 0.5 * ss(c.u / 0.6)], back: g.back, front: g.front, kneeBack: g.kneeBack!, kneeFront: g.kneeFront!, prop: g.grip }
  const at = ((c.u - on) % LOOP_S + LOOP_S) % LOOP_S
  let i = 0
  while (i < LOOP.length - 2 && LOOP[i + 1]![0] <= at) i++
  const [a, A] = LOOP[i]!, [b, B] = LOOP[i + 1]!
  let p = c.u < on ? mix(lying, FOURS, ss((c.u - over) / (on - over))) : mix(A, B, ss((at - a) / (b - a)))
  p = mix(p, KNEE, ss((c.r + KNEE_S) / KNEE_S))
  // (he breathes hard, his head goes from side to side and drops)
  const live = ss(c.u - 0.5), breath = Math.sin(c.u * 2.6) * live, roll = Math.sin(c.u * 1.35) * live
  p = { ...p, hip: [p.hip[0]! + 0.08 * roll, p.hip[1]! + 0.04 * breath, p.hip[2]! + 0.06 * breath, p.hip[3]!], trunk: [p.trunk[0]! + 0.09 * roll, p.trunk[1]! + 0.06 * breath + 0.05 * roll, p.trunk[2]! + 0.09 * roll], look: [p.look[0]! + 0.12 * roll, p.look[1]! + 0.08 * breath + 0.18 * Math.max(0, roll)] }
  const k = c.r / c.riseS
  p = mix(p, PUSH_UP, ss((k - 0.12) / 0.4))
  // (each push of the men beside him rocks him forward a little, and he hangs on them between)
  const beat = Math.sin((walkT / PUSH.everyS) * 2 * Math.PI) * ss(walkT)
  const leg: HurtPose = { ...ONE_LEG, hip: [ONE_LEG.hip[0]!, ONE_LEG.hip[1]! + 0.045 * beat, 0.05 * beat, 0], trunk: [0, 0.62 - 0.05 * beat, 0.03 * beat], look: [0.1 * Math.sin(walkT * 0.8), 0.85 - 0.25 * ss(Math.sin(walkT * 0.55) * 2 - 0.6)], back: [0.34, 1.02 + 0.05 * beat, -0.5 - 0.08 * beat, 0.05, 0.45] }
  return mix(p, leg, ss((k - 0.5) / 0.5))
}

/** A body in true left and right. */
export interface TrueBody { hip: number[]; pelvis: number[]; trunk: number[]; look: number[]; L: number[]; R: number[]; kneeL: number[]; kneeR: number[] }
/** ...as keyBody wants it for this man (its keys are a left shot's, mirrored for a right shot). */
export function forRig(b: TrueBody, mirrored: boolean): Full {
  if (!mirrored) return { hip: b.hip, pelvis: b.pelvis, trunk: b.trunk, look: b.look, back: b.L, front: b.R, kneeBack: b.kneeL, kneeFront: b.kneeR }
  const foot = (f: number[]): number[] => [-f[0]!, f[1]!, f[2]!, -f[3]!, f[4]!], knee = (k: number[]): number[] => [-k[0]!, k[1]!, k[2]!]
  return {
    hip: [-b.hip[0]!, b.hip[1]!, b.hip[2]!, -b.hip[3]!], pelvis: [b.pelvis[0]!, -b.pelvis[1]!], trunk: [-b.trunk[0]!, b.trunk[1]!, -b.trunk[2]!], look: [-b.look[0]!, b.look[1]!],
    back: foot(b.R), front: foot(b.L), kneeBack: knee(b.kneeR), kneeFront: knee(b.kneeL),
  }
}

/** A man bent over him (`lead`) or standing by, `t` s of the clock; `turn` = which way the hurt man is from ahead (rad), `own` 0..1 = his own habits. */
export function byHim(lead: boolean, t: number, own: number): TrueBody {
  const a = Math.sin(t * 0.9 + own * 6), b = Math.sin(t * 0.47 + own * 11)
  // (now and then he looks up, for the bench and the man with the kit)
  const up = ss(Math.sin(t * 0.7 + own * 5) * 3 - 1.7)
  const sway = 0.07 * b
  if (lead) return {
    hip: [sway * 1.6, 2.12 + 0.11 * a, -0.35 + 0.08 * b, 0], pelvis: [0.62, 0], trunk: [0.12 * b, 1.08 + 0.09 * a, 0.05 * b], look: [0.7 * up * (own > 0.5 ? 1 : -1), 0.95 - 0.8 * up],
    L: [0.52, SK, -0.35, 0.18, 0], R: [-0.46, SK, 0.3, -0.12, 0], kneeL: [0.3, 0, 1], kneeR: [-0.25, 0, 1],
  }
  return {
    hip: [sway * 2.6, 2.66 + 0.05 * a, -0.1, 0], pelvis: [0.25, 0], trunk: [0.16 * b, 0.55 + 0.08 * a, -0.05 * b], look: [0.8 * up * (own > 0.5 ? 1 : -1), 0.6 - 0.5 * up],
    L: [0.48, SK, -0.1 + 0.05 * b, 0.15, 0], R: [-0.48, SK, 0.12, -0.15, 0], kneeL: [0.2, 0, 1], kneeR: [-0.2, 0, 1],
  }
}

/** One skate through a push and back under him: `q` 0..1, `s` its side, `out` how far to the side it goes. */
function pushFoot(q: number, s: 1 | -1, out: number, amp: number): number[] {
  const x0 = 0.33
  // out and back on its edge, picked up, set down again under him, and it glides
  const k = q < 0.42 ? ss(q / 0.42) : q < 0.7 ? 1 - ss((q - 0.42) / 0.28) : 0
  const up = q > 0.42 && q < 0.7 ? Math.sin(((q - 0.42) / 0.28) * Math.PI) : 0
  const e = k * amp
  return [s * (x0 + out * e), SK + PUSH.lift * up * amp, 0.12 - (PUSH.back + 0.12) * e, s * 0.5 * e, 0.3 * e + 0.25 * up * amp]
}
/** A man with the hurt one at his side (`s` = +1 on his left): short pushes, one skate and then the other, leaning a little into him. */
export function besideHim(s: 1 | -1, walkT: number, speed: number, own: number): TrueBody {
  const amp = Math.min(1, Math.max(0, speed / 4.5)), f = (((walkT + own * 0.12) / (2 * PUSH.everyS)) % 1 + 1) % 1, g = (f + 0.5) % 1
  const outer = pushFoot(f, -s as 1 | -1, PUSH.side, amp), inner = pushFoot(g, s, PUSH.inside, amp)
  // his weight is over the skate that is not pushing
  const w = Math.sin(f * 2 * Math.PI) * amp
  const at = ss(Math.sin(walkT * 0.9 + own * 6) * 2.5 - 1.2)
  return {
    hip: [s * 0.13 * w, 2.7 - 0.05 * Math.abs(w), 0, 0], pelvis: [0.28, -s * 0.03 * w], trunk: [s * 0.12, 0.46 + 0.04 * Math.abs(w), s * 0.05], look: [s * 0.65 * at, 0.12 + 0.4 * at],
    L: s > 0 ? inner : outer, R: s > 0 ? outer : inner, kneeL: [0.14, 0, 1], kneeR: [-0.14, 0, 1],
  }
}
export function mixBody(a: TrueBody, b: TrueBody, k: number): TrueBody {
  return mix(a as unknown as Record<string, number[]>, b as unknown as Record<string, number[]>, k) as unknown as TrueBody
}
