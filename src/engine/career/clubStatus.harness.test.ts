/**
 * Club status distribution over a long autopilot campaign: after 10+ simulated
 * seasons a typical club should carry about 1-3 legends, 2-5 icons and a
 * handful of fan favourites (story/clubStatus.ts thresholds). Sims minutes, so
 * it self-skips; run it with
 *   CS_RUN=1 CS_SEASONS=12 npx vitest run src/engine/career/clubStatus.harness.test.ts --no-file-parallelism
 * (vanilla league: the fresh-history case, every standing earned in-sim).
 */
import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const SEASONS = Number(process.env.CS_SEASONS ?? 12)
const SEED = Number(process.env.CS_SEED ?? 2029)

describe.skipIf(!process.env.CS_RUN)('club status — multi-season distribution', () => {
  it(`lands in the target ranges after ${SEASONS} seasons`, () => {
    const data = generateLeague({ seed: SEED })
    const career = new Career(data, SEED, data.league.teams[3]!)
    const trace = runAutopilot(career, { seasons: SEASONS, source: 'vanilla' })
    expect(trace.meta.seasonsPlayed).toBe(SEASONS)
    const census = career.clubStatusCensus()
    const med = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!
    const legends = med(census.map((c) => c.legend))
    const icons = med(census.map((c) => c.icon))
    const ffs = med(census.map((c) => c.fanFavourite))
    const report = [
      `club status after ${SEASONS} seasons (seed ${SEED}): median legends ${legends}, icons ${icons}, fan favourites ${ffs}`,
      ...census.map((c) => `  ${c.abbr}: L${c.legend} I${c.icon} FF${c.fanFavourite} #${c.numbersRetired}  ${c.names.join('; ')}`),
    ].join('\n')
    process.stdout.write(report + '\n')
    if (process.env.CS_OUT) writeFileSync(process.env.CS_OUT, report)
    expect(legends).toBeGreaterThanOrEqual(1)
    expect(legends).toBeLessThanOrEqual(3)
    expect(icons).toBeGreaterThanOrEqual(2)
    expect(icons).toBeLessThanOrEqual(5)
    expect(ffs).toBeGreaterThanOrEqual(2)
    expect(ffs).toBeLessThanOrEqual(6)
    // Nobody is buried under legends: no club past twice the band.
    expect(Math.max(...census.map((c) => c.legend))).toBeLessThanOrEqual(6)
  }, 1_800_000)
})
