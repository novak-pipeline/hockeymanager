/**
 * MARKET LEFTOVERS — one run that measures the six rules/trade/contract leftovers of the 2026-12-20 audits
 * (docs/CONTRACTS-AUDIT.md, docs/TRADING-AUDIT.md): AI clubs over the ceiling, clubs opening under the floor, AI arbitration, cap-dump
 * prices, rental prices, and what a hot backup goalie asks.
 *
 * Plays the autopilot on the fictional league for each seed (or the mod database when AP_MOD_DB names one). Skipped
 * unless ML_RUN=1 (it sims minutes):
 *   ML_RUN=1 ML_SEEDS=2029,7,41 AP_SEASONS=3 ML_OUT=<file.json> \
 *     npx vitest run src/engine/audit/marketLeftovers.harness.test.ts --no-file-parallelism
 *
 * Pure observation: it reads private members through `any` and changes nothing.
 */
import { expect, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { ratedOverall } from '@engine/ratings/composites'
import { arbitrationEligible, askTerms, capFloorFor, capUsedFor, contractStatus, ownClubAsk } from '@engine/league/contracts'
import { fairSalaryFor, isRental, onIceValue, pickValue, playerValue } from '@engine/league/trades'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEEDS = (process.env.ML_SEEDS ?? '2029,7,41').split(',').filter(Boolean).map(Number)
const SEASONS = Number(process.env.AP_SEASONS ?? 3)
const MOD_DB = process.env.AP_MOD_DB ?? ''
const r1 = (n: number): number => Math.round(n * 10) / 10
const r2 = (n: number): number => Math.round(n * 100) / 100
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

function measure(data: any, seed: number, source: string): any {
  const career = new Career(data, seed, data.league.teams[3])
  const c = career as any
  const nhl = (): any[] => c.data.league.teams.map((t: any) => c.data.teams.get(t))
  const men = (t: any): any[] => t.roster.map((id: any) => c.data.players.get(id)).filter(Boolean)
  const pct = (t: any): number => (c.capComplianceUsed(t) / t.finances.salaryCap) * 100
  const isUser = (t: any): boolean => t.id === c.userTeamId

  /* ── payroll trail: where clubs stand against the band as the summer goes ── */
  const trail: any[] = []
  const mark = (at: string, summer?: number): void => {
    const rows = nhl().filter((t) => !isUser(t)).map((t) => {
      const used = summer === undefined ? c.capComplianceUsed(t) : capUsedFor(t, c.data.players, summer)
      return { t, p: (used / t.finances.salaryCap) * 100, under: used < capFloorFor(t.finances.salaryCap), over: used > t.finances.salaryCap }
    })
    trail.push({
      season: c.phase === 'offseason' ? c.year + 1 : c.year, at, mean: r1(mean(rows.map((r) => r.p))), min: r1(Math.min(...rows.map((r) => r.p))), max: r1(Math.max(...rows.map((r) => r.p))),
      under: rows.filter((r) => r.under).length, over: rows.filter((r) => r.over).length,
      going: r1(mean(rows.map(({ t }) => (men(t).reduce((n: number, p: any) => n + askTerms(p, c.year).salary, 0) / t.finances.salaryCap) * 100))),
      market: c.faPool.map((id: any) => c.data.players.get(id)).filter((p: any) => p && askTerms(p, c.year).salary >= 0.02 * nhl()[0].finances.salaryCap).length,
    })
  }

  /* ── floor signings ── */
  const floorDeals: any[] = []
  const enforce = c.enforceAiCapFloor.bind(c)
  c.enforceAiCapFloor = (...a: any[]): void => {
    mark('before top-up')
    const pool = new Map<string, number>(c.faPool.map((id: any) => [id as string, askTerms(c.data.players.get(id), c.year).salary]))
    const before = new Set<string>(c.faPool as string[])
    enforce(...a)
    const now = new Set<string>(c.faPool as string[])
    for (const id of before) if (!now.has(id)) {
      const p = c.data.players.get(id)
      floorDeals.push({ season: c.phase === 'offseason' ? c.year + 1 : c.year, ovr: ratedOverall(p), m: r2(p.contract.salary / 1e6), x: r2(p.contract.salary / Math.max(1, pool.get(id) ?? 1)) })
    }
    mark('after top-up')
  }

  /* ── AI-AI deals ── */
  const deals: any[] = []
  const exec = c.executeAiAiDeal.bind(c)
  c.executeAiAiDeal = (d: any, day: number, hint?: string): void => {
    const val = (id: any): any => { const p = c.resolve(id); return { name: p.name, pos: p.position, ovr: ratedOverall(p), age: p.age, m: r2(p.contract.salary / 1e6), yrs: p.contract.yearsRemaining, v: r1(playerValue(p)), ice: r1(onIceValue(p)), fair: r2(fairSalaryFor(ratedOverall(p)) / 1e6), rental: isRental(p) && p.contract.yearsRemaining <= 1 } }
    const pk = (p: any): any => ({ y: p.year, r: p.round, v: r1(pickValue(p, { year: c.year, teamStrengthRank: c.strengthRanks().get(p.originalTeamId as string) })) })
    const s = c.data.teams.get(d.sellerTeamId)
    const b = c.data.teams.get(d.buyerTeamId)
    const ranks = c.strengthRanks()
    deals.push({
      outIds: d.playerIds.map(String), year: c.year, phase: c.phase, day, ddl: c.deadlineDay - day, shape: d.shape, seller: s.abbreviation, buyer: b.abbreviation,
      sellerPosture: c.clubPostureFor(s.id, ranks).posture, buyerPosture: c.clubPostureFor(b.id, ranks).posture,
      sellerRoomPct: r1(100 - (capUsedFor(s, c.data.players) / s.finances.salaryCap) * 100), buyerRoomPct: r1(100 - (capUsedFor(b, c.data.players) / b.finances.salaryCap) * 100),
      out: d.playerIds.map(val), back: [...(d.buyerPlayerIds ?? []), ...d.prospectIds].map(val), picksToSeller: d.picks.map(pk), picksToBuyer: (d.sellerPicks ?? []).map(pk), retained: r2((d.retainedAmount ?? 0) / 1e6),
    })
    exec(d, day, hint)
  }

  /* ── the rollover split: which clubs it carries over the ceiling ── */
  const splits: any[] = []
  const assign = c.assignRosters.bind(c)
  c.assignRosters = (...a: any[]): void => {
    const was = new Map(nhl().map((t) => [t.id, { used: pct(t), men: new Set(t.roster) }]))
    assign(...a)
    for (const t of nhl()) if (!isUser(t) && c.capComplianceUsed(t) > t.finances.salaryCap) {
      const b = was.get(t.id)!
      const show = (id: any): any => { const p = c.data.players.get(id); return `${p.position}${ratedOverall(p)} $${r2(p.contract.salary / 1e6)}M` }
      splits.push({ year: c.year, team: t.abbreviation, was: r1(b.used), now: r1(pct(t)), size: b.men.size, up: t.roster.filter((id: any) => !b.men.has(id)).map(show), down: [...b.men].filter((id: any) => !t.roster.includes(id)).map(show) })
    }
  }

  /* ── pending free agents worth a headline a week before the deadline, and why rental calls die ── */
  const headline: any[] = []
  let headlineSeen = -1
  const why: Record<string, number> = {}
  c.marketDiagnostics = (r: string): void => { if (/^(deadline|DD):/.test(r)) why[r] = (why[r] ?? 0) + 1 }
  const goalieWatch: any[] = []
  let watchSeen = -1

  /* ── arbitration filings by AI clubs ── */
  const arb: any[] = []
  const book = c.bookAiReSignings?.bind(c)
  if (book) c.bookAiReSignings = (signings: any[]): void => {
    for (const s of signings) if (s.arbitration) {
      const p = c.data.players.get(s.playerId)
      arb.push({ year: c.year, team: c.data.teams.get(s.teamId).abbreviation, pos: p.position, ovr: ratedOverall(p), age: p.age, m: r2(s.salary / 1e6), yrs: s.years, askM: r2(ownClubAsk({ ...p, contract: { ...p.contract, yearsRemaining: 0 } } as any, c.year).salary / 1e6) })
    }
    book(signings)
  }

  /* ── who leaves the books of a club that opens under the floor, between camp and the first game ── */
  const drops: any[] = []
  let campBooks = new Map<string, { used: number; men: Map<string, number> }>()

  /* ── AI restricted men in June, and any hearing an AI club books ── */
  const june: any[] = []
  const goalies: any[] = []
  const openings: any[] = []
  const overByDay = new Map<string, number>()
  const overRuns: any[] = []
  const live = new Map<string, any>()
  let clubDays = 0
  let overDays = 0
  let overWire = 0
  let underDays = 0
  // The books that count are the ones a club plays under: read again as the day's lineups are settled.
  let dropDays = 0
  let dropOver = 0
  let dropWire = 0
  const prepare = c.prepareTeamsForDay.bind(c)
  c.prepareTeamsForDay = (): void => {
    prepare()
    if (c.phase !== 'regularSeason') return
    for (const t of nhl()) {
      if (isUser(t)) continue
      dropDays++
      if (c.capComplianceUsed(t) <= t.finances.salaryCap) continue
      dropOver++
      if (c.waiverWire.some((w: any) => w.fromTeamId === t.id)) dropWire++
    }
  }
  let opened = -1
  let juneSeen = -1
  let stageSeen = ''
  let lastDay = -1
  const listJune = (): void => {
    for (const t of nhl()) for (const p of men(t)) {
      if (p.position === 'G') {
        const read = c.goalieMarketRead(p)
        const gp = c.gp.get(p.id) ?? 0
        const tot = c.totals.get(p.id)
        goalies.push({ year: c.year, id: p.id as string, name: p.name, age: p.age, ovr: ratedOverall(p), gp, sv: tot?.shotsAgainst ? Math.round((tot.saves / tot.shotsAgainst) * 1000) / 1000 : 0, standing: r2(read?.standing ?? -1), tier: r2(read?.tier ?? -1), askPct: r2((askTerms(p, c.year).salary / t.finances.salaryCap) * 100), v: r1(playerValue(p)), expiring: p.contract.yearsRemaining <= 0 })
      }
      if (isUser(t) || p.contract.yearsRemaining > 0 || contractStatus(p) !== 'RFA' || !arbitrationEligible(p)) continue
      june.push({ year: c.year, id: p.id as string, team: t.abbreviation, ovr: ratedOverall(p), age: p.age, askPct: r2((ownClubAsk(p, c.year).salary / t.finances.salaryCap) * 100), awardPct: r2((c.arbitrationAward(p) / t.finances.salaryCap) * 100) })
    }
  }
  // The June list is read as the re-sign stage opens, before the AI clubs sign.
  const openResign = c.openResignList.bind(c)
  c.openResignList = (...a: any[]): any => { if (juneSeen !== c.year) { juneSeen = c.year; listJune(); mark('June, before re-signings', c.year) } return openResign(...a) }

  const trace = runAutopilot(career, {
    seasons: SEASONS, source,
    onStep: () => {
      const stage = c.phase === 'offseason' ? `${c.offseason?.stage}` : c.phase
      if (stage !== stageSeen) { stageSeen = stage; if (stage === 'freeAgency') mark('July 1'); if (stage === 'preseason') { mark('camp'); campBooks = new Map(nhl().map((t) => [t.id as string, { used: pct(t), men: new Map(men(t).map((p) => [p.id as string, p.contract.salary])) }])) } }
      if (c.phase !== 'regularSeason') { live.clear(); return }
      if (c.currentDay === lastDay) return
      lastDay = c.currentDay
      if (c.currentDay >= 1 && opened !== c.year) {
        opened = c.year
        mark('opening night')
        for (const t of nhl()) {
          const used = c.capComplianceUsed(t)
          const cap = t.finances.salaryCap
          const camp = campBooks.get(t.id as string)
          if (camp && !isUser(t) && used < capFloorFor(cap)) {
            const tell = (id: string): string => { const p = c.data.players.get(id); const at: any = [...c.data.teams.values()].find((x: any) => x.roster.includes(id)); return `${p.position}${ratedOverall(p)} $${r2(p.contract.salary / 1e6)}M ${p.injuryStatus ? 'hurt ' : ''}${at ? at.abbreviation + '/' + (at.tier ?? 'nhl') : 'pool'}` }
            drops.push({ year: c.year, team: t.abbreviation, camp: r1(camp.used), now: r1(pct(t)), size: camp.men.size, gone: [...camp.men.keys()].filter((id) => !t.roster.includes(id as any)).map(tell), came: t.roster.filter((id: any) => !camp.men.has(id)).map(tell) })
          }
          if (used <= cap && used >= capFloorFor(cap)) continue
          const ms = men(t)
          openings.push({
            year: c.year, team: t.abbreviation, user: isUser(t), pct: r1(pct(t)), what: used > cap ? 'over' : 'under', roster: ms.length, hurt: ms.filter((p) => p.injuryStatus).length,
            callups: [...c.emergencyCallups.entries()].filter(([id, x]: any) => x.teamId === t.id && t.roster.includes(id)).map(([, x]: any) => ({ day: x.day, exempt: !!x.exempt })),
            onWire: c.waiverWire.filter((w: any) => w.fromTeamId === t.id).length,
          })
        }
      }
      if (c.deadlineDay - c.currentDay <= 8 && headlineSeen !== c.year) {
        headlineSeen = c.year
        const ranks = c.strengthRanks()
        for (const t of nhl()) if (!isUser(t)) for (const p of men(t)) {
          if (isRental(p) && playerValue(p) >= 12) headline.push({ year: c.year, id: p.id as string, team: t.abbreviation, posture: c.clubPostureFor(t.id, ranks).posture, pos: p.position, ovr: ratedOverall(p), age: p.age, v: r1(playerValue(p)) })
        }
      }
      if (watchSeen !== c.year && Math.max(0, ...nhl().map((t) => c.standings.get(t.id)?.gamesPlayed ?? 0)) >= 24) {
        watchSeen = c.year
        for (const t of nhl()) for (const p of men(t)) if (p.position === 'G') {
          goalieWatch.push({ year: c.year, id: p.id as string, ovr: ratedOverall(p), gp: c.gp.get(p.id) ?? 0, standing: r2(c.goalieMarketRead(p)?.standing ?? -1), last: p.stats.filter((x: any) => x.season === c.year - 1 && (x.league ?? 'nhl') === 'nhl').reduce((n: number, x: any) => n + x.gamesPlayed, 0), askPct: r2((askTerms(p, c.year).salary / t.finances.salaryCap) * 100), v: r1(playerValue(p)) })
        }
      }
      for (const t of nhl()) {
        if (isUser(t)) continue
        clubDays++
        const used = c.capComplianceUsed(t)
        const cap = t.finances.salaryCap
        if (used < capFloorFor(cap)) underDays++
        const key = `${c.year}|${t.abbreviation}`
        if (used > cap) {
          overDays++
          const wire = c.waiverWire.some((w: any) => w.fromTeamId === t.id)
          if (wire) overWire++
          overByDay.set(`${c.year}`, (overByDay.get(`${c.year}`) ?? 0) + 1)
          const run = live.get(key)
          if (run) { run.days++; run.max = Math.max(run.max, r1(pct(t))); if (wire) run.wireDays++ }
          else {
            const ms = men(t)
            const fresh = { year: c.year, team: t.abbreviation, from: c.currentDay, days: 1, wireDays: wire ? 1 : 0, max: r1(pct(t)), roster: ms.length, hurt: ms.filter((p) => p.injuryStatus).length, callups: [...c.emergencyCallups.values()].filter((x: any) => x.teamId === t.id).length, ltir: ms.filter((p) => p.ltir).length, overM: r2((used - cap) / 1e6), returning: ms.filter((p) => p.injuryStatus?.gamesRemaining === 0).length }
            live.set(key, fresh)
            overRuns.push(fresh)
          }
        } else live.delete(key)
      }
    },
  }) as any
  // What the June men ended up signing for is read from the league's paper: hearings booked by AI clubs.
  return {
    source, seed, trail, openings, floorDeals, deals, june, goalies, arb, drops,
    days: { clubDays, overDays, overWire, underDays, dropDays, dropOver, dropWire, overPct: r2((overDays / Math.max(1, clubDays)) * 100), overByYear: Object.fromEntries(overByDay) }, overRuns, splits, headline, why, goalieWatch,
    summary: trace.summary, critical: (trace.issues ?? []).filter((i: any) => i.severity === 'critical').slice(0, 5),
  }
}

it.skipIf(process.env.ML_RUN !== '1')('the market leftovers by season', () => {
  const out: any[] = []
  const save = (): void => { if (process.env.ML_OUT) writeFileSync(process.env.ML_OUT, JSON.stringify(out, null, 1)) }
  if (MOD_DB) for (const seed of SEEDS) { out.push(measure(loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed }), seed, 'mod')); save() }
  else for (const seed of SEEDS) { out.push(measure(generateLeague({ seed }), seed, 'generated')); save() }
  expect(out.length).toBeGreaterThan(0)
}, 7_200_000)
