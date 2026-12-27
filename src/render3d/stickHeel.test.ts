import { describe, expect, it } from 'vitest'
import { bladeGeometry, fitHeel } from './stickMesh'

describe('the blade follows the shaft', () => {
  it('its normals are the ones three works out for the whole blade, to the last bit', () => {
    const g = bladeGeometry()
    for (let i = 0; i < 40; i++) {
      fitHeel(g, -Math.cos(i), 0.4 + Math.abs(Math.sin(i * 1.7)), 0.3 * Math.sin(i * 0.6), 1 + (i % 5) * 0.4)
      const whole = g.clone()
      whole.computeVertexNormals()
      expect(Array.from(g.getAttribute('normal').array)).toEqual(Array.from(whole.getAttribute('normal').array))
    }
  })
})
