import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import type { BroadcastContext, BroadcastStoryline } from '@engine/story/broadcastStorylines'
import { directBroadcast, openForWatchMode, KEY_OPEN_MS } from './director'
import { aboutWhom, rookieOf, runningOrder, showGraphics } from './pregameScript'

const man = (id: string, side: 'home' | 'away', position: string, g: number, a: number, line = `${g} G · ${a} A · ${g + a} P`) => ({ id, name: `First ${id}`, side, position, seasonLine: line, seasonGoals: g, seasonAssists: a })
const debut: BroadcastStoryline = { id: 'debut:h2', kind: 'debut', side: 'home', playerId: 'h2', title: 'DEBUT', detail: 'First h2 plays his first big-league game', priority: 90 }
const ctx = (over: Partial<BroadcastContext> = {}): BroadcastContext => ({
  gameKey: '2026:12:HOM:AWY', year: 2026, playoff: false, arenaName: 'Harbour Centre', homeTeamId: 'HOM', awayTeamId: 'AWY',
  homeName: 'Harbour Kings', awayName: 'Valley Wolves', homeAbbr: 'HAR', awayAbbr: 'VAL', homeColors: { primary: 1, secondary: 2 }, awayColors: { primary: 3, secondary: 4 },
  home: { starters: [], goalieId: 'hg', record: '5-3-1', form: 'WWLOW', special: { pp: 0.214, pk: 0.8 } }, away: { starters: [], goalieId: 'ag', record: '4-4-1', form: 'LLWWW', special: { pp: 0.19, pk: 0.77 } },
  players: Object.fromEntries([man('h1', 'home', 'C', 12, 20), man('h2', 'home', 'LW', 0, 0), man('hg', 'home', 'G', 0, 0, '.915 SV% · 10-5'), man('a1', 'away', 'C', 15, 9), man('ag', 'away', 'G', 0, 0, '.901 SV% · 4-4')].map((p) => [p.id, p.position === 'G' ? { ...p, seasonSaves: 300 } : p])) as BroadcastContext['players'],
  storylines: [], ...over,
})
const stream = [{ type: 'frame', t: 0, period: 1, playT: 0, home: [{ player: 'h1' }, { player: 'h2' }], away: [{ player: 'a1' }] }, { type: 'gameEnd', t: 60, period: 3 }] as unknown as GameStream

