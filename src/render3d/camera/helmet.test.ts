import { describe, expect, it } from 'vitest'
import { HELMET, HelmetCamera, type HelmetInput } from './helmet'
import { BROADCAST_RIG, BroadcastCamera } from './broadcast'

const base: HelmetInput = { dt: 1 / 60, root: { x: 0, z: 0 }, facing: Math.PI / 2, head: { x: 0.8, y: 4.6, z: 0 }, puck: { x: 40, y: 0.1, z: 0 }, hasPuck: false, netX: 89 }
const yawOf = (p: { px: number; pz: number; lx: number; lz: number }): number => Math.atan2(p.lx - p.px, p.lz - p.pz)

describe('helmet camera', () => {
  it('sits at his eyes and looks at the puck', () => {
    const p = new HelmetCamera().step('a', base)
    expect(p.py).toBeCloseTo(4.6 + HELMET.upFt, 5)
    expect(yawOf(p)).toBeCloseTo(Math.PI / 2, 5)
    expect(p.ly).toBeLessThan(p.py)
  })
  it('never turns past a neck, even with the puck behind him', () => {
    const c = new HelmetCamera()
    let p = c.step('a', base)
    for (let i = 0; i < 240; i++) p = c.step('a', { ...base, puck: { x: -40, y: 0.1, z: 3 } })
    expect(Math.abs(yawOf(p) - Math.PI / 2)).toBeLessThanOrEqual(HELMET.neck + 0.01)
  })
  it('a stride that bobs the head 4 in barely moves the picture, and a new man is a cut', () => {
    const c = new HelmetCamera()
    c.step('a', base)
    let lo = 9, hi = 0
    for (let i = 0; i < 180; i++) {
      const p = c.step('a', { ...base, head: { ...base.head, y: 4.6 + 0.17 * Math.sin(i * 0.42) } })
      if (i > 60) { lo = Math.min(lo, p.py); hi = Math.max(hi, p.py) }
    }
    expect(hi - lo).toBeLessThan(0.17)
    expect(c.cut).toBe(false)
    c.step('b', base)
    expect(c.cut).toBe(true)
  })
})

describe('helmet camera with the puck on his stick', () => {
  const carry = (side: number): HelmetInput => ({ ...base, hasPuck: true, puck: { x: 3.6, y: 0.1, z: side } })
  it('keeps the puck well inside the picture, on either side of him', () => {
    for (const side of [-2, 0, 2]) {
      const c = new HelmetCamera(), inp = carry(side)
      let p = c.step('a', inp)
      for (let i = 0; i < 240; i++) p = c.step('a', inp)
      const down = Math.atan2(p.ly - p.py, Math.hypot(p.lx - p.px, p.lz - p.pz)), puck = Math.atan2(inp.puck.y - p.py, Math.hypot(inp.puck.x - p.px, inp.puck.z - p.pz))
      expect(((down - puck) * 180) / Math.PI).toBeLessThan(30) // (the frame ends near 40; it was 39)
    }
  })
  it('does not swing with every touch when another man dribbles in front of him', () => {
    const c = new HelmetCamera()
    let was = yawOf(c.step('a', base)), top = 0
    for (let i = 0; i < 240; i++) {
      const y = yawOf(c.step('a', { ...base, puck: { x: 9, y: 0.1, z: 2 * Math.sin(i * 0.2) } }))
      if (i > 60) top = Math.max(top, Math.abs(y - was) * 60)
      was = y
    }
    expect((top * 180) / Math.PI).toBeLessThan(65) // (88 with the old spring)
  })
})

describe('Action Cam', () => {
  it('is the broadcast frame on a longer lens', () => {
    const inp = { dt: 1 / 60, aspect: 16 / 9, puck: { x: 60, y: 0, z: 0 }, carrier: null, focus: { x: 60, z: 0 }, dead: null }
    const wide = new BroadcastCamera(), close = new BroadcastCamera()
    close.action = true
    wide.snap(inp); close.snap(inp)
    expect(close.s.width.pos / wide.s.width.pos).toBeLessThan(0.8)
    expect(close.s.width.pos / wide.s.width.pos).toBeGreaterThanOrEqual(BROADCAST_RIG.actionZoom - 0.01)
    expect(close.pose(16 / 9).fov).toBeLessThan(wide.pose(16 / 9).fov)
  })
})
