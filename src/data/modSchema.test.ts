/**
 * Tests for modSchema — validation, loading, determinism, and sim-ability.
 */
import { describe, expect, it } from 'vitest'
import { validateModDatabase, loadModDatabase, type ModDatabase, type ModTeam, type ModPlayer } from './modSchema'
import { Career } from '@engine/career/career'
import { quickSimGame } from '@engine/quick/quickSim'

/* ─────────────────────────── Fixture helpers ─────────────────────────── */

/** Minimal valid skater. */
function makeSkater(i: number, position: 'C' | 'W' | 'D' = 'W'): ModPlayer {
  return {
    externalId: `ext-player-${i}`,
    name: `Player ${i}`,
    age: 25,
    position,
    handedness: 'L',
    overall: 60
  }
}

/** Minimal valid goalie. */
function makeGoalie(i: number): ModPlayer {
  return {
    externalId: `ext-goalie-${i}`,
    name: `Goalie ${i}`,
    age: 28,
    position: 'G',
    handedness: 'L',
    overall: 70
  }
}

/** Build an array of 23 players: 4C + 9W + 7D + 2G (= 20 skaters + 2 goalies). */
function makeRoster(teamIndex: number): ModPlayer[] {
  const players: ModPlayer[] = []
  const base = teamIndex * 100
  for (let i = 0; i < 4; i++) players.push(makeSkater(base + i, 'C'))
  for (let i = 0; i < 9; i++) players.push(makeSkater(base + 10 + i, 'W'))
  for (let i = 0; i < 7; i++) players.push(makeSkater(base + 20 + i, 'D'))
  players.push(makeGoalie(base + 30))
  players.push(makeGoalie(base + 31))
  return players
}

/** Minimal valid team. */
function makeTeam(i: number): ModTeam {
  return {
    externalId: `ext-team-${i}`,
    city: `City${i}`,
    nickname: `Nickname${i}`,
    abbreviation: `T${String(i).padStart(2, '0')}`,
    primary: '#1A2B3C',
    secondary: '#4D5E6F',
    players: makeRoster(i)
  }
}

/** Build a valid ModDatabase with `teamCount` teams, split evenly across 2 conferences × 1 division. */
function makeFixtureMod(teamCount = 4): ModDatabase {
  const half = teamCount / 2
  return {
    formatVersion: 1,
    meta: { name: 'Fixture League', author: 'Test', season: '2024-25' },
    conferences: [
      {
        name: 'Eastern',
        divisions: [
          {
            name: 'Atlantic',
            teams: Array.from({ length: half }, (_, i) => makeTeam(i))
          }
        ]
      },
      {
        name: 'Western',
        divisions: [
          {
            name: 'Pacific',
            teams: Array.from({ length: half }, (_, i) => makeTeam(half + i))
          }
        ]
      }
    ]
  }
}

/* ─────────────────────────── Validation: acceptance ─────────────────────────── */

describe('validateModDatabase — valid input', () => {
  it('accepts the minimal valid fixture with 4 teams', () => {
    const db = makeFixtureMod(4)
    expect(() => validateModDatabase(db)).not.toThrow()
  })

  it('returns a typed ModDatabase with correct structure', () => {
    const db = makeFixtureMod(4)
    const validated = validateModDatabase(db)
    expect(validated.formatVersion).toBe(1)
    expect(validated.meta.name).toBe('Fixture League')
    expect(validated.conferences).toHaveLength(2)
    expect(validated.conferences[0].divisions[0].teams).toHaveLength(2)
  })

  it('accepts optional meta fields', () => {
    const db = makeFixtureMod(4)
    db.meta.author = 'Community User'
    db.meta.season = '2024-25'
    expect(() => validateModDatabase(db)).not.toThrow()
    const v = validateModDatabase(db)
    expect(v.meta.author).toBe('Community User')
    expect(v.meta.season).toBe('2024-25')
  })

  it('accepts players with explicit per-attribute overrides', () => {
    const db = makeFixtureMod(4)
    // Add attribute overrides to first player on first team.
    const team = db.conferences[0].divisions[0].teams[0]
    team.players[0] = {
      ...team.players[0],
      attributes: {
        wristShot: 85,
        speed: 90,
        defensiveIQ: 55
      }
    }
    expect(() => validateModDatabase(db)).not.toThrow()
  })

  it('accepts players with explicit potential and contract', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    team.players[0] = {
      ...team.players[0],
      potential: 85,
      contract: { salary: 5_000_000, years: 3 }
    }
    expect(() => validateModDatabase(db)).not.toThrow()
  })

  it('accepts players with faceId and teams with logoId', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    team.logoId = 'nhl-team-10'
    team.players[0] = { ...team.players[0], faceId: 'nhl-8478402' }
    expect(() => validateModDatabase(db)).not.toThrow()
  })

  it('accepts a larger league (16 teams)', () => {
    const db = makeFixtureMod(16)
    expect(() => validateModDatabase(db)).not.toThrow()
  })
})

