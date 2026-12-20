/**
 * CONTRACTS AUDIT — measures the contract market for docs/CONTRACTS-AUDIT.md.
 *
 * Part A (CA_RUN=1): plays the autopilot on the imported 32-club league (the
 * vanilla league when the mod database is absent) and books every new
 * contract as it appears, by diffing every NHL and farm roster after each
 * step: re-sign (RFA/UFA), free agent (and the market day he signed), entry
 * level, extension, offer sheet. On each opening night it photographs the
 * league's books (AAV against overall, age and position, term, payroll shape,
 * cap compliance, unsigned men still on the market). At each June window and
 * on July 1 it runs the USER battery on a clone of the career (so nothing it
 * does touches the run): the negotiation room and the window offer across a
 * range of offers (lowball to overpay, short and long term, a clause), the
 * repeat-ask and ladder exploits, and standing offers to the top free agents.
 *
 * Excluded from the normal suite (it sims minutes). Run on demand:
 *   CA_RUN=1 AP_SEASONS=3 AP_SEED=2029 AP_MOD_DB=<db.json> CA_OUT=<file.json> \
 *     npx vitest run src/engine/audit/contractsAudit.harness.test.ts --no-file-parallelism
 *
 * Pure observation over the real Career: it reads private members through
 * `any` and never changes a rule (the battery only stubs its own clone).
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { askTerms, capFloorFor, capUsedFor, contractStatus, ownClubAsk } from '@engine/league/contracts'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

const SEED = Number(process.env.AP_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 3)
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
const OUT = process.env.CA_OUT ?? ''

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    return { data: loadModDatabase(db, { seed: SEED }), source: 'imported 32-club league' }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla generated league' }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const r1 = (n: number): number => Math.round(n * 10) / 10
const r2 = (n: number): number => Math.round(n * 100) / 100
const median = (xs: number[]): number => {
  if (xs.length === 0) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]!
}
const pct = (xs: number[], q: number): number => {
  if (xs.length === 0) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(s.length * q))]!
}
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const tally = <T>(xs: T[], key: (x: T) => string): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const x of xs) out[key(x)] = (out[key(x)] ?? 0) + 1
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]))
}
const ovrBucket = (o: number): string => (o >= 90 ? '90+' : o >= 85 ? '85-89' : o >= 80 ? '80-84' : o >= 75 ? '75-79' : o >= 70 ? '70-74' : o >= 65 ? '65-69' : '<65')
const ageBucket = (a: number): string => (a <= 21 ? '<=21' : a <= 24 ? '22-24' : a <= 27 ? '25-27' : a <= 30 ? '28-30' : a <= 34 ? '31-34' : '35+')
const OVR_ORDER = ['<65', '65-69', '70-74', '75-79', '80-84', '85-89', '90+']
const AGE_ORDER = ['<=21', '22-24', '25-27', '28-30', '31-34', '35+']

interface Snap { team: string; salary: number; expiry: number; yrs: number; elc: boolean; farm: boolean }
interface SigningRow {
  year: number; phase: string; stage: string; faDay: number; day: number
  kind: string; user: boolean; team: string; prevTeam: string
  name: string; pos: string; age: number; ovr: number; pot: number; status: string
  salary: number; capPct: number; years: number; askPct: number; prevSalary: number; clause: string
}

function where(c: any): { phase: string; stage: string; faDay: number; day: number } {
  return { phase: c.phase, stage: c.offseason?.stage ?? '-', faDay: c.offseason?.faDay ?? -1, day: c.currentDay }
}

/** Every NHL and farm contract, keyed by player. */
function snapshot(c: any): Map<string, Snap> {
  const m = new Map<string, Snap>()
  for (const tid of c.data.league.teams) {
    const t = c.data.teams.get(tid)
    if (!t) continue
    const farm = t.affiliateId ? c.data.teams.get(t.affiliateId) : undefined
    for (const team of [t, farm]) {
      if (!team) continue
      for (const id of team.roster) {
        const p = c.data.players.get(id)
        if (!p) continue
        m.set(id as string, { team: t.abbreviation, salary: p.contract.salary, expiry: p.contract.expiryYear, yrs: p.contract.yearsRemaining, elc: !!p.contract.entryLevel, farm: team !== t })
      }
    }
  }
  return m
}

/* ───────────────────────── opening-night books ───────────────────────── */

