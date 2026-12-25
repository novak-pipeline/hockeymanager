import { describe, expect, it } from 'vitest'
import { DT } from './mover'
import { planHalf, puckAt, SHOOTING, type Drill, type HalfPlan } from './warmup'

const ids = Array.from({ length: 14 }, (_, i) => `m${i}`)
const half = (seed: number, drills: Drill[], secs = 13): HalfPlan =>
  planHalf({ ids, lefty: (id) => Number(id.slice(1)) % 3 !== 0, goalie: 'g', side: 'home', end: seed % 2 ? 1 : -1, seed, drills: drills.map((drill) => ({ drill, secs })) })

/** The closest two men come, the fastest anyone goes, the hardest anyone is thrown about. */
function measure(p: HalfPlan): { near: number; under3: number; speed: number; jerk: number; moved: number } {
  let near = 99, under3 = 0, speed = 0, jerk = 0, moved = 0
  for (let k = 0; k < p.n; k++) for (let i = 0; i < p.ids.length; i++) {
    for (let j = i + 1; j < p.ids.length; j++) {
      const d = Math.hypot(p.x[i]![k]! - p.x[j]![k]!, p.z[i]![k]! - p.z[j]![k]!)
      near = Math.min(near, d)
      if (d < 3) under3++
    }
    if (k > 1) {
      const vx = (p.x[i]![k]! - p.x[i]![k - 1]!) / DT, vz = (p.z[i]![k]! - p.z[i]![k - 1]!) / DT
      const wx = (p.x[i]![k - 1]! - p.x[i]![k - 2]!) / DT, wz = (p.z[i]![k - 1]! - p.z[i]![k - 2]!) / DT
      speed = Math.max(speed, Math.hypot(vx, vz)); jerk = Math.max(jerk, Math.hypot(vx - wx, vz - wz) / DT)
      moved += Math.hypot(vx, vz) * DT
    }
  }
  return { near, under3, speed, jerk, moved: moved / p.ids.length }
}

const EVERY = ([['laps'], ...SHOOTING.map((s) => [s]), ['laps', 'lines'], ['rush', 'horseshoe']] as Drill[][]).flatMap((d) => [1, 2, 3, 4].map((seed) => ({ name: `${d.join('+')} ${seed}`, d, p: half(seed, d) })))

describe('the warm-up', () => {
  it.each(EVERY)('$name: nobody through anybody, at a skater\'s pace', ({ d, p }) => {
    const m = measure(p)
    expect(m.under3).toBe(0)
    expect(m.near).toBeGreaterThan(3.4)
    expect(m.speed).toBeLessThan(23)
    expect(m.speed).toBeGreaterThan(14)
    expect(m.jerk).toBeLessThan(42)
    expect(m.moved).toBeGreaterThan(50)
    if (d.length === 1 && d[0] !== 'laps') expect(p.shots.filter((s) => s.t > 0).length).toBeGreaterThanOrEqual(3)
  })

  it.each(EVERY)('$name: both feet on their own half, inside the boards', ({ p }) => {
    const end = Math.sign(p.x[0]!.reduce((a, b) => a + b, 0))
    for (let i = 0; i < p.ids.length; i++) for (let k = 0; k < p.n; k++) {
      expect(p.x[i]![k]! * end).toBeGreaterThan(1.5)
      expect(Math.abs(p.z[i]![k]!)).toBeLessThan(40.6)
    }
  })

  it.each(EVERY)('$name: nobody through the goalie or his net', ({ p }) => {
    const end = Math.sign(p.x[0]!.reduce((a, b) => a + b, 0))
    let near = 99
    for (let i = 0; i < p.ids.length; i++) for (let k = 0; k < p.n; k++) { const x = p.x[i]![k]! * end; near = Math.min(near, Math.hypot(x - Math.max(84.6, Math.min(92, x)), p.z[i]![k]!)) }
    expect(near).toBeGreaterThan(3.4)
  })

  it.each(EVERY)('$name: nobody stuck at the net', ({ p }) => {
    const end = Math.sign(p.x[0]!.reduce((a, b) => a + b, 0)), S = Math.round(1 / DT)
    for (let i = 0; i < p.ids.length; i++) for (let k = S; k < p.n; k += S) {
      const x = p.x[i]![k]! * end, z = p.z[i]![k]!
      if (x > 72 && Math.abs(z) < 25) expect(Math.hypot(x - p.x[i]![k - S]! * end, z - p.z[i]![k - S]!), `${p.ids[i]} at ${k * DT}`).toBeGreaterThan(2)
    }
  })

  it.each(EVERY)('$name: the goalie sees one shot at a time', ({ p }) => {
    const t = p.shots.map((s) => s.t).sort((a, b) => a - b)
    for (let i = 1; i < t.length; i++) expect(t[i]! - t[i - 1]!).toBeGreaterThan(1.6)
  })

  it('a puck in flight or lying about never jumps', () => {
    for (const { p } of EVERY) for (const k of p.pucks) {
      let was: ReturnType<typeof puckAt> = null
      for (let t = 0; t < (p.n - 1) * DT; t += DT) {
        const q = puckAt(k, t)
        // (a shot goes at most 112 ft/s: 5.6 ft a step)
        if (was && q && was.by === null && q.by === null) expect(Math.hypot(q.x - was.x, q.z - was.z)).toBeLessThan(6)
        was = q
      }
    }
  })

  it('the same night is the same show, another night is not', () => {
    const a = half(7, ['lines']), b = half(7, ['lines']), c = half(9, ['lines'])
    expect(a.x[0]).toEqual(b.x[0])
    expect(a.shots).toEqual(b.shots)
    expect(a.shots.map((s) => s.t)).not.toEqual(c.shots.map((s) => s.t))
  })
})
