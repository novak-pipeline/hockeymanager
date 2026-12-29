/** What a man out of the drill does with his body: a wide stretch, rocking from one leg to the other, or a lean on the boards. */
import type { ShowBody } from './warmup'

export function bodyPose(b: (ShowBody & { s: number }) | null, speed: number): { drop: number; widen: number; lean: number; head: number; w: number; flat: number } | null {
  if (!b) return null
  const ease = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k) }
  const w = ease((b.s - b.t0) / 0.8) * ease((b.t1 - b.s) / 0.8) * (1 - ease((speed - 0.6) / 1.6))
  if (w < 0.002) return null
  if (b.how === 'lean') return { drop: 0.05, widen: 0.1, lean: 0.06, head: 0, w, flat: 1 }
  // (`flat`: the clip under it is keyed up on his toes, 2 in into the ice with the heels up; standing men get theirs laid flat by keyRig)
  // down into it, a hold, up a little, down again
  const deep = 0.5 - 0.5 * Math.cos((b.s - b.t0) * 0.85)
  return { drop: 0.55 + 0.45 * deep, widen: 0.75 + 0.35 * deep, lean: 0.35 + 0.3 * deep, head: 0.12, w, flat: 1 }
}

const h01 = (id: string, k: number): number => { let h = 2166136261 ^ k; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
/** When he leaves his rest for the opening faceoff (s on the match clock): the last man is down before the puck is dropped. */
export const restUntil = (id: string): number => -1 - 1.3 * h01(id, 3)
/**
 * Standing and waiting: up tall, both hands on the stick, the blade flat on the ice out in front on his forehand. Each man a
 * little his own way. In the left shot's frame (x = his stick's side), for swingRig.ts keyRig. `solemn`: the anthem, the
 * stick drawn in and the head still.
 */
export function standPose(id: string, t: number, solemn: number): { trunk: number[]; look: number[]; hand: number[]; shaft: number[]; toe: number[]; gap: number; free: number; blade: { x: number; z: number; lift: number } } {
  const a = h01(id, 1), b = h01(id, 2), sway = Math.sin(t * (0.55 + 0.3 * a) + a * 7)
  const look = (1 - solemn) * 0.4 * Math.sin(t * (0.35 + 0.2 * b) + b * 9)
  return {
    trunk: [0.03 * sway, 0.13 + 0.06 * b + 0.01 * Math.sin(t * 1.7 + a * 5), 0.02 * sway], look: [look, 0.04 + 0.1 * solemn * b],
    hand: [-0.42 + 0.12 * a, -1.5 - 0.08 * b, 0.52], shaft: [0.44, -0.74, 0.51], toe: [0.35, 0, 0.94], gap: 1.35 + 0.3 * a,
    // (up tall there is more stick than room between his hands and that spot: the blade goes out. It stayed, and the stick's end went back past his hip and the low arm through his belly after it)
    free: 1,
    blade: { x: 1.5 + 0.4 * b - 0.1 * solemn, z: 2.75 + 0.45 * a - 0.35 * solemn, lift: 0 },
  }
}
