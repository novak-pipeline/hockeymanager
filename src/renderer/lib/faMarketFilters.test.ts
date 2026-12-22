import { describe, expect, it } from 'vitest'
import type { FaHubRowView, NeedCriteriaView, RfaTargetView } from '../../engine/career/views'
import {
  DEFAULT_MARKET_FILTERS, activeFilterCount, filterMarket, liveMarketAttrs, loadMarketSearches, marketRows,
  needToMarketFilters, storeMarketSearch, deleteMarketSearch,
} from './faMarketFilters'
import type { KeyValueStore } from './playerSearchFilters'

function ufa(over: Partial<FaHubRowView> & { untyped?: boolean } = {}): FaHubRowView {
  const { untyped, ...rest } = over
  const row: FaHubRowView = {
    playerId: 'u1', name: 'Alex Moreau', position: 'C', age: 27, overall: 72, handedness: 'L',
    askSalary: 2_000_000, askYears: 2, decidesInDays: 3, agentName: 'A', interest: 'warm', interestNote: '',
    wants: '', hot: false, shortlisted: false, inTalks: false,
    roleTier: { key: 'middle', label: 'Third-line forward' },
    archetype: { key: 'playmaker', label: 'Playmaker', descriptors: [] },
    ...rest,
  }
  if (untyped) delete row.archetype
  return row
}

function rfa(over: Partial<RfaTargetView> = {}): RfaTargetView {
  return {
    playerId: 'r1', name: 'Ben Kask', position: 'D', age: 23, overall: 76, handedness: 'R',
    teamAbbr: 'TOR', teamId: 't', askSalary: 3_000_000, askYears: 3, offerSalary: 3_600_000, offerYears: 4,
    compLabel: 'a 2nd', roleTier: { key: 'top', label: 'Top-pair defenceman' },
    ...over,
  }
}

const rows = marketRows(
  [ufa(), ufa({ playerId: 'u2', name: 'Carl Lind', position: 'W', age: 33, overall: 60, handedness: 'R', askSalary: 900_000, askYears: 1, roleTier: { key: 'depth', label: 'Depth forward' }, untyped: true, shortlisted: true })],
  [rfa()],
)
const opts: { capRoom: number; needs: NeedCriteriaView[] } = { capRoom: 2_500_000, needs: [] }
const names = (f: typeof DEFAULT_MARKET_FILTERS, o = opts): string[] => filterMarket(rows, f, o).map((r) => r.id)

describe('the free-agent market filters', () => {
  it('shows UFAs and RFAs on one list', () => {
    expect(names(DEFAULT_MARKET_FILTERS)).toEqual(['u1', 'u2', 'r1'])
    expect(names({ ...DEFAULT_MARKET_FILTERS, status: 'rfa' })).toEqual(['r1'])
    expect(names({ ...DEFAULT_MARKET_FILTERS, status: 'shortlist' })).toEqual(['u2'])
  })

  it('filters by position, age, ask, term, shot, role, type and our read', () => {
    const f = DEFAULT_MARKET_FILTERS
    expect(names({ ...f, pos: 'W' })).toEqual(['u2'])
    expect(names({ ...f, pos: 'F' })).toEqual(['u1', 'u2'])
    expect(names({ ...f, age: '32+' })).toEqual(['u2'])
    expect(names({ ...f, ask: '1' })).toEqual(['u2'])
    // An RFA costs the sheet, not his ask.
    expect(names({ ...f, ask: 'room' })).toEqual(['u1', 'u2'])
    expect(names({ ...f, term: '4+' })).toEqual(['r1'])
    expect(names({ ...f, hand: 'R' })).toEqual(['u2', 'r1'])
    expect(names({ ...f, role: 'top' })).toEqual(['r1'])
    expect(names({ ...f, role: 'depthOrFringe' })).toEqual(['u2'])
    expect(names({ ...f, type: 'playmaker' })).toEqual(['u1'])
    expect(names({ ...f, type: 'unread' })).toEqual(['u2', 'r1'])
    expect(names({ ...f, read: '3.5' })).toEqual(['u1', 'r1'])
    expect(names({ ...f, text: 'kask' })).toEqual(['r1'])
  })

  it('"Fill my needs" keeps anyone who answers a slot need', () => {
    const needs = [{ group: 'D' as const, hand: 'R' as const, minStars: 3 }]
    expect(names({ ...DEFAULT_MARKET_FILTERS, needs: true }, { ...opts, needs })).toEqual(['r1'])
    expect(needToMarketFilters({ group: 'F', position: 'C', minStars: 3 })).toMatchObject({ pos: 'C', read: '3' })
  })

  it('counts active filters and reads attribute rules only when complete', () => {
    expect(activeFilterCount(DEFAULT_MARKET_FILTERS)).toBe(0)
    const f = { ...DEFAULT_MARKET_FILTERS, pos: 'D' as const, attrs: [{ key: 'speed', op: 'gte' as const, value: '' }] }
    expect(liveMarketAttrs(f)).toEqual([])
    expect(activeFilterCount(f)).toBe(1)
    expect(liveMarketAttrs({ ...f, attrs: [{ key: 'speed', op: 'gte', value: '25' }] })).toEqual([{ key: 'speed', op: 'gte', value: 20 }])
  })

  it('saves searches per save', () => {
    const mem = new Map<string, string>()
    const store: KeyValueStore = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v) } }
    let list = storeMarketSearch(store, 'k1', [], { name: 'RHD', filters: { ...DEFAULT_MARKET_FILTERS, pos: 'D', hand: 'R' } })
    expect(loadMarketSearches(store, 'k1')[0]).toMatchObject({ name: 'RHD', filters: { pos: 'D', hand: 'R' } })
    expect(loadMarketSearches(store, 'other')).toEqual([])
    list = deleteMarketSearch(store, 'k1', list, 'RHD')
    expect(loadMarketSearches(store, 'k1')).toEqual([])
  })
})
