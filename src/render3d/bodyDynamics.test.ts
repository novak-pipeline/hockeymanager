import { describe, it, expect } from 'vitest'
import { BODY_DYN, newBodyDyn, stepBodyDyn } from './bodyDynamics'

const run = (s: ReturnType<typeof newBodyDyn>, secs: number, v: (t: number) => [number, number], angle = 0, dt = 1 / 60): { maxPitch: number; minPitch: number; maxRoll: number } => {
  let maxPitch = -9
  let minPitch = 9
  let maxRoll = -9
  for (let t = 0; t < secs; t += dt) {
    const [vx, vz] = v(t)
    stepBodyDyn(s, vx, vz, angle, dt)
    maxPitch = Math.max(maxPitch, s.pitch)
    minPitch = Math.min(minPitch, s.pitch)
    maxRoll = Math.max(maxRoll, s.roll)
  }
  return { maxPitch, minPitch, maxRoll }
}

describe('body dynamics (the torso thrown by a change of speed)', () => {
  it('a steady skate leaves the torso alone', () => {
    const s = newBodyDyn()
    const r = run(s, 3, () => [0, 20])
    expect(Math.abs(r.maxPitch)).toBeLessThan(1e-6)
    expect(Math.abs(s.roll)).toBeLessThan(1e-6)
  })

  it('a hard start throws him forward, past its rest and back to zero', () => {
    const s = newBodyDyn()
    const r = run(s, 0.6, (t) => [0, Math.min(20, t * 40)])
    expect(r.maxPitch).toBeGreaterThan(0.08)
    expect(r.maxPitch).toBeLessThanOrEqual(BODY_DYN.max * 1.3)
    run(s, 4, () => [0, 20])
    expect(Math.abs(s.pitch)).toBeLessThan(0.01)
  })

  it('a stop throws him back, a cut to his left rolls him left', () => {
    const s = newBodyDyn()
    run(s, 1, () => [0, 20])
    expect(run(s, 0.5, (t) => [0, Math.max(0, 20 - t * 60)]).minPitch).toBeLessThan(-0.08)
    const c = newBodyDyn()
    run(c, 1, () => [0, 20])
    // his left is +x when he faces +z
    expect(run(c, 0.4, (t) => [Math.min(12, t * 40), 20]).maxRoll).toBeGreaterThan(0.08)
  })

  it('a teleport and a paused frame move nothing; a long frame stays bounded', () => {
    const s = newBodyDyn()
    stepBodyDyn(s, 0, 0, 0, 1 / 60)
    stepBodyDyn(s, 0, 500, 0, 1 / 60)
    expect(s.pitch).toBe(0)
    stepBodyDyn(s, 0, 500, 0, 0)
    expect(s.pitch).toBe(0)
    stepBodyDyn(s, 0, 520, 0, 0.5)
    expect(Math.abs(s.pitch)).toBeLessThanOrEqual(BODY_DYN.max * 1.3)
  })
})
