import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BONE_NAMES } from './athlete'
import { WEB, withWeb } from './goalieWeb'
import type { AthleteTemplate } from './gltfAthlete'

const gear = (group: string): AthleteTemplate => ({
  position: new THREE.BufferAttribute(new Float32Array(9), 3), normal: new THREE.BufferAttribute(new Float32Array(9), 3), uvLocal: new Float32Array(6),
  skinIndex: new THREE.BufferAttribute(new Uint16Array(12), 4), skinWeight: new THREE.BufferAttribute(new Float32Array(12).fill(0.25), 4),
  groups: [{ group, start: 0, count: 3 }], triangles: 1,
}) as unknown as AthleteTemplate

describe('the web of the catching glove', () => {
  it('is added to his gear, hung on the glove hand, seen from both sides', () => {
    const was = gear('gear'), now = withWeb(was), more = now.position.count - 3
    expect(more).toBe(WEB.length * 10 * 2 * 3)
    expect(now.groups![0]!.count).toBe(3 + more)
    expect(now.triangles).toBe(1 + more / 3)
    expect(now.skinIndex.getX(3)).toBe(BONE_NAMES.indexOf('hand_L'))
    expect(now.skinWeight.getX(3)).toBe(1)
    expect(was.position.count).toBe(3)
  })
  it('leaves a man without such gear as he is', () => { const was = gear('skin'); expect(withWeb(was)).toBe(was) })
})
