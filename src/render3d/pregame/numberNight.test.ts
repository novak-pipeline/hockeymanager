/** The night a number goes up, on paper: his shoes never slide, his legs reach, no picture jumps, the banner ends in its place, the cards say what the sim says. */
import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import type { BroadcastContext, BroadcastStoryline } from '@engine/story/broadcastStorylines'
import { nightMan, numberOf, numberTimes, NUMBER_S, orderOf, runningOrder, showGraphics, type ShowLength } from '@render2d/broadcast/pregameScript'
import { planShow, type ShowClub } from './show'
import { guestBody, LEGS, lineHalf, numberBanner, numberShots, route, shoe, smile, tapping } from './numberNight'

const slot = { x: -53, y: 76, z: 100.5 }, gate = { x: -22, z: 41 }, LENGTHS: ShowLength[] = ['full', 'short', 'key'], FPS = 1 / 60
const club = (k: string, end: -1 | 1): ShowClub => ({ ids: Array.from({ length: 14 }, (_, i) => `${k}${i}`), goalie: `${k}g`, end, gate: { x: end * 22, z: 41 }, start: Array.from({ length: 5 }, (_, i) => ({ id: `${k}${i}`, x: end * (4 + i * 5), z: i * 6 - 12, yaw: 0 })), net: { id: `${k}g`, x: end * 84.6, z: 0, yaw: 0 } })
const story: BroadcastStoryline = { id: 'jersey:p9', kind: 'jerseyRetirement', side: 'home', title: 'NUMBER RETIREMENT', detail: 'No. 71 goes to the rafters for Sam Hill', priority: 95 }
const night = { storylineId: 'jersey:p9', playerId: 'p9', name: 'Sam Hill', number: 71, position: 'C', here: true, years: '2014 to 2026', club: [['Games', '960'], ['Goals', '1'], ['Points', '960']] as Array<[string, string]>, career: [] as Array<[string, string]> }
const ctx = (over: Partial<BroadcastContext> = {}): BroadcastContext => ({
  gameKey: 'k', year: 2026, playoff: false, arenaName: 'A', homeTeamId: 'H', awayTeamId: 'V', homeName: 'Harbour Kings', awayName: 'Wolves', homeAbbr: 'HAR', awayAbbr: 'WOL', homeColors: { primary: 1, secondary: 2 }, awayColors: { primary: 3, secondary: 4 },
  home: { starters: [], goalieId: null, record: '0-0-0' }, away: { starters: [], goalieId: null, record: '0-0-0' }, players: {}, storylines: [story], numberNight: night, ...over,
})
const stream = [{ type: 'frame', t: 0, period: 1, playT: 0, home: [], away: [] }] as unknown as GameStream

