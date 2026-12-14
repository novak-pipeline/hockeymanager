import { describe, expect, it } from 'vitest'
import type { ChronicleEvent } from '@engine/story/chronicle'
import { OFFICE_COPY, eligibleCards, writeCollectible, type CardVariant, type Facts } from '@engine/story/officeCopy'
import {
  CASE_CAPACITY, CHALLENGES, OFFICE_SLOTS, casePucks, emptyOffice, normalizeOffice, officeBadge, officeDateLabel, officeEvolution, officeGame, officeHindsight, officeMilestone,
  officeNames, officePromise, officeScanChronicle, officeSeasonEnd, officeSeriesWon, placeItems, setCupFacts,
  type OfficeGameLine, type OfficeSeasonSummary, type OfficeState, type OfficeWorld,
} from './office'

/* The game-writing skill's banned tells (§2) — the same list the prose-audit harness gates on. */
const BANNED = /\b(?:delve|testament|tapestry|realm|journey|showcas\w*|underscor\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*|quietly|perhaps|arguably)\b|night to remember|it'?s worth noting|at the end of the day|only time will tell|remains to be seen|speaks volumes|sends? a message/i
/* Real trademarks that must never be hard-coded into office text (they arrive from mod data). */
const TRADEMARKS = /Stanley|Hart\b|Vezina|Norris|Calder|Art Ross|Conn Smythe|Presidents'? Trophy|Rocket Richard|\bNHL\b/

const TEAMS: Record<string, { name: string; abbr: string }> = {
  u: { name: 'Granite City Miners', abbr: 'GRC' },
  a: { name: 'Port Ellery Gulls', abbr: 'PEG' },
  b: { name: 'Kessington Kings', abbr: 'KES' },
}
const PLAYERS: Record<string, { name: string; pos: string; age: number }> = {
  p1: { name: 'Tomas Rehak', pos: 'C', age: 24 },
  p2: { name: 'Jonah Okafor', pos: 'D', age: 19 },
  g1: { name: 'Mats Lindqvist', pos: 'G', age: 29 },
  p3: { name: 'Eli Ward', pos: 'LW', age: 22 },
}

function world(year = 2026, overrides?: Record<string, string>, careerGp: Record<string, number> = {}): OfficeWorld {
  return {
    year,
    userTeamId: 'u',
    names: officeNames('Continental Hockey League', overrides),
    dateLabel: officeDateLabel,
    team: (id) => (TEAMS[id] ? { ...TEAMS[id]!, short: TEAMS[id]!.name } : null),
    player: (id) => PLAYERS[id] ?? null,
    careerGp: (id) => careerGp[id] ?? 50,
  }
}

const skater = (pid: string, goals = 0, assists = 0): OfficeGameLine => ({ pid, goals, assists, isGoalie: false, saves: 0, shotsAgainst: 0, goalsAgainst: 0 })
const goalie = (pid: string, saves: number, ga: number): OfficeGameLine => ({ pid, goals: 0, assists: 0, isGoalie: true, saves, shotsAgainst: saves + ga, goalsAgainst: ga, started: true })

let seq = 0
function ev(e: Partial<ChronicleEvent> & Pick<ChronicleEvent, 'kind'>): ChronicleEvent {
  seq += 1
  return { id: `ch-${e.year ?? 2026}-${String(seq).padStart(6, '0')}`, year: 2026, day: 40, teamIds: ['u'], playerIds: [], headline: '', userInvolved: true, ...e }
}

function noTells(text: string, where: string): void {
  expect(text, `${where}: unfilled slot`).not.toMatch(/\{[a-zA-Z.]+\}/)
  expect(text, `${where}: undefined`).not.toMatch(/\bundefined\b|\bNaN\b/)
  expect(text, `${where}: banned tell`).not.toMatch(BANNED)
  expect(text, `${where}: plural bug`).not.toMatch(/(?<![\d.,])\b1 (?:points|goals|games|assists|wins|seasons)\b/)
}

