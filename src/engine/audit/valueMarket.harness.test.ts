/**
 * VALUE & MARKET HARNESS — the measurements behind docs/VALUE.md.
 *
 * VM_RUN=1 plays the autopilot on the imported league (the vanilla league when
 * the mod database is absent) and records:
 *  - the SANITY TABLE: at mid-season (25 days before the deadline) the value
 *    and tier word of the player types the doc names (a productive top-six
 *    rental winger, the oldest regular, the best 18-year-old, a backup goalie,
 *    a fourth-liner, the best player, picks by slot and year);
 *  - every call a club makes to the GM, by what it asks for: a man the GM
 *    LISTED (NHL or farm), a depth piece, a core piece, a star;
 *  - every AI-to-AI deal by day, with deadline day apart, and the price paid
 *    (both sides on the one currency) next to what moved.
 *
 * VM_SAVE=<path> also writes the mid-season world as a save for UI checks.
 *
 * At the start of each season the GM lists two NHL depth forwards and two farm
 * prospects, so the block's phone can be measured.
 *
 * Excluded from the normal suite. Run on demand (low priority, muted):
 *   VM_RUN=1 AP_SEASONS=1 AP_MOD_DB=<database.json> VM_OUT=<file.json> HOCKEY_MUTE=1 \
 *     npx --no-install vitest run src/engine/audit/valueMarket.harness.test.ts --no-file-parallelism
 *
 * Pure observation over the real Career: it reads private members through
 * `any`, and its only intervention is the GM's own trade-status dial.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import { ratedOverall } from '@engine/ratings/composites'
import * as trades from '@engine/league/trades'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

const SEED = Number(process.env.AP_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 1)
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
const OUT = process.env.VM_OUT ?? ''

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    return { data: loadModDatabase(db, { seed: SEED }), source: 'imported 32-club league' }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla generated league' }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const r1 = (n: number): number => Math.round(n * 10) / 10
const T: any = trades
const tierOf = (v: number, hint?: any): string => T.assetValueTier(v, hint).label

function sanityRow(c: any, kind: string, p: any): any {
  if (!p) return { kind, missing: true }
  const tot = c.totals.get(p.id)
  const gp = c.gp.get(p.id) ?? 0
  const v = trades.playerValue(p)
  const prospect = typeof T.isProspect === 'function' ? T.isProspect(p) : false
  return {
    kind, name: p.name, pos: p.position, age: p.age, ovr: ratedOverall(p),
    gp, pts: (tot?.goals ?? 0) + (tot?.assists ?? 0),
    sv: p.position === 'G' && tot?.shotsAgainst ? r1((tot.saves / tot.shotsAgainst) * 1000) / 1000 : undefined,
    salaryM: r1(p.contract.salary / 1e6), years: p.contract.yearsRemaining,
    value: r1(v), tier: tierOf(v, prospect ? { prospect: true } : undefined),
    effOvr: typeof T.effectiveOverall === 'function' ? r1(T.effectiveOverall(p, ratedOverall(p))) : undefined,
  }
}

function sanityTable(c: any): any[] {
  const rows: any[] = []
  const nhl: any[] = []
  const toiRank = new Map<string, number>()
  for (const tid of c.data.league.teams) {
    const t = c.data.teams.get(tid)
    const roster = t.roster.map((id: any) => c.data.players.get(id)).filter(Boolean)
    nhl.push(...roster)
    const fw = roster.filter((p: any) => p.position === 'C' || p.position === 'W')
      .map((p: any) => ({ p, toi: (c.totals.get(p.id)?.toi ?? 0) / Math.max(1, c.gp.get(p.id) ?? 0) }))
      .sort((a: any, b: any) => b.toi - a.toi)
    fw.forEach((e: any, i: number) => toiRank.set(e.p.id, i + 1))
  }
  const gpOf = (p: any): number => c.gp.get(p.id) ?? 0
  const ptsOf = (p: any): number => (c.totals.get(p.id)?.goals ?? 0) + (c.totals.get(p.id)?.assists ?? 0)
  const pace = (p: any): number => (gpOf(p) > 0 ? (ptsOf(p) / gpOf(p)) * 82 : 0)
  const winger = nhl
    .filter((p) => p.position === 'W' && p.age >= 25 && p.age <= 29 && gpOf(p) >= 25 && pace(p) >= 50 && pace(p) <= 66 && (toiRank.get(p.id) ?? 99) <= 6 && p.contract.yearsRemaining <= 1)
    .sort((a, b) => ratedOverall(a) - ratedOverall(b))
  rows.push(sanityRow(c, 'productive top-six rental winger (lowest-rated such)', winger[0]))
  rows.push(sanityRow(c, 'productive top-six rental winger (median such)', winger[Math.floor(winger.length / 2)]))
  const oldest = nhl.filter((p) => p.position !== 'G' && gpOf(p) >= 25).sort((a, b) => b.age - a.age || pace(b) - pace(a))[0]
  rows.push(sanityRow(c, 'oldest regular skater', oldest))
  const allPlayers = [...c.data.players.values()].filter((p: any) => p.retiredYear === undefined)
  const kids = allPlayers.filter((p: any) => p.age === 18).sort((a: any, b: any) => trades.playerValue(b) - trades.playerValue(a))
  rows.push(sanityRow(c, 'best 18-year-old', kids[0]))
  const backups = nhl.filter((p) => p.position === 'G').map((g) => ({ g, team: c.teamOf(g.id) }))
  const byTeam = new Map<string, any[]>()
  for (const b of backups) { const k = String(b.team); byTeam.set(k, [...(byTeam.get(k) ?? []), b.g]) }
  const backupList = [...byTeam.values()].map((gs) => gs.sort((a, b) => gpOf(b) - gpOf(a))[1]).filter(Boolean)
  rows.push(sanityRow(c, 'a backup goalie (median)', backupList.sort((a, b) => trades.playerValue(a) - trades.playerValue(b))[Math.floor(backupList.length / 2)]))
  const fourth = nhl.filter((p) => (p.position === 'C' || p.position === 'W') && (toiRank.get(p.id) ?? 0) >= 11 && gpOf(p) >= 20)
    .sort((a, b) => trades.playerValue(a) - trades.playerValue(b))
  rows.push(sanityRow(c, 'a fourth-line forward (median)', fourth[Math.floor(fourth.length / 2)]))
  const star = [...nhl].sort((a, b) => trades.playerValue(b) - trades.playerValue(a))[0]
  rows.push(sanityRow(c, 'the most valuable player', star))
  for (const name of (process.env.VM_NAMES ?? 'Podkolzin,Crosby').split(',')) {
    const p = allPlayers.find((x: any) => x.name.includes(name))
    if (p) rows.push(sanityRow(c, `named: ${name}`, p))
  }
  // Picks: next draft and two out, from the strongest and the weakest club.
  const ranks: Map<string, number> = c.strengthRanks()
  const strongest = [...ranks.entries()].sort((a, b) => a[1] - b[1])[0]?.[0]
  const weakest = [...ranks.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  for (const [club, label] of [[strongest, 'strongest'], [weakest, 'weakest']] as const) {
    for (const yrs of [0, 1, 2]) {
      for (const round of [1, 2]) {
        const pk = c.picks.find((x: any) => x.originalTeamId === club && x.round === round && x.year === c.year + 1 + yrs)
        if (!pk) continue
        const v = trades.pickValue(pk, { year: c.year })
        const slot = T.expectedOverallPick ? Math.round(T.expectedOverallPick(round, ranks.get(club!))) : undefined
        rows.push({ kind: `pick: ${label} club, ${pk.year} round ${round}`, value: r1(v), tier: tierOf(v, { pick: { round, slot } }) })
      }
    }
  }
  return rows
}

type CallClass = 'listedNhl' | 'listedFarm' | 'depth' | 'roster' | 'core' | 'star' | 'pick'

describe.skipIf(!process.env.VM_RUN)('value & market harness', () => {
  it(`plays ${SEASONS} season(s)`, () => {
    const { data, source } = loadLeague()
    // Default: the club with the most cap room. A capped-out club can take no
    // salary back, so its phone measures the cap, not the market.
    const roomOf = (tid: any): number => { const t = (data as any).teams.get(tid); return t.finances.salaryCap - trades.rosterCapUsed(t, (data as any).players) }
    const teamIdx = process.env.AP_TEAM != null ? Number(process.env.AP_TEAM)
      : data.league.teams.map((tid: any, i: number) => [roomOf(tid), i] as const).sort((a, b) => b[0] - a[0])[0]![1]
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    const c = career as any

    // The GM's block: two NHL depth forwards and two farm prospects, each season.
    const listed = new Set<string>()
    const listBlock = (): void => {
      const roster = c.userTeam.roster.map((id: any) => c.data.players.get(id)).filter((p: any) => p && p.position !== 'G' && !p.contract.noTradeClause)
      const depth = roster.sort((a: any, b: any) => trades.playerValue(a) - trades.playerValue(b)).slice(0, 2)
      const ahl = c.userTeam.affiliateId ? c.data.teams.get(c.userTeam.affiliateId) : undefined
      const farm = (ahl?.roster ?? []).map((id: any) => c.data.players.get(id)).filter((p: any) => p && p.position !== 'G' && p.age <= 23)
        .sort((a: any, b: any) => trades.playerValue(b) - trades.playerValue(a)).slice(0, 2)
      for (const p of [...depth, ...farm]) { p.tradeStatus = 'listed'; listed.add(p.id) }
    }

    // Every call to the GM, once, by what it asks for.
    const seen = new Set<string>()
    const calls: Array<{ year: number; day: number; daysLeft: number; cls: CallClass; club: string; asked: number; offered: number }> = []
    const classify = (o: any): CallClass => {
      const id = o.userGivesPlayerIds[0]
      if (!id) return 'pick'
      const p = c.data.players.get(id)
      if (!p) return 'pick'
      if (p.tradeStatus === 'listed') return c.userTeam.roster.includes(id) ? 'listedNhl' : 'listedFarm'
      const v = trades.playerValue(p)
      return v >= 58 ? 'star' : v >= 22 ? 'core' : v >= 10 ? 'roster' : 'depth'
    }
    const valueOf = (ids: any[], picks: any[]): number =>
      ids.reduce((s: number, id: any) => s + (c.data.players.get(id) ? trades.playerValue(c.data.players.get(id)) : 0), 0) +
      picks.reduce((s: number, pk: any) => s + trades.pickValue(pk, { year: c.year }), 0)
    const record = (o: any): void => {
      if (seen.has(o.offerId)) return
      seen.add(o.offerId)
      calls.push({
        year: c.year, day: c.currentDay, daysLeft: c.deadlineDay - c.currentDay, cls: classify(o),
        club: c.data.teams.get(o.partnerTeamId)?.abbreviation ?? '?',
        asked: r1(valueOf(o.userGivesPlayerIds, o.userGivesPicks)),
        offered: r1(valueOf(o.userReceivesPlayerIds, o.userReceivesPicks)),
      })
    }
    const worth = c.offerWorthTheGm.bind(c)
    c.offerWorthTheGm = (o: any): boolean => { record(o); return worth(o) }

    // Every AI-AI deal, by day, with the price on both sides.
    const deals: any[] = []
    const exec = c.executeAiAiDeal.bind(c)
    c.executeAiAiDeal = (d: any, day: number, hint?: string): void => {
      if (c.phase === 'regularSeason') {
        const outP = d.playerIds.map((id: any) => c.resolve(id))
        const backP = [...(d.buyerPlayerIds ?? []), ...(d.prospectIds ?? [])].map((id: any) => c.resolve(id))
        const pv = (pk: any): number => trades.pickValue(pk, { year: c.year })
        deals.push({
          year: c.year, day, daysLeft: c.deadlineDay - day, deadlineDay: hint === 'deadlineDay' || day === c.deadlineDay,
          shape: d.shape ?? '?',
          out: outP.map((p: any) => ({ pos: p.position, age: p.age, ovr: ratedOverall(p), years: p.contract.yearsRemaining, value: r1(trades.playerValue(p)) })),
          picks: (d.picks ?? []).map((p: any) => p.round),
          prospects: (d.prospectIds ?? []).length,
          sellerSent: r1(outP.reduce((s: number, p: any) => s + trades.playerValue(p), 0) + (d.sellerPicks ?? []).reduce((s: number, p: any) => s + pv(p), 0)),
          buyerSent: r1(backP.reduce((s: number, p: any) => s + trades.playerValue(p), 0) + (d.picks ?? []).reduce((s: number, p: any) => s + pv(p), 0)),
        })
      }
      exec(d, day, hint)
    }

    // Why deadline-day attempts come up empty (aiMarket's own reasons).
    const ddWhy: Record<string, number> = {}
    c.marketDiagnostics = (r: string): void => {
      if (!r.startsWith('DD:')) return
      const k = r.slice(3).split(':').slice(0, 3).join(':')
      ddWhy[k] = (ddWhy[k] ?? 0) + 1
    }

    const sanity: any[] = []
    let sanityYear = -1
    let listedYear = -1
    runAutopilot(career, {
      seasons: SEASONS, source,
      onStep: () => {
        if (c.phase !== 'regularSeason') return
        if (listedYear !== c.year && c.currentDay >= 1) { listedYear = c.year; listBlock() }
        for (const o of c.tradeOffers) record(o)
        if (sanityYear !== c.year && c.currentDay >= c.deadlineDay - 25) {
          sanityYear = c.year
          sanity.push({ year: c.year, rows: sanityTable(c) })
          // VM_SAVE=<path>: the mid-season world as a save, for the UI checks.
          if (process.env.VM_SAVE) writeFileSync(process.env.VM_SAVE, JSON.stringify(career.exportSnapshot('value harness', new Date(0).toISOString())))
        }
      },
    })

    const tally = (xs: any[], key: (x: any) => string): Record<string, number> => {
      const out: Record<string, number> = {}
      for (const x of xs) out[key(x)] = (out[key(x)] ?? 0) + 1
      return out
    }
    const seasons = Math.max(1, new Set(deals.map((d) => d.year)).size || SEASONS)
    const ddDeals = deals.filter((d) => d.deadlineDay)
    const report = {
      source, seed: SEED, seasons: SEASONS, team: c.userTeam.abbreviation,
      sanity,
      calls: {
        total: calls.length,
        byClass: tally(calls, (x) => x.cls),
        deadlineWeeks: tally(calls.filter((x) => x.daysLeft >= 0 && x.daysLeft <= 21), (x) => x.cls),
        offeredOverAsked: tally(calls.filter((x) => x.asked > 0), (x) => { const r = x.offered / x.asked; return r < 0.8 ? '<0.8' : r < 0.95 ? '0.8-0.95' : r <= 1.1 ? '0.95-1.1' : r <= 1.3 ? '1.1-1.3' : '>1.3' }),
      },
      aiDeals: {
        inSeasonPerSeason: r1(deals.length / seasons),
        deadlineDayPerSeason: r1(ddDeals.length / seasons),
        last7DaysPerSeason: r1(deals.filter((d) => d.daysLeft >= 0 && d.daysLeft <= 7).length / seasons),
        byDaysLeft: tally(deals.filter((d) => d.daysLeft >= 0 && d.daysLeft <= 10), (d) => String(d.daysLeft)),
        deadlineShapes: tally(ddDeals, (d) => d.shape),
        deadlineEmptyAttempts: Object.fromEntries(Object.entries(ddWhy).sort((a, b) => b[1] - a[1]).slice(0, 25)),
        deadlineRentals: ddDeals.filter((d) => d.out.some((p: any) => p.years <= 1)).length,
        priceRatioMedian: (() => { const r = deals.filter((d) => d.sellerSent > 0).map((d) => d.buyerSent / d.sellerSent).sort((a, b) => a - b); return r.length ? r1(r[Math.floor(r.length / 2)]! * 100) / 100 : null })(),
        rentalPrices: deals.filter((d) => d.out.length === 1 && d.out[0].years <= 1 && d.out[0].age >= 27).slice(0, 40)
          .map((d) => `${d.out[0].pos} a${d.out[0].age} ovr${d.out[0].ovr} v${d.out[0].value} -> picks R${d.picks.join('+R') || '-'}${d.prospects ? ` +${d.prospects} prospect` : ''} (${d.buyerSent})`),
      },
      callsList: calls,
    }
    if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2))
    const { callsList: _c, ...head } = report
    console.log(JSON.stringify(head, null, 1))
    expect(SEASONS).toBeGreaterThan(0)
  }, Number(process.env.AP_TIMEOUT_MS ?? 7_200_000))
})
