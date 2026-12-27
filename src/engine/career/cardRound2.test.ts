/** Round two of the card packs: finishes and their odds, Rookie Cards, legends, scouting lines. */
import { describe, expect, it } from 'vitest'
import { deriveSeed } from '@engine/shared/rng'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { asPlayerId } from '@domain'
import { scoutLine } from '@engine/story/cardCopy'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import {
  bookValue, cardHeat, cardValue, emptyCards, finishOf, grantPack, isRookieCard, markValues, notePeaks, queueInsert, rollFinish, FINISH_ODDS, FINISH_RUN,
  type Card, type CardCandidate, type CardFacts, type CardFinish, type CardState, type CardTier, type CardWorld, type LegendCandidate,
} from './cardPacks'
import { isRookieSeason, missingLastSeason } from './cardWorld'

const why = { kind: 'start' } as const
function world(o: { seed?: number; year?: number; rookies?: string[]; legends?: LegendCandidate[]; farm?: string[] } = {}): CardWorld {
  const pool: CardCandidate[] = Array.from({ length: 120 }, (_, i) => {
    const pid = `p${i}`
    const farm = o.farm?.includes(pid) === true
    return { pid, tier: (farm ? 0 : i % 4) as CardTier, where: farm ? 'farm' as const : 'club' as const, org: i < 20, ...(!farm && o.rookies?.includes(pid) ? { rookie: true } : {}) }
  })
  const by = new Map(pool.map((c) => [c.pid, c]))
  return {
    seed: o.seed ?? 7, year: o.year ?? 2027, date: 'Jan 3, 2028', clubName: 'Club 0', pool: () => pool, candidate: (p) => by.get(p) ?? null,
    facts: (pid): CardFacts | null => {
      const c = by.get(pid)
      return c ? { name: `Man ${pid}`, pos: 'C', ...(c.where === 'farm' ? { where: 'farm' as const } : {}), ...(c.rookie ? { rookie: true } : {}) } : null
    },
    legends: () => o.legends ?? [], stature: () => 10,
    seasonLine: (pid, y) => (o.rookies?.includes(pid) && y === (o.year ?? 2027) ? { y, gp: 40, g: 12, a: 9 } : undefined),
  }
}

describe('finishes', () => {
  it('come up at the published odds and number inside their print run', () => {
    const N = 120_000
    const n: Record<CardFinish, number> = { holo: 0, prism: 0, gold: 0, one: 0 }
    for (let i = 0; i < N; i++) {
      const r = rollFinish(deriveSeed(5, i))
      if (!r) continue
      n[r.fin]++
      const run = FINISH_RUN[r.fin]
      if (run) { expect(r.sn![1]).toBe(run); expect(r.sn![0]).toBeGreaterThanOrEqual(1); expect(r.sn![0]).toBeLessThanOrEqual(run) } else expect(r.sn).toBeUndefined()
    }
    for (const f of ['holo', 'prism', 'gold', 'one'] as const) {
      const want = N * FINISH_ODDS[f]
      expect(Math.abs(n[f] - want), `${f} ${n[f]} against ${want}`).toBeLessThan(4.5 * Math.sqrt(want))
    }
  })

  it('are fixed at print, the same on every replay, and say nothing about the player', () => {
    const run = (): Card[] => { const s = emptyCards(2027); for (let i = 0; i < 40; i++) grantPack(s, world({ seed: 3 + i }), { theme: 'challenge', key: `k${i}`, reason: why }); return s.packs.flatMap((p) => p.cards) }
    const a = run()
    expect(run()).toEqual(a)
    expect(a.some((c) => c.fin)).toBe(true)
    for (const c of a) expect(c.tier).toBe(Number(c.pid.slice(1)) % 4)
  })

  it('make a card a bigger moment and worth more; the Cup winner is a one of one without a roll', () => {
    const base = { tier: 0 as CardTier, print: 'base' as const, y: 2027 }
    expect(cardHeat({ ...base, fin: 'holo' })).toBeGreaterThan(cardHeat({ tier: 2, print: 'base' }))
    const v = [undefined, 'holo', 'prism', 'gold', 'one'].map((fin) => cardValue({ ...base, ...(fin ? { fin: fin as CardFinish } : {}) }, 20, 2027))
    expect([...v].sort((x, y) => x - y)).toEqual(v)
    const s = emptyCards(2027)
    expect(queueInsert(s, world(), 'p3', 'one', 'The goal.', 2)).toMatchObject({ fin: 'one', sn: [1, 1] })
    expect(finishOf({ print: 'one' })).toBe('one')
    expect(cardValue({ tier: 2, print: 'one', y: 2027, fin: 'one' }, 20, 2027)).toBe(cardValue({ tier: 2, print: 'one', y: 2027 }, 20, 2027))
  })
})

