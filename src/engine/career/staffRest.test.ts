/**
 * Career bug hunt, round 2: "the AGM rests the same player every couple of
 * weeks". The physio's rest call rode on a risk that was mostly structural
 * (proneness, age): rested, the man came back fresh, the model still read him
 * fragile, and the delegated default rested him again. A rest is now raised
 * only for the risk a rest can fix (fatigue on top of his rested baseline),
 * never for a man already resting, and not again within five weeks.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any

function setup(): { c: Any; pid: string } {
  const data = generateLeague({ seed: 909 })
  const career = new Career(data, 909, data.league.teams[3]!)
  const c = career as Any
  const pid = c.userTeam.roster.find((id: string) => c.data.players.get(id).position === 'C') as string
  const p = c.data.players.get(pid)
  p.injuryProneness = 99
  p.age = 36
  return { c, pid }
}

const riskFor = (c: Any, pid: string): boolean =>
  c.buildStaffFindings().some((f: Any) => f.kind === 'injuryRisk' && f.playerId === pid)

describe('the physio only asks for the rest a rest can fix', () => {
  it('a fresh but fragile man is not flagged for rest; the same man worn down is', () => {
    const { c, pid } = setup()
    c.data.players.get(pid).fatigue = 0
    expect(riskFor(c, pid)).toBe(false)
    c.data.players.get(pid).fatigue = 85
    expect(riskFor(c, pid)).toBe(true)
  })

  it('once rested, he is not pitched again for five weeks, even worn down', () => {
    const { c, pid } = setup()
    const p = c.data.players.get(pid)
    p.fatigue = 85
    c.staffMemory.decisions.push({
      year: c.year, day: c.currentDay, kind: 'injuryRisk', speaker: 'physio', action: 'rest', backed: true, delegated: true,
      playerId: pid, name: p.name, base: { gp: 0, pts: 0, goals: 0, saves: 0, sa: 0, ahlGp: 0, ahlPts: 0, teamW: 0, teamL: 0, teamO: 0 },
    })
    expect(riskFor(c, pid)).toBe(false)
    c.currentDay += 36
    expect(riskFor(c, pid)).toBe(true)
  })
})
