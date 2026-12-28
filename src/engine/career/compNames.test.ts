/** The scouts' "shades of" names are written by hand, so they are held to the same list the name generator is. */
import { describe, expect, it } from 'vitest'
import { FAMOUS_HOCKEY_SURNAMES } from '@data/nationNames'
import { ARCHETYPE_COMPS } from './multiScout'

describe('scout comparables', () => {
  it('never borrow a famous NHL surname', () => {
    const names = Object.values(ARCHETYPE_COMPS).flat().map((c) => c.name)
    expect(names.length).toBeGreaterThan(20)
    expect(names.filter((n) => FAMOUS_HOCKEY_SURNAMES.has(n.split(' ').pop()!))).toEqual([])
  })
})
