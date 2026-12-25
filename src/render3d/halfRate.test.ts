import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { HalfRate, POSE_EVERY, HalfRateSwitch } from './halfRate'

const man = () => {
  const root = new THREE.Group(), hip = new THREE.Bone(), shin = new THREE.Bone(), foot = new THREE.Bone()
  root.add(hip); hip.add(shin); shin.add(foot)
  hip.position.y = 3; shin.position.y = -1.5; foot.position.y = -1.5
  return { root, hip, shin, foot, bones: { hip, shin, foot } }
}
/** A man gliding round a curve, his leg swinging. */
const pose = (m: ReturnType<typeof man>, t: number): void => {
  m.root.position.set(25 * t, 0, 4 * t * t)
  m.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.8 * t)
  m.hip.rotation.x = 0.6 * Math.sin(7 * t)
  m.shin.rotation.x = 0.5 + 0.5 * Math.cos(7 * t)
  m.root.updateMatrixWorld(true)
}
const H = 1 / 60

describe('posed ahead, drawn between', () => {
  const foot = (m: ReturnType<typeof man>): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(m.foot.matrixWorld)
  it('is where he would have been on every picture, for a third of the poses, and is himself again before each', () => {
    const h = new HalfRate(), m = man(), real = man()
    let worst = 0, poses = 0
    pose(m, 0); h.posed(m, m.root, m.bones, 0, 0)
    for (let i = 1; i < 240; i++) {
      const t = H * (i + 0.3 * Math.sin(i)) // (pictures are not even)
      if (!h.covers(m, t)) {
        const at = h.wake(m)
        if (at !== null) {
          pose(real, at)
          for (const k of ['root', 'hip', 'shin'] as const) expect([...m[k].quaternion.toArray(), ...m[k].position.toArray()].map((x) => x + 0)).toEqual([...real[k].quaternion.toArray(), ...real[k].position.toArray()].map((x) => x + 0)) // (+ 0: no -0)
        }
        const T = HalfRate.next(t, 0.3)
        expect(T).toBeGreaterThan(t)
        pose(m, T); poses++
        h.posed(m, m.root, m.bones, T, t)
      }
      pose(real, t)
      worst = Math.max(worst, foot(m).distanceTo(foot(real)))
    }
    expect(poses).toBeLessThan(90)
    expect(worst).toBeGreaterThan(0)
    expect(worst).toBeLessThan(0.05)
  })
  it('back to every picture: he meets the clock at a pose he has, without a jump', () => {
    const h = new HalfRate(), m = man()
    pose(m, 0.95); h.posed(m, m.root, m.bones, 0.95, 0.95)
    pose(m, 1); h.posed(m, m.root, m.bones, 1, 0.97)
    expect(h.covers(m, 0.99)).toBe(true)
    expect(h.covers(m, 1.004)).toBe(false)
    expect(h.wake(m)).toBe(1)
    expect(m.root.position.x).toBe(25)
  })
  it('a planted skate stays put', () => {
    const h = new HalfRate(), m = man()
    pose(m, 1); h.posed(m, m.root, m.bones, 1, 1)
    const at = foot(m)
    h.posed(m, m.root, m.bones, 1 + POSE_EVERY.s, 1.01)
    expect(foot(m).distanceTo(at)).toBeLessThan(1e-9)
  })
  it('nothing in between after a seek, nor across a jump', () => {
    const h = new HalfRate(), m = man()
    pose(m, 1); h.posed(m, m.root, m.bones, 1, 1)
    h.drop(m)
    expect(h.covers(m, 1)).toBe(false)
    expect(h.wake(m)).toBe(null)
    h.posed(m, m.root, m.bones, 1, 1)
    m.root.position.x = 60; h.posed(m, m.root, m.bones, 1.05, 1.02)
    expect(m.root.position.x).toBe(60)
  })
  it('the men take turns', () => {
    const at = [0, 1, 2].map((k) => HalfRate.next(10, k / 3))
    expect(new Set(at.map((t) => t.toFixed(3))).size).toBe(3)
    for (const t of at) { expect(t - 10).toBeGreaterThan(POSE_EVERY.s * 0.2 - 1e-6); expect(t - 10).toBeLessThan(POSE_EVERY.s * 1.2 + 1e-6) }
  })
})

describe('its switch', () => {
  const run = (s: HalfRateSwitch, gap: (i: number) => number, n: number): boolean => { let on = false; for (let i = 0; i < n; i++) on = s.step(gap(i)); return on }
  it('off while the game holds a 60 Hz screen, on when it drops pictures, off again once it holds', () => {
    const s = new HalfRateSwitch()
    expect(run(s, () => 1 / 60, 300)).toBe(false)
    expect(run(s, (i) => (i % 2 ? 1 / 60 : 1 / 30), 200)).toBe(true)
    expect(run(s, () => 1 / 60, 600)).toBe(false)
  })
  it('on a fast screen it asks for no more than 120', () => {
    expect(run(new HalfRateSwitch(), (i) => (i % 3 ? 2 / 240 : 1 / 240), 900)).toBe(false)
    expect(run(new HalfRateSwitch(), (i) => (i % 3 ? 5 / 240 : 3 / 240), 900)).toBe(true)
  })
})
