import { describe, expect, it } from 'vitest'
import { largestCover, type BodyPart } from './project'

// How much of a helmet picture one glove, arm or trunk hides (over a tenth: the director goes elsewhere).
const eye = { px: 0, py: 5, pz: 0, lx: 0, ly: 5, lz: 30, fov: 60 }
const glove = (z: number, r = 0.3): BodyPart => ({ ax: 0, ay: 5, az: z, bx: 0.2, by: 5, bz: z, r })

describe('largestCover', () => {
  it('a glove at the visor hides a lot, the same glove at arm length little', () => {
    expect(largestCover(eye, 16 / 9, [glove(0.7)])).toBeGreaterThan(0.1)
    expect(largestCover(eye, 16 / 9, [glove(3)])).toBeLessThan(0.05)
  })
  it('about the size it is drawn', () => {
    // a ball of radius 1 at 10 ft: a disc 0.1 high against tan(30) = 0.577, on a picture 16:9
    const share = (Math.PI * 0.1 ** 2) / (4 * 0.577 ** 2 * (16 / 9))
    const got = largestCover(eye, 16 / 9, [{ ax: 0, ay: 5, az: 10, bx: 0, by: 5, bz: 10, r: 1 }], 160, 90)
    expect(got).toBeGreaterThan(share * 0.9)
    expect(got).toBeLessThan(share * 1.1)
  })
  it('behind the lens or beside the picture hides nothing; several parts count the biggest, not the sum', () => {
    expect(largestCover(eye, 16 / 9, [glove(-1)])).toBe(0)
    expect(largestCover(eye, 16 / 9, [{ ax: 9, ay: 5, az: 3, bx: 9, by: 5, bz: 4, r: 0.4 }])).toBe(0)
    expect(largestCover(eye, 16 / 9, [glove(1), glove(2)])).toBe(largestCover(eye, 16 / 9, [glove(1)]))
  })
})
