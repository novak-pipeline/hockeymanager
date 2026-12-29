/**
 * The night a number goes to the rafters: in the dark house both teams stand on their blue lines, the man walks out over a carpet in
 * a suit, stops at centre ice and waves, the scoreboard shows who he was, and his banner goes up while he watches. His way and his
 * body, the men, the banner, the cameras and the lamps are here; the show (show.ts) puts them in its running order, and
 * honoured.ts puts the body on a man.
 */
import * as THREE from 'three'
import type { NumberTimes } from '@render2d/broadcast/pregameScript'
import type { HalfPlan } from './warmup'
import type { LightState, Spot as Lamp } from './lightShow'
import { move, type ShowShot3 } from './shots'
import { DT } from './mover'
import { BLUE_FT } from './ceremony'
import type { BannerNow, Slot } from './bannerNight'
import { BANNER_H } from '../rafterBanner'
import { easy } from '../cup/bodies'
import { ease, mixBody, own as his, type Arm, type Body, type Spot, type V3 } from '../cup/man'

export interface NightMan { id: string; name: string; number: number; /** There is a man to walk out. */ here: boolean; years: string; rows: Array<[string, string]>; /** What the rows count. */ of: string; /** How old he is tonight. */ age?: number; slot: Slot }

const TAU = 2 * Math.PI
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
/** Where the banner leaves the ice: behind him as he waves. */
export const RISE = { x: 0, z: 27 } as const
/** An easy walk, ft/s: over the whole length of it he has just come through the gate as the part begins. */
const PACE = 4.05

/** Where he is `t` seconds into the part: from the gate to centre ice, round to the near stands, and later round to his banner. */
export function route(T: NumberTimes, gate: { x: number; z: number }): (t: number) => Spot {
  const L = Math.hypot(gate.x, gate.z), ux = gate.x / L, uz = gate.z / L, slow = Math.min(1.8, T.stop * 0.5) /* (the last three steps get shorter) */, v = Math.min(PACE, L / Math.max(0.1, T.stop - slow / 2)), from = v * (T.stop - slow / 2)
  const walk = Math.atan2(-ux, -uz), front = walk > 0 ? Math.PI : -Math.PI
  return (t) => {
    const u = T.stop - t, left = u >= slow ? v * (u - slow / 2) : u > 0 ? (v * u * u) / (2 * slow) : 0
    const yaw = mix(mix(walk, front, ease(T.stop - 0.9, T.stop + 0.6, t)), 0, ease(T.board + 0.2, Math.min(T.rise + 0.2, T.board + 2.9), t))
    const d = t < 0 ? from - v * t : left
    return { x: ux * d, z: uz * d, yaw }
  }
}

/** His own measures: how high his ankle is over the sole, his leg from hip to ankle, how far his toe and heel lie from under the ankle (ft). */
export interface Legs { ankle: number; leg: number; toe: number; heel: number; /** From the middle of his hips out to the joint of a leg. */ wide?: number }
export const LEGS: Legs = { ankle: 0.42, leg: 2.62, toe: 0.55, heel: 0.2 }
/** Seconds of one step, and how much of it a shoe stays down before and after the hips pass over it. */
const STEP = 0.55, DOWN = 0.6
export interface Shoe { x: number; y: number; z: number; yaw: number; tip: number; down: boolean }

/** No two steps of a man are the same: a number of its own (-1..1) for each step. */
const odd = (k: number, what: number): number => 2 * his(`step ${k}`, what) - 1
/** When his hips pass over his `k`th step (even = left). */
const stepAt = (k: number): number => STEP * k + 0.024 * odd(k, 1)
/** Where in his walk he is: whole numbers as he stands over a shoe, even = the left one. */
function phase(t: number): number {
  let k = Math.floor(t / STEP)
  if (stepAt(k) > t) k--
  else if (stepAt(k + 1) <= t) k++
  return k + (t - stepAt(k)) / (stepAt(k + 1) - stepAt(k))
}

