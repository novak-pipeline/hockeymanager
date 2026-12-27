/** Card packs, the pure half: printing, the seal, tiers, book value, callouts, missions, text. */
import { describe, expect, it } from 'vitest'
import {
  bookValue, cardHeat, cardTrend, cardValue, emptyCards, notePeaks, repriceCards, findSpikes, grantPack, markCardsSeen, markValues, normalizeCards, openPack, queueInsert,
  MARKS_KEPT, PACK_SIZE, SPIKE_MAX_PER_SEASON,
  type Card, type CardCandidate, type CardFacts, type CardStanding, type CardState, type CardTier, type CardWorld, type LegendCandidate,
} from './cardPacks'
import { bankedStature, levelStature, madeIt, tierOfRank } from './cardWorld'
import { finishMissions, missionList, wantedPlayers, type MissionWorld } from './cardMissions'
import { cardsAfterDay, cardsSeasonEnd, cardsYearClose, type CardDay, type CardDesk } from './cardDesk'
import { baseNote, cupGoalNote, foilNote, packMail, packReason, playoffNote, spikeMail, PACK_NAMES, type PackReasonFacts } from '@engine/story/cardCopy'
import type { CollectibleItem } from './office'

const USER = 't0'
/** 8 clubs of 20 men plus a farm of 10 each; the first men of each club are its best. */
function world(opts: { year?: number; stature?: (pid: string) => number; legends?: LegendCandidate[]; seed?: number } = {}): CardWorld {
  const pool: CardCandidate[] = []
  for (let t = 0; t < 8; t++) {
    for (let i = 0; i < 20; i++) pool.push({ pid: `p${t}-${i}`, tier: (i === 0 ? 3 : i < 4 ? 2 : i < 10 ? 1 : 0) as CardTier, where: 'club', org: t === 0 })
    for (let i = 0; i < 10; i++) pool.push({ pid: `f${t}-${i}`, tier: 0, where: 'farm', org: t === 0 })
  }
  const by = new Map(pool.map((c) => [c.pid, c]))
  const facts = (pid: string): CardFacts | null => {
    const c = by.get(pid)
    return c ? { name: `Man ${pid}`, pos: pid.endsWith('9') ? 'G' : pid.endsWith('8') ? 'D' : 'C', age: 25, tid: `t${pid[1]}`, team: `Club ${pid[1]}`, ...(c.where === 'farm' ? { where: 'farm' as const } : {}) } : null
  }
  return {
    seed: opts.seed ?? 99, year: opts.year ?? 2027, date: 'Jan 3, 2028', clubName: 'Club 0',
    pool: () => pool, candidate: (pid) => by.get(pid) ?? null, facts, legends: () => opts.legends ?? [], stature: opts.stature ?? (() => 5),
  }
}
const why: PackReasonFacts = { kind: 'opening', club: 'Club 0' }
const fill = (s: CardState, w: CardWorld, n: number): void => { for (let i = 0; i < n; i++) grantPack(s, w, { theme: 'challenge', key: `k${w.year}-${i}`, reason: why }) }

