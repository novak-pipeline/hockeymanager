import { describe, expect, it } from 'vitest'
import type { StaffMarketRowView } from '../../engine/career/views'
import { DEFAULT_STAFF_FILTERS as D, activeStaffFilters, filterStaff } from './staffMarketFilters'

const row = (over: Partial<StaffMarketRowView>): StaffMarketRowView =>
  ({ id: over.name ?? 'x', name: 'x', role: 'scout', job: 'Scout', stars: 3, ask: 120_000, years: 2, step: 5000, attributes: {}, ...over })
const rows = [
  row({ name: 'Ek', region: 'Sweden', seasons: 14, attributes: { judgingPotential: 15 } }),
  row({ name: 'Boyd', region: '', seasons: 2, stars: 2, ask: 85_000, attributes: { judgingPotential: 9 } }),
  row({ name: 'Marsh', role: 'headCoach', job: 'Head coach', ask: 3_000_000, stars: 4, system: 'Forecheck', attributes: { tactics: 16 } }),
  row({ name: 'Lund', role: 'physio', job: 'Physio', ask: 150_000, former: { playerId: 'p', position: 'D', age: 38, games: 400, lastSeason: '2026-27', playedForYou: true, reason: '' } }),
]
const money = { left: 100_000, coachCeiling: 4_000_000 }
const names = (f: Partial<typeof D>): string[] => filterStaff(rows, { ...D, ...f }, money).map((r) => r.name)

describe('staff market filters', () => {
  it('starts with everybody', () => { expect(names({})).toHaveLength(4); expect(activeStaffFilters(D)).toBe(0) })
  it('by job, former players, stars, price, region, seasons', () => {
    expect(names({ role: 'scout' })).toEqual(['Ek', 'Boyd'])
    expect(names({ role: 'former' })).toEqual(['Lund'])
    expect(names({ stars: 3.5 })).toEqual(['Marsh'])
    expect(names({ price: 130_000 })).toEqual(['Ek', 'Boyd'])
    expect(names({ knows: 'Sweden' })).toEqual(['Ek'])
    expect(names({ seasons: 10 })).toEqual(['Ek'])
  })
  it('the staff budget never hides a head coach: the owner pays him', () => expect(names({ price: 'budget' })).toEqual(['Boyd', 'Marsh']))
  it('attribute floors: everybody must pass all of them', () => {
    expect(names({ attrs: [{ key: 'judgingPotential', min: 12 }] })).toEqual(['Ek'])
    expect(names({ attrs: [{ key: 'judgingPotential', min: 5 }, { key: 'tactics', min: 5 }] })).toEqual([])
  })
  it('search reads the system and the region too', () => { expect(names({ text: 'fore' })).toEqual(['Marsh']); expect(names({ text: 'swe' })).toEqual(['Ek']) })
})
