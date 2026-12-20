import { expect, it } from 'vitest'
import { boardRoom } from './boardRoom'
import { clampToRink } from './math'

it('leaves open-ice play and already separated skaters alone', () => {
  expect(boardRoom([{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 1, z: 0 },
    { id: 'c', x: 0, z: 40 }, { id: 'd', x: 3, z: 40 }]).size).toBe(0)
})

it.each([[0, 41, 0, 40], [99, 0, 99, 0], [-91, -33, -91.2, -33.2]])(
  'separates a pair against the wall at %s, %s without changing the snapshot', (x, z, bx, bz) => {
    const men = [Object.freeze({ id: 'a', x, z }), Object.freeze({ id: 'b', x: bx, z: bz })]
    const offsets = boardRoom(men)
    const [a, b] = men.map(m => {
      const o = offsets.get(m.id) ?? { dx: 0, dz: 0 }
      const p = { x: m.x + o.dx, z: m.z + o.dz }
      const inside = clampToRink(p.x, p.z, 1)
      expect(inside.x).toBeCloseTo(p.x)
      expect(inside.z).toBeCloseTo(p.z)
      return p
    })
    expect(Math.hypot(a!.x - b!.x, a!.z - b!.z)).toBeGreaterThan(2.25)
  })
