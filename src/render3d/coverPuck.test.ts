import { describe, expect, it } from 'vitest'
import { coverBody, newCover, stepCover } from './coverPuck'

const run = (secs: number, at: (t: number) => { can: boolean; foeFt: number; foe: number }) => {
  const s = newCover(), out: { t: number; w: number; turn: number }[] = []
  stepCover(s, at(0), 1 / 60)
  for (let t = 0; t < secs; t += 1 / 60) { stepCover(s, at(t), 1 / 60); out.push({ t, w: s.w[0], turn: coverBody(s.side[0]).turn * s.w[0] }) }
  return out
}

describe('coverPuck', () => {
  it('puts his back to a man beside him, either side, over more than a sixth of a second', () => {
    const l = run(1, () => ({ can: true, foeFt: 3.5, foe: -Math.PI / 2 })), r = run(1, () => ({ can: true, foeFt: 3.5, foe: Math.PI / 2 }))
    expect(l.at(-1)!.turn).toBeGreaterThan(0.35)
    expect(r.at(-1)!.turn).toBeLessThan(-0.35)
    expect(l.find((q) => q.w > 0.8)!.t).toBeGreaterThan(0.16)
  })
  it('holds the turn when the man drops off, and comes out of it over more than a second', () => {
    const q = run(4, (t) => ({ can: true, foeFt: t < 1 ? 4 : 12, foe: 1.3 }))
    expect(q.find((x) => x.t > 2)!.w).toBeGreaterThan(0.9)
    expect(q.find((x) => x.t > 2.6)!.w).toBeGreaterThan(0.4)
    expect(q.at(-1)!.w).toBeLessThan(0.25)
  })
  it('leaves a man alone with room about him', () => expect(Math.max(...run(1, () => ({ can: true, foeFt: 9, foe: 1 })).map((q) => q.w))).toBeLessThan(0.01))
  it('does not start and stop as the gap goes in and out', () => {
    const q = run(4, (t) => ({ can: true, foeFt: 5.5 + 1.2 * Math.sin(t * 5), foe: 1.2 })).filter((x) => x.t > 1.5)
    expect(Math.min(...q.map((x) => x.w))).toBeGreaterThan(0.95)
  })
  it('does not rock with a man who changes sides twice a second', () => {
    const q = run(4, (t) => ({ can: true, foeFt: 4, foe: Math.sin(t * 2 * Math.PI * 2) * 1.2 })).filter((x) => x.t > 1).map((x) => x.turn)
    expect(Math.max(...q) - Math.min(...q)).toBeLessThan(0.2)
  })
})
