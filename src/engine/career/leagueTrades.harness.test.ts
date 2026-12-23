/**
 * LEAGUE TRADES HARNESS: how many deals the other clubs make in a year, when, and of what kind, in either world.
 * Target 70 to 130 a year (docs/LIVING-WORLD-ECONOMY-AND-AI.md). Excluded from the normal suite (it sims seasons):
 *   LT_RUN=1 [LT_SEEDS=2029] [LT_SEASONS=2] [LT_MOD=<database.json>] [LT_OUT=<file>] node vitest.mjs run src/engine/career/leagueTrades.harness.test.ts
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data'
import { playerValue } from '@engine/league/trades'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

describe.runIf(process.env.LT_RUN === '1')('league trades', () => {
  it('counts them by time of year and shape', () => {
    const out: string[] = []
    for (const seed of (process.env.LT_SEEDS ?? '2029').split(',').map(Number)) {
      const d = process.env.LT_MOD
        ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.LT_MOD, 'utf8'))), { seed })
        : generateFictionalWorld({ seed })
      const c = new Career(d, seed, d.league.teams[(seed * 11) % d.league.teams.length]!)
      const i = c as unknown as {
        year: number; phase: string; deadlineDay: number
        executeAiAiDeal: (deal: { shape?: string; playerIds: unknown[] }, day: number, hint?: string) => void
      }
      const men = d.league.teams.flatMap((id) => d.teams.get(id)!.roster.map((x) => d.players.get(x)!))
      const vals = men.map((p) => playerValue(p)).sort((x, y) => y - x)
      out.push(`   opening night: ${men.length} men, ${men.filter((p) => p.contract.noTradeClause).length} no-trade clauses, value of the 10th/25th/50th percent man ${[0.1, 0.25, 0.5].map((q) => vals[Math.floor(q * vals.length)]!.toFixed(1)).join(' / ')}`)
      const real = i.executeAiAiDeal.bind(c)
      const n: Record<string, Record<string, number>> = {}
      i.executeAiAiDeal = (deal, day, hint) => {
        const y = (n[i.year] ??= { total: 0 })
        const when = hint === 'deadlineDay' ? 'deadlineDay' : i.phase !== 'regularSeason' ? `off:${i.phase}` : i.deadlineDay - day <= 14 ? 'last two weeks' : 'season'
        for (const k of ['total', when, `shape:${deal.shape ?? '?'}`]) y[k] = (y[k] ?? 0) + 1
        real(deal, day, hint)
      }
      // why in-season talks came to nothing
      const why = new Map<string, number>()
      c.marketDiagnostics = (r) => { if (r.startsWith('inSeason')) why.set(r, (why.get(r) ?? 0) + 1) }
      runAutopilot(c, { seasons: Number(process.env.LT_SEASONS ?? 2), source: 'vanilla' })
      for (const [y, v] of Object.entries(n)) out.push(`${process.env.LT_MOD ? 'import' : 'fictional'} ${seed} ${y}: ${JSON.stringify(v)}`)
      out.push(...[...why].sort((x, y) => y[1] - x[1]).slice(0, 22).map(([r, k]) => `   ${k} ${r}`))
    }
    if (process.env.LT_OUT) writeFileSync(process.env.LT_OUT, out.join('\n') + '\n')
    expect(out.length).toBeGreaterThan(0)
  }, 1_800_000)
})
