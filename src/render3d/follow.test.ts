import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BONE_NAMES, restBonePositions } from './athlete'
import { FollowSkeleton, type Follow } from './follow'
import { ARM_MAX, armTruth } from './armTruth'
import { PRESS_SLOTS } from './press'
import { readArm } from './sleeves'

// A made-up man with short arms held out: his gloves and skates must still be where ours are.
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
function man(): { bones: Record<string, THREE.Bone>; mesh: THREE.Object3D; sk: FollowSkeleton; f: Follow } {
  const rest = restBonePositions(false), bones: Record<string, THREE.Bone> = {}, mesh = new THREE.Object3D()
  for (const n of BONE_NAMES) { const b = (bones[n] = new THREE.Bone()); b.name = n; const p = rest[n]; b.position.set(p.x, p.y, p.z); mesh.add(b) }
  const at: Array<[string, number, [number, number, number]]> = [['Root', -1, [0, 0, 0]], ['Hips', 0, [0, 3.3, 0]], ['Spine', 1, [0, 3.8, 0]], ['Chest', 2, [0, 4.1, 0]], ['UpperChest', 3, [0, 4.5, 0]], ['Neck', 4, [0, 5.3, 0]], ['Head', 5, [0, 5.6, 0]]]
  for (const [side, s] of [['Left', 1], ['Right', -1]] as const) {
    const i = at.length
    at.push([`${side}Shoulder`, 4, [0.2 * s, 5.1, 0]], [`${side}UpperArm`, i, [0.78 * s, 5.1, 0]], [`${side}UpperArm_twist_01`, i + 1, [0.78 * s, 5.1, 0]], [`${side}LowerArm`, i + 1, [1.54 * s, 5.1, 0]], [`${side}LowerArm_twist_01`, i + 3, [1.9 * s, 5.1, 0]], [`${side}Hand`, i + 3, [2.3 * s, 5.1, 0]],
      [`${side}UpperLeg`, 1, [0.4 * s, 3.2, 0]], [`${side}UpperLeg_twist_01`, i + 6, [0.4 * s, 3.2, 0]], [`${side}LowerLeg`, i + 6, [0.44 * s, 1.85, 0]], [`${side}LowerLeg_twist_01`, i + 8, [0.44 * s, 1.2, 0]], [`${side}Foot`, i + 8, [0.44 * s, 0.4, 0]])
  }
  const joints = at.map((a) => a[2]), hold = (n: string): number[] => { const p = joints[at.findIndex((a) => a[0] === n)]!, m = [...ID]; m[3] = -p[0]; m[7] = -p[1]; m[11] = -p[2]; return m }
  const f: Follow = { names: at.map((a) => a[0]), parents: at.map((a) => a[1]), joints, fast: { LeftHand: ['hand_L', hold('LeftHand')], RightHand: ['hand_R', hold('RightHand')], LeftFoot: ['foot_L', hold('LeftFoot')], RightFoot: ['foot_R', hold('RightFoot')] } }
  mesh.updateMatrixWorld(true)
  return { bones, mesh, f, sk: new FollowSkeleton(BONE_NAMES.map((n) => bones[n]!), f, mesh) }
}
const joint = (m: ReturnType<typeof man>, by: string, of: string): THREE.Vector3 => new THREE.Vector3(...m.f.joints[m.f.names.indexOf(of)]!).applyMatrix4(new THREE.Matrix4().fromArray(m.sk.boneMatrices!, (BONE_NAMES.length + m.f.names.indexOf(by)) * 16))

