import { describe, expect, it } from 'vitest'
import { idleAt, idleW, kneesPose, lookYaw, tapLift, type IdleSense } from './idleLife'

const live: IdleSense = { open: false, dead: false, busy: false, speedFt: 15, foeFt: 12 }
/** Every cue a man starts in ten minutes seen at 30 Hz. */
const cues = (id: string, s: IdleSense) => { const out = []; let until = -1; for (let t = 0; t < 600; t += 1 / 30) { if (t < until) continue; const c = idleAt(id, t, s); if (c) { out.push(c); until = c.t0 + c.dur } } return out }

describe('small life off the puck', () => {
  it('never while the puck is his or coming to him', () => {
    for (let i = 0; i < 20; i++) expect(cues('p' + i, { ...live, open: true, busy: true })).toEqual([])
  })
  it('asks for the puck when he is open, looks round when he is not, leans on his knees when play is dead', () => {
    expect(new Set(cues('p3', { ...live, open: true }).map((c) => c.kind))).toContain('tap')
    expect(new Set(cues('p3', live).map((c) => c.kind))).toEqual(new Set(['look']))
    expect(new Set(cues('p3', { ...live, dead: true, speedFt: 1 }).map((c) => c.kind))).toEqual(new Set(['knees']))
    expect(cues('p3', { ...live, dead: true, speedFt: 12 })).toEqual([])
  })
  it('is now and then, not all the time, and no two men do it together', () => {
    const all = Array.from({ length: 20 }, (_, i) => cues('p' + i, { ...live, open: true }))
    for (const c of all) { expect(c.length).toBeGreaterThan(20); expect(c.length).toBeLessThan(100) }
    let near = 0, n = 0
    for (const a of all[0]!) for (const b of all[1]!) { n++; if (Math.abs(a.t0 - b.t0) < 0.2) near++ }
    expect(near / n).toBeLessThan(0.02)
  })
  it('comes in and goes out from nothing, the blade on the ice at both ends', () => {
    for (const s of [{ ...live, open: true }, live, { ...live, dead: true, speedFt: 0 }]) for (const c of cues('p7', s)) {
      expect(idleW(c, 0)).toBe(0)
      expect(idleW(c, c.dur)).toBe(0)
      expect(Math.abs(lookYaw(c, c.dur / 2).head)).toBeLessThan(1.2)
    }
    expect(tapLift(0, 0.95)).toBe(0)
    expect(tapLift(0.95, 0.95)).toBe(0)
    expect(Math.max(...Array.from({ length: 60 }, (_, i) => tapLift((i / 60) * 0.95, 0.95)))).toBeGreaterThan(0.6)
    expect(kneesPose(1).trunk[1]).toBeGreaterThan(1)
  })
})
