/**
 * Custom league rules (careerRules.ts): each one has to reach the engine and hold season after season, and a career
 * that asks for none must be the career it always was.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { Career } from '@engine/career/career'
import { draftRounds, setDraftRounds } from '@engine/league/draftFormat'
import { falseRuleTalk, pointsShare, setCustomRules } from '@engine/league/customRules'
import { capFloorFor, requiresWaivers } from '@engine/league/contracts'
import { seriesLabel, stakesLabel, writeSeriesDecided, writeSeriesGameNote, type SeriesFacts } from '@engine/story/seriesStory'
import { tradeDeadlineDay } from '@engine/career/seasonSpans'
import { draftRoundLabel } from '@engine/league/draftRankings'
import { quickSimGame } from '@engine/quick/quickSim'
import { fullSimGame } from '@engine/full/fullSim'
import { customOvertime } from '@engine/shared/rules'
import { applyCareerRules, canSetGames, cleanCareerRules, type CareerRules } from './careerRules'
import { buildWeightedSchedule, generateLeague, type LeagueData } from './generate'
import { editionCapFor, gamesForSeason, LEAGUE_RULES } from './leagueRules'

const SEED = 4711
afterEach(() => { setDraftRounds(undefined); setCustomRules(undefined) })

function start(rules?: CareerRules): Career {
  const data = generateLeague({ seed: SEED })
  applyCareerRules(data, rules)
  return new Career(data, SEED, data.league.teams[3]!)
}

/** Play until told to stop, as a GM who only keeps the calendar moving. */
function play(c: Career, done: () => boolean): void {
  let guard = 0
  for (; guard < 6000 && !done(); guard++) {
    if (c.draftPending()) { c.autoDraft(); continue }
    if (!c.step() && c.getGMJobMarket().available) {
      const m = c.getGMJobMarket()
      c.acceptGMJob((m.openings.find((o) => o.sure) ?? m.openings[0]!).teamId)
    }
  }
  expect(done()).toBe(true)
}

/** Nothing may stop the user's club from icing a side for two years: young, healthy and signed. */
function keepUserViable(c: Career, data: LeagueData): void {
  const nhl = data.teams.get(data.league.teams[3]!)!
  const ahl = nhl.affiliateId ? data.teams.get(nhl.affiliateId) : undefined
  for (const id of [...nhl.roster, ...(ahl?.roster ?? [])]) {
    const p = data.players.get(id)!
    p.injuryProneness = 0
    p.age = Math.min(p.age, 24)
    p.contract = { ...p.contract, yearsRemaining: 12, expiryYear: c.year + 12 }
  }
}

function gamesPerClub(data: LeagueData): Set<number> {
  const n = new Map<string, number>()
  for (const g of data.league.schedule) for (const t of [g.homeTeamId, g.awayTeamId]) n.set(t as string, (n.get(t as string) ?? 0) + 1)
  return new Set(n.values())
}

describe('what a rule set may hold', () => {
  it('keeps offered values and drops the rest', () => {
    const all = { games: 70, overtime: 'untilGoal', capGrowth: 0, maxTerm: 5, draftRounds: 4 }
    expect(cleanCareerRules({ ...all, points: 3 })).toEqual(all)
    expect(cleanCareerRules({ games: 12, overtime: 'coinToss', capGrowth: 50, maxTerm: 99, draftRounds: 0 })).toBeUndefined()
    for (const none of [undefined, null, {}, 'x', []]) expect(cleanCareerRules(none)).toBeUndefined()
  })

  it('no rules: the league data is untouched, and the career plays the same games', () => {
    const a = generateLeague({ seed: SEED })
    const b = generateLeague({ seed: SEED })
    applyCareerRules(b, undefined)
    applyCareerRules(b, {})
    expect(b).toEqual(a)
    const [plain, none] = [new Career(a, SEED, a.league.teams[3]!), new Career(b, SEED, b.league.teams[3]!)]
    for (const c of [plain, none]) for (let i = 0; i < 20; i++) c.step()
    expect(JSON.stringify(none.getStandings())).toBe(JSON.stringify(plain.getStandings()))
    expect(none.careerRules()).toBeNull()
  })
})

