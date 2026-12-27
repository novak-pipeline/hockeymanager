/** The stick's shaft: rounded edges, closed, faces pointing out, the wear sheet's four sides in place. */
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { SHAFT_D_FT, SHAFT_W_FT, StickMesh, roundedShaft, stickLook } from './stickMesh'

describe('stick shaft', () => {
  const g = roundedShaft(1)
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv'), idx = g.getIndex()!

  it('keeps a real shaft\'s size', () => {
    g.computeBoundingBox()
    const s = g.boundingBox!.getSize(new THREE.Vector3())
    expect(s.x).toBeCloseTo(SHAFT_W_FT, 5)
    expect(s.z).toBeCloseTo(SHAFT_D_FT, 5)
    expect(s.y).toBeCloseTo(1, 5)
  })
  it('every face points out, with its normals', () => {
    const v = [0, 1, 2].map(() => new THREE.Vector3()), f = new THREE.Vector3(), m = new THREE.Vector3()
    for (let i = 0; i < idx.count; i += 3) {
      v.forEach((q, k) => q.fromBufferAttribute(p, idx.getX(i + k)))
      f.crossVectors(v[1]!.clone().sub(v[0]!), v[2]!.clone().sub(v[0]!))
      if (f.length() < 1e-12) continue
      m.fromBufferAttribute(n, idx.getX(i))
      expect(f.dot(m)).toBeGreaterThan(0)
    }
  })
  it('front, right, back and left each take their quarter of the wear sheet', () => {
    for (let i = 0; i < n.count; i++) {
      if (Math.abs(n.getY(i)) > 0.5) continue
      const side = n.getZ(i) > 0.9 ? 0 : n.getX(i) > 0.9 ? 1 : n.getZ(i) < -0.9 ? 2 : n.getX(i) < -0.9 ? 3 : -1
      if (side < 0) continue
      expect(uv.getX(i)).toBeGreaterThanOrEqual(side / 4 - 1e-6)
      expect(uv.getX(i)).toBeLessThanOrEqual((side + 1) / 4 + 1e-6)
    }
  })
  it('has no ink outline drawn round it', () => {
    new StickMesh(stickLook(0), 5, 0).shaft.traverse((o) => {
      if (o instanceof THREE.Mesh) expect((o.material as THREE.Material).side).not.toBe(THREE.BackSide)
    })
  })
})