describe('office copy pools', () => {
  // Every fact any variant can name, filled — so every variant is eligible and must render clean.
  const ALL: Facts = {
    name: 'Tomas Rehak', n: 500, nth: '500th', stat: 'goal', statSingular: 'goal', statPlural: 'goals', date: 'Nov 12, 2026',
    opp: 'Port Ellery Gulls', forYou: 312, age: 31, overallOrd: '7th', draftYear: '2026', round: 1, gamesIn: 'nine games into his career',
    pos: 'C', posLong: 'centre', club: 'Granite City Miners', year: '2026', division: 'Lakes Division', season: '2026–27', teamName: 'Granite City Miners',
    record: '52-21-9', pointsAhead: 6, pointsAheadText: '6 points', second: 'Kessington Kings', points: 113, topScorer: 'Eli Ward', topPoints: 91,
    trophy: 'Continental Cup', conference: 'Eastern Conference', series: '4–2', clinchScore: '3–1', games: 6, finalOpp: 'Port Ellery Gulls', playoffMvp: 'Mats Lindqvist',
    clinchGame: 6, captain: 'Tomas Rehak', yearsSince: 14, firstEver: 'yes', finalOppSentence: 'Port Ellery Gulls were the last club standing in the way.',
    outList: 'C Eli Ward and a 2027 R1 (GRC)', inList: 'D Jonah Okafor', otherGm: 'Dale Morrow', otherClub: 'Port Ellery Gulls', otherAbbr: 'PEG',
    inHead: 'D Jonah Okafor', outHead: 'C Eli Ward', outRest: 'a 2027 R1 (GRC)', award: 'Most Valuable Player', value: '104 PTS', signYear: '2025', contractYears: 6,
    label: 'single-season points', oldName: 'Ray Buckley', oldValue: 131, oldYear: '1998–99', type: 'team', plaqueLine: '11 straight · 2026–27', startDate: 'Nov 2, 2026',
    endDate: 'Nov 25, 2026', firstOpp: 'Kessington Kings', endOpp: 'Port Ellery Gulls', endScore: '2–4', g: 9, a: 14, opp1: 'Kessington Kings', opp2: 'Port Ellery Gulls', saves: 61,
    number: 19, gpForYou: 811, pointsForYou: 640, home: 'Kamloops', why: '11 goals and 26 points', promise: 'make the playoffs', promiseQuote: 'I will make the playoffs.',
    detail: 'Ten wins in a row.', challengeName: 'Ten straight',
  }
  for (const [key, pool] of Object.entries(OFFICE_COPY)) {
    it(`${key}: every variant renders clean, no trademarks, and the pool is deep enough`, () => {
      expect(pool.cards.length).toBeGreaterThanOrEqual(key === 'challenge' ? 2 : 3)
      for (const v of pool.cards) {
        const facts: Facts = { ...ALL, ...((v as CardVariant).is ?? {}) }
        const out = writeCollectible({ plaque: pool.plaque, cards: [v] }, facts, 'k')
        noTells(out.card, `${key}/${v.id}`)
        noTells(out.plaque, `${key}/plaque`)
        expect(out.card + out.plaque, `${key}/${v.id}`).not.toMatch(TRADEMARKS)
      }
    })
  }
  it('a variant whose facts are missing is never selected', () => {
    const facts: Facts = { name: 'Tomas Rehak', n: 100, nth: '100th', stat: 'goal', statPlural: 'goals', date: 'Nov 12, 2026' }
    const ok = eligibleCards(OFFICE_COPY.milestonePuck, facts)
    expect(ok.map((v) => v.id)).toEqual(['mp-f'])
    // with an opponent and age, several siblings are eligible at equal weight
    const more = eligibleCards(OFFICE_COPY.milestonePuck, { ...facts, opp: 'Kessington Kings', age: 24 })
    expect(more.length).toBeGreaterThanOrEqual(3)
  })
})