describe('the pregame show script', () => {
  it('puts up one graphic at a time, inside the show', () => {
    for (const c of [ctx(), ctx({ storylines: [debut] })]) for (const len of ['full', 'short', 'key'] as const) for (let seed = 0; seed < 20; seed++) {
      const g = showGraphics(c, stream, len, seed), end = runningOrder(len, len !== 'key' && rookieOf(c) !== null).at(-1)!.to
      expect(g.length).toBeGreaterThan(0)
      g.forEach((q, i) => {
        expect(q.hold).toBeGreaterThan(1.4)
        expect(q.at + q.hold).toBeLessThanOrEqual(g[i + 1]?.at ?? end)
      })
    }
  })
  it('leaves every one of five starters\' names up for two seconds', () => {
    const five = ['h1', 'h2', 'h3', 'h4', 'h5'], c = ctx(), man = c.players['h1']!
    const all = { ...c, players: { ...c.players, ...Object.fromEntries(five.map((id) => [id, { ...man, id }])) } }
    const s = [{ ...(stream[0] as object), home: five.map((player) => ({ player })) }, stream[1]] as unknown as GameStream
    const cards = showGraphics(all, s, 'full', 1).filter((q) => q.data.kind === 'manPlate')
    expect(cards).toHaveLength(5)
    for (const q of cards) expect(q.hold).toBeGreaterThanOrEqual(2)
  })
  it('gives a lap to a debut only, never to a goalie', () => {
    expect(rookieOf(ctx())).toBeNull()
    expect(rookieOf(ctx({ storylines: [debut] }))?.id).toBe('h2')
    expect(rookieOf(ctx({ storylines: [{ ...debut, playerId: 'hg' }] }))).toBeNull()
  })
  it('says only what the context knows', () => {
    const bare = ctx({ home: { starters: [], goalieId: null, record: '0-0-0' }, away: { starters: [], goalieId: null, record: '0-0-0' }, players: {} })
    expect(showGraphics(bare, stream, 'full', 1).map((q) => q.data.kind)).toEqual(['showTitle'])
    const rows = [1, 2, 3, 4, 5, 6].flatMap((s) => showGraphics(ctx(), stream, 'full', s)).flatMap((q) => (q.data.kind === 'headToHead' ? q.data.rows : []))
    expect(rows).toContainEqual(['Points', '24', '32'])
    expect(rows).toContainEqual(['Save pct', '.901', '.915'])
    expect(rows).toContainEqual(['Power play', '19.0%', '21.4%'])
  })
  it('runs its parts at other times from night to night, never longer in all, and the cards keep to them', () => {
    const nights = Array.from({ length: 12 }, (_, s) => s * 7919 + 1), lights = nights.map((s) => runningOrder('full', false, s).find((p) => p.name === 'lights')!)
    expect(new Set(lights.map((p) => p.from)).size).toBe(3)
    for (const s of nights) {
      expect(runningOrder('full', false, s).at(-1)!.to).toBeCloseTo(runningOrder('full', false).at(-1)!.to)
      const w = runningOrder('full', false, s).find((p) => p.name === 'warmup')!
      for (const q of showGraphics(ctx(), stream, 'full', s)) if (q.at < w.to) expect(q.at + q.hold).toBeLessThanOrEqual(w.to)
    }
  })
  it('changes its order from night to night', () => {
    const orders = new Set(Array.from({ length: 12 }, (_, s) => showGraphics(ctx(), stream, 'full', s * 7919).map((q) => (q.data.kind === 'headToHead' ? q.data.title : q.data.kind)).join()))
    expect(orders.size).toBeGreaterThan(3)
  })
  it('tells the cameras when each card is up and whom it is about', () => {
    const c = ctx({ storylines: [{ ...debut, id: 'milestone:a1', kind: 'milestone' as BroadcastStoryline['kind'], side: 'away', playerId: 'a1', title: 'MILESTONE WATCH' }] })
    const plan = directBroadcast(stream, c, { presentation: 'full', staged: true }), cards = plan.show!.cards!
    const up = plan.pregame.filter((q) => 'data' in q)
    expect(cards.length).toBe(up.length)
    expect(cards.map((q) => q.ids)).toContainEqual(['a1'])
    expect(aboutWhom({ kind: 'headToHead', title: 'In goal tonight', awayId: 'ag', homeId: 'hg', rows: [] })).toEqual(['ag', 'hg'])
  })
  it('is only there for the 3D view, and whole in every watch mode: condensed highlights get it too', () => {
    const c = ctx({ storylines: [debut] }), flat = directBroadcast(stream, c, { presentation: 'full' })
    expect(flat.show).toBeUndefined()
    const full = directBroadcast(stream, c, { presentation: 'full', staged: true }), short = directBroadcast(stream, c, { presentation: 'compact', staged: true })
    expect(openForWatchMode(full, short, 'full')).toMatchObject({ show: { length: 'full', rookie: { id: 'h2' } }, pregameMs: 59700 })
    for (const mode of ['extended', 'comprehensive', 'key'] as const) expect(openForWatchMode(full, short, mode)).toEqual(openForWatchMode(full, short, 'full'))
    // (the presentation setting still has the say over how long it is, and whether there is one)
    for (const mode of ['full', 'extended', 'comprehensive', 'key'] as const) {
      expect(openForWatchMode(short, short, mode)).toMatchObject({ show: { length: 'short' }, pregameMs: 12500 })
      expect(openForWatchMode(directBroadcast(stream, c, { presentation: 'off', staged: true }), short, mode).pregameMs).toBe(0)
    }
    // (the 2D view has only its cards: they stay short before a short reel)
    const flatShort = directBroadcast(stream, c, { presentation: 'compact' })
    expect(openForWatchMode(flat, flatShort, 'key').pregameMs).toBeLessThanOrEqual(KEY_OPEN_MS)
  })
})
