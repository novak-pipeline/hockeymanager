import { describe, expect, it } from 'vitest'
import { scorerBody } from './scorerBody'

const loud = ['raise', 'double', 'punch', 'wide', 'point', 'salute'] as const
const zero = { drop: 0, widen: 0, lean: 0, ahead: 0, kick: 0 }

describe('scorerBody', () => {
  it('sinks before he comes up', () => {
    for (const k of loud) expect(scorerBody(k, 1.38)!.drop, k).toBeGreaterThan(scorerBody(k, 1.05)!.drop + 0.1)
    for (const k of ['raise', 'double', 'salute'] as const) expect(scorerBody(k, 1.95)!.drop, k).toBeLessThan(0)
  })
  it('leaves the slide and the quiet tap alone, and is over before the group is on him', () => {
    expect(scorerBody('knee', 2)).toBeNull()
    expect(scorerBody('tap', 2)).toBeNull()
    for (const k of loud) expect(scorerBody(k, 3.5)).toBeNull()
  })
  it('never jumps (60 fps steps, ft)', () => {
    for (const k of loud) {
      let was = zero
      for (let t = 0.95; t < 3.6; t += 1 / 60) {
        const now = scorerBody(k, t) ?? zero
        for (const c of ['drop', 'widen', 'ahead', 'kick'] as const) expect(Math.abs(now[c] - was[c]), `${k} ${c} at ${t.toFixed(2)}`).toBeLessThan(0.06)
        was = now
      }
    }
  })
})
