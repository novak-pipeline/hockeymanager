/** Stories in the numbers inside a career: the column writes itself, a report arrives when promised and is kept, nothing leaks a rating, and a save from before any of it loads and carries on. */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'
import { numbersDay as numbersDayRef } from './numbersDay'
import type { CareerSnapshot } from './views'

const world = (): Career => { const d = generateFictionalWorld({ seed: 2029 }); return new Career(d, 2029, d.league.teams[7]!) }
const hub = (c: Career): ReturnType<Career['getNumbersHub']> => c.getNumbersHub()
const posts = (c: Career): ReturnType<Career['getFeed']>['posts'] => c.getFeed().posts.filter((p) => p.numbersId)
const snap = (c: Career): CareerSnapshot => JSON.parse(JSON.stringify(c.exportSnapshot('t', new Date(0).toISOString()))) as CareerSnapshot

describe('the numbers desk in a career', () => {
  const c = world()
  const i = c as unknown as { data: { players: Map<string, { ratings: Record<string, number>; potential: Record<string, number>; composites: Record<string, number> }>; teams: Map<string, { roster: string[] }>; league: { teams: string[] } }; gp: Map<string, number>; currentDay: number }
  let regular: string[] = []

  beforeAll(() => {
    c.advance(64)
    regular = [...i.data.teams.get(i.data.league.teams[2]!)!.roster].filter((id) => (i.gp.get(id) ?? 0) >= 10)
  }, 240_000)

  it('without an analyst it says why, and still shows the public column', () => {
    const h = hub(c)
    expect(h.hasAnalyst).toBe(false)
    expect(h.findings).toEqual([])
    expect(h.none).toMatch(/do not have one/)
    expect(h.pieces.length).toBeGreaterThanOrEqual(2)
    expect(c.requestNumbersReport('player', [regular[0]!])).toMatchObject({ ok: false })
  })

  it('the public writer posts about once a week, a new shape each time, and never into the inbox', () => {
    const p = posts(c)
    const pieces = hub(c).pieces
    expect(p.length).toBe(pieces.length)
    for (let k = 1; k < pieces.length; k++) {
      expect(pieces[k - 1]!.shape).not.toBe(pieces[k]!.shape)
      expect(pieces[k - 1]!.day - pieces[k]!.day).toBeGreaterThanOrEqual(7)
    }
    expect(p.every((x) => x.authorId === 'stats' && c.getFeed().numbers?.[x.numbersId!])).toBe(true)
    expect(c.getInbox().items.some((n) => n.numbersId)).toBe(false)
  })

  it('the tape adds up to the standings', () => {
    const st = snap(c)
    for (const [id, t] of Object.entries(st.numbers!.clubs)) {
      const s = c.getStandings() && (c as unknown as { standings: Map<string, { gamesPlayed: number; points: number; goalsFor: number; goalsAgainst: number }> }).standings.get(id)!
      expect([t[0], t[1], t[2], t[4]]).toEqual([s.gamesPlayed, s.points, s.goalsFor, s.goalsAgainst])
      expect(t[3]).toBeGreaterThan(0)
    }
  })

  it('a report is promised, arrives in the inbox, opens, and survives a save', () => {
    c.hireDataAnalyst(c.getDataAnalyst().candidates[0]!.id)
    expect(hub(c).analyst?.lean).toBeNull()
    expect(c.requestNumbersReport('player', [regular[0]!]).ok).toBe(true)
    expect(c.requestNumbersReport('player', [regular[0]!]).ok).toBe(false)
    expect(c.requestNumbersReport('compare', [regular[1]!, regular[1]!]).ok).toBe(false)
    expect(c.requestNumbersReport('team', [i.data.league.teams[4]!]).ok).toBe(true)
    expect(hub(c).asks).toHaveLength(2)
    c.advance(3)
    const h = hub(c)
    expect(h.asks).toEqual([])
    expect(h.reports).toHaveLength(2)
    const mail = c.getInbox().items.filter((n) => n.numbersId)
    expect(mail.map((m) => m.numbersId).sort()).toEqual(h.reports.map((r) => r.id).sort())
    expect(mail.every((m) => m.action?.screen === 'teamDataHub' && (m.teamId || m.playerId))).toBe(true)
    // Ours alone: the Feed has none of it.
    for (const r of h.reports) expect(posts(c).some((p) => p.numbersId === r.id)).toBe(false)
    expect(Career.fromSnapshot(snap(c)).getNumbersHub()).toEqual(h)
  }, 60_000)

  it('fog of war: change every hidden number and not a word, dot or order moves', () => {
    const s = snap(c)
    const before = Career.fromSnapshot(structuredClone(s))
    const after = Career.fromSnapshot(structuredClone(s))
    const j = after as unknown as typeof i
    for (const p of j.data.players.values()) for (const k of ['ratings', 'potential', 'composites'] as const) for (const a of Object.keys(p[k] ?? {})) if (typeof p[k][a] === 'number') p[k][a] = 100 - p[k][a]!
    expect(after.getNumbersHub()).toEqual(before.getNumbersHub())
    const write = (x: Career): unknown => {
      const w = x as unknown as { numbersHost(): import('./numbersDay').NumbersHost }
      const h = w.numbersHost()
      x.requestNumbersReport('compare', [regular[0]!, regular[2]!])
      h.todayISO = '2099-01-01'
      numbersDayRef(h)
      return x.getNumbersHub().reports[0]
    }
    expect(write(after)).toEqual(write(before))
  })

  it('an old save opens midseason, tells no club story it cannot back up, and catches up', () => {
    const s = snap(c)
    delete s.numbers
    for (const [, p] of (s as unknown as { leagueData: { players: Array<[string, { stats: Array<{ xg?: number; xga?: number }> }]> } }).leagueData.players) for (const x of p.stats) { delete x.xg; delete x.xga }
    const old = Career.fromSnapshot(s)
    const h = old.getNumbersHub()
    expect(h.reports).toEqual([])
    expect(h.findings.every((f) => f.shape !== 'clubs')).toBe(true)
    old.advance(8)
    expect(old.getNumbersHub().pieces.length).toBeGreaterThanOrEqual(1)
    expect(old.getNumbersHub().pieces.every((f) => f.shape !== 'clubs')).toBe(true)
    old.requestNumbersReport('team', [i.data.league.teams[4]!])
    old.advance(3)
    expect(old.getNumbersHub().reports).toHaveLength(1)
  }, 120_000)
})