describe('printing a pack', () => {
  it('prints five different men, at least one of your own, and nothing but Bronze never happens', () => {
    const s = emptyCards(2027), w = world()
    fill(s, w, 18)
    for (const p of s.packs) {
      expect(p.cards).toHaveLength(PACK_SIZE)
      expect(new Set(p.cards.map((c) => c.pid)).size).toBe(PACK_SIZE)
      expect(p.cards.some((c) => w.candidate(c.pid)?.org), p.id).toBe(true)
      expect(p.cards.some((c) => c.tier > 0), p.id).toBe(true)
      const heat = p.cards.map(cardHeat)
      expect(heat, 'the best card is last').toEqual([...heat].sort((a, b) => a - b))
    }
  })

  it('never prints the same man twice in one season, across every pack, and can again the next season', () => {
    const s = emptyCards(2027)
    fill(s, world(), 40)
    const keys = s.packs.flatMap((p) => p.cards.map((c) => c.pid))
    expect(new Set(keys).size).toBe(keys.length)
    fill(s, world({ year: 2028 }), 40)
    const all = s.packs.flatMap((p) => p.cards.map((c) => `${c.pid}:${c.y}`))
    expect(new Set(all).size).toBe(all.length)
    expect(new Set(s.packs.flatMap((p) => p.cards.map((c) => c.pid))).size).toBeLessThan(all.length)
  })

  it('is the same pack for the same seed and key whatever came before it, and pays a key once', () => {
    const a = emptyCards(2027), b = emptyCards(2027)
    const names = (p: ReturnType<typeof grantPack>): string[] => p!.cards.map((c) => c.pid)
    const pa = grantPack(a, world(), { theme: 'milestone', key: 'x', reason: why })
    const pb = grantPack(b, world(), { theme: 'milestone', key: 'x', reason: why })
    expect(names(pa)).toEqual(names(pb))
    expect(grantPack(a, world(), { theme: 'milestone', key: 'x', reason: why })).toBeNull()
    expect(names(grantPack(emptyCards(2027), world({ seed: 100 }), { theme: 'milestone', key: 'x', reason: why }))).not.toEqual(names(pa))
  })

  it('favours stars only slightly: depth men and farmhands turn up all the time', () => {
    const tiers = [0, 0, 0, 0]
    let farm = 0, n = 0
    for (let seed = 0; seed < 300; seed++) {
      const p = grantPack(emptyCards(2027), world({ seed }), { theme: 'challenge', key: 'k', reason: why })!
      for (const c of p.cards) { tiers[c.tier]!++; n++; if (c.where === 'farm') farm++ }
    }
    expect(tiers[0]! / n).toBeGreaterThan(0.35)
    expect(tiers[3]! / n).toBeGreaterThan(0.03)
    expect(tiers[3]! / n).toBeLessThan(0.12)
    expect(farm / n).toBeGreaterThan(0.1)
  })

  it('puts what was earned on the ice into the next pack, the one of one first', () => {
    const s = emptyCards(2027), w = world()
    queueInsert(s, w, 'p0-12', 'rookie', 'First game.')
    queueInsert(s, w, 'p0-13', 'rookie', 'First game.')
    queueInsert(s, w, 'p0-14', 'one', 'The goal.', 2)
    const p = grantPack(s, w, { theme: 'cup', key: 'cup', reason: why })!
    expect(p.cards[4]).toMatchObject({ pid: 'p0-14', print: 'one', tier: 2, from: 'cup' })
    expect(p.cards.filter((c) => c.print === 'rookie')).toHaveLength(1)
    expect(s.inserts).toHaveLength(1)
  })

  it('prints each legend once and signs one a pack', () => {
    const legends: LegendCandidate[] = Array.from({ length: 4 }, (_, i) => ({ pid: `lg:${i}`, tier: 2, club: true, number: i + 1, facts: { name: `Old ${i}`, pos: 'C' } }))
    const s = emptyCards(2027), w = world({ legends })
    const first = grantPack(s, w, { theme: 'legends', key: 'a', reason: why, themed: 3 })!
    expect(first.cards.filter((c) => c.print === 'auto')).toHaveLength(1)
    expect(first.cards.filter((c) => c.print === 'legend')).toHaveLength(2)
    grantPack(s, w, { theme: 'legends', key: 'b', reason: why, themed: 3 })
    const ids = s.packs.flatMap((p) => p.cards).filter((c) => c.pid.startsWith('lg:')).map((c) => c.pid)
    expect(ids).toHaveLength(4)
    expect(new Set(ids).size).toBe(4)
  })
})

describe('opening', () => {
  it('moves the printed cards to the binder once', () => {
    const s = emptyCards(2027)
    const p = grantPack(s, world(), { theme: 'opening', key: 'o', reason: why })!
    const printed = p.cards.map((c) => c.id)
    expect(openPack(s, p.id)!.cards.map((c) => c.id)).toEqual(printed)
    expect(s.packs).toHaveLength(0)
    expect(s.cards.map((c) => c.id)).toEqual(printed)
    expect(s.cards.every((c) => c.fresh === 1)).toBe(true)
    expect(openPack(s, p.id)).toBeNull()
    markCardsSeen(s, [printed[0]!])
    expect(s.cards.filter((c) => c.fresh)).toHaveLength(4)
    markCardsSeen(s)
    expect(s.cards.some((c) => c.fresh)).toBe(false)
  })

  it('fills in whatever an older save is missing', () => {
    const s = normalizeCards({ cards: [], packs: [], n: 4 }, 2030)
    expect(s).toMatchObject({ version: 1, n: 4, inserts: [], keys: [], missions: {}, startYear: 2030 })
    const told = normalizeCards({ cards: [{ note: 'Al Man, Al Man broke the franchise record for career goals record (56), Oct 21, 2028.' }, { note: 'Al Man, 100th career goal, Dec 20, 2029.' }] as Card[] }, 2030)
    expect(told.cards.map((c) => c.note)).toEqual(['Al Man broke the franchise record for career goals (56), Oct 21, 2028.', 'Al Man, 100th career goal, Dec 20, 2029.'])
  })
})

