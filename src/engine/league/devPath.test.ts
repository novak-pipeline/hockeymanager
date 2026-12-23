import { describe, expect, it } from 'vitest'
import { asPlayerId, type Player, type PlayerId, type PlayerRole, type Position, type RawAttributes } from '@domain'
import { computeComposites, overall } from '@engine/ratings/composites'
import { Rng } from '@engine/shared/rng'
import {
  primeYearOdds, developmentOutlook, OUTLOOK_CUT, summerPace, type OutlookInput,
  PACE_MAX, PACE_MIN, devYearOdds, devYearRng, drawPace, ensureDevPace, gamesOnFullScale, paceTiming, peakAgeOf, rollDevYear, workEthicOf,
  type DevYearInput,
} from './devPath'
import { developPlayers } from './offseason'

function rawAll(v: number, goalie = false): RawAttributes {
  const raw: RawAttributes = {
    technical: { wristShot: v, slapShot: v, stickhandling: v, passing: v, deflections: v, faceoffs: v },
    physical: { speed: v, acceleration: v, strength: v, balance: v, stamina: v, agility: v, height: v },
    mental: { offensiveIQ: v, defensiveIQ: v, positioning: v, vision: v, aggression: v, composure: v, workRate: v, discipline: v, anticipation: v },
    defensive: { checking: v, shotBlocking: v, stickChecking: v, takeaway: v },
  }
  if (goalie) raw.goalie = { reflexes: v, positioningG: v, reboundControl: v, glove: v, blocker: v, recovery: v, puckHandlingG: v }
  return raw
}

function kid(id: string, position: Position = 'C', current = 45, ceiling = 72): Player {
  const role: PlayerRole = position === 'G' ? 'starter' : position === 'D' ? 'shutdownD' : 'twoWay'
  const ratings = rawAll(current, position === 'G')
  return {
    id: asPlayerId(id), name: `Kid ${id}`, age: 18, position, handedness: 'L', role, ratings,
    potential: rawAll(ceiling, position === 'G'),
    composites: computeComposites(ratings, role, position),
    personality: { ambition: 11, professionalism: 11, loyalty: 11, temperament: 11, determination: 11 },
    contract: { salary: 1_000_000, yearsRemaining: 3, expiryYear: 2030, noTradeClause: false, twoWay: false },
    stats: [], fatigue: 0, morale: 60, injuryStatus: null, form: 0,
  } as Player
}

const neutral: DevYearInput = { devAge: 20, games: 45, devModifier: 1, morale: 60, persona: 11, injuryGames: 0 }

describe('development pace (devPath)', () => {
  it('is bounded, stored once, and the same for the same seed', () => {
    const a = kid('p1'), b = kid('p1')
    expect(ensureDevPace(a, 99)).toBe(ensureDevPace(b, 99))
    const first = a.devPace
    ensureDevPace(a, 12345) // already assigned: a different seed changes nothing
    expect(a.devPace).toBe(first)
    const rng = new Rng(7)
    for (let i = 0; i < 2000; i++) {
      const p = drawPace(i % 3 === 0 ? 'D' : i % 3 === 1 ? 'G' : 'C', rng)
      expect(p).toBeGreaterThanOrEqual(PACE_MIN)
      expect(p).toBeLessThanOrEqual(PACE_MAX)
    }
  })

  it('runs defencemen later than forwards and goalies latest', () => {
    const mean = (pos: Position): number => {
      const rng = new Rng(31)
      let s = 0
      for (let i = 0; i < 4000; i++) s += peakAgeOf(pos, drawPace(pos, rng))
      return s / 4000
    }
    const f = mean('C'), d = mean('D'), g = mean('G')
    expect(f).toBeGreaterThan(25.5); expect(f).toBeLessThan(26.5)
    expect(d).toBeGreaterThan(f + 0.3)
    expect(g).toBeGreaterThan(d + 1.5)
  })

  it('front-loads an early developer and back-loads a late one', () => {
    expect(paceTiming(19, -1.5)).toBeGreaterThan(paceTiming(19, 0))
    expect(paceTiming(19, 2)).toBeLessThan(paceTiming(19, 0))
    expect(paceTiming(25, 2)).toBeGreaterThan(paceTiming(25, 0))
    expect(paceTiming(25, -1.5)).toBeLessThan(paceTiming(25, 0))
  })
})

