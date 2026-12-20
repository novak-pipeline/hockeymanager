import { expect, it } from 'vitest'
import { Bone, BufferGeometry, DoubleSide, Float32BufferAttribute, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three'
import type { AthleteRig } from './athlete'
import { renderFromHelmet } from './rigSections'
import { handShape } from './officialHands'

it('retains the twist seam only on the wearer and restores shared kit after a failed draw', () => {
  const geo = new BufferGeometry()
  const names = ['chest','uptwist_L','upperarm_L','forearm_L']
  const bones = names.map(name => Object.assign(new Bone(),{name}))
  geo.setAttribute('skinIndex',new Float32BufferAttribute([0,1,2,3].flatMap(i=>[i,0,0,0]),4))
  geo.setAttribute('skinWeight',new Float32BufferAttribute([1,.65,1,1].flatMap(w=>[w,1-w,0,0]),4))
  geo.setIndex([0,0,0,0,1,2,1,2,3])
  const kit = [new MeshStandardMaterial()]
  const mesh = new SkinnedMesh(geo,kit)
  mesh.bind(new Skeleton(bones))
  const other = new SkinnedMesh(geo,kit)
  expect(()=>renderFromHelmet({mesh} as unknown as AthleteRig,()=>{
    expect(mesh.geometry.index?.count).toBe(6)
    expect(mesh.geometry.getAttribute('armWeight').getX(1)).toBeCloseTo(.65)
    expect(mesh.material[0]!.side).toBe(DoubleSide)
    expect(other.material[0]!.side).not.toBe(DoubleSide)
    expect(other.geometry.getAttribute('armWeight')).toBeUndefined()
    throw new Error('interrupted draw')
  })).toThrow('interrupted draw')
  expect(mesh.material).toBe(kit)
  expect(mesh.geometry).toBe(geo)
})

it('reuses a continuous wrist mesh for each signal with a longer pointing finger than fist',()=>{
  for (const pose of ['open','fist','point','puck'] as const) {
    const shape=handShape(pose)
    expect(handShape(pose)).toBe(shape)
    shape.computeBoundingBox()
    expect(shape.boundingBox!.max.y).toBeGreaterThan(.2)
    expect(shape.boundingBox!.min.y).toBeLessThan(-.37)
    expect(shape.getAttribute('color').count).toBe(shape.getAttribute('position').count)
  }
  expect(handShape('point').boundingBox!.min.y).toBeLessThan(handShape('fist').boundingBox!.min.y-.1)
})
