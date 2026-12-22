/**
 * Team cohesion over an autopilot season: what the Dynamics screen's cohesion bar
 * reads for the GM's club and every AI club, sampled through the year. A normal
 * club should sit mid-range once the season is under way, and the number should
 * move with real things (games together, winning, a settled lineup, turnover).
 * Sims a season, so it self-skips; run it with
 *   COH_RUN=1 npx vitest run src/engine/career/cohesion.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const SEED = Number(process.env.COH_SEED ?? 2029)
const SEASONS = Number(process.env.COH_SEASONS ?? 1)

describe.skipIf(!process.env.COH_RUN)('team cohesion — season distribution', () => {
  it('a normal club sits mid-range and the number moves', () => {
    const data = generateLeague({ seed: SEED })
    const career = new Career(data, SEED, data.league.teams[3]!)
    const user = career.userTeamId as unknown as string
    // samples[checkpoint] = cohesion per club
    const rows: Array<{ year: number; day: number; phase: string; user: number; userLabel: string; ai: number[]; labels: Record<string, number> }> = []
    let lastDay = -99
    runAutopilot(career, {
      seasons: SEASONS,
      source: 'vanilla',
      onStep: (c) => {
        const day = (c as unknown as { currentDay: number }).currentDay
        if (c.seasonPhase !== 'regularSeason' && c.seasonPhase !== 'playoffs') return
        if (day - lastDay < 14 && day >= lastDay) return
        lastDay = day
        const ai: number[] = []
        const labels: Record<string, number> = {}
        let u = 0
        let uLabel = ''
        for (const tid of c.data.league.teams) {
          const d = c.getTeamDynamics(tid as unknown as string)
          labels[d.cohesion.label] = (labels[d.cohesion.label] ?? 0) + 1
          if ((tid as unknown as string) === user) { u = d.cohesion.value; uLabel = d.cohesion.label } else ai.push(d.cohesion.value)
        }
        rows.push({ year: c.year, day, phase: c.seasonPhase, user: u, userLabel: uLabel, ai, labels })
      },
    })
    const q = (xs: number[], p: number): number => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))]!
    const lines = rows.map((r) =>
      `${r.year} d${String(r.day).padStart(3)} ${r.phase.padEnd(13)} user ${String(r.user).padStart(3)} (${r.userLabel.padEnd(9)}) ` +
      `AI p10 ${q(r.ai, 0.1)} p50 ${q(r.ai, 0.5)} p90 ${q(r.ai, 0.9)} | ${Object.entries(r.labels).map(([k, v]) => `${k}:${v}`).join(' ')}`)
    const late = rows.filter((r) => r.phase === 'regularSeason').slice(-Math.max(1, Math.floor(rows.length / 2)))
    const lateAll = late.flatMap((r) => [...r.ai, r.user])
    const report = [`cohesion seed ${SEED}`, ...lines,
      `second-half regular season, all clubs: p10 ${q(lateAll, 0.1)} p50 ${q(lateAll, 0.5)} p90 ${q(lateAll, 0.9)}`].join('\n')
    process.stdout.write(report + '\n')
    if (process.env.COH_OUT) writeFileSync(process.env.COH_OUT, report)
    expect(rows.length).toBeGreaterThan(3)
  }, 1_800_000)
})
