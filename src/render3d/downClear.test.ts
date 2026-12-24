import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { STAND_CLEAR, STICK_ROOM, gapOf, roomForStick, stickInside, wayClear, type Cap } from './downClear'

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)
/** A man lying along +z with his head at z = 3, and one standing at (x, z). */
const lying: Cap[] = [{ a: v(0, 0.5, 2.6), b: v(0, 0.5, 3), r: 0.38 }, { a: v(0, 0.5, 0), b: v(0, 0.5, 2.2), r: 0.5 }]
const standing = (x: number, z: number): Cap[] => [{ a: v(x, 5, z), b: v(x, 5.4, z), r: 0.38 }, { a: v(x, 3, z), b: v(x, 4.8, z), r: 0.5 }, { a: v(x, 1.6, z), b: v(x, 0.3, z), r: 0.23 }]

describe('a man on the ice keeps out of things', () => {
  it('measures the gap between two limbs, crossed or end to end', () => {
    const g = v(0, 0, 0)
    expect(gapOf(v(-1, 0, 0), v(1, 0, 0), v(0, 1, -1), v(0, 1, 1), g)).toBeCloseTo(1)
    expect(gapOf(v(0, 0, 0), v(1, 0, 0), v(3, 0, 0), v(4, 0, 0), g)).toBeCloseTo(2)
    expect(g.x).toBeCloseTo(2)
  })
  it('sends a man standing in him out to the side he is on, and leaves one beside him alone', () => {
    const off = wayClear(lying, standing(0.2, 1))
    expect(off.x).toBeGreaterThan(0.3)
    expect(Math.hypot(off.x, off.z)).toBeLessThanOrEqual(STAND_CLEAR.most + 1e-6)
    const after = wayClear(lying, standing(0.2 + off.x, 1 + off.z))
    expect(Math.hypot(after.x, after.z)).toBeLessThan(0.05)
    expect(wayClear(lying, standing(1.5, 1))).toEqual({ x: 0, z: 0 })
  })
  it('turns a stick that lies through his head off him, and leaves a clear one where it is', () => {
    const palm = v(0.9, 0.4, 0.6), len = 4.6
    const through = v(-0.9, 0, 2.2).normalize()
    const a = roomForStick(palm, through, len, lying, 0)
    expect(Math.abs(a)).toBeLessThanOrEqual(STICK_ROOM.most + STICK_ROOM.step)
    expect(stickInside(palm, through, len, lying)).toBeGreaterThan(0.3)
    expect(stickInside(palm, through.clone().applyAxisAngle(v(0, 1, 0), a), len, lying)).toBeLessThan(0.1)
    expect(roomForStick(palm, v(1, 0, 0.2).normalize(), len, lying, 0)).toBe(0)
  })
})
