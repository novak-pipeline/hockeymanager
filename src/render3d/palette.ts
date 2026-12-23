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
  /** Gloves color. */
  gloves: number
  /** Sock base color. */
  socks: number
  /** The club's full sweater spec + crest (club identity): painters draw it when present. */
  art?: TeamKitArt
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
    gloves: k.pants === 0xffffff ? k.helmet : k.pants,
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
 */
export function kitFor(color: number, side: 'home' | 'away'): Kit {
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

/** The helmet he wears: the club's colour with a dark sweater, white with a white one (the NHL's road look). */
export function helmetFor(kit: Kit): number {
  return luminance(kit.jersey) > 0.85 ? WHITE : kit.helmet
}

/** The team colour of gloves, pads and blocker: the sweater's, or with a white sweater the club's gloves (a goalie: its first trim). */
export function gearAccent(kit: Kit, goalie: boolean): number {
  return luminance(kit.jersey) > 0.85 ? (goalie ? kit.trim : kit.gloves) : kit.jersey
}

/** The new skater's glove cuff and backhand (fingers in the club's glove colour, palm dark): the first club colour that reads against his sleeve and his fingers. */
export function gloveColour(kit: Kit): number {
  const road = luminance(kit.jersey) > 0.85
  const apart = (c: number, d: number): boolean => Math.abs(luminance(c) - luminance(d)) > 0.18
  const all = [kit.trim, kit.trim2, kit.number, kit.numberOutline]
  return all.find((c) => apart(c, kit.jersey) && apart(c, kit.gloves)) ?? all.find((c) => apart(c, kit.gloves)) ?? (road ? kit.gloves : WHITE)
}

/** A goalie's mask: the club's colour, with lines in the first of its trims that reads on it. */
export function maskColours(kit: Kit): { base: number; line: number } {
  const base = kit.helmet
  const line = [kit.trim, kit.trim2, kit.number, WHITE].find((c) => Math.abs(luminance(c) - luminance(base)) > 0.25)
  return { base, line: line ?? (luminance(base) > 0.5 ? 0x141414 : WHITE) }
}

/** CSS hex string for canvas painting. */
export function css(c: number): string {
  return `#${(c & 0xffffff).toString(16).padStart(6, '0')}`
}
