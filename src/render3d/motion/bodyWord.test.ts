import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from '../athlete'
import { bendOf, bent, BodyWord, inRange, LEG_WORD, soft, TRUNK_LIM } from './bodyWord'
import { SkatingCore } from './core'
import { noAsk } from './plugs'

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0)
const man = (): AthleteRig => new AthleteRig(false, 3, new THREE.MeshBasicMaterial())
/** Standing with his knees bent, both skates on the ice: the core has him, all but still. */
function stand(rig: AthleteRig, core = new SkatingCore()): SkatingCore {
  core.pose(rig, { id: 'p1', build: null, dt: 0, cut: true, vx: 0, vz: 0, posture: 1, look: 0, set: true, ask: noAsk(), trunk: 0, own: 1 })
  rig.root.updateMatrixWorld(true)
  return core
}
const world = (rig: AthleteRig, n: 'hips' | 'chest' | 'head' | 'foot_L' | 'foot_R' | 'shin_L'): THREE.Quaternion => rig.bones[n].getWorldQuaternion(new THREE.Quaternion())
const spot = (rig: AthleteRig, n: 'foot_L' | 'foot_R' | 'shin_L' | 'thigh_L'): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(rig.bones[n].matrixWorld)
const back = (rig: AthleteRig) => bendOf(world(rig, 'hips').invert().multiply(world(rig, 'chest')))

describe('a person\'s range', () => {
  it('leaves what is comfortable alone and never passes the end', () => {
    expect(soft(0.3, 0.5, 0.8)).toBe(0.3)
    let was = 0
    for (let x = 0; x < 6; x += 0.05) { const y = soft(x, 0.5, 0.8); expect(y).toBeGreaterThanOrEqual(was); expect(y).toBeLessThanOrEqual(0.8); expect(soft(-x, 0.5, 0.8)).toBeCloseTo(-y, 12); was = y }
  })
  it('takes a bend apart and puts it together again', () => {
    for (const b of [{ turn: 0.5, pitch: 0.7, side: -0.2 }, { turn: -1.1, pitch: -0.3, side: 0.4 }, { turn: 0, pitch: 0, side: 0 }]) {
      const c = bendOf(bent(b))
      expect(c.turn).toBeCloseTo(b.turn, 6); expect(c.pitch).toBeCloseTo(b.pitch, 6); expect(c.side).toBeCloseTo(b.side, 6)
    }
  })
  it('turn and fold share one range, and each gives by its part', () => {
    const one = inRange({ turn: 0.6, pitch: 0, side: 0 }, TRUNK_LIM), both = inRange({ turn: 0.6, pitch: 1.2, side: 0 }, TRUNK_LIM)
    expect(one.turn).toBeCloseTo(0.6, 6)
    expect(both.turn).toBeLessThan(0.55)
    expect(both.turn / both.pitch).toBeCloseTo(0.5, 6)
  })
})

