import { countryOf, familyOf } from './roots'

/** sRGB diffuse colours, ordered from light to dark. Indices are save data. */
export const SKIN_TONES = [0xf2cab1, 0xe9b99e, 0xdfaa8d, 0xd59b7b, 0xc68b68, 0xab7151, 0x895339, 0x633b2b] as const

// Fictional art direction only. Global News (2021) and Scripps News give
// the rough 93/7 split of the NHL. Individual swatch weights are artistic choices.
const ANYWHERE = [17, 28, 27, 21, 3, 2, 1, 1] as const
type Mix = readonly [number, number, number, number, number, number, number, number]
/** Made-up men by country, per hundred: Canada and the United States have every background, and the others have men with parents from elsewhere too. */
const BY_COUNTRY: Readonly<Record<string, Mix>> = {
  Canada: [18, 29, 26, 18, 3, 3, 2, 1],
  'United States': [18, 28, 26, 18, 3, 3, 2, 2],
  Sweden: [36, 37, 16, 6, 2, 1, 1, 1],
  Finland: [37, 38, 18, 4, 1, 1, 1, 0],
  Norway: [36, 38, 17, 5, 1, 1, 1, 1],
  Denmark: [32, 38, 18, 8, 1, 1, 1, 1],
  Russia: [20, 37, 30, 13, 0, 0, 0, 0],
  Belarus: [26, 41, 26, 7, 0, 0, 0, 0],
  Ukraine: [22, 38, 29, 11, 0, 0, 0, 0],
  Latvia: [28, 41, 25, 6, 0, 0, 0, 0],
  Kazakhstan: [3, 15, 40, 36, 6, 0, 0, 0],
  Czechia: [20, 37, 29, 13, 1, 0, 0, 0],
  Slovakia: [17, 35, 31, 16, 1, 0, 0, 0],
  Slovenia: [15, 33, 33, 18, 1, 0, 0, 0],
  Austria: [22, 36, 28, 11, 1, 1, 1, 0],
  Germany: [22, 36, 26, 10, 2, 2, 1, 1],
  Switzerland: [18, 34, 27, 15, 2, 2, 1, 1],
  France: [12, 27, 28, 20, 5, 4, 2, 2],
  'Great Britain': [26, 36, 22, 7, 3, 2, 2, 2],
}
/** And by family name, for the few of our own surnames that say it (domain/roots.ts). */
const BY_FAMILY: Readonly<Record<string, Mix>> = {
  China: [0, 20, 45, 35, 0, 0, 0, 0], Korea: [0, 25, 45, 30, 0, 0, 0, 0], Japan: [0, 25, 45, 30, 0, 0, 0, 0], Vietnam: [0, 10, 45, 45, 0, 0, 0, 0],
  India: [0, 0, 0, 25, 50, 25, 0, 0], Philippines: [0, 0, 5, 45, 45, 5, 0, 0], Mexico: [0, 5, 25, 40, 30, 0, 0, 0],
  Lebanon: [0, 10, 35, 50, 5, 0, 0, 0], Armenia: [0, 10, 40, 50, 0, 0, 0, 0], Greece: [0, 15, 40, 45, 0, 0, 0, 0], Italy: [4, 22, 39, 35, 0, 0, 0, 0], Portugal: [2, 18, 40, 40, 0, 0, 0, 0],
  Nigeria: [0, 0, 0, 0, 0, 25, 40, 35], Haiti: [0, 0, 0, 0, 0, 30, 40, 30],
}

export function isSkinTone(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < SKIN_TONES.length
}

/** Who a tone is asked for. Everything but the first three is only read for a man the game made up. */
export interface ToneMan { skinTone?: number; externalId?: string; faceId?: string; nationality?: string; name?: string; birthplace?: string }

/** How common each tone is among made-up men like him. */
export function toneMix(nationality: string | undefined, family?: string): readonly number[] {
  return (family && BY_FAMILY[family]) || (nationality ? BY_COUNTRY[countryOf(nationality)] : undefined) || ANYWHERE
}

/**
 * The one place a man's skin tone is decided: the card, the profile, the 3D head and the hands all follow it (once he holds a portrait,
 * its own measured tone is written into his record). Resolved lazily so generating or loading a league never advances a random stream.
 */
export function resolveSkinTone(id: string, player?: ToneMan): number {
  if (isSkinTone(player?.skinTone)) return player.skinTone
  if (player?.faceId || (player?.externalId && !/^(gen|fic)-/.test(player.externalId))) return 2
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  // Avalanche sequential roster ids before selecting a percentile.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  let roll = ((h ^ (h >>> 16)) >>> 0) % 100
  for (const [index, weight] of toneMix(player?.nationality, familyOf(player)).entries()) {
    if (roll < weight) return index
    roll -= weight
  }
  return 2
}