describe('the development year (devPath)', () => {
  it('is deterministic per player, year and summer seed', () => {
    const a = rollDevYear(neutral, devYearRng(5, 'x', 2030))
    const b = rollDevYear(neutral, devYearRng(5, 'x', 2030))
    expect(a).toEqual(b)
  })

  it('leans on the levers: games, production, mentor, morale, injury, work ethic', () => {
    const base = devYearOdds(neutral)
    const good = devYearOdds({ ...neutral, games: 75, perfRatio: 1.6, devModifier: 1.12, morale: 85, persona: 16 })
    const bad = devYearOdds({ ...neutral, games: 8, perfRatio: 0.4, devModifier: 0.92, morale: 20, persona: 6, injuryGames: 50 })
    expect(good.breakout).toBeGreaterThan(base.breakout * 2)
    expect(good.stall).toBeLessThan(base.stall / 2)
    expect(bad.stall).toBeGreaterThan(base.stall * 2)
    expect(bad.breakout).toBeLessThan(base.breakout / 2)
    // each lever alone moves the odds the right way
    expect(devYearOdds({ ...neutral, games: 10 }).stall).toBeGreaterThan(base.stall)
    expect(devYearOdds({ ...neutral, injuryGames: 45 }).stall).toBeGreaterThan(base.stall)
    expect(devYearOdds({ ...neutral, devModifier: 1.1 }).breakout).toBeGreaterThan(base.breakout)
    expect(devYearOdds({ ...neutral, morale: 20 }).stall).toBeGreaterThan(base.stall)
  })

  it('judges ice time on his own club\'s schedule, and stays neutral when nobody counted', () => {
    expect(gamesOnFullScale({ games: 50, clubGames: 52 })).toBeGreaterThan(75) // a full year in Germany
    expect(gamesOnFullScale({ games: 50 })).toBe(50) // no schedule given: an 82-game one
    expect(gamesOnFullScale({ games: 40, goalie: true })).toBeGreaterThanOrEqual(60) // a starter's workload
    expect(gamesOnFullScale({ games: 4, clubGames: 68 })).toBeLessThan(20)
    const base = devYearOdds(neutral)
    expect(devYearOdds({ ...neutral, games: 0, clubGames: 0 })).toEqual(base)
    expect(devYearOdds({ ...neutral, games: 0, clubGames: 0, goalie: true })).toEqual(base)
    expect(devYearOdds({ ...neutral, games: 0, clubGames: 68 }).stall).toBeGreaterThan(base.stall)
  })

  it('does not read an unrated personality (all 1s in an import) as laziness', () => {
    expect(workEthicOf({ ambition: 1, professionalism: 1, determination: 1 })).toBe(11)
    expect(workEthicOf({ ambition: 1, professionalism: 16, determination: 14 })).toBe(15)
    expect(workEthicOf({ ambition: 5, professionalism: 6, determination: 4 })).toBe(5)
  })

  it('is bounded and closes with development age', () => {
    for (const devAge of [16, 19, 22, 24, 26, 28]) {
      const o = devYearOdds({ ...neutral, devAge, games: 82, perfRatio: 3, devModifier: 1.5, morale: 100, persona: 20 })
      expect(o.breakout).toBeLessThanOrEqual(0.4)
      const s = devYearOdds({ ...neutral, devAge, games: 0, perfRatio: 0, devModifier: 0.5, morale: 0, persona: 1, injuryGames: 82 })
      expect(s.stall).toBeLessThanOrEqual(0.45)
    }
    expect(devYearOdds({ ...neutral, devAge: 27 })).toEqual({ breakout: 0, stall: 0 })
    const rng = new Rng(3)
    for (let i = 0; i < 3000; i++) {
      const y = rollDevYear({ ...neutral, devAge: 18 + (i % 8) }, devYearRng(rng.int(1e9), `k${i}`, 2030))
      expect(Math.abs(y.ceilingDelta)).toBeLessThanOrEqual(9)
      if (y.kind === 'breakout') expect(y.ceilingDelta).toBeGreaterThan(0)
      if (y.kind === 'stall') expect(y.ceilingDelta).toBeLessThan(0)
    }
  })
})

describe('developPlayers: the ceiling matters but is not destiny', () => {
  /** Eight summers for a cohort with one ceiling; returns the overall at 26. */
  function cohort(n: number, seed: number, games: (i: number) => number = () => 60): number[] {
    const players = new Map<PlayerId, Player>()
    for (let i = 0; i < n; i++) { const p = kid(`c${i}`); players.set(p.id, p) }
    for (let y = 0; y < 8; y++) {
      developPlayers({ players, gamesPlayedById: (id) => games(Number((id as unknown as string).slice(1))), year: 2026 + y, rng: new Rng(seed + y) })
    }
    return [...players.values()].map((p) => overall(p.composites, p.position))
  }

  it('spreads one ceiling into busts, arrivals and a few who beat it (seeded)', () => {
    const a = cohort(300, 900)
    expect(cohort(300, 900)).toEqual(a) // deterministic
    const ceil = overall(computeComposites(rawAll(72), 'twoWay', 'C'), 'C')
    const sorted = [...a].sort((x, y) => x - y)
    const sd = Math.sqrt(a.reduce((s, x) => s + (x - a.reduce((t, y) => t + y, 0) / a.length) ** 2, 0) / a.length)
    expect(sd).toBeGreaterThan(3) // not a march: real spread from one ceiling
    expect(sorted[Math.floor(a.length * 0.1)]!).toBeLessThan(ceil - 6) // a real bust tail
    expect(a.filter((x) => x > ceil).length).toBeGreaterThan(0) // someone beats his ceiling
    expect(sorted[Math.floor(a.length / 2)]!).toBeGreaterThan(ceil - 8) // but most get near it
  })

  it('a full season of games beats the press box over a development window', () => {
    const played = cohort(200, 77, () => 70)
    const scratched = cohort(200, 77, () => 8)
    const mean = (x: number[]): number => x.reduce((s, v) => s + v, 0) / x.length
    expect(mean(played)).toBeGreaterThan(mean(scratched) + 1)
  })

  it('records a breakout or a stall with its reason, truthfully', () => {
    const players = new Map<PlayerId, Player>()
    for (let i = 0; i < 200; i++) { const p = kid(`r${i}`); players.set(p.id, p) }
    developPlayers({ players, gamesPlayedById: () => 5, year: 2026, rng: new Rng(4) })
    const marked = [...players.values()].filter((p) => p.devYear)
    expect(marked.length).toBeGreaterThan(0)
    for (const p of marked) {
      expect(p.devYear!.year).toBe(2026)
      if (p.devYear!.kind === 'stall') expect(p.devYear!.ceilingDelta).toBeLessThan(0)
    }
    // A scratched cohort stalls more than it breaks out, and says why.
    const stalls = marked.filter((p) => p.devYear!.kind === 'stall')
    expect(stalls.length).toBeGreaterThan(marked.length - stalls.length)
    expect(stalls.some((p) => p.devYear!.reason === 'scratched')).toBe(true)
  })
})

