/** The fans between the wide camera and the ice: seated and low, never over a man or the boards (docs/3D-EA-STUDY.md, stage 1). */
import { describe, expect, it } from 'vitest'
import { FIXED_STAND } from './camera/broadcast'
import { NEAR_SIDE_ROWS, nearSeatClear } from './crowdImpostor'
import { rinkOutline, stationsAlong } from './rinkShape'

describe('near fans', () => {
  it('the rows as they were hid the boards and the men on them', () => {
    expect(nearSeatClear({ x: 30, y: 0.6, z: -47.5 }, FIXED_STAND)).toBe(false)
    expect(nearSeatClear({ x: 30, y: 2.4, z: -49.6 }, FIXED_STAND)).toBe(false)
  })
  it('both rows are low enough to fill down the side of the ice', () => {
    for (const [o, y] of NEAR_SIDE_ROWS) {
      const seats = stationsAlong(rinkOutline(100 + o, 42.5 + o, 28 + o, 14), 2.15).filter((s) => s.z < -42.5 && Math.abs(s.x) > 16 && Math.abs(s.x) < 60)
      const ok = seats.filter((s) => nearSeatClear({ x: s.x, y, z: s.z }, FIXED_STAND)).length
      expect(ok / seats.length, `row ${o} ft out`).toBeGreaterThan(0.95)
    }
  })
})
