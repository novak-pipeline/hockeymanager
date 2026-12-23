/**
 * Clues, my guy, rivals and the payoff: the pure half (docs/SCOUTING-FUN.md).
 * Counted facts are counted right, two scouts can disagree and either can be
 * wrong, and no pool line ships with an empty slot or a printed rating.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { BOARD_NOISE_FULL, BOARD_NOISE_TOP, aiSelectProspect, boardNoiseScale } from '@engine/league/offseason'
import { Rng } from '@engine/shared/rng'
import { renderTemplate, type ContentVariant } from '@engine/story/contentEngine'
import { scoutEyeOf } from './scoutEye'
import { nowSentence, judgeKid, type KidFacts } from './scoutFinds'
import {
  CLUE_SAW_GOALIE, CLUE_SAW_SKATER, CLUE_SETTING, CLUE_UNSEEN, buildClue, clueNote, gapOf, logNight, nightLine, noticed, pickGameFor,
  type ScoutNight, type ScoutViewLog,
} from './scoutClues'
import { GM_VISIT_POOL, companionFor } from './gmVisits'
import { BACK_POOL, GUY_GONE_POOL, PAYOFF_POOL, RIVAL_POOL, backTakes, heardHeat, rivalText, sideOf } from './myGuy'

const night = (o: Partial<ScoutNight> = {}): ScoutNight => ({ d: '2026-11-14', opp: 'Sudbury', home: true, gf: 5, ga: 2, g: 1, a: 2, min: 19, ...o })
const logOf = (...ns: Array<[ScoutNight, boolean]>): ScoutViewLog => ns.reduce<ScoutViewLog[]>((l, [n, strong]) => logNight(l, 's', n, strong), [])[0]!

describe('the viewing log', () => {
  it('counts every night and keeps the loudest, the quietest and the latest', () => {
    const l = logOf(
      [night({ d: '2026-10-01', g: 0, a: 0 }), false], [night({ d: '2026-10-08', g: 3, a: 1 }), true],
      [night({ d: '2026-10-20', g: 1, a: 0, home: false, gf: 1, ga: 4 }), false], [night({ d: '2026-11-02', g: 0, a: 1, home: false }), false],
    )
    expect(l).toMatchObject({ n: 4, home: 2, won: 3, strong: 1, pts: 3, first: '2026-10-01', last: '2026-11-02' })
    expect(l.nights.map((x) => x.d)).toEqual(['2026-10-01', '2026-10-08', '2026-11-02'])
  })
  it('the same night twice counts once', () => {
    expect(logOf([night(), true], [night(), true]).n).toBe(1)
  })
  it('a night reads as it happened', () => {
    expect(nightLine(night())).toBe('Nov 14, 5–2 over Sudbury at home: 1 goal, 2 assists, 19 minutes')
    expect(nightLine(night({ gf: 1, ga: 2, ot: true, home: false, g: 0, a: 0, min: 1 }))).toBe('Nov 14, 1–2 loss to Sudbury in overtime on the road: no points, 1 minute')
    expect(nightLine(night({ gf: 3, ga: 2, so: true, sa: 31, gaG: 2 }))).toBe('Nov 14, 3–2 over Sudbury in a shootout at home: 29 saves on 31 shots')
  })
  it('the hole in the file is the true one', () => {
    const t = '2026-12-01'
    expect(gapOf(undefined, t)).toBe('tape')
    expect(gapOf(logOf([night(), true]), t)).toBe('one')
    expect(gapOf(logOf([night({ d: '2026-11-01' }), false], [night(), false]), t)).toBe('strong')
    expect(gapOf(logOf([night({ d: '2026-11-01' }), true], [night(), false]), t)).toBe('home')
    expect(gapOf(logOf([night({ d: '2026-11-01' }), true], [night({ home: false }), false]), t)).toBe('won')
    expect(gapOf(logOf([night({ d: '2026-11-01', gf: 0 }), true], [night({ home: false, gf: 1 }), false]), t)).toBe('lost')
    expect(gapOf(logOf([night({ d: '2026-11-01', gf: 0 }), true], [night({ home: false }), false]), '2027-03-01')).toBe('stale')
    expect(gapOf(logOf([night({ d: '2026-11-01', gf: 0 }), true], [night({ home: false }), false]), t)).toBe('none')
  })
  it('a scout goes where the kids he wants are, and nowhere when there are none', () => {
    const games = [{ key: 'a', kids: ['x'] }, { key: 'b', kids: ['y', 'z'] }]
    expect(pickGameFor('s', games, (id) => (id === 'x' ? 12 : id === 'y' ? 2 : 0))?.key).toBe('a')
    expect(pickGameFor('s', games, () => 0)).toBeNull()
  })
})

describe('clues', () => {
  const data = generateLeague({ seed: 77 })
  const kids = [...data.players.values()].slice(0, 300)
  const eyes = Array.from({ length: 6 }, (_, i) => scoutEyeOf({ id: `sc${i}`, name: `Scout ${i}`, judgment: 4 + i * 3 } as never, 'Canada'))
  it('two scouts can come home with opposite notes, and either can be wrong', () => {
    let opposite = 0
    for (const p of kids) {
      const ways = new Map<string, Set<string>>()
      for (const e of eyes) for (const n of noticed(e, p)) ways.set(n.lens, (ways.get(n.lens) ?? new Set()).add(n.way))
      if ([...ways.values()].some((w) => w.size === 2)) opposite++
    }
    expect(opposite).toBeGreaterThan(15)
    expect(opposite).toBeLessThan(290)
  })
  it('never prints a rating, an empty slot or a projection', () => {
    const bad = /\{|undefined|NaN|\boverall\b|\bpotential\b|ceiling|top.six|top.line|future|\bstar\b/i
    for (const p of kids) {
      const used = new Set<string>()
      for (const [i, e] of eyes.slice(0, 4).entries()) {
        const log = i === 0 ? undefined : logOf([night({ d: '2026-11-01' }), i > 1], [night({ home: i > 2 }), false])
        const c = buildClue({ scout: { id: `sc${i}`, name: `Scout ${i}` }, eye: e, player: p, ctx: { todayISO: '2026-12-01' }, used, ...(log ? { log } : {}) })
        expect(c.saw.length).toBeGreaterThanOrEqual(2)
        expect(c.unseen).not.toBe('')
        for (const line of [...c.saw, c.unseen, ...c.nights, clueNote(c)]) expect(line).not.toMatch(bad)
      }
    }
  })
  it('is the same every time it is read', () => {
    const a = { scout: { id: 'sc1', name: 'A' }, eye: eyes[1]!, player: kids[3]!, ctx: { todayISO: '2026-12-01' } }
    expect(buildClue(a)).toEqual(buildClue(a))
  })
})

describe('every pool fills its slots', () => {
  const S = Object.fromEntries(['age', 'league', 'ht', 'wt', 'n', 'N', 'month', 'last', 'his', 'His', 'book', 'name', 'club', 'at', 'At', 'when', 'scout', 'have', 'group', 'year', 'now', 'ours', 'oursAt', 'round', 'night', 'saw', 'gap'].map((k) => [k, 'X']))
  const pools: Record<string, ContentVariant[]> = { CLUE_SAW_SKATER, CLUE_SAW_GOALIE, CLUE_SETTING, CLUE_UNSEEN, BACK_POOL, GUY_GONE_POOL, RIVAL_POOL, PAYOFF_POOL, GM_VISIT_POOL }
  for (const [name, pool] of Object.entries(pools)) it(name, () => {
    expect(new Set(pool.map((x) => x.id)).size).toBe(pool.length)
    for (const x of pool) for (const t of [x.text, x.text2 ?? '']) {
      expect(renderTemplate(t, S)).not.toMatch(/[{}]/)
      expect((t.match(/—/g) ?? []).length).toBeLessThanOrEqual(1)
    }
  })
})

describe('the GM in the stands', () => {
  const men = [{ id: 'a', judgment: 90 }, { id: 'b', judgment: 60 }, { id: 'c', judgment: 75 }]
  it('takes a scout who has not seen the kid, the best judge of them; failing that, the one with the fewest nights', () => {
    expect(companionFor(men, new Set(['a']), () => 0)?.id).toBe('c')
    expect(companionFor(men, new Set(['a', 'b', 'c']), (id) => ({ a: 3, b: 1, c: 2 })[id] ?? 0)?.id).toBe('b')
    expect(companionFor([], new Set(), () => 0)).toBeUndefined()
  })
  it('has four mails for a first look and four for a kid he knows', () => {
    for (const first of ['yes', 'no']) expect(GM_VISIT_POOL.filter((x) => x.conditions?.first === first)).toHaveLength(4)
  })
})

describe('my guy', () => {
  it('a scout stands where his own rank puts him', () => {
    expect(sideOf(10, 30)).toBe('for')
    expect(sideOf(60, 30)).toBe('against')
    expect(sideOf(33, 30)).toBe('even')
  })
  it('a split room answers twice, an agreed one once, an empty file says so', () => {
    const base = { key: 'k', last: 'Berg', book: 30, headScout: { id: 'h', name: 'Head' } }
    expect(backTakes({ ...base, scouts: [{ id: 'a', name: 'A', rank: 12 }, { id: 'b', name: 'B', rank: 70 }] }).map((t) => t.side)).toEqual(['for', 'against'])
    expect(backTakes({ ...base, scouts: [{ id: 'a', name: 'A', rank: 12 }, { id: 'b', name: 'B', rank: 14 }] })).toHaveLength(1)
    expect(backTakes({ ...base, scouts: [] })).toMatchObject([{ side: 'unseen', name: 'Head' }])
  })
})

describe('what we hear about a rival', () => {
  it('is usually right, and wrong often enough to matter', () => {
    const rate = (place: number, f: (h: string | null) => boolean): number =>
      Array.from({ length: 2000 }, (_, i) => heardHeat(place, `k${i}`)).filter(f).length / 2000
    const firstHigh = rate(1, (h) => h === 'high'), farHigh = rate(12, (h) => h === 'high'), fourthMissed = rate(4, (h) => h === null)
    expect(firstHigh).toBeGreaterThan(0.93)
    expect(farHigh).toBeLessThan(0.03)
    expect(rate(5, (h) => h === 'high')).toBeGreaterThan(0.08)
    expect(fourthMissed).toBeGreaterThan(0.08)
  })
  it('names the need only when there is one', () => {
    const slots = { club: 'Duluth', at: '9th', last: 'Berg', scout: 'Al Ross', have: '7', group: 'defencemen' }
    for (let i = 0; i < 20; i++) {
      expect(rivalText({ key: `a${i}`, heat: 'high', need: true, slots, used: new Set() })).toMatch(/\b7\b/)
      expect(rivalText({ key: `a${i}`, heat: 'high', need: false, slots, used: new Set() })).not.toMatch(/\b7\b/)
    }
  })
})

describe('what became of him, in a sentence', () => {
  const k = (o: Partial<KidFacts>): KidFacts => ({ name: 'Ivo Berg', age: 24, group: 'F', drafted: true, undraftedFinal: false, nhlGp: 160, level: 'nhl', club: 'Duluth', topNow: true, topEver: true, ...o })
  const say = (f: KidFacts): string => nowSentence(f, judgeKid(f), 'Tampa')
  it('covers every way it can go', () => {
    expect(say(k({}))).toBe("He has 160 games in the league now, and he plays in Duluth's top six.")
    expect(say(k({ club: 'Tampa', topNow: false }))).toBe("He has 160 games in the league now, and he's on our roster.")
    expect(say(k({ nhlGp: 0, level: 'farm' }))).toBe("He never played in the league. He's 24 and still in the minors.")
    expect(say(k({ nhlGp: 12, level: 'none', club: undefined as never }))).toBe("He played 12 games in the league and didn't stick. He's 24 and doesn't have a club.")
  })
})

describe('a club\'s board at the top of the draft', () => {
  it('ten places of noise is nearly nothing at first overall and whole by the second round', () => {
    expect(boardNoiseScale(1)).toBe(BOARD_NOISE_TOP)
    expect(boardNoiseScale(-20)).toBe(BOARD_NOISE_TOP)
    expect(boardNoiseScale(BOARD_NOISE_FULL)).toBe(1)
    expect(boardNoiseScale(150)).toBe(1)
    for (let p = 1; p < 60; p++) expect(boardNoiseScale(p + 1)).toBeGreaterThanOrEqual(boardNoiseScale(p))
  })
  it('a club with a clear first name takes one of its first two; deep in the draft it still wanders', () => {
    const board = (from: number) => Array.from({ length: 40 }, (_, i) => ({ playerId: `k${from + i}` as never, rank: from + i }))
    let topFar = 0, lateFar = 0
    for (let i = 0; i < 400; i++) {
      if (aiSelectProspect({ remaining: board(1), rng: new Rng(i) }).rank > 2) topFar++
      if (aiSelectProspect({ remaining: board(120), rng: new Rng(i) }).rank > 121) lateFar++
    }
    expect(topFar).toBe(0)
    expect(lateFar).toBeGreaterThan(5)
  })
})
