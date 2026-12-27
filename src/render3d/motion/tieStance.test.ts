import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from '../athlete'
import { skatesOnIce, TieStance, unsm } from './tieStance'

const rigAt = (): AthleteRig => { const r = new AthleteRig(false, 3, new THREE.MeshBasicMaterial()); r.root.updateMatrixWorld(true); return r }
const ankle = (r: AthleteRig, h: 'L' | 'R'): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(r.bones[`foot_${h}`].matrixWorld)

describe('a man tied up stands on his skates', () => {
  it('shoved about a little, his skates stay where they are', () => {
    const r = rigAt(), t = new TieStance(), hip = r.bones.hips.position.y - 0.25
    const legs = (['L', 'R'] as const).flatMap((h) => [r.bones[`thigh_${h}`], r.bones[`shin_${h}`], r.bones[`foot_${h}`]]).map((b) => [b, b.quaternion.clone()] as const)
    let most = 0
    let was: THREE.Vector3 | null = null
    for (let i = 0; i < 90; i++) {
      // each frame the pose is written afresh and the body leans on its shove; the legs would go with it
      for (const [b, q] of legs) b.quaternion.copy(q)
      r.bones.hips.position.set(0.2 * Math.sin(i / 9), hip, 0)
      r.root.updateMatrixWorld(true)
      t.step(r, 'a', 1 / 60, true, 1)
      const at = ankle(r, 'L')
      if (was && i > 2) most = Math.max(most, Math.hypot(at.x - was.x, at.z - was.z) * 60)
      was = at
    }
    expect(most).toBeLessThan(0.3)
  })
  it('moved well off them he steps after himself, one skate at a time', () => {
    const r = rigAt(), t = new TieStance()
    const legs = (['L', 'R'] as const).flatMap((h) => [r.bones[`thigh_${h}`], r.bones[`shin_${h}`], r.bones[`foot_${h}`]]).map((b) => [b, b.quaternion.clone()] as const)
    r.bones.hips.position.y -= 0.3
    let both = 0
    for (let i = 0; i < 240; i++) {
      for (const [b, q] of legs) b.quaternion.copy(q)
      r.root.position.x = Math.min(1.6, i / 75)
      r.root.updateMatrixWorld(true)
      t.step(r, 'a', 1 / 60, true, 1)
      const f = t.standing(r)!
      if (f.L.lift > 0.05 && f.R.lift > 0.05) both++
    }
    expect(both).toBe(0)
    expect(Math.abs(ankle(r, 'L').x + ankle(r, 'R').x - 2 * r.root.position.x)).toBeLessThan(1.05)
  })
  it('a rise and its inverse', () => { for (const y of [0, 0.2, 0.5, 0.9, 1]) { const x = unsm(y); expect(x * x * (3 - 2 * x)).toBeCloseTo(y, 6) } })
})

describe('a man put somewhere else', () => {
  it('has no spots left from where he stood before (a seek, a replay)', () => {
    const r = rigAt(), t = new TieStance()
    for (let i = 0; i < 3; i++) t.step(r, 'a', 1 / 60, true, 1)
    expect(t.standing(r)).not.toBeNull()
    r.root.position.x += 100
    expect(t.standing(r)).toBeNull()
  })
})

describe('a man who is down', () => {
  const low = (r: AthleteRig, h: 'L' | 'R'): number => Math.min(...[-0.3, 0.55].map((z) => new THREE.Vector3(0, -r.dims.skate, z).applyMatrix4(r.bones[`foot_${h}`].matrixWorld).y))
  it('has his skates on the ice, not in it, his hips where they were', () => {
    const r = rigAt()
    r.bones.hips.position.y -= 0.6
    const hip = r.bones.hips.position.clone()
    expect(skatesOnIce(r)).toBeGreaterThan(0.4)
    r.root.updateMatrixWorld(true)
    for (const h of ['L', 'R'] as const) expect(low(r, h)).toBeGreaterThan(-0.01)
    expect(r.bones.hips.position.distanceTo(hip)).toBe(0)
    expect(skatesOnIce(r)).toBeLessThan(0.01)
  })
  it('is left alone when they are over it', () => {
    const r = rigAt()
    r.bones.hips.position.y += 0.5
    const was = r.bones.thigh_L.quaternion.clone()
    expect(skatesOnIce(r)).toBe(0)
    expect(r.bones.thigh_L.quaternion.angleTo(was)).toBe(0)
  })
})
