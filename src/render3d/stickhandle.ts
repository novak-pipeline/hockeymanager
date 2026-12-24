/**
 * Stickhandling: the carried puck goes from his forehand to his backhand and back (owner, 2026-12-22: "the stick
 * basically sits on top of the puck ... they dont actually move it from their forehand to their backhand").
 *
 * One phase drives both. The puck slides side to side in front of him; the blade is always on the side it is pushing
 * from, and hops over the puck near each end to stop it and send it back with its other face. Offsets are in the
 * carrier's forehand frame (ft): +x his forehand side. Drawn only: the puck stays inside VT17's 1 ft of the sim's.
 * A pure function of game time and who he is, so a seek or a replay shows the same hands. Unit-tested.
 */
import { CARRY_DRAW, carryDraw } from './math'

export const HANDLE = {
  /** Middle of the sweep, on his forehand side, and how far the puck goes either side of it (ft). */
  mid: 0.95,
  reach: 0.78,
  /** Sweeps there and back per second, and how much his rhythm wanders. */
  hz: 1.1,
  wander: 0.7,
  /** Blade centre to puck centre: the puck's own radius and the blade's thickness. */
  bladeFt: 0.19,
  /** The blade is across before the puck gets to the end (rad of phase). */
  catchRad: 0.45,
  /** Height of the hop over the puck (a puck is 0.083 ft high). */
  hopFt: 0.15,
  /** The sim's puck this far off the middle of the sweep: he handles it fully / not at all (ft). */
  offMid: [0.7, 1.5],
  /** He settles it this long before he passes or shoots, and takes this long to have a new puck under control (s). */
  settleS: 0.4,
  gatherS: 0.35,
  /** How much of the sweep he uses in open ice, at full stride, and with a man on him. */
  open: 1,
  sprint: 0.6,
  tight: 0.45,
  easeHl: 0.13,
  /** His arms and stick are this far behind what they are told (measured, handle-probe.mjs): they are told early (s). */
  leadS: 0.13,
} as const

/** His body goes with the puck: hips over it, shoulders turned to it, eyes staying up ice (ft, rad at the end of a sweep). */
export const HANDLE_BODY = { shift: 0.26, turn: 0.38, look: 0.8, lean: 0.08 } as const

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Men's hands differ: [sweeps per second, width], against HANDLE. Wide and slow, plain, quick and short. */
export const HANDS = { wide: [0.8, 1.22], plain: [1, 1], quick: [1.3, 0.8] } as const
export type Hands = keyof typeof HANDS
const seedOf = (id: string): number => {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return h >>> 0
}
export function handsOf(id: string): Hands {
  const k = Math.floor(seedOf(id) / 628) % 4
  return k === 0 ? 'wide' : k === 1 ? 'quick' : 'plain'
}

/** How much of the sweep he wants, 0..1, from how hard he skates and how near his man is. */
export function wantHandle(speedFt: number, drive: number, foeFt: number): number {
  const skating = HANDLE.open + (HANDLE.sprint - HANDLE.open) * smooth(15, 24, speedFt) * drive
  return Math.min(skating, HANDLE.tight + (1 - HANDLE.tight) * smooth(3.5, 7, foeFt))
}

/** Where the puck and the blade go at game time `t`; `amt` 0 = the plain carry with the blade on the puck. */
export function stickhandle(id: string, t: number, simX: number, simZ: number, amt: number): { puck: { x: number; z: number }; blade: number; lift: number; across: number } {
  const rest = carryDraw(id, t, simX, simZ)
  const k = clamp(amt, 0, 1) * (1 - smooth(HANDLE.offMid[0], HANDLE.offMid[1], Math.abs(simX - HANDLE.mid)))
  if (k <= 0) return { puck: rest, blade: 0, lift: 0, across: 0 }
  const own = (seedOf(id) % 628) / 100
  const [pace, width] = HANDS[handsOf(id)]
  const ph = Math.PI * 2 * HANDLE.hz * pace * t + own + HANDLE.wander * Math.sin(0.9 * t + own * 2)
  // (not a metronome: every few seconds he only cradles it for a beat)
  const reach = HANDLE.reach * width * (1 - 0.55 * smooth(0.55, 0.95, Math.sin(1.3 * t + own)))
  // (a small amount is a small sweep round where the puck already is, not a slide to the middle and a full one)
  const x = rest.x + (HANDLE.mid + reach * Math.sin(ph) - rest.x) * k
  const lim = Math.sqrt(CARRY_DRAW.maxOff ** 2 - CARRY_DRAW.ahead ** 2)
  // which side of the puck the blade is on: behind it as it slides, across just before it turns
  const side = Math.tanh(3.2 * Math.cos(ph + HANDLE.catchRad))
  const on = smooth(0, 0.35, k)
  return {
    puck: { x: simX + clamp(x - simX, -lim, lim), z: rest.z },
    blade: -HANDLE.bladeFt * side * on,
    lift: HANDLE.hopFt * (1 - side * side) ** 2 * on,
    // (-1 backhand .. 1 forehand, already scaled by how much of the sweep he is using)
    across: Math.sin(ph) * k,
  }
}
