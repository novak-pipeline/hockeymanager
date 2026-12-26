import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig, BONE_NAMES } from './athlete'
import { CUFF, bareFists, forearmsOn, lyingGlove } from './fightGear'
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

  it('his cuff is not a goalie\'s (sleeves.ts goalieHere: 0.5 to 0.9) nor an official\'s', () => { expect(CUFF).toBeLessThan(0.5) })

  it('a forearm runs from inside each fist up the sleeve, faces outward, and leaves the hand for the arm', () => {
    const bones = ['Hand', 'LowerArm', 'LowerArm_twist_01', 'IndexProximal', 'LittleProximal'], spot = [[2.3, 5, 0], [1.55, 5, 0], [1.9, 5, 0], [2.7, 5, 0.1], [2.7, 5, -0.1]]
    const names = ['Left', 'Right'].flatMap((s) => bones.map((b) => s + b)), joints = [1, -1].flatMap((s) => spot.map(([x, y, z]) => [s * x!, y!, z!] as [number, number, number]))
    const g = forearmsOn({ names, joints })!, P = g.getAttribute('position'), N = g.getAttribute('normal'), W = g.getAttribute('skinWeight'), I = g.getIndex()!, half = P.count / 2
    const v = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(a, k)
    for (let k = 0; k < half; k++) {
      const x = P.getX(k)
      expect(P.getX(half + k)).toBeCloseTo(-x, 5)
      expect(W.getX(k) + W.getY(k)).toBeCloseTo(1, 5)
      if (x > 2.35) expect(W.getX(k)).toBe(1)
      if (x < 2.05) expect(W.getX(k)).toBe(0)
    }
    for (let k = 0; k < I.count; k += 3) { const [a, b, c] = [0, 1, 2].map((j) => I.getX(k + j)) as [number, number, number], p = v(P, a); expect(v(P, b).sub(p).cross(v(P, c).sub(p)).dot(v(N, a))).toBeGreaterThan(0) }
    expect(forearmsOn({ names: ['LeftHand'], joints: [[0, 0, 0]] })).toBeNull()
  })

  it('fists on and off leave him exactly as he was, however often it is asked', () => {
    const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial()), gloved = rig.mesh.geometry
    const bones = ['Hand', 'MiddleProximal', 'IndexProximal', 'LittleProximal'], spot = [[2.3, 5, 0], [2.7, 5, 0], [2.7, 5, 0.1], [2.7, 5, -0.1]]
    Object.assign(rig.mesh.skeleton, { follow: { names: ['Left', 'Right'].flatMap((s) => bones.map((b) => s + b)), joints: [1, -1].flatMap((s) => spot.map(([x, y, z]) => [s * x!, y, z])) } })
    bareFists(rig, false)
    expect(rig.mesh.geometry).toBe(gloved)
    for (let i = 0; i < 2; i++) {
      bareFists(rig, true); bareFists(rig, true)
      const fists = rig.mesh.children.filter((c) => c.name === 'bare-fists') as THREE.SkinnedMesh[]
      expect(rig.mesh.geometry).not.toBe(gloved)
      expect(fists).toHaveLength(1)
      expect(fists[0]!.visible).toBe(true)
      expect(fists[0]!.boundingSphere).not.toBeNull()
      expect(fists[0]!.skeleton).toBe(rig.mesh.skeleton)
      // one past each wrist, the same on both sides, and every face turned outward
      const P = fists[0]!.geometry.getAttribute('position'), N = fists[0]!.geometry.getAttribute('normal'), n = P.count / 2
      const v = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(a, k)
      const out = [0, 0]
      let left = Infinity, right = -Infinity
      for (let k = 0; k < n; k++) { left = Math.min(left, P.getX(k)); right = Math.max(right, P.getX(n + k)) }
      for (let k = 0; k < 2 * n; k += 3) { const a = v(P, k); if (v(P, k + 1).sub(a).cross(v(P, k + 2).sub(a)).dot(v(N, k)) > 0) out[k < n ? 0 : 1]! += 1 }
      expect(left).toBeGreaterThan(2.3)
      expect(right).toBeCloseTo(-left, 5)
      for (const o of out) expect(o / (n / 3)).toBeGreaterThan(0.95)
      bareFists(rig, false)
      expect(rig.mesh.geometry).toBe(gloved)
      expect(fists[0]!.visible).toBe(false)
    }
  })
})
