/** The assistant's swaps are real ones, the right way round, and stop when nothing is left; chemistry acts where its reason says. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId, Team } from '@domain'
import { lineSynergy, pairSynergy } from './archetypes'
import { assistantCalls, type AssistantCall } from './assistantCalls'
import { deploymentValue } from './deploymentValue'
import { chemistryGoals, unitEffect } from './unitChemistry'

const data = generateLeague({ seed: 11 })
const get = (id: PlayerId): Player => data.players.get(id)!
const clubs = data.league.teams.map((id) => data.teams.get(id)!)
const apply = (team: Team, c: AssistantCall): Team => {
  const lines = structuredClone(team.lines), key = ({ forwards: 'forwards', defense: 'defensePairs', pp: 'powerPlayUnits', pk: 'penaltyKillUnits' } as const)[c.section as 'forwards']
  if (c.section === 'goalies') { lines.goalies = [lines.goalies[1]!, lines.goalies[0]!, ...lines.goalies.slice(2)] as typeof lines.goalies; return { ...team, lines } }
  const rows = lines[key] as PlayerId[][]
  expect(rows[c.line]![c.slot]).toBe(c.outId)
  rows.forEach((r) => r.forEach((id, i) => { if (id === c.inId) r[i] = c.outId as PlayerId }))
  rows[c.line]![c.slot] = c.inId as PlayerId
  return { ...team, lines }
}

describe("the assistant's swaps", () => {
  it('sends the best men up when the top line and the fourth change places', () => {
    const t = clubs[0]!, f = t.lines.forwards
    const upside = { ...t, lines: { ...t.lines, forwards: [f[3]!, f[1]!, f[2]!, f[0]!] as typeof f } }
    const calls = assistantCalls(upside, get)
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.length).toBeLessThanOrEqual(3)
    let now: Team = upside
    for (const c of calls) now = apply(now, c)
    expect(deploymentValue(now, get).pointsLost).toBeLessThan(deploymentValue(upside, get).pointsLost)
  })
  it('names each man once and has nothing left to say once he has been heard', () => {
    for (const t of clubs.slice(0, 8)) {
      let now = t, rounds = 0
      for (let calls = assistantCalls(now, get); calls.length; calls = assistantCalls(now, get)) {
        const men = calls.flatMap((c) => [c.inId, c.outId])
        expect(new Set(men).size).toBe(men.length)
        for (const c of calls) if (!c.scratch) now = apply(now, c)
        if (calls.some((c) => c.scratch) || ++rounds > 12) break
      }
      expect(rounds).toBeLessThan(12)
    }
  })
  it('never dresses a hurt man', () => {
    const t = clubs[1]!, hurt = new Set(t.roster.map(String))
    const all = (id: PlayerId): Player => (hurt.has(id) ? { ...get(id), injuryStatus: { type: 'knee', gamesRemaining: 9 } as never } : get(id))
    expect(assistantCalls(t, all)).toEqual([])
  })
})

describe('chemistry where its reason is felt', () => {
  it('is as big on the whole as it was, over the league', () => {
    let was = 0, attack = 0, back = 0, n = 0
    for (const t of clubs) {
      const units = [...t.lines.forwards.map((l) => lineSynergy(l.map(get))), ...t.lines.defensePairs.map((l) => pairSynergy(l.map(get)))]
      for (const u of units) { const e = unitEffect(u, 1); was += u.multiplier; attack += e.attack; back += e.back; n++; expect(Math.abs(e.attack - 1)).toBeLessThanOrEqual(0.0901) }
    }
    expect(Math.abs((attack + back) / 2 / n - was / n)).toBeLessThan(0.004)
  })
  it('takes goals from a line that cannot finish, and gives up more behind a pair that both jump', () => {
    const base = { score: 38, multiplier: 0.988, notes: [''], why: { key: 'noScorer', delta: -12 } }
    const dry = unitEffect({ ...base, reasons: [{ key: 'noScorer', delta: -12 }] }, 1)
    expect(dry.attack).toBeLessThan(dry.back)
    const wild = unitEffect({ ...base, reasons: [{ key: 'bothJump', delta: -12 }] }, 1)
    expect(wild.back).toBeLessThan(wild.attack)
    expect(chemistryGoals('F', 0, dry)).toBeLessThan(0)
    expect(unitEffect({ ...base, score: 50, multiplier: 1, reasons: [{ key: 'balanced', delta: 0 }] }, 1).on('scoring')).toBe(1)
  })
})
