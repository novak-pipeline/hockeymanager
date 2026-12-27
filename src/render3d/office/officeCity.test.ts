import { describe, expect, it } from 'vitest'
import { skyline } from './officeCity'

describe('the city across the street', () => {
  it('is always the same for one city and different for another', () => {
    expect(skyline('Buffalo')).toEqual(skyline('Buffalo'))
    expect(skyline('Buffalo')).not.toEqual(skyline('Denver'))
  })
  it('leaves the building itself alone: every block stands across the street', () => {
    for (const c of ['Buffalo', 'Denver', 'Tampa Bay']) for (const b of skyline(c)) expect(b.z - b.d / 2).toBeGreaterThan(20)
  })
})