describe('tier and book value', () => {
  it('reads tier off the rank at the position, scaled to the size of the league', () => {
    expect([0, 13, 14, 74, 75, 269, 270].map((r) => tierOfRank(r, 'F', 32))).toEqual([3, 3, 2, 2, 1, 1, 0])
    expect(tierOfRank(7, 'F', 16)).toBe(2)
    expect(tierOfRank(2, 'G', 32)).toBe(3)
    expect(levelStature(0, 'F', 32)).toBeGreaterThan(levelStature(20, 'F', 32))
    expect(levelStature(200, 'F', 32)).toBeGreaterThan(levelStature(400, 'F', 32))
  })

  it('makes a Bronze draft card of a future star valuable', () => {
    const kid = { tier: 0 as CardTier, print: 'draft' as const, y: 2027 }
    const asAKid = cardValue(kid, levelStature(400, 'F', 32), 2027)
    const calder = cardValue(kid, levelStature(20, 'F', 32) + bankedStature({ awards: ['Rookie of the Year'], goals: 30, points: 70, gp: 80, shutouts: 0, hall: false }), 2029)
    expect(calder).toBeGreaterThan(asAKid * 10)
  })

  const card = (over: Partial<Card> = {}): Card => ({ id: 'c1', pid: 'p', name: 'A B', pos: 'C', y: 2028, tier: 1, print: 'base', fin: 'holo', note: '', from: 'opening', marks: [], ...over })
  const guide = (year: number, st: CardStanding): CardWorld => ({ ...world({ year }), stature: () => st.now, standing: () => st })

  it('banks a career: every part only grows, and a star of twenty seasons is worth more than a regular', () => {
    const base = { awards: [] as string[], goals: 100, points: 250, gp: 400, shutouts: 0, hall: false }
    const v = bankedStature(base)
    for (const more of [{ goals: 101 }, { points: 251 }, { gp: 401 }, { awards: ['Stanley Cup'] }, { awards: ['Playoff MVP'] }, { hall: true }]) expect(bankedStature({ ...base, ...more }), JSON.stringify(more)).toBeGreaterThan(v)
    const goalie = { awards: [], goals: 0, points: 3, gp: 300, shutouts: 20, wins: 150, pos: 'G', hall: false }
    expect(bankedStature({ ...goalie, wins: 151 })).toBeGreaterThan(bankedStature(goalie))
    expect(bankedStature({ ...goalie, shutouts: 21 })).toBeGreaterThan(bankedStature(goalie))
    expect(bankedStature({ ...base, goals: 600, points: 1600, gp: 1400 })).toBeGreaterThan(v * 5)
  })

  it('never lets a made career lose value with age, and lifts it for the end of it and the Hall', () => {
    const c = card()
    notePeaks({ ...emptyCards(2028), cards: [c] }, guide(2028, { now: 140, kept: 1, lift: 0 }))
    const best = bookValue(c, guide(2028, { now: 140, kept: 1, lift: 0 }))
    let last = best
    for (const [year, now] of [[2029, 120], [2030, 90], [2031, 60], [2032, 40]] as const) {
      const v = bookValue(c, guide(year, { now, kept: 1, lift: 0 }))
      expect(v).toBeGreaterThanOrEqual(last)
      last = v
    }
    const retired = bookValue(c, guide(2032, { now: 60, kept: 1, lift: 20 }))
    expect(retired).toBeGreaterThan(last)
    expect(bookValue(c, guide(2032, { now: 150, kept: 1, lift: 110 }))).toBeGreaterThan(retired)
  })

  it('lets the hype on a young man settle when he never makes it', () => {
    expect(madeIt({ gp: 30, hall: false })).toBeLessThan(0.15)
    expect(madeIt({ gp: 300, hall: false })).toBe(1)
    expect(madeIt({ gp: 150, pos: 'G', hall: false })).toBe(1)
    const c = card({ tier: 0, fin: undefined as never })
    notePeaks({ ...emptyCards(2028), cards: [c] }, guide(2028, { now: 80, kept: 0.1, lift: 0 }))
    expect(bookValue(c, guide(2031, { now: 5, kept: madeIt({ gp: 60, hall: false }), lift: 0 }))).toBeLessThan(bookValue(c, guide(2028, { now: 80, kept: 0.1, lift: 0 })) / 3)
  })

  it('puts a binder priced by the first guide right at once, with no jump, no fall and no mail', () => {
    // a Silver Holo printed at 230 that the old guide had at 223 last summer and 69 the day he retired
    const s = normalizeCards({ n: 9, startYear: 2028, cards: [card({ marks: [230, 223] })] }, 2030)
    expect(s.guide).toBeUndefined()
    const w = guide(2030, { now: 28, kept: 1, lift: 0 })
    repriceCards(s, w)
    const c = s.cards[0]!
    expect(bookValue(c, w)).toBeGreaterThanOrEqual(230)
    expect(c.marks[0]).toBe(230)
    expect(cardTrend(c, bookValue(c, w))).toBe(0)
    expect(findSpikes(s, w)).toHaveLength(0)
    const again = JSON.stringify(s)
    repriceCards(s, w)
    expect(JSON.stringify(s)).toBe(again)
    expect(normalizeCards(JSON.parse(again) as CardState, 2030).guide).toBe(2)
  })

  it('keeps a few marks, the printed one always', () => {
    const s = emptyCards(2027)
    openPack(s, grantPack(s, world(), { theme: 'opening', key: 'o', reason: why })!.id)
    const printed = s.cards[0]!.marks[0]
    for (let i = 1; i < 15; i++) markValues(s, world({ year: 2027 + i, stature: () => 5 + i }))
    expect(s.cards[0]!.marks).toHaveLength(MARKS_KEPT)
    expect(s.cards[0]!.marks[0]).toBe(printed)
    const v = cardValue(s.cards[0]!, 40, 2041)
    expect(cardTrend(s.cards[0]!, v)).toBe(v - s.cards[0]!.marks[MARKS_KEPT - 1]!)
  })

  it('calls out a jump, a couple a season at most and not the same card twice running', () => {
    const s = emptyCards(2027)
    for (const k of ['a', 'b']) openPack(s, grantPack(s, world(), { theme: 'opening', key: k, reason: why })!.id)
    expect(findSpikes(s, world())).toHaveLength(0)
    const up = world({ stature: () => 120 })
    const hits = findSpikes(s, up)
    expect(hits).toHaveLength(SPIKE_MAX_PER_SEASON)
    expect(hits[0]!.to).toBeGreaterThan(hits[0]!.from * 2)
    expect(findSpikes(s, up)).toHaveLength(0)
    const next = findSpikes(s, world({ year: 2028, stature: () => 300 }))
    expect(next.map((h) => h.card.id).some((id) => hits.some((h) => h.card.id === id))).toBe(false)
  })
})

