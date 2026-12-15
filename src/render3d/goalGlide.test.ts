import { describe, expect, it } from 'vitest'
import { ActionLayer } from './animLayer'
import { GLIDE, GoalGlide } from './goalGlide'
import { nearestBoards } from './rinkShape'

const starts = [
  { x: 78, z: 4, vx: 16, vz: 2, face: 1.5 }, { x: -70, z: -18, vx: -18, vz: 8, face: -1.2 },
  { x: 84, z: -3, vx: 0.5, vz: 0, face: 1.4 }, { x: 50, z: 25, vx: 12, vz: 4, face: 1.2 }, { x: 78, z: 31, vx: 8, vz: 14, face: 0.5 }, { x: -86, z: 12, vx: -6, vz: 9, face: 0 },
]
describe('the scorer glides', () => {
  it('keeps his speed, never stops dead, stays off the boards and out of the net', () => {
    for (const s of starts) for (const kind of ['knee', 'upright'] as const) {
      const g = new GoalGlide(s, kind)
      let prev = g.at(GLIDE.from)
      for (let t = GLIDE.from + 1 / 60; t < GLIDE.up; t += 1 / 60) {
        const p = g.at(t)
        expect(Math.hypot(p.x - prev.x, p.z - prev.z) * 60).toBeLessThan(22)
        expect(Math.abs(p.heading - prev.heading) * 60).toBeLessThan(4)
        expect(nearestBoards(p.x, p.z).dist).toBeGreaterThan(2.5)
        if (t > 1.3) {
          expect(p.speed).toBeGreaterThan(3.5)
          expect(Math.abs(p.x) > 89 && Math.abs(p.x) < 93 && Math.abs(p.z) < 3).toBe(false)
          if (t > GLIDE.set) expect(p.speed).toBeLessThanOrEqual(prev.speed + 1e-9)
        }
        prev = p
      }
    }
  })
  it('takes over from the stream and hands back to it without a step', () => {
    const g = new GoalGlide(starts[0]!, 'knee')
    expect(g.share(GLIDE.from)).toBe(0)
    expect(g.share(2)).toBe(1)
    expect(g.share(GLIDE.end)).toBeCloseTo(0)
  })
})

it('a clip with its own hands takes them off the stick the base hold has them on', () => {
  const clip = (name: string) => [name, { name, samples: 2, duration: 1, rot: {}, pos: {} }] as const
  const L = new ActionLayer(new Map([clip('hold_two'), clip('celly_knee')]))
  L.play('hold_two')
  L.update(0.5)
  expect(L.gripWeights().L).toBeCloseTo(1)
  L.play('celly_knee')
  L.update(0.3)
  expect(L.gripWeights()).toEqual({ L: 0, R: 0 })
})
