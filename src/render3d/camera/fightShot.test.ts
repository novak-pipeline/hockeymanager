import { describe, expect, it } from 'vitest'
import { fightPush, lensBlocked, markedPose, FIGHT_CLEAR, FIGHT_FITS_FT, fightAxisStep, fightCloseUpPose, fightCutNow, fightNormal, fightSideKept, FIGHT_TURN, fightHidden, lensClearance } from './cuts'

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
  it('comes up only when both men are in it, or at the square-up (it opened on the empty ice between them)', () => {
    // two men a gap apart, arms out: how far out of the middle of the picture the farther hand is (1 = its edge)
    const reach = (gap: number): number => {
      const { pose } = fightCloseUpPose(-gap / 2, 0, gap / 2, 0)
      return (gap / 2 + 2.5) / (Math.hypot(pose.px - pose.lx, pose.pz - pose.lz) * Math.tan((pose.fov * Math.PI) / 360) * (16 / 9))
    }
    expect(reach(FIGHT_FITS_FT)).toBeLessThan(0.95)
    expect(fightCutNow(0.7, 25, 2.6, 30)).toBe(false)
    expect(fightCutNow(1.6, FIGHT_FITS_FT - 0.1, 2.6, 30)).toBe(true)
    expect(fightCutNow(2.6, 25, 2.6, 30)).toBe(true)
    expect(fightCutNow(0.3, 4, 2.6, 30)).toBe(false) // (the gloves come off in the wide picture)
    expect(fightCutNow(30, 4, 2.6, 30)).toBe(false)
    // a third man in front of one of them: it waits for him, but never into the first grab (0.9 s after the square-up at the soonest)
    expect(fightCutNow(1.6, 8, 2.6, 30, () => true)).toBe(false)
    expect(fightCutNow(2.7, 8, 2.6, 30, () => true)).toBe(false)
    expect(fightCutNow(3.25, 8, 2.6, 30, () => true)).toBe(true)
    const a = { x: -4, z: 0 }
    const b = { x: 4, z: 0 }
    expect(fightHidden(a, b, [])).toBe(false)
    // (one man in front: the lens itself goes to a stand past him since 2026-12-30; a row of men leaves it none)
    expect(fightHidden(a, b, [{ x: 4, z: -6 }])).toBe(false)
    expect(fightHidden(a, b, Array.from({ length: 24 }, (_, i) => ({ x: 4 + 8 * Math.cos(i * Math.PI / 12), z: 8 * Math.sin(i * Math.PI / 12) })))).toBe(true)
    expect(fightHidden(a, b, [{ x: 4, z: 6 }])).toBe(false) // behind him
    expect(fightHidden(a, b, [{ x: 12, z: -6 }])).toBe(false) // beside them
  })
  it('stays where it is while the pair turns all the way round (it flew to the other side as they lined up across the ice)', () => {
    let side: 1 | -1 | undefined
    let n: { x: number; z: number } | undefined
    let was: { px: number; pz: number } | null = null
    for (let deg = 0; deg <= 360; deg += 2) {
      const ux = Math.cos((deg * Math.PI) / 180), uz = Math.sin((deg * Math.PI) / 180)
      const now = fightNormal(ux, uz)
      side = fightSideKept(side, n, now)
      n = now
      const r = fightCloseUpPose(-ux * 2, -uz * 2, ux * 2, uz * 2, side)
      side = r.side
      // (2 degrees of turn is 0.7 ft of its way round them)
      if (was) expect(Math.hypot(r.pose.px - was.px, r.pose.pz - was.pz), `at ${deg} deg`).toBeLessThan(1)
      was = r.pose
    }
  })
  it('goes round the pair no faster than its aim can follow (it left them out of the picture for a second)', () => {
    // 30 deg/s: what the play cameras' aim is held to (MAX_CAM_YAW_RATE); the drift round them is 2 deg/s
    expect(FIGHT_TURN.axis + FIGHT_TURN.arc + 2).toBeLessThan(30)
    let u = { x: 1, z: 0 }
    for (let i = 0; i < 30; i++) {
      const next = fightAxisStep(u, { x: 0.1, z: 1 }, 1 - Math.exp(-1 / 30 / 1.2), FIGHT_TURN.axis / 30)
      expect((Math.acos(Math.min(1, u.x * next.x + u.z * next.z)) * 180) / Math.PI).toBeLessThan(FIGHT_TURN.axis / 30 + 1e-3)
      u = next
    }
    expect((Math.atan2(u.z, u.x) * 180) / Math.PI).toBeCloseTo(FIGHT_TURN.axis, 0)
    // no head or tail: the same line named from its other end is no turn
    expect(fightAxisStep({ x: 1, z: 0 }, { x: -1, z: 0 }, 1, 90).x).toBeCloseTo(1, 6)
  })
  it('makes the smallest move that clears a man, not the whole way round its arc', () => {
    const at = { arc: 24, back: 0, lift: 0 }
    const stood = fightCloseUpPose(-10, 0, -6, 0, 1, { at })
    const man = { x: stood.pose.px + 3, z: stood.pose.pz + 4 }
    const r = fightCloseUpPose(-10, 0, -6, 0, 1, { bodies: [man], prefer: at })
    expect(lensClearance(r.pose.px, r.pose.py, r.pose.pz, [man])).toBeGreaterThanOrEqual(FIGHT_CLEAR.ft)
    expect(Math.abs(r.lens.arc - at.arc)).toBeLessThanOrEqual(24)
  })
  it('an eased lens stands exactly where it is asked to', () => {
    const r = fightCloseUpPose(-10, 0, -6, 0, 1, { at: { arc: 6, back: 2, lift: 1 } })
    expect(r.lens).toEqual({ arc: 6, back: 2, lift: 1 })
    expect(r.pose.py).toBeCloseTo(7.2, 5)
  })
})

describe('what a fight leaves on a face can be read', () => {
  it('the lens goes to a stand from which nobody hides either man', () => {
    const man = { x: -9, z: -10 }, a = { x: -10, z: 0 }, b = { x: -6, z: 0 }
    const r = fightCloseUpPose(a.x, a.z, b.x, b.z, undefined, { bodies: [man] })
    expect(lensBlocked(r.pose.px, r.pose.pz, [a, b], [man])).toBe(false)
  })
  it('it moves in once they have hold of each other and out again at the end', () => {
    expect(fightPush(2, 3, 12)).toBe(0)
    expect(fightPush(8, 3, 12)).toBe(1)
    expect(fightPush(13, 3, 12)).toBe(0)
  })
  it('the marked man is seen from the front, on the side he was hit, past the linesman', () => {
    // he looks along +z; his left is +x
    const r = markedPose(0, 5.6, 0, 0, 1, [])!
    expect(r.pose.pz).toBeGreaterThan(4)
    expect(r.pose.px).toBeGreaterThan(2)
    const officer = { x: r.pose.px / 2, z: r.pose.pz / 2 }, q = markedPose(0, 5.6, 0, 0, 1, [officer])!
    expect(lensBlocked(q.pose.px, q.pose.pz, [{ x: 0, z: 0 }], [officer], 1.1)).toBe(false)
  })
})
