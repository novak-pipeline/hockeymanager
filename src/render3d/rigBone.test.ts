import * as THREE from 'three'
import { expect, it } from 'vitest'
import { RigBone } from './rigBone'

it('gives the very matrices three.js gives, whatever moves and whoever asks', () => {
  let seed = 7
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  const build = (make: () => THREE.Bone): THREE.Object3D[] => {
    const all: THREE.Object3D[] = [new THREE.Group()]
    for (let i = 1; i < 14; i++) { const o = i === 13 ? new THREE.Mesh() : make(); all[i < 3 ? i - 1 : (i * 5) % (i - 1) + 1]!.add(o); all.push(o) }
    return all
  }
  const ours = build(() => new RigBone()), theirs = build(() => new THREE.Bone())
  for (let n = 0; n < 3000; n++) {
    const i = Math.floor(rnd() * ours.length), what = rnd(), v = [rnd(), rnd(), rnd()] as const, up = rnd() < 0.5, down = rnd() < 0.5
    for (const set of [ours, theirs]) {
      const o = set[i]!
      if (what < 0.2) o.position.set(...v)
      else if (what < 0.3) o.rotation.set(...v)
      else if (what < 0.33) o.rotation.y += v[0]
      else if (what < 0.35) o.rotation.order = v[0] < 0.5 ? 'ZXY' : 'XYZ'
      else if (what < 0.4) o.quaternion.set(v[0], v[1], v[2], 1).normalize()
      else if (what < 0.45) o.quaternion.slerp(set[0]!.quaternion, v[0])
      else if (what < 0.5) o.scale.setScalar(0.5 + v[0])
      else if (what < 0.53 && i > 6) set[1 + Math.floor(v[0] * 5)]!.add(o)
      else if (what < 0.56) o.matrixAutoUpdate = !o.matrixAutoUpdate
      else if (what < 0.75) o.updateMatrixWorld(true)
      else o.updateWorldMatrix(up, down)
    }
    if (what >= 0.56) ours.forEach((o, k) => expect(o.matrixWorld.elements, `step ${n}, bone ${k}`).toEqual(theirs[k]!.matrixWorld.elements))
    if (up) ours.forEach((o, k) => {
      const t = theirs[k]!
      expect(o.quaternion.toArray(), `step ${n}, bone ${k}`).toEqual(t.quaternion.toArray())
      if (down) expect(o.rotation.clone().toArray(), `step ${n}, bone ${k}`).toEqual(t.rotation.toArray())
      expect(o.getWorldQuaternion(new THREE.Quaternion()).toArray(), `step ${n}, bone ${k}`).toEqual(t.getWorldQuaternion(new THREE.Quaternion()).toArray())
    })
  }
})
