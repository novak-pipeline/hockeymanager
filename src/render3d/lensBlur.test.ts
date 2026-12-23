import { describe, expect, it } from 'vitest'
import { blurRadius, LENS } from './lensBlur'

const px = (r: number): number => r * 1080

describe('depth of field', () => {
  it('leaves the wide broadcast frame sharp and softens the stands behind a man close up', () => {
    // the broadcast camera: the play 150 ft off, the far stands 260
    expect(px(blurRadius(260, 145, 160, 0.3, 20))).toBeLessThan(1.6)
    // a scorer 25 ft off, the stands 110
    expect(px(blurRadius(110, 22, 29, 0.3, 25))).toBeGreaterThan(8)
  })
  it('keeps all between the subject and the puck in focus, and never blurs past the cap', () => {
    for (const d of [20, 30, 45, 60]) expect(blurRadius(d, 20, 60, 0.3, 30)).toBe(0)
    expect(blurRadius(1, 20, 60, 5, 10)).toBe(LENS.maxRadius)
  })
})
