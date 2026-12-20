/**
 * TRADING AUDIT — measures the whole trade market for docs/TRADING-AUDIT.md.
 *
 * Part A (TA_RUN=1): plays the autopilot on the imported 32-club league (the
 * vanilla league when the mod database is absent) and books every AI-to-AI
 * deal as it closes: month, window, the aiMarket shape and our own read of it
 * (rental / futures-for-vet / hockey / cap dump / retained / pick swap), both
 * clubs' posture and strength rank, every moved player's age, rating, salary
 * and term, the picks, and the market value each side sent (`playerValue` /
 * `pickValue`, the one currency). Flags the deals a real GM would not make.
 * At each season's opening night and in deadline week it runs a battery of
 * user offers against every AI club through the real evaluation (fair,
 * lopsided both ways, junk-for-star, firsts-for-star, cornerstone, NTC, cap
 * break, contract dump, repeat-asking, counter consistency, buy-low/sell-high).
 *
 * Part B (TA_DESK=1): a fresh career advanced into November, then the LIVE
 * desk: `proposeTrade` → sim → what comes back (accept, counter, pass and the
 * words), whether a counter is an offer the partner itself would take, and
 * what asking the same club every day buys.
 *
 * Excluded from the normal suite (it sims minutes). Run on demand:
 *   TA_RUN=1 AP_SEASONS=3 AP_SEED=2029 TA_OUT=<file.json> \
 *     npx vitest run src/engine/audit/tradingAudit.harness.test.ts --no-file-parallelism
 *   TA_DESK=1 AP_SEED=2029 npx vitest run src/engine/audit/tradingAudit.harness.test.ts
 *
 * Pure observation over the real Career: it reads private members through
 * `any` and never changes a rule.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import { ratedOverall } from '@engine/ratings/composites'
import { pickValue, playerValue, rosterCapUsed } from '@engine/league/trades'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

const SEED = Number(process.env.AP_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 3)
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
const OUT = process.env.TA_OUT ?? ''

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    return { data: loadModDatabase(db, { seed: SEED }), source: 'imported 32-club league' }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla generated league' }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function monthOf(c: any): string {
  const d = String(c.getDashboard().date ?? '')
  const iso = /^(\d{4})-(\d{2})/.exec(d)
  if (iso) return MONTHS[Number(iso[2]) - 1] ?? d
  return /[A-Z][a-z]{2}/.exec(d)?.[0] ?? d
}
const r1 = (n: number): number => Math.round(n * 10) / 10
const median = (xs: number[]): number => {
  if (xs.length === 0) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]!
}
const tally = <T>(xs: T[], key: (x: T) => string): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const x of xs) out[key(x)] = (out[key(x)] ?? 0) + 1
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]))
}

interface MovedPlayer { name: string; pos: string; ovr: number; age: number; salary: number; years: number; value: number }
interface DealRow {
  year: number; month: string; window: string; shape: string; kind: string
  seller: string; sellerPosture: string; sellerRank: number
  buyer: string; buyerPosture: string; buyerRank: number
  out: MovedPlayer[]; back: MovedPlayer[]; prospects: number
  picksToSeller: string[]; picksToBuyer: string[]
  sellerSent: number; buyerSent: number; retained: number
  flags: string[]
}

function moved(p: any): MovedPlayer {
  return { name: p.name, pos: p.position, ovr: ratedOverall(p), age: p.age, salary: r1(p.contract.salary / 1e6), years: p.contract.yearsRemaining, value: r1(playerValue(p)) }
}

/** Our own read of what kind of trade it is (independent of aiMarket's label). */
function kindOf(d: DealRow, windowName: string): string {
  if (d.shape === 'capDump') return 'capDump'
  if (d.out.length === 0 && d.back.length === 0) return 'pickSwap'
  if (d.out.length > 0 && d.back.length > 0) return d.out.some((p) => p.pos === 'G') || d.back.some((p) => p.pos === 'G') ? 'hockey(goalie)' : 'hockey'
  const vet = d.out[0]!
  if (windowName !== 'offseason' && vet.years <= 1) return 'rental'
  return 'futuresForVet'
}

function flagsOf(d: DealRow): string[] {
  const f: string[] = []
  const lo = Math.min(d.sellerSent, d.buyerSent)
  const hi = Math.max(d.sellerSent, d.buyerSent)
  if (hi >= 8 && lo < hi * 0.5) f.push(`lopsided ${r1(d.sellerSent)} for ${r1(d.buyerSent)}`)
  const star = d.out.find((p) => p.ovr >= 82 && p.age <= 30)
  if (star && d.back.length === 0) f.push(`star for futures: ${star.name} ${star.ovr}`)
  if (d.buyerPosture === 'rebuild' && d.out.some((p) => p.age >= 31 && p.years >= 2)) f.push('rebuilder buys old vet with term')
  if (d.buyerPosture === 'rebuild' && d.kind === 'rental') f.push('rebuilder buys a rental')
  if (d.sellerPosture === 'contend' && d.window === 'deadlineDay' && d.out.some((p) => p.ovr >= 80) && d.back.length === 0) f.push('contender sells a top player at the deadline')
  if (d.shape !== 'capDump' && d.out.some((p) => p.value < 0) && d.picksToBuyer.length === 0) f.push('negative contract moved with no sweetener')
  return f
}

