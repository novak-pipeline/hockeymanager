import { expect, it } from 'vitest'
import { clearHands } from './goalieRig'
import { FLY, mirror, REST, SHAPES, withPart } from './shapes'

/** A hand hanging beside a bent leg was inside the stiff pad; one that lies on the pad's top, or meets the puck, must stay where it is. */
it('moves a hand out of his pad, and only then', () => {
  expect(clearHands(REST).glove.p[0]).toBeCloseTo(REST.glove.p[0], 1)
  expect(clearHands(FLY).glove.p[0]).toBeCloseTo(FLY.glove.p[0], 2)
  const half = mirror(SHAPES.HALF_L!)
  expect(clearHands(half).block.p[0]).toBeLessThan(half.block.p[0] - 0.2)
  const save = withPart(half, { block: { c: 1 } })
  expect(clearHands(save).block.p).toEqual(save.block.p)
})