describe('the prime years (scouting realism pass, 2026-12-21)', () => {
  const at = (goalie: boolean, seasonAge: number) => primeYearOdds({ devAge: seasonAge, games: 70, goalie, devModifier: 1, morale: 60, persona: 11, injuryGames: 0, seasonAge })
  it('a skater in his prime holds more often than he slips until 28, then the legs begin to go', () => {
    expect(at(false, 26).stall).toBeLessThan(0.2)
    expect(at(false, 30).stall).toBeGreaterThan(at(false, 26).stall)
    expect(at(false, 30).breakout).toBeLessThan(at(false, 26).breakout)
  })
  it('goalies keep their own, later curve', () => {
    expect(at(true, 26).stall).toBeGreaterThan(at(false, 26).stall)
  })
})

describe('the outlook the Development page prints', () => {
  const season: OutlookInput = { ...neutral, games: 78, clubGames: 82, determination: 11 }

  it('calls an ordinary year on track and names the lever that is off', () => {
    expect(developmentOutlook(season)).toMatchObject({ kind: 'track', reason: 'none' })
    expect(developmentOutlook({ ...season, games: 12 })).toMatchObject({ kind: 'stall', reason: 'games' })
    expect(developmentOutlook({ ...season, perfRatio: 0.5 })).toMatchObject({ kind: 'stall', reason: 'production' })
    expect(developmentOutlook({ ...season, perfRatio: 1.7 })).toMatchObject({ kind: 'leap', reason: 'production' })
    expect(developmentOutlook({ ...season, morale: 20, devModifier: 0.95 }).pace).toBeLessThan(1)
    expect(developmentOutlook({ ...season, persona: 4, personaRate: 0.66 })).toMatchObject({ reason: 'workEthic' })
  })

  it('a short junior or college schedule played in full is not a lack of games', () => {
    expect(developmentOutlook({ ...season, games: 34, clubGames: 34 }).reason).not.toBe('games')
    expect(developmentOutlook({ ...season, goalie: true, games: 50, clubGames: 82 }).reason).not.toBe('games')
  })

  it('the summer pays what the outlook promised, on the same boys', () => {
    // 600 boys, the same boys in each arm: only the season differs.
    const grow = (games: number, points: number): number => {
      const players = new Map<PlayerId, Player>()
      for (let i = 0; i < 600; i++) { const k = kid(`o${i}`); players.set(k.id, k) }
      const before = [...players.values()].map((p) => overall(p.composites, p.position))
      developPlayers({ players, year: 2030, rng: new Rng(5), gamesPlayedById: () => games, clubGames: () => 82, performance: () => ({ position: 'C', gamesPlayed: games, points }), expectations: () => 0.5 })
      return [...players.values()].reduce((s, p, i) => s + overall(p.composites, p.position) - before[i]!, 0) / 600
    }
    const say = (games: number, points: number) => developmentOutlook({ ...season, games, ...(games >= 20 ? { perfRatio: points / games / 0.5 } : {}) })
    const arms = ([[12, 6], [78, 39], [78, 70]] as const).map(([g, p]) => ({ o: say(g, p), up: grow(g, p) }))
    expect(arms.map((a) => a.o.kind)).toEqual(['stall', 'track', 'leap'])
    expect(arms[0]!.up).toBeLessThan(arms[1]!.up)
    expect(arms[1]!.up).toBeLessThan(arms[2]!.up)
    expect(OUTLOOK_CUT.stall).toBeLessThan(OUTLOOK_CUT.behind)
    expect(summerPace(season)).toBeGreaterThan(0)
  })
})