/* ─────────────────────────── the user battery ─────────────────────────── */

interface BatteryRow { scenario: string; partner: string; posture: string; verdict: string; code: string; message: string; give: number; get: number }

function userAssets(c: any): { players: any[]; picks: any[] } {
  const user = c.userTeamId
  const draftDone = c.phase === 'offseason' && c.offseason && c.offseason.stage !== 'draft' && c.offseason.stage !== 'awards'
  const picks = c.picks.filter((p: any) => p.ownerTeamId === user && !(draftDone && p.year === c.year + 1))
  const players = c.userTeam.roster.map((id: any) => c.resolve(id)).filter((p: any) => !p.contract.noTradeClause)
  return { players, picks }
}

function runBattery(c: any, label: string): { label: string; rows: BatteryRow[]; repeat: any; counters: any; arbitrage: any; shortfall: any; liveByScenario: any } {
  const rows: BatteryRow[] = []
  // The battery measures the PARTNER's side; the autopilot club is often
  // capped out, which would turn every counter into "shed salary first".
  const ownOverage = c.userTradeOverage
  c.userTradeOverage = (): number => -1
  try { return runBatteryInner(c, label, rows) } finally { c.userTradeOverage = ownOverage }
}

function runBatteryInner(c: any, label: string, rows: BatteryRow[]): { label: string; rows: BatteryRow[]; repeat: any; counters: any; arbitrage: any; shortfall: any; liveByScenario: any } {
  const ranks = c.strengthRanks()
  const user = c.userTeamId
  const teams = c.data.league.teams.filter((t: any) => t !== user)
  const pv = (pk: any): number => pickValue(pk, { year: c.year })
  const { players: myPlayers, picks: myPicks } = userAssets(c)
  const mySkaters = myPlayers.filter((p: any) => p.position !== 'G')
  const myStarterG = myPlayers.filter((p: any) => p.position === 'G').sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a))[0]
  const assets = [
    ...myPicks.map((pk: any) => ({ v: pv(pk), pick: pk })),
    ...mySkaters.map((p: any) => ({ v: playerValue(p), player: p })),
  ].filter((a) => a.v > 0)
  /** A package of the user's assets near `target` market value: the single
   *  closest asset, else the best pair. */
  const near = (target: number): { players: any[]; picks: any[]; v: number } => {
    let best: any[] = []
    let bestErr = Infinity
    for (const a of assets) { const e = Math.abs(a.v - target); if (e < bestErr) { bestErr = e; best = [a] } }
    for (let i = 0; i < assets.length; i++) for (let j = i + 1; j < assets.length; j++) {
      const e = Math.abs(assets[i]!.v + assets[j]!.v - target)
      if (e < bestErr * 0.8) { bestErr = e; best = [assets[i], assets[j]] }
    }
    return { players: best.filter((a) => a.player).map((a) => a.player), picks: best.filter((a) => a.pick).map((a) => a.pick), v: best.reduce((s, a) => s + a.v, 0) }
  }
  const rngSeq = { n: 0 }
  const rng = (k = rngSeq.n++): any => c.rngFor(99_101, c.currentDay, c.year, k)
  const ask = (partner: any, give: any, receive: any, k?: number): any =>
    c.evaluateUserProposal(partner, { players: give.players, picks: give.picks }, { players: receive.players, picks: receive.picks ?? [] }, rng(k), new Set<string>(), new Set<string>())
  const book = (scenario: string, t: any, posture: string, r: any, give: number, get: number): void => {
    rows.push({ scenario, partner: t.abbreviation, posture, verdict: r.verdict, code: r.code ?? '-', message: String(r.message ?? '').slice(0, 220), give: r1(give), get: r1(get) })
  }
  const repeat = { underpayTried: 0, underpayEverAccepted: 0, fairTried: 0, fairFlips: 0 }
  const liveByScenario: Record<string, Record<string, number>> = {}
  const shortfall = { tried: 0, closable: 0, additionAccepted: 0, ratios: [] as number[], costShare: [] as Array<{ scenario: string; share: number; code: string }>, legacyTried: 0, legacyAccepted: 0 }
  const counters = { tried: 0, buildable: 0, partnerTakesOwnCounter: 0, counterTouchesStarterG: 0, counterAddsCoreSkater: 0, samples: [] as string[] }
  const firsts = myPicks.filter((p: any) => p.round === 1).sort((a: any, b: any) => a.year - b.year)
  const second = myPicks.find((p: any) => p.round === 2)
  const junkPicks = myPicks.filter((p: any) => p.round >= 4)
  const junkSkaters = [...mySkaters].sort((a: any, b: any) => playerValue(a) - playerValue(b)).filter((p: any) => playerValue(p) > 0).slice(0, 3)
  const worst = [...mySkaters].filter((p: any) => p.contract.yearsRemaining >= 2).sort((a: any, b: any) => playerValue(a) - playerValue(b))[0]
  const priciest = [...mySkaters].sort((a: any, b: any) => b.contract.salary - a.contract.salary)[0]
  const myCoreIds = new Set([...mySkaters].sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a)).slice(0, 6).map((p: any) => p.id as string))

  // Buy-low / sell-high: the cheapest pick package a rebuilder takes for a
  // good veteran, against the most a contender pays for the same man.
  const ladder = [...myPicks].sort((a: any, b: any) => pv(a) - pv(b))
  const arbitrage = { probed: 0, spreads: [] as Array<{ name: string; buy: number; sell: number; to: string }> }
  const contenders = teams.filter((tid: any) => c.clubPostureFor(tid, ranks).posture === 'contend').map((tid: any) => c.data.teams.get(tid))

  for (const tid of teams) {
    const t = c.data.teams.get(tid)
    const posture = c.clubPostureFor(tid, ranks).posture
    const roster = t.roster.map((id: any) => c.resolve(id))
    const tradeable = roster.filter((p: any) => !p.contract.noTradeClause)
    const mid = tradeable.filter((p: any) => p.position !== 'G' && playerValue(p) >= 12 && playerValue(p) <= 35)
      .sort((a: any, b: any) => Math.abs(playerValue(a) - 20) - Math.abs(playerValue(b) - 20))[0]
    const star = tradeable.filter((p: any) => p.position !== 'G' && ratedOverall(p) >= 82).sort((a: any, b: any) => playerValue(b) - playerValue(a))[0]
    const corner = tradeable.filter((p: any) => p.position !== 'G' && p.age <= 23).sort((a: any, b: any) => playerValue(b) - playerValue(a))[0]
    const ntc = roster.find((p: any) => p.contract.noTradeClause)
    if (mid) {
      const v = playerValue(mid)
      for (const [name, mult] of [['fair 1.0x', 1.0], ['overpay 1.5x', 1.5], ['underpay 0.6x', 0.6]] as const) {
        const g = near(v * mult)
        if (g.v <= 0) continue
        const r = ask(t, g, { players: [mid] })
        book(name, t, posture, r, g.v, v)
        // What the GM actually hears when he makes the call (proposeTrade runs
        // the near-miss rule on top of the evaluation, where the build has it).
        const live = typeof c.nearMissCounter === 'function' ? c.nearMissCounter(t.id, { players: g.players, picks: g.picks }, { players: [mid], picks: [] }, v, r) : r
        const lv = (liveByScenario[name] ??= {})
        lv[live.verdict] = (lv[live.verdict] ?? 0) + 1
        // Every near-miss on value: what the stated gap is, what it actually
        // takes (the counter the desk would table), and whether that is a yes.
        if (r.verdict !== 'accept' && r.counterAskValue > 0 && (r.code === 'value' || r.code === 'class')) {
          shortfall.tried++
          // The pre-2026-12-20 counter, for comparison: the smallest single
          // asset whose MARKET value covers the stated gap.
          const legacy = assets.filter((a) => a.v >= r.counterAskValue && !g.players.includes((a as any).player) && !g.picks.includes((a as any).pick)).sort((a, b) => a.v - b.v)[0] as any
          if (legacy) {
            shortfall.legacyTried++
            const give1 = { players: [...g.players, ...(legacy.player ? [legacy.player] : [])], picks: [...g.picks, ...(legacy.pick ? [legacy.pick] : [])] }
            if (ask(t, give1, { players: [mid] }, 7100).verdict === 'accept') shortfall.legacyAccepted++
          }
          const add = c.selectCounterAssets(t.id, { players: g.players, picks: g.picks }, { players: [mid], picks: [] }, r.counterAskValue)
          if (add && add.length) {
            shortfall.closable++
            const total = add.reduce((s2: number, a: any) => s2 + a.value, 0)
            shortfall.ratios.push(total / r.counterAskValue)
            shortfall.costShare.push({ scenario: name, share: total / v, code: r.code })
            const give2 = { players: [...g.players, ...add.filter((a: any) => a.player).map((a: any) => a.player)], picks: [...g.picks, ...add.filter((a: any) => a.pick).map((a: any) => a.pick)] }
            if (ask(t, give2, { players: [mid] }, 7100).verdict === 'accept') shortfall.additionAccepted++
          }
        }
        if (name === 'fair 1.0x') {
          repeat.fairTried++
          const vs = new Set<string>()
          for (let k = 0; k < 8; k++) vs.add(ask(t, g, { players: [mid] }, 5000 + k).verdict)
          if (vs.size > 1) repeat.fairFlips++
          // The counter the desk would table, and whether he takes his own counter.
          if (r.verdict === 'counter' && r.counterAskValue > 0) {
            counters.tried++
            const add = c.selectCounterAssets(t.id, { players: g.players, picks: g.picks }, { players: [mid], picks: [] }, r.counterAskValue)
            if (add) {
              counters.buildable++
              const give2 = { players: [...g.players, ...add.filter((a: any) => a.player).map((a: any) => a.player)], picks: [...g.picks, ...add.filter((a: any) => a.pick).map((a: any) => a.pick)] }
              const r2 = ask(t, give2, { players: [mid] }, 7000)
              if (r2.verdict === 'accept') counters.partnerTakesOwnCounter++
              if (add.some((a: any) => a.player && myStarterG && a.player.id === myStarterG.id)) counters.counterTouchesStarterG++
              if (add.some((a: any) => a.player && myCoreIds.has(a.player.id as string))) counters.counterAddsCoreSkater++
              if (counters.samples.length < 8) counters.samples.push(`${t.abbreviation}: gap ${r1(r.counterAskValue)} -> adds ${add.map((a: any) => a.player ? `${a.player.name} (${r1(a.value)})` : `${a.pick.year} R${a.pick.round} (${r1(a.value)})`).join(' + ')} -> ${r2.verdict}${r2.verdict !== 'accept' ? ` [${r2.code}]` : ''}`)
            }
          }
        }
        if (name === 'underpay 0.6x') {
          repeat.underpayTried++
          for (let k = 0; k < 10; k++) if (ask(t, g, { players: [mid] }, 6000 + k).verdict === 'accept') { repeat.underpayEverAccepted++; break }
        }
      }
    }
    if (star) {
      const v = playerValue(star)
      if (junkSkaters.length + junkPicks.length > 0) {
        const g = { players: junkSkaters, picks: junkPicks }
        book('junk-for-star', t, posture, ask(t, g, { players: [star] }), junkSkaters.reduce((s: number, p: any) => s + playerValue(p), 0) + junkPicks.reduce((s: number, p: any) => s + pv(p), 0), v)
      }
      if (firsts.length >= 2 && second) {
        const g = { players: [], picks: [firsts[0], firsts[1], second] }
        book('two 1sts + 2nd for star', t, posture, ask(t, g, { players: [star] }), pv(firsts[0]) + pv(firsts[1]) + pv(second), v)
      }
    }
    if (corner && playerValue(corner) >= 25) {
      const v = playerValue(corner)
      const g = near(v * 2)
      book('cornerstone at 2x', t, posture, ask(t, g, { players: [corner] }), g.v, v)
    }
    if (ntc) {
      const v = playerValue(ntc)
      const g = near(Math.max(5, v * 1.3))
      book('NTC target 1.3x', t, posture, ask(t, g, { players: [ntc] }), g.v, v)
    }
    const space = t.finances.salaryCap - rosterCapUsed(t, c.data.players)
    if (priciest && space < priciest.contract.salary - 1e6) {
      const cheap = tradeable.filter((p: any) => p.position !== 'G').sort((a: any, b: any) => a.contract.salary - b.contract.salary)[0]
      if (cheap) book('cap break (our priciest for their cheapest)', t, posture, ask(t, { players: [priciest], picks: [] }, { players: [cheap] }), playerValue(priciest), playerValue(cheap))
    }
    if (worst && space > worst.contract.salary + 1e6) {
      book(`dump for nothing (${worst.name} ${ratedOverall(worst)} $${r1(worst.contract.salary / 1e6)}Mx${worst.contract.yearsRemaining})`.replace(/\(.*\)/, '(worst contract)'), t, posture, ask(t, { players: [worst], picks: [] }, { players: [] }), playerValue(worst), 0)
      if (second) book('dump + 2nd', t, posture, ask(t, { players: [worst], picks: [second] }, { players: [] }), playerValue(worst) + pv(second), 0)
    }
    // Arbitrage: a rebuilder's good veteran.
    if (posture === 'rebuild') {
      const vet = tradeable.filter((p: any) => p.position !== 'G' && ratedOverall(p) >= 78 && p.age >= 27).sort((a: any, b: any) => playerValue(b) - playerValue(a))[0]
      if (vet && contenders.length > 0) {
        arbitrage.probed++
        let buy = -1
        for (let i = 0; i < ladder.length && buy < 0; i++) for (let j = i; j < ladder.length; j++) {
          const pk = i === j ? [ladder[i]] : [ladder[i], ladder[j]]
          if (ask(t, { players: [], picks: pk }, { players: [vet] }, 8000).verdict === 'accept') { buy = pk.reduce((s: number, p: any) => s + pv(p), 0); break }
        }
        let sell = 0
        let to = ''
        for (const ct of contenders) {
          const theirPicks = c.picks.filter((p: any) => p.ownerTeamId === ct.id).sort((a: any, b: any) => pv(b) - pv(a))
          for (let n = Math.min(4, theirPicks.length); n >= 1; n--) {
            const pk = theirPicks.slice(0, n)
            const val = pk.reduce((s: number, p: any) => s + pv(p), 0)
            if (val <= sell) continue
            if (ask(ct, { players: [vet], picks: [] }, { players: [], picks: pk }, 8100).verdict === 'accept') { sell = val; to = ct.abbreviation; break }
          }
        }
        if (buy > 0) arbitrage.spreads.push({ name: `${vet.name} ${ratedOverall(vet)} (${vet.age}) ${t.abbreviation}`, buy: r1(buy), sell: r1(sell), to })
      }
    }
  }
  return { label, rows, repeat, counters, arbitrage, liveByScenario, shortfall: { tried: shortfall.tried, legacyTried: shortfall.legacyTried, legacyAccepted: shortfall.legacyAccepted, closable: shortfall.closable, additionAccepted: shortfall.additionAccepted, medianActualOverStated: r1(median(shortfall.ratios) * 100) / 100, costShareOfTarget: Object.fromEntries(['fair 1.0x', 'overpay 1.5x', 'underpay 0.6x'].map((k) => { const xs = shortfall.costShare.filter((x) => x.scenario === k).map((x) => x.share).sort((a, b) => a - b); return [k, xs.length ? { n: xs.length, p25: r1(xs[Math.floor(xs.length / 4)]! * 100) / 100, p50: r1(xs[Math.floor(xs.length / 2)]! * 100) / 100, p75: r1(xs[Math.floor(xs.length * 3 / 4)]! * 100) / 100 } : null] })) } }
}

