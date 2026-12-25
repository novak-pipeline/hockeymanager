import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { BOARDS, CLIMB, climbAt, climbMove, climbPose, type ClimbMove, type ClimbWay } from './climb'
import { skaterPose } from './pose'
import { keyDown } from './swingRig'

const ALL: Array<[ClimbWay, ClimbMove]> = [['off', 'step'], ['off', 'both'], ['on', 'step'], ['on', 'both']]
/** `game`: the skater the game draws has shorter limbs than the bare rig, and a glove whose palm is well past its wrist. */
const rigAt = (handed: 0 | 1, game = false): AthleteRig => {
  const rig = new AthleteRig(false, handed, new THREE.MeshStandardMaterial())
  if (game) {
    Object.assign(rig.dims, { upperArm: 0.963, forearm: 0.865, thigh: 1.442, shin: 1.182, skate: 0.766, stickLen: 5 })
    const B = rig.bones
    B.spine.position.set(0, 0.44, 0); B.chest.position.set(0, 0.439, 0.023); B.neck.position.set(0, 1.111, -0.125)
    for (const [h, m] of [['L', 1], ['R', -1]] as const) {
      B[`shoulder_${h}`].position.set(0.227 * m, 0.942, -0.024); B[`upperarm_${h}`].position.set(0.368 * m, -0.071, 0)
      B[`forearm_${h}`].position.set(0, -0.963, 0); B[`hand_${h}`].position.set(0, -0.865, 0)
      B[`thigh_${h}`].position.set(0.444 * m, 0, 0); B[`shin_${h}`].position.set(0, -1.442, 0); B[`foot_${h}`].position.set(0, -1.182, 0)
      rig.gripPalm[h].set(-0.0716 * m, -0.53, -0.0094)
      rig.gripAxis[h] = new THREE.Vector3(-0.0606 * m, 0.2648, -0.9624)
    }
  }
  rig.apply(0, 0, 0, skaterPose(0, 0.3, 0), { mode: 'carry' })
  return rig
}
/** How deep a point is in the boards (ft), in his frame: `at` his middle past their face. */
const inside = (p: THREE.Vector3, at: number, way: ClimbWay, r: number): number => {
  const z = way === 'off' ? p.z + at : -(p.z + at) // from the face, out of the rink
  return Math.max(0, Math.min(BOARDS.top + r - p.y, z + r, BOARDS.thick + r - z))
}
/** The deepest any part of either leg is in the boards, and how far the glove is off the rail while it holds it. */
const check = (rig: AthleteRig, way: ClimbWay, move: ClimbMove, t: number, off = 0): { part: string; ft: number; hand: number } => {
  const at = climbAt(way, move, t).at + off
  rig.apply(0, 0, 0, skaterPose(0, 0.3, 0), { mode: 'carry' })
  keyDown(rig, climbPose(way, move, t, at)!, 1)
  rig.root.updateMatrixWorld(true)
  const W = (n: 'thigh_L' | 'shin_L' | 'foot_L' | 'thigh_R' | 'shin_R' | 'foot_R' | 'hips', v = new THREE.Vector3()): THREE.Vector3 => rig.bones[n].localToWorld(v)
  let part = '', ft = 0
  const see = (n: string, p: THREE.Vector3, r: number): void => { const d = inside(p, at, way, r); if (d > ft) { ft = d; part = `${n} y ${p.y.toFixed(2)} z ${(p.z + at).toFixed(2)}` } }
  for (const s of ['L', 'R'] as const) {
    const hip = W(`thigh_${s}`), knee = W(`shin_${s}`), ankle = W(`foot_${s}`)
    for (let k = 1; k <= 5; k++) { see(`thigh_${s}`, hip.clone().lerp(knee, k / 5), 0.18); see(`shin_${s}`, knee.clone().lerp(ankle, k / 5), 0.12) }
    // (the blade, heel to toe, under the ankle)
    for (const z of [-0.3, 0, 0.35, 0.7]) see(`skate_${s}`, W(`foot_${s}`, new THREE.Vector3(0, -0.62, z)), 0.03)
  }
  see('seat', W('hips'), 0.38)
  const low = rig.mirrorW > 0.5 ? 'R' : 'L'
  // (the palm: a glove's length on from the wrist)
  const w = rig.bones[`hand_${low}`].getWorldPosition(new THREE.Vector3()), d = new THREE.Vector3(0, -0.72, 0.69)
  w.addScaledVector(d.normalize(), 0.4)
  const z = (way === 'off' ? 1 : -1) * (w.z + at)
  return { part, ft, hand: Math.hypot(w.y - BOARDS.top, Math.max(0, -0.05 - z, z - BOARDS.thick - 0.05)) }
}

