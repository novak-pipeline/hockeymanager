import { describe, expect, it } from 'vitest'
import { QUALITY_LADDER, QUALITY_LAST, QUALITY_MODE_STEP } from './qualityLadder'

describe('the quality ladder', () => {
  it('only ever gives things up on the way down', () => {
    for (let i = 1; i < QUALITY_LADDER.length; i++) {
      const a = QUALITY_LADDER[i - 1]!, b = QUALITY_LADDER[i]!
      for (const k of Object.keys(a) as (keyof typeof a)[]) expect(Number(b[k]), `${k} at step ${i}`).toBeLessThanOrEqual(Number(a[k]))
    }
  })
  it('leaves none of the extras on at the bottom', () => {
    const q = QUALITY_LADDER[QUALITY_LAST]!
    expect([q.mirror, q.boards, q.snow]).toEqual([0, 0, 0])
    expect(QUALITY_MODE_STEP).toEqual({ auto: 0, high: 0, medium: 1, low: QUALITY_LAST })
    expect([q.lens, q.motionBlur, q.cloth, q.shade, q.softShadows, q.bloom]).toEqual([false, false, false, false, false, false])
  })
})