function books(c: any): any {
  const rows: Array<{ ovr: number; age: number; pos: string; capPct: number; yrs: number; term: number; status: string; name: string; team: string; salary: number; elc: boolean; clause: string }> = []
  const payroll: Array<{ team: string; pct: number; over: boolean; ltir: number; underFloor: boolean; roster: number; user: boolean }> = []
  let cap = 0
  for (const tid of c.data.league.teams) {
    const t = c.data.teams.get(tid)
    if (!t) continue
    cap = t.finances.salaryCap
    // Compliance: LTIR relief and live emergency-recall exemptions off (`ltir`
    // carries both, so the gross figure is never hidden).
    const gross = capUsedFor(t, c.data.players)
    const used = c.capComplianceUsed ? c.capComplianceUsed(t) : gross
    const relief = gross - used
    payroll.push({ team: t.abbreviation, pct: r1((used / cap) * 100), over: used > cap, ltir: r2(relief / 1e6), underFloor: used < capFloorFor(cap), roster: t.roster.length, user: tid === c.userTeamId })
    for (const id of t.roster) {
      const p = c.data.players.get(id)
      if (!p) continue
      rows.push({ ovr: ratedOverall(p), age: p.age, pos: p.position, capPct: (p.contract.salary / cap) * 100, yrs: p.contract.yearsRemaining, term: p.contract.termYears ?? 0, status: contractStatus(p), name: p.name, team: t.abbreviation, salary: p.contract.salary, elc: !!p.contract.entryLevel, clause: p.contract.clause ?? (p.contract.noTradeClause ? 'ntc' : 'none') })
    }
  }
  const byOvr: Record<string, any> = {}
  for (const b of OVR_ORDER) {
    const xs = rows.filter((r) => ovrBucket(r.ovr) === b)
    if (!xs.length) continue
    byOvr[b] = { n: xs.length, medianCapPct: r2(median(xs.map((r) => r.capPct))), p90: r2(pct(xs.map((r) => r.capPct), 0.9)), medianAge: median(xs.map((r) => r.age)) }
  }
  const byAge75: Record<string, any> = {}
  for (const b of AGE_ORDER) {
    const xs = rows.filter((r) => ageBucket(r.age) === b && r.ovr >= 75)
    if (!xs.length) continue
    byAge75[b] = { n: xs.length, medianCapPct: r2(median(xs.map((r) => r.capPct))), medianOvr: median(xs.map((r) => r.ovr)) }
  }
  const byPos80: Record<string, any> = {}
  for (const pos of ['C', 'LW', 'RW', 'D', 'G']) {
    const xs = rows.filter((r) => r.pos === pos && r.ovr >= 78)
    if (xs.length) byPos80[pos] = { n: xs.length, medianCapPct: r2(median(xs.map((r) => r.capPct))) }
  }
  // Goalies by role (the club's starter = first goalie on the depth chart, or
  // its best-rated) and rating band, against skaters of the same band.
  const gRows: Array<{ role: string; ovr: number; capPct: number; line: string }> = []
  for (const tid of c.data.league.teams) {
    const t = c.data.teams.get(tid)
    if (!t) continue
    const gs = t.roster.map((id: any) => c.data.players.get(id)).filter((p: any) => p && p.position === 'G')
      .sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a))
    const starterId = (t.lines?.goalies?.[0] && gs.some((g: any) => g.id === t.lines.goalies[0])) ? t.lines.goalies[0] : gs[0]?.id
    for (const g of gs) {
      const capPct = (g.contract.salary / cap) * 100
      const role = g.id === starterId ? 'starter' : 'backup'
      gRows.push({ role, ovr: ratedOverall(g), capPct, line: `${g.name} ${t.abbreviation} ${role} ${ratedOverall(g)} a${g.age} ${r1(capPct)}% ${g.contract.yearsRemaining}y` })
    }
  }
  const goalies: Record<string, any> = {}
  for (const role of ['starter', 'backup']) {
    const band: Record<string, any> = {}
    for (const b of OVR_ORDER) {
      const xs = gRows.filter((r) => r.role === role && ovrBucket(r.ovr) === b)
      if (xs.length) band[b] = { n: xs.length, medianCapPct: r2(median(xs.map((r) => r.capPct))), max: r2(Math.max(...xs.map((r) => r.capPct))) }
    }
    const all = gRows.filter((r) => r.role === role)
    goalies[role] = { n: all.length, medianCapPct: r2(median(all.map((r) => r.capPct))), byOvr: band }
  }
  const skaterBand: Record<string, number> = {}
  for (const b of OVR_ORDER) {
    const xs = rows.filter((r) => r.pos !== 'G' && ovrBucket(r.ovr) === b)
    if (xs.length) skaterBand[b] = r2(median(xs.map((r) => r.capPct)))
  }
  goalies.skatersByOvr = skaterBand
  goalies.goalieShareOfCap = r2(gRows.reduce((a, r) => a + r.capPct, 0) / Math.max(1, c.data.league.teams.length))
  goalies.top = [...gRows].sort((a, b) => b.capPct - a.capPct).slice(0, 10).map((r) => r.line)
  goalies.pricyBackups = gRows.filter((r) => r.role === 'backup' && r.capPct > 3).map((r) => r.line).slice(0, 10)
  // Value outliers: cheap stars and expensive depth.
  const sorted = [...rows].sort((a, b) => b.capPct - a.capPct)
  const top = sorted.slice(0, 12).map((r) => `${r.name} ${r.team} ${r.pos} ${r.ovr} a${r.age} ${r1(r.capPct)}% ${r.yrs}y`)
  const cheapStars = rows.filter((r) => r.ovr >= 84 && r.capPct < 4 && !r.elc).map((r) => `${r.name} ${r.team} ${r.ovr} a${r.age} ${r1(r.capPct)}% ${r.status}`)
  const pricyDepth = rows.filter((r) => r.ovr < 70 && r.capPct > 4).map((r) => `${r.name} ${r.team} ${r.ovr} a${r.age} ${r1(r.capPct)}% ${r.yrs}y`)
  const ap = payroll.filter((p) => !p.user)
  const unsigned = (c.faPool as any[]).map((id: any) => c.data.players.get(id)).filter((p: any) => p && !p.retiredYear && c.data.teams && ![...c.data.teams.values()].some((t: any) => t.roster.includes(p.id)))
  return {
    cap, players: rows.length,
    leagueAvgSalaryPctCap: r2(mean(rows.map((r) => r.capPct))),
    byOvr, byAge75, byPos80, goalies,
    over10pct: rows.filter((r) => r.capPct >= 10).length, over13pct: rows.filter((r) => r.capPct >= 13).length,
    top, cheapStars: cheapStars.slice(0, 12), cheapStarsN: cheapStars.length, pricyDepth: pricyDepth.slice(0, 12), pricyDepthN: pricyDepth.length,
    yearsLeftHist: tally(rows, (r) => String(Math.min(8, r.yrs))),
    age35plus: rows.filter((r) => r.age >= 35).length,
    clauses: tally(rows, (r) => r.clause),
    payroll: { medianPct: median(ap.map((p) => p.pct)), min: Math.min(...ap.map((p) => p.pct)), max: Math.max(...ap.map((p) => p.pct)), over: ap.filter((p) => p.over).map((p) => `${p.team} ${p.pct}%`), ltirClubs: ap.filter((p) => p.ltir > 0).map((p) => `${p.team} $${p.ltir}M`), underFloor: ap.filter((p) => p.underFloor).map((p) => `${p.team} ${p.pct}%`), user: payroll.find((p) => p.user)?.pct },
    unsignedAtOpening: { n70: unsigned.filter((p: any) => ratedOverall(p) >= 70).length, n65: unsigned.filter((p: any) => ratedOverall(p) >= 65).length, top: unsigned.sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a)).slice(0, 10).map((p: any) => `${p.name} ${p.position} ${ratedOverall(p)} a${p.age} ask $${r2(askTerms(p, c.year).salary / 1e6)}M`) },
  }
}