describe('who is a rookie', () => {
  const ask = (o: Partial<Parameters<typeof isRookieSeason>[0]>): boolean =>
    isRookieSeason({ age: 20, year: 2026, firstYear: 2026, playedBefore: false, imported: null, hasDatabase: true, gap: false, ...o })
  it('goes by what the save and its database can prove', () => {
    expect(ask({ imported: { gamesPlayed: 12 } }), 'played before, per the database').toBe(false)
    expect(ask({ year: 2028, playedBefore: true }), 'played before, in the save').toBe(false)
    expect(ask({ imported: { gamesPlayed: 0 } })).toBe(true)
    expect(ask({ imported: { gamesPlayed: 0 }, gap: true }), 'the database is missing last season').toBe(false)
    expect(ask({ imported: { gamesPlayed: 0 }, gap: true, draftYear: 2026 }), 'drafted this summer').toBe(true)
    expect(ask({ imported: { gamesPlayed: 0 }, gap: true, rookieAward: true }), 'an award does not fill the hole in the database').toBe(false)
    expect(ask({ age: 35 }), 'a veteran the database forgot').toBe(false)
    expect(ask({ age: 24, hasDatabase: false }), 'a new fictional league').toBe(false)
    expect(ask({ age: 19, hasDatabase: false })).toBe(true)
    expect(ask({ age: 24, hasDatabase: false, rookieAward: true })).toBe(true)
    expect(ask({ age: 26, year: 2029, hasDatabase: false }), 'three years on the farm in front of us').toBe(true)
    expect(ask({ age: 33, year: 2027, hasDatabase: false })).toBe(false)
  })
})

describe('a database that stops short', () => {
  it('is seen even after the save has added seasons of its own to the histories', () => {
    expect(missingLastSeason(new Set([2022, 2023, 2024]), 2026)).toBe(true)
    expect(missingLastSeason(new Set([2022, 2023, 2024, 2026, 2027]), 2026)).toBe(true)
    expect(missingLastSeason(new Set([2023, 2024, 2025]), 2026)).toBe(false)
    expect(missingLastSeason(new Set([2026]), 2026)).toBe(false)
    expect(missingLastSeason(new Set(), 2026)).toBe(false)
  })
})

describe('Rookie Cards', () => {
  it('every first-season man gets one, whatever the pack, and nobody else ever does', () => {
    const rookies = ['p1', 'p6', 'p25', 'p44', 'p90']
    const s = emptyCards(2027), w = world({ rookies })
    for (let i = 0; i < 24; i++) grantPack(s, w, { theme: i % 2 ? 'playoff' : 'challenge', key: `k${i}`, reason: why, ...(i === 1 ? { themed: 2, picks: [{ pid: 'p6', print: 'playoff' as const }, { pid: 'p7', print: 'playoff' as const }] } : {}) })
    const all = s.packs.flatMap((p) => p.cards)
    expect(all).toHaveLength(120)
    for (const c of all) expect(isRookieCard(c), c.pid).toBe(rookies.includes(c.pid))
    expect(all.find((c) => c.pid === 'p6')!.rl).toEqual({ y: 2027, gp: 40, g: 12, a: 9 })
    // the next season he is not one any more
    const s2 = emptyCards(2028)
    for (let i = 0; i < 24; i++) grantPack(s2, world({ year: 2028 }), { theme: 'challenge', key: `k${i}`, reason: why })
    expect(s2.packs.flatMap((p) => p.cards).some(isRookieCard)).toBe(false)
  })

  it('a man carded on the farm in October still gets his Rookie Card when he comes up, once', () => {
    const s = emptyCards(2027)
    const farm = world({ farm: ['p5'] }), up = world({ rookies: ['p5'] })
    const pick = (w: CardWorld, key: string): Card | undefined => grantPack(s, w, { theme: 'milestone', key, reason: why, themed: 1, picks: [{ pid: 'p5' }] })!.cards.find((c) => c.pid === 'p5')
    expect(isRookieCard(pick(farm, 'a')!)).toBe(false)
    expect(isRookieCard(pick(up, 'b')!)).toBe(true)
    for (let i = 0; i < 20; i++) expect(pick(up, `c${i}`)).toBeUndefined()
  })

  it('moves further with a career than any other print of the same finish, the one of one aside', () => {
    const swing = (o: Partial<Card>): number => cardValue({ tier: 0, print: 'base', y: 2027, ...o }, 200, 2027) - cardValue({ tier: 0, print: 'base', y: 2027, ...o }, 5, 2027)
    for (const print of ['base', 'playoff', 'foil', 'auto', 'legend'] as const) expect(swing({ rc: 1 }), print).toBeGreaterThan(swing({ print }))
  })

  it('fills in his rookie season as it goes and leaves it alone afterwards', () => {
    const s = emptyCards(2027)
    const c = grantPack(s, world({ rookies: ['p5'] }), { theme: 'milestone', key: 'a', reason: why, themed: 1, picks: [{ pid: 'p5' }] })!.cards.find((x) => x.pid === 'p5')!
    delete c.rl
    const w = world({ rookies: ['p5'] })
    markValues(s, w)
    expect(c.rl).toMatchObject({ y: 2027, g: 12 })
    markValues(s, { ...world({ year: 2028, rookies: ['p5'] }) })
    expect(c.rl).toMatchObject({ y: 2027, g: 12 })
  })
})

