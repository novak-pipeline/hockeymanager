/** One mind per man (docs/PLAYER-WANTS.md): twins, the shapes everybody knows from the real league, and the ways round it. */
import { describe, expect, it } from 'vitest'
import { consents, freshMemo, goalsOf, happened, look, marketPull, moveLooks, own01, paperWeights, shiftAt, tableGain, think, type ClubLook, type MindFacts, type MindMemo } from './mind'
import { GOALS, LINES, MARKET, TABLE } from './mindTable'

const club = (o: Partial<ClubLook> = {}): ClubLook => ({ id: 't1', name: 'Club', roster: 0.5, table: 0.5, springs: [0, 0], posture: 'retool', ...o })
const contender = club({ roster: 0.95, table: 0.95, springs: [0.8, 0.55], posture: 'contend' })
const rebuilder = club({ roster: 0.05, table: 0.05, springs: [-0.5, -0.5], posture: 'rebuild' })
const man = (o: Partial<MindFacts> = {}, p: Partial<MindFacts['p']> = {}): MindFacts => ({
  id: 'p100', name: 'A Man', age: 28, goalie: false, p: { ambition: 10, loyalty: 10, determination: 10, professionalism: 10, temperament: 12, ...p }, morale: 60,
  free: true, left: 1, paid: 1, rich: false, rings: 0, club: club(), rung: 2, self: 2, fair: 2, seasons: 4, drafted: false, homeHere: false, friends: ['Mate'], friendsUp: [], feud: false,
  roomMood: 60, hurt: false, form: 0, fringe: false, calls: 0.6, on: 20000, season: 'june', beforeJanuary: false, promisesOut: 0, clause: true, ...o,
})
/** A season spent looking at it. */
const lived = (f: MindFacts, memo: MindMemo = freshMemo(f), days = 260): MindMemo => {
  for (let d = 7; d <= days; d += 7) look({ ...f, on: f.on - days + d, season: 'games' }, d === 7 ? Object.assign(memo, { on: f.on - days, since: f.on - days - 60 }) : memo)
  look(f, memo)
  return memo
}
const mind = (f: MindFacts, m = lived(f)): ReturnType<typeof think> => think(f, m)
const RANK = { stay: 0, listen: 1, market: 2, gone: 3 }
const ids = Array.from({ length: 200 }, (_, i) => `p${1000 + i * 37}`)

describe('twins', () => {
  it('the same ambitious man would rather stay with a contender than a rebuilder, every time', () => {
    for (const id of ids.slice(0, 60)) {
      const a = mind(man({ id, club: contender }, { ambition: 16 })), b = mind(man({ id, club: rebuilder }, { ambition: 16 }))
      expect(a.gap).toBeGreaterThan(b.gap)
      expect(RANK[a.stance]).toBeLessThanOrEqual(RANK[b.stance])
    }
  })
  it('a first-liner on the first line and the same man on the third end in different places', () => {
    const on = (rung: number): string[] => ids.map((id) => mind(man({ id, rung, self: 1, fair: 1 }, { ambition: 14 })).stance)
    const bad = (xs: string[]): number => xs.filter((s) => s === 'market' || s === 'gone').length
    expect(bad(on(3))).toBeGreaterThan(bad(on(1)) + ids.length * 0.2)
  })
  it('a kept word and a broken one part the same man', () => {
    for (const id of ids.slice(0, 40)) {
      const f = man({ id }), a = lived(f), b = lived(f)
      happened(f, a, 'kept'); happened(f, b, 'broke')
      expect(think(f, a).gap - think(f, b).gap).toBeGreaterThan(0.1)
    }
  })
  it('two men with the same rating in the same place do not think alike', () => {
    const f = { club: rebuilder, rung: 2, self: 2, fair: 2 }
    const loyal = mind(man(f, { loyalty: 19, ambition: 5 })), hungry = mind(man(f, { loyalty: 3, ambition: 19 }))
    expect(loyal.gap - hungry.gap).toBeGreaterThan(0.2)
    expect(loyal.wants[0]!.key).not.toBe(hungry.wants[0]!.key)
  })
})

describe('wants', () => {
  it('every goal comes first for somebody, and none for most', () => {
    const first: Record<string, number> = {}
    let n = 0
    for (const id of ids) for (const age of [21, 25, 28, 32, 35]) {
      const r = (k: string): number => 1 + Math.round(own01(id, k) * 19)
      const f = man({
        id, age, seasons: Math.round(own01(id, 'yrs') * Math.min(10, age - 19)), rings: own01(id, 'ring') > 0.85 ? 1 : 0, form: own01(id, 'form') * 2 - 1, hurt: own01(id, 'hurt') > 0.9,
        rung: own01(id, 'rung') > 0.7 ? 3 : 2, ...(own01(id, 'home') > 0.5 ? { homeClub: { id: 't9', name: 'Home' } } : {}), friends: own01(id, 'fr') > 0.6 ? ['A', 'B'] : [],
      }, { ambition: r('a'), loyalty: r('l'), determination: r('d') })
      const k = goalsOf(f)[0]!.key
      first[k] = (first[k] ?? 0) + 1; n++
    }
    for (const g of GOALS) expect(first[g] ?? 0, g).toBeGreaterThan(0)
    expect(Math.max(...Object.values(first)) / n).toBeLessThan(0.45)
  })
  it('the same facts give the same mind', () => {
    const f = man()
    expect(think(f, lived(f))).toEqual(think(f, lived(f)))
  })
})