/* ─────────────────────────── Validation: rejection ─────────────────────────── */

describe('validateModDatabase — invalid input', () => {
  it('rejects null/undefined', () => {
    expect(() => validateModDatabase(null)).toThrow(/ModDatabase/)
    expect(() => validateModDatabase(undefined)).toThrow(/ModDatabase/)
  })

  it('rejects wrong formatVersion', () => {
    const db = { ...makeFixtureMod(4), formatVersion: 2 }
    expect(() => validateModDatabase(db)).toThrow(/formatVersion/)
  })

  it('rejects missing meta.name', () => {
    const db = makeFixtureMod(4)
    db.meta.name = ''
    expect(() => validateModDatabase(db)).toThrow(/meta\.name/)
  })

  it('rejects odd total team count', () => {
    // Build a 6-team mod (which passes the >= 4 check) then make it 5 by
    // removing one team to expose the even-count violation.
    const db = makeFixtureMod(6)
    db.conferences[1].divisions[0].teams.pop() // 6 → 5
    expect(() => validateModDatabase(db)).toThrow(/even/)
  })

  it('rejects fewer than 4 teams', () => {
    const db = makeFixtureMod(4)
    // Keep only 1 team per conference.
    db.conferences[0].divisions[0].teams = [makeTeam(0)]
    db.conferences[1].divisions[0].teams = [makeTeam(1)]
    expect(() => validateModDatabase(db)).toThrow(/team count/)
  })

  it('rejects a team with too few skaters', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    // Keep only 16 skaters + 2 goalies (need 17+ skaters).
    const skaters = team.players.filter((p) => p.position !== 'G').slice(0, 16)
    const goalies = team.players.filter((p) => p.position === 'G')
    team.players = [...skaters, ...goalies]
    expect(() => validateModDatabase(db)).toThrow(/skaters/)
  })

  it('rejects a team with too few goalies', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    const skaters = team.players.filter((p) => p.position !== 'G')
    const goalies = team.players.filter((p) => p.position === 'G').slice(0, 1)
    team.players = [...skaters, ...goalies]
    expect(() => validateModDatabase(db)).toThrow(/goalies/)
  })

  it('rejects invalid primary color', () => {
    const db = makeFixtureMod(4)
    db.conferences[0].divisions[0].teams[0].primary = 'red'
    expect(() => validateModDatabase(db)).toThrow(/#RRGGBB/)
  })

  it('rejects invalid secondary color', () => {
    const db = makeFixtureMod(4)
    db.conferences[0].divisions[0].teams[0].secondary = '1A2B3C'
    expect(() => validateModDatabase(db)).toThrow(/#RRGGBB/)
  })

  it('rejects abbreviation != 3 characters', () => {
    const db = makeFixtureMod(4)
    db.conferences[0].divisions[0].teams[0].abbreviation = 'TOOL'
    expect(() => validateModDatabase(db)).toThrow(/abbreviation/)
  })

  it('rejects attribute value out of range', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    team.players[0] = { ...team.players[0], attributes: { wristShot: 100 } }
    expect(() => validateModDatabase(db)).toThrow(/wristShot/)
  })

  it('rejects unknown attribute key', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    team.players[0] = {
      ...team.players[0],
      attributes: { someUnknownKey: 50 } as unknown as NonNullable<typeof team.players[0]['attributes']>
    }
    expect(() => validateModDatabase(db)).toThrow(/unknown key/)
  })

  it('rejects overall out of range', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    team.players[0] = { ...team.players[0], overall: 0 }
    expect(() => validateModDatabase(db)).toThrow(/overall/)
  })

  it('rejects age out of range', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    team.players[0] = { ...team.players[0], age: 15 }
    expect(() => validateModDatabase(db)).toThrow(/age/)
  })

  it('rejects invalid position', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    Object.assign(team.players[0], { position: 'X' })
    expect(() => validateModDatabase(db)).toThrow(/position/)
  })

  it('rejects duplicate player externalId within a team', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    team.players[1] = { ...team.players[1], externalId: team.players[0].externalId }
    expect(() => validateModDatabase(db)).toThrow(/duplicate player externalId/)
  })

  it('rejects duplicate team externalId across the mod', () => {
    const db = makeFixtureMod(4)
    db.conferences[1].divisions[0].teams[0].externalId =
      db.conferences[0].divisions[0].teams[0].externalId
    expect(() => validateModDatabase(db)).toThrow(/duplicate team externalId/)
  })

  it('rejects contract.years out of range', () => {
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    team.players[0] = { ...team.players[0], contract: { salary: 3_000_000, years: 9 } }
    expect(() => validateModDatabase(db)).toThrow(/years/)
  })
})

