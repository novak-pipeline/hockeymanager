import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId, Team } from '@domain'
import { Rng } from '@engine/shared/rng'
import { agentSimGame } from '@engine/agent/agentSim'
import { quickSimGame } from '@engine/quick/quickSim'
import { coachSetLineup, repairLines } from './lineup'
import { misshapen, reshapeUnits } from './specialUnits'

const data = generateLeague({ seed: 12 })
const P = (id: PlayerId): Player => data.players.get(id)!
const clubs = data.league.teams.map((t) => data.teams.get(t)!)
const coached = (t: Team, i: number): Team => ({ ...t, lines: coachSetLineup({ roster: t.roster.map(P), coach: { id: 'hc', name: 'Coach', role: 'headCoach', rating: 75, judgment: 80 }, rng: new Rng(i + 1) }).lines })
const dmen = (u: PlayerId[]): number => u.filter((id) => P(id).position === 'D').length

describe('special-teams units by position', () => {
  it('a coach sends a centre and one or two defencemen on the power play, two and two on the kill, from the men dressed', () => {
    clubs.forEach((club, i) => {
      const { lines } = coached(club, i)
      const dressed = new Set([...lines.forwards.flat(), ...lines.defensePairs.flat()])
      expect(lines.powerPlayUnits).toHaveLength(2)
      expect(lines.penaltyKillUnits).toHaveLength(2)
      for (const u of lines.powerPlayUnits) {
        expect(new Set(u).size).toBe(5)
        expect([1, 2]).toContain(dmen(u))
        expect(P(u[1]!).position).toBe('C')
      }
      for (const u of lines.penaltyKillUnits) {
        expect(new Set(u).size).toBe(4)
        expect(dmen(u)).toBe(2)
        expect(P(u[0]!).position).toBe('C')
        expect([dmen(u.slice(0, 2)), dmen(u.slice(2))]).toEqual([0, 2])
      }
      for (const id of [...lines.powerPlayUnits, ...lines.penaltyKillUnits].flat()) expect(dressed.has(id)).toBe(true)
    })
  })

  it('a hurt man is replaced like for like and the rest of the GM\'s unit stays', () => {
    const club = structuredClone(coached(clubs[0]!, 0))
    const players = new Map([...data.players].map(([k, v]) => [k, structuredClone(v)]))
    // (the GM's own: three defencemen, on purpose)
    const D = club.lines.defensePairs.flat()
    const u = club.lines.powerPlayUnits[0]!
    const mine = [...u.filter((id) => P(id).position !== 'D').slice(0, 2), ...D.slice(0, 3)]
    club.lines.powerPlayUnits[0] = mine.slice()
    repairLines(club, players)
    expect(club.lines.powerPlayUnits[0]).toEqual(mine)
    players.get(mine[1]!)!.injuryStatus = { kind: 'illness', gamesRemaining: 3, description: 'flu' }
    repairLines(club, players)
    const now = club.lines.powerPlayUnits[0]!
    expect(now.filter((id) => mine.includes(id))).toHaveLength(4)
    expect(P(now[1]!).position).not.toBe('D')
  })

  it('an old save\'s unit of defencemen is built again, a sound one is left', () => {
    const { lines } = coached(clubs[1]!, 1)
    const good = lines.powerPlayUnits[0]!.slice()
    lines.powerPlayUnits[1] = [...lines.defensePairs.flat().slice(2, 6), lines.forwards[2]![0]]
    lines.penaltyKillUnits[0] = lines.defensePairs.flat().slice(0, 4)
    const men = [...lines.forwards.flat(), ...lines.defensePairs.flat()].map(P)
    expect(reshapeUnits(lines, men, data.players)).toBe(true)
    expect(lines.powerPlayUnits[0]).toEqual(good)
    expect(misshapen('pp', lines.powerPlayUnits[1]!.map(P))).toBe(false)
    expect(misshapen('pk', lines.penaltyKillUnits[0]!.map(P))).toBe(false)
    expect(reshapeUnits(lines, men, data.players)).toBe(false)
  })

  it('no defenceman takes a draw, in either engine, whatever the unit', () => {
    let draws = 0
    for (let s = 1; s <= 4; s++) {
      // (units as the old saves had them: one forward, on the wing)
      const bad = (t: Team): Team => { const c = structuredClone(t); const w = c.lines.forwards[0]![0]; c.lines.powerPlayUnits = [0, 1].map(() => [...c.lines.defensePairs.flat().slice(0, 4), w]); return c }
      const [h, a] = [bad(clubs[s]!), bad(clubs[s + 9]!)]
      for (const g of [agentSimGame(h, a, P, { seed: s }), quickSimGame(h, a, P, { seed: s })]) {
        for (const e of g.stream) if (e.type === 'faceoff') {
          draws++
          for (const id of [e.winner, e.loser]) if (id) expect(P(id).position).not.toBe('D')
        }
      }
    }
    expect(draws).toBeGreaterThan(200)
  }, 240000)
})
