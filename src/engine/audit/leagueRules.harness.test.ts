/**
 * LEAGUE RULES BY SEASON — what a rules edition (src/data/leagueRules.ts) does to the league's books: payroll against
 * the cap, clubs over it or under the floor, the July 1 market, terms and minimum-salary deals (docs/YEARLY-UPDATES.md).
 *
 * Plays the autopilot on the fictional league for each seed, and on the mod database when AP_MOD_DB names one. Skipped
 * unless LR_RUN=1 (it sims minutes):
 *   LR_RUN=1 LR_SEEDS=2029,7,41 AP_SEASONS=3 LR_OUT=<file.json> \
 *     npx vitest run src/engine/audit/leagueRules.harness.test.ts --no-file-parallelism
 *
 * Pure observation: it reads private members through `any` and changes nothing.
 */
import { expect, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { ratedOverall } from '@engine/ratings/composites'
import { capFloorFor, capUsedFor, contractStatus, leagueMinSalary } from '@engine/league/contracts'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEEDS = (process.env.LR_SEEDS ?? '2029,7,41').split(',').filter(Boolean).map(Number)
const SEASONS = Number(process.env.AP_SEASONS ?? 3)
const MOD_DB = process.env.AP_MOD_DB ?? ''
const r1 = (n: number): number => Math.round(n * 10) / 10
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

function measure(data: any, seed: number, source: string): any {
  const career = new Career(data, seed, data.league.teams[3])
  const c = career as any
  const nhl = (): any[] => c.data.league.teams.map((t: any) => c.data.teams.get(t))
  const men = (t: any): any[] => t.roster.map((id: any) => c.data.players.get(id)).filter(Boolean)
  const deals = (): Map<string, { salary: number; expiry: number }> => {
    const m = new Map<string, { salary: number; expiry: number }>()
    for (const t of nhl()) for (const club of [t, c.data.teams.get(t.affiliateId)]) {
      if (club) for (const p of men(club)) m.set(p.id, { salary: p.contract.salary, expiry: p.contract.expiryYear })
    }
    return m
  }
  const seasons: any[] = []
  const julys: any[] = []
  const signed: Record<string, number[]> = {}
  let prev = deals()
  let opened = -1
  let july = -1
  let closing = -1
  let walkYear: string[] = []
  let overDays = 0
  let clubDays = 0
  const trace = runAutopilot(career, {
    seasons: SEASONS, source,
    onStep: () => {
      const now = deals()
      for (const [id, d] of now) {
        const was = prev.get(id)
        if (was && was.expiry === d.expiry) continue
        const p = c.data.players.get(id)
        // The summer's deals belong to the season they start in.
        const season = c.phase === 'offseason' ? c.year + 1 : c.year
        if (!p || p.contract.entryLevel || d.salary < leagueMinSalary() * 0.95) continue
        ;(signed[season] ??= []).push(p.contract.yearsRemaining)
      }
      prev = now
      if (c.phase === 'offseason' && closing !== c.year) {
        closing = c.year
        walkYear = nhl().flatMap(men).filter((p) => p.contract.yearsRemaining <= 1 && contractStatus(p) === 'UFA' && ratedOverall(p) >= 60).map((p) => p.id)
      }
      if (c.phase === 'offseason' && c.offseason?.stage === 'freeAgency' && july !== c.year) {
        july = c.year
        const room = nhl().map((t) => (t.finances.salaryCap - capUsedFor(t, c.data.players, c.year)) / 1e6)
        julys.push({ year: c.year + 1, capM: nhl()[0].finances.salaryCap / 1e6, meanRoomM: r1(mean(room)), minRoomM: r1(Math.min(...room)), maxRoomM: r1(Math.max(...room)) })
      }
      if (c.phase === 'regularSeason') {
        for (const t of nhl()) { clubDays++; if (c.capComplianceUsed(t) > t.finances.salaryCap) overDays++ }
      }
      if (c.phase === 'regularSeason' && c.currentDay >= 1 && opened !== c.year) {
        opened = c.year
        const clubs = nhl()
        const cap = clubs[0].finances.salaryCap
        const pay = clubs.map((t) => (c.capComplianceUsed(t) / cap) * 100)
        const all = clubs.flatMap(men)
        const top = all.map((p) => (p.contract.salary / cap) * 100).sort((a, b) => b - a)
        seasons.push({
          year: c.year, capM: cap / 1e6, minK: leagueMinSalary() / 1e3,
          payPct: { min: r1(Math.min(...pay)), mean: r1(mean(pay)), max: r1(Math.max(...pay)) },
          over: pay.filter((x) => x > 100).length,
          underFloor: clubs.filter((t) => c.capComplianceUsed(t) < capFloorFor(cap)).length,
          topPct: r1(top[0]!), top32Pct: r1(mean(top.slice(0, 32))),
          atMinimum: all.filter((p) => p.contract.salary <= leagueMinSalary()).length,
          belowMinimum: all.filter((p) => p.contract.salary < leagueMinSalary()).length,
          players: all.length,
          ufasSignedPct: walkYear.length ? r1((walkYear.filter((id) => now.has(id)).length / walkYear.length) * 100) : null, ufas: walkYear.length,
        })
      }
    },
  }) as any
  const terms = Object.fromEntries(Object.entries(signed).map(([y, xs]) => [y, {
    n: xs.length, mean: Math.round(mean(xs) * 100) / 100, sixes: xs.filter((x) => x === 6).length, sevens: xs.filter((x) => x === 7).length, eights: xs.filter((x) => x >= 8).length,
  }]))
  return { source, seed, seasons, julys, terms, overClubDaysPct: Math.round((overDays / Math.max(1, clubDays)) * 10_000) / 100, summary: trace.summary, critical: (trace.issues ?? []).filter((i: any) => i.severity === 'critical').slice(0, 5) }
}

it.skipIf(process.env.LR_RUN !== '1')('the books by season under the shipped rules', () => {
  const out: any[] = []
  const save = (): void => { if (process.env.LR_OUT) writeFileSync(process.env.LR_OUT, JSON.stringify(out, null, 1)) }
  for (const seed of SEEDS) { out.push(measure(generateLeague({ seed }), seed, 'generated')); save() }
  if (MOD_DB) { out.push(measure(loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed: 2029 }), 2029, 'mod')); save() }
  expect(out.length).toBeGreaterThan(0)
}, 7_200_000)
