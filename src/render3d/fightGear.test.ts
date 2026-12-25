import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig, BONE_NAMES } from './athlete'
import { bareFists, lyingGlove } from './fightGear'
import { quietBones } from './lessWork'
import type { AthleteTemplate } from './gltfAthlete'

// A left arm in bind pose, straight out along +x: gauntlet, knuckles, fingers; palm down, thumb ahead.
const names = ['LeftLowerArm', 'LeftHand', 'LeftIndexProximal', 'LeftLittleProximal', 'LeftMiddleDistal', 'Head']
const at: Array<[number, number, number, number]> = []
const tri = (bone: number, x: number, y: number, z: number): void => { for (const [a, b] of [[0, 0], [0.1, 0], [0, 0.1]] as const) at.push([bone, x + a, y, z + b]) }
for (let i = 0; i < 4; i++) { tri(0, i * 0.05, 5, 0); tri(1, 0.4, 5.1, 0); tri(2, 0.6, 5, 0.2); tri(3, 0.6, 5, -0.2); tri(4, 0.9, 4.9, 0); tri(5, -1, 6, 0) }
const n = at.length
const t = {
  position: new THREE.BufferAttribute(new Float32Array(at.flatMap(([, x, y, z]) => [x, y, z])), 3),
  normal: new THREE.BufferAttribute(new Float32Array(at.flatMap(() => [0, 1, 0])), 3),
  skinIndex: new THREE.BufferAttribute(new Uint16Array(at.flatMap(([b]) => [BONE_NAMES.length + b, 0, 0, 0])), 4),
  skinWeight: new THREE.BufferAttribute(new Float32Array(at.flatMap(() => [1, 0, 0, 0])), 4),
  uvLocal: new Float32Array(n * 2), groups: [{ group: 'gear', start: 0, count: n }], follow: { names },
} as unknown as AthleteTemplate

describe('gear in a fight', () => {
  it('his own glove lies on the ice: only that hand, long way along, back of the hand up', () => {
    const g = lyingGlove(t, 'L')!
    g.computeBoundingBox()
    const s = g.boundingBox!.getSize(new THREE.Vector3())
    expect(g.getAttribute('position').count).toBe(n * 5 / 6)
    expect(g.boundingBox!.min.y).toBeCloseTo(0, 6)
    expect(s.z).toBeGreaterThan(s.x)
    expect(g.getAttribute('normal').getY(0)).toBeGreaterThan(0.9)
    expect(lyingGlove(t, 'R')).toBeNull()
    expect(lyingGlove(t, 'L')).toBe(g)
  })

  it('fists on and off leave him exactly as he was, however often it is asked', () => {
    const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial()), gloved = rig.mesh.geometry
    quietBones(rig.root)
    bareFists(rig, false)
    expect(rig.mesh.geometry).toBe(gloved)
    for (let i = 0; i < 2; i++) {
      bareFists(rig, true); bareFists(rig, true)
      const fists = rig.bones.hand_R.children.filter((c) => c.name.startsWith('bare-fist'))
      expect(rig.mesh.geometry).not.toBe(gloved)
      expect(fists).toHaveLength(1)
      expect(fists[0]!.visible).toBe(true)
      // (the passes skip a bone that carried nothing: lessWork.ts quietBones)
      expect(rig.bones.hand_R.visible).toBe(true)
      bareFists(rig, false)
      expect(rig.mesh.geometry).toBe(gloved)
      expect(fists[0]!.visible).toBe(false)
    }
  })
})
