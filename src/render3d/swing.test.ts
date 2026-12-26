import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BONE_NAMES, restBonePositions, type AthleteRig } from './athlete'
import { FollowSkeleton, type Follow } from './follow'
import { Swing } from './swing'

// A made-up man in a plain tube of a sweater, two sleeves and two socks.
function man(goalie = false): { rig: AthleteRig; sk: FollowSkeleton; move: (x: number) => void; hips: THREE.Bone } {
  const rest = restBonePositions(false), root = new THREE.Object3D(), bones = BONE_NAMES.map((n) => { const b = new THREE.Bone(), p = rest[n]; b.name = n; b.position.set(p.x, p.y, p.z); return b })
  const at: Array<[string, number, [number, number, number]]> = [['Root', -1, [0, 0, 0]], ['Hips', 0, [0, 3.3, 0]], ['Spine', 1, [0, 3.8, 0]], ['Chest', 2, [0, 4.1, 0]], ['UpperChest', 3, [0, 4.5, 0]], ['Neck', 4, [0, 5.3, 0]], ['Head', 5, [0, 5.6, 0]]]
  for (const [side, s] of [['Left', 1], ['Right', -1]] as const) {
    const i = at.length
    at.push([`${side}Shoulder`, 4, [0.2 * s, 5.1, 0]], [`${side}UpperArm`, i, [0.78 * s, 5.1, 0]], [`${side}UpperArm_twist_01`, i + 1, [0.78 * s, 5.1, 0]], [`${side}LowerArm`, i + 1, [1.54 * s, 5.1, 0]], [`${side}LowerArm_twist_01`, i + 3, [1.9 * s, 5.1, 0]], [`${side}Hand`, i + 3, [2.3 * s, 5.1, 0]],
      [`${side}UpperLeg`, 1, [0.4 * s, 3.2, 0]], [`${side}UpperLeg_twist_01`, i + 6, [0.4 * s, 3.2, 0]], [`${side}LowerLeg`, i + 6, [0.44 * s, 1.85, 0]], [`${side}LowerLeg_twist_01`, i + 8, [0.44 * s, 1.2, 0]], [`${side}Foot`, i + 8, [0.44 * s, 0.4, 0]])
  }
  const f = { names: at.map((a) => a[0]), parents: at.map((a) => a[1]), joints: at.map((a) => a[2]), fast: {}, hung: true } as unknown as Follow
  const P: number[] = [], B: number[] = [], put = (bone: string, x: number, y: number, z: number): void => { P.push(x, y, z); B.push(BONE_NAMES.length + f.names.indexOf(bone), 0, 0, 0) }
  for (let y = 3.2; y < 4.55; y += 0.1) for (let a = 0; a < 28; a++) put('Spine', 0.7 * Math.sin((a / 28) * 2 * Math.PI), y, 0.5 * Math.cos((a / 28) * 2 * Math.PI))
  for (const [side, s] of [['Left', 1], ['Right', -1]] as const) {
    for (const x of [1.3, 1.7, 2.1]) for (const z of [-0.2, 0.2]) put(`${side}LowerArm`, x * s, 5.1, z)
    for (const z of [-0.2, 0.2]) put(`${side}LowerLeg`, 0.44 * s, 1.25, z)
  }
  const geometry = new THREE.BufferGeometry(), n = P.length / 3
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(B, 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [1, 0, 0, 0]).flat(), 4))
  geometry.addGroup(0, n, 0)
  const mesh = new THREE.Mesh(geometry) as unknown as THREE.SkinnedMesh
  root.add(mesh); mesh.add(...bones); root.updateMatrixWorld(true)
  const sk = (mesh.skeleton = new FollowSkeleton(bones, f, mesh))
  return { rig: { mesh, root, visible: true, goalie } as unknown as AthleteRig, sk, hips: bones[BONE_NAMES.indexOf('hips')]!, move: (x) => { root.position.x = x } }
}
const DT = 1 / 60
/** Skates to and fro, so the cloth has something to do. */
const skate = (m: ReturnType<typeof man>, s: Swing, from: number, frames: number): void => { for (let i = from; i < from + frames; i++) { m.move(3 * Math.sin(i * 0.08)); s.step(DT) } }
const whole = (m: ReturnType<typeof man>): boolean => m.sk.swing.every(Number.isFinite)
const moves = (m: ReturnType<typeof man>): boolean => m.sk.swing.some((v, i) => i % 4 < 3 && Math.abs(v) > 1e-3)

describe('the swinging cloth', () => {
  it('swings, and is never broken by a sound pose', () => {
    const m = man(), s = Swing.fit(m.rig)!
    skate(m, s, 0, 120)
    expect(whole(m) && moves(m)).toBe(true)
    expect(s.broken).toBe(0)
  })
  it('hangs still for a broken pose and swings again after it', () => {
    const m = man(true), s = Swing.fit(m.rig)!
    skate(m, s, 0, 60)
    const was = m.hips.position.x
    m.hips.position.x = NaN; s.step(DT)
    expect(s.broken).toBe(1)
    expect(whole(m)).toBe(true)
    expect(moves(m)).toBe(false)
    expect(m.sk.swing[3]).toBeCloseTo(0.7) // (his snug cuffs are kept)
    m.hips.position.x = was
    skate(m, s, 60, 60)
    expect(whole(m) && moves(m)).toBe(true)
    expect(m.sk.boneMatrices!.every(Number.isFinite)).toBe(true)
    expect(s.broken).toBe(1)
  })
  it('gets over a time that is none, also one owed from far off', () => {
    const m = man(), s = Swing.fit(m.rig)!
    skate(m, s, 0, 30)
    s.step(NaN); s.step(Infinity, true)
    expect(s.broken).toBe(2)
    skate(m, s, 30, 60)
    expect(whole(m) && moves(m)).toBe(true)
  })
  it('gets over one bad weight', () => {
    const m = man(), s = Swing.fit(m.rig)!
    skate(m, s, 0, 30)
    ;(s as unknown as { rate: Float64Array }).rate[7] = NaN
    s.step(DT)
    expect(whole(m)).toBe(true)
    skate(m, s, 31, 60)
    expect(whole(m) && moves(m)).toBe(true)
  })
  it('moves in every picture far off too, where it is worked out only in every fourth, and never by much more than its share', () => {
    const m = man(), s = Swing.fit(m.rig)!, steps: number[] = []
    let was = m.sk.swing.slice()
    for (let i = 0; i < 200; i++) {
      m.move(3 * Math.sin(i * 0.08)); s.step(DT, i % 4 !== 0)
      steps.push(Math.max(...m.sk.swing.map((v, k) => Math.abs(v - was[k]!))))
      was = m.sk.swing.slice()
    }
    const late = steps.slice(20), turns = [0, 1, 2, 3].map((k) => late.filter((_, i) => i % 4 === k).reduce((a, b) => a + b, 0))
    expect(Math.min(...turns)).toBeGreaterThan(0)
    expect(Math.max(...turns) / Math.min(...turns)).toBeLessThan(1.05)
  })
})
