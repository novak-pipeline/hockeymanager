import { describe, expect, it } from 'vitest'
import type { GameEvent } from '@domain'
import { PuckPath } from './puckPath'
import { HANDLE, handleSwing } from './stickhandle'
import { CARRY_DRAW } from './math'

/** A carry with the puck swung `half` ft each way about 0.6 less the sim's own 0.9, a frame every 0.23 s. */
const carry = (half: number, id = 'p7'): PuckPath => new PuckPath(Array.from({ length: 40 }, (_, i) => ({
  type: 'frame', period: 1, t: 10 + i * 0.23, puckCarrier: id, puckSway: -0.3 + half * Math.sin((2 * Math.PI * i * 0.23) / 1.1),
})) as unknown as GameEvent[])
const DT = 1 / 120
const T0 = 12
const run = (p: PuckPath, amt = 1) => Array.from({ length: 600 }, (_, i) => {
  const t = T0 + i * DT
  const now = p.at('p7', t)!
  const simX = 0.9 + now.line
  return { t, now, simX, h: handleSwing('p7', t, simX, 2.6, now, now, p.at('p7', t + HANDLE.overS)!, amt) }
})

describe('the carried puck side to side', () => {
  it('goes through the frames, with round turns between them', () => {
    const p = carry(0.85)
    for (let i = 5; i < 30; i++) { const s = p.at('p7', 10 + i * 0.23 + 1e-6)!; expect(s.at).toBeCloseTo(s.line, 3) }
    const v = run(p).map((r) => r.now.v)
    expect(Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i]!)))).toBeLessThan(0.9)
  })
  it('is only for the man who has it, while he has it', () => {
    const p = carry(0.85)
    expect(p.at('p8', 12)).toBeNull()
    expect(p.at('p7', 30)).toBeNull()
    expect(carry(0).at('p7', 12)!.half).toBeLessThan(0.05)
  })
  it('is drawn wider than the sim has it, on his backhand and his forehand, and within the 1 ft', () => {
    const r = run(carry(0.85))
    const xs = r.map((s) => s.h.puck.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(2)
    expect(Math.min(...xs)).toBeLessThan(-0.2)
    for (const s of r) expect(Math.hypot(s.h.puck.x - s.simX, s.h.puck.z - 2.6)).toBeLessThanOrEqual(CARRY_DRAW.maxOff + 1e-9)
  })
  it('is pushed from behind, the blade going over it before each turn', () => {
    const r = run(carry(0.85))
    let behind = 0
    let moving = 0
    for (let i = 1; i < r.length; i++) {
      const v = (r[i]!.h.puck.x - r[i - 1]!.h.puck.x) / DT
      if (Math.abs(v) > 3) { moving++; if (r[i]!.h.blade * v < 0) behind++ }
      if (Math.abs(r[i]!.h.blade) < 0.03) expect(r[i]!.h.lift).toBeGreaterThan(0.09)
    }
    expect(moving).toBeGreaterThan(200)
    expect(behind / moving).toBeGreaterThan(0.95)
  })
  it('held still it is tapped, short and quick; settled before a pass it is not touched', () => {
    const xs = run(carry(0.0001)).map((s) => s.h.puck.x)
    const w = Math.max(...xs) - Math.min(...xs)
    expect(w).toBeGreaterThan(0.3)
    expect(w).toBeLessThan(0.8)
    for (const s of run(carry(0.0001), 0)) expect(Math.abs(s.h.blade) + s.h.lift).toBeLessThan(1e-6)
  })
})
