import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { skaterPose } from './pose'
import { GETUP, getupPose, type GetupKind } from './getupPose'
import { keyDown, stickInGlove } from './swingRig'

const kinds: GetupKind[] = ['front', 'back']
const us = Array.from({ length: Math.round(GETUP.len * 120) }, (_, i) => i / 120)
const rigAt = (handed: 0 | 1): AthleteRig => {
  const rig = new AthleteRig(false, handed, new THREE.MeshStandardMaterial())
  rig.apply(0, 0, 0, skaterPose(0, 0.3, 0), { mode: 'carry' })
  return rig
}

describe('getting up', () => {
  it('starts flat on the ice, goes through one knee and one skate, ends standing with the stick in both hands', () => {
    for (const k of kinds) {
      expect(getupPose(k, 0)!.hip[1]).toBeLessThan(0.6)
      const knee = getupPose(k, 0.8)!
      expect(knee.back[1]).toBeLessThan(0.6) // that shin is on the ice
      expect(knee.front[1]).toBeGreaterThan(0.7) // that skate stands on it
      expect(knee.front[2]! - knee.back[2]!).toBeGreaterThan(1.5)
      expect(getupPose(k, GETUP.len - 0.01)!.hip[1]).toBeGreaterThan(2.6)
      expect(getupPose(k, 0)!.both).toBe(0)
      expect(getupPose(k, 1.04)!.both).toBe(1)
      expect(getupPose(k, GETUP.len)).toBeNull()
    }
    expect(getupPose('front', 0)!.pelvis[0]).toBeGreaterThan(1)
    expect(getupPose('back', 0)!.pelvis[0]).toBeLessThan(-1)
  })
  it('moves smoothly, his hips never dropping back', () => {
    for (const k of kinds) for (let i = 1; i < us.length; i++) {
      const a = getupPose(k, us[i - 1]!)!, b = getupPose(k, us[i]!)!
      expect(b.hip[1]! - a.hip[1]!).toBeGreaterThan(-0.005)
      for (const c of ['hip', 'pelvis', 'trunk', 'grip', 'prop'] as const) b[c].forEach((v, j) => expect(Math.abs(v - a[c][j]!)).toBeLessThan(0.12))
    }
  })
  it('on the rig, either hand: nothing under the ice, the stick through the top glove all the way', () => {
    for (const handed of [0, 1] as const) for (const k of kinds) for (const u of us.filter((_, i) => i % 6 === 0)) {
      const rig = rigAt(handed)
      const p = getupPose(k, u)!
      keyDown(rig, p, 1)
      for (const n of ['foot_L', 'foot_R', 'shin_L', 'shin_R', 'hand_L', 'hand_R', 'hips', 'head', 'stick'] as const) expect(rig.bones[n].getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(0)
      if (!rig.stick) continue
      const h = rig.mirrorW > 0.5 ? 'L' : 'R'
      const palm = rig.bones[`hand_${h}`].localToWorld(rig.gripPalm[h].clone())
      const e = rig.bones.stick.matrixWorld.elements
      const up = new THREE.Vector3(e[4], e[5], e[6]).normalize()
      const d = palm.sub(new THREE.Vector3(e[12], e[13], e[14]))
      expect(d.addScaledVector(up, -d.dot(up)).length()).toBeLessThan(0.05)
    }
  })
  it('a man lying on the ice has his blade down by it', () => {
    const rig = rigAt(0)
    keyDown(rig, getupPose('front', 0)!, 1)
    rig.bones.stick.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI) // standing on its knob
    rig.root.updateMatrixWorld(true)
    stickInGlove(rig, rig.mirrorW > 0.5 ? 'L' : 'R')
    expect(rig.bones.stick.getWorldPosition(new THREE.Vector3()).y).toBeLessThan(0.7)
  })
})