describe('a skater on his own bones', () => {
  it('has his glove on ours and his forearm in the glove where a hand is at something, wherever that is', () => {
    const m = man()
    m.sk.placed.L = 1
    m.bones.stick!.position.set(30, 0, 0) // (no stick in it: a held one turns the glove)
    for (const [x, y, z] of [[0.6, 3.4, 0.3], [0.1, 3.6, 1.3], [1.2, 6.6, 0.4], [-0.5, 4.2, 1.6], [0.6, 4.9, 0.25]] as const) {
      m.bones.hand_L!.position.set(x, y, z)
      m.mesh.updateMatrixWorld(true); m.sk.update()
      for (const by of ['LeftHand', 'LeftLowerArm', 'LeftLowerArm_twist_01']) expect(joint(m, by, 'LeftHand').distanceTo(m.bones.hand_L!.position), `${by} at ${x} ${y} ${z}`).toBeLessThan(1e-3)
      expect(joint(m, 'LeftUpperArm', 'LeftLowerArm').distanceTo(joint(m, 'LeftLowerArm', 'LeftLowerArm'))).toBeLessThan(1e-3)
      expect(m.sk.boneMatrices!.every(Number.isFinite)).toBe(true)
    }
  })
  it('turns his fist onto the shaft where a hand holds it, and lets go of a stick far away', () => {
    const m = man(), h = m.bones.hand_L!, grip = new THREE.Vector3(-0.0716, -0.5299, -0.0094), axis = new THREE.Vector3(-0.0606, 0.2648, -0.9624).normalize()
    const lies = axis.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.5)
    const lay = (away: number): THREE.Matrix4 => {
      m.bones.stick!.position.copy(h.position).add(grip).addScaledVector(lies, -1.5).add(new THREE.Vector3(away, 0, 0))
      m.bones.stick!.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lies)
      // (his other hand is on it too: in one hand alone it may lie a little across the fist)
      m.bones.hand_R!.position.copy(m.bones.stick!.position).addScaledVector(lies, 2.4).sub(new THREE.Vector3(-grip.x, grip.y, grip.z))
      m.mesh.updateMatrixWorld(true); m.sk.update()
      // what the glove did to our hand's frame
      return new THREE.Matrix4().fromArray(m.sk.boneMatrices!, (BONE_NAMES.length + m.f.names.indexOf('LeftHand')) * 16).multiply(new THREE.Matrix4().makeTranslation(...m.f.joints[m.f.names.indexOf('LeftHand')]!))
    }
    const held = lay(0.05)
    expect(axis.clone().transformDirection(held).angleTo(lies)).toBeLessThan(1e-3)
    expect(new THREE.Line3(m.bones.stick!.position, m.bones.stick!.position.clone().addScaledVector(lies, 3)).closestPointToPoint(grip.clone().applyMatrix4(held), true, new THREE.Vector3()).distanceTo(grip.clone().applyMatrix4(held))).toBeLessThan(1e-3)
    // (let go of, the glove no longer turns with the shaft)
    const off = lay(2)
    lies.applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.6)
    expect(axis.clone().transformDirection(lay(2)).angleTo(axis.clone().transformDirection(off))).toBeLessThan(1e-3)
  })
  it('bends a free arm as ours is bent, with an arm as long as ours, and keeps the wrist inside what a wrist does', () => {
    const m = man(), B = m.bones
    B.stick!.position.set(30, 0, 0)
    const S = B.upperarm_L!.position.clone(), la = B.forearm_L!.position.distanceTo(S), lb = B.hand_L!.position.distanceTo(B.forearm_L!.position)
    for (const [bend, cock] of [[0.5, 0], [1.2, 0.4], [2, 1.9]] as const) {
      const X = new THREE.Vector3(1, 0, 0)
      B.upperarm_L!.quaternion.setFromAxisAngle(X, -0.4); B.forearm_L!.quaternion.setFromAxisAngle(X, -0.4 - bend)
      B.hand_L!.quaternion.copy(B.forearm_L!.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), cock))
      B.forearm_L!.position.copy(S).add(new THREE.Vector3(0, -la, 0).applyQuaternion(B.upperarm_L!.quaternion))
      B.hand_L!.position.copy(B.forearm_L!.position).add(new THREE.Vector3(0, -lb, 0).applyQuaternion(B.forearm_L!.quaternion))
      m.mesh.updateMatrixWorld(true); m.sk.update()
      const ours = armTruth(m.sk.armBones('L', false), 1), his = armTruth(m.sk.armBones('L', true), 1)
      expect(his.elbow, `elbow ${bend}`).toBeCloseTo(ours.elbow, 0)
      expect(Math.abs(his.flex)).toBeLessThanOrEqual(ARM_MAX.flex + 1)
      expect(m.sk.stretch.arm).toBeLessThan(1.02) // (the other arm hangs straight, at the stop)
    }
  })
  it('lets go of a stick over a while, takes a new man as he stands, and has each pose by itself where nobody ticks', () => {
    const B0 = new THREE.Vector3(0.4, 3.6, 1), fist = new THREE.Vector3(-0.0716, -0.5299, -0.0094)
    // his glove when the stick is drawn a foot out of his hand from one picture to the next, `n` pictures on
    const run = (ticks: boolean, hz = 60, who = (_: number): string => 'a', cut = -1): THREE.Vector3[] => {
      const m = man(), at: THREE.Vector3[] = []
      m.bones.hand_L!.position.copy(B0)
      for (let i = 0; i < hz; i++) {
        m.bones.stick!.position.copy(B0).add(fist).add(new THREE.Vector3(i < 3 ? 0 : 1.2, -1.5, 0))
        m.mesh.updateMatrixWorld(true)
        if (ticks) m.sk.tick(1 / hz, who(i))
        if (i === cut) m.sk.afresh()
        else if (cut === -2) m.sk.forget() // (as his cloth does)
        m.sk.update()
        at.push(joint(m, 'LeftHand', 'LeftHand'))
      }
      return at
    }
    const most = (at: THREE.Vector3[]): number => Math.max(...at.slice(1).map((p, i) => p.distanceTo(at[i]!)))
    const whole = run(false), eased = run(true)
    expect(most(whole)).toBeGreaterThan(0.4)
    expect(most(eased)).toBeLessThan(12.1 / 60) // (PULL_FTS)
    expect(eased.at(-1)!.distanceTo(whole.at(-1)!)).toBeLessThan(0.01) // (and it gets there)
    expect(run(true, 120)[2 + 12]!.distanceTo(eased[2 + 6]!)).toBeLessThan(0.02) // (the same way at any pace)
    expect(most(run(true, 60, (i) => (i < 3 ? 'a' : 'b')))).toBeCloseTo(most(whole), 3)
    expect(most(run(true, 60, undefined, 3))).toBeCloseTo(most(whole), 3) // (a cut)
    expect(most(run(true, 60, undefined, -2))).toBeCloseTo(most(eased), 3)
  })
  it('stands on our skates, and goes where the man goes', () => {
    const m = man()
    m.mesh.position.set(12, 0, -7); m.mesh.rotation.y = 1.1
    m.mesh.updateMatrixWorld(true); m.sk.update()
    const foot = m.bones.foot_L!.getWorldPosition(new THREE.Vector3())
    expect(joint(m, 'LeftFoot', 'LeftFoot').distanceTo(foot)).toBeLessThan(1e-3)
    expect(joint(m, 'LeftLowerLeg', 'LeftFoot').distanceTo(foot)).toBeLessThan(1e-3)
  })
  it('grows and broadens between the skates and gloves, which stay put', () => {
    const m = man(), top = (): number => joint(m, 'Head', 'Head').y, wide = (): number => joint(m, 'LeftShoulder', 'LeftUpperArm').x
    m.sk.placed.L = 1
    m.bones.stick!.position.set(30, 0, 0); m.mesh.updateMatrixWorld(true)
    m.sk.update()
    const was = [top(), wide()] as const, foot = m.bones.foot_L!.getWorldPosition(new THREE.Vector3()), hand = m.bones.hand_L!.getWorldPosition(new THREE.Vector3())
    m.sk.size({ tall: 1.06, wide: 1.08 }); m.sk.update()
    expect(top() / was[0]).toBeGreaterThan(1.045)
    expect(top() / was[0]).toBeLessThan(1.065)
    expect(wide() / was[1]).toBeGreaterThan(1.01) // (his shoulders also turn a little to reach the gloves)
    for (const by of ['LeftFoot', 'LeftLowerLeg']) expect(joint(m, by, 'LeftFoot').distanceTo(foot), by).toBeLessThan(1e-3)
    for (const by of ['LeftHand', 'LeftLowerArm']) expect(joint(m, by, 'LeftHand').distanceTo(hand), by).toBeLessThan(1e-3)
    m.sk.size({ tall: 1, wide: 1 }); m.sk.update()
    expect(top()).toBeCloseTo(was[0], 6)
  })
  it("keeps a goalie's head where ours is, under the mask that rides on it", () => {
    const off = (loose: boolean): number => {
      const m = man()
      m.f.loose = loose
      const sk = new FollowSkeleton(BONE_NAMES.map((n) => m.bones[n]!), m.f, m.mesh), rest = m.bones.head!.position.clone()
      m.bones.head!.position.x += 0.3
      m.mesh.updateMatrixWorld(true); sk.update()
      const his = new THREE.Vector3(...m.f.joints[m.f.names.indexOf('Head')]!), gap = his.clone().sub(rest)
      return his.applyMatrix4(new THREE.Matrix4().fromArray(sk.boneMatrices!, (BONE_NAMES.length + m.f.names.indexOf('Head')) * 16)).sub(m.bones.head!.position).distanceTo(gap)
    }
    expect(off(true)).toBeLessThan(1e-3)
    expect(off(false)).toBeGreaterThan(0.1)
  })
  it('keeps our own bones first, untouched, for the stick', () => {
    const m = man()
    m.sk.update()
    const plain = new THREE.Skeleton(BONE_NAMES.map((n) => m.bones[n]!), m.sk.boneInverses)
    plain.update()
    for (let i = 0; i < BONE_NAMES.length * 16; i++) expect(m.sk.boneMatrices![i]).toBeCloseTo(plain.boneMatrices![i]!, 5)
    m.sk.computeBoneTexture()
    expect(m.sk.boneMatrices!.length).toBeGreaterThanOrEqual((BONE_NAMES.length + m.f.names.length) * 16)
  })
  it('is worked out again when he moves, and only then', () => {
    const m = man(), out = (): number => m.sk.boneMatrices![(BONE_NAMES.length + 1) * 16 + 13]!
    m.sk.update()
    const was = out()
    m.sk.boneMatrices!.fill(0)
    m.sk.update()
    expect(out()).toBe(0)
    m.bones.hips!.position.y += 0.5
    m.mesh.updateMatrixWorld(true)
    m.sk.update()
    expect(out()).toBeCloseTo(was + 0.5, 4)
  })
  it('eases his sleeve into its next shape, and has it at once after a seek, with the game held', () => {
    const m = man(), at = (BONE_NAMES.length + m.f.names.length) * 16 + PRESS_SLOTS * 4 + 8
    const arm = (): number[] => { const a = m.sk.armBones('R', true); return Array.from(readArm(-1, a.S, a.E, a.W, new THREE.Quaternion().setFromRotationMatrix(a.chest), new THREE.Vector3(0, -1, 0))) }
    const put = (x: number, y: number, z: number): void => { m.bones.hand_R!.position.set(x, y, z); m.mesh.updateMatrixWorld(true) }
    const share = (pose: number): number => { const b = m.sk.boneMatrices!; let v = 0; for (let i = 0; i < 4; i++) if (b[at + i] === pose) v += b[at + 4 + i]!; return v }
    put(-0.8, 3.7, 0.6); m.sk.update(); const low = arm()
    put(-1, 5.6, 1.1); m.sk.update(); const high = arm()
    m.f.hung = [low, high, ...[1, 2, 3, 4].map((k) => low.map(() => 3 * k))]
    const go = (): void => { m.sk.pass(1 / 60); m.sk.update() }
    put(-0.8, 3.7, 0.6); go()
    expect(share(0)).toBeGreaterThan(0.95)
    put(-1, 5.6, 1.1); go()
    expect(share(1)).toBeLessThan(0.2)
    m.sk.forget(); m.sk.update()
    expect(share(1)).toBeGreaterThan(0.95)
  })
})
