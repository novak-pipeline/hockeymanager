/**
 * Ready-made sweater designs for the uniform editor: a whole cut (stripes, hem line, pattern, shoulders, collar, socks) laid
 * over the sweater being drawn. The club's body, number, helmet and pants colours stay; the stripes take the palette's
 * colours that show on that body. Pure.
 */
import type { CollarStyle, HemShape, KitColour, KitSpec, ShoulderStyle, StripeBand, SweaterPattern } from '@domain/clubIdentity'
import { hexOfRole, reads, type ClubPalette } from './colour'

/** Stripes as "a3 b6 a3": the first or second colour, or the body showing through (x), and centimetres. */
interface Design { hem: string; sleeve?: string; shape?: HemShape; pattern?: SweaterPattern; shoulders?: ShoulderStyle; collar: CollarStyle }

export const DESIGNS = {
  classic: { hem: 'x4 a3 b6 a3', collar: 'laceUp' },
  bold: { hem: 'x5 a14', collar: 'crew' },
  barber: { hem: 'x3 a3 x3 b3 x3 a3', collar: 'laceUp' },
  chest: { hem: 'a5', sleeve: 'x4 b2 a8 b2', pattern: 'chestBand', collar: 'vNeck' },
  sash: { hem: 'b2 a5', pattern: 'sash', collar: 'crossover' },
  yoke: { hem: 'x3 a7 b2', shoulders: 'yoke', collar: 'laceUp' },
  cape: { hem: 'a4 b3', shape: 'vee', shoulders: 'capeYoke', collar: 'vNeckInsert' },
  halves: { hem: '', sleeve: 'x4 a5', pattern: 'halves', collar: 'crew' },
  diagonal: { hem: '', sleeve: 'x3 b2 a9', pattern: 'diagonal', collar: 'vNeck' },
  hoops: { hem: 'a4', pattern: 'blanket', collar: 'laceUp' },
  fade: { hem: 'a3', sleeve: 'a12 b2', pattern: 'fade', collar: 'vNeckInsert' },
  jagged: { hem: 'x4 b2 a7 b2', shape: 'zigzag', pattern: 'jaggedBand', collar: 'crew' },
  shards: { hem: '', sleeve: 'a9 b3', pattern: 'shards', collar: 'vNeckInsert' },
  wave: { hem: 'a7 b3', shape: 'wave', collar: 'vNeck' },
  speed: { hem: 'a5 b3', shape: 'slant', pattern: 'sidePanels', shoulders: 'contrastShoulders', collar: 'crossover' },
  plain: { hem: '', sleeve: '', collar: 'crew' },
} as const satisfies Record<string, Design>
export type DesignId = keyof typeof DESIGNS
export const DESIGN_IDS = Object.keys(DESIGNS) as DesignId[]

/** The two palette colours that show best on this body, the club's own before plain white and black. */
function accents(base: KitColour, p: ClubPalette): [KitColour, KitColour] {
  const body = hexOfRole(base, p), taken = [body], out: KitColour[] = []
  for (const role of ['secondary', 'primary', 'tertiary', 'white', 'black'] as const) {
    const hex = hexOfRole(role, p)
    if (out.length < 2 && taken.every((h) => reads(hex, h, 0.18))) { out.push(role); taken.push(hex) }
  }
  return [out[0] ?? 'white', out[1] ?? out[0] ?? 'white']
}

export function wearDesign(id: DesignId, k: KitSpec, p: ClubPalette): KitSpec {
  const d: Design = DESIGNS[id], [a, b] = accents(k.base, p)
  const bands = (s: string): StripeBand[] => s.split(' ').filter(Boolean).map((w) => ({ colour: w[0] === 'a' ? a : w[0] === 'b' ? b : 'base', width: Number(w.slice(1)) }))
  const { pattern: _p, hemShape: _h, cuffs: _c, ...rest } = k
  return {
    ...rest, hem: bands(d.hem), sleeve: bands(d.sleeve ?? d.hem),
    ...(d.shape ? { hemShape: d.shape } : {}), ...(d.pattern ? { pattern: { style: d.pattern, colour: a, trim: b } } : {}),
    shoulders: { style: d.shoulders ?? 'none', colour: a }, collar: { style: d.collar, colour: a },
    socks: { ...k.socks, stripes: bands(d.sleeve ?? d.hem) },
  }
}
