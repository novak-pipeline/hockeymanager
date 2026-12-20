/**
 * Kit resolution: a club's KitSpec (domain/clubIdentity, colours by role) turned into concrete
 * 0xRRGGBB colours, plus the number-font stacks. Shared by the 2D <JerseySwatch> and the 3D jersey
 * painter so both draw the same sweater. Pure.
 */
import type { CollarStyle, KitSpec, NumberFont, ShoulderStyle } from '@domain/clubIdentity'
import { colourDistance, hexOfRole, mostLegible, reads, type ClubPalette } from './colour'
import { crestArt } from './crest'
import type { CrestSpec } from '@domain/clubIdentity'

const crestArtSmall = (abbr: string, palette: ClubPalette, crest: CrestSpec) => crestArt({ abbr, palette, crest }, 'small')

export interface ResolvedBand {
  hex: number
  /** Centimetres on a real sweater. */
  width: number
}

export interface ResolvedKit {
  body: number
  /** Outer edge first (hem: from the bottom up; sleeve: from the cuff; socks: from the top down). */
  hem: ResolvedBand[]
  sleeve: ResolvedBand[]
  shoulders: { style: ShoulderStyle; hex: number }
  collar: { style: CollarStyle; hex: number }
  socks: { base: number; stripes: ResolvedBand[] }
  numbers: { font: NumberFont; fill: number; outline?: number }
  pants: number
  helmet: number
}

export function resolveKit(spec: KitSpec, p: ClubPalette): ResolvedKit {
  const body = hexOfRole(spec.base, p)
  const r = (c: KitSpec['base']): number => hexOfRole(c, p, body)
  const bands = (b: KitSpec['hem']): ResolvedBand[] => b.map((x) => ({ hex: r(x.colour), width: x.width }))
  let fill = r(spec.numbers.fill)
  let outline = spec.numbers.outline ? r(spec.numbers.outline) : undefined
  // a number must read from the stands: if the fill sits too close to the body, swap in the outline
  // (or the most distinct of white / black) and outline it with the old fill
  if (!reads(fill, body, 0.3)) {
    const swap = outline !== undefined && reads(outline, body, 0.3) ? outline : mostLegible(body, [0xffffff, 0x111111, p.secondary, p.primary])
    outline = fill
    fill = swap
  }
  if (outline !== undefined && colourDistance(outline, fill) < 40) outline = undefined
  return {
    body,
    hem: bands(spec.hem),
    sleeve: bands(spec.sleeve),
    shoulders: { style: spec.shoulders.style, hex: r(spec.shoulders.colour ?? 'secondary') },
    collar: { style: spec.collar.style, hex: r(spec.collar.colour) },
    socks: { base: r(spec.socks.base), stripes: bands(spec.socks.stripes) },
    numbers: { font: spec.numbers.font, fill, ...(outline !== undefined ? { outline } : {}) },
    pants: r(spec.pants),
    helmet: r(spec.helmet),
  }
}

/** CSS font stack + weight + horizontal squeeze per number style (system fonts only, offline). */
export const NUMBER_FONTS: Record<NumberFont, { family: string; weight: number; squeeze: number; italic?: boolean }> = {
  block: { family: `"Arial Black", "Segoe UI Black", Impact, sans-serif`, weight: 900, squeeze: 1 },
  serif: { family: `Rockwell, "Rockwell Extra Bold", Georgia, "Times New Roman", serif`, weight: 800, squeeze: 1 },
  rounded: { family: `"Arial Rounded MT Bold", "Varela Round", "Trebuchet MS", sans-serif`, weight: 800, squeeze: 1 },
  angular: { family: `Bahnschrift, "DIN Alternate", "Arial Narrow", sans-serif`, weight: 700, squeeze: 1, italic: true },
  condensed: { family: `"Bahnschrift Condensed", Bahnschrift, Impact, "Arial Narrow", sans-serif`, weight: 700, squeeze: 0.8 },
}

/** Canvas `font` string for a number style at px size. */
export function numberFontCss(font: NumberFont, px: number): string {
  const f = NUMBER_FONTS[font]
  return `${f.italic ? 'italic ' : ''}${f.weight} ${Math.round(px)}px ${f.family}`
}

/** The stripe colours of a kit, most prominent first (widest hem band, then sleeve): for trim tints. */
export function trimColours(k: ResolvedKit): number[] {
  const w = new Map<number, number>()
  for (const b of [...k.hem, ...k.sleeve]) if (b.hex !== k.body) w.set(b.hex, (w.get(b.hex) ?? 0) + b.width)
  if (k.shoulders.style !== 'none' && k.shoulders.hex !== k.body) w.set(k.shoulders.hex, (w.get(k.shoulders.hex) ?? 0) + 4)
  return [...w.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

/** A side's sweater for the match renderers: which kit the club wears and its crest (small LOD). */
export function teamKitArt(identity: import('@domain/clubIdentity').ClubIdentity, palette: ClubPalette, which: 'home' | 'away' | 'alternate', abbr: string): { kit: ResolvedKit; crest: import('./crest').CrestArt } {
  return { kit: resolveKit(identity.kits[which], palette), crest: crestArtSmall(abbr, palette, identity.crest) }
}
