/**
 * Career bug hunt, round 2: "the AGM rests the same player every couple of
 * weeks". The physio's rest call rode on a risk that was mostly structural
 * (proneness, age): rested, the man came back fresh, the model still read him
 * fragile, and the delegated default rested him again. A rest is now raised
 * only for legs a rest can fix, never for a man already resting, and not again
 * within five weeks. (The regular meeting's rest question, staffRoom.ts.)
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any

function setup(): { c: Any; pid: string } {
  const data = generateLeague({ seed: 909 })
  const career = new Career(data, 909, data.league.teams[3]!)
  const c = career as Any
  // Two weeks in, or the room has nothing to go on yet.
  c.standings.get(c.userTeamId).gamesPlayed = 20
  const pid = c.userTeam.lines.forwards.flat().find((id: string) => c.data.players.get(id).position === 'C') as string
  const p = c.data.players.get(pid)
  p.injuryProneness = 99
  p.age = 36
  for (const id of c.userTeam.roster) c.data.players.get(id).fatigue = 0
  return { c, pid }
}

const restFor = (c: Any, pid: string): boolean =>
  c.staffQuestionPool().some((q: Any) => q.facts.kind === 'rest' && q.facts.a.id === pid)

describe('the physio only asks for the rest a rest can fix', () => {
  it('a fresh but fragile man is not flagged for rest; the same man worn down is, until he is resting', () => {
    const { c, pid } = setup()
    expect(restFor(c, pid)).toBe(false)
    c.data.players.get(pid).fatigue = 85
    expect(restFor(c, pid)).toBe(true)
    c.data.players.get(pid).resting = true
    expect(restFor(c, pid)).toBe(false)
  })

  it('once asked, he is not pitched again for five weeks, even worn down', () => {
    const { c, pid } = setup()
    c.data.players.get(pid).fatigue = 85
    c.staffCalls.push({ kind: 'rest', aId: pid, year: c.year, day: c.currentDay, status: 'settled', takes: [] })
    expect(restFor(c, pid)).toBe(false)
    c.currentDay += 36
    expect(restFor(c, pid)).toBe(true)
  })
})
