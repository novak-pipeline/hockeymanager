/**
 * What a simmed day costs, in process CPU time so a busy PC does not blur it.
 *   DC_RUN=1 [DC_SEED=1] npx --no-install vitest run src/engine/audit/dayCost.harness.test.ts
 */
import { it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'

it.runIf(process.env['DC_RUN'] === '1')('cost of a day', () => {
  const seed = Number(process.env['DC_SEED'] ?? 1)
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[7]!)
  let t = process.cpuUsage()
  for (let d = 1; d <= 90; d++) {
    c.advanceDay()
    if (d % 30 === 0) {
      const u = process.cpuUsage(t)
      process.stdout.write(`DC seed ${seed} days ${d - 29}-${d}: ${((u.user + u.system) / 30_000).toFixed(0)} ms a day\n`)
      t = process.cpuUsage()
    }
  }
}, 600_000)
