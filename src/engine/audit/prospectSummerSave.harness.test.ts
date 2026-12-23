/**
 * Writes a summer save for scripts/dev/prospect-summer-snap.mjs: a fictional
 * career on the day after the draft, GM of the club with the most kids choosing.
 *   PS_OUT=<userDataDir> npx --no-install vitest run src/engine/audit/prospectSummerSave.harness.test.ts
 */
import { it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from '@engine/career/career'

/* eslint-disable @typescript-eslint/no-explicit-any */
it.runIf(!!process.env['PS_OUT'])('writes the save', () => {
  const out = process.env['PS_OUT']!
  let best: { career: any; n: number } | null = null
  for (let i = 0; i < 8; i++) {
    const data: any = generateFictionalWorld({ seed: 2029 })
    const c: any = new Career(data, 2029, data.league.teams[i])
    c.startAtOffseason()
    const n = c.prospectSummer?.plans.length ?? 0
    if (!best || n > best.n) best = { career: c, n }
  }
  const c = best!.career
  for (const r of c.getProspectSystem().rows) {
    if (r.summer) process.stdout.write(`PS ${r.name} ${r.position} ${r.age} ${r.league} [${r.summer.trust}] ${r.summer.options.map((o: any) => `${o.lean ? '*' : ''}${o.stay ? 'stay ' : ''}${o.club} (${o.league}): ${o.note}`).join(' | ')}\n`)
  }
  process.stdout.write(`PS mail ${c.news.find((n: any) => n.action?.tab === 'system')?.body}\n`)
  mkdirSync(join(out, 'saves'), { recursive: true })
  writeFileSync(join(out, 'saves', 'prospect-summer.json'), JSON.stringify(c.exportSnapshot('prospect-summer', new Date(0).toISOString())))
  // What they did in the end.
  const plan = c.prospectSummer.plans[0]
  c.adviseProspect(plan.playerId, plan.offers[1].teamId)
  c.data.league.season.year += 1
  c.renewWorld()
  process.stdout.write(`PS end ${c.news.find((n: any) => /picked his club|play this season/.test(n.headline))?.body}\n`)
}, 300_000)