/** One shoe on the carpet (his weight goes over the middle of it, so its ankle is a little behind that): it is put down where he will pass, stays there to the hundredth, rolls over its toe and is carried on. */
export function shoe(at: (t: number) => Spot, l: 1 | -1, t: number, B: Legs = LEGS): Shoe {
  const side = l > 0 ? 0 : 1
  let n = 2 * Math.floor((t / STEP - side) / 2) + side
  if (stepAt(n) > t) n -= 2
  else if (stepAt(n + 2) <= t) n += 2
  const m0 = stepAt(n), m1 = stepAt(n + 2)
  // (walking his feet go nearly in one line, under him; where he comes to stand they are as wide as his hips)
  const spot = (k: number): Spot => {
    const m = stepAt(k), p = at(m), q = at(m + 0.3), g = Math.min(1, Math.hypot(q.x - p.x, q.z - p.z)), w = (mix(0.36, 0.165, g) + 0.02 * g * odd(k, 3)) * l, z = -0.17 + 0.07 * g * odd(k, 2)
    return { x: p.x + w * Math.cos(p.yaw) + z * Math.sin(p.yaw), z: p.z - w * Math.sin(p.yaw) + z * Math.cos(p.yaw), yaw: p.yaw + (0.085 + 0.025 * g * odd(k, 4)) * l }
  }
  const a = spot(n), b = spot(n + 2), len = Math.hypot(b.x - a.x, b.z - a.z), go = Math.min(1, len / 3), turn = Math.min(1, Math.abs(b.yaw - a.yaw) / 0.7), up = Math.max(Math.min(1, len / 0.8), turn)
  // (over the toe as it leaves, on the heel as it comes: how far the ankle then stands from flat)
  const push = (k: number): { tip: number; y: number; z: number } => ({ tip: k, y: B.ankle * Math.cos(k) + B.toe * Math.sin(k), z: B.toe * (1 - Math.cos(k)) + B.ankle * Math.sin(k) })
  const land = (k: number): { tip: number; y: number; z: number } => ({ tip: -k, y: B.ankle * Math.cos(k) + B.heel * Math.sin(k), z: -B.heel * (1 - Math.cos(k)) - B.ankle * Math.sin(k) })
  const PUSH = 0.85 * go, LAND = 0.34 * go, on = (s: Spot, f: { tip: number; y: number; z: number }, down: boolean): Shoe => ({ x: s.x + Math.sin(s.yaw) * f.z, y: f.y, z: s.z + Math.cos(s.yaw) * f.z, yaw: s.yaw, tip: f.tip, down })
  const d = DOWN * STEP
  if (t < m0 + d) return on(a, push(PUSH * Math.max(0, ((t - m0) / d - 0.1) / 0.9) ** 1.8), true)
  if (t >= m1 - d) return on(b, land(LAND * (1 - ease(0, 0.36, (t - m1 + d) / d))), true)
  const u = (t - m0 - d) / (m1 - m0 - 2 * d), k = u * u * (3 - 2 * u), p = on(a, push(PUSH), false), q = on(b, land(LAND), false), yaw = mix(p.yaw, q.yaw, k), by = 0.05 * up * l * Math.sin(Math.PI * u) ** 2 // (round the other shoe)
  return { x: mix(p.x, q.x, k) + by * Math.cos(yaw), y: mix(p.y, q.y, k) + 0.15 * up * Math.sin(Math.PI * u) ** 2, z: mix(p.z, q.z, k) - by * Math.sin(yaw), yaw, tip: mix(p.tip, q.tip, ease(0, 0.95, u)), down: false }
}

/** An arm hanging from its shoulder: it swings from there, further forward than back, bends a little as it comes up and crosses a little in front of him. */
const arm = (l: 1 | -1, swing: number, hip: number): Arm => { const f = Math.max(0, swing); return { at: [l * (0.76 - 0.12 * f), hip - 0.55 + 0.3 * f * f + 0.1 * swing * swing, 0.13 + (swing > 0 ? 0.85 : 0.62) * swing], reach: 0.978 - 0.02 * f, out: [l * 0.14, -0.2, -1], palm: [-l, 0, 0.15 + 0.2 * f], hand: 'soft' } }

