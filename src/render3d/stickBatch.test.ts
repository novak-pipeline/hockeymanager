import * as THREE from 'three'
import { expect, it } from 'vitest'
import { StickBatch } from './stickBatch'
import { StickMesh, stickLook } from './stickMesh'

it('every shaft of forty men is drawn in a few draws, where its man holds it, and not while he is hidden', () => {
  const men = Array.from({ length: 40 }, (_, i) => {
    const root = new THREE.Group(), s = new StickMesh(stickLook(i % 6), 5, 0)
    root.position.set(i, 2, 3)
    root.add(s.shaft, s.blade)
    return { root, s }
  })
  men[7]!.root.visible = false
  const b = new StickBatch(men.map((m) => m.s))
  for (const m of men) m.root.updateMatrixWorld(true)
  b.sync()
  const drawn = b.group.children as THREE.InstancedMesh[]
  expect(drawn.length).toBeLessThan(20)
  expect(drawn.reduce((n, d) => n + d.count, 0)).toBe(39 * 3)
  const m = new THREE.Matrix4(), xs = new Set<number>()
  for (const d of drawn) for (let i = 0; i < d.count; i++) { d.getMatrixAt(i, m); xs.add(Math.round(m.elements[12]!)) }
  expect(xs.has(7)).toBe(false)
  expect(xs.size).toBe(39)
  const cam = new THREE.PerspectiveCamera()
  for (const { s } of men) for (const o of s.shaft.children) { expect(o.visible).toBe(true); expect(o.layers.test(cam.layers)).toBe(false) }
})