/* ─────────────────────────── loadModDatabase ─────────────────────────── */

describe('loadModDatabase', () => {
  it('imports a palette index including zero and rejects invalid swatches', () => {
    const db = makeFixtureMod(4)
    const p = db.conferences[0]!.divisions[0]!.teams[0]!.players[0]!
    p.skinTone = 0
    const data = loadModDatabase(validateModDatabase(db), { seed: 42 })
    expect([...data.players.values()].find(v => v.externalId === p.externalId)?.skinTone).toBe(0)
    p.skinTone = 8
    expect(() => validateModDatabase(db)).toThrow(/skinTone/)
  })

  it('seeds every standing with a numeric ROW so tiebreakers never go NaN', () => {
    // The vanilla generator set regulationOtWins; the mod importer did not, and
    // the load-time backfill only covers SAVES. So a career started fresh from an
    // imported database incremented `undefined` and carried NaN through the ROW
    // column and its tiebreaker all season — a break only imported leagues saw,
    // which is why a vanilla-only suite never caught it.
    const data = loadModDatabase(validateModDatabase(makeFixtureMod(4)), { seed: 42 })
    const standings = [...data.league.season.standings, ...(data.league.ahlStandings ?? [])]
    expect(standings.length).toBeGreaterThan(0)
    for (const s of standings) {
      expect(typeof s.regulationOtWins).toBe('number')
      expect(Number.isNaN(s.regulationOtWins)).toBe(false)
    }
    // The increment the season loop actually performs must stay a number.
    const first = standings[0]!
    first.regulationOtWins++
    expect(first.regulationOtWins).toBe(1)
  })

  it('starts an imported goalie at his rating, whatever his attribute columns average', () => {
    const noisy = { reflexes: 35, positioningG: 40, glove: 84, blocker: 84, reboundControl: 50, recovery: 40, composure: 67, anticipation: 35 }
    const db = makeFixtureMod(4)
    const team = db.conferences[0].divisions[0].teams[0]
    const star = { ...makeGoalie(900), overall: 88, potential: 90, attributes: noisy }
    const flatKid = { ...makeGoalie(901), overall: 60, age: 19, potential: 80 }
    team.players = [star, flatKid, ...team.players.filter((p) => p.position !== 'G')]
    const data = loadModDatabase(validateModDatabase(db), { seed: 11 })
    const byName = (n: string): import('@domain').Player =>
      [...data.players.values()].find((p) => p.name === n)!
    const s = byName('Goalie 900')
    expect(s.composites.goaltending).toBeGreaterThan(87.4)
    expect(s.composites.goaltending).toBeLessThan(88.6)
    // Style survives: glove stays his strength.
    expect(s.ratings.goalie!.glove).toBeGreaterThan(s.ratings.goalie!.reflexes)
    // No attribute line: synthesised flat at his caliber, untouched by the alignment.
    expect(Math.abs(byName('Goalie 901').composites.goaltending - 60)).toBeLessThan(6)
  })

  it('aligns an imported affiliate goalie too', () => {
    const noisy = { reflexes: 90, positioningG: 90, glove: 90, blocker: 90, reboundControl: 90, recovery: 90, composure: 90, anticipation: 90 }
    const db = makeFixtureMod(4)
    const players: ModPlayer[] = []
    for (let i = 0; i < 3; i++) players.push(makeSkater(500 + i, 'C'))
    for (let i = 0; i < 9; i++) players.push(makeSkater(510 + i, 'W'))
    for (let i = 0; i < 6; i++) players.push(makeSkater(520 + i, 'D'))
    players.push({ ...makeGoalie(530), overall: 62, attributes: noisy })
    players.push(makeGoalie(531))
    db.conferences[0].divisions[0].teams[0].affiliate = {
      city: 'Springfield', nickname: 'Ice Cats', abbreviation: 'SIC', primary: '#AA0000', secondary: '#FFFFFF', players,
    }
    const data = loadModDatabase(validateModDatabase(db), { seed: 77 })
    const g = [...data.players.values()].find((p) => p.name === 'Goalie 530')!
    expect(g.composites.goaltending).toBeCloseTo(62, 0)
  })

  it('a farm man with no contract in the database gets one term, and the expiry it implies', () => {
    const db = makeFixtureMod(4)
    const players: ModPlayer[] = []
    for (let i = 0; i < 3; i++) players.push(makeSkater(600 + i, 'C'))
    for (let i = 0; i < 9; i++) players.push(makeSkater(610 + i, 'W'))
    for (let i = 0; i < 6; i++) players.push(makeSkater(620 + i, 'D'))
    players.push(makeGoalie(630), makeGoalie(631))
    const bare = players.map((p) => {
      const { contract: _contract, ...rest } = p
      return rest as ModPlayer
    })
    db.conferences[0].divisions[0].teams[0].affiliate = {
      city: 'Springfield', nickname: 'Ice Cats', abbreviation: 'SIC', primary: '#AA0000', secondary: '#FFFFFF', players: bare,
    }
    for (const seed of [1, 7, 77]) {
      const data = loadModDatabase(validateModDatabase(db), { seed, startYear: 2025 })
      const farm = [...data.teams.values()].find((t) => t.abbreviation === 'SIC')!
      const deals = farm.roster.map((id) => data.players.get(id)!.contract)
      expect(deals.length).toBeGreaterThanOrEqual(20)
      // Each deal is internally consistent, and the terms are not all the same.
      expect(deals.filter((c) => c.expiryYear !== 2025 + c.yearsRemaining)).toEqual([])
      expect(new Set(deals.map((c) => c.yearsRemaining)).size).toBeGreaterThan(1)
    }
  })

  it('produces sim-able LeagueData (quickSimGame runs without throwing)', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 42 })

    const ids = [...data.teams.keys()]
    const home = data.teams.get(ids[0])!
    const away = data.teams.get(ids[1])!
    const resolve = (id: any) => data.players.get(id)!

    // Should not throw, and must produce a valid result.
    const result = quickSimGame(home, away, resolve, { seed: 1 })
    expect(result.homeGoals + result.awayGoals).toBeGreaterThanOrEqual(1)
    expect(result.homeGoals).not.toBe(result.awayGoals)
  })

  it('is deterministic (same seed → same league)', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const a = loadModDatabase(db, { seed: 99 })
    const b = loadModDatabase(db, { seed: 99 })

    const idsA = [...a.players.keys()]
    const idsB = [...b.players.keys()]
    expect(idsA).toEqual(idsB)

    const firstA = a.players.get(idsA[0])!
    const firstB = b.players.get(idsB[0])!
    expect(firstA.ratings).toEqual(firstB.ratings)
    expect(firstA.composites).toEqual(firstB.composites)
  })

  it('different seeds produce different attribute rolls', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const a = loadModDatabase(db, { seed: 1 })
    const b = loadModDatabase(db, { seed: 2 })

    const pid = [...a.players.keys()][0]
    const pA = a.players.get(pid)!
    const pB = b.players.get(pid)!
    // Same name (from mod) but different synthesised attributes.
    expect(pA.name).toBe(pB.name)
    expect(pA.ratings.technical.wristShot).not.toBe(pB.ratings.technical.wristShot)
  })

  it('carries externalId and faceId through to Player', () => {
    const db = makeFixtureMod(4)
    db.conferences[0].divisions[0].teams[0].players[0] = {
      ...db.conferences[0].divisions[0].teams[0].players[0],
      externalId: 'nhl-8478402',
      faceId: 'face-8478402'
    }
    const validated = validateModDatabase(db)
    const data = loadModDatabase(validated, { seed: 1 })

    const player = [...data.players.values()].find((p) => p.externalId === 'nhl-8478402')
    expect(player).toBeDefined()
    expect(player!.faceId).toBe('face-8478402')
  })

  it('loads extended EHM fields (attrs, personality-adjacent, history) onto Player', () => {
    const db = makeFixtureMod(4)
    db.conferences[0].divisions[0].teams[0].players[0] = {
      ...db.conferences[0].divisions[0].teams[0].players[0],
      externalId: 'nhl-ext',
      injuryProneness: 12,
      naturalFitness: 88,
      leadership: 95,
      teamwork: 80,
      flair: 70,
      adaptability: 14,
      pressure: 18,
      intlApps: 61,
      stanleyCups: 3,
      homeReputation: 184,
      nhlDrafted: true,
      juniorPreference: 'Major Junior'
    }
    const validated = validateModDatabase(db)
    const data = loadModDatabase(validated, { seed: 1 })
    const p = [...data.players.values()].find((x) => x.externalId === 'nhl-ext')!
    expect(p).toBeDefined()
    expect(p.injuryProneness).toBe(12)
    expect(p.naturalFitness).toBe(88)
    expect(p.leadership).toBe(95)
    expect(p.teamwork).toBe(80)
    expect(p.flair).toBe(70)
    expect(p.adaptability).toBe(14)
    expect(p.intlApps).toBe(61)
    expect(p.stanleyCups).toBe(3)
    expect(p.homeReputation).toBe(184)
    expect(p.nhlDrafted).toBe(true)
    expect(p.juniorPreference).toBe('Major Junior')
  })

  it('rejects out-of-range extended fields', () => {
    const db = makeFixtureMod(4) as ModDatabase
    db.conferences[0].divisions[0].teams[0].players[0] = {
      ...db.conferences[0].divisions[0].teams[0].players[0],
      injuryProneness: 250
    }
    expect(() => validateModDatabase(db)).toThrow(/injuryProneness/)
  })

  it('carries externalId and logoId through to Team', () => {
    const db = makeFixtureMod(4)
    db.conferences[0].divisions[0].teams[0].externalId = 'nhl-team-10'
    db.conferences[0].divisions[0].teams[0].logoId = 'logo-bos'
    const validated = validateModDatabase(db)
    const data = loadModDatabase(validated, { seed: 1 })

    const team = [...data.teams.values()].find((t) => t.externalId === 'nhl-team-10')
    expect(team).toBeDefined()
    expect(team!.logoId).toBe('logo-bos')
  })

  it('explicit per-attribute overrides are respected', () => {
    const db = makeFixtureMod(4)
    db.conferences[0].divisions[0].teams[0].players[0] = {
      ...db.conferences[0].divisions[0].teams[0].players[0],
      externalId: 'test-override-player',
      attributes: { wristShot: 95, speed: 92 }
    }
    const validated = validateModDatabase(db)
    const data = loadModDatabase(validated, { seed: 7 })

    const player = [...data.players.values()].find((p) => p.externalId === 'test-override-player')
    expect(player).toBeDefined()
    expect(player!.ratings.technical.wristShot).toBe(95)
    expect(player!.ratings.physical.speed).toBe(92)
  })

  it('explicit contract values are preserved', () => {
    const db = makeFixtureMod(4)
    db.conferences[0].divisions[0].teams[0].players[0] = {
      ...db.conferences[0].divisions[0].teams[0].players[0],
      externalId: 'contract-test-player',
      contract: { salary: 8_000_000, years: 4 }
    }
    const validated = validateModDatabase(db)
    const data = loadModDatabase(validated, { seed: 3, startYear: 2025 })

    const player = [...data.players.values()].find((p) => p.externalId === 'contract-test-player')
    expect(player).toBeDefined()
    expect(player!.contract.salary).toBe(8_000_000)
    expect(player!.contract.yearsRemaining).toBe(4)
    expect(player!.contract.expiryYear).toBe(2029)
  })

  it('produces correct conference/division structure', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 5 })

    expect(data.league.conferences).toHaveLength(2)
    expect(data.league.divisions).toHaveLength(2)
    expect(data.league.teams).toHaveLength(4)
  })

  it('produces a non-empty schedule', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 5, roundRobins: 2 })
    // 4 teams, 2 round-robins of 3 rounds each = 6 days × 2 games = 12 games.
    expect(data.league.schedule.length).toBeGreaterThan(0)
    for (const g of data.league.schedule) {
      expect(g.result).toBeNull()
      expect(g.homeTeamId).not.toBe(g.awayTeamId)
    }
  })

  it('all team rosters reference valid player ids', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 10 })

    for (const team of data.teams.values()) {
      for (const pid of team.roster) {
        expect(data.players.has(pid)).toBe(true)
      }
    }
  })

  it('all line ids reference valid roster players', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 11 })

    for (const team of data.teams.values()) {
      const ids = [
        ...team.lines.forwards.flat(),
        ...team.lines.defensePairs.flat(),
        ...team.lines.goalies
      ]
      for (const id of ids) {
        expect(data.players.has(id)).toBe(true)
        expect(team.roster).toContain(id)
      }
    }
  })

  it('league player list contains all players from NHL teams (not AHL)', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 13 })

    // league.players contains NHL players only; AHL players are on AHL rosters.
    const nhlTeamIds = new Set(data.league.teams)
    const ahlTeamIds = new Set(data.league.ahlTeams ?? [])
    for (const team of data.teams.values()) {
      if (nhlTeamIds.has(team.id)) {
        for (const pid of team.roster) {
          expect(data.league.players).toContain(pid)
        }
      } else if (ahlTeamIds.has(team.id)) {
        // AHL players must NOT be in league.players.
        for (const pid of team.roster) {
          // Only check ahl-prefixed players (backfill from NHL roster may appear).
          if (String(pid).startsWith('ahl-')) {
            expect(data.league.players).not.toContain(pid)
          }
        }
      }
    }
  })

  it('produces valid JSON (no Maps, classes, or functions in output)', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 77 })

    // Spot-check that domain objects are plain.
    for (const player of data.players.values()) {
      const json = JSON.stringify(player)
      const back = JSON.parse(json)
      expect(back.name).toBe(player.name)
      expect(back.ratings.technical.wristShot).toBe(player.ratings.technical.wristShot)
    }
  })

  it('second goalie gets role "backup"', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 20 })

    for (const team of data.teams.values()) {
      const goalies = team.roster
        .map((pid) => data.players.get(pid)!)
        .filter((p) => p.position === 'G')
      expect(goalies[0].role).toBe('starter')
      expect(goalies[1].role).toBe('backup')
    }
  })

  it('league name comes from mod meta', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 1 })
    expect(data.league.name).toBe('Fixture League')
  })

  it('startYear propagates to season.year and schedule', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 1, startYear: 2027 })
    expect(data.league.season.year).toBe(2027)
    for (const g of data.league.schedule) {
      expect(g.season).toBe(2027)
    }
  })
})