/** All of him `t` seconds into the part, in his own frame. */
export function guestBody(id: string, T: NumberTimes, at: (t: number) => Spot, t: number, banner: BannerNow | null, B: Legs = LEGS): Body {
  const me = at(t), base = easy(id, t), wide = B.wide ?? 0.4
  const own = (q: Shoe, p: Spot): [number, number, number, number, number] => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = q.x - p.x, dz = q.z - p.z; return [dx * c - dz * s, q.y, dx * s + dz * c, q.yaw - p.yaw, q.tip] }
  const going = (x: number): number => Math.min(1, Math.hypot(at(x + 0.05).x - at(x - 0.05).x, at(x + 0.05).z - at(x - 0.05).z) / 0.1 / 3)
  // his hips: over the leg he stands on, let down on the side of the one that is in the air, and round with the one that goes ahead
  const hips = (x: number): { x: number; yaw: number; list: number } => { const p = Math.PI * phase(x), g = going(x); return { x: 0.075 * Math.cos(p) * g, yaw: 0.085 * Math.sin(p) * g, list: 0.075 * Math.cos(p + 0.4) * g } }
  const still = mix(0.9965, 0.993, going(t))
  // (they ride as high as the longer of his two legs lets them. The lowest of the moments round now, and then the middle of those: soft, and never higher than he can reach)
  const high = (x: number): number => {
    const p = at(x), h = hips(x)
    return Math.min(...([1, -1] as const).map((l) => { const f = own(shoe(at, l, x, B), p), j = h.x + l * wide * Math.cos(h.yaw), k = -0.02 - l * wide * Math.sin(h.yaw); return f[1] - l * wide * Math.sin(h.list) + Math.sqrt(Math.max(0.5, (still * B.leg) ** 2 - (f[0] - j) ** 2 - (f[2] - k) ** 2)) }))
  }
  const near = Array.from({ length: 9 }, (_, i) => high(t + (i - 4) * 0.03)), hip = [0, 1, 2, 3, 4].reduce((n, i) => n + Math.min(...near.slice(i, i + 5)) / 5, 0) - 0.004
  const L = own(shoe(at, 1, t, B), me), R = own(shoe(at, -1, t, B), me), now = hips(t), moving = going(t), breath = Math.sin(TAU * t * 0.26)
  // (his arms go against his legs, a moment after them, the right one looser than the left; his shoulders go with his arms)
  const swing = (late: number): number => -Math.sin(Math.PI * (phase(t) - late)) * moving, knee = (f: readonly number[]): V3 => { const a = 0.45 * Math.tanh(f[3]! / 0.45); return [Math.sin(a), 0, Math.cos(a)] } // (over his toes, but no further round than a hip goes)
  // (on his way he looks up at the stands, one side and then the other)
  const glance = (a: number, b: number): number => ease(a * T.stop, a * T.stop + 0.7, t) * (1 - ease(b * T.stop - 0.7, b * T.stop, t)), up1 = glance(0.36, 0.56), up2 = glance(0.62, 0.84)
  const plain: Body = {
    ...base, hip: [now.x + 0.25 * base.hip[0] * (1 - moving), hip, -0.02, now.yaw], list: now.list, straight: 0.9985,
    trunk: [0.1 * swing(0.06), 0.035 + 0.025 * moving + 0.01 * breath, -0.2 * now.list], look: [0.3 * base.look[0] * (1 - moving) + 0.46 * up1 - 0.5 * up2, 0.02 - 0.2 * (up1 + up2)],
    footL: L, footR: R, kneeL: knee(L), kneeR: knee(R), L: arm(1, -0.8 * swing(0.1), hip), R: arm(-1, 0.62 * swing(0.14), hip), whole: 1,
  }
  // the wave: his right hand beside his head, from the elbow; he turns with it, slowly, from one side of the stands to the other
  const w = ease(T.stop - 0.35, T.stop + 0.8, t) * (1 - ease(T.board + 0.05, T.board + 0.9, t)), n = t - T.stop, beat = Math.sin(TAU * 1.05 * n) * ease(0.1, 1.2, n), sweep = Math.sin((TAU * n) / 7.5)
  const hand: V3 = [-1.42 - 0.27 * beat, 5.98 - 0.05 * Math.abs(beat), 0.72]
  const wave: Body = { ...plain, trunk: [0.24 * sweep - 0.08, 0.0 + 0.01 * breath, 0.02], look: [0.42 * sweep, -0.16], R: { at: hand, out: [-1, -0.75, -0.1], palm: [0.06 * beat, -0.05, 1], fingers: [-0.34 * beat - 0.06, 1, 0.05], hand: 'open' } }
  // his banner: his eyes go up with it, his right hand on his heart
  const h = ease(T.rise + 0.1, T.rise + 1.3, t), up = banner ? Math.atan2(banner.y - 5.7, Math.hypot(banner.x - me.x, banner.z - me.z)) : 0.7
  const heart: Body = { ...plain, trunk: [0, -0.03 - 0.07 * Math.min(1, up) + 0.012 * breath, 0], look: [0, -Math.min(0.72, up * 0.85)], R: { at: [0.16, 4.38, 0.74], out: [-1, -0.55, 0.1], palm: [0.12, 0, -1], fingers: [1, 0.3, 0.05], hand: 'open' } }
  return mixBody(mixBody(plain, wave, w), heart, h)
}

