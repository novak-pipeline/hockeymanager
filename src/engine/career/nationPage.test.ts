import { describe, expect, it } from 'vitest'
import type { IntlEventRecord } from '@domain'
import { buildNationPage, levelOf } from './nationPage'
import type { IntlTeamView } from './worldHistoryView'

const rec = (kind: IntlEventRecord['kind'], year: number, over: Partial<IntlEventRecord> = {}): IntlEventRecord => ({
  kind, year, name: 'World Juniors', gold: 'Sweden', silver: 'Canada', bronze: 'Finland', standings: ['Sweden', 'Canada', 'Finland', 'Latvia'],
  finalScore: '3–2 (OT)', finalLine: null, mvp: null, topScorer: null, bestGoalie: null, allStars: [], leaders: [],
  rosters: [['Sweden', ['s1']], ['Canada', ['c1', 'c2']], ['Finland', ['f1']], ['Latvia', ['l1']]],
  games: [
    { stage: 'group', home: 'Canada', away: 'Latvia', hg: 6, ag: 1 },
    { stage: 'group', home: 'Sweden', away: 'Finland', hg: 2, ag: 1 },
    { stage: 'final', home: 'Sweden', away: 'Canada', hg: 3, ag: 2, by: 'ot' },
  ],
  lines: [
    { playerId: 'c1', name: 'One', nation: 'Canada', position: 'C', gp: 2, g: 3, a: 1 },
    { playerId: 'c2', name: 'Two', nation: 'Canada', position: 'D', gp: 2, g: 0, a: 2 },
  ],
  ...over,
})
const team = (nation: string, id: string, place = 2): IntlTeamView => ({ nation, place, yours: 0, players: [{ playerId: id, name: id, position: 'C', age: 19, club: 'SUD', isYours: false }] })
const page = (nation: string, over: Partial<Parameters<typeof buildNationPage>[0]> = {}) => buildNationPage({
  nation, international: [rec('worldJuniors', 2026), rec('worldJuniors', 2027, { gold: 'Canada', silver: 'Sweden', standings: ['Canada', 'Sweden', 'Finland', 'Latvia'] })],
  live: null, upcoming: [], calendar: [], squadOf: (e) => team(nation, `y${e.year}`), projected: () => [], ours: [],
  capital: 'Ottawa', continent: 'North America', rank: 1, ranked: 14, playerCount: 900, ...over,
})

describe('national-team page', () => {
  it('counts medals by level and tells each game from this side', () => {
    const p = page('Canada')
    expect(p.medals.find((m) => m.level === 'u20')).toEqual({ level: 'u20', gold: 1, silver: 1, bronze: 0 })
    expect(p.medals.find((m) => m.level === 'senior')).toMatchObject({ gold: 0, silver: 0, bronze: 0 })
    expect(p.results.map((r) => r.label)).toEqual(['2028 World Juniors', '2027 World Juniors'])
    expect(p.results[1]).toMatchObject({ place: 2, field: 4, medal: 'silver', scorer: { playerId: 'c1' } })
    expect(p.results[1]!.games).toEqual([
      { stage: 'group', opponent: 'Latvia', gf: 6, ga: 1, medal: false },
      { stage: 'final', opponent: 'Sweden', gf: 2, ga: 3, by: 'ot', medal: true },
    ])
  })
  it('shows the squad named now, else the last one that played, else the likely one in name order', () => {
    expect(page('Canada').teams.find((x) => x.level === 'u20')).toMatchObject({ status: 'done', event: '2028 World Juniors', players: [{ playerId: 'y2027' }] })
    const named = page('Canada', { upcoming: [{ kind: 'worldJuniors', label: '2029 World Juniors', startISO: '', endISO: '', status: 'named', declined: [], teams: [team('Canada', 'new')] }] })
    expect(named.teams.find((x) => x.level === 'u20')).toMatchObject({ status: 'named', players: [{ playerId: 'new' }] })
    const men = ['Zed', 'Abel', 'Moe'].map((name, i) => ({ playerId: name, name, position: i === 2 ? 'G' : 'C', age: 25, club: '', isYours: false }))
    expect(page('Canada', { projected: () => men }).teams.find((x) => x.level === 'senior')!.players.map((p) => p.name)).toEqual(['Moe', 'Abel', 'Zed'])
  })
  it('a tournament saved before games were kept still has its placing; a country that never played has an empty page', () => {
    const old = rec('worldJuniors', 2026)
    delete old.games
    expect(page('Finland', { international: [old] }).results[0]).toMatchObject({ place: 3, medal: 'bronze', games: [] })
    const none = page('Japan')
    expect(none.results).toEqual([])
    expect(none.teams.every((x) => x.status === 'projected')).toBe(true)
  })
  it('our players carry their national-team record', () => {
    const p = page('Canada', { ours: [{ playerId: 'c9', name: 'Nine', position: 'D', age: 20, club: 'SUD' }, { playerId: 'c1', name: 'One', position: 'C', age: 19, club: 'SUD' }] })
    expect(p.ours).toEqual([
      { playerId: 'c1', name: 'One', position: 'C', age: 19, club: 'SUD', events: 2, last: '2028 World Juniors' },
      { playerId: 'c9', name: 'Nine', position: 'D', age: 20, club: 'SUD', events: 0 },
    ])
  })
  it('puts every event at its level', () => {
    expect((['worldJuniors', 'olympics', 'nationsCup', 'u18Worlds', 'worldChampionship', 'u18Summer'] as const).map(levelOf)).toEqual(['u20', 'senior', 'senior', 'u18', 'senior', 'u18'])
  })
})
