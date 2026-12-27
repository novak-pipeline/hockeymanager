import { describe, expect, it } from 'vitest'
import { DESIGNS, goalieGear } from './goalieGear'
import { kitFor } from './palette'

const CLUBS = [0x0b3d91, 0xc8102e, 0x006847, 0xffb81c, 0x111111, 0x6f263d, 0x00778b, 0xf47a38, 0x41b6e6, 0x5c2d91, 0x154734, 0x8c1d2f, 0x1d4289, 0xa2aaad, 0x002654, 0xe03a3e, 0x2f6f4f, 0x7a5c2e, 0x003e7e, 0xd14520]
const apart = (a: number, b: number): number => Math.hypot(...[16, 8, 0].map((s) => ((a >> s) & 255) - ((b >> s) & 255)))

describe('a club\'s goalie gear', () => {
  const sets = CLUBS.map((c) => goalieGear(kitFor(c, 'home')))
  it('spreads the designs over the clubs, white gear for most', () => {
    expect(new Set(sets.map((s) => s.design)).size).toBe(DESIGNS.length)
    const white = sets.filter((s) => s.base === 0xf2f2f0).length
    expect(white).toBeGreaterThan(CLUBS.length / 2)
    expect(white).toBeLessThan(CLUBS.length)
  })
  it('always has a design that shows on its base', () => { for (const s of sets) expect(apart(s.main, s.base)).toBeGreaterThan(90) })
  it('is the same set at home and on the road', () => { for (const c of CLUBS) expect(goalieGear(kitFor(c, 'away')), c.toString(16)).toEqual(goalieGear(kitFor(c, 'home'))) })
})
