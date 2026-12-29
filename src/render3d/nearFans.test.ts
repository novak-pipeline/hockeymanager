/** The fans between the wide camera and the ice: seated and low, never over a man or the boards (docs/3D-EA-STUDY.md, stage 1). */
import { describe, expect, it } from 'vitest'
import { FIXED_STAND } from './camera/broadcast'
import { crowdUniforms, FAN_GLSL, GLASS_ROWS, NEAR_BOWL_DROP_FT, NEAR_ROWS, NEAR_SIDE_ROWS, NEAR_SINK_FT, nearSeatClear } from './crowdImpostor'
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
      const ok = seats.filter((s) => nearSeatClear({ x: s.x, y: y - NEAR_SINK_FT, z: s.z }, FIXED_STAND)).length
      expect(ok / seats.length, `row ${o} ft out`).toBeGreaterThan(0.95)
    }
  })
  it('any other camera sees them up at the glass, where the rows across the ice sit: only the wide one has them in the well', () => {
    // (a referee at the near boards had nothing but the tops of heads behind him)
    const move = /seat\.y < 0\.2 \? vec2\(([\d.]+), ([\d.]+)\) : vec2\(([\d.]+), ([\d.]+)\)/.exec(NEAR_ROWS)!.slice(1).map(Number)
    NEAR_SIDE_ROWS.forEach(([o, y], i) => {
      expect(o - move[i * 2]!).toBeCloseTo(GLASS_ROWS[i]![0])
      expect(y + move[i * 2 + 1]!).toBeCloseTo(GLASS_ROWS[i]![1])
      expect(y < 2 && (y < 0.2) === (i === 0)).toBe(true) // (how the shader knows them)
    })
    expect(NEAR_ROWS).toMatch(/wideCam\(cam\) \? vec2\(0\.0\)/)
    expect(FIXED_STAND.z < -60 && FIXED_STAND.y > 28).toBe(true)
  })
})

describe('the bodies near the camera', () => {
  it('know their vertex by an attribute: with gl_VertexID the app (not a newer Chrome) reads the next attribute as a whole number, and the fans were black', async () => {
    const { TABLES, personGeometry } = await import('./people')
    expect(TABLES).not.toContain('gl_VertexID')
    const g = personGeometry({ verts: 3, index: new Uint16Array([0, 1, 2]), rest: new Int16Array([0, 0, 0, 6, 1, 0, 0, 3, 0, 1, 0, 0]) } as never, 1)
    expect([...g.getAttribute('aVertex').array]).toEqual([0, 1, 2])
    expect([...g.getAttribute('aRegion').array]).toEqual([6, 3, 0])
  })
})
