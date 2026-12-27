/** Curated card sets: what a season gives, that every set can be finished, the chase, and what finishing pays. */
import { describe, expect, it } from 'vitest'
import { bookValue, emptyCards, finishOf, grantPack, openPack, type CardCandidate, type CardFacts, type CardState, type CardTier, type CardWorld } from './cardPacks'
import { missionList, RUN_SEASONS, type MissionWorld } from './cardMissions'
import { binderView, chaseSet, readySets, setPackDue, setShowcase, settleMissions, type CardDesk, type CardMail } from './cardDesk'
import { openSets, reachOf, setsOfSeason, CHASE_ODDS, SET_PACKS_PER_SEASON, type SetMan, type SetSeason, type SetSource } from './cardSets'
import { reachHint, setText } from '@engine/story/cardCopy'

const man = (pid: string): SetMan => ({ pid, name: `Man ${pid}`, pos: 'C' })
/** 6 clubs of 20. `gone`: men who have left the league. */
function world(o: { year?: number; gone?: string[]; noLate?: boolean; sets?: SetSource } = {}): CardWorld {
  const pool: CardCandidate[] = []
  for (let t = 0; t < 6; t++) for (let i = 0; i < 20; i++) {
    const pid = `p${t}-${i}`
    if (!o.gone?.includes(pid)) pool.push({ pid, tier: (i === 0 ? 3 : i < 4 ? 2 : i < 10 ? 1 : 0) as CardTier, where: 'club', org: t === 0 })
  }
  const by = new Map(pool.map((c) => [c.pid, c]))
  const facts = (pid: string): CardFacts => ({ name: `Man ${pid}`, pos: 'C', age: 25, tid: `t${pid[1]}`, team: `Club ${pid[1]}` })
  return {
    seed: 5, year: o.year ?? 2027, date: 'Jan 3, 2028', clubName: 'Club 0', pool: () => pool, candidate: (p) => by.get(p) ?? null,
    facts: (p) => (by.has(p) ? facts(p) : null), legends: () => [], stature: () => 5,
    lateFacts: (p, y) => (o.noLate ? null : { facts: { ...facts(p), age: 38 }, tier: 2, y }), ...(o.sets ? { sets: o.sets } : {}),
  }
}
const season = (y: number): SetSeason => ({
  champions: { club: 'Club 1', clubId: 't1', men: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => man(`p1-${i}`)) },
  rookies: [0, 1, 2, 3, 4, 5].map((i) => man(`p2-${i + (y % 5)}`)), awards: [0, 1, 2].map((i) => man(`p3-${i}`)),
  draft: [0, 1, 2, 3, 4].map((i) => man(`p4-${i}`)), topline: [0, 1, 2].map((i) => man(`p0-${i}`)),
})
const source: SetSource = { clubId: 't0', cupName: 'Continental Cup', season, club: () => ({ name: 'Club 0', legends: [], men: [0, 1, 2, 3, 4].map((i) => man(`p0-${i}`)) }) }
const missions: MissionWorld = { drafts: [], fifty: [], rookies: [], rookieAward: 'Rookie of the Year', cupName: 'Continental Cup', nameOf: (p) => `Man ${p}`, clubs: [], parentOf: (t) => t, clubId: 't0' }
const desk = (state: CardState, w: CardWorld): CardDesk => ({ state, world: w, missions, userTeamId: 't0', clubName: 'Club 0' })
const give = (s: CardState, w: CardWorld, pids: readonly string[]): void => {
  for (const pid of pids) s.cards.push({ ...(w.facts(pid) ?? { name: pid, pos: 'C' }), id: `c${++s.n}`, pid, y: w.year, tier: 1, print: 'base', note: '', from: 'opening', marks: [5] })
}

