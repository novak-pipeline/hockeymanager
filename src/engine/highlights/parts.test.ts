/** A hat trick's clip in parts (parts.ts): his goals in order, the hats after the third, the sheet's score and clock on each; and the career's posts. */
import { describe, expect, it } from 'vitest'
import type { FrameEvent, GameEvent, GameStream, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'
import { cutGoal, partAt, partSheet, partsLength, partsOf, partStart, partStream, PART, type GoalTape } from './parts'

const P = (id: string): PlayerId => id as PlayerId
const frame = (playT: number, t: number, period = 1): FrameEvent => ({
  type: 'frame', t, period, playT, puck: { x: 0.9, y: 0 }, puckCarrier: null,
  home: [0, 1, 2, 3, 4].map((i) => ({ player: P(`h${i}`), pos: { x: 0.5 + i * 0.05 + (playT % 1) * 0.02, y: -0.5 + i * 0.2 } })),
  away: [0, 1, 2, 3, 4].map((i) => ({ player: P(`a${i}`), pos: { x: 0.6 + i * 0.05, y: 0.5 - i * 0.2 } })),
  homeGoalie: { player: P('hG'), pos: { x: -0.9, y: 0 } }, awayGoalie: { player: P('aG'), pos: { x: 0.9, y: 0 } },
})
/** A minute of play with a goal at 30 s; `upTo`: where the tape stops. */
function tape(upTo = 60): GameStream {
  const out: GameEvent[] = []
  for (let t = 0; t <= upTo; t += 0.25) out.push(frame(t, Math.min(t, 30)))
  out.push({ type: 'goal', t: 30, period: 1, playT: 30, scorer: P('h0'), assists: [], strength: 'ev', pos: { x: 0.9, y: 0 } })
  return out.sort((a, b) => a.playT! - b.playT!) as GameStream
}
const night = (ns: number[]): GoalTape[] => ns.map((n) => ({
  n, period: n, t: 100 * n, periodS: 1200, homeSide: true, scoreAfter: { home: n, away: 1 }, cut: cutGoal(tape(), 30, n, { hats: n === 3, sheet: { period: n, t: 100 * n } }),
}))

describe('a clip in parts', () => {
  it('goal 1, goal 2, goal 3, then the hats; a fourth goal after them; one that is missing is left out', () => {
    const names = (ns: number[]): string[] => partsOf(night(ns)).map((p) => (p.kind === 'hats' ? 'hats' : String(p.n)))
    expect(names([3, 1, 2])).toEqual(['1', '2', '3', 'hats'])
    expect(names([1, 2, 3, 4])).toEqual(['1', '2', '3', 'hats', '4'])
    expect(names([1, 3])).toEqual(['1', '3', 'hats'])
    expect(names([1, 2])).toEqual(['1', '2'])
  })
  it('every part has the sheet\'s score and clock, and only the third goal is marked as the third', () => {
    const parts = partsOf(night([1, 2, 3]))
    parts.forEach((p, i) => {
      const s = partStream(parts, i)
      const goal = s.find((e) => e.type === 'goal') as Extract<GameEvent, { type: 'goal' }>
      expect(goal.tonight).toBe(p.n)
      expect([goal.period, goal.t, goal.playT]).toEqual([p.period, p.t, p.at])
      if (p.kind === 'hats') return
      expect(partSheet(p, s, p.at - 3)).toMatchObject({ home: p.n - 1, away: 1, period: p.n, scored: false })
      expect(partSheet(p, s, p.at + 1)).toMatchObject({ home: p.n, away: 1, scored: true })
      const left = 1200 - p.t
      expect(partSheet(p, s, p.at + 1).clock).toBe(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`)
      const before = partSheet(p, s, p.at - 3).clock.split(':').map(Number)
      expect(before[0]! * 60 + before[1]!).toBe(left + 3)
    })
  })
  it('a place in the clip is a place in a part and back', () => {
    const parts = partsOf(night([1, 2, 3]))
    const len = partsLength(parts)
    expect(len).toBeCloseTo(3 * (PART.before + PART.after) + PART.hatsUntil - PART.after, 1)
    for (let s = 0; s < len; s += 0.37) {
      const { i, at } = partAt(parts, s)
      expect(partStart(parts, i) + at - parts[i]!.from).toBeCloseTo(s, 3)
    }
    expect(partAt(parts, len + 5).i).toBe(parts.length - 1)
  })
  it('a goal that ends the game is played on: the men skate, nobody jumps or stands in another', () => {
    const cut = cutGoal(tape(30), 30, 3, { hats: true })
    const f = cut.stream.filter((e): e is FrameEvent => e.type === 'frame')
    expect(f[f.length - 1]!.playT!).toBeGreaterThanOrEqual(cut.at + PART.hatsUntil)
    for (let i = 1; i < f.length; i++) {
      const dt = f[i]!.playT! - f[i - 1]!.playT!
      const [was, now] = [[...f[i - 1]!.home, ...f[i - 1]!.away], [...f[i]!.home, ...f[i]!.away]]
      now.forEach((m, k) => expect(Math.hypot((m.pos.x - was[k]!.pos.x) * 100, (m.pos.y - was[k]!.pos.y) * 42.5) / dt).toBeLessThan(35))
    }
    const end = [...f[f.length - 1]!.home, ...f[f.length - 1]!.away]
    end.forEach((m, i) => end.slice(i + 1).forEach((q) => expect(Math.hypot((m.pos.x - q.pos.x) * 100, (m.pos.y - q.pos.y) * 42.5)).toBeGreaterThan(2)))
  })
})

describe('the career', () => {
  it('every hat trick posted in the feed plays all his goals and then the hats', () => {
    const data = generateLeague({ seed: 2029 })
    const career = new Career(data, 2029, data.league.teams[3]!)
    let g = 0, played = 0
    while (played < 30 && g++ < 6000) {
      const dash = career.getDashboard()
      if (career.rosterStop()) career.signEmergencyRoster()
      if (dash.captainsPending) { const c = career.getSquad().rows.filter((p) => p.position !== 'G')[0]; if (c) career.setCaptain(c.playerId); continue }
      if (dash.staffMeetingDue) career.delegateStaffMeeting()
      if (dash.scoutMeetingDue) career.delegateScoutMeeting()
      const was = career.seasonPhase === 'regularSeason'
      career.step()
      if (was) played++
    }
    const posts = career.getFeed().posts
    // a player's or a club's own words about one come with the clip as well
    const said = posts.filter((p) => /hat.?trick/i.test(p.body) && p.authorId !== 'reel')
    const shown = posts.filter((p) => p.highlight && /hat.?trick|hats come down|three goals/i.test(p.body) && p.highlight.kind === 'moment')
    if (process.env['HAT_LOG']) console.log(`hat tricks: ${said.length} posts in words, ${said.filter((p) => p.highlight).length} of them with a clip; ${shown.length} clips\n${said.map((p) => `${p.authorId}: ${p.body}`).join('\n')}`)
    expect(shown.length).toBeGreaterThan(1)
    const ids = [...new Set(shown.flatMap((p) => p.highlight!.momentIds))].slice(0, 4)
    for (const id of ids) {
      while (career.warmHighlight(id)) { /* a goal at a time, as the worker does */ }
      const clip = career.getHighlightClip(id)!
      expect(clip.parts!.map((p) => (p.kind === 'hats' ? 'hats' : p.n)).slice(0, 4)).toEqual([1, 2, 3, 'hats'])
      for (const p of clip.parts!) if (p.stream) {
        const goal = p.stream.find((e) => e.type === 'goal' && Math.abs(e.playT! - p.at) < 0.02) as Extract<GameEvent, { type: 'goal' }>
        expect(goal.scorer as string).toBe(clip.subjectId)
        expect(p.stream.some((e) => e.type === 'frame' && e.playT! >= p.to)).toBe(true)
        for (const e of p.stream) if (e.type === 'frame') for (const m of [...e.home, ...e.away]) expect(clip.names[m.player as string]).toBeTruthy()
      }
      const [a, b, c] = clip.parts!.filter((p) => p.kind === 'goal')
      const when = (p: typeof a): number => p!.period * 10000 + p!.t
      expect(when(a)).toBeLessThan(when(b))
      expect(when(b)).toBeLessThan(when(c))
    }
  }, 300000)
})
