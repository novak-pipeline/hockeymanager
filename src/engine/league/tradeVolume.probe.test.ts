/**
 * DEV PROBE: league-wide AI-AI trade volume over one regular season.
 *
 *   TRADE_VOLUME=1 [TV_DB=<mods/nhl-ehm/database.json>] [TV_OUT=<file>] \
 *     npx vitest run src/engine/league/tradeVolume.probe.test.ts
 *
 * Counts completed AI-AI deals (the career's `executeAiAiDeal`) through one
 * regular season on the vanilla league and, when a mod DB is given, a fresh
 * real-roster league. Real NHL reference: roughly 40-60 trades a season across
 * 32 clubs, about a third of them in deadline week.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { loadModDatabase, validateModDatabase } from '@data'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'

function season(label: string, c: Career): string {
  const anyC = c as unknown as { executeAiAiDeal: (...a: unknown[]) => unknown; deadlineDay: number; currentDay: number }
  const orig = anyC.executeAiAiDeal.bind(c)
  let total = 0
  let deadlineWeek = 0
  anyC.executeAiAiDeal = (...a: unknown[]) => {
    total++
    const d = a[1] as number
    if (anyC.deadlineDay - d <= 7) deadlineWeek++
    return orig(...a)
  }
  const why = new Map<string, number>()
  ;(c as unknown as { marketDiagnostics: ((r: string) => void) | null }).marketDiagnostics = (r) => why.set(r, (why.get(r) ?? 0) + 1)
  let guard = 0
  while (c.getDashboard().phase === 'regularSeason' && guard++ < 400) c.step()
  const top = [...why.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([r, n]) => `    ${n} × ${r}`)
  return `${label}: ${total} AI-AI trades in the regular season (${deadlineWeek} in deadline week)\n${process.env.TV_WHY ? top.join('\n') : ''}`
}

it.skipIf(!process.env.TRADE_VOLUME)('AI-AI trade volume', () => {
  const out: string[] = []
  for (const seed of [616, 2029]) {
    const v = generateLeague({ seed })
    out.push(season(`vanilla seed ${seed} (${v.league.teams.length} clubs)`, new Career(v, seed, v.league.teams[0]!)))
  }
  const db = process.env.TV_DB
  if (db && existsSync(db)) {
    const data = loadModDatabase(validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))), { seed: 2029 })
    out.push(season(`mod-fresh seed 2029 (${data.league.teams.length} clubs)`, new Career(data, 2029, data.league.teams[0]!)))
  }
  console.log(out.join('\n'))
  if (process.env.TV_OUT) writeFileSync(process.env.TV_OUT, out.join('\n'))
}, 1_800_000)