const missionWorld = (over: Partial<MissionWorld> = {}): MissionWorld => ({
  drafts: [], fifty: [], rookies: [], rookieAward: 'Rookie of the Year', cupName: 'Continental Cup', nameOf: (p) => `Man ${p}`,
  clubs: Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, abbr: `C${i}` })), parentOf: (t) => t, clubId: USER, ...over,
})

describe('missions', () => {
  it('fills in from the binder, pays once and tells the printer who is missing', () => {
    const s = emptyCards(2027)
    const mw = missionWorld({ drafts: [{ classYear: 2027, men: [{ pid: 'f0-1', name: 'A' }, { pid: 'f0-2', name: 'B' }, { pid: 'f0-3', name: 'C' }] }] })
    const find = (): ReturnType<typeof missionList>[number] => missionList(s, mw).find((m) => m.id === 'draft:2027')!
    expect(find()).toMatchObject({ have: 0, need: 3, star: 'f0-1' })
    expect([...wantedPlayers(s, missionList(s, mw))].sort()).toEqual(['f0-1', 'f0-2', 'f0-3'])
    const p = grantPack(s, world(), { theme: 'draft', key: 'd', reason: why, themed: 3, picks: ['f0-1', 'f0-2', 'f0-3'].map((pid) => ({ pid, print: 'draft' as const })) })!
    openPack(s, p.id)
    expect(finishMissions(s, missionList(s, mw), 2027).map((m) => m.id)).toContain('draft:2027')
    expect(finishMissions(s, missionList(s, mw), 2028)).toHaveLength(0)
    expect(wantedPlayers(s, missionList(s, mw)).size).toBe(0)
  })
})

