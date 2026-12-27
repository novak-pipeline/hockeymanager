import * as THREE from 'three'
import { expect, it } from 'vitest'
import type { AthleteRig } from './athlete'
import { dropShadow, holdEvery, OneShadow, Parked, quietBones, wakeBone } from './lessWork'

it('skips bones that carry nothing, and only those', () => {
  const [hips, chest, head, leg, foot] = Array.from({ length: 5 }, () => new THREE.Bone()) as [THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone]
  hips.add(chest.add(head.add(new THREE.Mesh())), leg.add(foot))
  const root = new THREE.Group().add(hips)
  quietBones(root)
  expect([root, hips, chest, head, leg, foot].map((o) => o.visible)).toEqual([true, true, true, true, false, false])
  wakeBone(foot)
  expect([leg.visible, foot.visible]).toEqual([true, true])
})

it('draws a shadow in one material and gives the others back', () => {
  const mats = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()], man = new THREE.Mesh(new THREE.BufferGeometry(), mats), plain = new THREE.Mesh(new THREE.BufferGeometry(), mats)
  man.castShadow = plain.castShadow = true
  man.geometry.userData.levels = []
  let during: unknown[] = []
  const shadows = { render: (() => { during = [man.material, plain.material] }) as THREE.WebGLShadowMap['render'] }
  new OneShadow(shadows, () => [man, plain])
  shadows.render([], new THREE.Scene(), new THREE.PerspectiveCamera())
  expect(during).toEqual([mats[0], mats])
  expect(man.material).toBe(mats)
})

it('weighs a hold less often the less of it is seen', () => {
  expect([holdEvery(false, 1), holdEvery(true, 1), holdEvery(false, 1 / 3), holdEvery(true, 1 / 3)]).toEqual([1, 4, 3, 4])
})

it('parks the men the camera does not see, and brings them back as they were', () => {
  const man = (x: number, blade = true) => ({ visible: true, root: new THREE.Group().translateX(x), mesh: new THREE.Mesh(), stick: { blade: Object.assign(new THREE.Mesh(), { visible: blade }) }, visorMesh: null }) as unknown as AthleteRig
  const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 500), here = man(0), off = man(80), bare = man(-80, false), p = new Parked()
  cam.position.set(0, 6, 40)
  p.sort(cam, [here, off, bare])
  expect([here, off, bare].map((r) => [p.has(r), r.mesh.visible, r.stick!.blade.visible])).toEqual([[false, true, true], [true, false, false], [true, false, false]])
  // (just out of the picture he still counts: his shadow and his image in the ice reach in)
  off.root.position.x = 34
  bare.root.position.x = 0
  p.sort(cam, [here, off, bare])
  expect([here, off, bare].map((r) => [p.has(r), r.mesh.visible, r.stick!.blade.visible])).toEqual([[false, true, true], [false, true, true], [false, true, false]])
})

it('takes a shadow away in a running game without changing how many lamps cast one', () => {
  // (three builds every lit program again when that number changes: the picture stood still for up to 16.7 s)
  const lamp = (): THREE.SpotLight => { const l = new THREE.SpotLight(); l.castShadow = true; return l }
  const game = lamp(), before = lamp()
  dropShadow(game, true)
  expect([game.castShadow, game.shadow.autoUpdate, game.shadow.intensity]).toEqual([true, false, 0])
  dropShadow(before, false)
  expect(before.castShadow).toBe(false)
})
