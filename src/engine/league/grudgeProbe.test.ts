/**
 * Consequences probe: does a burned GM really get harder to deal with?
 * Builds many one-for-one offers across the league, asks each partner with no
 * grudge, a two-fleecing grudge and a three-fleecing grudge, and counts the
 * yeses. Same seeds, same packages — only the grudge differs.
 * Writes the rates to GRUDGE_OUT when set (docs/CONSEQUENCES.md).
 */
import { expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'
import { evaluateProposal, playerValue } from './trades'
import { Rng } from '@engine/shared/rng'
import { grudgePremium } from '@engine/career/consequences'

it('a grudge makes the same offers land less often', () => {
  const gen = generateLeague({ seed: 404 })
  const c = new Career(gen, 404, gen.league.teams[0]!)
  const data = (c as unknown as { data: typeof gen }).data
  const user = data.teams.get(gen.league.teams[0]!)!
  const mine = user.roster.map((id) => data.players.get(id)!).filter((p) => !p.contract.noTradeClause)
  const counts = { 0: 0, 2: 0, 3: 0 } as Record<number, number>
  let asked = 0
  for (const tid of data.league.teams.slice(1)) {
    const partner = data.teams.get(tid)!
    const theirs = partner.roster.map((id) => data.players.get(id)!).filter((p) => !p.contract.noTradeClause)
    for (const want of theirs.slice(0, 10)) {
      // The cheapest man of ours who is worth at least as much on the market.
      const give = mine.filter((p) => playerValue(p) >= playerValue(want)).sort((a, b) => playerValue(a) - playerValue(b))[0]
      if (!give) continue
      asked++
      for (const n of [0, 2, 3]) {
        const ev = evaluateProposal({
          give: { players: [give], picks: [] }, receive: { players: [want], picks: [] },
          partnerTeam: partner, partnerPlayers: data.players, rng: new Rng(asked * 7 + 1), year: c.year,
          relationship: 50, grudge: grudgePremium(n),
        })
        if (ev.verdict === 'accept') counts[n]!++
      }
    }
  }
  const rate = (n: number): number => Math.round((counts[n]! / Math.max(1, asked)) * 1000) / 10
  if (process.env.GRUDGE_OUT) writeFileSync(process.env.GRUDGE_OUT, JSON.stringify({ asked, accept: { none: rate(0), twoFleeces: rate(2), threeFleeces: rate(3) } }))
  expect(asked).toBeGreaterThan(20)
  expect(counts[2]!).toBeLessThanOrEqual(counts[0]!)
  expect(counts[3]!).toBeLessThanOrEqual(counts[2]!)
}, 120_000)
