/** Colour helpers for the club art: palette roles → 0xRRGGBB, perceptual distance, contrast picks. */
import type { KitColour } from '@domain/clubIdentity'

/** A club's colours (Team.colors). */
export interface ClubPalette {
  primary: number
  secondary: number
  tertiary?: number | undefined
}

/** A role on the palette, or a colour of its own ("#rrggbb"), as 0xRRGGBB (`base` resolves to `body`, default the primary). */
export function hexOfRole(role: KitColour, p: ClubPalette, body?: number): number {
  switch (role) {
    case 'primary': return p.primary
    case 'secondary': return p.secondary
    case 'tertiary': return p.tertiary ?? p.secondary
    case 'white': return 0xffffff
    case 'black': return 0x111111
    case 'base': return body ?? p.primary
    default: { const n = parseInt(role.slice(1), 16); return Number.isNaN(n) ? p.primary : n & 0xffffff }
  }
}

const rgbOf = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255]

/** "Redmean" weighted RGB distance (0 … ~765). */
export function colourDistance(a: number, b: number): number {
  const [r1, g1, b1] = rgbOf(a)
  const [r2, g2, b2] = rgbOf(b)
  const rm = (r1 + r2) / 2
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2)
}

/** Relative luminance 0..1 (sRGB weights, no gamma). */
export function lum(c: number): number {
  const [r, g, b] = rgbOf(c)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

/**
 * Whether `a` reads on `b` from a distance: enough lightness contrast, or a very different hue.
 * (Redmean distance alone passes navy on burgundy, which vanishes at badge size.)
 */
export function reads(a: number, b: number, minLum = 0.26): boolean {
  return Math.abs(lum(a) - lum(b)) >= minLum || (colourDistance(a, b) >= 330 && Math.abs(lum(a) - lum(b)) >= minLum * 0.5)
}

/** The candidate that stands out most against `on` (lightness first, then hue). */
export function mostLegible(on: number, pool: number[]): number {
  let best = pool[0] ?? 0xffffff
  let bd = -1
  for (const c of pool) {
    const d = Math.abs(lum(c) - lum(on)) * 1000 + colourDistance(c, on) * 0.1
    if (d > bd) {
      bd = d
      best = c
    }
  }
  return best
}

/** The candidate that stands out most against `on`. */
export function mostDistinct(on: number, pool: number[]): number {
  let best = pool[0] ?? 0xffffff
  let bd = -1
  for (const c of pool) {
    const d = colourDistance(c, on)
    if (d > bd) {
      bd = d
      best = c
    }
  }
  return best
}

export const cssHex = (c: number): string => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`
