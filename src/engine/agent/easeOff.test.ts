import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { playbookFor } from '@engine/league/coachProfile'
import { easeOff, planAt } from './carrierTilt'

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
})
