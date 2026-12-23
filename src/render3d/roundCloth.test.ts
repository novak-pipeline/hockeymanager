import { describe, expect, it } from 'vitest'
import { BufferAttribute, Uint16BufferAttribute } from 'three'
import type { AthleteTemplate } from './gltfAthlete'
import { roundCloth } from './roundCloth'

/** One clothes triangle on a unit ball, then one flat gear triangle. */
const ball = [1, 0, 0, 0, 1, 0, 0, 0, 1], gear = [5, 0, 0, 6, 0, 0, 5, 1, 0]
const t = {
  goalie: false, joints: {}, clips: new Map(), triangles: 2, roles: [...Array(3).fill('own:clothes'), ...Array(3).fill('own:gear')],
  position: new BufferAttribute(new Float32Array([...ball, ...gear]), 3), normal: new BufferAttribute(new Float32Array([...ball, ...Array(3).fill([0, 0, 1]).flat()]), 3),
  uvLocal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
  skinIndex: new Uint16BufferAttribute(new Uint16Array([1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0]), 4),
  skinWeight: new BufferAttribute(new Float32Array(Array(6).fill([1, 0, 0, 0]).flat()), 4),
  groups: [{ start: 0, count: 3, group: 'clothes' }, { start: 3, count: 3, group: 'gear' }],
} as unknown as AthleteTemplate

describe('rounded clothes', () => {
  const r = roundCloth(t, 3)
  it('bends a flat cut toward the curve, and leaves the gear alone', () => {
    expect(r.groups).toEqual([{ start: 0, count: 27, group: 'clothes' }, { start: 27, count: 3, group: 'gear' }])
    let flattest = 9
    for (let i = 0; i < 27; i++) flattest = Math.min(flattest, Math.hypot(r.position.getX(i), r.position.getY(i), r.position.getZ(i)))
    // worked by hand: the curve's middle is at (4/9, 4/9, 4/9); the flat triangle's is at (1/3, 1/3, 1/3)
    expect(flattest).toBeCloseTo((4 / 9) * Math.sqrt(3), 5)
    expect(Array.from(r.position.array).slice(81)).toEqual(gear)
  })
  it('keeps every bone weight summing to one', () => {
    for (let i = 0; i < r.position.count; i++) expect([0, 1, 2, 3].reduce((s, c) => s + r.skinWeight.getComponent(i, c), 0)).toBeCloseTo(1, 5)
  })
  it('is the bought model untouched when off', () => expect(roundCloth(t, 1)).toBe(t))
})