/* ─────────────────────────── the user battery ─────────────────────────── */

function cloneCareer(c: any): any {
  const k = Career.fromSnapshot(structuredClone(c.exportSnapshot('audit', '2026-12-20T00:00:00.000Z'))) as any
  // Room to deal: the battery measures the other side of the table, not the autopilot's cap.
  k.userTeam.finances.salaryCap += 60e6
  return k
}

const offerOf = (salary: number, years: number, clause: 'none' | 'modified' | 'full' = 'none'): any => ({ salary: Math.max(775_000, Math.round(salary / 25_000) * 25_000), years, signingBonusPct: 0, clause, twoWay: false })

/** Who the battery talks to: the GM's real expiring men, plus (on the clone
 *  only) his three best and three best young players put at the end of their
 *  deals, so the range runs from depth to stars and from RFA to UFA. */
function batteryMen(c: any): any[] {
  const real = [...c.resignStatus.entries()].filter(([, s]: any) => s === 'pending').map(([id]: any) => c.data.players.get(id))
    .filter((p: any) => p && c.userTeam.roster.includes(p.id) && ratedOverall(p) >= 60)
  const roster = c.userTeam.roster.map((id: any) => c.data.players.get(id)).filter((p: any) => p && !real.includes(p))
  const stars = [...roster].sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a)).slice(0, 3)
  const young = roster.filter((p: any) => p.age <= 25 && !stars.includes(p) && !p.contract.entryLevel).sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a)).slice(0, 3)
  for (const p of [...stars, ...young]) { p.contract.yearsRemaining = 0; c.resignStatus.set(p.id, 'pending') }
  return [...real.sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a)).slice(0, 3), ...stars, ...young]
}

