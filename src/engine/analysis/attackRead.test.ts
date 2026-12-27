import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { attackRead, wallTo } from './attackRead'

/** `x` ft up ice, `y` ft off the middle; the home side attacks to the right. */
const men = (l: Array<[string, number, number]>) => l.map(([player, x, y]) => ({ player, pos: { x: x / 100, y: y / 42.5 } }))
const frame = (t: number, c: string | null, home: Array<[string, number, number]>, away: Array<[string, number, number]>, puck?: [number, number]) => {
  const m = home.find((h) => h[0] === c) ?? away.find((h) => h[0] === c) ?? home[0]!
  const p = puck ?? [m[1], m[2]]
  return { type: 'frame', t, period: 1, puck: { x: p[0] / 100, y: p[1] / 42.5 }, puckCarrier: c, home: men(home), away: men(away), homeGoalie: { player: 'G1', pos: { x: -0.86, y: 0 } }, awayGoalie: { player: 'G2', pos: { x: 0.86, y: 0 } } }
}
const read = (...e: unknown[]) => attackRead([{ type: 'faceoff', t: 0, period: 1 }, ...e] as unknown as GameStream)
const pass = (t: number, from: [number, number], to: [number, number], more: object = {}) => ({ type: 'pass', t, period: 1, from: 'h1', to: 'h2', a: { x: from[0] / 100, y: from[1] / 42.5 }, b: { x: to[0] / 100, y: to[1] / 42.5 }, completed: true, ...more })
const far: Array<[string, number, number]> = [['a1', 80, 30]]

describe('what the attack decides', () => {
  it('open above the circles and sent back to the point is a look not shot; a shot is one', () => {
    const f = frame(1, 'h1', [['h1', 48, 3], ['h2', 32, -20]], far)
    expect(read(f, pass(1.2, [48, 3], [32, -20])).box).toMatchObject([{ end: 'other pass', high: true }])
    expect(read(f, { type: 'shot', t: 1.2, period: 1, shooter: 'h1' }).box).toMatchObject([{ end: 'shot' }])
    expect(read(f, pass(1.2, [48, 3], [80, -8])).box).toMatchObject([{ end: 'good pass' }])
  })
  it('with a man on him it is no open look', () => {
    expect(read(frame(1, 'h1', [['h1', 60, 3]], [['a1', 63, 3]]), pass(1.2, [60, 3], [32, -20])).box).toEqual([])
  })
  it('names where the half wall sends it', () => {
    const w = { x: 62, y: 34 }
    expect([wallTo(w, { x: 32, y: 10 }), wallTo(w, { x: 80, y: -8 }), wallTo(w, { x: 58, y: 4 }), wallTo(w, { x: 86, y: 30 }), wallTo(w, { x: 60, y: -30 })]).toEqual(['point', 'back door', 'slot', 'low', 'far side'])
  })
  it('a pass that runs on past its man finds nobody; a caught or a picked one does not count', () => {
    const f = frame(1, 'h1', [['h1', 0, 0], ['h2', 0, 20]], far), g = frame(3, 'a1', [['h1', 0, 0], ['h2', 0, 20]], [['a1', -40, 40]])
    expect(read(f, pass(1, [0, 0], [0, 20], { completed: false }), frame(2, null, [['h1', 0, 0]], far, [-10, 35]), g).nobody).toMatchObject([{ zone: 'nz', past: true }])
    expect(read(f, pass(1, [0, 0], [0, 20]), g).nobody).toEqual([])
    expect(read(f, pass(1, [0, 0], [0, 20], { completed: false, interceptedBy: 'a1' }), g).nobody).toEqual([])
  })
  it('counts a hold with a man on him, and the point man who holds it and sends it deep', () => {
    const fs = Array.from({ length: 15 }, (_, i) => frame(1 + i * 0.25, 'h1', [['h1', 32, 10]], [['a1', 36, 10]]))
    const r = read(...fs, frame(5, null, [['h1', 32, 10]], [['a1', 36, 10]], [50, 30]), frame(5.5, null, [['h1', 32, 10]], [['a1', 36, 10]], [80, 38]))
    expect(r.holds).toMatchObject([{ by: 'h1', stood: true }])
    expect(r.point).toMatchObject([{ end: 'deep' }])
  })
})