describe('season length', () => {
  it.each([48, 56, 60, 65, 70, 82, 84])('%i games: every club plays exactly that many, about half at home, never twice a day', (games) => {
    const d = generateLeague({ seed: SEED })
    const clubs = d.league.teams.map((id) => {
      const t = d.teams.get(id)!
      return { id, conferenceId: t.conferenceId, divisionId: t.divisionId }
    })
    const s = buildWeightedSchedule(clubs, 2026, { gamesPerSeason: games })
    const home = new Map<string, number>()
    const days = new Set<string>()
    for (const g of s) {
      home.set(g.homeTeamId as string, (home.get(g.homeTeamId as string) ?? 0) + 1)
      days.add(`${g.homeTeamId as string}:${g.day}`).add(`${g.awayTeamId as string}:${g.day}`)
    }
    expect(gamesPerClub({ ...d, league: { ...d.league, schedule: s } })).toEqual(new Set([games]))
    expect(days.size).toBe(s.length * 2)
    expect(Math.max(...[...home.values()].map((h) => Math.abs(h - games / 2)))).toBeLessThanOrEqual(4)
    expect(Math.max(...s.map((g) => g.day))).toBeGreaterThan(150)
  })

  it('needs the real shape: two conferences of two eight-club divisions', () => {
    const small = generateLeague({ seed: SEED, teamCount: 16 })
    expect(canSetGames([{ conference: 'a', division: 'b' }])).toBe(false)
    applyCareerRules(small, { games: 56 })
    expect(small.league.careerRules).toBeUndefined()
    applyCareerRules(small, { games: 56, draftRounds: 4 })
    expect(small.league.careerRules).toEqual({ draftRounds: 4 })
  })
})

describe('overtime', () => {
  const d = generateLeague({ seed: SEED })
  const ends = (sim: typeof quickSimGame | typeof fullSimGame, choice: CareerRules['overtime'], n: number) => {
    const overtime = customOvertime(choice)
    const out = { overtime: 0, shootout: 0, regulation: 0, tied: 0 }
    for (let seed = 1; seed <= n; seed++) {
      const r = sim(d.teams.get(d.league.teams[0]!)!, d.teams.get(d.league.teams[1]!)!, (id) => d.players.get(id)!, { seed, ...(overtime ? { overtime } : {}) })
      if (r.homeGoals === r.awayGoals) out.tied++
      out[r.decidedBy]++
    }
    return out
  }

  it.each([['quick', quickSimGame, 400], ['full', fullSimGame, 150]] as const)('%s sim: more overtime, fewer shootouts; until a goal, none', (_name, sim, n) => {
    const real = ends(sim, undefined, n)
    const ten = ends(sim, 'tenMinutes', n)
    const goal = ends(sim, 'untilGoal', n)
    expect(real.shootout).toBeGreaterThan(0)
    expect(ten.shootout).toBeLessThan(real.shootout)
    expect(goal.shootout).toBe(0)
    // The same games go past sixty minutes; only how they end changes.
    expect([ten.regulation, goal.regulation]).toEqual([real.regulation, real.regulation])
    expect([real.tied, ten.tied, goal.tied]).toEqual([0, 0, 0])
  }, 600_000)
})

it('the projected draft rounds follow the career', () => {
  expect(draftRoundLabel(140)).not.toBe(draftRoundLabel(400))
  setDraftRounds(4)
  expect(draftRoundLabel(140)).toBe(draftRoundLabel(400))
})

