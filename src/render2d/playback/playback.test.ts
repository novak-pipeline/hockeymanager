/** The playback bar gives nothing away, and a saved replay plays what it was cut from. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { GameStream, Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { MatchTimeline } from '../timeline'
import { clipRange, menIn, sliceStream } from './clip'
import { MARK, PlaybackAxis, pills, playbackMarks, revealed } from './marks'

const data = generateLeague({ seed: 5 })
const resolve = (id: PlayerId): Player => data.players.get(id)!
const home = data.teams.get(data.league.teams[0]!)!
// (the first game that ends in regulation: withOvertime adds the overtime)
const stream = ((): GameStream => {
  for (let seed = 36; seed < 46; seed++) {
    const s = agentSimGame(home, data.teams.get(data.league.teams[1]!)!, resolve, { seed }).stream
    if (!s.some((e) => e.period > 3)) return s
  }
  throw new Error('no game of ten ended in regulation')
})()
const homeIds = new Set<string>(home.roster)
const isHome = (id: string): boolean => homeIds.has(id)

/** Everything the bar draws for a viewer who has seen up to `far`. */
function drawn(s: GameStream, far: number): string {
  const axis = new PlaybackAxis(s, 300)
  const x = (t: number): number => axis.x(t, far)
  return JSON.stringify({
    total: axis.total(far), head: axis.x(far, far).toFixed(6), clock: axis.clockAt(far).toFixed(3),
    pills: pills(revealed(playbackMarks(s, isHome), far), x, 0.02).map((p) => [p.x.toFixed(6), p.marks.map((m) => m.id)]),
    under: [0.1, 0.3, 0.5, 0.9].map((q) => axis.tAt(q, far).toFixed(2)),
  })
}
/** The same game with something else after `cut`: overtime. */
function withOvertime(s: GameStream): GameStream {
  const end = Math.max(...s.map((e) => e.playT ?? 0))
  const tail = s.filter((e) => e.type === 'frame').slice(-400)
  const t0 = tail[0]!.playT!
  return [...s.filter((e) => e.type !== 'gameEnd'), ...tail.map((e) => ({ ...e, period: 4, t: e.playT! - t0, playT: end + 1 + e.playT! - t0 }))] as GameStream
}

describe('no spoilers', () => {
  const end = Math.max(...stream.map((e) => e.playT ?? 0))
  const ot = withOvertime(stream)

  it('draws the same bar whatever happens after the furthest point watched', () => {
    for (const far of [0, 400, 1500, 2600, 3900]) {
      const after = stream.filter((e) => (e.playT ?? 0) <= far + 1 || (e.type !== 'goal' && e.type !== 'penalty' && e.type !== 'save' && e.type !== 'hit' && e.type !== 'fight'))
      expect(drawn(after, far)).toBe(drawn(stream, far))
      expect(drawn(ot, far), `overtime shows at ${far}`).toBe(drawn(stream, far))
    }
  })

  it('stands for sixty minutes until overtime has been reached, then for the overtime too', () => {
    const a = new PlaybackAxis(ot, 300)
    expect(a.total(end - 5)).toBe(3600)
    expect(a.total(end + 10)).toBe(3900)
    expect(new PlaybackAxis(ot, 1200).total(end + 10)).toBe(4800)
  })

  it('reveals a mark at its moment, and scrubbing never reaches past what was watched', () => {
    const marks = playbackMarks(stream, isHome)
    expect(marks.filter((m) => m.kind === 'goal').length).toBe(stream.filter((e) => e.type === 'goal').length)
    expect(marks.length).toBeGreaterThan(8)
    for (const m of marks) {
      expect(revealed(marks, m.t - 0.01)).not.toContain(m)
      expect(revealed(marks, m.t)).toContain(m)
      expect(MARK.leadS[m.kind]).toBeGreaterThan(0)
    }
    const axis = new PlaybackAxis(stream, 300)
    for (const far of [10, 900, 2500]) for (const x of [0, 0.2, 0.6, 1]) expect(axis.tAt(x, far)).toBeLessThanOrEqual(far)
    for (const t of [100, 1300, 3000]) expect(Math.abs(axis.clockAt(axis.tAt(axis.x(t, 4000), 4000)) - axis.clockAt(t))).toBeLessThan(0.6)
  })

  it('puts marks on top of each other in one pill, none lost', () => {
    const marks = playbackMarks(stream, isHome)
    const axis = new PlaybackAxis(stream, 300)
    const ps = pills(marks, (t) => axis.x(t, end), 0.03)
    expect(ps.flatMap((p) => p.marks)).toEqual(marks)
    expect(ps.length).toBeLessThan(marks.length)
  })
})

describe('a saved replay', () => {
  it('is the same seconds: every man and the puck where they were, the clock too', () => {
    const goal = stream.find((e) => e.type === 'goal')!
    const { from, to } = clipRange(goal.playT! - 7, goal.playT! + 4, 1e9)
    const { stream: cut, shift } = sliceStream(stream, from, to)
    // as the file has it
    const back = JSON.parse(JSON.stringify(cut)) as GameStream
    const a = new MatchTimeline(stream, isHome as (id: PlayerId) => boolean)
    const b = new MatchTimeline(back, isHome as (id: PlayerId) => boolean)
    for (let t = from; t <= to; t += 0.1) {
      const p = a.sampleAt(t)!
      const q = b.sampleAt(t - shift)!
      expect(q.homeIds).toEqual(p.homeIds)
      expect(q.puck.x).toBeCloseTo(p.puck.x, 2)
      expect(q.home[0]!.x).toBeCloseTo(p.home[0]!.x, 2)
      expect(b.displayClockAt(t - shift).text).toBe(a.displayClockAt(t).text)
    }
    expect(b.homeFinal + b.awayFinal).toBe(1)
    expect(JSON.stringify(cut).length).toBeLessThan(400_000)
    expect(menIn(cut).size).toBeGreaterThanOrEqual(10)
  })

  it('has a sane range', () => {
    expect(clipRange(50, 50, 100)).toEqual({ from: 50, to: 51.5 })
    expect(clipRange(99.9, 99.9, 100)).toEqual({ from: 98.5, to: 100 })
    expect(clipRange(0, 500, 1000)).toEqual({ from: 410, to: 500 })
  })
})