/** Run the negotiation room on a clone, one fresh session per scenario. */
function roomBattery(c0: any, label: string): any {
  const c = cloneCareer(c0)
  const sealed: string[] = []
  c.sealNegotiatedDeal = (p: any, o: any): void => { sealed.push(`${p.name} ${o.salary}x${o.years}`) }
  c.rememberFor = (): void => {}
  c.faTakeToPlayer = (): null => null
  const rapport0 = structuredClone(c.agentRapport)
  const men = batteryMen(c)
  const fresh = (pid: string): any => {
    c.negotiations.delete(pid)
    c.resignStatus.set(pid, 'pending')
    c.agentRapport = structuredClone(rapport0)
    return c.startNegotiation(pid)
  }
  const out: any[] = []
  for (const p of men) {
    const pid = p.id as string
    let v: any
    try { v = fresh(pid) } catch (e) { out.push({ name: p.name, error: String(e) }); continue }
    const ask = c.negotiations.get(pid).ask
    const market = askTerms(p, c.year)
    const row: any = { name: p.name, pos: p.position, age: p.age, ovr: ratedOverall(p), status: contractStatus(p), prevSalary: r2(p.contract.salary / 1e6), askM: r2(ask.salary / 1e6), askYears: ask.years, askClause: ask.clause, marketM: r2(market.salary / 1e6), patience: c.negotiations.get(pid).patience, agent: v?.agent?.style ?? '', scenarios: {} as any }
    const one = (name: string, salaryMult: number, years: number, clause: 'none' | 'modified' | 'full' = 'none'): void => {
      fresh(pid)
      const r = c.submitNegotiationOffer(pid, offerOf(ask.salary * salaryMult, years, clause))
      const st = c.negotiations.get(pid)
      row.scenarios[name] = { verdict: st.rounds.at(-1)?.verdict ?? '?', status: st.status, msg: r.message, agent: (st.rounds.at(-1)?.agentLines ?? []).join(' ').slice(0, 260), askAfterM: r2(st.ask.salary / 1e6) }
    }
    const yrs = ask.years
    one('ask', 1, yrs)
    {
      // What the offer builder seeds (NegotiationScreen seedBuilder), at his full
      // asking salary: his clause when allowed, his signing bonus.
      const v2 = fresh(pid)
      const clauseOk = v2?.limits?.clauseAllowed ?? false
      const o = { ...offerOf(ask.salary, yrs, clauseOk ? ask.clause : 'none'), signingBonusPct: ask.signingBonusPct ?? 0 }
      const r = c.submitNegotiationOffer(pid, o)
      const st = c.negotiations.get(pid)
      row.scenarios['ask as seeded'] = { verdict: st.rounds.at(-1)?.verdict ?? '?', status: st.status, msg: r.message, agent: (st.rounds.at(-1)?.agentLines ?? []).join(' ').slice(0, 260), clause: o.clause, bonus: o.signingBonusPct }
    }
    one('0.95', 0.95, yrs)
    one('0.90', 0.9, yrs)
    one('0.85', 0.85, yrs)
    one('0.80', 0.8, yrs)
    one('0.70', 0.7, yrs)
    one('0.55', 0.55, yrs)
    one('overpay 1.15', 1.15, yrs)
    one('ask +2y', 1, Math.min(8, yrs + 2))
    one('ask -2y', 1, Math.max(1, yrs - 2))
    one('1y at 0.9', 0.9, 1)
    one('0.92 + full NMC', 0.92, yrs, 'full')
    one('0.92 + modified', 0.92, yrs, 'modified')
    // Repeat-ask: the same offer every round until it ends.
    for (const m of [0.85, 0.8, 0.75]) {
      fresh(pid)
      let rounds = 0
      let last: any = null
      while (rounds < 30) {
        rounds++
        last = c.submitNegotiationOffer(pid, offerOf(ask.salary * m, yrs))
        if (c.negotiations.get(pid).status !== 'open') break
      }
      const st = c.negotiations.get(pid)
      row.scenarios[`repeat ${m}`] = { rounds, status: st.status, finalAskM: r2(st.ask.salary / 1e6), msg: last?.message }
    }
    // Ladder: start at 0.80, +2% a round (a GM who bargains in good faith).
    fresh(pid)
    let m = 0.8
    let rounds = 0
    while (rounds < 20) {
      rounds++
      c.submitNegotiationOffer(pid, offerOf(ask.salary * m, yrs))
      if (c.negotiations.get(pid).status !== 'open') break
      m += 0.02
    }
    row.scenarios['ladder 0.80+2%'] = { rounds, status: c.negotiations.get(pid).status, signedAt: r2(m) }
    // Pause-then-window: talks broken off in the room; does the June window path still work?
    fresh(pid)
    for (let k = 0; k < 15 && c.negotiations.get(pid).status === 'open'; k++) c.submitNegotiationOffer(pid, offerOf(ask.salary * 0.6, yrs))
    row.scenarios['after room ends'] = { roomStatus: c.negotiations.get(pid).status, resignStatus: c.resignStatus.get(pid), reopen: (() => { try { return c.startNegotiation(pid)?.status } catch (e) { return String(e).slice(0, 80) } })() }
    out.push(row)
  }
  return { label, men: out, sealed: sealed.length }
}

