/** The fans between the wide camera and the ice: seated and low, never over a man or the boards (docs/3D-EA-STUDY.md, stage 1). */
import { describe, expect, it } from 'vitest'
import { FIXED_STAND } from './camera/broadcast'
import { crowdUniforms, FAN_GLSL, NEAR_BOWL_DROP_FT, NEAR_SIDE_ROWS, NEAR_SINK_FT, nearSeatClear } from './crowdImpostor'
import { rinkOutline, stationsAlong } from './rinkShape'

describe('near fans', () => {
  it('every camera sees the crowd: the cards turn to the camera that draws them, never to one they were told of', () => {
    // (a card turned to the wide camera shows a camera on the ice its back, which is not drawn: a whole side stood empty.
    // The pictures themselves: scripts/dev/render3d-harness/crowd-seen.mjs)
    expect(FAN_GLSL).toMatch(/#define uCamPos vec3\(cameraPosition\.x/)
    expect(FAN_GLSL).not.toMatch(/uniform vec3 uCam/)
    expect(Object.keys(crowdUniforms(1)).filter((k) => /cam/i.test(k))).toEqual([])
  })
  it('the rows as they were hid the boards and the men on them', () => {
    expect(nearSeatClear({ x: 30, y: 0.6, z: -47.5 }, FIXED_STAND)).toBe(false)
    expect(nearSeatClear({ x: 30, y: 2.4, z: -49.6 }, FIXED_STAND)).toBe(false)
  })
  it('the first rows of the bowl hid the boards too, and do not once lowered', () => {
    // (arena.ts tiers: the first at 9 ft out, 2.8 ft a row, 1.25 ft up each)
    for (let r = 0; r < 8; r++) for (const x of [0, 30, 60]) {
      const seat = { x, y: 5.75 + r * 1.25 - NEAR_SINK_FT, z: -52.76 - r * 2.8 }
      if (r < 2) expect(nearSeatClear(seat, FIXED_STAND)).toBe(false)
      expect(nearSeatClear({ ...seat, y: seat.y - NEAR_BOWL_DROP_FT }, FIXED_STAND), `row ${r} x ${x}`).toBe(true)
    }
  })
  it('both rows are low enough to fill down the side of the ice', () => {
    for (const [o, y] of NEAR_SIDE_ROWS) {
      const seats = stationsAlong(rinkOutline(100 + o, 42.5 + o, 28 + o, 14), 2.15).filter((s) => s.z < -42.5 && Math.abs(s.x) > 16 && Math.abs(s.x) < 60)
      const ok = seats.filter((s) => nearSeatClear({ x: s.x, y, z: s.z }, FIXED_STAND)).length
      expect(ok / seats.length, `row ${o} ft out`).toBeGreaterThan(0.95)
    }
  })
})
