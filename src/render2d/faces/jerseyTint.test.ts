import { describe, expect, it } from 'vitest'
import { neckline, shirtKey, tintShirt } from './jerseyTint'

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

  it('a painted design replaces the body where it is opaque, still shaded, and never leaves the shirt', () => {
    const px = portrait()
    const design = new Uint8ClampedArray(px.length)
    for (const i of [0, 1, 2]) design.set([255, 255, 255, 255], i * 4) // white over the backdrop and both shirt pixels
    tintShirt(px, mask, { body: RED, collar: GOLD, shoulders: null }, undefined, design)
    expect([...px.slice(0, 4)]).toEqual([60, 70, 72, 255])
    expect(Math.min(px[8]!, px[9]!, px[10]!)).toBeGreaterThan(120) // white in the light
    expect(px[4]!).toBeLessThan(px[8]!) // the fold still shows
    expect(px[13]!).toBeGreaterThan(px[12]! * 0.5) // collar unchanged
  })

  it('finds the collar in a mask, and says so when there is none', () => {
    const n = 8
    const m = new Uint8ClampedArray(n * n * 4)
    for (const x of [3, 4]) m[(5 * n + x) * 4 + 1] = 255
    expect(neckline(m, n)).toEqual({ x: 0.5, y: 0.75 })
    expect(neckline(new Uint8ClampedArray(n * n * 4), n)).toBeNull()
  })
})