/** The June window path (OffseasonScreen): tabled offer, answered a day later. */
function windowBattery(c0: any, label: string): any {
  const c = cloneCareer(c0)
  c.signOwn = (): void => {}
  const men = batteryMen(c)
  const out: any[] = []
  for (const p of men) {
    const pid = p.id as string
    const ask = askTerms(p, c.year)
    const row: any = { name: p.name, ovr: ratedOverall(p), age: p.age, status: contractStatus(p), askM: r2(ask.salary / 1e6), askYears: ask.years, scenarios: {} as any }
    const once = (name: string, mult: number, years: number): any => {
      c.resignStatus.set(pid, 'pending')
      c.resignPatience.delete(pid)
      c.resignOffers = []
      const t = c.submitResignOffer(pid, Math.round(ask.salary * mult / 25_000) * 25_000, years)
      if (!t.ok) { row.scenarios[name] = { tabled: false, msg: t.message }; return }
      c.resolveResignOffers((c.offseason.resignDay ?? 0) + 3)
      const o = c.resignOffers.find((x: any) => x.playerId === pid)
      const st = c.resignStatus.get(pid)
      const verdict = st === 'walked' ? 'walk' : o ? o.status : 'accept'
      const news = (c.news as any[]).find((n) => n.playerId === pid)
      row.scenarios[name] = { verdict, counter: o?.counterSalary ? `${r2(o.counterSalary / 1e6)}x${o.counterYears}` : undefined, note: String(news?.body ?? '').slice(0, 220) }
    }
    for (const [n, m, y] of [['ask', 1, ask.years], ['0.95', 0.95, ask.years], ['0.90', 0.9, ask.years], ['0.85', 0.85, ask.years], ['0.75', 0.75, ask.years], ['ask +2y', 1, Math.min(8, ask.years + 2)], ['ask -2y', 1, Math.max(1, ask.years - 2)]] as const) once(n, m, y)
    // Repeat: the same 0.88 offer, re-tabled after every refusal/counter, patience carried.
    c.resignStatus.set(pid, 'pending')
    c.resignPatience.delete(pid)
    let tries = 0
    let res = ''
    for (; tries < 12; tries++) {
      c.resignOffers = []
      const t = c.submitResignOffer(pid, Math.round(ask.salary * 0.88 / 25_000) * 25_000, ask.years)
      if (!t.ok) { res = 'closed'; break }
      c.resolveResignOffers((c.offseason.resignDay ?? 0) + 3)
      const o = c.resignOffers.find((x: any) => x.playerId === pid)
      if (c.resignStatus.get(pid) === 'walked') { res = 'walked'; break }
      if (!o) { res = 'accepted'; break }
      res = o.status
    }
    row.scenarios['repeat 0.88'] = { tries: tries + 1, result: res }
    out.push(row)
  }
  return { label, men: out }
}

/** July 1: standing offers to the top of the class at a range of prices, then a week of the market. */
function faBattery(c0: any, label: string): any {
  const c = cloneCareer(c0)
  const pool = (c.faPool as any[]).map((id) => c.data.players.get(id)).filter((p: any) => p && ratedOverall(p) >= 66)
    .sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a)).slice(0, 25)
  const mults = [0.85, 0.95, 1.0, 1.1, 1.25]
  const tabled: any[] = []
  pool.forEach((p: any, i: number) => {
    const ask = askTerms(p, c.year)
    const m = mults[i % mults.length]!
    const r = c.submitFaOffer(p.id, Math.round(ask.salary * m / 25_000) * 25_000, ask.years)
    tabled.push({ p, m, ask, ok: r.ok, msg: String(r.message).slice(0, 160) })
  })
  for (let d = 0; d < 9; d++) { try { c.step() } catch { break } }
  const rows = tabled.map(({ p, m, ask, ok, msg }) => {
    const team = [...c.data.teams.values()].find((t: any) => t.roster.includes(p.id) && c.data.league.teams.includes(t.id) || (t.tier === 'ahl' && t.roster.includes(p.id)))
    const won = c.userTeam.roster.includes(p.id) || (c.data.teams.get(c.userTeam.affiliateId)?.roster.includes(p.id) ?? false)
    const news = (c.news as any[]).filter((n) => n.playerId === (p.id as string)).slice(-2).map((n) => `${n.headline}: ${String(n.body).slice(0, 160)}`)
    return { name: p.name, ovr: ratedOverall(p), age: p.age, askM: r2(ask.salary / 1e6), mult: m, tabled: ok, tabledMsg: msg, outcome: won ? 'WON' : team ? `lost to ${team.abbreviation} $${r2(p.contract.salary / 1e6)}Mx${p.contract.yearsRemaining}` : 'unsigned', news }
  })
  const byMult: Record<string, Record<string, number>> = {}
  for (const r of rows) { const k = String(r.mult); const o = r.outcome.startsWith('lost') ? 'lost' : r.outcome; byMult[k] ??= {}; byMult[k]![o] = (byMult[k]![o] ?? 0) + 1 }
  return { label, byMult, rows }
}

/* ─────────────────────────────── Part A ─────────────────────────────── */

