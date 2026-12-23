/**
 * What the GM's room asks when deadline day opens, across seasons.
 *   DO_RUN=1 [DO_FROM=5137] [DO_N=6] npx --no-install vitest run src/engine/audit/deadlineOpen.harness.test.ts
 * 2026-12-23, seeds 5137 to 5154: 17 of 18 opened with a question before the standings spread changed, 16 of 18 after.
 */
import { it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'

it.runIf(process.env['DO_RUN'] === '1')('opening questions', () => {
  const from = Number(process.env['DO_FROM'] ?? 5137), n = Number(process.env['DO_N'] ?? 6)
  for (let s = from; s < from + n; s++) {
    const data = generateLeague({ seed: s })
    const c = new Career(data, s, data.league.teams[5]!)
    for (let g = 0; g < 400 && c.getDeadlineDay() === null; g++) if (!c.advanceDay()) break
    process.stdout.write(`DO ${s} opens ${c.getDeadlineDay()?.room?.question?.kind ?? 'none'}\n`)
  }
}, 900_000)
