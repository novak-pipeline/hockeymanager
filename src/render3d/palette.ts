/**
 * Kit palette — derives a believable hockey uniform from ONE team color.
 * Pure (no THREE) so it is unit-testable.
 *
 * NHL convention: the home side wears its dark (color) sweater, the visitors
 * wear WHITE with team-color trim. That is also the single biggest readability
 * win in a 3D view — two teams never read as two similar hues.
 */
import type { TeamKitArt } from '@render2d/rendererContract'
import { trimColours } from '@render2d/clubArt/kit'
import { distinct, isLoud } from './clubCrowd'
import type { SewnLogo } from './sewnLogo'
import type { OldKit } from './classic/oldGear'

export interface Kit {
  /** Sweater body color. */
  jersey: number
  /** Stripe / trim color on hem, sleeves and socks. */
  trim: number
  /** Second (thin) stripe color. */
  trim2: number
  /** Number fill color on the sweater. */
  number: number
  /** Number outline color. */
  numberOutline: number
  /** Breezers (pants) color. */
  pants: number
  /** Helmet shell color. */
  helmet: number
  /** chosen for this very sweater (domain/clubIdentity.ts) */
  helmetOwn?: true
  /** Gloves color. */
  gloves: number
  /** Sock base color. */
  socks: number
  /** The club's full sweater spec + crest (club identity): painters draw it when present. */
  art?: TeamKitArt
  /** The club's own logo picture, cut out and sewn (sewnLogo.ts): worn instead of the crest. Put on when it has loaded. */
  logo?: SewnLogo | undefined
  /** The old gear of a classic look (classic/oldGear.ts); absent = today's. */
  old?: OldKit | undefined
}

/**
 * The kit for a side wearing a club identity's sweater: the summary colours every painter and
 * shader reads (trim = the most prominent stripe colour), with the full spec attached as `art`.
 */
export function kitFromArt(art: TeamKitArt): Kit {
  const k = art.kit
  const trims = trimColours(k)
  const trim = trims[0] ?? k.collar.hex
  const trim2 = trims[1] ?? (luminance(trim) > 0.5 ? shade(trim, 0.45) : k.numbers.fill)
  return {
    jersey: k.body,
    trim,
    trim2,
    number: k.numbers.fill,
    numberOutline: k.numbers.outline ?? (luminance(k.numbers.fill) > 0.5 ? shade(k.body, 0.5) : WHITE),
    pants: k.pants,
    helmet: k.helmet,
    ...(k.helmetOwn ? { helmetOwn: true as const } : {}),
    gloves: k.gloves ?? (k.pants === 0xffffff ? k.helmet : k.pants),
    socks: k.socks.base,
    art,
  }
}

const WHITE = 0xf4f4f2

export function rgb(c: number): [number, number, number] {
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255]
}

export function fromRgb(r: number, g: number, b: number): number {
  const cl = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return (cl(r) << 16) | (cl(g) << 8) | cl(b)
}

/** Relative luminance 0..1 (sRGB-ish weights, gamma ignored — good enough for picking contrast). */
export function luminance(c: number): number {
  const [r, g, b] = rgb(c)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

/** Scale a color toward black (f < 1) — per-channel, never produces channel bleed. */
export function shade(c: number, f: number): number {
  const [r, g, b] = rgb(c)
  return fromRgb(r * f, g * f, b * f)
}

/** Mix two colors (t = 0 → a, t = 1 → b). */
export function mix(a: number, b: number, t: number): number {
  const [ar, ag, ab] = rgb(a)
  const [br, bg, bb] = rgb(b)
  return fromRgb(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t)
}

/** Dark "equipment" tone of a team color: pants/helmet/gloves. */
function equipmentTone(c: number): number {
  // Bright colors (yellow, light blue) get a much deeper shade so the
  // breezers still read as breezers; dark colors get only a slight drop.
  const l = luminance(c)
  return shade(c, l > 0.45 ? 0.32 : l > 0.25 ? 0.5 : 0.7)
}

/**
 * Build the kit for one side.
 * @param color team primary color (0xRRGGBB)
 * @param side  'home' → dark sweater, 'away' → white sweater with color trim
 * @param club  the club's own colours, the first one first (a club without a sweater of its own, e.g. from an imported
 *              league): its second and third go on the stripes, numbers, pants and socks
 */
export function kitFor(color: number, side: 'home' | 'away', club?: readonly number[]): Kit {
  const own = club ? distinct([color, ...club], 4) : []
  if (own.length > 1) return clubKit(own, side)
  const eq = equipmentTone(color)
  if (side === 'away') {
    return {
      jersey: WHITE,
      trim: color,
      trim2: eq,
      number: color,
      numberOutline: eq,
      pants: eq,
      helmet: eq,
      gloves: eq,
      socks: WHITE,
    }
  }
  const light = luminance(color) > 0.55
  return {
    jersey: color,
    trim: light ? eq : WHITE,
    trim2: light ? WHITE : eq,
    number: light ? eq : WHITE,
    numberOutline: light ? WHITE : eq,
    pants: eq,
    helmet: eq,
    gloves: eq,
    socks: color,
  }
}

const INK = 0x16181c
const gap = (a: number, b: number): number => Math.abs(luminance(a) - luminance(b))
/** Two colours a viewer tells apart side by side: by light, or by hue. */
const tells = (a: number, b: number): boolean => gap(a, b) > 0.12 || Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]!)) > 110
const isGrey = (c: number): boolean => { const v = rgb(c); return Math.max(...v) - Math.min(...v) < 40 }

