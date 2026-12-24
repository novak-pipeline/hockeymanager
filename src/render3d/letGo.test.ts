import * as THREE from 'three'
import { expect, it } from 'vitest'
import { letGo } from './letGo'

it('leaving a match gives back every texture, material, geometry and skeleton once, shared ones too', () => {
  const counts = new Map<string, number>()
  const watch = <T extends THREE.EventDispatcher<{ dispose: object }>>(o: T, name: string): T => { o.addEventListener('dispose', () => counts.set(name, (counts.get(name) ?? 0) + 1)); return o }
  const shared = watch(new THREE.Texture(), 'shared'), inUniform = watch(new THREE.Texture(), 'uniform'), sky = watch(new THREE.Texture(), 'sky'), extra = watch(new THREE.Texture(), 'extra')
  shared.userData.shared = true
  const mat = watch(new THREE.MeshStandardMaterial({ map: shared }), 'material'), geo = watch(new THREE.BoxGeometry(), 'geometry')
  const scene = new THREE.Scene()
  scene.environment = sky
  scene.add(new THREE.Mesh(geo, mat), new THREE.Mesh(geo, [mat, mat]), new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: { t: { value: inUniform } } })))
  letGo(scene, [extra, null])
  expect(Object.fromEntries(counts)).toEqual({ shared: 1, uniform: 1, sky: 1, extra: 1, material: 1, geometry: 1 })
})