const desk = (over: Partial<CardDesk> = {}): CardDesk => ({ state: emptyCards(2027), world: world(), missions: missionWorld(), userTeamId: USER, clubName: 'Club 0', ...over })
const item = (over: Partial<CollectibleItem>): CollectibleItem => ({ id: 'of-1', kind: 'challenge', year: 2027, day: 10, playerIds: [], teamIds: [], facts: {}, plaque: 'X', card: '', model: 'puck', affinity: [], rank: 1, ...over })
const day = (over: Partial<CardDay> = {}): CardDay => ({ played: true, gamesManaged: 1, officeItems: [], seriesWon: [], playoffLines: [], cupName: 'Continental Cup', cupGoal: null, cupRoster: [], checkSpikes: false, awardsThisYear: [], ...over })
const line = (id: string, teamId: string, g: number, a: number): CardDay['playoffLines'][number] => ({ id, name: id, teamId, position: 'C', gp: 12, goals: g, assists: a, saves: 0, shotsAgainst: 0 })

describe('what earns a pack', () => {
  it('the first game, once', () => {
    const d = desk()
    expect(cardsAfterDay(d, day())).toHaveLength(1)
    expect(cardsAfterDay(d, day({ gamesManaged: 2 }))).toHaveLength(0)
    expect(d.state.packs[0]).toMatchObject({ theme: 'opening', reason: 'Your first game running the Club 0.' })
  })

  it('a series, with the heroes of both benches; the Cup, with the one of one', () => {
    const d = desk()
    d.state.keys.push('opening')
    const lines = [...[1, 2, 3, 4, 5].map((i) => line(`p0-${i}`, 't0', 9 - i, 4)), ...[1, 2, 3].map((i) => line(`p3-${i}`, 't3', 6 - i, 2))]
    const win = { round: 1, final: false, roundName: 'First Round', oppId: 't3', opp: 'Club 3', score: '4–2' }
    cardsAfterDay(d, day({ seriesWon: [win], playoffLines: lines }))
    cardsAfterDay(d, day({ seriesWon: [win], playoffLines: lines }))
    expect(d.state.packs).toHaveLength(1)
    const heroes = d.state.packs[0]!.cards.filter((c) => c.print === 'playoff')
    expect(heroes).toHaveLength(4)
    expect(new Set(heroes.map((c) => c.tid))).toEqual(new Set(['t0', 't3']))
    cardsAfterDay(d, day({
      seriesWon: [{ ...win, round: 4, final: true }], playoffLines: lines, cupRoster: ['p0-1', 'p0-2'],
      cupGoal: { pid: 'p0-15', game: 6, score: '3–2', date: 'Jun 10, 2028', overtime: true },
    }))
    const cup = d.state.packs[1]!
    expect(cup.theme).toBe('cup')
    expect(cup.cards[4]).toMatchObject({ pid: 'p0-15', print: 'one' })
    expect(cup.cards[4]!.note).toBe('The goal that won the Continental Cup, in overtime. Game 6, 3–2 over the Club 3, Jun 10, 2028. One printed.')
    expect(d.state.cups).toEqual([{ y: 2027, pids: ['p0-1', 'p0-2'], name: 'Continental Cup' }])
  })

  it('an Office challenge, a milestone (three packs a season), an award on foil', () => {
    const d = desk()
    d.state.keys.push('opening')
    const items: CollectibleItem[] = []
    for (let i = 0; i < 5; i++) {
      items.push(item({ id: `of-m${i}`, kind: 'milestonePuck', playerIds: [`p0-${i}`], facts: { name: `Man ${i}`, nth: '100th', stat: 'goal', date: 'Dec 20, 2027' } }))
      cardsAfterDay(d, day({ officeItems: items }))
    }
    expect(d.state.packs.map((p) => p.theme)).toEqual(['milestone', 'milestone', 'milestone'])
    expect(d.state.packs[0]!.reason).toBe('Man 0, 100th career goal, Dec 20, 2027.')
    expect(d.state.packs[0]!.cards.some((c) => c.pid === 'p0-0')).toBe(true)
    items.push(item({ id: 'of-c', challengeId: 'tenStraight', facts: { challengeName: 'Ten straight' } }))
    cardsAfterDay(d, day({ officeItems: items }))
    expect(d.state.packs[3]).toMatchObject({ theme: 'challenge', reason: 'Challenge finished: Ten straight.' })
    items.push(item({ id: 'a1', kind: 'award', playerIds: ['p0-12'], facts: { name: 'Man 12', award: 'Scoring Title', value: '98 pts' } }))
    items.push(item({ id: 'a2', kind: 'award', playerIds: ['p0-12'], facts: { name: 'Man 12', award: 'Rookie of the Year' } }))
    cardsSeasonEnd(d, { officeItems: items, awards: [] })
    const foil = d.state.packs[4]!.cards.find((c) => c.print === 'foil')!
    expect(foil).toMatchObject({ pid: 'p0-12', tier: 2, note: 'Scoring Title and Rookie of the Year, 2027-28.' })
    expect(d.state.packs[4]!.reason).toBe('Man 12: Scoring Title and Rookie of the Year.')
  })

  it('the draft and the closed season, together in June, once', () => {
    const d = desk()
    const close = { officeItems: [], classYear: 2028, rank: 3, honours: [{ pid: 'p5-0', note: 'First in the league.' }], draft: Array.from({ length: 16 }, (_, i) => ({ pid: `f${i % 8}-${i < 8 ? 0 : 1}`, name: `Pick ${i}`, overall: i + 1, mine: i % 8 === 0 })) }
    expect(cardsYearClose(d, close)).toHaveLength(2)
    expect(cardsYearClose(d, close)).toHaveLength(0)
    const draft = d.state.packs[0]!
    expect(draft.cards.filter((c) => c.print === 'draft')).toHaveLength(4)
    expect(draft.cards.some((c) => c.pid === 'f0-0')).toBe(true)
    expect(d.state.packs[1]!.cards.some((c) => c.pid === 'p5-0')).toBe(true)
  })
})