/** How much of a smile he has (0..1): all of it while he waves, a little of it left as he looks up at his banner. */
export const smile = (T: NumberTimes, t: number): number => ease(T.stop - 0.6, T.stop + 0.7, t) * mix(1, 0.4, ease(T.board, T.rise + 0.6, t))

/** A team on its blue line, looking at centre ice. */
export function lineHalf(side: 'home' | 'away', ids: readonly string[], goalie: string, end: -1 | 1, secs: number): HalfPlan {
  const n = Math.round(secs / DT) + 1, x = end * (BLUE_FT + 1.2)
  const h: HalfPlan = { side, goalie, ids: [...ids], n, x: [], z: [], yaw: [], pucks: [], shots: [], passes: [], bodies: [], caught: null, stream: [], quiet: [{ from: 0, to: secs }] }
  ids.forEach((_, i) => {
    const z = (i - (ids.length - 1) / 2) * 4.1
    h.x.push(new Float32Array(n).fill(x)); h.z.push(new Float32Array(n).fill(z)); h.yaw.push(new Float32Array(n).fill(Math.atan2(-x, -z)))
  })
  return h
}

/** His banner `s` seconds into the part; null = it is not to be seen yet. */
export function numberBanner(s: number, T: NumberTimes, slot: Slot): BannerNow | null {
  if (s < T.board) return null
  const swing = 0.035 * Math.sin(s * 1.3)
  if (s >= T.home) return { x: slot.x, y: mix(slot.y - 11, slot.y, ease(T.home - 1, T.secs - Math.min(0.9, (T.secs - T.home) * 0.35), s)), z: slot.z, swing: swing * (1 - ease(T.home, T.secs, s)), k: 1 }
  const u = Math.max(0, s - T.rise - 0.5), v = 44 / (T.home - T.rise - 0.5)
  return { x: RISE.x, y: BANNER_H / 2 + 0.8 + (u < 1.4 ? (v * u * u) / 2.8 : v * (u - 0.7)), z: RISE.z, swing, k: ease(T.rise - 0.5, T.rise + 0.8, s) }
}

export function numberShots(from: number, T: NumberTimes, end: -1 | 1, slot: Slot, at: (t: number) => Spot, man: boolean): ShowShot3[] {
  const out: ShowShot3[] = [], shot = (a: number, b: number, name: string, cam: ShowShot3['cam']): void => { if (b - a > 0.05) out.push({ from: from + a, to: from + b, name, cam }) }
  const house = move([-end * 5, 21, -41], [-6, 1, 13], [-end * 3, 18, -40], [-4, 1, 9], 58)
  if (man && T.stop > 0) {
    const long = T.stop > 6, a = long ? T.stop * 0.36 : 0, b = long ? T.stop * 0.68 : T.stop * 0.5, mid = T.stop + (T.board - T.stop) * 0.52
    const by = (s: number, on: number, off: number, py: number, ly: number, fov: number): ReturnType<ShowShot3['cam']> => { const p = at(s), w = Math.atan2(-p.x, -p.z), q = p.x * p.x + p.z * p.z < 0.01 ? at(T.stop - 0.5) : p, yaw = q === p ? w : Math.atan2(-q.x, -q.z); return { px: p.x + Math.sin(yaw) * on + Math.cos(yaw) * off, py, pz: p.z + Math.cos(yaw) * on - Math.sin(yaw) * off, lx: p.x, ly, lz: p.z, fov } }
    shot(0, a, 'number-house', house)
    shot(a, b, 'number-walk', (s) => by(s, 13, 1.6, 4.9, 3.9, 30))
    shot(b, T.stop, 'number-beside', (s) => by(s, 3.5, -10.5 * end, 4.4, 3.7, 38))
    shot(T.stop, mid, 'number-wave', move([2.2, 5.2, -10.5], [0, 4.3, 0], [1.6, 5.2, -8.6], [0, 4.6, 0], 32))
    shot(mid, T.board, 'number-crowd', move([3.0, 5.9, 7.4], [-0.5, 5.0, -6], [2.0, 5.8, 8.0], [-0.4, 5.4, -6], 44))
  } else shot(0, T.board, 'number-house', house)
  shot(T.board, T.rise, 'number-board', move([-17, 41, -82], [0, 60.6, 0], [-12.5, 42, -78], [0, 60.9, 0], 22))
  const y = (s: number): number => numberBanner(s, T, slot)?.y ?? 0, cut = man ? mix(T.rise, T.home, T.home - T.rise > 5 ? 0.42 : 0.55) : T.home
  shot(T.rise, cut, 'number-rise', (s, u) => ({ px: mix(-5, -4, u), py: 3.4, pz: mix(-13, -15, u), lx: 0, ly: mix(6.5, y(s) * 0.62, ease(0, 0.6, u)), lz: 14, fov: 50 }))
  // (long enough for it: his old club along its blue line, sticks going)
  const face = man && T.home - T.rise > 5 ? cut + 1.5 : cut
  shot(cut, face, 'number-taps', move([end * 16.5, 3.2, -16], [end * 28.7, 1.9, -2.5], [end * 16, 3.1, -14.6], [end * 28.7, 1.9, -1], 38))
  shot(face, T.home, 'number-face', move([3.2, 4.7, 8.6], [-0.15, 4.5, 0], [2.6, 4.5, 7.6], [-0.15, 4.65, 0], 26))
  const inward = Math.abs(slot.x) > 60 ? -Math.sign(slot.x) : Math.sign(slot.x)
  shot(T.home, T.secs, 'number-home', move([slot.x + 15 * inward, slot.y - 13, slot.z - 46], [slot.x + 2 * inward, slot.y - 3, slot.z], [slot.x + 11 * inward, slot.y - 11, slot.z - 42], [slot.x + 1 * inward, slot.y - 1, slot.z], 38))
  return out
}

