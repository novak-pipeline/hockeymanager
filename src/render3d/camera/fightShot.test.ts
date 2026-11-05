import { describe, expect, it } from 'vitest'
import { FIGHT_CLEAR, fightCloseUpPose, lensClearance } from './cuts'

/** The angle (deg) between the lens's line of sight and the line between the two men. */
function sightAngle(ax: number, az: number, bx: number, bz: number, p: { px: number; pz: number; lx: number; lz: number }): number {
  const sx = p.lx - p.px
  const sz = p.lz - p.pz
  const ux = bx - ax
  const uz = bz - az
  const c = Math.abs(sx * ux + sz * uz) / (Math.hypot(sx, sz) * Math.hypot(ux, uz))
  return (Math.acos(Math.min(1, c)) * 180) / Math.PI
}

describe('fight close-up (owner reel 2026-11: the lens behind Domi hid Zadorov)', () => {
  it('stands side-on to a pair lined up toward the broadcast side', () => {
    // the reel's case: the two men one behind the other along z
    const { pose } = fightCloseUpPose(20, 5, 20, 9)
    expect(sightAngle(20, 5, 20, 9, pose)).toBeGreaterThan(80)
    expect(Math.abs(pose.pz - 7)).toBeLessThan(1) // level with them across the ice
  })
  it('takes the broadcast side when it can, and keeps its side', () => {
    const r = fightCloseUpPose(-10, 0, -6, 0)
    expect(r.pose.pz).toBeLessThan(0)
    expect(sightAngle(-10, 0, -6, 0, r.pose)).toBeGreaterThan(85)
    const kept = fightCloseUpPose(-10, 0, -6, 0, -1)
    expect(kept.side).toBe(-1)
    expect(kept.pose.pz).toBeGreaterThan(0)
  })
  it('never puts the lens in the boards: near the near boards it shoots from the ice side, in a corner it comes closer', () => {
    const near = fightCloseUpPose(0, -36, 4, -36)
    expect(near.pose.pz).toBeGreaterThan(-40)
    expect(sightAngle(0, -36, 4, -36, near.pose)).toBeGreaterThan(80)
    const corner = fightCloseUpPose(85, -30, 88, -27)
    expect(Math.abs(corner.pose.px)).toBeLessThan(97)
    expect(Math.abs(corner.pose.pz)).toBeLessThan(41)
  })
  it('keeps every other body clear of the lens (owner reel 2026-11b #81: a helmet filled the corner)', () => {
    const base = fightCloseUpPose(-10, 0, -6, 0)
    // a man standing just in front of the side-on lens, between it and the pair
    const man = { x: base.pose.px + 1, z: base.pose.pz + 3 }
    const r = fightCloseUpPose(-10, 0, -6, 0, base.side, { bodies: [man] })
    expect(lensClearance(r.pose.px, r.pose.py, r.pose.pz, [man])).toBeGreaterThanOrEqual(FIGHT_CLEAR.ft)
    expect(r.side).toBe(base.side) // it never swings round to the other side
    expect(sightAngle(-10, 0, -6, 0, r.pose)).toBeGreaterThan(50) // still side-on enough: neither man hides the other
    // and it stays where it went while that lens is clear (no hunting)
    const again = fightCloseUpPose(-10, 0, -6, 0, r.side, { bodies: [{ x: man.x + 0.5, z: man.z }], prefer: r.lens })
    expect(again.lens).toEqual(r.lens)
    // nobody near: the plain side-on lens
    const free = fightCloseUpPose(-10, 0, -6, 0, base.side, { bodies: [{ x: 60, z: 30 }] })
    expect(free.lens).toEqual({ arc: 0, back: 0, lift: 0 })
  })
  it('an eased lens stands exactly where it is asked to', () => {
    const r = fightCloseUpPose(-10, 0, -6, 0, 1, { at: { arc: 6, back: 2, lift: 1 } })
    expect(r.lens).toEqual({ arc: 6, back: 2, lift: 1 })
    expect(r.pose.py).toBeCloseTo(7.2, 5)
  })
})
