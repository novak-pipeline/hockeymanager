/** How one man skates: numbers made from his id and size, the same all game (docs/handoff/skating.md). Pure. */
import type { BodyBuild } from '../../domain/bodyBuild'
import { ownNumber } from '../skaterHabits'
import type { Shape } from './moves'

export interface Style {
  name: 'upright' | 'low' | 'wide' | 'choppy' | 'smooth'
  /** Hips lower (ft) and back further over (rad) than the middle man; skates wider (ft). */
  low: number
  lean: number
  wide: number
  /** Quicker (>1) or slower strides, their size, how much further back than out they go (rad). */
  quick: number
  size: number
  angle: number
  /** Heel kick and knee lift, shoulder swing, weight shift (shares of the authored). */
  kick: number
  twist: number
  sway: number
  /** The least work he strides for: a smooth man glides sooner. */
  lazy: number
  /** What he adds to the shape he glides, turns and stops in (ft, rad). */
  glide: Shape
  turn: Shape
  stop: Shape
  /** How wide a leg comes back after its push (share of the push), and how long he rides a glide (1 = the middle man). */
  round: number
  ride: number
}
const sh = (half: number, stagger: number, drop: number, lean = 0): Shape => ({ half, stagger, drop, lean })
const TYPES: readonly Style[] = [
  { name: 'upright', low: -0.2, lean: -0.22, wide: -0.03, quick: 1.03, size: 0.84, angle: -0.1, kick: 0.75, twist: 0.7, sway: 0.8, lazy: 0.02, glide: sh(-0.1, -0.32, -0.08, -0.05), turn: sh(0.1, -0.16, -0.14), stop: sh(-0.16, 0, -0.24), round: 0.06, ride: 1.25 },
  { name: 'low', low: 0.26, lean: 0.14, wide: 0.08, quick: 0.94, size: 1, angle: 0, kick: 0.75, twist: 0.9, sway: 1.1, lazy: 0, glide: sh(0.06, 0.08, 0.12, 0.08), turn: sh(0, 0.14, 0.1), stop: sh(0.08, 0, 0.08), round: 0.1, ride: 0.9 },
  { name: 'wide', low: 0.1, lean: -0.03, wide: 0.27, quick: 0.96, size: 1, angle: -0.32, kick: 0.85, twist: 1.35, sway: 1.45, lazy: 0, glide: sh(0.18, -0.26, 0.05), turn: sh(0.26, -0.22, 0), stop: sh(0.14, 0, 0), round: 0.28, ride: 1 },
  { name: 'choppy', low: -0.05, lean: 0.1, wide: 0.04, quick: 1.32, size: 0.76, angle: 0.18, kick: 1.5, twist: 1.35, sway: 0.7, lazy: -0.05, glide: sh(-0.12, 0.2, 0, 0.06), turn: sh(-0.05, 0, -0.06), stop: sh(-0.2, 0, -0.12), round: 0, ride: 0.55 },
  { name: 'smooth', low: 0.08, lean: 0.02, wide: -0.06, quick: 0.8, size: 1.05, angle: 0.1, kick: 1.05, twist: 0.65, sway: 1.2, lazy: 0.06, glide: sh(-0.2, 0.34, 0.03), turn: sh(-0.08, 0.24, 0.05), stop: sh(0, 0, -0.06), round: 0, ride: 1.4 },
]
/** How likely each of them is for a man like this: good legs run low and smooth, poor ones upright and choppy, strength goes wide. */
function odds(b: BodyBuild): number[] {
  const { skating: k, strength: p, tall: h } = b
  return [1 - 0.7 * k + 0.5 * h, 1 + 0.5 * k + 0.3 * p - 0.5 * h, 1 + 0.8 * p, 1 - 0.6 * k - 0.6 * h - 0.2 * p, 1 + 0.8 * k + 0.2 * h].map((x) => Math.max(0.1, x))
}
/**
 * His own numbers, from his id, bent by what he is: a tall man strides slower and stands taller, a short one is quick and low; a
 * good skater gets lower and goes further out on each push; a strong one stands wider and shifts more weight.
 */
export function styleFor(id: string, build: BodyBuild | null = null): Style {
  const n = (salt: number): number => ownNumber(id, salt) * 2 - 1
  const { skating: k, strength: p, tall: h } = build ?? { skating: 0, strength: 0, tall: 0 }
  const w = build ? odds(build) : TYPES.map(() => 1)
  let at = ownNumber(id, 21) * w.reduce((a, x) => a + x, 0), pick = 0
  while (pick < TYPES.length - 1 && at >= w[pick]!) at -= w[pick++]!
  const t = TYPES[pick]!
  return {
    name: t.name,
    low: t.low + 0.07 * n(22) - 0.07 * h + 0.07 * k, lean: t.lean + 0.07 * n(23) + 0.03 * k, wide: t.wide + 0.05 * n(24) + 0.07 * p,
    quick: t.quick * (1 + 0.07 * n(25)) * (1 - 0.08 * h) * (1 + 0.04 * k), size: Math.min(1.06, t.size + 0.05 * n(26) + 0.05 * k), angle: t.angle + 0.08 * n(27),
    kick: t.kick * (1 + 0.18 * n(28)), twist: t.twist * (1 + 0.18 * n(29)), sway: t.sway * (1 + 0.12 * n(30) + 0.1 * p), lazy: t.lazy + 0.02 * n(31),
    glide: t.glide, turn: t.turn, stop: t.stop, round: t.round, ride: t.ride * (1 + 0.15 * n(32)),
  }
}

/** Where in his own beat a man starts (0 to 96): from who he is, so the same moment played again finds him on the same skate. */
export const seedOf = (id: string): number => Math.floor(ownNumber(id, 97) * 97)