describe('trophy naming comes from league data', () => {
  it('the vanilla league uses its own names, never the real trademarks', () => {
    const n = officeNames('Continental Hockey League')
    expect(n.championship).toBe('Continental Cup')
    for (const id of ['Most Valuable Player', 'Art Ross Trophy', 'Rookie of the Year', 'Best Goaltender']) expect(n.award(id)).not.toMatch(TRADEMARKS)
    expect(n.bestRecord + n.playoffMvp).not.toMatch(TRADEMARKS)
  })
  it('a mod supplies the real names', () => {
    const n = officeNames('Some League', { championship: 'The Big Cup', 'Most Valuable Player': 'The Mod MVP Trophy' })
    expect(n.championship).toBe('The Big Cup')
    expect(n.award('Most Valuable Player')).toBe('The Mod MVP Trophy')
    expect(officeNames('A Weird Name Here').championship).toBe('Championship Cup')
  })
})

describe('collectibles from real career events', () => {
  it('a milestone puck: written once, engraved, placed in the puck case', () => {
    const s = emptyOffice(2026)
    const w = world()
    // 60 of his 100 goals came for you: more than half, so it earns a puck
    for (let d = 1; d <= 30; d++) officeGame(s, w, { day: d, playoff: false, oppId: 'a', goalsFor: 3, goalsAgainst: 1, lines: [skater('p1', 2, 0)] })
    const it = officeMilestone(s, w, { pid: 'p1', stat: 'g', n: 100, day: 30, oppId: 'a' })!
    expect(it.plaque).toBe('TOMAS REHAK · 100TH CAREER GOAL · OCT 30, 2026')
    noTells(it.card, 'milestone')
    expect(it.card).toContain('Tomas Rehak')
    expect(Object.entries(s.slots).find(([, id]) => id === it.id)?.[0]).toMatch(/^case_\d\d$/)
    // never twice
    expect(officeMilestone(s, w, { pid: 'p1', stat: 'g', n: 100, day: 31 })).toBeNull()
  })

  it('a milestone mostly played elsewhere earns nothing, unless it is historic or a pick\'s first tier', () => {
    const s = emptyOffice(2026)
    const w = world()
    // a veteran signed at 497 games plays three for you: no "500th game" puck
    for (let d = 1; d <= 3; d++) officeGame(s, w, { day: d, playoff: false, oppId: 'a', goalsFor: 3, goalsAgainst: 1, lines: [skater('p3')] })
    expect(officeMilestone(s, w, { pid: 'p3', stat: 'gp', n: 500, day: 3 })).toBeNull()
    expect(officeMilestone(s, w, { pid: 'p3', stat: 'g', n: 200, day: 3 })).toBeNull()
    // the historic tiers count wherever they were played
    const gp1000 = officeMilestone(s, w, { pid: 'p3', stat: 'gp', n: 1000, day: 4 })!
    expect(gp1000.model).toBe('puckGold')
    expect(officeMilestone(s, w, { pid: 'p3', stat: 'p', n: 1000, day: 4 })).not.toBeNull()
    // your own pick's first 100 goals: always
    officeScanChronicle(s, w, [ev({ kind: 'draftPick', day: 0, playerIds: ['p2'], details: { round: 5, overallPick: 140 } })])
    expect(officeMilestone(s, w, { pid: 'p2', stat: 'g', n: 100, day: 5 })).not.toBeNull()
    expect(officeMilestone(s, w, { pid: 'p2', stat: 'g', n: 200, day: 6 })).toBeNull()
  })

  it('the puck case: one puck per player per stat, the best 32, laid out oldest first', () => {
    const s = emptyOffice(2026)
    const w = world()
    // a 1,000-game man, then the same player at 1,500: the higher tier takes the stand
    const a = officeMilestone(s, w, { pid: 'p1', stat: 'gp', n: 1000, day: 10 })!
    const b = officeMilestone(s, w, { pid: 'p1', stat: 'gp', n: 1500, day: 20 })!
    const inCase = new Set(Object.entries(s.slots).filter(([k]) => k.startsWith('case_')).map(([, v]) => v))
    expect(inCase.has(b.id)).toBe(true)
    expect(inCase.has(a.id)).toBe(false)
    // fill far beyond the case: it holds exactly CASE_CAPACITY, chronological, historic first
    for (let i = 0; i < 60; i++) {
      PLAYERS[`x${i}`] = { name: `Skater Number${i}`, pos: 'C', age: 30 }
      officeMilestone(s, world(2027 + Math.floor(i / 10)), { pid: `x${i}`, stat: i % 3 === 0 ? 'g' : 'gp', n: i % 3 === 0 ? 500 : 1000, day: 1 + (i % 10) * 10 })
    }
    const ids = Array.from({ length: CASE_CAPACITY }, (_, i) => s.slots[`case_${String(i).padStart(2, '0')}`])
    expect(ids.every(Boolean)).toBe(true)
    expect(Object.keys(s.slots).filter((k) => k.startsWith('case_'))).toHaveLength(CASE_CAPACITY)
    const items = ids.map((id) => s.items.find((x) => x.id === id)!)
    for (let i = 1; i < items.length; i++) expect(items[i]!.year * 1000 + items[i]!.day).toBeGreaterThanOrEqual(items[i - 1]!.year * 1000 + items[i - 1]!.day)
    expect(casePucks(s).length).toBe(61)
    expect(OFFICE_SLOTS.filter((x) => x.affinity === 'case')).toHaveLength(CASE_CAPACITY)
    expect(OFFICE_SLOTS.some((x) => x.affinity === 'puck')).toBe(false)
  })

  it('a win streak: under twelve earns nothing; ten finishes the challenge and the run folds into it', () => {
    const s = emptyOffice(2026)
    const w = world()
    for (let d = 1; d <= 9; d++) officeGame(s, w, { day: d * 2, playoff: false, oppId: d % 2 ? 'a' : 'b', goalsFor: 4, goalsAgainst: 2, lines: [skater('p1')] })
    expect(officeGame(s, w, { day: 19, playoff: false, oppId: 'a', goalsFor: 1, goalsAgainst: 3, lines: [skater('p1')] })).toHaveLength(0)
    for (let d = 1; d <= 13; d++) officeGame(s, w, { day: 20 + d * 2, playoff: false, oppId: d % 2 ? 'a' : 'b', goalsFor: 4, goalsAgainst: 2, lines: [skater('p1')] })
    expect(s.challenges['tenStraight']?.done).toBe(true)
    const out = officeGame(s, w, { day: 50, playoff: false, oppId: 'a', goalsFor: 1, goalsAgainst: 3, lines: [skater('p1')] })
    // one item for one run: the challenge whiteboard now reads 13
    expect(out.filter((i) => i.kind === 'streak')).toHaveLength(0)
    const ten = s.items.find((i) => i.challengeId === 'tenStraight')!
    expect(ten.facts['n']).toBe(13)
    expect(officeBadge(ten)).toBe('13')
    // a later twelve-game run in another season is its own whiteboard
    const w2 = world(2027)
    for (let d = 1; d <= 12; d++) officeGame(s, w2, { day: d * 2, playoff: false, oppId: d % 2 ? 'a' : 'b', goalsFor: 4, goalsAgainst: 2, lines: [skater('p1')] })
    const wb = officeGame(s, w2, { day: 26, playoff: false, oppId: 'a', goalsFor: 1, goalsAgainst: 3, lines: [skater('p1')] }).find((i) => i.kind === 'streak')!
    expect(wb.facts['n']).toBe(12)
    expect(wb.plaque).toBe('12 STRAIGHT · 2027–28')
    noTells(wb.card, 'streak')
  })

  it('back-to-back shutouts: only in the playoffs', () => {
    const s = emptyOffice(2026)
    const w = world()
    officeGame(s, w, { day: 5, playoff: false, oppId: 'a', goalsFor: 2, goalsAgainst: 0, lines: [goalie('g1', 30, 0)] })
    expect(officeGame(s, w, { day: 7, playoff: false, oppId: 'b', goalsFor: 1, goalsAgainst: 0, lines: [goalie('g1', 28, 0)] })).toHaveLength(0)
    officeGame(s, w, { day: 205, playoff: true, oppId: 'a', goalsFor: 2, goalsAgainst: 0, lines: [goalie('g1', 30, 0)] })
    const out = officeGame(s, w, { day: 207, playoff: true, oppId: 'a', goalsFor: 1, goalsAgainst: 0, lines: [goalie('g1', 28, 0)] })
    expect(out).toHaveLength(1)
    expect(out[0]!.plaque).toContain('BACK-TO-BACK SHUTOUTS')
  })

  it('draft photo, first game and first goal of your own pick', () => {
    const s = emptyOffice(2026)
    officeScanChronicle(s, world(2026), [ev({ kind: 'draftPick', day: 0, playerIds: ['p2'], details: { round: 1, overallPick: 7 } })])
    expect(s.items.map((i) => i.kind)).toEqual(['draftPhoto'])
    expect(s.items[0]!.plaque).toBe('JONAH OKAFOR · 7TH OVERALL · 2026')
    const w2 = world(2027, undefined, { p2: 1 })
    officeGame(s, w2, { day: 3, playoff: false, oppId: 'b', goalsFor: 2, goalsAgainst: 1, lines: [skater('p2')] })
    const card = s.items.find((i) => i.kind === 'firstGame')!
    // the lineup card waits in the drawer until he has played 100 games for you
    expect(Object.values(s.slots)).not.toContain(card.id)
    for (let d = 4; d < 103; d++) officeGame(s, w2, { day: d, playoff: false, oppId: 'b', goalsFor: 2, goalsAgainst: 1, lines: [skater('p2')] })
    expect(Object.values(s.slots)).toContain(card.id)
    officeScanChronicle(s, world(2027, undefined, { p2: 4 }), [ev({ kind: 'milestone', year: 2027, day: 9, teamIds: ['u', 'a'], playerIds: ['p2'], details: { moment: 'firstGoal' } })])
    const fg = s.items.find((i) => i.kind === 'firstGoal')!
    expect(fg.card).toMatch(/Okafor/)
    noTells(fg.card, 'firstGoal')
    expect(Object.entries(s.slots).find(([, id]) => id === fg.id)?.[0]).toMatch(/^case_/)
    // a fifth-rounder's first goal is kept in the binder, not put on display
    officeScanChronicle(s, world(2027), [ev({ kind: 'draftPick', year: 2027, day: 0, playerIds: ['p1'], details: { round: 1, overallPick: 20 } }), ev({ kind: 'draftPick', year: 2027, day: 0, playerIds: ['g1'], details: { round: 5, overallPick: 140 } })])
    officeScanChronicle(s, world(2028), [ev({ kind: 'milestone', year: 2028, day: 9, teamIds: ['u', 'a'], playerIds: ['g1'], details: { moment: 'firstGoal' } })])
    const late = s.items.find((i) => i.kind === 'firstGoal' && i.playerIds[0] === 'g1')!
    expect(late.affinity).toEqual([])
    expect(Object.values(s.slots)).not.toContain(late.id)
    // another club's player scoring his first is not yours
    officeScanChronicle(s, world(2027), [ev({ kind: 'milestone', year: 2027, day: 10, teamIds: ['u', 'a'], playerIds: ['p3'], details: { moment: 'firstGoal' } })])
    expect(s.items.filter((i) => i.kind === 'firstGoal' && i.playerIds[0] === 'p3')).toHaveLength(0)
  })

  it('a top-5% trade with a core player is framed; a pick-only swap, a routine deal and AI-to-AI trades are not', () => {
    const s = emptyOffice(2026)
    // a season's worth of league trades sets the value bar (values 1..40; the top 5% is 39+)
    s.tradeValuesAll = Array.from({ length: 40 }, (_, i) => i + 1)
    const value = (e: ChronicleEvent): number | null => (e.playerIds.length ? 45 : null)
    // a routine deal (value 10) is not framed even when a first-round pick moves
    officeScanChronicle(s, world(), [ev({ kind: 'trade', teamIds: ['u', 'b'], playerIds: ['p1'], details: {
      assetsOut: [{ kind: 'pick', pickRef: '2027-R1-u', label: '2027 R1 (GRC)' }], assetsIn: [{ kind: 'player', playerId: 'p1', label: 'C Tomas Rehak' }],
    } })], { tradeValue: () => 10, corePlayer: () => true })
    expect(s.items.filter((i) => i.kind === 'bigTrade')).toHaveLength(0)
    // a big pick-only swap is never a frame
    officeScanChronicle(s, world(), [ev({ kind: 'trade', teamIds: ['u', 'b'], details: {
      assetsOut: [{ kind: 'pick', pickRef: '2027-R1-u', label: '2027 R1 (GRC)' }], assetsIn: [{ kind: 'pick', pickRef: '2027-R1-b', label: '2027 R1 (KES)' }],
    } })], { tradeValue: () => 45, corePlayer: () => true })
    expect(s.items.filter((i) => i.kind === 'bigTrade')).toHaveLength(0)
    // a big trade of depth players is not framed either
    officeScanChronicle(s, world(), [ev({ kind: 'trade', teamIds: ['u', 'b'], playerIds: ['p1'], details: {
      assetsOut: [], assetsIn: [{ kind: 'player', playerId: 'p1', label: 'C Tomas Rehak' }],
    } })], { tradeValue: value, corePlayer: () => false })
    expect(s.items.filter((i) => i.kind === 'bigTrade')).toHaveLength(0)
    officeScanChronicle(s, world(), [
      ev({ kind: 'trade', teamIds: ['a', 'b'], userInvolved: false, details: { assetsOut: [{ kind: 'pick', pickRef: '2027-R1-a', label: '2027 R1 (PEG)' }], assetsIn: [] } }),
      ev({ kind: 'trade', teamIds: ['u', 'a'], playerIds: ['p3', 'p2'], details: {
        assetsOut: [{ kind: 'player', playerId: 'p3', label: 'LW Eli Ward' }, { kind: 'pick', pickRef: '2027-R1-u', label: '2027 R1 (GRC)' }],
        assetsIn: [{ kind: 'player', playerId: 'p2', label: 'D Jonah Okafor' }],
      } }),
    ], { gmOf: () => 'Dale Morrow', tradeValue: value, corePlayer: (pid) => pid === 'p2' })
    const t = s.items.filter((i) => i.kind === 'bigTrade')
    expect(t).toHaveLength(1)
    expect(t[0]!.plaque).toBe('TRADE · NOV 9, 2026 · WITH PEG')
    noTells(t[0]!.card, 'trade')
    // hindsight sticker + 'Won the trade'
    officeHindsight(s, world(2028), [`trade:${t[0]!.chronicleId}:won`])
    expect(t[0]!.sticker?.gold).toBe(true)
    expect(s.challenges['wonTheTrade']?.done).toBe(true)
  })

  it('the Cup: centre niche, ring box on the desk, back-to-back and dynasty', () => {
    const s = emptyOffice(2026)
    for (const y of [2026, 2027, 2029]) {
      setCupFacts(s, { finalOppId: 'a', series: '4–2', clinchGame: 6, clinchScore: '3–1', captainId: 'p1', priorTitles: [] })
      officeScanChronicle(s, world(y), [ev({ kind: 'championship', year: y, day: 230 })])
    }
    const cups = s.items.filter((i) => i.kind === 'cup' && i.model === 'cup')
    expect(cups).toHaveLength(3)
    expect(cups[0]!.plaque).toBe('CONTINENTAL CUP · 2026–27 CHAMPIONS')
    expect(s.slots['centre']).toBeDefined()
    expect(s.items.find((i) => i.id === s.slots['centre'])!.model).toBe('cup')
    expect(s.challenges['backToBack']?.done).toBe(true)
    expect(s.challenges['dynasty']?.done).toBe(true)
    for (const c of cups) expect(c.plaque + c.card).not.toMatch(TRADEMARKS)
  })

  it('series: conference title, road warriors, down 3–1', () => {
    const s = emptyOffice(2026)
    const out = officeSeriesWon(s, world(), { day: 210, round: 2, rounds: 4, oppId: 'b', homeIce: false, games: [false, true, false, false, true, true, true], clinchScore: '2–1', conferenceName: 'Eastern Conference' })
    expect(out.map((i) => i.kind).sort()).toEqual(['challenge', 'challenge', 'conferenceTitle'])
    expect(s.challenges['roadWarriors']?.done && s.challenges['down31']?.done).toBe(true)
  })

  it('kept board promises; a missed one leaves nothing behind', () => {
    const s = emptyOffice(2026)
    expect(officePromise(s, world(), { met: false, kind: 'playoffBerth', text: 'x', chronicleId: 'ch-1' })).toBeNull()
    const it = officePromise(s, world(), { met: true, kind: 'finishAtLeast', value: 8, text: 'x', chronicleId: 'ch-2' })!
    expect(it.card).toMatch(/finish 8th or better/)
  })
})

