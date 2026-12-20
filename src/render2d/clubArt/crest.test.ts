import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '@data/clubs'
import { crestArt, crestInks } from './crest'
import { emblemKey } from './emblems'
import { lum } from './colour'
import { place } from './geom'

const clubs = FRANCHISES.filter((c) => c.identity)
const pal = (c: (typeof clubs)[number]) => ({ primary: c.primary, secondary: c.secondary, tertiary: c.tertiary })

describe('club crests', () => {
  it('every default club gets its own emblem (no fallback, no repeats)', () => {
    expect(clubs.length).toBe(32)
    const keys = clubs.map((c) => emblemKey(c.identity!.crest.motif, c.abbreviation))
    expect(keys.filter((k) => k.startsWith('fb'))).toEqual([])
    expect(new Set(keys).size).toBe(32)
  })

  it('is deterministic and uses only path commands place() can move', () => {
    for (const c of clubs) {
      const a = crestArt({ abbr: c.abbreviation, palette: pal(c), crest: c.identity!.crest }, 'full')
      const b = crestArt({ abbr: c.abbreviation, palette: pal(c), crest: c.identity!.crest }, 'full')
      expect(a).toEqual(b)
      for (const l of a.layers) expect(l.d).toMatch(/^[MLQCTZ0-9.\s-]+$/)
      expect(a.text?.str).toBe(c.abbreviation)
      expect(crestArt({ abbr: c.abbreviation, palette: pal(c), crest: c.identity!.crest }, 'small').text).toBeUndefined()
    }
  })

  it('the emblem and the lettering read on the field', () => {
    for (const c of clubs) {
      const ink = crestInks(pal(c), c.identity!.crest)
      expect(Math.abs(lum(ink.charge) - lum(ink.field)), c.abbreviation).toBeGreaterThanOrEqual(0.2)
      expect(Math.abs(lum(ink.text) - lum(ink.field)), c.abbreviation).toBeGreaterThanOrEqual(0.3)
    }
  })

  it('a club without an identity still gets a crest (fallback emblem by abbreviation)', () => {
    const a = crestArt({ abbr: 'MOD', palette: { primary: 0x224488, secondary: 0xffcc00 } })
    expect(a.layers.length).toBeGreaterThan(2)
    expect(emblemKey('', 'MOD')).toMatch(/^fb/)
  })

  it('place() scales about a point', () => {
    expect(place('M50 50 L60 40', 2, 10, 10)).toBe('M10 10 L30 -10')
  })
})
