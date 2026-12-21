import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '@data/clubs'
import { allCrestImageUrls, crestArtKey, crestImageUrl } from './crestImages'
import { crestArt } from './crest'

const clubs = FRANCHISES.filter((c) => c.identity)

describe('shipped crest art', () => {
  it('every default club has its crest art at both sizes', () => {
    expect(clubs.length).toBe(32)
    for (const c of clubs) {
      expect(crestArtKey(c.identity!.crest), c.nickname).toBe(c.abbreviation.toLowerCase())
      expect(crestImageUrl(c.identity!.crest, 'full'), `${c.nickname} 256`).toBeTruthy()
      expect(crestImageUrl(c.identity!.crest, 'small'), `${c.nickname} 64`).toBeTruthy()
    }
    expect(allCrestImageUrls().length).toBe(64)
  })

  it('the art goes only to the identity it was drawn for: an old save\'s club and a mod club keep the procedural crest', () => {
    // New York's identity before the 2026-12-21 renames (its old name is on its old crest)
    const old = { shape: 'diamond' as const, motif: 'art-deco spire throwing rays of light', colours: [], description: '' }
    expect(crestArtKey(old)).toBeUndefined()
    expect(crestImageUrl(undefined, 'full')).toBeUndefined()
    const mod = crestArt({ abbr: 'MOD', palette: { primary: 0x224488, secondary: 0xffcc00 } })
    expect(mod.image).toBeUndefined()
    expect(mod.layers.length).toBeGreaterThan(2)
  })

  it('a default club\'s crest carries the image and keeps its vector layers as the fallback', () => {
    const c = clubs[0]!
    const art = crestArt({ abbr: c.abbreviation, palette: { primary: c.primary, secondary: c.secondary, tertiary: c.tertiary }, crest: c.identity!.crest }, 'small')
    expect(art.image).toBeTruthy()
    expect(art.layers.length).toBeGreaterThan(2)
  })
})
