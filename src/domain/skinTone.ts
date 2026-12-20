/** sRGB diffuse colours, ordered from light to dark. Indices are save data. */
export const SKIN_TONES = [0xf2cab1, 0xe9b99e, 0xdfaa8d, 0xd59b7b, 0xc68b68, 0xab7151, 0x895339, 0x633b2b] as const

// Fictional art direction only. Global News (2021) and Scripps News give
// the rough 93/7 split. Individual swatch weights are artistic choices.
const FICTIONAL_SWATCH_PERCENT = [17, 28, 27, 21, 3, 2, 1, 1] as const

export function isSkinTone(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < SKIN_TONES.length
}

/** Resolve lazily so generating or loading a league never advances a random stream. */
export function resolveSkinTone(id: string, player?: { skinTone?: number; externalId?: string; faceId?: string }): number {
  if (isSkinTone(player?.skinTone)) return player.skinTone
  if (player?.faceId || (player?.externalId && !player.externalId.startsWith('gen-'))) return 2
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  // Avalanche sequential roster ids before selecting a percentile.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  let roll = ((h ^ (h >>> 16)) >>> 0) % 100
  for (const [index, weight] of FICTIONAL_SWATCH_PERCENT.entries()) {
    if (roll < weight) return index
    roll -= weight
  }
  return 2
}
