import { describe, expect, it } from 'vitest'
import { FootShade } from './footShade'

describe('the shade a man stands in', () => {
  const foot = { x: 1, z: 2, fx: 1, fz: 0, up: 0 }, top = { x: 1, y: 4, z: 2 }
  it('is drawn only for the looks that ask for it', () => {
    const s = new FootShade(2)
    expect(s.mesh.visible).toBe(false)
    s.set({ pool: 0.5, contact: 0.5 })
    expect(s.mesh.visible).toBe(true)
    s.set(undefined)
    expect(s.mesh.visible).toBe(false)
  })
  it('starts over each frame and never runs past its room', () => {
    const s = new FootShade(2)
    for (let frame = 0; frame < 2; frame++) {
      s.begin()
      for (let i = 0; i < 5; i++) s.add(foot, foot, top)
      s.end()
      expect(s.count).toBe(2)
    }
    s.begin()
    s.end()
    expect(s.count).toBe(0)
  })
  it('a skate below the ice counts as on it', () => {
    const s = new FootShade(1)
    s.begin()
    s.add({ ...foot, up: -0.3 }, foot, top)
    expect((s.mesh.geometry.getAttribute('aUp').array as Float32Array)[0]).toBe(0)
  })
})
