/**
 * Salary kept in trades, measured: what every rival says to each of the GM's
 * men for a second and for a fourth, with none, a quarter and half of his cap
 * hit kept, at his real contract and at one and a half times it.
 *
 *   RT_RUN=1 [RT_SEED=4471] npx --no-install vitest run src/engine/audit/retention.harness.test.ts
 */
import { it } from 'vitest'
import { Career } from '@engine/career/career'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { contractBurden, netHit, playerValue } from '@engine/league/trades'
import { ratedOverall } from '@engine/ratings/composites'

/* eslint-disable @typescript-eslint/no-explicit-any */
it.runIf(process.env['RT_RUN'] === '1')('what kept salary buys', () => {
  const seed = Number(process.env['RT_SEED'] ?? 4471)
  const data: any = generateFictionalWorld({ seed })
  const c: any = new Career(data, seed, data.league.teams[0])
  const clubs = data.league.teams.filter((t: any) => t !== c.userTeamId)
  const men = c.userTeam.roster.map((id: any) => c.data.players.get(id))
    .filter((p: any) => p.contract.yearsRemaining >= 1 && p.position !== 'G')
    .sort((a: any, b: any) => playerValue(b) - playerValue(a))
  for (const p of men.slice(0, 16)) {
    const was = { ...p.contract }
    p.contract.noTradeClause = false
    for (const mult of [1, 1.5]) {
      p.contract.salary = was.salary * mult
      p.contract.yearsRemaining = Math.max(3, was.yearsRemaining)
      const tally: Record<string, number> = {}
      let asked = 0
      for (const t of clubs) {
        for (const round of [2, 4]) {
          const pick = c.picks.find((k: any) => k.ownerTeamId === t && k.round === round)
          if (!pick) continue
          const receive = { players: [], picks: [pick] }
          const say = (share: number): any => c.firmEvaluation(t, {
            players: [p], picks: [], ...(share ? { retainedAmounts: new Map([[p.id, netHit(p) * share]]) } : {}),
          }, receive)
          const row = [0, 0.25, 0.5].map((s) => { const e = say(s); return e.verdict === 'accept' ? 'Y' : e.code }).join('/')
          tally[`${round}:${row}`] = (tally[`${round}:${row}`] ?? 0) + 1
          if (c.keptAsk(t, { players: [p], picks: [] }, receive, say(0))) asked++
        }
      }
      process.stdout.write(`RT ${p.name} ${p.age} v${playerValue(p).toFixed(1)} $${(p.contract.salary / 1e6).toFixed(1)}x${p.contract.yearsRemaining} burden ${contractBurden(p).toFixed(1)}->${contractBurden(p, ratedOverall(p), netHit(p) / 2).toFixed(1)} asked ${asked} ${JSON.stringify(tally)}\n`)
    }
    Object.assign(p.contract, was)
  }
}, 300_000)