/* ─────────────────────────── AHL affiliate tests ─────────────────────────── */

describe('loadModDatabase — AHL affiliates', () => {
  it('synthesises a fictional affiliate for every NHL team when none provided', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 55 })

    // One AHL affiliate per NHL team.
    expect(data.league.ahlTeams).toHaveLength(4)
    expect(data.league.ahlStandings).toHaveLength(4)
    expect(data.league.ahlSchedule!.length).toBeGreaterThan(0)

    for (const ahlId of data.league.ahlTeams!) {
      const ahlTeam = data.teams.get(ahlId)!
      expect(ahlTeam).toBeDefined()
      expect(ahlTeam.tier).toBe('ahl')
      expect(ahlTeam.parentTeamId).toBeDefined()
      // NHL parent must point back.
      const nhlTeam = data.teams.get(ahlTeam.parentTeamId!)!
      expect(nhlTeam.affiliateId).toBe(ahlId)
      // AHL team must NOT be in NHL teams list.
      expect(data.league.teams).not.toContain(ahlId)
      // AHL team must have valid roster and lines.
      expect(ahlTeam.roster.length).toBeGreaterThan(0)
      expect(ahlTeam.lines.forwards).toHaveLength(4)
    }
  })

  it('loads explicit affiliate from mod and links it correctly', () => {
    const db = makeFixtureMod(4)
    // Add an explicit affiliate to the first team.
    const affiliatePlayers: import('./modSchema').ModPlayer[] = []
    for (let i = 0; i < 3; i++) affiliatePlayers.push(makeSkater(500 + i, 'C'))
    for (let i = 0; i < 9; i++) affiliatePlayers.push(makeSkater(510 + i, 'W'))
    for (let i = 0; i < 6; i++) affiliatePlayers.push(makeSkater(520 + i, 'D'))
    affiliatePlayers.push(makeGoalie(530))
    affiliatePlayers.push(makeGoalie(531))

    db.conferences[0].divisions[0].teams[0].affiliate = {
      city: 'Springfield',
      nickname: 'Ice Cats',
      abbreviation: 'SIC',
      primary: '#AA0000',
      secondary: '#FFFFFF',
      players: affiliatePlayers
    }

    const validated = validateModDatabase(db)
    const data = loadModDatabase(validated, { seed: 77 })

    // Should have AHL teams.
    expect(data.league.ahlTeams).toHaveLength(4)

    // Find the team with the explicit affiliate.
    const ahlWithAffiliate = [...data.teams.values()].find(
      (t) => t.tier === 'ahl' && t.city === 'Springfield'
    )
    expect(ahlWithAffiliate).toBeDefined()
    expect(ahlWithAffiliate!.abbreviation).toBe('SIC')
    expect(ahlWithAffiliate!.tier).toBe('ahl')

    // NHL parent must point back.
    const nhlParent = data.teams.get(ahlWithAffiliate!.parentTeamId!)!
    expect(nhlParent.affiliateId).toBe(ahlWithAffiliate!.id)
  })

  it('AHL schedule games only reference AHL team ids', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 33 })
    const ahlSet = new Set(data.league.ahlTeams)
    for (const g of data.league.ahlSchedule!) {
      expect(ahlSet.has(g.homeTeamId)).toBe(true)
      expect(ahlSet.has(g.awayTeamId)).toBe(true)
      expect(g.homeTeamId).not.toBe(g.awayTeamId)
    }
  })

  it('AHL standings have one fresh row per affiliate', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 44 })
    const ahlSet = new Set(data.league.ahlTeams)
    for (const s of data.league.ahlStandings!) {
      expect(ahlSet.has(s.teamId)).toBe(true)
      expect(s.gamesPlayed).toBe(0)
      expect(s.wins).toBe(0)
    }
  })
})