const legend = (i: number, over: Partial<LegendCandidate> = {}): LegendCandidate => ({ pid: `lg:${i}`, tier: 2, club: false, facts: { name: `Old ${i}`, pos: 'C', leg: { honours: [] } }, ...over })

describe('legends in packs', () => {
  it('the man the pack was earned for is in it, signed', () => {
    const legends = Array.from({ length: 12 }, (_, i) => legend(i))
    for (let seed = 0; seed < 8; seed++) {
      const p = grantPack(emptyCards(2027), world({ legends, seed }), { theme: 'legends', key: 'hall:2027', reason: { kind: 'hall', names: ['Old 4'], year: 2027 }, honour: ['x', 'OLD 4'], themed: 3 })!
      expect(p.cards.find((c) => c.print === 'auto')!.pid).toBe('lg:4')
      expect(p.cards.filter((c) => c.leg)).toHaveLength(3)
      expect(p.cards.filter((c) => c.leg).some(isRookieCard)).toBe(false)
      expect(p.reason).toBe('Hall of Fame, class of 2027: Old 4 went in.')
    }
  })
  it('turn up in about one ordinary pack in sixteen', () => {
    const legends = Array.from({ length: 12 }, (_, i) => legend(i))
    let hit = 0
    for (let seed = 0; seed < 1600; seed++) if (grantPack(emptyCards(2027), world({ legends, seed }), { theme: 'challenge', key: 'k', reason: why })!.cards.some((c) => c.leg)) hit++
    expect(hit).toBeGreaterThan(65)
    expect(hit).toBeLessThan(140)
  })
})

describe('the scouting line', () => {
  it('says only what the club has read, and falls back to his role', () => {
    const read = (v: Record<string, number>) => (k: string): number | undefined => v[k]
    expect(scoutLine({ pos: 'C', role: 'playmaker', key: 'a', read: read({ speed: 18, passing: 16, wristShot: 15, strength: 5 }) })).toBe('Real speed, a clean first pass. Gets pushed off pucks.')
    expect(scoutLine({ pos: 'D', role: 'stayAtHomeD', key: 'a', read: read({}) })).toBe('Stays home.')
    expect(scoutLine({ pos: 'G', role: 'starter', key: 'a', read: read({ glove: 17 }) })).toBe('A fast glove.')
    expect(scoutLine({ pos: 'G', role: 'starter', key: 'a' })).toBeUndefined()
  })
})