describe('the words', () => {
  const texts: string[] = [
    ...([
      why, { kind: 'start' }, { kind: 'draft', classYear: 2028, picks: [] }, { kind: 'draft', classYear: 2028, picks: ['A B'] }, { kind: 'draft', classYear: 2028, picks: ['A B', 'C D'] },
      { kind: 'series', opp: 'Club 3', score: '4–2', round: 'First Round' }, { kind: 'cup', cup: 'Continental Cup', opp: 'Club 3', score: '4–2' }, { kind: 'milestone', marks: ['A', 'B'] },
      { kind: 'challenge', names: ['X', 'Y'] }, { kind: 'awards', wins: [{ name: 'A B', awards: ['MVP'] }] }, { kind: 'wrapped', y: 2027, rank: 2 }, { kind: 'retired', name: 'A B', number: 9 }, { kind: 'mission', name: 'M' },
    ] as PackReasonFacts[]).map(packReason),
    baseNote({ name: 'A', pos: 'D' }, 'k'), baseNote({ name: 'A', pos: 'G', where: 'farm' }, 'k'), baseNote({ name: 'A', pos: 'C', clubRank: 2 }, 'k'),
    foilNote({ award: 'MVP', y: 2027 }), playoffNote({ y: 2027, gp: 1, g: 0, a: 1 }), playoffNote({ y: 2027, gp: 9, g: 0, a: 0, goalie: { sv: 931 } }),
    cupGoalNote({ cup: 'Cup', game: 7, score: '2–1', opp: 'Club 3', date: 'Jun 1, 2028', overtime: false }),
    ...Array.from({ length: 12 }, (_, i) => Object.values(packMail({ theme: i % 2 ? 'awards' : 'cup', reason: 'R.', key: `${i}`, waiting: i })).join(' ')),
    ...Array.from({ length: 12 }, (_, i) => Object.values(spikeMail({ name: 'Al Moss', card: '2028 draft card', from: 6, to: 1200, best: i % 2 === 0, key: `${i}`, ...(i % 3 === 0 ? { award: 'Rookie of the Year' } : i % 3 === 1 ? { line: { gp: 40, g: 20, a: 1 } } : {}) })).join(' ')),
  ]
  it('has no holes, no doubled stops and no real trademarks', () => {
    for (const t of texts) {
      expect(t).not.toMatch(/undefined|NaN|\{|\}|\.\.|\bA [AEIO]| {2}/)
      expect(t).not.toMatch(/Stanley|Calder|\bNHL\b|1 assists|1 games/)
    }
    expect(Object.keys(PACK_NAMES)).toHaveLength(11)
  })
})
