import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { armOver, armTruth, type ArmBones } from './armTruth'
import { BENCH_ARMS, cheer, hang, poseBenchArms, POINTS, type BenchArms } from './benchArms'
import { RAIL } from './rail'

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
  // (the ledge a foot under his shoulders, as it is when he stands on the bench with his knees bent: lower, and both arms only hang)
  for (const turned of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) for (const gap of [0.4, 0.7]) it(`on the boards, turned ${turned}, ${gap} ft behind them: a glove on top, no forearm through his chest, no elbow folded up`, () => {
    const across = new THREE.Vector3(Math.sin(turned), 0, Math.cos(turned)), S = { L: new THREE.Vector3(), R: new THREE.Vector3() }
    r.root.updateMatrixWorld(true)
    for (const h of ['L', 'R'] as const) S[h].setFromMatrixPosition(r.bones[`upperarm_${h}`].matrixWorld)
    const at = across.clone().multiplyScalar(gap + Math.max(S.L.dot(across), S.R.dot(across))).setY(S.L.y - 1)
    poseBenchArms(r, BENCH_ARMS.boards, { at, across })
    let on = 0
    for (const h of ['L', 'R'] as const) {
      const b = read(r, h), t = armTruth(b, h === 'L' ? 1 : -1)
      expect(armOver(t), `${h} ${JSON.stringify(t)}`).toBeLessThanOrEqual(0.02)
      expect(t.elbow, h).toBeLessThan(130)
      // (a wrist lies a glove's thickness over what it rests on)
      if (Math.abs(b.W.y - at.y - RAIL) < 0.1) on++
    }
    expect(on).toBeGreaterThan(0)
  })
  it('on the boards, turned to watch, he leans on one arm and the other hangs at his side, its elbow low', () => {
    for (const turned of [-1.1, -0.8, 0.8, 1.1]) for (const gap of [0.4, 0.7]) {
      const across = new THREE.Vector3(Math.sin(turned), 0, Math.cos(turned)), S = { L: new THREE.Vector3(), R: new THREE.Vector3() }
      r.root.updateMatrixWorld(true)
      for (const h of ['L', 'R'] as const) S[h].setFromMatrixPosition(r.bones[`upperarm_${h}`].matrixWorld)
      poseBenchArms(r, BENCH_ARMS.boards, { at: across.clone().multiplyScalar(gap + Math.max(S.L.dot(across), S.R.dot(across))).setY(S.L.y - 1), across })
      const [on, off] = turned > 0 ? (['L', 'R'] as const) : (['R', 'L'] as const), a = read(r, on), b = read(r, off)
      expect(a.W.y - S[on].y, `${turned} ${gap}`).toBeGreaterThan(-1.1)
      expect(b.W.y - S[off].y, `${turned} ${gap}`).toBeLessThan(-1.5)
      expect(b.E.y - S[off].y, `${turned} ${gap}`).toBeLessThan(-0.75)
      // (on his side of the boards, not through the ledge: its middle to elbow and wrist)
      const mid = gap + Math.max(S.L.dot(across), S.R.dot(across))
      expect(mid - b.W.dot(across), `${turned} ${gap}`).toBeGreaterThan(0.6)
      expect(mid - b.E.dot(across), `${turned} ${gap}`).toBeGreaterThan(0.6)
      expect(Math.abs(b.E.x - S[off].x), `${turned} ${gap}`).toBeLessThan(0.4)
    }
  })
  it('on the boards as he stands in the game (leaned over, his shoulders not level), the arms are clear of each other and one glove is on top', () => {
    const q0 = r.bones.spine.quaternion.clone()
    for (const turned of [-0.82, -0.65, 0.65, 0.82]) for (const tilt of [-0.4, 0, 0.4]) {
      const across = new THREE.Vector3(Math.sin(turned), 0, Math.cos(turned)), S = { L: new THREE.Vector3(), R: new THREE.Vector3() }
      r.bones.spine.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.38, 0, tilt)))
      r.root.updateMatrixWorld(true)
      for (const h of ['L', 'R'] as const) S[h].setFromMatrixPosition(r.bones[`upperarm_${h}`].matrixWorld)
      const at = across.clone().multiplyScalar(0.4 + Math.max(S.L.dot(across), S.R.dot(across))).setY((S.L.y + S.R.y) / 2 - 0.65)
      poseBenchArms(r, BENCH_ARMS.boards, { at, across })
      const arm = (h: 'L' | 'R'): THREE.Vector3[] => { const b = read(r, h), tip = b.W.clone().addScaledVector(b.W.clone().sub(b.E).normalize(), 0.45); return Array.from({ length: 21 }, (_, i) => b.E.clone().lerp(tip, i / 20)) }
      const L = arm('L'), R = arm('R'), apart = Math.min(...L.flatMap((p) => R.map((q) => p.distanceTo(q))))
      expect(apart, `apart ${turned} ${tilt}`).toBeGreaterThan(0.45)
      const lead = turned > 0 ? 'L' : 'R'
      expect(Math.abs(read(r, lead).W.y - at.y - RAIL), `on top ${turned} ${tilt}`).toBeLessThan(0.1)
    }
    r.bones.spine.quaternion.copy(q0); r.root.updateMatrixWorld(true)
  })
  it('on the boards, as he turns to watch the play, no glove flips from one place to another', () => {
    const jumps: string[] = []
    for (const gap of [0.4, 0.55, 0.7]) for (const h of ['L', 'R'] as const) {
      let was: THREE.Vector3 | null = null
      for (let t = -1; t <= 1; t += 0.02) {
        const across = new THREE.Vector3(Math.sin(t), 0, Math.cos(t)), y = 4.33
        poseBenchArms(r, BENCH_ARMS.boards, { at: across.clone().multiplyScalar(gap + 0.35).setY(y), across })
        const W = read(r, h).W
        if (was && was.distanceTo(W) > 0.45) jumps.push(`${gap} ${h} ${t.toFixed(2)} ${was.distanceTo(W).toFixed(2)}`)
        was = W
      }
    }
    expect(jumps.length, jumps.join(' ; ')).toBe(0)
  })
  it('a raised arm is all but straight at the top, a fist pump has a straight wrist', () => {
    poseBenchArms(r, cheer.armsUp(1, 1), null)
    expect(armTruth(read(r, 'L'), 1).elbow).toBeLessThan(35)
    for (const a of beats) { poseBenchArms(r, cheer.fistPump(a), null); const t = armTruth(read(r, 'R'), -1); expect(Math.hypot(t.flex, t.side)).toBeLessThan(3) }
  })
})
