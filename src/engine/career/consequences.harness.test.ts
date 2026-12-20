/**
 * CONSEQUENCES HARNESS (docs/CONSEQUENCES.md) — how often each callback fires
 * per season on autopilot, what the GM earns by club tier, how often offers
 * arrive, and firing frequency with job security on vs off.
 *
 * Excluded from the normal suite (it sims many seasons). Run on demand:
 *   CQ_RUN=1 CQ_SEASONS=5 CQ_TEAMS=top,mid,bottom CQ_FIRE=on,off HOCKEY_MUTE=1 \
 *     npx vitest run src/engine/career/consequences.harness.test.ts --no-file-parallelism
 * Env: CQ_SEED (2029) · CQ_MOD_DB (mods/nhl-ehm/database.json) · CQ_OUT (report path)
 */
import { describe, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import { CONSEQUENCE_POOLS } from './consequenceWords'

/** A fixed fragment of each authored line, to pick the layer's own news out of the inbox. */
const FRAGMENTS: string[] = Object.values(CONSEQUENCE_POOLS).flat().flatMap((v) => [v.text, v.text2 ?? ''])
  .map((t) => t.split(/\{[^}]+\}/).map((x) => x.trim()).sort((a, b) => b.length - a.length)[0] ?? '')
  .filter((f) => f.length >= 14)
const isOurs = (s: string): boolean => FRAGMENTS.some((f) => s.includes(f))

const SEED = Number(process.env.CQ_SEED ?? 2029)
const SEASONS = Number(process.env.CQ_SEASONS ?? 3)
const TEAMS = (process.env.CQ_TEAMS ?? 'mid').split(',')
const FIRE = (process.env.CQ_FIRE ?? 'on').split(',')
const MOD_DB = process.env.CQ_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    return { data: loadModDatabase(db, { seed: SEED }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'}` }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla' }
}

interface RunRow {
  tier: string
  fire: string
  team: string
  seasons: number
  fires: Record<string, number>
  perSeason: Array<{ year: number; fires: Record<string, number>; earned: number; rep: number; club: string }>
  totalEarned: number
  leagueTrades: number
  userTrades: number
  firings: number
  approaches: number
  labels: string[]
  samples: string[]
  relationships: { min: number; max: number; mean: number }
}

describe.skipIf(!process.env.CQ_RUN)('consequences — fire rates on autopilot', () => {
  it(`plays ${SEASONS} season(s) per tier × firing setting`, () => {
    const rows: RunRow[] = []
    for (const tier of TEAMS) {
      for (const fire of FIRE) {
        const { data, source } = loadLeague()
        // Tier by the imported rosters' strength: mean overall of the top 12.
        const strength = (tid: string): number => {
          const t = data.teams.get(tid as never)!
          const ovr = t.roster.map((id) => {
            const p = data.players.get(id)!
            const c = p.composites as unknown as Record<string, number>
            return Object.values(c).reduce((s, v) => s + v, 0) / Object.values(c).length
          }).sort((a, b) => b - a).slice(0, 12)
          return ovr.reduce((s, v) => s + v, 0) / Math.max(1, ovr.length)
        }
        const order = [...data.league.teams].sort((a, b) => strength(b as string) - strength(a as string))
        const idx = tier === 'top' ? 1 : tier === 'bottom' ? order.length - 2 : Math.floor(order.length / 2)
        const userTid = order[idx]!
        const career = new Career(data, SEED, userTid)
        if (fire === 'off') career.setBoardCanFire(false)
        const startYear = career.year
        const newsSeen = new Set<string>()
        const samples: string[] = []
        const trace = runAutopilot(career, {
          seasons: SEASONS,
          source,
          onStep: (c) => {
            const news = (c as unknown as { news: Array<{ id: string; headline: string; body: string }> }).news
            for (const n of news.slice(0, 40)) {
              if (newsSeen.has(n.id)) continue
              newsSeen.add(n.id)
              if (samples.length < 80 && isOurs(n.headline + ' ' + n.body)) samples.push(`${c.year} ${n.headline} | ${n.body}`.slice(0, 360))
            }
          },
        })
        const cq = career.consequences
        const fires: Record<string, number> = {}
        const byYear = new Map<number, Record<string, number>>()
        for (const [k, v] of Object.entries(cq.fires)) {
          const [key, y] = k.split('|')
          if (y === undefined || !/^\d+$/.test(y)) continue
          fires[key!] = (fires[key!] ?? 0) + v
          const row = byYear.get(Number(y)) ?? {}
          row[key!] = (row[key!] ?? 0) + v
          byYear.set(Number(y), row)
        }
        const perSeason = [...byYear.keys()].sort().map((year) => ({
          year,
          fires: byYear.get(year)!,
          earned: cq.money.earnings.filter((e) => e.year === year).reduce((s, e) => s + e.amount, 0),
          rep: 0,
          club: cq.money.earnings.find((e) => e.year === year)?.teamAbbr ?? '',
        }))
        const rel = career.getGMRelationships().rows.map((r) => r.standing)
        rows.push({
          tier, fire, team: data.teams.get(userTid)!.abbreviation, seasons: career.year - startYear,
          fires, perSeason,
          totalEarned: cq.money.earnings.reduce((s, e) => s + e.amount, 0),
          leagueTrades: trace.summary.totalTrades,
          userTrades: fires.userTrade ?? 0,
          firings: trace.summary.firings,
          approaches: fires.approach ?? 0,
          labels: [...cq.identity.labels],
          samples,
          relationships: { min: Math.min(...rel), max: Math.max(...rel), mean: Math.round(rel.reduce((s, v) => s + v, 0) / rel.length) },
        })
      }
    }
    const out = process.env.CQ_OUT ?? join(process.cwd(), 'consequences-harness.json')
    writeFileSync(out, JSON.stringify(rows, null, 2))
    for (const r of rows) {
      console.log(`\n[${r.tier}/${r.fire}] ${r.team} · ${r.seasons} seasons · earned $${(r.totalEarned / 1e6).toFixed(1)}M · user trades ${r.userTrades} · league trades ${r.leagueTrades} · firings ${r.firings} · approaches ${r.approaches} · labels ${r.labels.join(', ') || '—'}`)
      console.log('  fires:', JSON.stringify(r.fires))
    }
  }, 4 * 60 * 60 * 1000)
})
