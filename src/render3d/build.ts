/**
 * How tall and how broad each skater is, from his real height and weight (docs/handoff/player-model.md). The new body wears it
 * (follow.ts): hands, skates and stick stay where the play puts them, his trunk, arms and legs grow or shrink between them.
 */
import { ownNumber } from './skaterHabits'

export interface Build {
  /** Against the middle man, 1 = the same. */
  tall: number
  wide: number
}
export const MIDDLE: Build = { tall: 1, wide: 1 }
/** The middle skater (cm, kg), and how far from him anyone is drawn: 165 to 208 cm, so every skater in the league stands at his own height. */
const MAN = { cm: 185.5, kg: 90.5 }, MOST = { tall: 0.12, wide: 0.1 }
const within = (v: number, most: number): number => 1 + Math.max(-most, Math.min(most, v - 1))

/** A man whose size nobody wrote down gets one of his own, the same every time. */
export function buildOf(id: string, size?: { heightCm?: number; weightKg?: number }): Build {
  const own = (salt: number): number => ownNumber(id, salt) + ownNumber(id, salt + 1) - 1
  const cm = size?.heightCm ?? MAN.cm * (1 + 0.06 * own(61))
  const tall = cm / MAN.cm, kg = size?.weightKg ?? MAN.kg * tall ** 2.2 * (1 + 0.13 * own(63))
  // (his weight is height times width times depth)
  return { tall: within(tall, MOST.tall), wide: within(Math.sqrt(kg / MAN.kg / tall), MOST.wide) }
}