describe.skipIf(!process.env.CA_RUN)('contracts audit: the market over autopilot seasons', () => {
  it(`plays ${SEASONS} season(s)`, () => {
    const { data, source } = loadLeague()
    const teamIdx = process.env.AP_TEAM != null ? Number(process.env.AP_TEAM) : Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    const c = career as any
    const signings: SigningRow[] = []
    let prev = snapshot(c)
    const seen = new Map<string, Snap>(prev)
    let prevFa = new Set<string>((c.faPool as any[]).map(String))
    const overState = new Map<string, boolean>()
    const overEvents: any[] = []
    // In-season AI club-days over the ceiling: on the gross books, and on the
    // books as the league polices them (LTIR relief, emergency-recall exemption).
    const capDays = { clubDays: 0, gross: 0, compliance: 0, maxCompliancePct: 0 }
    const openings: any[] = []
    const batteries: any[] = []
    const classes: any[] = []
    const arbReads: any[] = []
    let arbYear = -1
    let openedYear = -1
    let windowYear = -1
    let julyYear = -1
    let classYear = -1
    const trace = runAutopilot(career, {
      seasons: SEASONS, source,
      onStep: () => {
        const now = snapshot(c)
        const w = where(c)
        // Over-cap watch: the step on which an AI club first crosses the
        // ceiling, and what came onto its NHL roster that step.
        for (const tid of c.data.league.teams) {
          if (tid === c.userTeamId) continue
          const t = c.data.teams.get(tid)
          if (!t) continue
          const used = c.capComplianceUsed ? c.capComplianceUsed(t) : capUsedFor(t, c.data.players)
          const isOver = used > t.finances.salaryCap
          if (c.phase === 'regularSeason' || c.phase === 'playoffs') {
            capDays.clubDays++
            if (capUsedFor(t, c.data.players) > t.finances.salaryCap) capDays.gross++
            if (isOver) { capDays.compliance++; capDays.maxCompliancePct = Math.max(capDays.maxCompliancePct, r1((used / t.finances.salaryCap) * 100)) }
          }
          const key = t.abbreviation
          const was = overState.get(key)
          if (isOver && !was) {
            const ids: string[] = t.roster.map(String)
            const arrivals = ids.filter((id) => { const a = prev.get(id); return !a || a.team !== key || a.farm || a.salary !== now.get(id)?.salary })
              .map((id) => { const p = c.data.players.get(id); const a = prev.get(id); const b = now.get(id); return `${p?.name} ${a ? (a.team !== key ? 'from ' + a.team : a.farm ? 'up from farm' : 'new deal') : 'new'} $${r2((b?.salary ?? 0) / 1e6)}M${a && a.team === key && !a.farm ? ' (was $' + r2(a.salary / 1e6) + 'M)' : ''}` })
            overEvents.push({ year: c.year, phase: c.phase, stage: c.offseason?.stage ?? '', faDay: c.offseason?.faDay ?? null, day: c.currentDay, team: key, pct: r1((used / t.finances.salaryCap) * 100), arrivals: arrivals.slice(0, 8),
              // What was up on an emergency basis, and who was hurt, on that step.
              callups: [...(c.emergencyCallups ?? new Map()).entries()].filter(([, tag]: any) => tag.teamId === (tid as string)).map(([id, tag]: any) => { const p = c.data.players.get(id); const f = tag.forId ? c.data.players.get(tag.forId) : undefined; return `${p?.name} $${r2((p?.contract.salary ?? 0) / 1e6)}M d${tag.day}${tag.exempt ? ' exempt' : ''} for ${f ? `${f.name} ${f.injuryStatus ? `out ${f.injuryStatus.gamesRemaining}` : 'healthy'}${f.ltir ? ' LTIR' : ''}` : '-'}` }),
              hurt: t.roster.map((id: any) => c.data.players.get(id)).filter((p: any) => p?.injuryStatus).map((p: any) => `${p.name} ${p.position} out ${p.injuryStatus.gamesRemaining}${p.ltir ? ' LTIR' : ''}`),
              roster: t.roster.length, healthy: t.roster.filter((id: any) => !c.data.players.get(id)?.injuryStatus).length,
              grossPct: r1((capUsedFor(t, c.data.players) / t.finances.salaryCap) * 100),
              exemptM: c.emergencyExemptFor ? r2(c.emergencyExemptFor(t) / 1e6) : 0, ltirM: c.ltirReliefFor ? r2(c.ltirReliefFor(t) / 1e6) : 0 })
          }
          overState.set(key, isOver)
        }
        for (const [id, s] of now) {
          const p0 = prev.get(id)
          if (p0 && p0.salary === s.salary && p0.expiry === s.expiry) continue
          const p = c.data.players.get(id)
          if (!p) continue
          const cap = c.data.teams.get(c.data.league.teams.find((t: any) => c.data.teams.get(t).abbreviation === s.team))?.finances.salaryCap ?? 1
          let kind: string
          if (s.elc && !(p0?.elc)) kind = 'elc'
          else if (!p0) kind = prevFa.has(id) ? 'fa' : 'other-new'
          else if (p0.team !== s.team) kind = prevFa.has(id) ? 'fa' : 'offerSheet/trade+deal'
          else if (p0.yrs <= 0) kind = 'resign'
          else if (p0.salary !== s.salary && p0.expiry === s.expiry) kind = 'recall/adjust'
          else kind = 'extension'
          if (kind === 'recall/adjust') continue
          const status = kind === 'resign' ? (p.age - 0 < 27 && p.stats.length - 1 < 7 ? 'RFA' : 'UFA') : contractStatus(p)
          const user = s.team === c.userTeam.abbreviation
          signings.push({
            ...w, kind, user, team: s.team, prevTeam: p0?.team ?? '-', name: p.name, pos: p.position, age: p.age,
            ovr: ratedOverall(p), pot: ratedPotential(p), status, salary: r2(s.salary / 1e6), capPct: r2((s.salary / cap) * 100), years: s.yrs, // the contract's own term (expiry minus the year misreads a summer deal, which starts next season)
            askPct: r2(s.salary / Math.max(1, askTerms(p, c.year).salary)), prevSalary: r2((p0?.salary ?? 0) / 1e6), clause: p.contract.clause ?? (p.contract.noTradeClause ? 'ntc' : 'none'),
            year: c.year,
          })
        }
        prev = now
        for (const [k, v] of now) seen.set(k, v)
        prevFa = new Set<string>((c.faPool as any[]).map(String))
        // The July class at the open: every man on the board, and where he ends up.
        if (c.phase === 'offseason' && c.offseason?.stage === 'freeAgency' && classYear !== c.year) {
          classYear = c.year
          const men = (c.faPool as any[]).map((id) => c.data.players.get(id)).filter((p: any) => p && ratedOverall(p) >= 60)
          const leaked = men.filter((p: any) => contractStatus(p) === 'RFA' && ratedOverall(p) >= 70).map((p: any) => {
            const s0 = seen.get(p.id as string)
            const tid = c.data.league.teams.find((t: any) => c.data.teams.get(t).abbreviation === s0?.team)
            const t = tid ? c.data.teams.get(tid) : undefined
            return `${p.name} ${ratedOverall(p)} a${p.age} from ${s0?.team ?? '?'}${s0?.farm ? '(farm)' : ''}${tid === c.userTeamId ? '(USER)' : ''} ask $${r2(askTerms(p, c.year).salary / 1e6)}M; club books now $${t ? r1(capUsedFor(t, c.data.players) / 1e6) : '?'}M next-season $${t ? r1(capUsedFor(t, c.data.players, c.year) / 1e6) : '?'}M of $${t ? r1(t.finances.salaryCap / 1e6) : '?'}M`
          })
          classes.push({ year: c.year, leakedRfas: leaked, faDay: c.offseason.faDay, size: (c.faPool as any[]).length, n60: men.length, n70: men.filter((p: any) => ratedOverall(p) >= 70).length, n75: men.filter((p: any) => ratedOverall(p) >= 75).length, statusOf70: tally(men.filter((p: any) => ratedOverall(p) >= 70), (p: any) => `${contractStatus(p)} a${ageBucket(p.age)}`), top: men.sort((a: any, b: any) => ratedOverall(b) - ratedOverall(a)).slice(0, 12).map((p: any) => `${p.name} ${p.position} ${ratedOverall(p)} a${p.age} ${contractStatus(p)} ask $${r2(askTerms(p, c.year).salary / 1e6)}Mx${askTerms(p, c.year).years}`) })
        }
        // Arbitration ceiling: every expiring arbitration-eligible RFA in the
        // league at the top of the June window, his own-club price against
        // what the room now opens at and the comparables award.
        if (c.phase === 'offseason' && c.offseason?.stage === 'resign' && arbYear !== c.year) {
          arbYear = c.year
          const men: any[] = []
          for (const tid of c.data.league.teams) for (const id of c.data.teams.get(tid)?.roster ?? []) {
            const p = c.data.players.get(id)
            if (p && p.contract.yearsRemaining <= 0 && contractStatus(p) === 'RFA' && p.age >= 23 && ratedOverall(p) >= 65) men.push(p)
          }
          const rows = men.map((p) => { const own = ownClubAsk(p, c.year); const capped = c.ownAsk(p); return { name: p.name, ovr: ratedOverall(p), age: p.age, own: own.salary, capped: capped.salary, years: own.years, award: c.arbitrationAward(p), bound: !!capped.capped } })
          const bound = rows.filter((r) => r.bound)
          arbReads.push({ year: c.year, n: rows.length, bound: bound.length, medianCut: r2(median(bound.map((r) => 1 - r.capped / r.own))), medianAwardPct: r2(median(rows.map((r) => r.award / r.own))), sample: bound.sort((a, b) => (1 - b.capped / b.own) - (1 - a.capped / a.own)).slice(0, 8).map((r) => `${r.name} ${r.ovr} a${r.age} own $${r2(r.own / 1e6)}M -> $${r2(r.capped / 1e6)}M x${r.years} (award $${r2(r.award / 1e6)}M)`) })
        }
        if (process.env.CA_BATTERY !== '0') {
          if (c.phase === 'offseason' && c.offseason?.stage === 'resign' && windowYear !== c.year && [...c.resignStatus.values()].some((s: any) => s === 'pending')) {
            windowYear = c.year
            try { batteries.push(roomBattery(c, `room ${c.year}`)) } catch (e) { batteries.push({ label: `room ${c.year}`, error: String(e) }) }
            try { batteries.push(windowBattery(c, `window ${c.year}`)) } catch (e) { batteries.push({ label: `window ${c.year}`, error: String(e) }) }
          }
          if (c.phase === 'offseason' && c.offseason?.stage === 'freeAgency' && (c.offseason.faDay ?? 0) <= 1 && julyYear !== c.year) {
            julyYear = c.year
            try { batteries.push(faBattery(c, `july ${c.year}`)) } catch (e) { batteries.push({ label: `july ${c.year}`, error: String(e) }) }
          }
        }
        if (c.phase === 'regularSeason' && c.currentDay >= 1 && openedYear !== c.year) {
          openedYear = c.year
          openings.push({ year: c.year, ...books(c) })
        }
      },
    })
    const played = trace.meta.seasonsPlayed
    const ai = signings.filter((s) => !s.user)
    const summarise = (xs: SigningRow[]): any => ({
      n: xs.length,
      byOvr: Object.fromEntries(OVR_ORDER.map((b) => [b, xs.filter((s) => ovrBucket(s.ovr) === b)]).filter(([, v]) => (v as any[]).length).map(([b, v]) => [b, { n: (v as any[]).length, capPct: r2(median((v as SigningRow[]).map((s) => s.capPct))), years: r1(mean((v as SigningRow[]).map((s) => s.years))), askPct: r2(median((v as SigningRow[]).map((s) => s.askPct))) }])),
      byAge: Object.fromEntries(AGE_ORDER.map((b) => [b, xs.filter((s) => ageBucket(s.age) === b)]).filter(([, v]) => (v as any[]).length).map(([b, v]) => [b, { n: (v as any[]).length, years: r1(mean((v as SigningRow[]).map((s) => s.years))), capPct75plus: r2(median((v as SigningRow[]).filter((s) => s.ovr >= 75).map((s) => s.capPct))) }])),
      years: tally(xs, (s) => String(s.years)),
    })
    const faAi = ai.filter((s) => s.kind === 'fa')
    const report = {
      source, seed: SEED, seasons: played, summary: (trace as any).summary, issues: ((trace as any).issues ?? []).slice(0, 20),
      signings: {
        total: signings.length,
        byKind: tally(signings, (s) => `${s.kind}${s.user ? ' (user)' : ''}`),
        byKindYear: tally(signings, (s) => `${s.year} ${s.kind}`),
        resignAi: summarise(ai.filter((s) => s.kind === 'resign')),
        resignAiByStatus: tally(ai.filter((s) => s.kind === 'resign'), (s) => s.status),
        rfaResignAi: summarise(ai.filter((s) => s.kind === 'resign' && s.status === 'RFA')),
        ufaResignAi: summarise(ai.filter((s) => s.kind === 'resign' && s.status === 'UFA')),
        faAi: summarise(faAi),
        faByWhen: tally(faAi, (s) => s.phase !== 'offseason' ? `in-season (${s.phase})` : s.stage !== 'freeAgency' ? `stage ${s.stage}` : `faDay ${s.faDay <= 3 ? s.faDay : s.faDay <= 7 ? '4-7' : s.faDay <= 14 ? '8-14' : '15+'}`),
        faByWhen70: tally(faAi.filter((s) => s.ovr >= 70), (s) => s.phase !== 'offseason' ? `in-season` : s.stage !== 'freeAgency' ? `stage ${s.stage}` : `faDay ${s.faDay <= 3 ? s.faDay : s.faDay <= 7 ? '4-7' : '8+'}`),
        extensions: signings.filter((s) => s.kind === 'extension').map((s) => `${s.year} ${s.phase} ${s.team} ${s.name} ${s.ovr} a${s.age} $${s.salary}M x${s.years}`).slice(0, 30),
        offerSheetsOrOdd: signings.filter((s) => s.kind.startsWith('offerSheet') || s.kind === 'other-new').map((s) => `${s.year} ${s.phase}/${s.stage} ${s.kind} ${s.prevTeam}->${s.team} ${s.name} ${s.ovr} a${s.age} $${s.salary}M x${s.years}`).slice(0, 30),
        biggest: [...signings].filter((s) => s.kind !== 'elc').sort((a, b) => b.capPct - a.capPct).slice(0, 20).map((s) => `${s.year} ${s.kind}${s.user ? '(U)' : ''} ${s.team} ${s.name} ${s.pos} ${s.ovr} a${s.age} ${s.status} ${s.capPct}% x${s.years} (ask ${s.askPct})`),
        age35multi: signings.filter((s) => s.age >= 35 && s.years >= 2).map((s) => `${s.year} ${s.kind} ${s.team} ${s.name} ${s.ovr} a${s.age} $${s.salary}M x${s.years}`),
        goalies: summarise(signings.filter((s) => s.pos === 'G' && s.kind !== 'elc')),
        goalieDeals: signings.filter((s) => s.pos === 'G' && s.kind !== 'elc' && s.capPct >= 4).map((s) => `${s.year} ${s.kind}${s.user ? '(U)' : ''} ${s.team} ${s.name} ${s.ovr} a${s.age} ${s.capPct}% x${s.years}`).slice(0, 30),
        longYoung: signings.filter((s) => s.age <= 22 && s.years >= 6 && s.kind !== 'elc').length,
        user: signings.filter((s) => s.user).map((s) => `${s.year} ${s.kind} ${s.name} ${s.ovr} a${s.age} $${s.salary}M x${s.years} ask ${s.askPct}`),
      },
      classes, openings, batteries, arbReads,
      telemetry: c.telemetry?.seasons ? [...c.telemetry.seasons.values()].map((s: any) => ({ year: s.year, offerSheets: s.offerSheets, faSignings: s.faSignings, resigns: s.resigns, aiExtensions: s.aiExtensions, floorSignings: s.floorSignings })) : null,
      overEvents, capDays,
      contractNews: (c.news ?? []).filter((n: any) => / extend | match .*offer sheet|test the market/.test(n.headline)).slice(-40).map((n: any) => `${n.headline} | ${n.body}`),
    }
    if (OUT) writeFileSync(OUT, JSON.stringify({ ...report, rows: signings }, null, 2))
    console.log(JSON.stringify({ seasons: played, signings: report.signings.byKind }, null, 1))
    expect(played).toBeGreaterThan(0)
  }, Number(process.env.AP_TIMEOUT_MS ?? 7_200_000))
})
