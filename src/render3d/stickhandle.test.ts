import { describe, expect, it } from 'vitest'
import { HANDLE, stickhandle, wantHandle } from './stickhandle'
import { CARRY_DRAW } from './math'

const DT = 1 / 120
const run = (amt: number, simX = 0.9) => Array.from({ length: 1200 }, (_, i) => stickhandle('p7', i * DT, simX, 2.9, amt))

describe('stickhandling', () => {
  it('takes the puck from forehand to backhand and back, near the sim puck', () => {
    const xs = run(1).map((s) => s.puck.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1.2)
    for (const s of run(1)) expect(Math.hypot(s.puck.x - 0.9, s.puck.z - 2.9)).toBeLessThanOrEqual(CARRY_DRAW.maxOff + 1e-9)
  })
  it('pushes from behind the puck, and hops over it to change sides', () => {
    const s = run(1)
    let right = 0
    let moving = 0
    for (let i = 1; i < s.length; i++) {
      const v = (s[i]!.puck.x - s[i - 1]!.puck.x) / DT
      if (Math.abs(v) > 3) { moving++; if (s[i]!.blade * v < 0) right++ }
      // level with the puck only when it is over the top of it
      if (Math.abs(s[i]!.blade) < 0.05) expect(s[i]!.lift).toBeGreaterThan(0.09)
      if (Math.abs(s[i]!.blade) > 0.17) expect(s[i]!.lift).toBeLessThan(0.02)
    }
    expect(moving).toBeGreaterThan(300)
    expect(right / moving).toBeGreaterThan(0.95)
  })
  it('is the plain carry when he settles it, and when the puck is out at his side', () => {
    for (const s of [...run(0), ...run(1, 3)]) expect([s.blade, s.lift]).toEqual([0, 0])
  })
  it('keeps it closer with a man on him or at full stride', () => {
    expect(wantHandle(8, 0, 30)).toBe(1)
    expect(wantHandle(26, 1, 30)).toBeCloseTo(HANDLE.sprint)
    expect(wantHandle(8, 0, 2)).toBeCloseTo(HANDLE.tight)
  })
  it('says which side the puck is on, for his body, and nothing in a plain carry', () => {
    const at = (amt: number) => Array.from({ length: 240 }, (_, i) => stickhandle('p1', 40 + i / 60, 0.95, 2.4, amt))
    expect(at(0).every((s) => s.across === 0)).toBe(true)
    const on = at(1)
    expect(Math.max(...on.map((s) => s.across))).toBeGreaterThan(0.9)
    expect(Math.min(...on.map((s) => s.across))).toBeLessThan(-0.9)
    const step = on.slice(1).map((s, i) => Math.abs(s.across - on[i].across))
    expect(Math.max(...step)).toBeLessThan(0.2)
  })
})
