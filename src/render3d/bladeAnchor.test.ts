import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { AthleteRig, bladeAnchor } from './athlete'

// A carried puck sits on the DRAWN blade. Goalies: the anchor is measured from
// the stick geometry (its lowest verts), in the frame of the bone that skins
// them. Skaters: the drawn stick (stickMesh.ts) on the stick bone.
describe('bladeAnchor', () => {
  const goalie = new AthleteRig(true, 0, new THREE.MeshStandardMaterial())
  const skater = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())

  it('finds the blade on a goalie rig, at the stick\'s low end', () => {
    expect(goalie.blade).not.toBeNull()
    const w = goalie.bladeWorld()!
    const P = goalie.mesh.geometry.getAttribute('position')
    let minY = Infinity
    for (let i = 0; i < P.count; i++) minY = Math.min(minY, P.getY(i))
    expect(w.y).toBeLessThan(minY + 0.35)
    expect(Number.isFinite(w.x) && Number.isFinite(w.z)).toBe(true)
  })

  it('a skater\'s blade follows the stick bone when the stick moves', () => {
    const before = skater.bladeWorld()!.clone()
    skater.bones.stick.position.x += 1.5
    skater.root.updateMatrixWorld(true)
    const after = skater.bladeWorld()!
    expect(after.x - before.x).toBeCloseTo(1.5, 5)
    skater.bones.stick.position.x -= 1.5
    skater.root.updateMatrixWorld(true)
  })

  it('is cached per geometry', () => {
    const a = bladeAnchor(goalie.mesh)!
    const b = bladeAnchor(goalie.mesh)!
    expect(a.local).toBe(b.local)
  })
})