function summary(over: Partial<OfficeSeasonSummary> = {}): OfficeSeasonSummary {
  return {
    day: 240, wins: 52, losses: 21, otl: 9, points: 113, gamesPlayed: 82, rank: 1, teams: 16, madePlayoffs: true,
    divisionName: 'Lakes Division', divisionRank: 1, divisionSecond: { teamId: 'b', points: 107 }, leagueSecond: { teamId: 'a', points: 109 },
    presidents: true, wonCup: false, awards: [{ awardId: 'Most Valuable Player', pid: 'p1', value: '104 PTS' }], topScorer: { pid: 'p1', points: 104 },
    retiredNumbers: [], gmStanding: 60, rivalId: 'a', forwardsByToi: [], defenceByToi: [], goalies: [], ahlPlayers: [], openFeuds: 0, ...over,
  }
}

describe('season end', () => {
  it('division pennant, best-record shield, the award — names from the league', () => {
    const s = emptyOffice(2026)
    officeSeasonEnd(s, world(2026, { 'Most Valuable Player': 'Mod MVP Trophy', bestRecord: 'Mod Shield' }), summary())
    const kinds = s.items.map((i) => i.kind)
    expect(kinds).toContain('divisionTitle')
    expect(kinds).toContain('bestRecord')
    expect(kinds).toContain('award')
    expect(s.items.find((i) => i.kind === 'award')!.plaque).toBe('MOD MVP TROPHY · TOMAS REHAK · 2026–27')
    expect(s.items.find((i) => i.kind === 'bestRecord')!.plaque).toBe('MOD SHIELD · 2026–27')
    const div = s.items.find((i) => i.kind === 'divisionTitle')!
    expect(div.plaque).toBe('LAKES DIVISION CHAMPIONS · 2026–27')
    for (const it of s.items) noTells(it.card, it.kind)
    expect(s.challenges['quietRoom']?.done).toBe(true)
  })

  it('season-end challenges read real ledgers: everybody eats, worst to first, good word', () => {
    const s = emptyOffice(2026)
    const w = world()
    // a bottom-five season first
    officeSeasonEnd(s, w, summary({ rank: 15, madePlayoffs: false, divisionRank: 6, presidents: false, awards: [], points: 61, wins: 25 }))
    expect(s.challenges['worstToFirst']).toBeUndefined()
    const w2 = world(2027)
    for (const pid of ['p1', 'p2', 'p3', 'g1']) {
      for (let k = 0; k < 20; k++) officeGame(s, w2, { day: 2 + k, playoff: false, oppId: 'a', goalsFor: 5, goalsAgainst: 1, lines: [skater(pid, 1)] })
    }
    officeSeasonEnd(s, w2, summary({ gmStanding: 80, divisionRank: 2, presidents: false, awards: [] }))
    expect(s.challenges['worstToFirst']?.done).toBe(true)
    expect(s.challenges['everybodyEats']?.done).toBe(true)
    expect(s.challenges['goodWord']?.done).toBe(true)
  })

  it('no challenge has a failure state: nothing is ever marked failed or taken away', () => {
    const s = emptyOffice(2026)
    officeSeasonEnd(s, world(), summary({ rank: 16, madePlayoffs: false, wins: 10, points: 30, divisionRank: 8, presidents: false, awards: [], openFeuds: 3 }))
    for (const c of Object.values(s.challenges)) expect(c.done).toBe(true)
    expect(CHALLENGES).toHaveLength(22)
  })
})

