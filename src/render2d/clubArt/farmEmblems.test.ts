import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '@data/clubs'
import { AFFILIATE_ART } from '@data/affiliates'
import { generateLeague } from '@data/generate'
import { crestArt, crestInks } from './crest'
import { lum } from './colour'
import { emblemKey } from './emblems'
import { FARM_GLYPHS } from './farmEmblems'
import { resolveKit } from './kit'
import { liveIdentity } from './liveIdentity'

const farms = FRANCHISES.map((f) => ({ f, a: f.affiliate!, pal: { primary: f.secondary, secondary: f.primary, tertiary: f.tertiary } }))

describe('farm club crests', () => {
  it('all 32 farm clubs have an identity, and none shares an emblem with another club', () => {
    expect(Object.keys(AFFILIATE_ART).sort()).toEqual(farms.map((x) => x.a.abbreviation).sort())
    const keys = farms.map((x) => emblemKey(x.a.identity!.crest.motif, x.a.abbreviation))
    expect(keys.filter((k) => !(k in FARM_GLYPHS))).toEqual([])
    expect(new Set(keys).size).toBe(32)
    const nhl = FRANCHISES.map((f) => emblemKey(f.identity!.crest.motif, f.abbreviation))
    expect(nhl.filter((k) => k in FARM_GLYPHS)).toEqual([])
  })

  it('draws clean paths, carries the club name at full size and only the emblem when small', () => {
    for (const { a, pal } of farms) {
      const full = crestArt({ abbr: a.abbreviation, palette: pal, crest: a.identity!.crest }, 'full')
      for (const l of full.layers) expect(l.d, a.nickname).toMatch(/^[MLQCTZ0-9.\s-]+$/)
      expect(full.text?.str).toBe(a.nickname.toUpperCase())
      expect(full.image).toBeUndefined()
      expect(crestArt({ abbr: a.abbreviation, palette: pal, crest: a.identity!.crest }, 'small').text).toBeUndefined()
      const ink = crestInks(pal, a.identity!.crest)
      expect(Math.abs(lum(ink.charge) - lum(ink.field)), a.nickname).toBeGreaterThanOrEqual(0.2)
    }
  })

  it('wears colour at home and white away, with a number that reads', () => {
    for (const { a, pal } of farms) {
      const home = resolveKit(a.identity!.kits.home, pal), away = resolveKit(a.identity!.kits.away, pal)
      expect(lum(home.body), a.nickname).toBeLessThan(0.9)
      expect(away.body, a.nickname).toBe(0xffffff)
      for (const k of [home, away]) {
        const reads = [k.numbers.fill, k.numbers.outline ?? k.body].some((c) => Math.abs(lum(c) - lum(k.body)) >= 0.3)
        expect(reads, a.nickname).toBe(true)
      }
    }
  })

  it('a new league gives every farm team its identity; an old save picks it up by name, a mod club keeps its own', () => {
    const { teams } = generateLeague({ seed: 5 })
    const names = new Map(farms.map((x) => [`${x.a.city} ${x.a.nickname}`, x.a.identity!]))
    const made = [...teams.values()].filter((t) => names.has(t.name))
    expect(made).toHaveLength(32)
    for (const t of made) expect(t.identity).toEqual(names.get(t.name))
    const first = farms[0]!
    expect(liveIdentity(undefined, `${first.a.city} ${first.a.nickname}`)).toBe(first.a.identity)
    expect(liveIdentity(undefined, 'Modville Somethings')).toBeUndefined()
    const mod = { ...first.f.identity!, crest: { ...first.f.identity!.crest, motif: 'a mod club emblem' } }
    expect(liveIdentity(mod, 'Modville Somethings')).toBe(mod)
    const old = { ...first.f.identity!, kits: first.a.identity!.kits }
    expect(liveIdentity(old, first.f.nickname)).toBe(first.f.identity)
  })
})