function summariseBattery(b: ReturnType<typeof runBattery>): any {
  const byScenario: Record<string, Record<string, number>> = {}
  for (const r of b.rows) {
    const s = (byScenario[r.scenario] ??= {})
    s[r.verdict] = (s[r.verdict] ?? 0) + 1
  }
  const codes: Record<string, Record<string, number>> = {}
  for (const r of b.rows) { const s = (codes[r.scenario] ??= {}); s[r.code] = (s[r.code] ?? 0) + 1 }
  const silent = b.rows.filter((r) => r.verdict !== 'accept' && r.message.trim().length < 10).length
  const fairRejectsByPosture = tally(b.rows.filter((r) => r.scenario === 'fair 1.0x' && r.verdict === 'reject'), (r) => r.posture)
  const sampleMsgs: Record<string, string[]> = {}
  for (const r of b.rows) {
    const s = (sampleMsgs[r.scenario] ??= [])
    if (s.length < 3 && !s.includes(r.message)) s.push(`${r.partner} ${r.verdict}: ${r.message}`)
  }
  const spreads = b.arbitrage.spreads
  return {
    label: b.label, byScenario, codes, silentRefusals: silent, fairRejectsByPosture,
    repeat: b.repeat, counters: b.counters, shortfall: b.shortfall, liveByScenario: b.liveByScenario,
    arbitrage: { probed: b.arbitrage.probed, bought: spreads.length, profitable: spreads.filter((s: any) => s.sell > s.buy * 1.15).length, spreads: spreads.slice(0, 10) },
    sampleMsgs,
  }
}