const steps = (way: ClimbWay, by = 0.02): number[] => Array.from({ length: Math.floor(CLIMB.downS[way] / by) + 1 }, (_, i) => i * by).filter((t) => t < CLIMB.downS[way])

describe('over the bench boards', () => {
  it('on the rig, either hand, wherever he comes from: no skate, shin, knee or seat in the boards, the palm on the rail while it holds him', () => {
    for (const [way, move] of ALL) for (const handed of [0, 1] as const) for (const off of [0, -0.25, 0.15]) for (const game of [false, true]) {
      const rig = rigAt(handed, game)
      for (const t of steps(way)) {
        // (how he came to the boards has worn off by then: rink3dRenderer CLIMB_IN)
        const c = check(rig, way, move, t, off * Math.exp(-t / 0.1))
        expect(c.ft, `${way} ${move} ${t.toFixed(2)} ${c.part}`).toBeLessThan(0.08)
        if (way === 'off' ? t > 0.18 && t < 0.74 : t < 0.66) expect(c.hand, `${way} ${move} ${t.toFixed(2)} hand`).toBeLessThan(0.12)
      }
    }
  })
  it('takes most of a second, one leg or both over the rail, and lands as the play has him on', () => {
    for (const [way, move] of ALL) {
      expect(CLIMB.downS[way]).toBeGreaterThanOrEqual(0.7)
      expect(CLIMB.downS[way]).toBeLessThanOrEqual(1)
      const over = (s: 'back' | 'front'): number => steps(way, 0.005).find((t) => climbPose(way, move, t)![s][2]! + climbAt(way, move, t).at > (way === 'off' ? BOARDS.thick : 0))!
      const apart = Math.abs(over('back') - over('front'))
      if (move === 'both') expect(apart).toBeLessThan(0.06)
      else expect(apart).toBeGreaterThan(0.2)
    }
    expect(CLIMB.downS.on - CLIMB.leadS).toBeLessThan(0.1)
  })
  it('moves smoothly, forward all the way, and is gliding when he lands', () => {
    for (const [way, move] of ALL) {
      const ts = steps(way, 1 / 120)
      for (let i = 1; i < ts.length; i++) {
        const a = climbPose(way, move, ts[i - 1]!)!, b = climbPose(way, move, ts[i]!)!
        expect(climbAt(way, move, ts[i]!).at).toBeGreaterThan(climbAt(way, move, ts[i - 1]!).at - 1e-6)
        expect(Math.abs(b.hip[1]! - a.hip[1]!)).toBeLessThan(0.12)
        for (const c of ['pelvis', 'trunk', 'look'] as const) b[c].forEach((v, j) => expect(Math.abs(v - a[c][j]!)).toBeLessThan(0.05))
      }
    }
    for (const move of ['step', 'both'] as const) expect(climbAt('on', move, CLIMB.downS.on).v).toBeGreaterThan(5)
  })
  it('no knee, skate, head or hand of his is thrown, from the first picture of it to the last', () => {
    for (const game of [true, false]) for (const [way, move] of ALL) for (const handed of [0, 1] as const) {
      const rig = rigAt(handed, game), P = ['shin_L', 'shin_R', 'foot_L', 'foot_R', 'head', 'hand_L', 'hand_R'] as const, was: THREE.Vector3[][] = []
      const drawn = (t: number): boolean => way === 'off' ? t < CLIMB.downS.off : t < CLIMB.downS.on + CLIMB.outS + 0.05
      for (let t = way === 'off' ? -CLIMB.fromS - 0.05 : 0; drawn(t); t += 1 / 60) {
        rig.apply(0, 0, 0, skaterPose(0, 0.3, 0), { mode: 'carry' })
        const p = climbPose(way, move, t)
        if (p) keyDown(rig, p, p.w)
        rig.root.updateMatrixWorld(true)
        was.push(P.map((n) => rig.bones[n].getWorldPosition(new THREE.Vector3()).multiplyScalar(0.3048)))
        const [a, b, c] = was.slice(-3)
        if (!c) continue
        // (m/s²: a knee that swapped sides came to 900 to 3300)
        P.forEach((n, i) => expect(a![i]!.clone().addScaledVector(b![i]!, -2).add(c[i]!).length() * 3600, `${game ? 'game' : 'bare'} ${way} ${move} ${t.toFixed(2)} ${n}`).toBeLessThan(150))
      }
    }
  })
  it('the same man does not always go the same way, and both ways are seen', () => {
    const seen = Array.from({ length: 60 }, (_, i) => climbMove(`p${i % 20}`, 30 + i * 41.3))
    expect(seen.filter((m) => m === 'both').length).toBeGreaterThan(8)
    expect(seen.filter((m) => m === 'step').length).toBeGreaterThan(25)
    expect(climbMove('p5', 61.2)).toBe(climbMove('p5', 61.2))
  })
})
