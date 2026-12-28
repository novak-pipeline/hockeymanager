import { describe, expect, it } from 'vitest'
import { followLeadStep, springLeadS, springStep, type FollowLead, type Spring1D } from './math'

// The skaters' follower (rink3dRenderer updatePose): a critically damped spring
// at the 0.08 s half-life, aimed ahead along the target's own velocity. Owner
// reel 2026-11b: without the lead the drawn rig trailed a skating man by
// ~0.095 s of his speed, and the carrier's blade, bent to the sim's puck, sat
// 4.6 ft out from the drawn skates (VT28) instead of the sim's 2.3 ft.
const HL = 0.08
const DT = 1 / 60
const MAX = 40

function run(path: (t: number) => number, secs: number, lead: boolean): { pos: number[]; tgt: number[] } {
  let s: Spring1D = { pos: path(0), vel: 0 }
  let l: FollowLead | null = null
  const pos: number[] = []
  const tgt: number[] = []
  for (let i = 1; i <= secs * 60; i++) {
    const tx = path(i * DT)
    l = followLeadStep(l, tx, 0, DT, DT, MAX)
    s = springStep(s, tx + (lead ? l.vx * springLeadS(HL, DT) : 0), DT, HL)
    pos.push(s.pos)
    tgt.push(tx)
  }
  return { pos, tgt }
}

describe('follower lead: the drawn skater sits on the sim body instead of trailing it', () => {
  it('a man skating 25 ft/s: ~2.2 ft behind without the lead, on him with it', () => {
    const plain = run((t) => 25 * t, 2, false)
    const led = run((t) => 25 * t, 2, true)
    const gap = (r: { pos: number[]; tgt: number[] }) => r.tgt.at(-1)! - r.pos.at(-1)!
    expect(gap(plain)).toBeGreaterThan(2.1)
    expect(Math.abs(gap(led))).toBeLessThan(0.05)
  })
  it('a hockey stop from 25 ft/s (~40 ft/s²): overshoots by well under a foot and settles on him', () => {
    const stopAt = 1
    const path = (t: number) => (t < stopAt ? 25 * t : 25 * stopAt + 25 * Math.min(t - stopAt, 0.625) - 20 * Math.min(t - stopAt, 0.625) ** 2)
    const led = run(path, 2.5, true)
    const over = Math.max(...led.pos.map((p, i) => p - led.tgt[i]!))
    expect(over).toBeLessThan(0.6)
    expect(Math.abs(led.pos.at(-1)! - led.tgt.at(-1)!)).toBeLessThan(0.02)
  })
  it('a jump in the stream is not a velocity: no lead is thrown after it', () => {
    let l: FollowLead | null = followLeadStep(null, 0, 0, DT, DT, MAX)
    l = followLeadStep(l, 10, 0, DT, DT, MAX)
    expect(l.vx).toBe(0)
    // ... and a fast but real step is capped at a skater's top speed
    l = followLeadStep(l, 10 + 0.9, 0, DT, DT, MAX)
    expect(l.vx).toBeLessThanOrEqual(MAX)
    // a seek (dt 0) starts over
    expect(followLeadStep(l, 50, 0, 0, 0, MAX).vx).toBe(0)
  })
  it('aimed at where he will really be, no change of speed is drawn bigger than it is (his eased speed drew it a fifth bigger)', () => {
    // 15 ft/s, up and down by 4 and back once a second: he eases up and goes on, he does not stop
    const path = (t: number) => 15 * t + (4 / (2 * Math.PI)) * Math.sin(2 * Math.PI * t)
    const swing = (aim: (t: number, x: number, l: FollowLead) => number): number => {
      let s: Spring1D = { pos: 0, vel: 15 }, l: FollowLead | null = null, lo = Infinity, hi = 0
      for (let i = 1; i <= 360; i++) {
        const x = path(i * DT), was = s.pos
        l = followLeadStep(l, x, 0, DT, DT, MAX)
        s = springStep(s, aim(i * DT, x, l), DT, HL)
        if (i > 180) { lo = Math.min(lo, (s.pos - was) / DT); hi = Math.max(hi, (s.pos - was) / DT) }
      }
      return hi - lo
    }
    expect(swing((_t, x, l) => x + l.vx * springLeadS(HL, DT))).toBeGreaterThan(9)
    expect(swing((t) => path(t + springLeadS(HL, DT)))).toBeLessThan(8)
  })
})
