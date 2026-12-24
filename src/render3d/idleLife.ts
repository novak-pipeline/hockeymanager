/**
 * Small life off the puck (docs/handoff/actions.md): an open man bangs his stick on the ice for the pass, a man looks over his
 * shoulder for who is coming, and at a whistle some lean on their knees. Each man on his own clock, so no two do it together.
 *
 * Pure: when and what (`idleAt`), and the pose of each (`tapLift`, `kneesPose`, `lookYaw`). The renderer lays it over his stride.
 */
import { hash01 } from './animCatalog'

export type IdleKind = 'tap' | 'look' | 'knees'
export type IdleCue = { kind: IdleKind; t0: number; dur: number; side: 1 | -1 }
/** What a man is doing, for what he may do with himself. */
export type IdleSense = { /** nobody on him, his side has the puck, a pass would reach him */ open: boolean; dead: boolean; /** the puck is his or coming to him */ busy: boolean; speedFt: number; foeFt: number }

/** Each man's clock: one chance in every slot (s). */
export const IDLE_SLOT_S = 6
const DUR: Record<IdleKind, number> = { tap: 0.95, look: 0.85, knees: 5 }

/** What he does in the slot `now` falls in, if anything: asked when its moment comes, with what he sees then. */
export function idleAt(id: string, now: number, s: IdleSense): IdleCue | null {
  if (s.busy) return null
  const shift = hash01(`${id}#idle`) * IDLE_SLOT_S, k = Math.floor((now + shift) / IDLE_SLOT_S)
  const r = hash01(`${id}#${k}#what`), side = hash01(`${id}#${k}#side`) < 0.5 ? -1 : 1
  const kind: IdleKind | null = s.dead ? (s.speedFt < 5 && r < 0.3 ? 'knees' : null)
    : s.open && r < 0.5 ? 'tap'
      : s.foeFt > 4 && s.speedFt > 6 && r > 0.45 && r < 0.85 ? 'look' : null
  if (!kind) return null
  const t0 = k * IDLE_SLOT_S - shift + hash01(`${id}#${k}#when`) * (IDLE_SLOT_S - 1.2)
  // (a whistle can last: he gets down on his knees as soon as he has stopped, not at a set moment)
  return kind === 'knees' ? { kind, t0: now, dur: DUR.knees * (0.7 + 0.6 * r / 0.3), side } : now >= t0 && now < t0 + 0.25 ? { kind, t0, dur: DUR[kind], side } : null
}

const s01 = (x: number): number => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v) }
/** In and out of it. */
export const idleW = (c: IdleCue, u: number): number => { const e = c.kind === 'knees' ? 0.55 : 0.2; return s01(u / e) * s01((c.dur - u) / e) }
/** Where he bangs it: out where the puck should come (ft off him, a left shot). */
export const TAP_SPOT = { x: 2.4, z: 2.8 } as const
/** The blade over the ice as he bangs it: up, down hard, twice or three times (ft). */
export function tapLift(u: number, dur: number): number {
  const x = (u - 0.12) / (dur - 0.24)
  if (x <= 0 || x >= 1) return 0
  const b = (x * 3) % 1
  return 0.75 * (b < 0.62 ? s01(b / 0.62) : 1 - ((b - 0.62) / 0.38) ** 2)
}
/** The turn of his head and shoulders over the shoulder on `side` (rad). */
export const lookYaw = (c: IdleCue, u: number): { head: number; chest: number } => { const w = idleW(c, u) * c.side; return { head: 1.1 * w, chest: 0.3 * w } }
/** Bent over, the stick across both knees, getting his breath: rises and falls with it. */
export function kneesPose(u: number): { trunk: number[]; look: number[]; hand: number[]; shaft: number[]; toe: number[]; gap: number } {
  const breath = Math.sin(u * 3.4) * 0.03
  return { trunk: [0, 1.12 + breath, 0], look: [0.12, 0.42 + breath], hand: [-0.62, -1.42, 0.18], shaft: [0.985, -0.16, 0.06], toe: [0.2, 0.3, 0.93], gap: 1.35 }
}
