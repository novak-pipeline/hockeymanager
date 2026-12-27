/**
 * International tournaments as real fixtures: national squads named from the
 * world's own players play every game on its day through the engines (the
 * quick sim, or the watch engine when the GM watches), the results build the
 * group tables and draw the bracket, the record follows the bracket, and a
 * watched game hands the match viewer a full positional stream. A save taken
 * mid-tournament carries it.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { asPlayerId, asTeamId, type GameStream, type IntlEventRecord, type Player } from '@domain'
import { Career } from './career'
import { intlCalendar } from '@engine/world/intlCalendar'
import { intlGroupTable, nationKey, type IntlFixture, type IntlLive } from '@engine/world/international'
// The match viewer's own stream readers. They live in the renderer project
// (tsconfig.web), so they load at run time here rather than by a static import.
const viewerModule = (path: string): Promise<any> => import(/* @vite-ignore */ path)

/* eslint-disable @typescript-eslint/no-explicit-any */
const NATIONS = ['Canada', 'United States', 'Sweden', 'Finland', 'Russia', 'Czechia', 'Slovakia', 'Switzerland', 'Germany', 'Latvia']

/** A generated league spread over ten nations, plus a junior club of 26
 *  seventeen-year-olds per nation (the U20 pool). */
function worldData(seed: number): LeagueData {
  const data = generateLeague({ seed })
  let i = 0
  for (const p of data.players.values()) { p.nationality = NATIONS[i++ % NATIONS.length]; p.injuryStatus = null }
  const base = [...data.players.values()]
  const template = data.teams.get(data.league.teams[0]!)!
  NATIONS.forEach((nation, ni) => {
    const roster = Array.from({ length: 26 }, (_, k) => {
      const p: Player = structuredClone(base[(ni * 26 + k) % base.length]!)
      p.id = asPlayerId(`jr-${ni}-${k}`)
      p.name = `${nation.slice(0, 3)} Junior${k}`
      p.age = 17
      p.nationality = nation
      p.position = k < 3 ? 'G' : k < 10 ? 'D' : k % 2 ? 'C' : 'W'
      p.nhlDrafted = false
      data.players.set(p.id, p)
      return p.id
    })
    const tid = asTeamId(`jr-${ni}`)
    data.teams.set(tid, { ...structuredClone(template), id: tid, name: `${nation} Juniors`, abbreviation: `J${ni}`, roster })
  })
  return data
}

function worldCareer(seed: number): any {
  const data = worldData(seed)
  const c = new Career(data, seed, data.league.teams[0]!) as any
  c.data.league.competitions = [{ id: 'jr', name: 'Junior League', abbrev: 'JRL', nation: 'Canada', tier: 'background', standings: [], schedule: [], teamIds: NATIONS.map((_, ni) => asTeamId(`jr-${ni}`)) }]
  return c
}

/** Open this season's World Juniors (squads named, group stage drawn). */
function openWjc(c: any): { startDay: number; finalDay: number } {
  const e = intlCalendar(c.year).find((x) => x.kind === 'worldJuniors')!
  c.tickInternational(e.selectionDay)
  c.tickInternational(e.startDay - 1)
  return { startDay: e.startDay, finalDay: e.finalDay }
}

const winner = (f: IntlFixture): string => (f.result!.homeGoals > f.result!.awayGoals ? f.home : f.away)

