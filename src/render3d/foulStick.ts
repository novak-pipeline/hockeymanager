/**
 * What the stick does in a stick foul (PenaltyEvent.fouled): a hook goes round the man's waist and pulls, a high stick comes up at his
 * face, a slash is raised and chopped on his hands, a trip lays the blade at his skates. Every one was drawn as the same poke along the
 * ice, so the replay named a foul nobody could see.
 *
 * Upper body and stick only, from the blade's place off the man fouled: the two stand 2.6 to 6 ft apart at the call, a stick's reach.
 * Frame as in passMoves.ts: a left shot, feet, +x his stick's side, +z ahead; `u` seconds from the foul. Pure; swingRig.ts poses it.
 */
import { uppers, type PassPose } from './passMoves'

type Key = {
  u: number
  /** The blade past the man fouled along the line to him, and beside that line (+ = the stick's side), and over the ice (ft). */
  past: number; side: number; lift: number
  /** Shoulders turned back from the line (rad, + = winding up) and bent over. */
  turn: number; pitch: number
  /** The top hand's reach down the line, and its height off the shoulders (ft). */
  reach: number; hand: number
}
const K = (u: number, past: number, side: number, lift: number, turn: number, pitch: number, reach: number, hand: number): Key => ({ u, past, side, lift, turn, pitch, reach, hand })

/** By the penalty's own name. (Holding and the cross-check are done with the hands: not here.) */
export const FOUL_STICKS: Record<string, readonly Key[]> = {
  // round his waist from the stick's side, and hauled back
  hooking: [K(-0.42, -0.6, 1.5, 0.2, 0.1, 0.62, 0.1, -1.1), K(-0.14, 0.5, 1.5, 2.7, 0.15, 0.6, 0.9, -0.75), K(0, 0.6, 0.5, 2.9, -0.1, 0.62, 1.05, -0.8), K(0.2, 0.3, 0.2, 2.9, 0.15, 0.72, 0.6, -0.9), K(0.5, -0.1, 0.4, 2.6, 0.35, 0.78, 0.1, -1.0), K(0.75, -0.6, 1.2, 0.9, 0.2, 0.7, 0.1, -1.1), K(1, -0.8, 1.2, 0, 0, 0.68, 0, -1.2)],
  // up off the ice and across his face
  'high-sticking': [K(-0.36, -0.6, 1.2, 0.4, 0.25, 0.66, 0, -1.1), K(-0.12, 0, 1.3, 3.7, 0.2, 0.5, 0.5, -0.7), K(0, 0.3, 0.3, 5.1, -0.05, 0.4, 0.75, -0.35), K(0.12, 0.3, -0.5, 5.2, -0.3, 0.38, 0.7, -0.3), K(0.36, -0.2, -0.6, 3.2, -0.3, 0.5, 0.4, -0.7), K(0.62, -0.6, 0.2, 0.8, -0.1, 0.62, 0.1, -1.0), K(0.85, -0.8, 0.8, 0, 0, 0.68, 0, -1.2)],
  // raised, and down on his gloves
  slashing: [K(-0.44, -0.6, 1, 0.5, 0.2, 0.62, 0, -1.1), K(-0.17, -0.6, 1.1, 5, 0.4, 0.42, 0.1, -0.35), K(0, 0.3, 0.3, 2.8, -0.05, 0.72, 0.85, -0.85), K(0.1, 0.2, 0, 1.7, -0.2, 0.84, 0.8, -1.1), K(0.34, -0.3, 0.1, 0.7, -0.15, 0.78, 0.4, -1.15), K(0.62, -0.8, 0.6, 0, 0, 0.7, 0, -1.2)],
  // along the ice, in at his skates
  tripping: [K(-0.36, -0.8, 1.2, 0, 0.15, 0.8, 0, -1.25), K(-0.12, 0.2, 1.2, 0.1, 0.2, 0.95, 0.6, -1.35), K(0, 0.4, 0.1, 0.25, -0.1, 0.98, 0.95, -1.35), K(0.16, 0, -0.5, 0.35, -0.3, 0.92, 0.8, -1.25), K(0.42, -0.6, -0.1, 0.1, -0.15, 0.82, 0.3, -1.2), K(0.7, -0.8, 0.6, 0, 0, 0.72, 0, -1.2)],
}
const IN_S = 0.2
const OUT_S = 0.3
/** Further off than this the stick has nothing to reach (ft): the old poke stays. */
export const FOUL_REACH_FT = 7.5

const s01 = (x: number): number => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v) }

/** The man who does it at `u` s from the foul; `him`: the man fouled, off him. Null outside the stroke or out of reach. */
export function foulPose(kind: string, u: number, him: { x: number; z: number }): PassPose | null {
  const keys = FOUL_STICKS[kind], far = Math.hypot(him.x, him.z)
  if (!keys || far > FOUL_REACH_FT || far < 0.5) return null
  const t0 = keys[0]!.u, t1 = keys.at(-1)!.u
  if (u <= t0 || u >= t1) return null
  let i = 0
  while (i < keys.length - 2 && keys[i + 1]!.u <= u) i++
  const a = keys[i]!, b = keys[i + 1]!, p = keys[i - 1] ?? a, n = keys[i + 2] ?? b
  const h = b.u - a.u, x = (u - a.u) / h, x2 = x * x, x3 = x2 * x
  const f = { u } as Key
  for (const q of ['past', 'side', 'lift', 'turn', 'pitch', 'reach', 'hand'] as const) {
    const da = p === a ? 0 : ((b[q] - p[q]) / (b.u - p.u)) * h, db = n === b ? 0 : ((n[q] - a[q]) / (n.u - a.u)) * h
    f[q] = (2 * x3 - 3 * x2 + 1) * a[q] + (x3 - 2 * x2 + x) * da + (-2 * x3 + 3 * x2) * b[q] + (x3 - x2) * db
  }
  const aim = Math.atan2(him.x, him.z), dx = him.x / far, dz = him.z / far
  const at = { x: him.x + dx * f.past + dz * f.side, z: him.z + dz * f.past - dx * f.side }
  const yaw = Math.max(-1.1, Math.min(1.1, Math.max(-0.75, Math.min(0.75, aim * 0.5)) + f.turn))
  const { x: bx, z: bz, ...pose } = uppers(aim, 1, yaw, 0, { pitch: f.pitch, reach: f.reach, hand: f.hand, gap: 1.6 }, at, 0, 0.4)
  return { ...pose, w: s01((u - t0) / IN_S) * s01((t1 - u) / OUT_S), blade: { x: bx, z: bz, lift: Math.max(0, f.lift) }, free: 1 }
}
