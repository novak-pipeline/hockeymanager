/**
 * ThemeScope — scoped CSS variable override for team colors.
 *
 * Wraps a subtree in a <div> that sets:
 *   --team-primary      : the team's primary color (brightened for dark-bg legibility)
 *   --team-secondary    : the team's secondary color (similarly adjusted)
 *   --team-accent       : full-opacity primary hex, for text/icon use
 *   --team-accent-dim   : primary at ~12% opacity, for background tints
 *   --team-accent-border: primary at ~35% opacity, for borders/underlines
 *
 * Pass `colors` as a { primary, secondary } object with 0xRRGGBB ints.
 * When `colors` is absent the wrapper is transparent (no extra div, no token override).
 *
 * useTeamColors(teamId) — hook that resolves a teamId to its { primary, secondary }
 * by fetching the leagueTeams view. Returns undefined while loading.
 */
import { useMemo } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { LeagueTeamsView } from '../../worker/protocol'
import { useClient, useScreenData } from '../hooks/useSim'

/** Hook: resolves a teamId to its TeamColors by reading leagueTeams. */
export function useTeamColors(teamId: string): { primary: number; secondary: number } | undefined {
  const client = useClient()
  const { data } = useScreenData<LeagueTeamsView>(
    () => client.getLeagueTeams(),
    (r) => (r.type === 'leagueTeams' ? r.teams : null)
  )
  return useMemo(() => {
    if (!data) return undefined
    const all = [...data.nhl, ...data.ahl]
    return all.find((t) => t.teamId === teamId)?.colors
  }, [data, teamId])
}

/** Convert a 0xRRGGBB integer to { r, g, b } channels (0–255). */
function intToRgb(color: number): { r: number; g: number; b: number } {
  return {
    r: (color >> 16) & 0xff,
    g: (color >> 8) & 0xff,
    b: color & 0xff,
  }
}

