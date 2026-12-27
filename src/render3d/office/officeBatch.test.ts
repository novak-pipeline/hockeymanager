import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { FLAT_LAYER, batchStill, unbatch } from './officeBatch'

const brass = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: 0xc09030, metalness: 1, roughness: 0.3 })
const box = (m: THREE.Material, x: number): THREE.Mesh => { const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); b.position.x = x; return b }

describe('still things drawn together', () => {
  it('merges copies of one material where they stand, and leaves glass and odd ones out', () => {
    const root = new THREE.Group(); root.position.y = 2
    const a = box(brass(), 0), b = box(brass(), 5)
    const glass = box(new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 }), 9)
    const other = box(new THREE.MeshStandardMaterial({ color: 0x224466 }), 12)
    const hidden = box(brass(), 40); hidden.visible = false
    root.add(a, b, glass, other, hidden)
    const out = new THREE.Group()
    expect(batchStill([root], out)).toBe(1)
    expect(out.children).toHaveLength(1)
    const bb = new THREE.Box3().setFromObject(out)
    expect([bb.min.x, bb.max.x, bb.min.y, bb.max.y]).toEqual([-0.5, 5.5, 1.5, 2.5])
    const cam = new THREE.PerspectiveCamera(); cam.layers.enable(FLAT_LAYER) // as the office's own camera
    expect([a, b, glass, other].map((m) => m.layers.test(cam.layers))).toEqual([false, false, true, true])
    // the contact-shadow camera has no use for the glass
    expect(glass.layers.test(new THREE.PerspectiveCamera().layers)).toBe(false)
  })

  it('a ray still finds the thing itself, and undoing it puts everything back', () => {
    const root = new THREE.Group(), out = new THREE.Group()
    const a = box(brass(), 0), b = box(brass(), 5)
    root.add(a, b)
    batchStill([root], out)
    const ray = new THREE.Raycaster(new THREE.Vector3(5, 0, 10), new THREE.Vector3(0, 0, -1)); ray.layers.enable(1)
    expect(ray.intersectObjects([root], true)[0]?.object).toBe(b)
    unbatch([root], out)
    expect(out.children).toHaveLength(0)
    expect(a.layers.mask).toBe(1)
  })
})