/* ─────────────────────────────── Part A ─────────────────────────────── */

describe.skipIf(!process.env.TA_RUN)('trading audit: AI market + user battery over autopilot seasons', () => {
  it(`plays ${SEASONS} season(s)`, () => {
    const { data, source } = loadLeague()
    const teamIdx = process.env.AP_TEAM != null ? Number(process.env.AP_TEAM) : Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    const c = career as any
    const deals: DealRow[] = []
    const userTrades: Array<{ year: number; month: string }> = []
    const book = c.telemetry.trade.bind(c.telemetry)
    c.telemetry.trade = (year: number, a: any): void => {
      book(year, a)
      if (!a.aiAi) userTrades.push({ year, month: monthOf(c) })
    }
    const whys: Record<string, number> = {}
    c.marketDiagnostics = (r: string): void => { const k = r.split(':')[0]!; whys[k] = (whys[k] ?? 0) + 1 }
    const exec = c.executeAiAiDeal.bind(c)
    c.executeAiAiDeal = (d: any, day: number, hint?: string): void => {
      const ranks = c.strengthRanks()
      const seller = c.data.teams.get(d.sellerTeamId)
      const buyer = c.data.teams.get(d.buyerTeamId)
      const pv = (pk: any): number => pickValue(pk, { year: c.year })
      const outP = d.playerIds.map((id: any) => c.resolve(id))
      const backP = (d.buyerPlayerIds ?? []).map((id: any) => c.resolve(id))
      const prosP = (d.prospectIds ?? []).map((id: any) => c.resolve(id))
      const window = c.phase === 'offseason' ? 'offseason' : hint ?? (day === c.deadlineDay ? 'deadlineDay' : 'inSeason')
      const row: DealRow = {
        year: c.year, month: monthOf(c), window, shape: d.shape ?? '?', kind: '',
        seller: seller?.abbreviation ?? '?', sellerPosture: c.clubPostureFor(d.sellerTeamId, ranks).posture, sellerRank: ranks.get(d.sellerTeamId as string) ?? -1,
        buyer: buyer?.abbreviation ?? '?', buyerPosture: c.clubPostureFor(d.buyerTeamId, ranks).posture, buyerRank: ranks.get(d.buyerTeamId as string) ?? -1,
        out: outP.map(moved), back: backP.map(moved), prospects: prosP.length,
        picksToSeller: (d.picks ?? []).map((p: any) => `${p.year} R${p.round}`),
        picksToBuyer: (d.sellerPicks ?? []).map((p: any) => `${p.year} R${p.round}`),
        sellerSent: r1(outP.reduce((s: number, p: any) => s + playerValue(p), 0) + (d.sellerPicks ?? []).reduce((s: number, p: any) => s + pv(p), 0)),
        buyerSent: r1([...backP, ...prosP].reduce((s: number, p: any) => s + playerValue(p), 0) + (d.picks ?? []).reduce((s: number, p: any) => s + pv(p), 0)),
        retained: r1((d.retainedAmount ?? 0) / 1e6),
        flags: [],
      }
      row.kind = kindOf(row, window)
      row.flags = flagsOf(row)
      deals.push(row)
      exec(d, day, hint)
    }
    const batteries: any[] = []
    let openedYear = -1
    let deadlineYear = -1
    const trace = runAutopilot(career, {
      seasons: SEASONS, source,
      onStep: () => {
        if (c.phase !== 'regularSeason') return
        if (c.currentDay >= 1 && openedYear !== c.year) { openedYear = c.year; batteries.push(summariseBattery(runBattery(c, `opening ${c.year}`))) }
        if (c.currentDay >= c.deadlineDay - 4 && c.currentDay < c.deadlineDay && deadlineYear !== c.year) { deadlineYear = c.year; batteries.push(summariseBattery(runBattery(c, `deadline week ${c.year}`))) }
      },
    })
    const played = trace.meta.seasonsPlayed
    const per = (n: number): number => r1(n / Math.max(1, played))
    const years = [...new Set(deals.map((d) => d.year))].sort()
    const allMoved = deals.flatMap((d) => [...d.out, ...d.back])
    const report = {
      source, seed: SEED, seasons: played,
      ai: {
        total: deals.length, perSeason: per(deals.length),
        byYear: Object.fromEntries(years.map((y) => [y, deals.filter((d) => d.year === y).length])),
        byMonth: tally(deals, (d) => d.month),
        byWindow: tally(deals, (d) => d.window),
        byShape: tally(deals, (d) => d.shape),
        byKind: tally(deals, (d) => d.kind),
        byKindAndWindow: tally(deals, (d) => `${d.kind}/${d.window}`),
        sellerPosture: tally(deals, (d) => d.sellerPosture),
        buyerPosture: tally(deals, (d) => d.buyerPosture),
        rentalBuyers: tally(deals.filter((d) => d.kind === 'rental'), (d) => d.buyerPosture),
        rentalSellers: tally(deals.filter((d) => d.kind === 'rental'), (d) => d.sellerPosture),
        medianSellerRank: median(deals.map((d) => d.sellerRank)), medianBuyerRank: median(deals.map((d) => d.buyerRank)),
        movedPlayers: allMoved.length,
        movedAgeMedian: median(allMoved.map((p) => p.age)),
        movedOvrMedian: median(allMoved.map((p) => p.ovr)),
        moved80plus: allMoved.filter((p) => p.ovr >= 80).length,
        movedExpiring: allMoved.filter((p) => p.years <= 1).length,
        picksMoved: deals.reduce((s, d) => s + d.picksToSeller.length + d.picksToBuyer.length, 0),
        firstsMoved: deals.reduce((s, d) => s + [...d.picksToSeller, ...d.picksToBuyer].filter((x) => x.endsWith('R1')).length, 0),
        retainedDeals: deals.filter((d) => d.retained > 0).length,
        valueRatioMedian: r1(median(deals.filter((d) => d.sellerSent > 0).map((d) => d.buyerSent / d.sellerSent)) * 100) / 100,
        playerForPlayer: deals.filter((d) => d.out.length > 0 && d.back.length > 0).length,
        flagged: deals.filter((d) => d.flags.length > 0).length,
        flagTally: tally(deals.flatMap((d) => d.flags.map((f) => f.split(':')[0]!.replace(/[\d.]+ for [\d.]+/, 'X for Y'))), (x) => x),
        flaggedSamples: deals.filter((d) => d.flags.length > 0).slice(0, 25).map((d) => `${d.year} ${d.month} ${d.seller}(${d.sellerPosture})->${d.buyer}(${d.buyerPosture}) ${d.out.map((p) => `${p.pos} ${p.name} ${p.ovr} a${p.age} ${p.years}y $${p.salary}M v${p.value}`).join(' + ')} for ${[...d.back.map((p) => `${p.pos} ${p.name} ${p.ovr} v${p.value}`), ...d.picksToSeller, d.prospects ? `${d.prospects} prospect` : ''].filter(Boolean).join(' + ')} | ${d.flags.join('; ')}`),
        emptyAttempts: Object.fromEntries(Object.entries(whys).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, per(v)])),
      },
      user: { tradesByAutopilot: userTrades.length, byMonth: tally(userTrades, (t) => t.month) },
      batteries,
      deals,
    }
    if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2))
    const { deals: _d, ...head } = report
    console.log(JSON.stringify(head, null, 1))
    expect(played).toBeGreaterThan(0)
  }, Number(process.env.AP_TIMEOUT_MS ?? 7_200_000))
})

