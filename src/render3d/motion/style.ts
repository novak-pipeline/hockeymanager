/** How one man skates: numbers made from his id and size, the same all game (docs/handoff/skating.md). Pure. */
import { ownNumber } from '../skaterHabits'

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
}
const TYPES: readonly Style[] = [
  { name: 'upright', low: -0.13, lean: -0.15, wide: 0, quick: 1.02, size: 0.9, angle: -0.06, kick: 0.85, twist: 0.8, sway: 0.9, lazy: 0.02 },
  { name: 'low', low: 0.16, lean: 0.1, wide: 0.05, quick: 0.95, size: 1, angle: 0, kick: 0.8, twist: 0.9, sway: 1.1, lazy: 0 },
  { name: 'wide', low: 0.05, lean: -0.02, wide: 0.17, quick: 0.98, size: 0.98, angle: -0.24, kick: 0.9, twist: 1.25, sway: 1.35, lazy: 0 },
  { name: 'choppy', low: -0.02, lean: 0.05, wide: 0.04, quick: 1.22, size: 0.84, angle: 0.14, kick: 1.35, twist: 1.3, sway: 0.8, lazy: -0.05 },
  { name: 'smooth', low: 0.04, lean: 0, wide: -0.04, quick: 0.84, size: 1.04, angle: 0.06, kick: 1, twist: 0.7, sway: 1.15, lazy: 0.06 },
]
/** `tall` = his height against the middle man (1 = the same). A tall man strides slower and stands taller; a short one is quick and low. */
export function styleFor(id: string, tall = 1): Style {
  const n = (salt: number): number => ownNumber(id, salt) * 2 - 1
  const t = TYPES[Math.min(TYPES.length - 1, Math.floor(ownNumber(id, 21) * TYPES.length))]!
  const h = Math.max(-1, Math.min(1, (tall - 1) / 0.06))
  return {
    name: t.name,
    low: t.low + 0.05 * n(22) - 0.04 * h, lean: t.lean + 0.05 * n(23), wide: t.wide + 0.04 * n(24),
    quick: t.quick * (1 + 0.05 * n(25)) * (1 - 0.07 * h), size: Math.min(1.05, t.size + 0.04 * n(26)), angle: t.angle + 0.06 * n(27),
    kick: t.kick * (1 + 0.15 * n(28)), twist: t.twist * (1 + 0.15 * n(29)), sway: t.sway * (1 + 0.1 * n(30)), lazy: t.lazy + 0.02 * n(31),
  }
}
