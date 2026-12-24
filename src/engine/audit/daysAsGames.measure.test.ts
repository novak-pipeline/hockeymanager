/**
 * What the injury clock does to everything that reads it (WORK-QUEUE 4d, 2026-12-23). The clock counts league days; a
 * club plays about every other day. One fictional season per run: the layoffs that leave rust, the trades the league
 * makes, how much an injury takes off a trade price, the needs clubs read off their charts and the outlooks of hurt
 * young players. Run it on two revisions and compare.
 *
 *   DG_RUN=1 [DG_SEED=7] [DG_OUT=<file>] vitest run src/engine/audit/daysAsGames.measure.test.ts
 */
import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { Career } from '../career/career'
import { lensNeeds, playerValue } from '../league/trades'

describe.skipIf(!process.env.DG_RUN)('days read as games', () => {
  it('plays a regular season', () => {
    const seed = Number(process.env.DG_SEED ?? 7)
    const data = generateLeague({ seed })
    const career = new Career(data, seed, data.league.teams[3]!)
    const self = career as unknown as {
      developmentOutlooks(ids: PlayerId[]): Map<string, { kind: string; reason?: string }>
      transactionLedger: unknown
    }
    const nhl = (): Player[] => data.league.teams.flatMap((t) => data.teams.get(t)!.roster.map((id) => data.players.get(id)!)).filter(Boolean)
    const before = new Map<string, boolean>()
    const rust: number[] = []
    const kept: number[] = []
    const out: number[] = []
    const needs: number[] = []
    const kinds: Record<string, number> = {}
    let healed = 0
    for (let i = 0; i < 260 && career.seasonPhase === 'regularSeason'; i++) {
      career.step()
      for (const p of nhl()) {
        const hurt = p.injuryStatus !== null
        if (before.get(p.id as string) && !hurt) { healed++; if (p.rustGames) rust.push(p.rustGames) }
        before.set(p.id as string, hurt)
      }
      if (i % 15 !== 14) continue
      const men = nhl()
      for (const p of men) { const fit = playerValue({ ...p, injuryStatus: null }); if (p.injuryStatus && fit >= 5) kept.push(playerValue(p) / fit) }
      out.push(men.filter((p) => p.injuryStatus).length)
      needs.push(data.league.teams.reduce((s, t) => s + lensNeeds(data.teams.get(t)!, data.players, { posture: 'retool', capSpace: 5e6, deadlineProximity: 0 } as Parameters<typeof lensNeeds>[2]).length, 0))
      const kids = [...data.players.values()].filter((p) => p.injuryStatus && p.age <= 22)
      for (const o of self.developmentOutlooks(kids.map((p) => p.id)).values()) { const k = `${o.kind}/${o.reason ?? '-'}`; kinds[k] = (kinds[k] ?? 0) + 1 }
    }
    const mean = (xs: number[]): string => (xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length)).toFixed(3)
    const deals = JSON.stringify(self.transactionLedger).split('"trade"').length - 1
    const late = nhl().map((p) => p.injuryStatus).filter((x) => x !== null).map((x) => x!.totalGames ?? x!.gamesRemaining)
    const L = [
      `seed ${seed}`, `healed ${healed}, with rust ${rust.length}, mean rust games ${mean(rust)}`, `trades on the ledger ${deals}`,
      `trade value kept while hurt ${mean(kept)} (${kept.length} readings)`, `hurt at a reading ${mean(out)}`, `needs stated across the league ${mean(needs)}`,
      `outlooks of hurt players 22 and under ${JSON.stringify(Object.fromEntries(Object.entries(kinds).sort()))}`,
      `hurt at the end ${late.length}: clocks ${late.sort((a, b) => b - a).join(' ')}`,
    ].join('\n')
    if (process.env.DG_OUT) writeFileSync(process.env.DG_OUT, L + '\n')
    expect(healed).toBeGreaterThan(50)
  }, 3_600_000)
})
