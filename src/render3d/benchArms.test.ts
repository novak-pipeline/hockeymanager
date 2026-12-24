import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { armOver, armTruth, type ArmBones } from './armTruth'
import { BENCH_ARMS, cheer, hang, poseBenchArms, POINTS, type BenchArms } from './benchArms'

const read = (r: AthleteRig, h: 'L' | 'R'): ArmBones => {
  const at = (n: keyof AthleteRig['bones']): { p: THREE.Vector3; q: THREE.Quaternion } => { const p = new THREE.Vector3(), q = new THREE.Quaternion(); r.bones[n].matrixWorld.decompose(p, q, new THREE.Vector3()); return { p, q } }
  r.root.updateMatrixWorld(true)
  const a = at(`upperarm_${h}`), e = at(`forearm_${h}`), w = at(`hand_${h}`), c = at('chest')
  return { S: a.p, E: e.p, W: w.p, upper: a.q, fore: e.q, hand: w.q, chest: new THREE.Matrix4().makeRotationFromQuaternion(c.q).setPosition(c.p) }
}
const boards = { at: new THREE.Vector3(0, 3.02, 1.7), across: new THREE.Vector3(0, 0, 1) }
const beats = [-1, -0.5, 0, 0.5, 1]
const all: Array<[string, BenchArms]> = [
  ...Object.entries(BENCH_ARMS).map(([n, p]): [string, BenchArms] => [n, p]),
  ...beats.flatMap((a): Array<[string, BenchArms]> => [[`armsUp ${a}`, cheer.armsUp(a, -a)], [`stickUp ${a}`, cheer.stickUp(a)], [`fistPump ${a}`, cheer.fistPump(a)], [`glass ${a}`, cheer.glass(a)], [`walk ${a}`, { L: hang(a), R: hang(-a) }]]),
  ...[0.25, 0.5, 0.75, 1].map((w): [string, BenchArms] => [`point ${w}`, { ...BENCH_ARMS.folded, to: { L: hang(), R: POINTS }, w }]),
]
describe('the arms on the bench', () => {
  const r = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
  for (const [name, p] of all) it(`${name}: both arms bend as arms do`, () => {
    poseBenchArms(r, p, boards)
    // (a stick stood on the floor may ask a little more of a wrist)
    const room = p.L.shaft ? 0.35 : 0.02
    for (const h of ['L', 'R'] as const) { const t = armTruth(read(r, h), h === 'L' ? 1 : -1); expect(armOver(t), `${h} ${JSON.stringify(t)}`).toBeLessThanOrEqual(room) }
  })
  it('a raised arm is all but straight at the top, a fist pump has a straight wrist', () => {
    poseBenchArms(r, cheer.armsUp(1, 1), null)
    expect(armTruth(read(r, 'L'), 1).elbow).toBeLessThan(35)
    for (const a of beats) { poseBenchArms(r, cheer.fistPump(a), null); const t = armTruth(read(r, 'R'), -1); expect(Math.hypot(t.flex, t.side)).toBeLessThan(3) }
  })
})
