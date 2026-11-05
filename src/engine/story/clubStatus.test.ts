import { describe, expect, it } from 'vitest'
import type { Player } from '@domain/player'
import {
  earnedTierFor,
  emptyClubStatus,
  evaluateClubStatus,
  fanScore,
  gatherTenureFacts,
  homecomingNews,
  keyPlayersOf,
  legacyScore,
  numberRetirementNews,
  departureNews,
  tierNews,
  TIER_GATES,
  type ClubTenureFacts,
  type TenureInputs,
} from './clubStatus'
import { detectStorylines } from './broadcastStorylines'

function facts(over: Partial<ClubTenureFacts> = {}): ClubTenureFacts {
  return {
    playerId: 'p1', teamId: 't1', name: 'Mark Hollis', position: 'C',
    seasons: 0, games: 0, goals: 0, assists: 0, points: 0, wins: 0, shutouts: 0, pim: 0,
    firstYear: 2025, lastYear: 2025, captainYears: 0, cupYears: [], finalLosses: 0,
    majorAwards: [], minorAwards: [], records: [], homegrown: false, hometown: false,
    fights: 0, steals: 0, current: true,
    ...over,
  }
}

describe('club status tiers', () => {
  it('a franchise great is a legend; a long-serving contributor an icon', () => {
    const great = facts({ seasons: 12, games: 950, points: 820, goals: 330, captainYears: 5, cupYears: [2030], records: ['points', 'goals'] })
    expect(legacyScore(great)).toBeGreaterThanOrEqual(TIER_GATES.legend.legacy)
    expect(earnedTierFor(great)).toBe('legend')
    const servant = facts({ seasons: 10, games: 780, points: 460, goals: 170 })
    expect(earnedTierFor(servant)).toBe('icon')
  })

  it('needs tenure, not just production: a 3-season star is not a legend', () => {
    const star = facts({ seasons: 3, games: 246, points: 330, majorAwards: ['Most Valuable Player', 'Art Ross Trophy'] })
    expect(earnedTierFor(star)).not.toBe('legend')
    expect(earnedTierFor(star)).not.toBe('icon')
  })

  it('fan favourite comes from more than ability: a homegrown local grinder', () => {
    const grinder = facts({ seasons: 4, games: 300, points: 60, pim: 420, homegrown: true, hometown: true })
    expect(legacyScore(grinder)).toBeLessThan(TIER_GATES.icon.legacy)
    expect(fanScore(grinder)).toBeGreaterThanOrEqual(TIER_GATES.fanFavourite.fan)
    expect(earnedTierFor(grinder)).toBe('fanFavourite')
    // The same line without the story behind it earns nothing.
    expect(earnedTierFor(facts({ seasons: 4, games: 300, points: 60, pim: 40 }))).toBeNull()
  })

  it('goalies are judged on wins and shutouts', () => {
    const g = facts({ position: 'G', seasons: 11, games: 600, wins: 310, shutouts: 35, records: ['wins'] })
    expect(earnedTierFor(g)).toBe('legend')
  })
})

describe('evaluateClubStatus', () => {
  it('creates, upgrades, and never downgrades', () => {
    const st = emptyClubStatus()
    const names = new Map([['t1', 'Harbor City Seals']])
    let ch = evaluateClubStatus(st, new Map([['t1', [facts({ seasons: 4, games: 300, points: 90, homegrown: true, hometown: true, pim: 300 })]]]), names, 2028)
    expect(ch.map((c) => c.to)).toEqual(['fanFavourite'])
    ch = evaluateClubStatus(st, new Map([['t1', [facts({ seasons: 10, games: 780, points: 450, homegrown: true })]]]), names, 2033)
    expect(ch).toHaveLength(1)
    expect(ch[0]!.from).toBe('fanFavourite')
    expect(st.records[0]!.tier).toBe('icon')
    expect(st.records[0]!.earnedYear).toBe(2033)
    // A thinner line later (only imported rows visible, say) never takes it away.
    ch = evaluateClubStatus(st, new Map([['t1', [facts({ seasons: 1, games: 50, points: 10 })]]]), names, 2034)
    expect(ch).toHaveLength(0)
    expect(st.records[0]!.tier).toBe('icon')
    expect(st.records[0]!.games).toBe(780)
  })
})

function player(id: string, over: Partial<Player> = {}): Player {
  return {
    id, name: over.name ?? `Player ${id}`, age: 30, position: 'C', handedness: 'L', role: 'playmaker',
    ratings: {} as Player['ratings'], potential: {} as Player['potential'], composites: {} as Player['composites'],
    personality: { ambition: 10, professionalism: 10, loyalty: 10, temperament: 10, determination: 10 },
    contract: { salary: 1e6, yearsRemaining: 1, expiryYear: 2030, noTradeClause: false, twoWay: false },
    stats: [], fatigue: 0, morale: 60, injuryStatus: null, form: 0,
    ...over,
  } as unknown as Player
}

function season(year: number, teamId: string, gp: number, g: number, a: number): Player['stats'][number] {
  return {
    season: year, teamId, gamesPlayed: gp,
    ev: { goals: g, assists: a, shots: 0, timeOnIce: 0 }, pp: { goals: 0, assists: 0, shots: 0, timeOnIce: 0 },
    pk: { goals: 0, assists: 0, shots: 0, timeOnIce: 0 }, plusMinus: 0, penaltyMinutes: 20,
    saves: 0, shotsAgainst: 0, goalsAgainst: 0, shutouts: 0,
  }
}