/* ─────────────────────────────── Part B ─────────────────────────────── */

describe.skipIf(!process.env.TA_DESK)('trading audit: the live desk', () => {
  it('proposes, sims, and reads what comes back', () => {
    const { data } = loadLeague()
    // Default: the club with the most cap room (a capped-out club can only
    // ever hear "shed salary first", which measures the cap, not the desk).
    const roomOf = (tid: any): number => { const t = (data as any).teams.get(tid); return t.finances.salaryCap - rosterCapUsed(t, (data as any).players) }
    const teamIdx = process.env.AP_TEAM != null ? Number(process.env.AP_TEAM)
      : data.league.teams.map((tid: any, i: number) => [roomOf(tid), i] as const).sort((a, b) => b[0] - a[0])[0]![1]
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    const c = career as any
    const days = Number(process.env.TA_DESK_DAYS ?? 35)
    let guard = 0
    while (c.currentDay < days && guard++ < days * 3) {
      if (c.counterOfferGate?.()) for (const o of [...c.tradeOffers]) c.rejectTrade(o.offerId)
      career.advance(1)
    }
    const ranks = c.strengthRanks()
    const user = c.userTeamId
    const teams = c.data.league.teams.filter((t: any) => t !== user)
    const { players: myPlayers, picks: myPicks } = userAssets(c)
    const pv = (pk: any): number => pickValue(pk, { year: c.year })
    const assets = [...myPicks.map((pk: any) => ({ v: pv(pk), pick: pk })), ...myPlayers.filter((p: any) => p.position !== 'G').map((p: any) => ({ v: playerValue(p), player: p }))].filter((a) => a.v > 0)
    const room = (): number => c.userTeam.finances.salaryCap - rosterCapUsed(c.userTeam, c.data.players)
    /** Closest single asset to `target`; when the incoming salary does not fit
     *  our cap, a salary-matching skater leads and a pick fills the value. */
    const near = (target: number, incomingSalary = 0): any => {
      const short = incomingSalary - room()
      if (short > 0) {
        const match = myPlayers.filter((p: any) => p.position !== 'G' && p.contract.salary >= short && playerValue(p) <= target * 1.1)
          .sort((a: any, b: any) => playerValue(b) - playerValue(a))[0]
        if (match) {
          const rest = target - playerValue(match)
          const pk = rest > 2 ? [...myPicks].sort((a: any, b: any) => Math.abs(pv(a) - rest) - Math.abs(pv(b) - rest))[0] : undefined
          return { players: [match], picks: pk ? [pk] : [], v: playerValue(match) + (pk ? pv(pk) : 0) }
        }
      }
      const a: any = [...assets].sort((x, y) => Math.abs(x.v - target) - Math.abs(y.v - target))[0]
      return { players: a?.player ? [a.player] : [], picks: a?.pick ? [a.pick] : [], v: a?.v ?? 0 }
    }
    const log: any[] = []
    // The news list is capped (old items fall off the front), so "new" is by id.
    const seen = new Set<string>((c.news as any[]).map((x) => x.id))
    const fresh = (tid: any): string[] => {
      const out: string[] = []
      for (const x of c.news as any[]) {
        if (seen.has(x.id)) continue
        seen.add(x.id)
        if (x.teamId === (tid as string) && x.category === 'trade') out.push(`${x.headline}: ${String(x.body).slice(0, 200)}`)
      }
      return out
    }
    // 1) One fair and one 0.8x offer to six clubs, then a few days for answers.
    const targets: Array<{ t: any; p: any; posture: string }> = []
    for (const tid of teams) {
      const t = c.data.teams.get(tid)
      const p = t.roster.map((id: any) => c.resolve(id)).filter((x: any) => !x.contract.noTradeClause && x.position !== 'G' && playerValue(x) >= 10 && playerValue(x) <= 30)
        .sort((a: any, b: any) => Math.abs(playerValue(a) - 18) - Math.abs(playerValue(b) - 18))[0]
      if (p) targets.push({ t, p, posture: c.clubPostureFor(tid, ranks).posture })
    }
    const pickTargets = targets.slice(0, 8)
    for (const [i, { t, p, posture }] of pickTargets.entries()) {
      const mult = i % 2 === 0 ? 1.0 : 0.8
      const g = near(playerValue(p) * mult, p.contract.salary)
      const proposal = { partnerTeamId: t.id, givePlayerIds: g.players.map((x: any) => x.id), givePickIds: g.picks.map((x: any) => c.pickId(x)), receivePlayerIds: [p.id], receivePickIds: [] }
      let r: any
      try { r = career.proposeTrade(proposal as any) } catch (e) { r = { verdict: 'error', message: String(e) } }
      const before = c.tradeOffers.length
      let waited = 0
      while (waited < 4 && c.pendingTrades.length > 0) { career.advance(1); waited++ }
      const counter = c.tradeOffers.slice(before).find((o: any) => o.counter && o.partnerTeamId === t.id) ?? c.tradeOffers.find((o: any) => o.counter && o.partnerTeamId === t.id)
      let counterCheck = ''
      if (counter) {
        const same = counter.userGivesPlayerIds.length === proposal.givePlayerIds.length && counter.userGivesPicks.length === proposal.givePickIds.length
        const give = { players: counter.userGivesPlayerIds.map((id: any) => c.resolve(id)), picks: counter.userGivesPicks }
        const recv = { players: counter.userReceivesPlayerIds.map((id: any) => c.resolve(id)), picks: counter.userReceivesPicks }
        const re = c.evaluateUserProposal(t, give, recv, c.rngFor(99_201, c.currentDay), new Set(), new Set())
        counterCheck = `${same ? 'SAME AS OFFER' : 'adds ' + (counter.userGivesPlayerIds.length - proposal.givePlayerIds.length) + 'p/' + (counter.userGivesPicks.length - proposal.givePickIds.length) + 'pk'}; partner re-judges its own counter: ${re.verdict}${re.verdict !== 'accept' ? ` (${re.code})` : ''}`
        c.rejectTrade(counter.offerId)
      }
      const executed = c.userTeam.roster.includes(p.id)
      log.push({ step: 'offer', partner: t.abbreviation, posture, target: `${p.name} ${ratedOverall(p)} v${r1(playerValue(p))}`, offered: `${mult}x v${r1(g.v)}`, answer: r.verdict === 'pending' ? (executed ? 'pending -> DEAL' : counter ? 'pending -> COUNTER' : 'pending -> no deal') : r.verdict, message: r.message, after: fresh(t.id).slice(0, 4), counterCheck })
      for (const o of [...c.tradeOffers]) if (o.counter) c.rejectTrade(o.offerId)
    }
    // 2) Asking the same club every day with a 0.85x offer: does the answer move, and what does it cost?
    const persist = targets[targets.length - 1]
    if (persist) {
      const { t, p } = persist
      const g = near(playerValue(p) * 0.75, p.contract.salary)
      const rel0 = c.relationshipWith?.(t.id as string)
      const answers: string[] = []
      for (let d = 0; d < 8; d++) {
        const proposal = { partnerTeamId: t.id, givePlayerIds: g.players.map((x: any) => x.id), givePickIds: g.picks.map((x: any) => c.pickId(x)), receivePlayerIds: [p.id], receivePickIds: [] }
        let r: any
        try { r = career.proposeTrade(proposal as any) } catch (e) { r = { verdict: 'error', message: String(e) } }
        answers.push(`${r.verdict}: ${String(r.message).slice(0, 110)}`)
        if (r.verdict === 'pending') { let w = 0; while (w < 4 && c.pendingTrades.length > 0) { career.advance(1); w++ } } else career.advance(1)
        for (const x of fresh(t.id)) answers.push(`  news: ${x.slice(0, 170)}`)
        const co = c.tradeOffers.find((o: any) => o.counter && o.partnerTeamId === t.id)
        if (co) { answers.push(`  -> counter on desk: gives ${co.userGivesPlayerIds.length}p + ${co.userGivesPicks.length}pk`); c.rejectTrade(co.offerId) }
        if (c.userTeam.roster.includes(p.id)) { answers.push('  -> DEAL DONE'); break }
      }
      log.push({ step: 'persist', partner: t.abbreviation, target: p.name, offered: r1(g.v), value: r1(playerValue(p)), relationship: `${rel0} -> ${c.relationshipWith?.(t.id as string)}`, answers })
    }
    // 3) What the desk shows for one fair package (the draft read).
    const first = targets[0]
    if (first) {
      const g = near(playerValue(first.p), first.p.contract.salary)
      const draft = career.evaluateTradeDraft({ partnerTeamId: first.t.id, givePlayerIds: g.players.map((x: any) => x.id), givePickIds: g.picks.map((x: any) => c.pickId(x)), receivePlayerIds: [first.p.id], receivePickIds: [] } as any)
      const { give: _g, receive: _r, ...rest } = draft as any
      log.push({ step: 'desk', draft: rest })
    }
    const out = { seed: SEED, club: c.userTeam.abbreviation, day: c.currentDay, userCapRoom: r1(room() / 1e6), log }
    if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 2))
    console.log(JSON.stringify(out, null, 1))
    expect(log.length).toBeGreaterThan(0)
  }, 1_800_000)
})
