import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '@data/clubs'
import { teamKitArt } from '@render2d/clubArt/kit'
import { kitFromArt } from './palette'

describe('3D kits from club identities', () => {
  it('summarises every club kit for the painters and shaders (body, trim, number, gear)', () => {
    for (const c of FRANCHISES.filter((f) => f.identity)) {
      const pal = { primary: c.primary, secondary: c.secondary, tertiary: c.tertiary }
      const home = kitFromArt(teamKitArt(c.identity!, pal, 'home', c.abbreviation))
      const away = kitFromArt(teamKitArt(c.identity!, pal, 'away', c.abbreviation))
      expect(home.jersey).toBe(c.primary)
      expect(away.jersey).toBe(0xffffff)
      for (const k of [home, away]) {
        expect(k.trim).not.toBe(k.jersey)
        expect(k.art?.crest.layers.length).toBeGreaterThan(2)
        expect(k.number).toBe(k.art!.kit.numbers.fill)
      }
    }
  })
})