/* ─────────────────────────── Round-trip sim test ─────────────────────────── */

describe('modded league end-to-end sim', () => {
  it('quickSimGame on all team pairs never ties', () => {
    const db = validateModDatabase(makeFixtureMod(4))
    const data = loadModDatabase(db, { seed: 42 })
    const ids = [...data.teams.keys()]
    const resolve = (id: any) => data.players.get(id)!

    // Play every pair of teams.
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const home = data.teams.get(ids[i])!
        const away = data.teams.get(ids[j])!
        const r = quickSimGame(home, away, resolve, { seed: i * 100 + j })
        expect(r.homeGoals).not.toBe(r.awayGoals)
      }
    }
  })

  it('attribute overrides propagate into composite ratings used by sim', () => {
    const db = makeFixtureMod(4)
    // Give first player on first team a very high sniper build.
    db.conferences[0].divisions[0].teams[0].players[0] = {
      ...db.conferences[0].divisions[0].teams[0].players[0],
      externalId: 'elite-sniper',
      overall: 90,
      attributes: { wristShot: 99, slapShot: 99, offensiveIQ: 99 }
    }
    const validated = validateModDatabase(db)
    const data = loadModDatabase(validated, { seed: 99 })

    const sniper = [...data.players.values()].find((p) => p.externalId === 'elite-sniper')
    expect(sniper).toBeDefined()
    // Scoring composite should be high given perfect offensive attributes.
    expect(sniper!.composites.scoring).toBeGreaterThan(75)
  })
})

