/**
 * AI TRADE VOLUME — what the league market does in a season, by kind and by
 * month. Plays the autopilot on the imported 32-club league (the vanilla league
 * when the mod database is absent) and books every AI-to-AI trade as it
 * closes, with the calendar month and the deal's shape, plus why each market
 * attempt that came back empty did so.
 *
 * Excluded from the normal suite (it sims minutes). Run on demand:
 *   TV_RUN=1 AP_SEASONS=2 AP_SEED=2029 TV_OUT=<file.json> \
 *     npx vitest run src/engine/career/autopilot/tradeVolume.harness.test.ts --no-file-parallelism
 *
 * The file works unchanged on older commits (it reads only the telemetry hook
 * and the market's diagnostics hook), so two checkouts can be compared.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import { Career } from '../career'
import { runAutopilot } from './autopilot'

const SEED = Number(process.env.AP_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 2)
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
const OUT = process.env.TV_OUT ?? join(process.cwd(), 'docs', 'autopilot', 'trade-volume.json')

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    return { data: loadModDatabase(db, { seed: SEED }), source: 'imported 32-club league' }
  }
  return { data: generateFictionalWorld({ seed: SEED }), source: 'vanilla generated league' }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!process.env.TV_RUN)('AI trade volume by kind and month', () => {
  it(`plays ${SEASONS} season(s) and books every AI trade`, () => {
    const { data, source } = loadLeague()
    const teamIdx = process.env.AP_TEAM != null ? Number(process.env.AP_TEAM) : Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    const c = career as any

    const trades: Array<{ year: number; month: string; window: string; shape: string; phase: string; stage: string }> = []
    const whys: Record<string, number> = {}
    const attempts: Record<string, number> = {}
    const monthOf = (): string => {
      const d = String(career.getDashboard().date ?? '')
      const iso = /^(\d{4})-(\d{2})/.exec(d)
      if (iso) return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(iso[2]) - 1] ?? d
      return /[A-Z][a-z]{2}/.exec(d)?.[0] ?? d
    }
    const book = c.telemetry.trade.bind(c.telemetry)
    c.telemetry.trade = (year: number, a: { aiAi: boolean; window: string; shape?: string }): void => {
      book(year, a)
      if (a.aiAi) trades.push({ year, month: monthOf(), window: a.window, shape: a.shape ?? '?', phase: String(c.phase), stage: String(c.offseason?.stage ?? '') })
    }
    c.marketDiagnostics = (r: string): void => {
      whys[r] = (whys[r] ?? 0) + 1
      const tag = r.split(':')[0]!
      attempts[tag] = (attempts[tag] ?? 0) + 1
    }

    const trace = runAutopilot(career, { seasons: SEASONS, source })
    const played = trace.meta.seasonsPlayed
    const per = (n: number): number => Math.round((n / Math.max(1, played)) * 10) / 10
    const tally = (key: (t: (typeof trades)[number]) => string): Record<string, number> => {
      const out: Record<string, number> = {}
      for (const t of trades) out[key(t)] = (out[key(t)] ?? 0) + 1
      for (const k of Object.keys(out)) out[k] = per(out[k]!)
      return out
    }
    const report = {
      source, seed: SEED, seasons: played,
      perSeason: per(trades.length),
      byYear: tally((t) => String(t.year)),
      byShape: tally((t) => t.shape),
      byWindow: tally((t) => t.window),
      byMonth: tally((t) => t.month),
      byShapeAndWindow: tally((t) => `${t.shape}/${t.window}`),
      emptyAttempts: Object.fromEntries(Object.entries(whys).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, per(v)])),
      world: trace.worldSummary ?? null,
    }
    writeFileSync(OUT, JSON.stringify(report, null, 2))
    console.log(JSON.stringify(report, null, 2))
    expect(played).toBeGreaterThan(0)
  }, Number(process.env.AP_TIMEOUT_MS ?? 3_600_000))
})