describe('drawing up the sets', () => {
  it('looks back on the last two closed seasons once, and writes every set down for good', () => {
    const s = emptyCards(2020)
    openSets(s, source, [2023, 2024, 2025, 2026])
    const ids = s.sets!.map((x) => x.id)
    expect(ids.filter((i) => i.startsWith('champs:'))).toEqual(['champs:2025', 'champs:2026'])
    expect(ids).toContain('club:t0')
    const was = JSON.stringify(s.sets)
    openSets(s, { ...source, club: () => ({ name: 'X', legends: [], men: [man('a'), man('b'), man('c')] }) }, [2026])
    setsOfSeason(s, source, 2026)
    expect(JSON.stringify(s.sets)).toBe(was)
  })
  it('leaves out your own Cup team, which has a collection already, and anything under three men', () => {
    const s = emptyCards(2026)
    setsOfSeason(s, { ...source, season: (y) => ({ ...season(y), champions: { ...season(y).champions!, clubId: 't0' }, awards: [man('p3-0')] }) }, 2026)
    expect(s.sets!.map((x) => x.kind).sort()).toEqual(['draft', 'topline'])
  })
})

describe('every set can be finished', () => {
  it('finishes a set of men who have all left the league, as late printings, by chasing it', () => {
    const s = emptyCards(2027)
    const men = season(2027).champions!.men
    s.sets = [{ id: 'champs:2027', kind: 'champions', y: 2027, name: 'The 2028 Club 1', blurb: '', men }]
    let packs = 0
    for (let year = 2028; year < 2036 && s.missions['champs:2027'] === undefined; year++) {
      const d = desk(s, world({ year, gone: men.map((m) => m.pid) }))
      chaseSet(d, 'champs:2027')
      for (let i = 0; i < 9; i++) {
        const list = missionList(s, missions, d.world)
        const set = list.find((m) => m.id === 'champs:2027')!
        expect(set.need).toBe(8)
        const c = s.chase ? CHASE_ODDS : 0
        const picks = set.wanted.map((pid) => ({ pid, how: 'late' as const, y: 2027, print: 'base' as const, set: set.name }))
        const p = grantPack(s, d.world, { theme: 'challenge', key: `${year}-${i}`, reason: { kind: 'opening', club: 'Club 0' }, chase: picks.length ? { odds: c, picks } : null })!
        packs++
        openPack(s, p.id)
        settleMissions(d)
      }
    }
    expect(s.missions['champs:2027']).toBeDefined()
    expect(packs).toBeGreaterThan(8)
    expect(s.cards.find((c) => c.pid === 'p1-0')).toMatchObject({ y: 2027, note: 'Printed late, for the set The 2028 Club 1.' })
  })
  it('does not ask for a man whose card cannot be printed any more', () => {
    const s = emptyCards(2027)
    s.sets = [{ id: 'x', kind: 'awards', y: 2026, name: 'X', blurb: '', men: [man('p1-0'), man('p1-1'), man('p1-2')] }]
    const w = world({ gone: ['p1-1'], noLate: true })
    expect(reachOf(s, w, 'p1-1', 2026)).toBe('gone')
    expect(missionList(s, missions, w).find((m) => m.id === 'x')).toMatchObject({ need: 2, have: 0, wanted: ['p1-0', 'p1-2'] })
    give(s, w, ['p1-0', 'p1-2'])
    expect(missionList(s, missions, w).find((m) => m.id === 'x')).toMatchObject({ need: 2, have: 2 })
  })
  it('never says that a missing man is waiting in a sealed pack', () => {
    const s = emptyCards(2027), w = world({ sets: source }), d = desk(s, w)
    readySets(d, [])
    const was = (): string => JSON.stringify(binderView({ desk: d, team: () => null, hasProfile: () => true, retired: () => false }).missions.find((m) => m.id === 'club:t0')!.slots)
    const before = was()
    grantPack(s, w, { theme: 'draft', key: 'a', reason: { kind: 'opening', club: 'Club 0' }, themed: 1, picks: [{ pid: 'p0-0' }] })
    expect(reachOf(s, w, 'p0-0', 2027)).toBe('sealed')
    expect(was()).toBe(before)
  })
  it('says where each missing man can come from', () => {
    const s = emptyCards(2027), w = world({ gone: ['p1-1'] })
    expect([reachOf(s, w, 'p0-1', 2026), reachOf(s, w, 'p1-0', 2026), reachOf(s, w, 'p1-1', 2026)]).toEqual(['own', 'club', 'late'])
    for (const r of ['own', 'club', 'farm', 'prospect', 'legend', 'late', 'gone'] as const) expect(reachHint(r, '2027-28')).toMatch(/^[A-Z].*\.$/)
    for (const kind of ['champions', 'rookies', 'awards', 'topline', 'draft', 'club'] as const) expect(JSON.stringify(setText({ kind, y: 2027, n: 5, club: 'Club 0', cup: 'Continental Cup' }))).not.toMatch(/undefined|NaN|\bone of\b/)
  })
})