describe('the shapes everybody knows', () => {
  it('a loyal star of ten years stays on a losing club', () => {
    const m = mind(man({ club: rebuilder, age: 31, rung: 1, self: 1, fair: 1, seasons: 11, drafted: true, letter: 'C', morale: 70 }, { loyalty: 18, ambition: 6 }))
    expect(['stay', 'listen']).toContain(m.stance)
  })
  it('an ambitious veteran without a ring leaves the same club for a Cup, and says so', () => {
    const m = mind(man({ club: rebuilder, age: 33, rung: 1, self: 1, fair: 1, seasons: 3, morale: 50 }, { loyalty: 5, ambition: 18 }))
    expect(['market', 'gone']).toContain(m.stance)
    expect(m.forGo).toBe('ring')
  })
  it('a restricted man who is not sure takes the bridge, he cannot walk', () => {
    const m = mind(man({ free: false, age: 23, rung: 3, self: 1, fair: 1, club: rebuilder, morale: 40 }, { ambition: 18, loyalty: 5 }))
    expect(m.option).toBe('bridge')
  })
  it('the club at home pulls in July, and money still has the last word', () => {
    const wants = goalsOf(man({ homeClub: { id: 't9', name: 'Home' }, age: 32 }))
    expect(marketPull(wants, { home: true, friend: false })).toBeGreaterThan(marketPull(wants, { home: false, friend: false }))
    expect(marketPull(wants, { home: true, friend: true, old: 1 })).toBeLessThanOrEqual(MARKET.pull)
  })
  it('a better club and a better job opens a clause that a worse one does not', () => {
    const f = man({ club: rebuilder, rung: 2, self: 1, seasons: 1 }, { ambition: 17, loyalty: 6 }), m = lived(f)
    const up = moveLooks(f, m, { club: { ...contender, id: 't2' }, rung: 1, home: false, friend: false })
    const down = moveLooks(f, m, { club: { ...rebuilder, id: 't3' }, rung: 3, home: false, friend: false })
    expect(consents(f, up.v)).toBe(true)
    expect(consents(f, down.v)).toBe(false)
  })
})

describe('no way round it', () => {
  const sour = (id: string): MindFacts => man({ id, club: rebuilder, rung: 3, self: 1, fair: 1, seasons: 2, morale: 50 }, { ambition: 15, loyalty: 7 })
  it('looking and asking again on the same day changes nothing', () => {
    const f = sour('p7'), m = lived(f), before = think(f, m)
    for (let i = 0; i < 50; i++) look(f, m)
    expect(think(f, m)).toEqual(before)
  })
  it('promising everything does not win everybody, and it works less the more of it there is', () => {
    // From the easy case (one step below his place on an ordinary club) to the hard one (two steps, on a bad club).
    const tryAll = (make: (id: string) => MindFacts, out = 0): { asked: number; won: number } => {
      let won = 0, asked = 0
      for (const id of ids) {
        const f = make(id), m = lived(f)
        if (shiftAt(f, m) >= 0) continue
        asked++
        if (shiftAt({ ...f, promisesOut: out }, m, { rung: 1, clause: true, help: true }) >= 0) won++
      }
      return { asked, won }
    }
    const easy = tryAll((id) => man({ id, rung: 2, self: 1, fair: 1, morale: 55 }, { ambition: 15, loyalty: 7 }))
    const hard = tryAll(sour), crowded = tryAll(sour, 6)
    expect(easy.won).toBeGreaterThan(0)
    expect(hard.asked).toBeGreaterThan(20)
    expect(hard.won / hard.asked).toBeLessThan(0.6)
    expect(crowded.won).toBeLessThan(Math.max(1, hard.won))
  })
  it('a broken word makes the next promise nearly worthless', () => {
    const f = sour('p9'), a = lived(f), b = lived(f)
    happened(f, b, 'broke'); happened(f, b, 'broke')
    expect(tableGain(f, b, { rung: 1, help: true })).toBeLessThan(tableGain(f, a, { rung: 1, help: true }) * 0.6)
  })
  it('a job he already has is worth nothing said again', () => {
    const f = man({ rung: 1, self: 1 })
    expect(tableGain(f, lived(f), { rung: 1 })).toBe(0)
  })
  it('nobody is gone out of the blue: it takes weeks from content to leaving', () => {
    const good = man({ club: contender, rung: 1, self: 1, fair: 1, season: 'games', on: 20000 })
    const m = lived(good)
    expect(m.st).toBe('stay')
    const bad = { ...good, club: rebuilder, rung: 4, morale: 20, p: { ...good.p, ambition: 19, loyalty: 2 } }
    let day = 0
    while (m.st !== 'gone' && day < 400) { day += 7; look({ ...bad, on: good.on + day }, m) }
    expect(day).toBeGreaterThanOrEqual(28)
  })
  it('a man who has decided costs more, never less, and the price has a ceiling', () => {
    for (const id of ids.slice(0, 60)) {
      const f = sour(id), s = shiftAt(f, lived(f))
      expect(s).toBeGreaterThanOrEqual(-TABLE.premiumMax)
      expect(s).toBeLessThanOrEqual(TABLE.discountMax)
    }
  })
  it('the paper weights always add to one', () => {
    for (const id of ids.slice(0, 30)) { const w = paperWeights(goalsOf(man({ id }))); expect(w.money + w.term + w.loyalty + w.clauses).toBeCloseTo(1) }
    expect(LINES.stay).toBeGreaterThan(LINES.listen)
  })
})
