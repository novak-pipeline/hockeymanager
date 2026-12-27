/**
 * Kit resolution: a club's KitSpec (domain/clubIdentity, colours by role) turned into concrete
 * 0xRRGGBB colours, plus the number-font stacks. Shared by the 2D <JerseySwatch> and the 3D jersey
 * painter so both draw the same sweater. Pure.
 */
import type { CollarStyle, HemShape, KitSpec, NumberFont, ShoulderStyle, SweaterPattern } from '@domain/clubIdentity'
import { colourDistance, hexOfRole, lum, mostLegible, reads, type ClubPalette } from './colour'
import { crestArt } from './crest'
import { sheetLook } from './customUniforms'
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
  /** Line the hem follows (pattern.ts); absent = straight. */
  hemShape?: HemShape
  /** The sweater pattern (pattern.ts); absent = stripes only. */
  pattern?: { style: SweaterPattern; hex: number; trim: number }
  sleeve: ResolvedBand[]
  shoulders: { style: ShoulderStyle; hex: number }
  collar: { style: CollarStyle; hex: number }
  socks: { base: number; stripes: ResolvedBand[] }
  numbers: { font: NumberFont; fill: number; outline?: number }
  pants: number
  helmet: number
  helmetOwn?: true
  /* A made uniform's extras (domain/uniform.ts); absent = as ever. */
  cuffs?: number
  gloves?: number
  name?: { font?: NumberFont; fill: number; outline?: number }
  patch?: KitSpec['patch']
  /** Its painted sheet (customUniforms.ts), and the sleeve colour read off it. */
  sheet?: string
  sleeveHex?: number
}

/** Letters that must read from the stands: when the fill sits too close to the cloth, the outline (or the most distinct of
 *  white, black and the club's colours) takes its place and the old fill goes round it. */
function readable(fill: number, outline: number | undefined, cloth: number, p: ClubPalette): { fill: number; outline?: number } {
  if (!reads(fill, cloth, 0.3)) {
    const swap = outline !== undefined && reads(outline, cloth, 0.3) ? outline : mostLegible(cloth, [0xffffff, 0x111111, p.secondary, p.primary])
    outline = fill
    fill = swap
  }
  if (outline !== undefined && colourDistance(outline, fill) < 40) outline = undefined
  return { fill, ...(outline !== undefined ? { outline } : {}) }
}

export function resolveKit(spec: KitSpec, p: ClubPalette): ResolvedKit {
  const look = sheetLook(spec.sheet)
  const body = look?.body ?? hexOfRole(spec.base, p)
  const r = (c: KitSpec['base']): number => hexOfRole(c, p, body)
  const bands = (b: KitSpec['hem']): ResolvedBand[] => b.map((x) => ({ hex: r(x.colour), width: x.width }))
  const cloth = look?.underNumber ?? body
  const numbers = readable(r(spec.numbers.fill), spec.numbers.outline ? r(spec.numbers.outline) : undefined, cloth, p)
  const name = spec.name && readable(spec.name.fill ? r(spec.name.fill) : numbers.fill, spec.name.outline ? r(spec.name.outline) : numbers.outline, cloth, p)
  const pattern = spec.pattern ? { style: spec.pattern.style, hex: r(spec.pattern.colour), trim: r(spec.pattern.trim ?? spec.pattern.colour) } : undefined
  let sleeve = bands(spec.sleeve)
  // contrast sleeves: a stripe in the sleeve's own colour would vanish, so it turns to the body's
  if (pattern?.style === 'raglan') sleeve = sleeve.map((b) => ({ ...b, hex: b.hex === body ? pattern.hex : colourDistance(b.hex, pattern.hex) < 60 ? body : b.hex }))
  return {
    body,
    hem: bands(spec.hem),
    ...(spec.hemShape && spec.hemShape !== 'straight' ? { hemShape: spec.hemShape } : {}),
    ...(pattern ? { pattern } : {}),
    sleeve: look?.sleeve != null ? [] : sleeve,
    shoulders: { style: spec.shoulders.style, hex: r(spec.shoulders.colour ?? 'secondary') },
    collar: { style: spec.collar.style, hex: r(spec.collar.colour) },
    socks: { base: look?.socks ?? r(spec.socks.base), stripes: look?.socks != null ? [] : bands(spec.socks.stripes) },
    numbers: { font: spec.numbers.font, ...numbers },
    pants: look?.pants ?? r(spec.pants),
    helmet: r(spec.helmet),
    ...(spec.helmetOwn ? { helmetOwn: true as const } : {}),
    ...(spec.cuffs ? { cuffs: r(spec.cuffs) } : {}),
    ...(spec.gloves ? { gloves: r(spec.gloves) } : {}),
    ...(name ? { name: { ...(spec.name!.font ? { font: spec.name!.font } : {}), ...name } } : {}),
    ...(spec.patch && spec.patch !== 'crest' ? { patch: spec.patch } : {}),
    ...(spec.sheet ? { sheet: spec.sheet } : {}),
    ...(look?.sleeve != null ? { sleeveHex: look.sleeve } : {}),
  }
}

/**
 * The colours a small number takes on the shoulder: the yoke or contrast sleeve under it may be the number's own
 * colour, and then it swaps to whatever reads there.
 */
export function shoulderNumber(k: ResolvedKit, onYoke = true): { fill: number; outline?: number } {
  const p = k.pattern
  const cloth = k.sleeveHex !== undefined ? k.sleeveHex : onYoke && k.shoulders.style !== 'none' ? k.shoulders.hex : p?.style === 'raglan' || p?.style === 'checkSleeves' ? p.hex : k.body
  const { fill, outline } = k.numbers
  if (Math.abs(lum(fill) - lum(cloth)) >= 0.35) return outline !== undefined ? { fill, outline } : { fill }
  const pick = mostLegible(cloth, [k.body, ...(outline !== undefined ? [outline] : []), 0xffffff, 0x111111])
  return { fill: pick }
}

/** Patterns whose own colour lies under the crest. */
const ON_PATTERN: ReadonlySet<string> = new Set(['chestBand', 'jaggedBand', 'centreStripe'])

/** The colour of the stitched edge round a chest crest, or null on a white or light sweater (the art reads as it is). */
export function crestKeyline(k: ResolvedKit): number | null {
  const under = k.pattern && ON_PATTERN.has(k.pattern.style) ? k.pattern.hex : k.body
  if (lum(under) > 0.6) return null
  return lum(k.numbers.fill) > 0.55 ? k.numbers.fill : 0xffffff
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
  if (k.pattern && k.pattern.hex !== k.body) w.set(k.pattern.hex, (w.get(k.pattern.hex) ?? 0) + 6)
  if (k.shoulders.style !== 'none' && k.shoulders.hex !== k.body) w.set(k.shoulders.hex, (w.get(k.shoulders.hex) ?? 0) + 4)
  return [...w.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

/** A side's sweater for the match renderers: which kit the club wears and its crest (small LOD). */
export function teamKitArt(identity: import('@domain/clubIdentity').ClubIdentity, palette: ClubPalette, which: 'home' | 'away' | 'alternate', abbr: string): { kit: ResolvedKit; crest: import('./crest').CrestArt } {
  return { kit: resolveKit(identity.kits[which], palette), crest: crestArtSmall(abbr, palette, identity.crest) }
}
