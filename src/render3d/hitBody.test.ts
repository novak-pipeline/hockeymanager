import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { skaterPose } from './pose'
import { bendEnd, bendRig, checkClearance, closingOf, glassRoom, hitBend, hitterBend, joltOf, MEET, meetShare, meetShift, meetTime, throwOf } from './hitBody'

it('opens only the residual chest overlap during a check', () => {
  expect(checkClearance(2, 0)).toBe(0)
  expect(checkClearance(0, 0)).toBeCloseTo(1.1)
  expect(checkClearance(1, 0)).toBeCloseTo(0.62)
  expect(checkClearance(1, -0.12)).toBeCloseTo(checkClearance(1, 0.12))
  expect(checkClearance(1, 0.12)).toBeCloseTo(0.31)
  expect(checkClearance(1, 0.2)).toBe(0)
})

it('a hitter the stream has feet from his man skates there: no faster than a man, however far it is', () => {
  // (skating 5, 15 and 22 ft/s along x towards a meeting place 1, 3 and 6 ft further on than he will be)
  for (const v of [5, 15, 22]) for (const off of [1, 3, 6]) {
    const at = (d: number) => ({ x: -v * d, z: 0 })
    const T = meetTime(at, () => ({ x: off, z: 0 }))
    let was: number | null = null, top = 0
    for (let u = -1.5; u <= 0; u += 1 / 60) {
      const x = v * u, now = x + off * meetShare(u, T, T)
      if (was !== null) top = Math.max(top, (now - was) * 60)
      was = now
    }
    expect(top, `${v} ft/s, ${off} ft`).toBeLessThan(MEET.topFt + 1.5)
    expect(meetShare(0, T, T)).toBe(1)
    expect(meetShare(-MEET.holdS - T, T, T)).toBe(0)
  }
})

it('after the contact he skates on at his own speed: letting him go adds or takes off little', () => {
  const v = 20, off = { x: -1.2, z: 0 }, T = meetTime((d) => ({ x: v * d, z: 0 }), () => off, MEET.outFt)
  let was: number | null = null, lo = Infinity, hi = 0
  for (let u = 0; u <= 1.5; u += 1 / 60) {
    const now = v * u + off.x * meetShare(u, T, T)
    if (was !== null) { lo = Math.min(lo, (now - was) * 60); hi = Math.max(hi, (now - was) * 60) }
    was = now
  }
  expect(lo).toBeGreaterThan(v - 0.01)
  expect(hi).toBeLessThan(v + MEET.outFt + 0.5)
})

const hit = (force: number, over = {}) => ({ force, knockdown: false, battle: false, ...over })
const peak = (f: number): number => Math.max(...Array.from({ length: 60 }, (_, i) => hitBend(i / 30, hit(f))?.lean ?? 0))

