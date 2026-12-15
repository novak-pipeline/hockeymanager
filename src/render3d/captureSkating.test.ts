import { describe, expect, it } from 'vitest'
import { CaptureSkating, joinAt, type SkateInput } from './captureSkating'
import { JOINS } from './captureJoins'
import { SkateAhead } from './captureAhead'
import { handOff } from './captureBlend'
import type { PosSnapshot } from '../render2d/timeline'

const dt = 1 / 30
const at = (o: Partial<SkateInput>): SkateInput => ({ speed: 16, forward: o.speed ?? 16, turn: 0, accel: 0, swing: 0, ...o })
const run = (c: CaptureSkating, s: SkateInput, secs: number, mirrored = false) => {
  const names: string[] = []
  for (let i = 0; i < secs * 30; i++) { c.step(s, dt, mirrored); names.push(c.move) }
  return names
}

describe('capture skating', () => {
  it('strides while he is sped up or held at speed, and quicker the harder he is pushed', () => {
    const laps = (accel: number) => {
      const c = new CaptureSkating()
      run(c, at({ accel }), 1)
      let n = 0, was = c.time
      for (let i = 0; i < 240; i++) { c.step(at({ accel }), dt, false); if (c.time < was) n++; was = c.time }
      expect(c.move).toBe('stride')
      return n
    }
    expect(laps(12)).toBeGreaterThan(laps(0))
  })
  it('coasts in the same take, on both skates, so there is no join between a stride and a glide', () => {
    const c = new CaptureSkating()
    run(c, at({ accel: 8 }), 1.3)
    run(c, at({ accel: -5 }), 2)
    expect(c.move).toBe('glide')
    expect(c.name).toBe('mc_stride_loop')
    const f = c.time * 30
    expect((f >= 3 && f <= 15) || (f >= 43 && f <= 59)).toBe(true)
  })
  it('crosses over to the side he turns, the other way round for the other hand', () => {
    const left = new CaptureSkating(), right = new CaptureSkating()
    run(left, at({ turn: 1, swing: 0.7 }), 1.5)
    run(right, at({ turn: 1, swing: 0.7 }), 1.5, true)
    expect(left.name).toBe('mc_xover_mirror')
    expect(right.name).toBe('mc_xover_loop')
  })
  it('holds a take: a curve that flickers does not flick him in and out', () => {
    const c = new CaptureSkating()
    let changes = 0, was = ''
    for (let i = 0; i < 300; i++) {
      const on = Math.floor(i / 4) % 2 === 0
      c.step(at({ turn: on ? 0.8 : -0.8, swing: on ? 0.5 : -0.5 }), dt, false)
      if (c.name !== was) changes++
      was = c.name
    }
    expect(changes).toBeLessThanOrEqual(10 / 0.45)
  })
  it('backs up at any pace', () => {
    const c = new CaptureSkating()
    run(c, { speed: 18, forward: -18, turn: 0, accel: 0 }, 1)
    expect(c.name).toBe('mc_back_loop')
  })
  it('digs in only for a real stop, and pushes off only when he goes back the other way', () => {
    const c = new CaptureSkating()
    run(c, at({ speed: 20 }), 1)
    expect(run(c, at({ speed: 14, turn: 1.6, swing: 0.9, accel: -3 }), 0.8)).not.toContain('stop')
    for (const reverse of [true, false]) {
      const s = new CaptureSkating()
      run(s, at({ speed: 16 }), 1)
      for (let i = 0; i < 12; i++) s.step(at({ speed: 12 - i, accel: -20, stopIn: 0.4 - i * dt, reverse }), dt, false)
      expect(s.move).toBe('stop')
      let last = 0
      for (let i = 0; i < 60 && s.move === 'stop'; i++) { last = s.time * 30; s.step(at({ speed: 5, accel: 10 }), dt, false) }
      if (reverse) expect(last).toBeGreaterThan(68)
      else expect(last).toBeLessThan(62)
    }
  })
  it('has a join for every pair of takes it can change between', () => {
    const loops = ['mc_stride_loop', 'mc_xover_loop', 'mc_xover_mirror', 'mc_back_loop']
    for (const a of loops) for (const b of [...loops, 'mc_turnA', 'mc_turnB']) if (a !== b) expect(joinAt(a, b, 9)[1]).toBeLessThan(40)
    for (const a of ['mc_turnA', 'mc_turnB']) for (const b of loops) expect(joinAt(a, b, 60)[1]).toBeLessThan(40)
    expect(Object.keys(JOINS).length).toBeGreaterThan(30)
  })
})

describe('captured hand-off', () => {
  it('starts where he was at the speed he had, and ends in the new take at rest', () => {
    for (const [x, v] of [[1, 0], [1, 4], [-0.6, 3], [0, 2]] as const) {
      expect(handOff(x, v, 0.48, 0)).toBeCloseTo(x)
      expect((handOff(x, v, 0.48, 1e-4) - x) / 1e-4).toBeCloseTo(v, 1)
      expect(handOff(x, v, 0.48, 0.48)).toBeCloseTo(0)
      expect(Math.abs(handOff(x, v, 0.48, 0.47))).toBeLessThan(0.002)
    }
  })
  it('moves a glove two feet without a frame that jolts', () => {
    const p = Array.from({ length: 20 }, (_, i) => handOff(2, 0, 0.48, i / 30))
    const worst = Math.max(...p.slice(2).map((x, i) => Math.abs(x - 2 * p[i + 1]! + p[i]!)))
    expect(worst * 30.48).toBeLessThan(4)
  })
})

describe('skate ahead', () => {
  const path = (fn: (t: number) => [number, number]) => new SkateAhead((t) => { const [x, y] = fn(t); return { home: [{ x, y }], away: [], homeIds: ['a'], awayIds: [] } as unknown as PosSnapshot }, (x) => x, (z) => z)
  it('reads speed, the turn to his left and the push', () => {
    const s = path((t) => [20 * Math.sin(t), 20 * Math.cos(t)]).read('a', 2, 0)!
    expect(s.speed).toBeCloseTo(20, 0)
    expect(s.turn).toBeCloseTo(1, 1)
    expect(path((t) => [0, 4 * t * t]).read('a', 2, 0)!.accel).toBeCloseTo(8, 0)
  })
  it('sees a stop and go back before it happens, and not a man who only eases off', () => {
    const s = path((t) => [0, -12 * (t - 2.6) ** 2]).read('a', 2, 0)!
    expect(s.reverse).toBe(true)
    expect(s.stopIn).toBeCloseTo(0.6, 1)
    expect(path((t) => [0, 20 * t - t * t]).read('a', 2, 0)!.stopIn).toBeNull()
    expect(path((t) => [0, t]).read('nobody', 2, 0)).toBeNull()
  })
})
