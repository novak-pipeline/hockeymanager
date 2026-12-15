import type { CSSProperties } from 'react'

/**
 * Selectable UI theme presets. 'team' is handled live in the shell (recolours
 * to the managed club). The rest are a single fixed accent colour; the surfaces
 * always come from :root (index.css). 'indigo' is the original look (undefined = defaults).
 */

export const THEME_OPTIONS: Array<{ id: string; label: string; swatch: string }> = [
  { id: 'team', label: 'Team Colours', swatch: 'var(--team-primary, #8b5cf6)' },
  { id: 'indigo', label: 'Classic Indigo', swatch: '#8b5cf6' },
  { id: 'slate', label: 'Slate Blue', swatch: '#38bdf8' },
  { id: 'crimson', label: 'Crimson', swatch: '#f43f5e' },
  { id: 'emerald', label: 'Emerald', swatch: '#34d399' },
  { id: 'gold', label: 'Gold', swatch: '#fbbf24' },
]

function preset(rgb: string, hex: string, hi: string, ink = '#0a0f18'): CSSProperties {
  return {
    '--accent-rgb': rgb,
    '--violet': hex,
    '--violet-h': hi,
    '--accent': hex,
    '--accent-ink': ink,
    '--violet-dim': `rgba(${rgb}, 0.15)`,
    '--violet-glow': `0 4px 24px rgba(${rgb}, 0.10)`,
    '--team-primary': hex,
  } as CSSProperties
}

/** Fixed presets (team & indigo handled specially in the shell → not here). */
export const THEME_PRESETS: Record<string, CSSProperties | undefined> = {
  indigo: undefined,
  slate: preset('56, 189, 248', '#38bdf8', '#7dd3fc'),
  crimson: preset('244, 63, 94', '#fb5e76', '#fda4af'),
  emerald: preset('52, 211, 153', '#34d399', '#6ee7b7'),
  gold: preset('251, 191, 36', '#fbbf24', '#fde68a'),
}