export function numberLight(s: number, T: NumberTimes, slot: Slot, at: (t: number) => Spot, man: boolean, club: THREE.Color, white: THREE.Color): LightState {
  const on = ease(0, 1.2, s), b = numberBanner(s, T, slot), home = s >= T.home, p = man ? at(s + 0.15) : { x: 0, z: 0, yaw: 0 }, up = b ? b.k : 0
  const lamp = (x: number, z: number, ax: number, az: number, wide: number, k: number, color: THREE.Color, beam: number, ay = 0, high = 0): Lamp => ({ x, z, ax, az, wide, k: k * on, color, beam, ...(ay ? { ay } : {}), ...(high ? { high } : {}) })
  // (his own from in front of him, one behind him for the edge of his shoulders, and two weak wide ones so that the teams are men and not holes)
  // (his lamps hang under the roof: alone they burn one cheek and leave the other black, so from when he stops a low one looks him in the face)
  const near = man ? ease(T.stop - 1.2, T.stop - 0.2, s) * (home ? 0 : 1) : 0
  const back = s >= T.rise ? -1 : 1, seen = 1 - ease(T.board - 0.1, T.board, s) * (1 - ease(T.rise, T.rise + 0.1, s)) // (no beam across the lens while it is on the board)
  const spots: Lamp[] = [
    lamp(p.x + 16, p.z - 40 * back, p.x, p.z, 15, 1 - 0.35 * near, white, 0.8 * seen),
    lamp(p.x - 18, p.z + 38 * back, p.x, p.z, 17, 0.6, white, 0.45 * seen),
    lamp(-6, 44, 0, 0, 78, 0.3 + 0.3 * ease(T.rise - 0.5, T.rise + 1.5, s), white, 0),
    near > 0 ? lamp(p.x - 9, p.z - 27 * back, p.x, p.z, mix(74, 13, near), mix(0.2, 0.32, near), club.clone().lerp(white, near), 0, 4.6 * near, mix(84, 27, near)) : lamp(6, -44, 0, 2, 74, 0.2, club, 0),
  ]
  if (b && !home) for (const [x, z] of [[-40, -6], [40, -6]] as const) spots.push({ x, z, ax: b.x, az: b.z, ay: b.y, wide: 13, k: 0.8 * up, color: white, beam: 1 })
  return { dark: 1, bowl: home ? 0.72 : 0.95, picture: 0, s: s + 3, spots }
}

/** Both teams tap their sticks: when he has come out, and when the banner goes up. The pair of taps this man is in, on stickTap's clock; null = he stands. */
export function tapping(T: NumberTimes, s: number, own: number): number | null {
  const every = 0.98
  for (const [a, b] of [[Math.max(0.6, T.stop - 2.2), T.stop + (T.stop > 0 ? 1.6 : 0)], [T.rise + 0.5, T.home]] as const) {
    const t = s - a - 0.5 * own
    if (T.stop > 0 || a > T.board) if (t >= 0 && a + 0.5 * own + every * (Math.floor(t / every) + 1) <= b + 0.2) return 2.5 + (t % every)
  }
  return null
}
