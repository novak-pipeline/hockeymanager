import { describe, expect, it } from 'vitest'
import type { Player, PlayerId, Team } from '@domain'
import { generateLeague } from '@data/generate'
import { playbookFor } from '@engine/league/coachProfile'
import { agentSimGame } from './agentSim'
import { easeOff, planAt, scorePlan } from './carrierTilt'

const data = generateLeague({ seed: 99 })
const DEFAULT_TACTICS = data.teams.get(data.league.teams[0]!)!.tactics

describe('EASE_OFF: the coach plays the score', () => {
  it('slides towards safe with the lead and the clock, by the same rule for both clubs', () => {
    expect(easeOff(0, 0.9)).toBe(0)
    expect(easeOff(4, 0.95)).toBe(1)
    expect(easeOff(3, 0.95)).toBeGreaterThan(easeOff(1, 0.95))
    expect(easeOff(3, 0.95)).toBeGreaterThan(easeOff(3, 0.4))
    expect(easeOff(-1, 0.95)).toBeLessThan(0)
    expect(easeOff(-3, 0.95)).toBe(0) // three down: his own plan
    expect(easeOff(2, 1.1)).toBe(0) // overtime
  })
  it('never makes a safe club bolder in front, or a bold club safer behind', () => {
    const t = { ...DEFAULT_TACTICS, tempo: { pace: 0.1, passRisk: 0.1, shotEagerness: 0.1, defensivePinch: 0 } }
    const safe = planAt(t, { ...playbookFor(null, t), pinch: 0.05 }, 1)
    expect(safe.tactics.tempo).toEqual(t.tempo)
    expect(safe.playbook.pinch).toBe(0.05)
    const all = { ...DEFAULT_TACTICS, tempo: { pace: 1, passRisk: 1, shotEagerness: 1, defensivePinch: 1 } }
    const pb = { ...playbookFor(null, all), pinch: 1, forecheck: '2-1-2' as const }
    expect(planAt(all, pb, -0.5).playbook.pinch).toBe(1)
    const eased = planAt(all, pb, 1)
    expect(eased.playbook.pinch).toBeLessThan(0.2)
    expect(eased.playbook.forecheck).toBe('1-2-2')
    expect(planAt(all, pb, 0).tactics).toBe(all)
  })
  it('says which plan it is, and only when there is one', () => {
    expect(scorePlan(1, 0.5)).toBe('own')
    expect(scorePlan(3, 0.4)).toBe('easeOff')
    expect(scorePlan(2, 2 / 3)).toBe('protect')
    expect(scorePlan(-1, 0.8)).toBe('pushTie')
    expect(scorePlan(-2, 0.8)).toBe('push')
    expect(scorePlan(-3, 0.8)).toBe('own')
    expect(scorePlan(1, 1.05)).toBe('own')
  })
  it('tells the stream once per change, right after the score or the period that caused it', () => {
    const res = (id: PlayerId): Player => data.players.get(id)!
    const team = (i: number): Team => data.teams.get(data.league.teams[i]!)!
    let told = 0
    for (let g = 0; g < 3; g++) {
      const goals = { home: 0, away: 0 }, last: Record<string, string> = { home: 'own', away: 'own' }
      const home = new Set(team(g).roster)
      for (const e of agentSimGame(team(g), team(g + 9), res, { seed: 7700 + g }).stream) {
        if (e.type === 'goal') goals[home.has(e.scorer) ? 'home' : 'away']++
        if (e.type !== 'tacticChange' || e.what !== 'score') continue
        const side = e.side!, lead = goals[side] - goals[side === 'home' ? 'away' : 'home']
        expect(e.plan).toBe(scorePlan(lead, (e.period - 1 + e.t / 1200) / 3))
        expect(e.plan).not.toBe(last[side])
        last[side] = e.plan!
        told++
      }
    }
    expect(told).toBeGreaterThan(3)
  }, 300_000)
})