describe('international tournaments, game by game', () => {
  it('plays every game on its day with real rosters; results build the tables, the bracket and the record', () => {
    const c = worldCareer(4242)
    const { startDay, finalDay } = openWjc(c)
    const L: IntlLive = c.intlLive
    expect(L?.kind).toBe('worldJuniors')
    // National squads are the world's own players, picked by nationality.
    expect(L.squads.length).toBe(10)
    for (const s of L.squads) {
      expect(s.roster.length).toBeGreaterThanOrEqual(20)
      for (const id of s.roster) {
        const p: Player = c.data.players.get(id)
        expect(p).toBeTruthy()
        expect(nationKey(p)).toBe(s.nation)
        expect(p.age).toBeLessThanOrEqual(19)
      }
    }
    // Two groups of five, a full round robin, nothing played before its day.
    expect(L.groups.map((g) => g.length)).toEqual([5, 5])
    expect(L.fixtures.length).toBe(20)
    expect(L.fixtures.every((f) => f.stage === 'group' && !f.result && f.day >= startDay && f.day < finalDay)).toBe(true)

    let beforeFinal: IntlLive | null = null
    for (let d = startDay; d <= finalDay; d++) {
      if (d === finalDay) beforeFinal = structuredClone(c.intlLive)
      c.tickInternational(d)
      const live: IntlLive | null = c.intlLive
      if (live) for (const f of live.fixtures) expect(!!f.result, `fixture ${f.id} (day ${f.day}) on day ${d}`).toBe(f.day <= d)
    }
    expect(c.intlLive).toBeNull()
    expect(beforeFinal).toBeTruthy()
    const B = beforeFinal!

    // Every game was played by an engine: both rosters dressed, a real score.
    for (const f of B.fixtures.filter((x) => x.result)) {
      const r = f.result!
      expect(r.homeGoals).not.toBe(r.awayGoals)
      const ids = new Set((r.box ?? []).map(([id]) => id))
      const home = B.squads.find((s) => s.nation === f.home)!.roster
      const away = B.squads.find((s) => s.nation === f.away)!.roster
      expect(home.filter((id) => ids.has(id)).length).toBeGreaterThanOrEqual(15)
      expect(away.filter((id) => ids.has(id)).length).toBeGreaterThanOrEqual(15)
      expect(r.box!.reduce((s, [, g]) => s + g, 0)).toBe(r.homeGoals + r.awayGoals - (r.decidedBy === 'shootout' ? 1 : 0))
      // Group games use the 3-on-3 + shootout rules; a knockout can end in one too, the final never does (IIHF; shared/rules.ts).
      if (f.stage === 'final') expect(r.decidedBy).not.toBe('shootout')
    }
    // The tables are the results: 3/2/1 points, every nation four games.
    for (let gi = 0; gi < 2; gi++) {
      const table = intlGroupTable(B, gi)
      for (const row of table) {
        expect(row.gp).toBe(4)
        expect(row.pts).toBe(3 * row.w + 2 * row.otw + row.otl)
      }
    }
    // The bracket was drawn from the tables and the rounds before it.
    const a = intlGroupTable(B, 0).map((r) => r.nation)
    const b = intlGroupTable(B, 1).map((r) => r.nation)
    const qf = B.fixtures.filter((f) => f.stage === 'qf')
    expect(qf.map((f) => [f.home, f.away])).toEqual([[a[0], b[3]], [b[1], a[2]], [b[0], a[3]], [a[1], b[2]]])
    const sf = B.fixtures.filter((f) => f.stage === 'sf')
    expect(sf.map((f) => [f.home, f.away])).toEqual([[winner(qf[0]!), winner(qf[1]!)], [winner(qf[2]!), winner(qf[3]!)]])
    const fin = B.fixtures.find((f) => f.stage === 'final')!
    expect([fin.home, fin.away].sort()).toEqual([winner(sf[0]!), winner(sf[1]!)].sort())
    expect(fin.day).toBe(finalDay)

    // The record follows the bracket: the finalists take gold and silver.
    const rec: IntlEventRecord = c.worldHist().international.find((r: IntlEventRecord) => r.kind === 'worldJuniors' && r.year === c.year)
    expect(rec).toBeTruthy()
    expect([rec.gold, rec.silver].sort()).toEqual([fin.home, fin.away].sort())
    expect(rec.standings.slice(0, 4).sort()).toEqual(sf.flatMap((f) => [f.home, f.away]).sort())
    expect(rec.squads?.length).toBe(10)
    // Each player's line is the sum of his games.
    const someone = rec.lines!.find((l) => l.g > 0)!
    let g = 0
    for (const f of B.fixtures) for (const [id, goals] of f.result?.box ?? []) if (id === someone.playerId) g += goals
    expect(g).toBeLessThanOrEqual(someone.g)
  }, 120_000)

  it('watching a game plays it live on the watch engine; the stream is one the match viewer reads', async () => {
    const c = worldCareer(5151)
    const { startDay } = openWjc(c)
    const L: IntlLive = c.intlLive
    const fx = L.fixtures.find((f) => f.day === startDay)!
    // Not before the calendar gets there.
    c.currentDay = startDay - 30
    expect(c.watchIntlGame(fx.id)).toBeNull()
    c.currentDay = startDay - 1
    // A later day's game cannot jump the queue.
    const later = L.fixtures.find((f) => f.day > startDay)!
    expect(c.watchIntlGame(later.id)).toBeNull()

    const view = c.getWorldHistory().live
    expect(view.fixtures.find((f: any) => f.id === fx.id).watchable).toBe(true)
    const game = c.watchIntlGame(fx.id)
    expect(game).toBeTruthy()
    expect(game.homeName).toBe(fx.home)
    expect(game.awayName).toBe(fx.away)
    expect(game.homeColors.primary).not.toBe(game.awayColors.primary)
    const home = L.squads.find((s) => s.nation === fx.home)!.roster
    for (const id of game.homePlayerIds) expect(home).toContain(id)

    const stream: GameStream = game.stream
    const frames = stream.filter((e) => e.type === 'frame')
    expect(frames.length).toBeGreaterThan(100)
    expect(stream.some((e) => e.type === 'gameEnd')).toBe(true)
    // Every skater on the ice has a name for the viewer's labels.
    for (const f of frames.slice(0, 50) as any[]) for (const s of [...f.home, ...f.away]) expect(game.playerNames[s.player]).toBeTruthy()
    // The viewer's own readers take it.
    const { periodBases } = await viewerModule('../../render2d/timeline')
    const { EventCursor } = await viewerModule('../../render2d/eventCursor')
    expect(periodBases(stream).size).toBeGreaterThanOrEqual(3)
    const cur = new EventCursor(stream)
    expect(cur).toBeTruthy()

    // The watched result counts like any other game.
    const rec = c.intlLive.fixtures[fx.id].result
    expect(rec.watched).toBe(true)
    const goals = stream.filter((e) => e.type === 'goal') as any[]
    const homeIds = new Set(game.homePlayerIds)
    if (rec.decidedBy !== 'shootout') {
      expect(goals.filter((e) => homeIds.has(e.scorer)).length).toBe(rec.homeGoals)
      expect(goals.filter((e) => !homeIds.has(e.scorer)).length).toBe(rec.awayGoals)
    }
    const table = intlGroupTable(c.intlLive, fx.group!)
    expect(table.find((r) => r.nation === fx.home)!.gp).toBe(1)

    // A save mid-tournament carries the fixtures and the result.
    const loaded = Career.fromSnapshot(c.exportSnapshot('t', '2026-12-27T00:00:00.000Z')) as any
    expect(loaded.intlLive.fixtures[fx.id].result.watched).toBe(true)
    expect(loaded.intlLive.fixtures.length).toBe(L.fixtures.length)
    // …and the rest of the day is quick-simmed when the calendar arrives.
    loaded.tickInternational(startDay)
    expect(loaded.intlLive.fixtures.filter((f: IntlFixture) => f.day === startDay).every((f: IntlFixture) => !!f.result)).toBe(true)
  }, 180_000)
})
