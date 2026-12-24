/**
 * What a shift does to a man (docs/handoff/player-model.md): snow packed on his skates by hard stops, snow on his pants and
 * socks after he has been down on the ice, and sweat on his face as the period goes on. Remembered by man, not by body, and
 * melting on the game clock; a jump in time starts him clean, but for the little everyone carries.
 */
import { stopForce } from './iceSpray'

export const MAN_WEAR = {
  /** The least snow on anyone's boots once he has skated. */
  least: 0.12,
  /** A full stop packs this much a second onto his boots, lying on the ice onto his clothes. */
  stop: 1.6, down: 0.9,
  /** Half of it is gone after (s). */
  boots: 35, clothes: 50,
  /** Hips lower than this (ft) are on the ice. */
  low: 1.5,
} as const

interface Snow { boots: number; clothes: number }

/** 0..1: how wet his face is, by how far into the period it is (s) and which period. */
export function sweatAt(period: number, into: number): number {
  const u = Math.min(1, Math.max(0, into / 1100))
  return Math.min(1, 0.1 * Math.min(4, period) + 0.65 * u * u * (3 - 2 * u))
}

export class ManWear {
  private readonly men = new Map<string, Snow>()
  private last = NaN

  /** Start a frame at game time `now`; seconds since the last one (0 when paused, or after a jump). */
  frame(now: number): number {
    const dt = now - this.last
    this.last = now
    if (dt >= 0 && dt < 0.5) return dt
    this.men.clear()
    return 0
  }

  /** One man, this frame: braking weight, speed (ft/s), how high his hips are (ft). Returns his snow. */
  step(id: string, dt: number, brake: number, speed: number, hips: number): Readonly<Snow> {
    let s = this.men.get(id)
    if (!s) this.men.set(id, (s = { boots: MAN_WEAR.least, clothes: 0 }))
    if (dt <= 0) return s
    const { least, stop, down, boots, clothes, low } = MAN_WEAR
    s.boots = Math.min(1, least + (s.boots - least) * 0.5 ** (dt / boots) + stopForce(brake, speed) * stop * dt)
    s.clothes = Math.min(1, s.clothes * 0.5 ** (dt / clothes) + (hips < low ? down * dt : 0))
    return s
  }
}