describe('points, series, clauses, waivers, deadline and the size of the cap', () => {
  it('nothing installed answers with the real league', () => {
    expect(pointsShare(100, 82)).toBeCloseTo(100 / 164)
    expect(falseRuleTalk('Two points in the bank. Game 7 is next.')).toBe(false)
    const real = tradeDeadlineDay(190)
    setCustomRules({ deadline: 'early' })
    expect(tradeDeadlineDay(190)).toBeLessThan(real - 30)
    setCustomRules({ deadline: 'late' })
    expect(tradeDeadlineDay(190)).toBeGreaterThan(real + 15)
  })

  it('an average club reads as average under every points system', () => {
    const real = pointsShare(91, 82)
    setCustomRules({ points: 'threeTwoOne' })
    expect(Math.abs(pointsShare(123, 82) - real)).toBeLessThan(0.02)
    expect(falseRuleTalk('Two points against the Forgemen.')).toBe(true)
    setCustomRules({ points: 'winOnly' })
    expect(Math.abs(pointsShare(82, 82) - real)).toBeLessThan(0.02)
    expect(falseRuleTalk('They left with one point.')).toBe(true)
  })

  it('a best of five is never written up as a best of seven', () => {
    const club = (id: string, seed: number) => ({ id, name: id === 'a' ? 'Pilots' : 'Forgemen', short: id === 'a' ? 'Harbor' : 'Steel City', abbr: id, seed })
    const facts = (wins: string): SeriesFacts => ({
      seriesId: `s${wins}`, roundName: 'Final', round: 4, final: true, toWin: 3, high: club('a', 1), low: club('b', 2), players: [], seasonLeaders: {}, otGoals: [],
      games: [...wins].map((w, i) => ({ n: i + 1, homeId: 'a', awayId: 'b', homeGoals: w === 'a' ? 3 : 1, awayGoals: w === 'a' ? 1 : 3, ot: false })),
    } as unknown as SeriesFacts)
    const wrong = /seven|game 7|best-of-five from here|three to go|four games|four straight|game 4/i
    for (const w of ['a', 'b', 'aa', 'bb', 'ab', 'aab', 'abb', 'aabb', 'abab']) for (const us of ['a', 'b']) {
      const note = writeSeriesGameNote(facts(w), us, null)
      expect(note.body.length, w).toBeGreaterThan(0)
      expect(note.body, w).not.toMatch(wrong)
      expect(note.body).not.toMatch(/[{}]/)
    }
    expect(stakesLabel(facts('aabb'))).toBe('Game 5 · deciding game')
    expect(seriesLabel(facts('aaa'))).toMatch(/sweep/)
    for (const w of ['aaa', 'aabba', 'abaa']) {
      const d = writeSeriesDecided(facts(w), null)!
      expect(d.kind).toBe(w === 'aaa' ? 'sweep' : w === 'aabba' ? 'game7' : 'plain')
      if (w !== 'abaa') expect(`${d.headline} ${d.body}`).not.toMatch(wrong)
    }
  })

  it('two seasons under all of them', () => {
    const rules: CareerRules = { points: 'threeTwoOne', series: 5, capSize: 150, noTradeClauses: 'off', waivers: 'off', deadline: 'late' }
    const plain = generateLeague({ seed: SEED })
    const realCap = plain.teams.get(plain.league.teams[0]!)!.finances.salaryCap
    const data = generateLeague({ seed: SEED })
    applyCareerRules(data, rules)
    const c = new Career(data, SEED, data.league.teams[3]!)
    keepUserViable(c, data)
    const y0 = c.year
    const cap = (): number => c.data.teams.get(c.data.league.teams[0]!)!.finances.salaryCap
    expect(cap()).toBe(Math.round((realCap * 1.5) / 100_000) * 100_000)
    expect(capFloorFor(cap())).toBeLessThan(realCap)
    const clauses = (): number => [...c.data.players.values()].filter((p) => p.contract.noTradeClause || (p.contract.clause && p.contract.clause !== 'none')).length
    expect([...c.data.players.values()].some((p) => requiresWaivers(p))).toBe(false)
    for (const season of [y0, y0 + 1]) {
      play(c, () => c.seasonPhase !== 'regularSeason')
      const rows = c.getStandings().overall
      for (const r of rows) expect(r.points).toBeGreaterThanOrEqual(2 * r.wins + r.overtimeLosses)
      // Every game hands out exactly three points.
      expect(rows.reduce((n, r) => n + r.points, 0)).toBe(rows.reduce((n, r) => n + r.gamesPlayed, 0) * 1.5)
      expect(c.getPlayoffs()!.bestOf).toBe(5)
      play(c, () => c.year > season)
      expect(clauses()).toBe(0)
      for (const id of c.data.league.teams) expect(c.data.teams.get(id)!.roster.length).toBeGreaterThan(17)
    }
    // The ceiling is still half as high again as the real one of that season.
    const real = [...new Set([y0, y0 + 1, y0 + 2].map((y) => editionCapFor(y)))].at(-1)!
    expect(cap() / real).toBeCloseTo(1.5, 2)
    const payrolls = c.data.league.teams.map((id) => c.data.teams.get(id)!.roster.reduce((n, p) => n + c.data.players.get(p)!.contract.salary, 0)).sort((a, b) => a - b)
    // Prices did not follow the bigger cap up: the middle club still spends about what the real cap allows.
    expect(payrolls[16]! / real).toBeLessThan(1.2)
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('rules', '2026-01-01'))))
    expect(back.careerRules()).toEqual(rules)
    expect(pointsShare(3, 1)).toBe(1)
  }, 900_000)

  it('two points for a win, nothing for a loss', () => {
    const c = start({ points: 'winOnly' })
    for (let i = 0; i < 40; i++) c.step()
    const rows = c.getStandings().overall
    expect(rows.some((r) => r.overtimeLosses > 0)).toBe(true)
    for (const r of rows) expect(r.points).toBe(2 * r.wins)
  }, 300_000)
})