describe('the wall and the room', () => {
  it('overflow goes to the binder; best items keep the wall', () => {
    const s: OfficeState = emptyOffice(2026)
    for (let y = 2026; y < 2034; y++) officeSeasonEnd(s, world(y), summary({ awards: [] }))
    placeItems(s)
    const placed = new Set(Object.values(s.slots))
    expect(placed.size).toBeLessThanOrEqual(OFFICE_SLOTS.length)
    expect(s.items.length - placed.size).toBeGreaterThan(0)
    // the best-record shields (rank 76) keep their places over the pennants (rank 66)
    for (const it of s.items.filter((i) => i.kind === 'bestRecord').slice(-4)) expect(placed.has(it.id)).toBe(true)
  })

  it('an old save comes forward: rail pucks move into the case, the game-7 puck goes under a dome', () => {
    const s: OfficeState = emptyOffice(2026)
    s.items.push(
      { id: 'of-2026-0001', kind: 'milestonePuck', year: 2026, day: 5, playerIds: ['p1'], teamIds: [], facts: { n: 500, stat: 'game' }, plaque: 'X', card: 'Y', model: 'puckGold', affinity: ['puck' as never, 'shelf'], rank: 40 },
      { id: 'of-2026-0002', kind: 'challenge', challengeId: 'down31', year: 2026, day: 210, playerIds: [], teamIds: [], facts: {}, plaque: 'X', card: 'Y', model: 'puckGold', affinity: ['puck' as never, 'shelf'], rank: 68 },
    )
    s.slots = { rail_10: 'of-2026-0001', rail_11: 'of-2026-0002' }
    normalizeOffice(s)
    expect(s.slots['case_00']).toBe('of-2026-0001')
    expect(s.items[1]!.model).toBe('puckDome')
    expect(Object.entries(s.slots).find(([, v]) => v === 'of-2026-0002')?.[0]).toMatch(/^trophy_/)
    expect(Object.keys(s.slots).some((k) => k.startsWith('rail_'))).toBe(false)
  })

  it('evolves: boxes on day one, gone after the first season; tier rises with titles', () => {
    const s = emptyOffice(2026)
    expect(officeEvolution(s, 50).boxes).toBe(3)
    officeGame(s, world(), { day: 1, playoff: false, oppId: 'a', goalsFor: 1, goalsAgainst: 0, lines: [] })
    expect(officeEvolution(s, 50).boxes).toBe(2)
    officeSeasonEnd(s, world(), summary({ awards: [] }))
    const e = officeEvolution(s, 50)
    expect(e.boxes).toBe(0)
    expect(e.tier).toBe(1)
    setCupFacts(s, {})
    officeScanChronicle(s, world(2027), [ev({ kind: 'championship', year: 2027, day: 230 })])
    expect(officeEvolution(s, 50).tier).toBe(2)
  })
})
