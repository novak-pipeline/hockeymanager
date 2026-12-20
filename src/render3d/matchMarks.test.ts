import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { beatWeight, extractIronHits, extractStoppageBeats, extractSurges, scrumPairs, surgeAt } from './matchMarks'

const frame = (t: number, surge?: 'home' | 'away', puck = { x: 0, y: 0 }) =>
  ({ type: 'frame', period: 1, t, home: [], away: [], homeGoalie: {}, awayGoalie: {}, puck, puckCarrier: null, ...(surge ? { surge } : {}) }) as unknown

describe('matchMarks', () => {
  it('times a shot off the iron to the frame the puck reaches the goal line', () => {
    const s = [
      { type: 'missedShot', period: 1, t: 10, shooter: 'a', from: { x: 0.6, y: 0 }, target: { x: 0.89, y: 0.07 }, result: 'post', iron: 'crossbar', speedMph: 80 },
      frame(10.1, undefined, { x: 0.7, y: 0.02 }),
      frame(10.3, undefined, { x: 0.885, y: 0.05 }),
    ] as unknown as GameStream
    const h = extractIronHits(s)
    expect(h).toHaveLength(1)
    expect(h[0]!.bar).toBe(true)
    expect(h[0]!.sign).toBe(1)
    expect(h[0]!.t).toBeCloseTo(10.3, 5)
  })

  it('reads surge spans and looks them up', () => {
    const s = [frame(1), frame(2, 'home'), frame(3, 'home'), frame(4), frame(5, 'away')] as unknown as GameStream
    const sp = extractSurges(s)
    expect(sp).toEqual([{ t0: 2, t1: 3, side: 'home' }, { t0: 5, t1: 5, side: 'away' }])
    expect(surgeAt(sp, 2.5)).toBe('home')
    expect(surgeAt(sp, 4)).toBeNull()
    expect(surgeAt(sp, 5)).toBe('away')
  })

  it('reads scrums and jaws off whistles, and pairs each man with the nearest opponent', () => {
    const s = [
      { type: 'whistle', period: 1, t: 30, pos: { x: 0.9, y: 0 }, scrum: { players: ['h1', 'a1', 'a2'], s: 2.5 } },
      { type: 'whistle', period: 1, t: 40, jaw: { player: 'h2', s: 3 } },
    ] as unknown as GameStream
    const { scrums, jaws } = extractStoppageBeats(s)
    expect(scrums).toHaveLength(1)
    expect(scrums[0]!.t1 - scrums[0]!.t0).toBeCloseTo(2.5)
    expect(jaws).toEqual([{ t0: 40, t1: 43, id: 'h2' }])
    const pairs = scrumPairs([
      { id: 'h1', side: 'home', x: 0, z: 0 },
      { id: 'a1', side: 'away', x: 2, z: 0 },
      { id: 'a2', side: 'away', x: 5, z: 0 },
    ])
    expect(pairs).toEqual([['h1', 'a1'], ['a1', 'h1'], ['a2', 'h1']])
    expect(beatWeight(0, 2, -0.1)).toBe(0)
    expect(beatWeight(0, 2, 1)).toBe(1)
    expect(beatWeight(0, 2, 2.6)).toBe(0)
  })
})
