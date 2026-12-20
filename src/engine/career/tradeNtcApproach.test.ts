/**
 * Asking the other club to take a no-trade man's case to his agent. The
 * trading audit (2026-12-20) found every no-trade target a flat non-starter,
 * 31 of 31, with no way to ask. Now the player decides from real state, a yes
 * clears his clause for a deal with us (and only us), and asking again the
 * same day does not reroll the answer.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { playerValue } from '@engine/league/trades'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
/** A career at the club in the given posture (the first one found). */
function careerAt(seed: number, posture: 'contend' | 'rebuild'): Career {
  const probe = new Career(generateLeague({ seed }), seed, generateLeague({ seed }).league.teams[0]!) as any
  const tid = probe.data.league.teams.find((t: any) => probe.clubPostureFor(t).posture === posture)
  const data = generateLeague({ seed })
  return new Career(data, seed, tid)
}

describe('asking a no-trade player to waive for us', () => {
  it('the player decides from real state, and a yes clears the clause for our deal only', () => {
    const career = careerAt(2033, 'contend')
    const c = career as any
    const data = c.data
    // Give a clause to the two best men on every other club.
    const targets: Array<{ p: Player; tid: string }> = []
    for (const tid of data.league.teams) {
      if (tid === c.userTeamId) continue
      const team = c.data.teams.get(tid)
      const best = (team.roster as string[]).map((id) => c.resolve(id)).sort((a: Player, b: Player) => playerValue(b) - playerValue(a)).slice(0, 2)
      for (const p of best) { p.contract.noTradeClause = true; p.contract.clause = 'full'; targets.push({ p, tid: tid as string }) }
    }
    const mine = (c.userTeam.roster as string[]).map((id) => c.resolve(id)).filter((p: Player) => !p.contract.noTradeClause)
    let yes = 0
    let no = 0
    for (const { p, tid } of targets) {
      const before = c.firmEvaluation(tid, { players: [mine[0]], picks: [] }, { players: [p], picks: [] })
      expect(before.code).toBe('noTrade')
      const r = career.askClubApproachNtc(p.id as string)
      expect(r.ok).toBe(true)
      expect(r.message).not.toMatch(/%/)
      // Asking again the same day: the same answer.
      expect(career.askClubApproachNtc(p.id as string).verdict).toBe(r.verdict)
      const after = c.firmEvaluation(tid, { players: [mine[0]], picks: [] }, { players: [p], picks: [] })
      if (r.verdict === 'granted') {
        yes++
        expect(after.code).not.toBe('noTrade')
        // Still protected against every other club.
        const other = data.league.teams.find((t: any) => t !== c.userTeamId && t !== tid)!
        expect(c.playerWaivesTo(p, other)).toBe(false)
        // And the desk lets us pick him.
        const row = career.getTrades().partners.find((x: any) => x.teamId === tid)!.players.find((x: any) => x.playerId === p.id)
        expect(row?.noTradeClause).toBe(false)
      } else {
        no++
        expect(after.code).toBe('noTrade')
      }
    }
    // Both answers happen: a believable mix, not a switch.
    expect(yes).toBeGreaterThan(0)
    expect(no).toBeGreaterThan(0)
  }, 120_000)

  it('real state moves the answer: a contender hears yes more than a rebuilder, an unhappy man more than a happy one', () => {
    const count = (posture: 'contend' | 'rebuild', morale: number): number => {
      const career = careerAt(2034, posture)
      const c = career as any
      let n = 0
      for (const tid of c.data.league.teams) {
        if (tid === c.userTeamId) continue
        for (const id of (c.data.teams.get(tid).roster as string[]).slice(0, 6)) {
          const p = c.resolve(id)
          p.contract.noTradeClause = true
          p.contract.clause = 'full'
          p.morale = morale
          if (career.askClubApproachNtc(p.id).verdict === 'granted') n++
        }
      }
      return n
    }
    expect(count('contend', 55)).toBeGreaterThan(count('rebuild', 55))
    expect(count('contend', 20)).toBeGreaterThan(count('contend', 85))
  }, 240_000)
})
