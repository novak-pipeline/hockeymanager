import { describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'
import { SHOT_SPOTS, arcZ, pickSpot, saveWithFor, spotHeight, spotSide, spotWeights, type SpotContext } from './shotSpot'

const wrister: SpotContext = { acc: 0.5, dist: 30, shotType: 'wrist', screen: 0, goalieDown: false, point: false, deke: false }
const share = (c: SpotContext, goal: boolean, side: 'glove' | 'blocker' | 'centre' | 'any', n = 4000): Record<string, number> => {
  const out: Record<string, number> = {}
  for (let i = 0; i < n; i++) {
    const sd = side === 'any' ? (['glove', 'blocker', 'centre'] as const)[i % 3]! : side
    const s = pickSpot(c, goal, 0.1, sd, (i + 0.5) / n)
    out[s] = (out[s] ?? 0) + 1 / n
  }
  return out
}
const high = (r: Record<string, number>): number => (r['topGlove'] ?? 0) + (r['topBlocker'] ?? 0)

describe('shot spots (WORK-QUEUE W)', () => {
  it('keeps a goal on the side of the goalie it went by', () => {
    const g = share(wrister, true, 'glove')
    expect((g['topBlocker'] ?? 0) + (g['midBlocker'] ?? 0) + (g['lowPad'] ?? 0)).toBe(0)
    const b = share(wrister, true, 'blocker')
    expect((b['topGlove'] ?? 0) + (b['midGlove'] ?? 0) + (b['lowGlove'] ?? 0)).toBe(0)
    expect(share(wrister, true, 'centre')['fiveHole'] ?? 0).toBeGreaterThan(0.3)
  })

  it('sends goals high more often than saves (top shelf beats goalies), the low pad least', () => {
    expect(high(share(wrister, true, 'any'))).toBeGreaterThan(high(share(wrister, false, 'any')) * 1.4)
    expect(share(wrister, true, 'any')['lowPad'] ?? 0).toBeLessThan(share(wrister, false, 'any')['lowPad'] ?? 0)
  })

  it('lifts the slot snapshot and a sniper, keeps the point shot low', () => {
    const slot = spotWeights({ ...wrister, shotType: 'snap', dist: 14 })
    const point = spotWeights({ ...wrister, shotType: 'slap', dist: 58, point: true })
    const frac = (w: Record<string, number>, k: string[]): number => k.reduce((a, s) => a + w[s]!, 0) / SHOT_SPOTS.reduce((a, s) => a + w[s]!, 0)
    expect(frac(slot, ['topGlove', 'topBlocker'])).toBeGreaterThan(2 * frac(point, ['topGlove', 'topBlocker']))
    expect(frac(point, ['ice', 'lowPad', 'lowGlove'])).toBeGreaterThan(frac(slot, ['ice', 'lowPad', 'lowGlove']))
    const sniper = spotWeights({ ...wrister, acc: 0.95 })
    const grinder = spotWeights({ ...wrister, acc: 0.1 })
    expect(frac(sniper, ['topGlove', 'topBlocker'])).toBeGreaterThan(frac(grinder, ['topGlove', 'topBlocker']))
  })

  it('goes over a goalie who is down', () => {
    const down = spotWeights({ ...wrister, dist: 10, goalieDown: true })
    const up = spotWeights({ ...wrister, dist: 10 })
    expect(down.topGlove / down.lowPad).toBeGreaterThan(3 * (up.topGlove / up.lowPad))
  })

  it('names the glove side as the goalie\'s left (the 3D rig\'s catching hand)', () => {
    // goalie in the +x net faces -x: his left is +y
    expect(spotSide(1.5, 1)).toBe('glove')
    expect(spotSide(-1.5, 1)).toBe('blocker')
    expect(spotSide(1.5, -1)).toBe('blocker')
    expect(spotSide(0.2, 1)).toBe('centre')
  })

  it('makes the save with what is at that height', () => {
    expect(saveWithFor('topGlove', 'glove')).toBe('glove')
    expect(saveWithFor('topBlocker', 'blocker')).toBe('blocker')
    expect(saveWithFor('midBlocker', 'centre')).toBe('chest')
    expect(saveWithFor('lowPad', 'blocker')).toBe('pad')
    expect(saveWithFor('ice', 'centre')).toBe('stick')
  })

  it('flies a real arc: on the blade at the release, at the spot on arrival, flat along the ice', () => {
    expect(arcZ(0, 3.5, 0.4, 0)).toBeCloseTo(0, 6)
    expect(arcZ(0, 3.5, 0.4, 0.4)).toBeCloseTo(3.5, 6)
    expect(arcZ(0, 3.5, 0.4, 0.2)).toBeGreaterThan(1.75) // gravity: it climbs early and flattens
    expect(arcZ(0, 0, 0.5, 0.25)).toBe(0)
    for (const s of SHOT_SPOTS) {
      expect(spotHeight(s, 1)).toBeLessThan(4) // under the bar
      expect(spotHeight(s, 0)).toBeGreaterThanOrEqual(0)
    }
  })

  it('puts the spot on the stream and the puck in the air (one agent game)', () => {
    const data = generateLeague({ seed: 99 })
    const res = (id: PlayerId): Player => data.players.get(id)!
    const t = data.league.teams
    const out = agentSimGame(data.teams.get(t[0]!)!, data.teams.get(t[1]!)!, res, { seed: 5001 })
    let shots = 0
    let spotted = 0
    let high = 0
    let saves = 0
    let named = 0
    let goals = 0
    let goalSpots = 0
    for (const e of out.stream) {
      if (e.type === 'shot') {
        shots++
        if (e.spot) {
          spotted++
          expect(e.spotZ).toBeGreaterThanOrEqual(0)
          expect(e.spotZ!).toBeLessThan(4)
        }
      } else if (e.type === 'frame' && (e.puckZ ?? 0) > 2.5) high++
      else if (e.type === 'save') {
        saves++
        if (e.saveWith) named++
      } else if (e.type === 'goal' && e.strength !== 'en' && !(e.period === 4 && e.t === 300)) { // (the shootout's winner has no shot in the stream)
        goals++
        if (e.spot) goalSpots++
      }
    }
    expect(shots).toBeGreaterThan(30)
    expect(spotted / shots).toBeGreaterThan(0.95) // all but empty-net shots
    expect(named).toBe(saves)
    expect(goalSpots).toBe(goals)
    expect(high).toBeGreaterThan(3) // top-shelf shots climb in the frame stream
  }, 120000)
})
