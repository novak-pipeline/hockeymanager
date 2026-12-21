import { describe, expect, it } from 'vitest'
import { shirtKey, tintShirt } from './jerseyTint'

// four pixels: backdrop (no mask), shirt in a fold, shirt in the light, collar rib, shoulder band
const portrait = (): Uint8ClampedArray => new Uint8ClampedArray([
  60, 70, 72, 255,
  10, 20, 32, 255,
  26, 42, 64, 255,
  18, 32, 50, 255,
  18, 32, 50, 255,
])
const mask = new Uint8ClampedArray([
  0, 0, 0, 255,
  255, 0, 0, 255,
  255, 0, 0, 255,
  255, 255, 0, 255,
  255, 0, 255, 255,
])
const RED = 0xc8102e
const GOLD = 0xffb81c

describe('portrait jersey tint', () => {
  it('repaints only the shirt, in the club colour, keeping the folds', () => {
    const px = portrait()
    tintShirt(px, mask, { body: RED, collar: GOLD, shoulders: null })
    expect([...px.slice(0, 4)]).toEqual([60, 70, 72, 255]) // backdrop untouched
    const fold = [...px.slice(4, 7)], light = [...px.slice(8, 11)]
    for (const p of [fold, light]) expect(p[0]!).toBeGreaterThan(p[2]! + 40) // red, not navy
    expect(light[0]!).toBeGreaterThan(fold[0]!) // the fold stays darker than the light
  })

  it('the collar takes the trim; the shoulder band only when the kit has a yoke', () => {
    const plain = portrait()
    tintShirt(plain, mask, { body: RED, collar: GOLD, shoulders: null })
    expect(plain[13]!).toBeGreaterThan(plain[12]! * 0.5) // gold has green; red does not
    expect(plain[17]!).toBeLessThan(plain[16]! * 0.35) // plain shoulders stay body red
    const yoke = portrait()
    tintShirt(yoke, mask, { body: RED, collar: GOLD, shoulders: 0xffffff })
    expect(Math.min(yoke[16]!, yoke[17]!, yoke[18]!)).toBeGreaterThan(80) // white yoke
  })

  it('a trade re-tints the same portrait from the original pixels: same input, same output', () => {
    const a = portrait(), b = portrait()
    tintShirt(a, mask, { body: 0x00205b, collar: 0xffffff, shoulders: null })
    tintShirt(b, mask, { body: 0x00205b, collar: 0xffffff, shoulders: null })
    expect([...a]).toEqual([...b])
    expect(shirtKey(portrait(), mask)).toBeGreaterThan(20)
  })
})
