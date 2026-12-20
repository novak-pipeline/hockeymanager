import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '@data/clubs'
import { resolveKit, trimColours } from './kit'
import { lum } from './colour'

const clubs = FRANCHISES.filter((c) => c.identity)

describe('kit resolution', () => {
  it('every kit of every club has a number that reads on its body', () => {
    for (const c of clubs) {
      const pal = { primary: c.primary, secondary: c.secondary, tertiary: c.tertiary }
      for (const k of ['home', 'away', 'alternate'] as const) {
        const kit = resolveKit(c.identity!.kits[k], pal)
        const fillReads = Math.abs(lum(kit.numbers.fill) - lum(kit.body)) >= 0.3
        const outlineReads = kit.numbers.outline !== undefined && Math.abs(lum(kit.numbers.outline) - lum(kit.body)) >= 0.3
        expect(fillReads || outlineReads, `${c.abbreviation} ${k}`).toBe(true)
      }
    }
  })

  it('away kits are white and every kit has some trim', () => {
    for (const c of clubs) {
      const pal = { primary: c.primary, secondary: c.secondary, tertiary: c.tertiary }
      expect(resolveKit(c.identity!.kits.away, pal).body).toBe(0xffffff)
      for (const k of ['home', 'away', 'alternate'] as const) expect(trimColours(resolveKit(c.identity!.kits[k], pal)).length, `${c.abbreviation} ${k}`).toBeGreaterThan(0)
    }
  })
})
