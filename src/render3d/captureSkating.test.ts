import { describe, expect, it } from 'vitest'
import { CaptureSkating, CUT } from './captureSkating'

describe('capture skating', () => {
  it('preserves phase across a change of edge and handedness', () => {
    const c = new CaptureSkating()
    c.step(14, 14, 0, 1/30, false)
    expect(c.name).toBe('mc_stride_loop')
    const phase = c.phase
    c.step(14, 14, -1, 1/30, false)
    expect(c.name).toBe('mc_xover_loop')
    expect(c.phase - phase).toBeCloseTo(14 / 16.5 / 50)
    c.step(14, 14, -1, 1/30, true)
    expect(c.name).toBe('mc_xover_mirror')
  })
  it('coasts without overspeeding and yields when reversing too fast', () => {
    const c = new CaptureSkating()
    c.step(22, 22, 0, 0, false)
    c.step(22, 22, 0, 1/30, false)
    expect(c.name).toBe('mc_glide')
    c.step(22, -22, 0, 1/30, false)
    expect(c.name).toBe('')
    c.step(3, -3, 0, 1/30, false)
    expect(c.name).toBe('mc_back_loop')
  })
  it('keeps the stop and exit together', () => {
    const c = new CaptureSkating()
    c.step(16, 16, 0, 0, false)
    c.step(12, 12, 0, 1/30, false)
    expect(c.time).toBeLessThan(CUT.stop)
    for (let i = 0; i < 24; i++) c.step(6, 6, 0, 1/30, false)
    expect(c.name).toBe('mc_turnA')
    expect(c.time).toBeGreaterThan(CUT.push)
  })
})
