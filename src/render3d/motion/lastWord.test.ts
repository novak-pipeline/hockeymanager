import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from '../athlete'
import { keepHold, LastWord } from './lastWord'

/** How far each palm is off the shaft's line (ft). */
const off = (r: AthleteRig, h: 'L' | 'R'): number => {
  r.root.updateMatrixWorld(true)
  const B = r.bones, heel = new THREE.Vector3().setFromMatrixPosition(B.stick.matrixWorld)
  const dir = new THREE.Vector3(0, 1, 0).transformDirection(B.stick.matrixWorld)
  const p = B[`hand_${h}`].localToWorld(r.palm(h)).sub(heel)
  return p.addScaledVector(dir, -p.dot(dir)).length()
}
/** A man with both gloves on a stick in front of him. */
const holding = (): AthleteRig => {
  const r = new AthleteRig(false, 3, new THREE.MeshBasicMaterial()), B = r.bones, L = r.dims.stickLen
  r.root.updateMatrixWorld(true)
  r.reachHand('R', new THREE.Vector3(-0.5, 3.3, 1.2))
  r.reachHand('L', new THREE.Vector3(0.5, 2.7, 1.7))
  const top = B.hand_R.localToWorld(r.palm('R')), dir = top.clone().sub(B.hand_L.localToWorld(r.palm('L'))).normalize()
  B.stick.position.copy(top).addScaledVector(dir, -(L - 0.2))
  B.stick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
  return r
}

describe('a stick turned out of his hands, off the boards', () => {
  /** Turned `a` about the top glove, a little more each frame; the hold noted before each turn or not. */
  const turned = (a: number, keep: boolean): AthleteRig => {
    const r = holding(), word = new LastWord(), rest = new Map(Object.entries(r.bones).map(([n, b]) => [n, { p: b.position.clone(), q: b.quaternion.clone() }]))
    for (let i = 0; i < 60; i++) {
      for (const [n, b] of Object.entries(r.bones)) { b.position.copy(rest.get(n)!.p); b.quaternion.copy(rest.get(n)!.q) }
      r.root.updateMatrixWorld(true)
      const kept = keepHold(r), s = r.bones.stick
      expect(Object.keys(kept.on).sort()).toEqual(['L', 'R'])
      const pivot = r.bones.hand_R.localToWorld(r.palm('R')), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a * Math.min(1, i / 30))
      s.position.sub(pivot).applyQuaternion(q).add(pivot)
      s.quaternion.premultiply(q)
      kept.q.copy(s.quaternion)
      r.root.updateMatrixWorld(true)
      word.step(r, 'a', 1 / 60, 0, false, null, keep ? kept : null)
    }
    return r
  }
  it('leaves neither glove behind, though his arm is too short for where it went', () => {
    for (const a of [-0.6, -0.4, 0.5]) for (const h of ['L', 'R'] as const) expect(off(turned(a, true), h), `${a} ${h}`).toBeLessThan(0.12)
    // (turned right across him the hold comes in only so far, or his top forearm goes through his chest: most of the way, not all)
    expect(off(turned(-0.9, true), 'L')).toBeLessThan(0.5 * off(turned(-0.9, false), 'L'))
    // (what was seen: the low glove in the air beside the shaft)
    expect(Math.max(off(turned(-0.9, false), 'L'), off(turned(0.5, false), 'L'))).toBeGreaterThan(0.3)
  })
  it('a hand that had let go is not put back on it', () => {
    const r = holding()
    r.reachHand('L', new THREE.Vector3(1.6, 3, 0.2))
    expect(keepHold(r).on.L).toBeUndefined()
    expect(keepHold(r).on.R).toBeDefined()
  })
})

describe('a shaft that rolls over in one picture, where one clip takes over from another', () => {
  it('does not throw the gloves round with it: the palms stay at the shaft, and are round it a moment later', () => {
    const r = holding(), word = new LastWord(), rest = new Map(Object.entries(r.bones).map(([n, b]) => [n, { p: b.position.clone(), q: b.quaternion.clone() }]))
    const was = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }
    let gap = 0, turn = 0, left = 0
    for (let i = 0; i < 90; i++) {
      for (const [n, b] of Object.entries(r.bones)) { b.position.copy(rest.get(n)!.p); b.quaternion.copy(rest.get(n)!.q) }
      // (the hands too: the clip has them round the shaft with it)
      if (i >= 30) {
        r.root.updateMatrixWorld(true)
        const s = r.bones.stick, axis = new THREE.Vector3(0, 1, 0).applyQuaternion(s.quaternion), roll = new THREE.Quaternion().setFromAxisAngle(axis, 1.9)
        const on = (['L', 'R'] as const).map((h) => {
          const b = r.bones[`hand_${h}`], q = b.getWorldQuaternion(new THREE.Quaternion()).premultiply(roll), at = b.localToWorld(r.palm(h))
          return { h, q, wrist: at.sub(r.palm(h).applyQuaternion(q)) }
        })
        s.quaternion.premultiply(roll)
        for (const { h, q, wrist } of on) {
          r.reachHand(h, wrist)
          const b = r.bones[`hand_${h}`]
          b.quaternion.copy(b.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q))
        }
      }
      r.root.updateMatrixWorld(true)
      word.step(r, 'a', 1 / 60, 0)
      for (const h of ['L', 'R'] as const) {
        const q = r.bones[`hand_${h}`].getWorldQuaternion(new THREE.Quaternion())
        if (i >= 30) { gap = Math.max(gap, off(r, h)); turn = Math.max(turn, q.angleTo(was[h])) }
        if (i === 89) left = Math.max(left, off(r, h))
        was[h].copy(q)
      }
    }
    expect(gap).toBeLessThan(0.25)
    expect(turn).toBeLessThan(0.6)
    expect(left).toBeLessThan(0.1)
  })
})