describe('two seasons', () => {
  it('schedule, standings, cap, minimum, terms and draft all follow the chosen rules', () => {
    const rules: CareerRules = { games: 56, overtime: 'untilGoal', capGrowth: 0, maxTerm: 5, draftRounds: 4 }
    const data = generateLeague({ seed: SEED })
    applyCareerRules(data, rules)
    const c = new Career(data, SEED, data.league.teams[3]!)
    keepUserViable(c, data)
    const y0 = c.year
    const before = new Map([...data.players].map(([id, p]) => [id, p.contract.expiryYear]))
    const caps = (): Set<number> => new Set(c.data.league.teams.map((id) => c.data.teams.get(id)!.finances.salaryCap))
    const cap0 = caps()
    for (const season of [y0, y0 + 1]) {
      expect(c.year).toBe(season)
      expect(gamesPerClub(c.data)).toEqual(new Set([56]))
      play(c, () => c.seasonPhase !== 'regularSeason')
      for (const r of c.getStandings().overall) {
        expect(r.gamesPlayed).toBe(56)
        expect(r.points).toBe(2 * r.wins + r.overtimeLosses)
      }
      play(c, () => c.year > season)
      const taken = [...c.data.players.values()].filter((p) => p.draftYear === season + 1 && p.draftOverall !== undefined)
      expect(taken.length).toBeGreaterThan(60)
      expect(Math.max(...taken.map((p) => p.draftRound ?? 0))).toBe(4)
      expect(Math.max(...taken.map((p) => p.draftOverall!))).toBe(128)
      expect(caps()).toEqual(cap0)
    }
    // Paper signed under the rules: never longer than five years, never under the frozen cap's minimum.
    const signed = c.data.league.teams.flatMap((id) => c.data.teams.get(id)!.roster).map((id) => c.data.players.get(id)!)
      .filter((p) => before.get(p.id) !== p.contract.expiryYear)
    expect(signed.length).toBeGreaterThan(100)
    expect(Math.max(...signed.map((p) => p.contract.expiryYear - c.year))).toBeLessThanOrEqual(5)
    expect(c.data.league.economy?.contractRules?.minSalary).toBeLessThanOrEqual(LEAGUE_RULES.leagueMinSalary * 1.05)
    // It survives a save, and the draft format comes back with it.
    const file = JSON.parse(JSON.stringify(c.exportSnapshot('rules', '2026-01-01')))
    setDraftRounds(undefined)
    const back = Career.fromSnapshot(file)
    expect(back.careerRules()).toEqual(rules)
    expect(draftRounds()).toBe(4)
    expect(gamesPerClub(back.data)).toEqual(new Set([56]))
  }, 900_000)

  it('8% a year: the cap and the minimum both climb', () => {
    const c = start({ capGrowth: 8 })
    expect(gamesPerClub(c.data)).toEqual(new Set([gamesForSeason(c.year)]))
    const cap = (): number => c.data.teams.get(c.data.league.teams[0]!)!.finances.salaryCap
    const [y, cap0] = [c.year, cap()]
    keepUserViable(c, c.data)
    play(c, () => c.year > y)
    expect(cap()).toBe(Math.round((cap0 * 1.08) / 100_000) * 100_000)
    expect(c.data.league.economy!.contractRules!.minSalary).toBeGreaterThanOrEqual(LEAGUE_RULES.leagueMinSalary)
  }, 600_000)
})