describe('the chase', () => {
  const pack = (chase: Parameters<typeof grantPack>[2]['chase'], key: string): string[] =>
    grantPack(emptyCards(2027), world(), { theme: 'challenge', key, reason: { kind: 'opening', club: 'Club 0' }, chase: chase ?? null })!.cards.map((c) => c.pid)
  it('puts a needed man in about three packs of four and never makes a pack bigger', () => {
    const picks = [{ pid: 'p5-19', how: 'today' as const, y: 2026, print: 'base' as const, set: 'X' }]
    let hit = 0, plain = 0
    for (let i = 0; i < 300; i++) {
      const p = pack({ odds: CHASE_ODDS, picks }, `k${i}`)
      expect(p).toHaveLength(5)
      if (p.includes('p5-19')) hit++
      if (pack(null, `k${i}`).includes('p5-19')) plain++
    }
    expect(hit / 300).toBeGreaterThan(0.65)
    expect(hit / 300).toBeLessThan(0.85)
    expect(plain / 300).toBeLessThan(0.1)
  })
  it('can only be set on an unfinished list of names, and comes off', () => {
    const s = emptyCards(2027), d = desk(s, world({ sets: source }))
    readySets(d, [2026])
    chaseSet(d, 'tiers'); expect(s.chase).toBeUndefined()
    chaseSet(d, 'champs:2026'); expect(s.chase).toBe('champs:2026')
    chaseSet(d, null); expect(s.chase).toBeUndefined()
  })
})

describe('what a finished set pays', () => {
  it('pays two packs a season at most, keeps the rest for the next one, and a big set brings a rare finish', () => {
    const s = emptyCards(2027), w = world({ sets: source }), d = desk(s, w)
    readySets(d, [2026])
    give(s, w, s.sets!.flatMap((x) => x.men.map((m) => m.pid)))
    s.missions = { tiers: 2027, lineup: 2027, clubs: 2027 }
    const mail: CardMail[] = settleMissions(d)
    expect(s.packs).toHaveLength(SET_PACKS_PER_SEASON)
    expect(mail).toHaveLength(SET_PACKS_PER_SEASON)
    const owed = s.due!.length
    expect(owed).toBe(s.sets!.length - SET_PACKS_PER_SEASON)
    expect(settleMissions(d)).toHaveLength(0)
    expect(setPackDue(s, 2027)).toBe(false)
    expect(setPackDue(s, 2028)).toBe(true)
    settleMissions(desk(s, world({ year: 2028, sets: source })))
    expect(s.packs).toHaveLength(SET_PACKS_PER_SEASON + Math.min(owed, SET_PACKS_PER_SEASON))
    const rare = s.packs.filter((p) => p.theme === 'set')
    expect(rare.length).toBeGreaterThan(0)
    for (const p of rare) {
      expect(p.cards.some((c) => finishOf(c)), p.reason).toBe(true)
      for (const c of p.cards) expect(c.marks[0]).toBe(bookValue(c, { ...w, year: p.y }))
    }
  })
  it('gives a use to a man you have many cards of: four seasons of him earn a signed one', () => {
    const s = emptyCards(2024)
    for (let y = 2024; y < 2024 + RUN_SEASONS; y++) give(s, world({ year: y }), ['p1-5'])
    const d = desk(s, world({ year: 2027 }))
    settleMissions(d)
    expect(s.missions['run:p1-5']).toBe(2027)
    expect(s.inserts.some((c) => c.pid === 'p1-5' && c.print === 'auto') || s.packs.some((p) => p.cards.some((c) => c.pid === 'p1-5' && c.print === 'auto'))).toBe(true)
  })
  it('keeps six cards you own on the front page', () => {
    const s = emptyCards(2027), w = world()
    give(s, w, ['p1-0', 'p1-1', 'p1-2', 'p1-3', 'p1-4', 'p1-5', 'p1-6'])
    setShowcase(s, ['nope', ...s.cards.map((c) => c.id), s.cards[0]!.id])
    expect(s.showcase).toEqual(s.cards.slice(0, 6).map((c) => c.id))
  })
})
