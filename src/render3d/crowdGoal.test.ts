import { describe, expect, it } from 'vitest'
import { crowdUniforms, fanAfterGoal } from './crowdImpostor'

/** When each of 2,000 fans is up (seconds after the goal), and when he is down again. */
const fans = Array.from({ length: 2000 }, (_, i) => (i + 0.5) / 2000)
const upAt = (h: number, happy: boolean): number | null => {
  for (let s = 0; s < 20; s += 0.05) if (fanAfterGoal(h, s, happy).up > 0.5) return s
  return null
}

describe('the crowd after a goal', () => {
  it('gets up one by one over a second and more, and sits down one by one', () => {
    const t = fans.map((h) => upAt(h, true)).filter((q): q is number => q !== null).sort((a, b) => a - b)
    const q = (k: number): number => t[Math.floor(t.length * k)]!
    expect(t.length / fans.length).toBeGreaterThan(0.7)
    expect(t.length / fans.length).toBeLessThan(0.9)
    expect(q(0.9) - q(0.1)).toBeGreaterThan(1.2)
    const up = (s: number): number => fans.filter((h) => fanAfterGoal(h, s, true).up > 0.5).length / fans.length
    expect(up(0.2)).toBe(0)
    expect(up(5)).toBeGreaterThan(0.7)
    expect(up(11)).toBeGreaterThan(0.25)
    expect(up(11)).toBeLessThan(0.6)
    expect(up(17)).toBe(0)
  })
  it('shows several ways of doing it at once, and never most of them in one pose', () => {
    for (const s of [3, 5, 7]) {
      const n = new Map<number, number>()
      for (const h of fans) { const p = fanAfterGoal(h, s, true).pose; n.set(p, (n.get(p) ?? 0) + 1) }
      expect(n.size).toBeGreaterThanOrEqual(4)
      expect(Math.max(...n.values()) / fans.length).toBeLessThan(0.6)
    }
  })
  it('the side that let it in slumps: nobody cheers or claps, some have their hands on their heads', () => {
    for (const s of [1, 3, 6, 9]) for (const h of fans) expect([0, 4, 5]).toContain(fanAfterGoal(h, s, false).pose)
    const at3 = fans.map((h) => fanAfterGoal(h, 3, false).pose)
    expect(at3.filter((p) => p === 5).length / fans.length).toBeGreaterThan(0.45)
    expect(at3.filter((p) => p === 4).length / fans.length).toBeGreaterThan(0.1)
  })
})

it('puts no light of a show on anybody until there is one', () => {
  const u = crowdUniforms(1)
  expect(u.uPre.value.toArray()).toEqual([0, 0, 0, 0])
  expect(u.uShow.value.toArray()).toEqual([0, 0, 0, 0])
})
