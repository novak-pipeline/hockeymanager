/**
 * The form a new club is made with (ExpansionClubScreen.tsx), the club the engine makes of it, and the check a form read
 * back from disk has to pass (draftKeep.ts).
 */
import { EXPANSION_IDEAS } from '@data/expansionClubs'
import type { ClubIdentity, CrestShape, KitSpec } from '@domain/clubIdentity'
import { plainKits } from '@domain/uniform'
import type { ExpansionClubSpec } from '@engine/league/expansion'
import type { ClubPalette } from '@render2d/clubArt/colour'
import { EMBLEM_KEYS } from '@render2d/clubArt/emblems'
import { DESIGN_IDS, wearDesign, type DesignId } from '@render2d/clubArt/jerseyDesigns'

export interface ClubForm {
  city: string
  nickname: string
  abbreviation: string
  division: string
  colours: [number, number, number]
  shape: CrestShape
  emblem: string
  design: DesignId
  farm: { city: string; nickname: string; abbreviation: string }
}

export const CREST_SHAPES: readonly CrestShape[] = ['shield', 'roundel', 'diamond', 'hexagon', 'oval', 'triangle', 'banner', 'pennant']

/** The form as the engine takes it: the sweaters are drawn up here from the design and the colours. */
export function specOfForm(f: ClubForm): ExpansionClubSpec {
  const palette: ClubPalette = { primary: f.colours[0], secondary: f.colours[1], tertiary: f.colours[2] }
  const plain = plainKits()
  const wear = (k: KitSpec): KitSpec => wearDesign(f.design, k, palette)
  const identity: ClubIdentity = {
    character: 'expansion', note: '', founded: 0, alternateConcept: 'colourSwap',
    crest: { shape: f.shape, motif: `emblem ${f.emblem}`, colours: ['primary', 'secondary', 'tertiary'], description: '' },
    kits: { home: wear(plain.home), away: wear(plain.away), alternate: wear(plain.alternate) },
  }
  return {
    city: f.city.trim(), nickname: f.nickname.trim(), abbreviation: f.abbreviation.trim().toUpperCase(), division: f.division, identity,
    colors: { primary: f.colours[0], secondary: f.colours[1], tertiary: f.colours[2] },
    farm: { city: f.farm.city.trim(), nickname: f.farm.nickname.trim(), abbreviation: f.farm.city.normalize('NFD').replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'FRM', ...(EXPANSION_IDEAS.some((i) => i.farm.city === f.farm.city.trim()) ? { abbreviation: EXPANSION_IDEAS.find((i) => i.farm.city === f.farm.city.trim())!.farm.abbreviation } : {}) },
  }
}

/** A form read back from disk, or null when any part of it is not what the screens and the engine can draw. */
export function readClubForm(x: unknown): ClubForm | null {
  const f = x as ClubForm | null | undefined
  const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 60
  if (!f || typeof f !== 'object' || ![f.city, f.nickname, f.abbreviation, f.division, f.farm?.city, f.farm?.nickname, f.farm?.abbreviation].every(text)) return null
  if (!Array.isArray(f.colours) || f.colours.length !== 3 || !f.colours.every((c) => Number.isInteger(c) && c >= 0 && c <= 0xffffff)) return null
  if (!CREST_SHAPES.includes(f.shape) || !EMBLEM_KEYS.includes(f.emblem) || !DESIGN_IDS.includes(f.design)) return null
  return f
}