function inputs(players: Player[], over: Partial<TenureInputs> = {}): TenureInputs {
  return {
    clubs: [{ id: 't1', name: 'Pittsburgh Penguins', abbreviation: 'PIT', city: 'Pittsburgh' }, { id: 't2', name: 'Boston Bruins', abbreviation: 'BOS', city: 'Boston' }],
    players, historyLabel: 'National Hockey League', awards: [], clubSeasons: new Map(),
    retiredFrom: new Map(), draftedBy: new Map(), moments: new Map(), currentClubOf: new Map(), importedRecords: [],
    ...over,
  }
}

describe('gatherTenureFacts', () => {
  it('folds imported careers and sim seasons, and credits a retiree his last club', () => {
    const p = player('a', {
      name: 'Sid Real',
      careerHistory: [2022, 2023, 2024].map((y) => ({ year: y, club: 'Pittsburgh Penguins', league: 'National Hockey League', gamesPlayed: 80, goals: 30, assists: 50, penaltyMinutes: 20, plusMinus: 0, minutes: 0, goalsAgainst: 0, shutouts: 0, wins: 0, losses: 0, otLosses: 0, saves: 0 })),
      stats: [season(2025, 't1', 82, 35, 45), season(2026, 'FA', 70, 20, 30)],
      retiredYear: 2026,
    })
    const out = gatherTenureFacts(inputs([p], { retiredFrom: new Map([['a', 't1']]) }))
    const f = out.get('t1')!.find((x) => x.playerId === 'a')!
    expect(f.seasons).toBe(5)
    expect(f.points).toBe(3 * 80 + 80 + 50)
    expect(f.lastYear).toBe(2026)
    expect(f.records).toContain('points')
  })

  it('seeds the franchise record book: a leader not in the DB becomes a historical legend', () => {
    const p = player('b', { stats: [season(2025, 't1', 82, 20, 20)] })
    const out = gatherTenureFacts(inputs([p], {
      importedRecords: [
        { club: 'Pittsburgh Penguins', type: 'Most career points', year: 1900, value: 1723, player: 'Mario Lemieux' },
        { club: 'Pittsburgh Penguins', type: 'Most career goals', year: 1900, value: 690, player: 'Mario Lemieux' },
      ],
    }))
    const hist = out.get('t1')!.find((x) => x.historical)!
    expect(hist.name).toBe('Mario Lemieux')
    expect(hist.records).toEqual(['points', 'goals'])
    expect(earnedTierFor(hist)).toBe('legend')
    // The live player does not hold a record the book says belongs to someone else.
    expect(out.get('t1')!.find((x) => x.playerId === 'b')!.records).not.toContain('points')
  })

  it('homegrown and hometown come from the provenance and the birthplace', () => {
    const p = player('c', { birthplace: 'Boston, MA', stats: [season(2025, 't2', 60, 5, 5)] })
    const out = gatherTenureFacts(inputs([p], { draftedBy: new Map([['c', 't2']]) }))
    const f = out.get('t2')![0]!
    expect(f.homegrown).toBe(true)
    expect(f.hometown).toBe(true)
  })
})

describe('key players', () => {
  it('the captain, the two leading scorers and the No. 1 goalie', () => {
    const set = keyPlayersOf([
      { playerId: 'c', position: 'D', games: 40, points: 10, isCaptain: true },
      { playerId: 's1', position: 'C', games: 40, points: 50, isCaptain: false },
      { playerId: 's2', position: 'W', games: 40, points: 45, isCaptain: false },
      { playerId: 's3', position: 'W', games: 40, points: 44, isCaptain: false },
      { playerId: 'g1', position: 'G', games: 30, points: 0, isCaptain: false },
      { playerId: 'g2', position: 'G', games: 12, points: 0, isCaptain: false },
      { playerId: 'tiny', position: 'C', games: 3, points: 9, isCaptain: false },
    ])
    expect([...set].sort()).toEqual(['c', 'g1', 's1', 's2'])
  })
})

describe('news copy', () => {
  it('fills every slot and states real numbers', () => {
    const st = emptyClubStatus()
    evaluateClubStatus(st, new Map([['t1', [facts({ seasons: 12, games: 950, points: 820, goals: 330, captainYears: 5, cupYears: [2030], records: ['points'] })]]]), new Map([['t1', 'Harbor City Seals']]), 2036)
    const r = st.records[0]!
    const lines = [
      tierNews(r, 'Harbor City Seals', true), tierNews(r, 'Harbor City Seals', false),
      departureNews(r, 'Harbor City Seals', 'traded', { fans: 5, confidence: 4 }),
      homecomingNews({ ...r, departed: { year: 2034, how: 'traded' } }, 'Harbor City Seals', 2),
      numberRetirementNews(r, 'Harbor City Seals', 19, 2037),
    ]
    for (const l of lines) {
      const txt = `${l.headline} ${l.body}`
      expect(txt).not.toMatch(/undefined|NaN|\{|\}|null/)
      expect(txt).not.toMatch(/\b1 seasons\b|\b1 games\b/)
    }
    expect(lines[0]!.body).toContain('820 points')
    expect(lines[4]!.headline + lines[4]!.body).toContain('19')
  })
})

describe('number retirement night', () => {
  it('the home opener after a retirement carries the ceremony storyline; other nights do not', () => {
    const base = { year: 2031, playoff: false, homeName: 'Harbor City Seals', homeIsDefendingChampion: false, players: [] }
    const jr = [{ playerId: 'p9', name: 'Mark Hollis', number: 19 }]
    const opener = detectStorylines({ ...base, homeOpener: true, jerseyRetirements: jr })
    expect(opener.some((s) => s.kind === 'jerseyRetirement' && s.detail.includes('No. 19') && s.detail.includes('Mark Hollis'))).toBe(true)
    expect(detectStorylines({ ...base, homeOpener: false, jerseyRetirements: jr }).some((s) => s.kind === 'jerseyRetirement')).toBe(false)
  })
})