describe('loadModDatabase — wider-world competitions (#95)', () => {
  function modWithCompetition(): ModDatabase {
    const db = makeFixtureMod(4)
    db.competitions = [
      {
        id: 'shl',
        name: 'Swedish Hockey League',
        abbrev: 'SHL',
        nation: 'Sweden',
        level: 1,
        reputation: 17,
        teams: [makeTeam(50), makeTeam(51)],
      },
      {
        id: 'ohl',
        name: 'Ontario Hockey League',
        abbrev: 'OHL',
        nation: 'Canada',
        level: 1,
        reputation: 13,
        upperAgeLimit: 20,
        teams: [makeTeam(60), makeTeam(61)],
      },
    ]
    return db
  }

  it('validates a database with competitions', () => {
    expect(() => validateModDatabase(modWithCompetition())).not.toThrow()
    const v = validateModDatabase(modWithCompetition())
    expect(v.competitions).toHaveLength(2)
    expect(v.competitions![0]!.abbrev).toBe('SHL')
  })

  it('loads competitions into League.competitions with strength, teams, standings', () => {
    const data = loadModDatabase(validateModDatabase(modWithCompetition()), { seed: 7 })
    const comps = data.league.competitions
    expect(comps).toBeDefined()
    expect(comps!).toHaveLength(2)
    const shl = comps!.find((c) => c.id === 'shl')!
    const ohl = comps!.find((c) => c.id === 'ohl')!
    // NHLe strength ordered SHL > OHL.
    expect(shl.strength).toBeGreaterThan(ohl.strength)
    expect(ohl.upperAgeLimit).toBe(20)
    // Teams + standings wired; simulated tier gets a schedule.
    expect(shl.teamIds).toHaveLength(2)
    expect(shl.standings).toHaveLength(2)
    expect(shl.tier).toBe('simulated')
    expect(shl.schedule.length).toBeGreaterThan(0)
  })

  it("places competition teams in LeagueData.teams as tier 'world', excluded from league.teams", () => {
    const data = loadModDatabase(validateModDatabase(modWithCompetition()), { seed: 7 })
    const worldTeams = [...data.teams.values()].filter((t) => t.tier === 'world')
    expect(worldTeams).toHaveLength(4) // 2 SHL + 2 OHL
    for (const t of worldTeams) {
      expect(data.league.teams).not.toContain(t.id)
      expect(t.roster.length).toBeGreaterThan(0)
    }
  })

  it('ties a big club to the club one level under the farm that the mod names, and the career ties the rest', () => {
    const db = makeFixtureMod(4)
    db.competitions = [{ id: 'lower', name: 'East Coast Hockey League', abbrev: 'ECHL', nation: 'USA', level: 3, reputation: 5, teams: [makeTeam(70), makeTeam(71)] }]
    const named = db.conferences[1]!.divisions[0]!.teams[1]!
    named.lowerAffiliate = 'ext-team-71'
    db.conferences[0]!.divisions[0]!.teams[0]!.lowerAffiliate = 'not-in-this-mod'
    const data = loadModDatabase(validateModDatabase(db), { seed: 7 })
    const by = (ext: string): string => [...data.teams.values()].find((t) => t.externalId === ext)!.id as string
    const link = (ext: string): string | undefined => data.teams.get(by(ext) as never)!.lowerAffiliateId as string | undefined
    expect(link(named.externalId)).toBe(by('ext-team-71'))
    expect(link('ext-team-0')).toBeUndefined()
    // Off in the game as it ships (Career.secondAffiliates); this keeps the tying itself working.
    Career.secondAffiliates = true
    try { new Career(data, 7, data.league.teams[0]!) } finally { Career.secondAffiliates = false }
    expect(link(named.externalId)).toBe(by('ext-team-71'))
    const all = data.league.teams.map((id) => data.teams.get(id)!.lowerAffiliateId as string)
    expect(all.filter((x) => x === by('ext-team-70'))).toHaveLength(2)
    expect(all.filter((x) => x === by('ext-team-71'))).toHaveLength(2)
    named.lowerAffiliate = 5 as never
    expect(() => validateModDatabase(db)).toThrow(/lowerAffiliate/)
  })

  it('NHL-only mods (no competitions) leave League.competitions undefined', () => {
    const data = loadModDatabase(validateModDatabase(makeFixtureMod(4)), { seed: 7 })
    expect(data.league.competitions).toBeUndefined()
  })

  it('routes under-age affiliate players to a junior league, never the AHL', () => {
    const db = modWithCompetition() // includes an OHL (junior) competition
    // First NHL team's affiliate list includes a 16-year-old prospect.
    const young = makeSkater(900, 'C')
    young.age = 16
    young.externalId = 'young-prospect'
    const affiliatePlayers: ModPlayer[] = [young]
    for (let i = 0; i < 3; i++) affiliatePlayers.push(makeSkater(910 + i, 'C'))
    for (let i = 0; i < 9; i++) affiliatePlayers.push(makeSkater(920 + i, 'W'))
    for (let i = 0; i < 6; i++) affiliatePlayers.push(makeSkater(930 + i, 'D'))
    affiliatePlayers.push(makeGoalie(940))
    affiliatePlayers.push(makeGoalie(941))
    db.conferences[0].divisions[0].teams[0].affiliate = {
      city: 'Springfield', nickname: 'Ice Cats', abbreviation: 'SIC',
      primary: '#AA0000', secondary: '#FFFFFF', players: affiliatePlayers,
    }

    const data = loadModDatabase(validateModDatabase(db), { seed: 5 })

    const young16 = [...data.players.values()].find((p) => p.externalId === 'young-prospect')!
    expect(young16).toBeDefined()
    expect(young16.age).toBe(16)

    // He's rostered on a junior (world-tier) team, not the AHL affiliate.
    const homeTeam = [...data.teams.values()].find((t) => t.roster.includes(young16.id))!
    expect(homeTeam).toBeDefined()
    expect(homeTeam.tier).toBe('world')

    // And NO AHL roster contains anyone below the AHL minimum age.
    for (const t of data.teams.values()) {
      if (t.tier !== 'ahl') continue
      for (const pid of t.roster) {
        expect(data.players.get(pid)!.age).toBeGreaterThanOrEqual(18)
      }
    }
  })

  it('an era database asks for its old broadcast, and every watched game says so', () => {
    const with_ = (era: unknown): unknown => ({ ...modWithCompetition(), rules: { era } })
    const league = loadModDatabase(validateModDatabase(with_('byYear')), { seed: 5 }).league
    expect(league.era).toBe('byYear')
    expect(loadModDatabase(validateModDatabase(modWithCompetition()), { seed: 5 }).league).not.toHaveProperty('era')
    expect(() => validateModDatabase(with_('sepia'))).toThrow(/rules\.era must be one of film, earlyColour, videotape, byYear/)
  })
})