/** Perceived lightness (0–1) via relative luminance approximation. */
function luminance(r: number, g: number, b: number): number {
  // fast approximation (not true sRGB gamma but adequate for UI clamping)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/**
 * Ensure the color is bright enough to read as an accent on the dark (bg0=#0d0a16)
 * background. If perceived luminance < 0.18 we boost it by blending toward white
 * until it's legible.  Very bright colors (luminance > 0.85) are dimmed slightly
 * to avoid harsh glare.
 */
function ensureReadable(r: number, g: number, b: number): { r: number; g: number; b: number } {
  const lum = luminance(r, g, b)
  if (lum < 0.18) {
    // Blend toward #b0a8cc (light indigo-white) so it's visible on dark panels
    const t = Math.min(1, (0.18 - lum) / 0.18) * 0.7
    return {
      r: Math.round(r + (176 - r) * t),
      g: Math.round(g + (168 - g) * t),
      b: Math.round(b + (204 - b) * t),
    }
  }
  if (lum > 0.85) {
    // Blend toward a slightly dimmed version
    const t = (lum - 0.85) / 0.15 * 0.3
    return {
      r: Math.round(r - r * t),
      g: Math.round(g - g * t),
      b: Math.round(b - b * t),
    }
  }
  return { r, g, b }
}

/** WCAG relative luminance. */
function relLum(r: number, g: number, b: number): number {
  const lin = (v: number): number => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** --bg2 in index.css: the lightest surface club-coloured words sit on. */
const RAISED = relLum(0x1b, 0x25, 0x36)

/** The club colour as WORDS and thin lines: blended toward white only as far as
 *  it takes to clear `target` on a raised panel. A maroon or navy club keeps its
 *  true colour on fills, but its labels must still be readable. */
function legible(c: { r: number; g: number; b: number }, target: number): { r: number; g: number; b: number } {
  for (let t = 0; t < 1; t += 0.04) {
    const m = { r: Math.round(c.r + (255 - c.r) * t), g: Math.round(c.g + (255 - c.g) * t), b: Math.round(c.b + (255 - c.b) * t) }
    if ((relLum(m.r, m.g, m.b) + 0.05) / (RAISED + 0.05) >= target) return m
  }
  return { r: 255, g: 255, b: 255 }
}

/** Ink for a solid fill: white or near-black, whichever reads better on it
 *  (one of the two always clears 4.5:1; ThemeScope.test.ts sweeps the cube). */
export function inkOn(color: number): string {
  const { r, g, b } = intToRgb(color)
  const lum = relLum(r, g, b)
  const white = 1.05 / (lum + 0.05)
  const dark = (lum + 0.05) / 0.0512 // #020409
  return white >= 4.5 || white >= dark ? '#ffffff' : '#020409'
}

function toHex(r: number, g: number, b: number): string {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

/** Convert a 0xRRGGBB int to a legible #hex string on dark backgrounds. */
export function teamColorHex(color: number): string {
  const { r, g, b } = intToRgb(color)
  const adj = ensureReadable(r, g, b)
  return toHex(adj.r, adj.g, adj.b)
}

/**
 * Crest placeholder colours from a team's real { primary, secondary }.
 * Fills with the primary (kept true — Pittsburgh stays black), letters in the
 * secondary, ringed in the secondary so a dark crest reads on a dark topbar.
 * If the secondary can't be read on the primary (under 4.5:1), the letters fall
 * back to white or near-black; the ring keeps the second colour.
 */
export function crestStyle(primary: number, secondary: number): {
  background: string; color: string; borderColor: string
} {
  const p = intToRgb(primary)
  const s = intToRgb(secondary)
  const pl = relLum(p.r, p.g, p.b)
  const sl = relLum(s.r, s.g, s.b)
  const readable = (Math.max(pl, sl) + 0.05) / (Math.min(pl, sl) + 0.05) >= 4.5
  return {
    background: toHex(p.r, p.g, p.b),
    color: readable ? toHex(s.r, s.g, s.b) : inkOn(primary),
    borderColor: toHex(s.r, s.g, s.b),
  }
}

/**
 * Global team theme: recolours the whole app accent (the violet tokens) to the
 * MANAGED team's colours. Picks the more accent-able of primary/secondary (a
 * very dark primary like Pittsburgh's black falls back to the gold secondary),
 * brightens it for legibility, and overrides --violet / --violet-h / --accent.
 * Apply the returned object as inline style on the app shell root.
 */
export function useGlobalTeamTheme(teamId: string): CSSProperties | undefined {
  const colors = useTeamColors(teamId)
  return useMemo(() => (colors ? clubTheme(colors) : undefined), [colors])
}

/** The shell's accent tokens for a club's two colours (pure; see ThemeScope.test.ts). */
export function clubTheme(colors: { primary: number; secondary: number }): CSSProperties {
  const p = intToRgb(colors.primary)
  // Accent: a very dark primary (e.g. Pittsburgh black) reads as black on the
  // dark UI — fall back to the secondary for the accent so it's vivid.
  const chosen = luminance(p.r, p.g, p.b) < 0.22 ? colors.secondary : colors.primary
  const { r, g, b } = intToRgb(chosen)
  const a = ensureReadable(r, g, b)
  const hex = toHex(a.r, a.g, a.b)
  const h = legible({
    r: Math.round(a.r + (255 - a.r) * 0.38),
    g: Math.round(a.g + (255 - a.g) * 0.38),
    b: Math.round(a.b + (255 - a.b) * 0.38),
  }, 6.2)
  const hi = toHex(h.r, h.g, h.b)
  const w = legible(a, 4.6)
  const words = toHex(w.r, w.g, w.b)
  // Surfaces stay neutral dark (from :root) — FM-style. The team colour only
  // layers on as accent splashes (active nav, buttons, highlights, the hero).
  // Pick legible ink for a solid accent fill: dark text on bright accents.
  const ink = inkOn((a.r << 16) | (a.g << 8) | a.b)
  return {
    '--accent-rgb': `${a.r}, ${a.g}, ${a.b}`,
    '--violet': hex,
    '--violet-h': hi,
    '--violet-dim': `rgba(${a.r},${a.g},${a.b},0.15)`,
    '--violet-glow': `0 4px 24px rgba(${a.r},${a.g},${a.b},0.12)`,
    '--accent': words,
    '--accent-ink': ink,
    '--team-primary': words,
  } as CSSProperties
}

interface ThemeScopeProps {
  // Explicit `| undefined` on the optionals: callers pass `colors={team?.colors}`,
  // which under exactOptionalPropertyTypes is "present but undefined" rather than
  // absent. This component already renders children directly when colors is
  // missing, so undefined and omitted mean the same thing.
  colors?: { primary: number; secondary: number } | undefined
  children: ReactNode
  style?: CSSProperties | undefined
  className?: string | undefined
}

/**
 * Scoped team-color provider.  When `colors` is present, sets CSS vars on a
 * wrapping div so descendants can use var(--team-primary), var(--team-secondary),
 * and var(--team-accent).  When absent, renders children directly.
 */
export function ThemeScope({ colors, children, style, className }: ThemeScopeProps): JSX.Element {
  if (!colors) {
    if (style || className) {
      return <div style={style} className={className}>{children}</div>
    }
    return <>{children}</>
  }

  const { r: pr, g: pg, b: pb } = intToRgb(colors.primary)
  const primaryAdj = ensureReadable(pr, pg, pb)
  const primaryWords = legible(primaryAdj, 4.6)
  const primaryHex = toHex(primaryWords.r, primaryWords.g, primaryWords.b)

  const { r: sr, g: sg, b: sb } = intToRgb(colors.secondary)
  const secondaryAdj = ensureReadable(sr, sg, sb)
  const secondaryHex = toHex(secondaryAdj.r, secondaryAdj.g, secondaryAdj.b)

  const vars: CSSProperties = {
    '--team-primary': primaryHex,
    '--team-secondary': secondaryHex,
    // Accent = primary at reduced opacity for backgrounds
    '--team-accent': `rgba(${primaryAdj.r},${primaryAdj.g},${primaryAdj.b},0.85)`,
    '--team-accent-dim': `rgba(${primaryAdj.r},${primaryAdj.g},${primaryAdj.b},0.12)`,
    '--team-accent-border': `rgba(${primaryAdj.r},${primaryAdj.g},${primaryAdj.b},0.35)`,
    ...style,
  } as CSSProperties

  return (
    <div style={vars} className={className}>
      {children}
    </div>
  )
}
