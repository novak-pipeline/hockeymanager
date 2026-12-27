/**
 * The old broadcasts as the player set them (Settings, Match): which look, how strong, the old equipment, the old picture's
 * shape. `classicTonight` puts that together with what the career's database asks for (domain/classicEra.ts). Kept in
 * localStorage beside the other match settings; read when a game opens, so a change applies from the next one (the strength,
 * picked in the match itself, at once).
 */
import { ERA_CHOICES, eraShown, type ClassicEra, type EraChoice, type EraWish } from '../../domain/classicEra'
import type { ClassicLook } from '../../render3d/classic/footage'

export interface ClassicPrefs { era: EraChoice; /** 0 to 1 */ strength: number; /** old equipment, boards and scoreboard */ gear: boolean; /** the narrow picture of an old set */ narrow: boolean }
export const CLASSIC_DEFAULTS: ClassicPrefs = { era: 'auto', strength: 0.7, gear: true, narrow: true }
export const STRENGTHS = [0.35, 0.7, 1] as const

const LS = 'hockeyMatchClassic'
export function readClassic(): ClassicPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(LS) ?? '{}') as Partial<Record<keyof ClassicPrefs, unknown>>, d = CLASSIC_DEFAULTS
    return {
      era: (ERA_CHOICES as readonly unknown[]).includes(v.era) ? v.era as EraChoice : d.era,
      strength: typeof v.strength === 'number' && v.strength >= 0 && v.strength <= 1 ? v.strength : d.strength,
      gear: typeof v.gear === 'boolean' ? v.gear : d.gear,
      narrow: typeof v.narrow === 'boolean' ? v.narrow : d.narrow,
    }
  } catch { return { ...CLASSIC_DEFAULTS } }
}
export function writeClassic(p: Partial<ClassicPrefs>): void {
  try { localStorage.setItem(LS, JSON.stringify({ ...readClassic(), ...p })) } catch { /* ignore */ }
}

/** Tonight's old broadcast; null = today's picture, with nothing of this in it. */
export function classicTonight(game: { era?: { wish: EraWish; year: number } | undefined }): (ClassicLook & { era: ClassicEra; narrow: boolean }) | null {
  const p = readClassic(), era = eraShown(p.era, game.era?.wish, game.era?.year ?? 9999)
  return era && { era, strength: p.strength, gear: p.gear, narrow: p.narrow }
}
