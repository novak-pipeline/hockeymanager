/**
 * A counter is a deal the club takes.
 *
 * The 2026-12-20 trading audit (docs/TRADING-AUDIT.md) put every near-miss a
 * club answered with "add X" back to the same club with X added: a yes 28% of
 * the time. The gap a club names is in its own currency (its lens, and a
 * quality ladder that counts a second piece for less than the first), so the
 * smallest asset worth the gap on the market fell short. Counters are now
 * searched with the club's real evaluation in the loop; these hold that a
 * counter, put back to the club, is accepted on any day's mood.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { pickValue, playerValue, rosterCapUsed } from '@engine/league/trades'
import type { DraftPick, Player, TeamId } from '@domain'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('trade counters are honest', () => {
  it('the addition a counter names is one the club then accepts, whatever its mood', () => {
    const data = generateLeague({ seed: 616 })
    // The club with the most cap room, so the GM's own cap never decides it.
    const room = (tid: TeamId): number => { const t = data.teams.get(tid)!; return t.finances.salaryCap - rosterCapUsed(t, data.players) }
    const mine = [...data.league.teams].sort((a, b) => room(b) - room(a))[0]!
    const career = new Career(data, 616, mine)
    const c = career as any
    const pv = (pk: DraftPick): number => pickValue(pk, { year: c.year })
    const myPicks: DraftPick[] = c.picks.filter((p: DraftPick) => p.ownerTeamId === c.userTeamId)
    let checked = 0
    let statedFellShort = 0
    for (const tid of data.league.teams) {
      if (tid === c.userTeamId) continue
      const partner = c.data.teams.get(tid)
      const targets: Player[] = partner.roster.map((id: any) => c.resolve(id))
        .filter((p: Player) => p.position !== 'G' && !p.contract.noTradeClause && playerValue(p) >= 4 && playerValue(p) <= 40).slice(0, 5)
      for (const target of targets) {
      // A pick worth about two thirds of him: short, but in range.
      const pick = [...myPicks].sort((a, b) => Math.abs(pv(a) - playerValue(target) * 0.66) - Math.abs(pv(b) - playerValue(target) * 0.66))[0]
      if (!pick) continue
      const give = { players: [] as Player[], picks: [pick] }
      const receive = { players: [target], picks: [] as DraftPick[] }
      const first = c.evaluateUserProposal(partner, give, receive, c.rngFor(1, 1), new Set(), new Set())
      if (first.verdict === 'accept' || first.counterAskValue <= 0) continue
      const add = c.selectCounterAssets(tid as TeamId, give, receive, first.counterAskValue)
      if (!add) continue
      checked++
      if (add.reduce((s: number, a: any) => s + a.value, 0) > first.counterAskValue * 1.05) statedFellShort++
      const give2 = {
        players: [...give.players, ...add.filter((a: any) => a.player).map((a: any) => a.player)],
        picks: [...give.picks, ...add.filter((a: any) => a.pick).map((a: any) => a.pick)],
      }
      // Several days' moods: the counter is priced at the firmest, so it clears them all.
      for (let k = 0; k < 6; k++) {
        const again = c.evaluateUserProposal(partner, give2, receive, c.rngFor(2, k), new Set(), new Set())
        expect(again.verdict, `${partner.abbreviation} turned down its own counter for ${target.name}`).toBe('accept')
      }
      }
    }
    console.log(`honest counters checked: ${checked}, stated gap short in ${statedFellShort}`)
    expect(checked).toBeGreaterThan(5)
    // And it is not a formality: the stated gap alone was short in most cases.
    expect(statedFellShort).toBeGreaterThan(0)
  }, 120_000)

  it('a near miss on value is answered with a counter; a rule refusal never is', () => {
    const data = generateLeague({ seed: 2031 })
    const room = (tid: TeamId): number => { const t = data.teams.get(tid)!; return t.finances.salaryCap - rosterCapUsed(t, data.players) }
    const mine = [...data.league.teams].sort((a, b) => room(b) - room(a))[0]!
    const career = new Career(data, 2031, mine)
    const c = career as any
    const pv = (pk: DraftPick): number => pickValue(pk, { year: c.year })
    const myPicks: DraftPick[] = c.picks.filter((p: DraftPick) => p.ownerTeamId === c.userTeamId)
    let softened = 0
    let ruleKept = 0
    for (const tid of data.league.teams) {
      if (tid === c.userTeamId) continue
      const partner = c.data.teams.get(tid)
      for (const target of partner.roster.map((id: any) => c.resolve(id)).filter((p: Player) => p.position !== 'G' && playerValue(p) >= 4).slice(0, 6) as Player[]) {
        for (const share of [0.7, 0.9]) {
          const pick = [...myPicks].sort((a, b) => Math.abs(pv(a) - playerValue(target) * share) - Math.abs(pv(b) - playerValue(target) * share))[0]
          if (!pick) continue
          const give = { players: [] as Player[], picks: [pick] }
          const receive = { players: [target], picks: [] as DraftPick[] }
          const ev = c.evaluateUserProposal(partner, give, receive, c.rngFor(3, 1), new Set(), new Set())
          const live = c.nearMissCounter(tid, give, receive, playerValue(target), ev)
          if (ev.verdict === 'reject' && live.verdict === 'counter') {
            softened++
            expect(['value', 'class']).toContain(ev.code)
            const add = c.selectCounterAssets(tid, give, receive, ev.counterAskValue)
            expect(add).not.toBeNull()
            const cost = add.reduce((s: number, a: any) => s + a.value, 0)
            expect(cost).toBeLessThanOrEqual(Math.max(6, playerValue(target) * 0.6) + 1e-9)
          }
          if (ev.verdict === 'reject' && ev.code !== 'value' && ev.code !== 'class') {
            ruleKept++
            expect(live.verdict).toBe('reject')
          }
        }
      }
    }
    console.log(`near misses softened: ${softened}; rule refusals kept: ${ruleKept}`)
    expect(softened).toBeGreaterThan(0)
  }, 120_000)
})
