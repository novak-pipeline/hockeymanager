/** What a watched game shows of a man's body and legs: his skating, strength and height as shares of the league's range. Pure. */
import type { Player } from './player'

/** Each -1 (the least) .. 1 (the most), 0 = the middle NHL man. */
export interface BodyBuild { skating: number; strength: number; tall: number; /** He plays defence. */ defence?: boolean }

const share = (v: number, mid: number, half: number): number => Math.round(Math.max(-1, Math.min(1, (v - mid) / half)) * 100) / 100
export function bodyBuild(p: Player): BodyBuild {
  const a = p.ratings.physical
  return {
    skating: share((a.speed + a.acceleration + a.agility) / 3, 68, 18),
    strength: share((a.strength * 2 + a.balance) / 3, 68, 20),
    // (real heights where the data has them; the rating otherwise)
    tall: p.heightCm ? share(p.heightCm, 186, 11) : share(a.height, 60, 30),
    ...(p.position === 'D' ? { defence: true } : {}),
  }
}
