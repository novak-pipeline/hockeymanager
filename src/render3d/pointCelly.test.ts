import { describe, expect, it } from 'vitest'
import { elbowOf, POINT, pointArm, pointBody, pointOut, tamePoint } from './pointCelly'
import { restBonePositions } from './athlete'
import type { BakedClip } from './gltfAthlete'

describe('the point', () => {
  it('never opens the elbow or lifts the glove to the shoulder', () => {
    const rest = restBonePositions(false)
    const a = rest.upperarm_L.y - rest.forearm_L.y || 1, b = 1.3
    for (let yaw = -3; yaw <= 3; yaw += 0.25) for (let jab = 0; jab <= 1.01; jab += 0.1) for (const side of [1, -1] as const) {
      const { upper, fore } = pointArm(yaw, side, jab)
      expect(elbowOf(upper, fore)).toBeLessThan(POINT.open)
      expect(elbowOf(upper, fore)).toBeGreaterThan(65)
      expect(upper.y * Math.abs(a) + fore.y * b).toBeLessThan(-POINT.under)
    }
  })
  it('has his eyes on the man all the time the finger is out, wherever he is', () => {
    for (let aim = -Math.PI + 0.01; aim < Math.PI; aim += 0.2) for (let t = POINT.on; t <= POINT.off; t += 0.05) {
      const p = pointBody(t, aim)
      if (Math.abs(aim) < 2.9) expect(Math.abs(p.look[0]! - aim)).toBeLessThan(0.45)
      expect(Math.abs(p.chest)).toBeLessThanOrEqual(POINT.chest + POINT.spin + 1e-9)
    }
  })
  it('moves without a step', () => {
    for (let t = POINT.start; t < POINT.end; t += 1 / 60) {
      expect(Math.abs(pointOut(t + 1 / 60).w - pointOut(t).w)).toBeLessThan(0.1)
      const p = pointBody(t, 2.2), q = pointBody(t + 1 / 60, 2.2)
      expect(Math.abs(p.look[0]! - q.look[0]!)).toBeLessThan(0.2)
    }
  })
  it('holds the free arm of the old clip down', () => {
    const q = Float32Array.from([0, 0, 0, 1, 1, 0, 0, 0])
    const clip = { name: 'celly_point', samples: 2, duration: 1, rot: { upperarm_L: q, upperarm_R: q }, pos: {} } as unknown as BakedClip
    const out = tamePoint(new Map([['celly_point', clip]])).get('celly_point')!
    expect([...out.rot.upperarm_L!]).toEqual([0, 0, 0, 1, 0, 0, 0, 1])
    expect(out.rot.upperarm_R).toBe(q)
    expect([...q]).toEqual([0, 0, 0, 1, 1, 0, 0, 0])
  })
})