/** A club of one colour still has two tones: a lighter one of a dark colour, a deeper one of a light one. */
const tone = (c: number): number => (luminance(c) < 0.25 ? mix(c, WHITE, 0.45) : shade(c, 0.5))

/** A plain sweater in a club's two or three colours: a broad stripe in one, a thin one in the other, the number edged in the second. */
function clubKit(own: readonly number[], side: 'home' | 'away'): Kit {
  const main = own[0]!
  // the visitors are in white, so nobody is at home in white or silver: the club's first dark colour, or black
  const dark = luminance(main) <= 0.55 || !isGrey(main) ? main : own.find((c) => luminance(c) <= 0.55) ?? INK
  // the pants: a black sweater's own black, else the club's other dark colour, else the sweater's, deeper
  const pants = luminance(dark) < 0.08 ? dark : own.find((c) => c !== dark && luminance(c) < 0.22) ?? equipmentTone(dark)
  const gear = { pants, helmet: pants, gloves: pants }
  if (side === 'home') {
    const others = own.filter((c) => c !== dark), ink = luminance(dark) > 0.55 ? others.find((c) => gap(c, dark) > 0.4) ?? INK : WHITE
    const trim = others.find((c) => tells(c, dark)) ?? ink
    const trim2 = [...others, ink, pants].find((c) => c !== trim && distinct([trim, c]).length > 1 && tells(c, dark)) ?? tone(trim)
    const edge = [trim, trim2, ...others].find((c) => distinct([ink, c]).length > 1 && gap(c, ink) > 0.12) ?? tone(ink)
    return { jersey: dark, trim, trim2, number: ink, numberOutline: edge, ...gear, socks: dark }
  }
  // on white: the club's colours that show there; a black or grey club leads with the colour it is known by
  const seen = own.filter((c) => gap(c, WHITE) > 0.14), loud = seen.find(isLoud)
  const trim = (isGrey(main) ? loud : seen.includes(main) ? main : undefined) ?? seen[0] ?? INK
  const trim2 = seen.find((c) => c !== trim) ?? own.find((c) => c !== trim && distinct([WHITE, c]).length > 1) ?? tone(trim)
  const number = [main, ...seen].find((c) => gap(c, WHITE) > 0.4) ?? pants
  const edge = [trim, trim2, ...seen].find((c) => distinct([number, c]).length > 1) ?? tone(number)
  return { jersey: WHITE, trim, trim2, number, numberOutline: edge, ...gear, socks: WHITE }
}

/** The helmet he wears: the club's colour with a dark sweater, white with a white one (the NHL's road look). */
export function helmetFor(kit: Kit): number {
  return luminance(kit.jersey) > 0.85 && !kit.helmetOwn ? WHITE : kit.helmet
}

/** The team colour of gloves, pads and blocker: the sweater's, or with a white sweater the club's gloves (a goalie: its first trim). */
export function gearAccent(kit: Kit, goalie: boolean): number {
  return luminance(kit.jersey) > 0.85 ? (goalie ? kit.trim : kit.gloves) : kit.jersey
}

/** The new skater's glove cuff and backhand (fingers in the club's glove colour, palm dark): the first club colour that reads against his sleeve and his fingers. */
export function gloveColour(kit: Kit): number {
  if (kit.old?.accent !== undefined) return kit.old.accent
  const road = luminance(kit.jersey) > 0.85
  const apart = (c: number, d: number): boolean => Math.abs(luminance(c) - luminance(d)) > 0.18
  const all = [kit.trim, kit.trim2, kit.number, kit.numberOutline]
  return all.find((c) => apart(c, kit.jersey) && apart(c, kit.gloves)) ?? all.find((c) => apart(c, kit.gloves)) ?? (road ? kit.gloves : WHITE)
}

/** A goalie's mask: the club's colour, with lines in the first of its trims that reads on it. */
export function maskColours(kit: Kit): { base: number; line: number } {
  if (kit.old?.mask) return kit.old.mask
  const base = kit.helmet
  const line = [kit.trim, kit.trim2, kit.number, WHITE].find((c) => Math.abs(luminance(c) - luminance(base)) > 0.25)
  return { base, line: line ?? (luminance(base) > 0.5 ? 0x141414 : WHITE) }
}

/** CSS hex string for canvas painting. */
export function css(c: number): string {
  return `#${(c & 0xffffff).toString(16).padStart(6, '0')}`
}