describe('the body word', () => {
  it('a man in range passes through, skates and all', () => {
    const rig = man(); stand(rig)
    const chest = world(rig, 'chest'), foot = spot(rig, 'foot_L')
    new BodyWord().step(rig, 'p1', 1 / 60)
    expect(world(rig, 'chest').angleTo(chest)).toBeLessThan(0.03)
    expect(spot(rig, 'foot_L').distanceTo(foot)).toBeLessThan(0.02)
  })
  it('a chest turned right round comes back into range, the skates stay where they are', () => {
    const rig = man(); stand(rig)
    rig.bones.spine.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(Y, 1.6))
    rig.root.updateMatrixWorld(true)
    const feet = [spot(rig, 'foot_L'), spot(rig, 'foot_R')]
    const refused = new BodyWord().step(rig, 'p1', 1 / 60)
    expect(Math.abs(back(rig).turn)).toBeLessThanOrEqual(TRUNK_LIM.turn[1] + 1e-6)
    expect(Math.abs(refused.turn)).toBeGreaterThan(0.4)
    expect(spot(rig, 'foot_L').distanceTo(feet[0]!)).toBeLessThan(0.05)
    expect(spot(rig, 'foot_R').distanceTo(feet[1]!)).toBeLessThan(0.05)
  })
  it('a fold in the lowest joint alone is shared with the chest', () => {
    const rig = man(); stand(rig)
    rig.bones.spine.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(X, 0.7))
    rig.root.updateMatrixWorld(true)
    new BodyWord().step(rig, 'p1', 1 / 60)
    const low = bendOf(rig.bones.spine.quaternion).pitch, up = bendOf(rig.bones.chest.quaternion).pitch
    expect(up).toBeGreaterThan(0.25 * (low + up))
  })
  it('a turn that lands in one frame is spread over several', () => {
    const rig = man(), word = new BodyWord(), core = stand(rig)
    for (let i = 0; i < 4; i++) { stand(rig, core); word.step(rig, 'p1', 1 / 60) }
    const was = world(rig, 'chest')
    stand(rig, core)
    rig.bones.chest.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(Y, 0.5))
    word.step(rig, 'p1', 1 / 60)
    expect(world(rig, 'chest').angleTo(was)).toBeLessThan(0.12)
  })
  it('a knee pointing off its skate comes round over it', () => {
    const rig = man(); stand(rig)
    // (the boot turned far out under a knee that points ahead)
    const f = rig.bones.foot_L, q = f.parent!.getWorldQuaternion(new THREE.Quaternion())
    f.quaternion.copy(q.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(Y, 1.1)).multiply(world(rig, 'foot_L')))
    rig.root.updateMatrixWorld(true)
    const off = (): number => {
      const hip = spot(rig, 'thigh_L'), line = spot(rig, 'foot_L').sub(hip).normalize(), k = spot(rig, 'shin_L').sub(hip), t = new THREE.Vector3(0, 0, 1).applyQuaternion(world(rig, 'foot_L'))
      return k.addScaledVector(line, -k.dot(line)).angleTo(t.addScaledVector(line, -t.dot(line)))
    }
    const before = off(), word = new BodyWord()
    for (let i = 0; i < 1; i++) word.step(rig, 'p1', 1 / 60)
    expect(off()).toBeLessThan(before)
    expect(LEG_WORD.knee[1]).toBeLessThan(before)
  })
})

describe('from forward to backward', () => {
  it('his hips come round over a third of a second or more, his chest never further off them than a back goes', () => {
    for (const id of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']) {
      const rig = man(), core = new SkatingCore(), hz = 60
      let was: number | null = null, z = 0
      for (let k = 0; k < 4 * hz; k++) {
        const t = k / hz
        // (straight up the ice at 16 ft/s while he turns to face the way he came, and back again)
        rig.root.rotation.y = Math.PI * (THREE.MathUtils.smoothstep(t, 1, 1.7) - THREE.MathUtils.smoothstep(t, 2.6, 3.3))
        z += 16 / hz
        rig.root.position.z = z
        core.pose(rig, { id, build: null, dt: k ? 1 / hz : 0, cut: k === 0, vx: 0, vz: 16, posture: 1, look: 0, set: false, ask: noAsk(), trunk: 0, own: 1 })
        const f = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.bones.hips.quaternion), yaw = Math.atan2(f.x, f.z)
        const c = new THREE.Vector3(0, 0, 1).applyQuaternion(world(rig, 'chest')), h = new THREE.Vector3(0, 0, 1).applyQuaternion(world(rig, 'hips'))
        const off = Math.abs(Math.atan2(Math.sin(Math.atan2(c.x, c.z) - Math.atan2(h.x, h.z)), Math.cos(Math.atan2(c.x, c.z) - Math.atan2(h.x, h.z))))
        expect(off, `${id} chest off hips at ${t.toFixed(2)}`).toBeLessThan(TRUNK_LIM.turn[1] + 0.03)
        // (103 degrees in a third of a second at the very quickest)
        if (was !== null) expect(Math.abs(yaw - was) * hz, `${id} hips at ${t.toFixed(2)}`).toBeLessThan(8.7)
        was = yaw
      }
    }
  })
})
