import * as THREE from 'three'
import { expect, it } from 'vitest'
import { RigBody, RigBone, RigRoot, whilePosing } from './rigBone'

it('gives the very matrices three.js gives, whatever moves and whoever asks', () => {
  let seed = 7
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  const build = (make: () => THREE.Bone, all: THREE.Object3D[]): THREE.Object3D[] => {
    all[0]!.add(all[1]!)
    for (let i = 2; i < 14; i++) { const o = i === 13 ? new THREE.Mesh() : make(); all[i < 3 ? i - 1 : (i * 5) % (i - 1) + 1]!.add(o); all.push(o) }
    return all
  }
  const ours = build(() => new RigBone(), [new RigRoot(), new RigBody()]), theirs = build(() => new THREE.Bone(), [new THREE.Group(), new THREE.SkinnedMesh()])
  for (let n = 0; n < 3000; n++) {
    const i = Math.floor(rnd() * ours.length), what = rnd(), v = [rnd(), rnd(), rnd()] as const, up = rnd() < 0.5, down = rnd() < 0.5
    for (const set of [ours, theirs]) {
      const o = set[i]!
      if (what < 0.2) o.position.set(...v)
      else if (what < 0.3) o.rotation.set(...v)
      else if (what < 0.33) o.rotation.y = v[1]
      else if (what < 0.35) o.rotation.order = v[0] < 0.5 ? 'ZXY' : 'YXZ'
      else if (what < 0.38) o.rotation.x += v[0]
      else if (what < 0.41) o.quaternion.slerp(new THREE.Quaternion(...v, 0.5).normalize(), 0.3)
      else if (what < 0.43) o.quaternion.copy(set[1]!.quaternion)
      else if (what < 0.45) o.rotation.copy(set[2]!.rotation)
      else if (what < 0.5) o.scale.setScalar(0.5 + v[0])
      else if (what < 0.53 && i > 6) set[1 + Math.floor(v[0] * 5)]!.add(o)
      else if (what < 0.56) o.matrixAutoUpdate = !o.matrixAutoUpdate
      else if (what < 0.75) o.updateMatrixWorld(true)
      else o.updateWorldMatrix(up, down)
    }
    if (n % 7 === 0) expect([ours[i]!.rotation.toArray(), ours[i]!.quaternion.toArray()]).toEqual([theirs[i]!.rotation.toArray(), theirs[i]!.quaternion.toArray()])
    if (what >= 0.56) ours.forEach((o, k) => expect(o.matrixWorld.elements, `step ${n}, bone ${k}`).toEqual(theirs[k]!.matrixWorld.elements))
    if (what >= 0.56) expect((ours[1] as THREE.SkinnedMesh).bindMatrixInverse.elements).toEqual((theirs[1] as THREE.SkinnedMesh).bindMatrixInverse.elements)
  }
})

it('leaves what hangs on a bone until he is posed', () => {
  const bone = new RigBone(), stick = new THREE.Mesh()
  bone.add(stick)
  bone.position.x = 2
  whilePosing(() => bone.updateMatrixWorld())
  expect([bone.matrixWorld.elements[12], stick.matrixWorld.elements[12]]).toEqual([2, 0])
  bone.updateMatrixWorld()
  expect(stick.matrixWorld.elements[12]).toBe(2)
})
