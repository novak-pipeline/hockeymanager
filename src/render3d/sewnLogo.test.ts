import { describe, expect, it } from 'vitest'
import { cutGround, edgeOf, readsSmall, seenBox } from './sewnLogo'
import { kitFor } from './palette'

/** A drawn test picture: a blue square with a white hole in it, on `ground` (a = its alpha). */
function picture(ground: [number, number, number], a: number, n = 20): Uint8ClampedArray {
  const d = new Uint8ClampedArray(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const on = x >= 5 && x < 15 && y >= 4 && y < 12, hole = x >= 8 && x < 11 && y >= 7 && y < 9
    d.set(hole ? [255, 255, 255, 255] : on ? [20, 40, 160, 255] : [...ground, a], (y * n + x) * 4)
  }
  return d
}

describe('a club logo picture on the sweater', () => {
  it('takes the box off a picture saved on a flat ground, but not the same colour inside the logo', () => {
    const d = picture([255, 255, 255], 255)
    expect(cutGround(d, 20, 20)).toBe(true)
    expect(d[3]).toBe(0)
    expect(d[(7 * 20 + 9) * 4 + 3]).toBe(255) // the hole is part of it
    expect(seenBox(d, 20, 20)).toEqual([5, 4, 15, 12])
  })

  it('leaves a see-through picture as it is and finds its own shape', () => {
    const d = picture([0, 0, 0], 0), was = d.slice()
    expect(cutGround(d, 20, 20)).toBe(false)
    expect(d).toEqual(was)
    expect(seenBox(d, 20, 20)).toEqual([5, 4, 15, 12])
    expect(seenBox(new Uint8ClampedArray(400 * 4), 20, 20)).toBeNull()
  })

  it('keeps a wide picture off the shoulders', () => {
    expect([readsSmall(500, 600), readsSmall(820, 460)]).toEqual([true, false])
  })

  it('gives it a light edge on dark cloth and none on white', () => {
    expect(edgeOf(kitFor(0x101010, 'home'))).not.toBeNull()
    expect(edgeOf(kitFor(0x101010, 'away'))).toBeNull()
  })
})