describe('number night', () => {
  it.each(LENGTHS)('%s: every way of watching has it, in the dark after the lights', (l) => {
    const names = orderOf(ctx(), l, false, 3).map((p) => p.name)
    expect(names[names.indexOf('number') - 1]).toBe('lights')
    expect(runningOrder(l, false).map((p) => p.name)).toEqual(names.filter((n) => n !== 'number'))
    for (const secs of Object.values(NUMBER_S[l])) { const T = numberTimes(secs); expect([T.stop, T.board, T.rise, T.home, T.secs]).toEqual([T.stop, T.board, T.rise, T.home, T.secs].sort((a, b) => a - b)); expect(T.secs).toBe(secs) }
  })
  it.each(LENGTHS)('%s: a shoe on the carpet stays where it is, and his legs reach it without a jerk', (l) => {
    const T = numberTimes(NUMBER_S[l].with), at = route(T, gate)
    for (const s of [1, -1] as const) for (let t = 0; t < T.home; t += FPS) {
      const a = shoe(at, s, t), b = shoe(at, s, t + FPS), d = Math.hypot(b.x - a.x, b.z - a.z)
      expect(d / FPS).toBeLessThan(19)
      expect(Math.abs(b.y - a.y) / FPS).toBeLessThan(6)
      // (flat on the floor it does not move at all; on its toe or heel only the ankle goes over)
      if (a.down && b.down && Math.abs(a.tip) < 1e-6 && Math.abs(b.tip) < 1e-6) expect(d).toBeLessThan(1e-5)
      expect(a.y - LEGS.ankle * Math.cos(a.tip)).toBeGreaterThan(-0.01)
    }
    for (let t = 0; t < T.home; t += FPS) {
      const b = guestBody('p9', T, at, t, numberBanner(t, T, slot)), n = guestBody('p9', T, at, t + FPS, numberBanner(t + FPS, T, slot))
      for (const f of [b.footL, b.footR]) expect(Math.hypot(b.hip[1] - f[1], f[2] - b.hip[2], Math.abs(f[0]) - 0.27), `leg at ${t.toFixed(2)}`).toBeLessThan(LEGS.leg * 1.03)
      expect(b.hip[1]).toBeGreaterThan(LEGS.ankle + LEGS.leg * 0.86)
      expect(Math.abs(n.hip[1] - b.hip[1]) / FPS).toBeLessThan(1.6)
      for (const k of ['L', 'R'] as const) expect(Math.hypot(...n[k].at.map((v, i) => v - b[k].at[i]!)) / FPS).toBeLessThan(11)
    }
  })
  it('he comes from the gate, stops at centre ice looking at the near stands, and turns to his banner', () => {
    for (const g of [gate, { x: 22, z: 41 }]) {
      const T = numberTimes(30), at = route(T, g)
      expect(Math.hypot(at(0).x - g.x, at(0).z - g.z)).toBeLessThan(6)
      expect(Math.hypot(at(T.stop).x, at(T.stop).z)).toBeLessThan(0.01)
      expect(Math.cos(at(T.stop + 2).yaw)).toBeCloseTo(-1); expect(Math.cos(at(T.rise + 0.5).yaw)).toBeCloseTo(1)
      for (let t = 0; t < 27; t += FPS) expect(Math.abs(at(t + FPS).yaw - at(t).yaw) / FPS).toBeLessThan(2.4)
    }
  })
  it.each(LENGTHS)('%s: the pictures follow on each other without a gap, over the ice or clear of the stands, and the banner never drops', (l) => {
    for (const here of [true, false]) {
      const T = numberTimes(NUMBER_S[l][here ? 'with' : 'gone']), at = route(T, gate), S = numberShots(5, T, -1, slot, at, here)
      expect(S[0]!.from).toBe(5); expect(S.at(-1)!.to).toBe(5 + T.secs)
      S.forEach((q, i) => { if (i) expect(q.from).toBeCloseTo(S[i - 1]!.to, 6); expect(q.to - q.from).toBeGreaterThan(0.9) })
      expect(S.some((q) => /walk|wave|face/.test(q.name))).toBe(here)
      for (const q of S) for (let u = 0; u <= 1; u += 0.05) {
        const c = q.cam(q.from - 5 + u * (q.to - q.from), u)
        for (const v of Object.values(c)) expect(Number.isFinite(v)).toBe(true)
        if (c.py < 12) expect(Math.abs(c.pz)).toBeLessThan(42)
      }
      for (let t = T.rise; t + FPS < T.secs; t += FPS) { if (t < T.home && t + FPS >= T.home) continue; expect(numberBanner(t + FPS, T, slot)!.y).toBeGreaterThanOrEqual(numberBanner(t, T, slot)!.y) }
      expect(numberBanner(T.secs, T, slot)).toMatchObject(slot)
    }
  })
  it('he walks out with his own face, smiles while he waves, and a little of it is left as his banner goes up', () => {
    const T = numberTimes(30)
    expect(smile(T, 3)).toBe(0); expect(smile(T, T.stop + 2)).toBe(1); expect(smile(T, T.home)).toBeGreaterThan(0.2); expect(smile(T, T.home)).toBeLessThan(0.6)
    for (let t = 0; t < 30; t += 1 / 30) expect(Math.abs(smile(T, t + 1 / 30) - smile(T, t))).toBeLessThan(0.06)
  })
  it('both teams on their lines, off the carpet, a stick apart, and nobody taps for the scoreboard', () => {
    const T = numberTimes(30)
    for (const end of [-1, 1] as const) {
      const h = lineHalf('home', Array.from({ length: 9 }, (_, i) => `p${i}`), 'g', end, 30)
      h.ids.forEach((_, i) => { expect(Math.abs(h.z[i]![0]!)).toBeLessThan(20); expect(Math.abs(h.x[i]![0]!)).toBeGreaterThan(24); if (i) expect(h.z[i]![0]! - h.z[i - 1]![0]!).toBeGreaterThan(3.8) })
    }
    expect(tapping(T, T.stop, 0.4)).not.toBeNull(); expect(tapping(T, T.rise + 2, 0.4)).not.toBeNull(); expect(tapping(T, T.board + 1, 0.4)).toBeNull(); expect(tapping(T, 2, 0.4)).toBeNull()
    expect(tapping(numberTimes(16), 0.8, 0)).toBeNull()
  })
  it('the show: his number stays out of the rafters until it has gone up, and he is gone when the anthem comes', () => {
    const inp = { home: club('h', -1), away: club('a', 1), lefty: () => true, seed: 5, length: 'short' as const, colours: { home: 1, homeAccent: 2 } }
    const show = planShow({ ...inp, number: { ...nightMan(night, 'Harbour Kings'), slot } }), p = show.parts.find((q) => q.name === 'number')!
    expect(show.raises).toBe(71)
    expect(show.banner!(p.from - 1)).toBe('out'); expect(show.banner!(p.from + 1)).toBe('out'); expect(show.banner!(p.to)).toBeNull()
    expect(show.guest!.at(p.from + 1, LEGS)).not.toBeNull(); expect(show.guest!.at(p.to, LEGS)).toBeNull()
    expect(show.board!(p.from + 1)).toMatchObject({ kind: 'honour', number: 71, of: 'With Harbour Kings', years: '2014 to 2026' })
    const alone = planShow({ ...inp, number: { ...nightMan(night, 'X'), here: false, slot } })
    expect(alone.guest).toBeUndefined(); expect(alone.raises).toBe(71)
    expect(planShow(inp).raises).toBeUndefined()
  })
  it('the cards: who, then what he did here, once, inside the part; a title banner has the night to itself', () => {
    for (const l of LENGTHS) for (const here of [true, false]) {
      const c = ctx({ numberNight: { ...night, here } }), g = showGraphics(c, stream, l, 4).filter((q) => q.data.kind === 'storyCard'), p = orderOf(c, l, false, 4).find((q) => q.name === 'number')!
      expect(g).toHaveLength(here ? 2 : 1)
      for (const q of g) { expect(q.at).toBeGreaterThanOrEqual(p.from); expect(q.at + q.hold).toBeLessThanOrEqual(p.to); expect(q.hold).toBeGreaterThan(1.4) }
      if (here) expect(g[1]!.data).toMatchObject({ title: 'Sam Hill', detail: '2014 to 2026: 960 games, 1 goal, 960 points' })
    }
    expect(numberOf(ctx({ storylines: [{ ...story, id: 'b', kind: 'bannerNight' }, story] }))).toBeNull()
    // (somebody else's building: a card like any other)
    const { numberNight: _n, ...away } = ctx()
    expect(orderOf(away, 'full', false, 4).some((p) => p.name === 'number')).toBe(false)
  })
})
