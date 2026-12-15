import { describe, expect, it } from 'vitest'
import { clubTheme, crestStyle, inkOn } from './ThemeScope'

const lin = (v: number): number => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const lum = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16)
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}
const contrast = (a: string, b: string): number => {
  const x = lum(a), y = lum(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`

// A coarse sweep of the colour cube, so any club a mod or the editor brings in is covered.
const STEPS = [0x00, 0x33, 0x66, 0x99, 0xcc, 0xff]
const SWEEP = STEPS.flatMap((r) => STEPS.flatMap((g) => STEPS.map((b) => (r << 16) | (g << 8) | b)))
const RAISED = '#1b2536' // --bg2, the lightest surface club-coloured words sit on

describe('club colours stay readable', () => {
  it('ink on a club fill clears 4.5:1 for any colour', () => {
    const worst = Math.min(...SWEEP.map((c) => contrast(inkOn(c), hex(c))))
    expect(worst).toBeGreaterThanOrEqual(4.5)
  })

  it('club-coloured words clear 4.5:1 on a raised panel', () => {
    for (const primary of SWEEP) {
      for (const secondary of [0xffffff, 0x000000, primary]) {
        const t = clubTheme({ primary, secondary }) as Record<string, string>
        expect(contrast(t['--accent']!, RAISED)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(t['--violet-h']!, RAISED)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(t['--accent-ink']!, t['--violet']!)).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('crest letters keep the second colour when it reads, and fall back when it does not', () => {
    expect(crestStyle(0x000000, 0xffb81c).color).toBe('#ffb81c')
    expect(crestStyle(0xcc0000, 0x000000).color).toBe('#ffffff')
  })
})
