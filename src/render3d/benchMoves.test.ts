/** From one look on the bench to the next (benchMoves.ts): who starts when, how long a glove stays out, and our own rig on its way. The drawn man's way past the boards is held in benchRail.test.ts. */
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { cheer, BENCH_ARMS, poseBenchArms } from './benchArms'
import { applyMove, hold, manMood, moveAt, stepBump, type BenchMove, type Bump } from './benchMoves'

const ids = Array.from({ length: 20 }, (_, i) => `man-${i}`)
describe('a goal, seen from the bench', () => {
  const from = (ours: boolean, id: string): { on: number; off: number } => {
    let on = NaN, off = NaN
    for (let t = 10; t < 24; t += 1 / 60) { const m = manMood([{ t: 10, ours }], id, t); if (m.mood !== 'calm') { if (Number.isNaN(on)) on = t - 10; off = t - 10; expect(m.mood).toBe(ours ? 'celebrate' : 'slump'); expect(m.t).toBeLessThan(0.02 + t - 10) } }
    return { on, off }
  }
  it('every man has a moment of his own, up quick and down slow, and no two of a line the same', () => {
    for (const ours of [true, false]) {
      const all = ids.map((id) => from(ours, id)), on = all.map((m) => m.on).sort((a, b) => a - b), off = all.map((m) => m.off).sort((a, b) => a - b)
      expect(on.at(-1)).toBeLessThan(0.5); expect(on.at(-1)! - on[0]!).toBeGreaterThan(0.25)
      expect(off.at(-1)).toBeLessThanOrEqual(ours ? 10.5 : 12); expect(off.at(-1)! - off[0]!).toBeGreaterThan(0.9)
      expect(new Set(on.map((t) => t.toFixed(2))).size).toBeGreaterThan(10)
    }
  })
  it('the same man at the same moment every time', () => expect(from(true, 'a')).toEqual(from(true, 'a')))
})

describe('a glove out for the scorer', () => {
  it('follows him along, stays out for the next man, and goes in when they are gone', () => {
    let b: Bump | undefined, hands = '', most = 0
    for (let t = 0, x = 3; t < 3; t += 1 / 60, x -= 0.1) {
      const was = b
      b = stepBump(b, x > -3 ? x : null, t, 1 / 60)
      if (b && was) { if (b.hand === was.hand) most = Math.max(most, Math.abs(b.dx - was.dx)) }
      if (b && hands.at(-1) !== b.hand) hands += b.hand
      if (t > 1.7) expect(b).toBeUndefined()
    }
    expect(hands).toBe('RL')
    expect(most).toBeLessThan(0.15)
  })
  it('does not go from hand to hand while a man stands in front of him', () => {
    let b: Bump | undefined
    const hands = new Set<string>()
    for (let t = 0; t < 4; t += 1 / 60) { b = stepBump(b, 0.4 * Math.sin(t * 6), t, 1 / 60); hands.add(b!.hand) }
    expect(hands.size).toBe(1)
  })
})

describe('on his way', () => {
  const rig = new AthleteRig(false, 0, new THREE.MeshBasicMaterial()), P = (): THREE.Vector3[] => { rig.root.updateMatrixWorld(true); return (['forearm_L', 'hand_L', 'forearm_R', 'hand_R'] as const).map((n) => new THREE.Vector3().setFromMatrixPosition(rig.bones[n].matrixWorld)) }
  const far = (a: THREE.Vector3[], b: THREE.Vector3[]): number => Math.max(...a.map((p, i) => p.distanceTo(b[i]!)))
  const looks = { arms: cheer.armsUp(0, 0), hang: BENCH_ARMS.boards, fist: cheer.fistPump(0) }
  for (const dt of [1 / 60, 1 / 20]) it(`he starts where he was and ends where he will be, ${Math.round(1 / dt)} pictures a second`, () => {
    for (const [a, b, up] of [['arms', 'hang', false], ['hang', 'fist', true], ['fist', 'arms', true]] as const) {
      poseBenchArms(rig, looks[a], null); const start = P(), m: BenchMove = { from: hold(rig), t0: 0, up }
      poseBenchArms(rig, looks[b], null); const end = P()
      let was = start, most = 0, t = 0
      for (; !moveAt(m, t).done; t += dt) { poseBenchArms(rig, looks[b], null); applyMove(rig, m, t, null); const now = P(); most = Math.max(most, far(now, was)); was = now }
      expect(most, `${a} ${b}`).toBeLessThan(18 * dt)
      expect(far(was, end), `${a} ${b}`).toBeLessThan(0.2)
      expect(t).toBeLessThan(3)
    }
  })
  it('waits for his turn to look for a way, and is not moved until then', () => {
    poseBenchArms(rig, looks.hang, null); const start = P(), m: BenchMove = { from: hold(rig), t0: 0, up: true }
    for (let t = 0; t < 2; t += 0.1) { poseBenchArms(rig, looks.fist, null); applyMove(rig, m, t, null, () => false); expect(far(P(), start)).toBeLessThan(0.01) }
  })
})