describe('over a real career', () => {
  const data = generateLeague({ seed: 5151 })
  const career = new Career(data, 5151, data.league.teams[0]!)
  const inner = career as unknown as { cardDesk(): { world: CardWorld }; recordsState: { hall: { members: Array<{ name: string; category: string; classYear: number; line?: string }> }; retiredLegends: Array<{ name: string; careerGames: number; careerGoals: number }> } }

  it('a new fictional league has its seeded history on cards, word for word', () => {
    const legends = inner.cardDesk().world.legends()
    const hall = inner.recordsState.hall.members.filter((m) => m.category === 'player')
    expect(hall.length).toBeGreaterThan(2)
    for (const m of hall) {
      const l = legends.find((x) => x.facts.name === m.name)!
      expect(l, m.name).toBeDefined()
      expect(l).toMatchObject({ tier: 3, hall: m.classYear })
      const book = inner.recordsState.retiredLegends.find((r) => r.name === m.name)!
      expect(l.facts.career).toMatchObject({ gp: book.careerGames, g: book.careerGoals })
    }
    expect(legends.some((l) => l.facts.tid)).toBe(true)
  })

  it('marks only true rookies after a season, all of them, and no man still playing is a legend', () => {
    runAutopilot(career, { seasons: 1, source: 'cards test' })
    const w = inner.cardDesk().world
    const year = career.getCardsView().packs.length > 0 ? w.year : 0
    let rookies = 0
    for (const c of w.pool()) {
      const p = data.players.get(asPlayerId(c.pid)) as Player
      const before = p.stats.some((s) => s.league !== 'ahl' && s.season < year && s.gamesPlayed > 0)
      if (c.rookie) { rookies++; expect(before, p.name).toBe(false) }
      if (c.where === 'club' && !before && p.age <= 23) expect(c.rookie, p.name).toBe(true)
    }
    expect(rookies).toBeGreaterThan(0)
    for (const l of w.legends()) { const p = data.players.get(asPlayerId(l.pid)); if (p) expect(p.retiredYear, l.facts.name).toBeDefined() }
  }, 600_000)

  it('no regular loses a point the day he gets old, stops, or goes into the Hall', () => {
    const live = career as unknown as { cardState: CardState; cardDesk(): { world: CardWorld }; recordsState: { hall: { members: unknown[] } } }
    // a new league has no past: give the best men the career they would have had
    const top = live.cardDesk().world
    const men = top.pool().filter((c) => c.where === 'club').map((c) => data.players.get(asPlayerId(c.pid)) as Player).filter((p) => p.age >= 27 && p.stats.some((x) => x.league !== 'ahl' && x.gamesPlayed > 60))
      .sort((a, b) => top.stature(b.id as string) - top.stature(a.id as string)).slice(0, 12)
    const past = men.map((p) => p.stats)
    for (const p of men) p.stats = Array.from({ length: 6 }, (_, i) => ({ ...p.stats.find((x) => x.league !== 'ahl')!, season: top.year - 1 - i })).reverse()
    const w = live.cardDesk().world
    for (const p of men) expect(w.standing!(p.id as string).kept, p.name).toBe(1)
    expect(men.length).toBe(12)
    const s = emptyCards(w.year)
    s.cards = men.map((p, i) => ({ ...w.facts(p.id as string)!, id: `c${i}`, pid: p.id as string, y: w.year, tier: 2, print: 'base', note: '', from: 'opening', marks: [] }) as Card)
    notePeaks(s, w)
    const was = s.cards.map((c) => bookValue(c, w))
    const keep = men.map((p) => p.composites)
    for (const p of men) p.composites = Object.fromEntries(Object.entries(p.composites).map(([k, v]) => [k, Math.max(1, v - 30)])) as unknown as Player['composites']
    const old = s.cards.map((c) => bookValue(c, live.cardDesk().world))
    for (const p of men) p.retiredYear = w.year
    const gone = s.cards.map((c) => bookValue(c, live.cardDesk().world))
    live.recordsState.hall.members.push({ id: men[0]!.id, playerId: men[0]!.id, name: men[0]!.name, category: 'player', classYear: w.year })
    const hall = bookValue(s.cards[0]!, live.cardDesk().world)
    live.recordsState.hall.members.pop()
    men.forEach((p, i) => { p.composites = keep[i]!; p.stats = past[i]!; delete p.retiredYear })
    old.forEach((v, i) => expect(v, men[i]!.name).toBeGreaterThanOrEqual(was[i]!))
    gone.forEach((v, i) => expect(v, men[i]!.name).toBeGreaterThan(old[i]!))
    expect(hall).toBeGreaterThan(gone[0]! * 1.2)
  }, 120_000)

  it('reports its cards for the All Careers binder, the same after a reload, one slot and key each', () => {
    for (const p of career.getCardsView().packs) career.openCardPack(p.id)
    const r = career.getCardReport()
    expect(r.cards.length).toBeGreaterThan(10)
    expect(new Set(r.cards.map((c) => c.key)).size).toBe(r.cards.length)
    expect(new Set(r.cards.map((c) => c.slot)).size).toBe(r.cards.length)
    expect(JSON.stringify(r)).not.toMatch(/undefined|NaN/)
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-01-01'))))
    expect(back.getCardReport()).toEqual(r)
  }, 120_000)
})
