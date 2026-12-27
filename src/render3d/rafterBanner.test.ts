import { describe, expect, it } from 'vitest'
import { luminance } from './palette'
import { bannerCloth } from './rafterBanner'

const CLUBS: Array<[string, number, number[]]> = [['black and gold', 0x111111, [0xfcb514]], ['black alone', 0x111111, []], ['navy and red', 0x0b2447, [0xc8102e, 0xffffff]], ['gold and navy', 0xfcb514, [0x041e42]], ['white and blue', 0xffffff, [0x003e7e]], ['red', 0xc8102e, []], ['teal and grey', 0x006d75, [0xa2aaad]]]
describe('the cloth of a club\'s banners', () => {
  it.each(CLUBS)('%s: never a black hole, and what is written on it can be read', (_n, main, club) => {
    const c = bannerCloth(main, club)
    expect(luminance(c.field)).toBeGreaterThan(0.012)
    expect(Math.abs(luminance(c.field) - luminance(c.ink))).toBeGreaterThan(0.3)
    expect(c.band).not.toBe(c.field)
    expect(luminance(c.line)).toBeLessThan(0.91) // (never paper white: it hangs under lamps)
  })
  it('a black club hangs its strong colour', () => { expect(bannerCloth(0x111111, [0xfcb514]).field).toBe(0xfcb514) })
})