describe('checks read from the broadcast camera', () => {
  it('the man hit goes further the harder the hit, starts from nothing and comes all the way back', () => {
    expect(peak(0.1)).toBeLessThan(peak(0.3))
    expect(peak(0.3)).toBeLessThan(peak(0.6))
    expect(hitBend(0, hit(0.5))).toBeNull()
    expect(hitBend(0.01, hit(0.5))!.lean).toBeLessThan(0.02)
    expect(hitBend(bendEnd(0.5) - 0.01, hit(0.5))!.lean).toBeLessThan(0.02)
    expect(hitBend(0.2, hit(1, { knockdown: true }))).toBeNull() // the ragdoll's
  })

  it('the hitter sinks before contact, and has come up through it after', () => {
    const before = hitterBend(-0.15, hit(0.5))!
    const after = hitterBend(0.12, hit(0.5))!
    expect(before.drop).toBeGreaterThan(0.3)
    expect(before.lean).toBeLessThan(0)
    expect(after.drop).toBeLessThan(before.drop)
    expect(after.lean).toBeGreaterThan(0.08)
  })

  it('the speed they met at decides it: head on beats chasing him down, and a glide is nothing to the hitter', () => {
    const v = (vBy: number, vOn: number) => ({ ...hit(0.6), vBy, vOn })
    expect(closingOf(v(18, -12))).toBe(30)
    expect(closingOf(v(18, 12))).toBe(6)
    expect(joltOf(v(18, -12))).toBeGreaterThan(0.7)
    expect(joltOf(v(6, 3))).toBe(0)
    expect(joltOf({ ...v(20, -10), battle: true })).toBe(0)
    expect(throwOf(v(20, -14))).toBeGreaterThan(1.2 * throwOf(v(10, -2)))
  })

  it('the hitter is stopped by it: his trunk whips on, then he is knocked back off his man, and he settles', () => {
    const hard = { ...hit(0.8), vBy: 22, vOn: -8 }
    const soft = { ...hit(0.8), vBy: 8, vOn: 4 }
    expect(hitterBend(0.09, hard)!.lean).toBeGreaterThan(hitterBend(0.09, soft)!.lean + 0.15)
    expect(hitterBend(0.28, hard)!.shift).toBeLessThan(-0.4)
    expect(hitterBend(0.28, hard)!.lean).toBeLessThan(0)
    expect(hitterBend(0.28, soft)!.shift).toBeCloseTo(0)
    expect(Math.abs(hitterBend(0.69, hard)!.shift)).toBeLessThan(0.01)
    for (let i = -40; i < 60; i++) {
      const a = hitterBend(i / 60, hard), b = hitterBend((i + 1) / 60, hard)
      expect(Math.abs((b?.lean ?? 0) - (a?.lean ?? 0))).toBeLessThan(0.12)
      expect(Math.abs((b?.shift ?? 0) - (a?.shift ?? 0))).toBeLessThan(0.12)
    }
  })

  it('no step in it: 60 frames a second never moves the trunk more than a few degrees a frame', () => {
    for (const f of [0.1, 0.5, 1]) for (let i = -40; i < 100; i++) {
      for (const g of [(u: number) => hitterBend(u, hit(f)), (u: number) => hitBend(u, hit(f))]) {
        const a = g(i / 60)
        const b = g((i + 1) / 60)
        expect(Math.abs((b?.lean ?? 0) - (a?.lean ?? 0))).toBeLessThan(0.25)
        expect(Math.abs((b?.shift ?? 0) - (a?.shift ?? 0))).toBeLessThan(0.25)
      }
    }
  })

  it('bends the trunk along the push over planted skates, whichever way he faces', () => {
    for (const facing of [0, 1.3, -2.4]) {
      const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
      rig.apply(0, 0, facing, skaterPose(0, 0, 0), { mode: 'carry' })
      rig.root.updateMatrixWorld(true)
      const at = (b: 'neck' | 'foot_L' | 'foot_R') => rig.bones[b].getWorldPosition(new THREE.Vector3())
      const n0 = at('neck')
      const l0 = at('foot_L')
      bendRig(rig, 0.6, 0.8, { lean: 0.5, shift: 0.4, drop: 0.2, widen: 0 })
      const d = at('neck').sub(n0)
      expect((d.x * 0.6 + d.z * 0.8) / Math.hypot(d.x, d.z)).toBeGreaterThan(0.97)
      expect(d.x * 0.6 + d.z * 0.8).toBeGreaterThan(0.8)
      expect(at('foot_L').distanceTo(l0)).toBeLessThan(0.15)
    }
  })

  it('the hitter meets his man chest to chest: held off when too close, up to him when short, only round contact', () => {
    expect(meetShift(0.5, 0)).toBeLessThan(-0.4)
    expect(meetShift(1.7, 0)).toBeGreaterThan(0.3)
    expect(Math.abs(meetShift(5, 0))).toBeLessThanOrEqual(0.7)
    expect(Math.abs(meetShift(0.5, -0.4))).toBe(0)
  })

  it('stops at the glass', () => {
    const b = { lean: 0.6, shift: 0.5, drop: 0.2, widen: 0 }
    expect(glassRoom(0, 0, 0, 1, b)).toEqual({ x: 0, z: 1 })
    expect(glassRoom(0, 40.5, 0, -1, b).z).toBe(-1) // away from it
    expect(glassRoom(0, 40.5, 0, 1, b).z).toBeLessThan(0.75)
    const along = glassRoom(0, 40.5, 0.6, 0.8, b)
    expect(along.x).toBeCloseTo(0.6) // along the wall he still goes
    expect(along.z).toBeLessThan(0.78)
  })
})
