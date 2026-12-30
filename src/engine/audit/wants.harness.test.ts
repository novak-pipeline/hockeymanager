/**
 * WHAT PLAYERS WANT, measured (docs/PLAYER-WANTS.md). Autopilot careers on the fictional league, the GM in the strongest
 * club's chair, and at every summer and mid-season a copy of the career in which EVERY club's men are asked in turn:
 * meet his ask to the letter, does he sign?
 *
 *   WA_RUN=1 WA_SEEDS=2029,7,41 AP_SEASONS=4 WA_OUT=<file.json> \
 *     node node_modules/vitest/vitest.mjs run src/engine/audit/wants.harness.test.ts --no-file-parallelism
 *
 * Pure observation: private members through `any`, and only the copies are written to.
 */
import { expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { ratedOverall } from '@engine/ratings/composites'
import { capUsedFor, contractStatus } from '@engine/league/contracts'
import { valuesInOrder } from '@engine/league/negotiation'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEEDS = (process.env.WA_SEEDS ?? '2029').split(',').filter(Boolean).map(Number)
const SEASONS = Number(process.env.AP_SEASONS ?? 3)
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const r1 = (n: number): number => Math.round(n * 10) / 10
const band = (o: number): string => (o >= 80 ? 'star' : o >= 70 ? 'regular' : 'depth')
const ages = (a: number): string => (a <= 23 ? '<=23' : a <= 26 ? '24-26' : a <= 30 ? '27-30' : a <= 33 ? '31-33' : '34+')

function measure(seed: number): any {
  const data: any = generateFictionalWorld({ seed })
  const probe = new Career(data, seed, data.league.teams[0]) as any
  const ranks: Map<string, number> = probe.strengthRanks()
  const best = data.league.teams.find((t: any) => ranks.get(t) === 1)
  const career = new Career(generateFictionalWorld({ seed }) as any, seed, best)
  const c = career as any
  const clubs = (k: any): any[] => k.data.league.teams.map((t: any) => k.data.teams.get(t))
  const asks: any[] = []
  const classes: any[] = []
  const books: any[] = []
  const firsts: any[] = []
  const stances: any[] = []
  const kept: any[] = []
  const table: any[] = []
  const seen = new Set<string>()
  const once = (k: string): boolean => (seen.has(k) ? false : (seen.add(k), true))
  let finals = new Map<string, any>()
  /** June: what each man would say to his own club's fair offer (every club), and where the club finished. */
  const says = new Map<string, boolean>()
  const juneStance = new Map<string, string>()
  const finish = new Map<string, number>()
  /** Since when, without a break, his page has shown him leaning away. */
  const sign = new Map<string, string>()
  /** Every change of club or stance in his last year, for the men who leave. */
  const history = new Map<string, Array<[string, string]>>()
  let week = -1
  const lookAll = (): void => {
    for (const t of clubs(c)) for (const id of [...t.roster, ...(c.data.teams.get(t.affiliateId)?.roster ?? [])]) {
      const p = c.data.players.get(id)
      if (!p || p.contract.yearsRemaining > 1 || ratedOverall(p) < 70) continue
      const s = c.contractStanceOf(p)?.stance
      const log = history.get(id) ?? []
      const now = `${t.id} ${s}`
      if (log[log.length - 1]?.[1] !== now) history.set(id, [...log, [c.todayISO(), now]])
      // A quiet man's lean is hidden until January (career.ts mindViewFor).
      if (s === 'market' && c.phase === 'regularSeason' && c.todayISO() < `${c.year + 1}-01-02` && c.mindOf(id)?.mind.voice === 'quiet') continue
      if (s === 'market' || s === 'gone') { if (!sign.has(id)) sign.set(id, c.todayISO()) } else if (s !== 'wait') sign.delete(id)
    }
  }

  /** Every club's men, asked at their price. */
  const askAll = (when: 'autumn' | 'winter' | 'june'): void => {
    const k = Career.fromSnapshot(structuredClone(c.exportSnapshot('wants', '2026-12-30T00:00:00.000Z'))) as any
    k.sealNegotiatedDeal = (): void => {}
    k.rememberFor = (): void => {}
    const rapport = structuredClone(k.agentRapport)
    const me = k.userTeamId
    for (const t of clubs(k)) t.finances.salaryCap += 80e6
    for (const t of clubs(k)) {
      k.userTeamId = t.id
      if (when === 'june') { k.resignStatus.clear(); k.openResignList() }
      for (const id of [...t.roster]) {
        const p = k.data.players.get(id)
        if (!p || p.retiredYear !== undefined || p.contract.yearsRemaining !== (when === 'june' ? 0 : 1)) continue
        const pid = id as string
        k.negotiations.clear()
        k.agentRapport = structuredClone(rapport)
        if (!k.negotiationKindFor(pid)) continue
        const base = { year: c.year, when, own: t.id === me, ovr: ratedOverall(p), age: p.age, status: contractStatus(p) }
        const stance = k.contractStanceOf?.(p)
        const v = k.startNegotiation(pid)
        let signed = false
        if (v.status === 'open') {
          const clause = v.limits?.clauseAllowed ? v.askClause : 'none'
          signed = k.submitNegotiationOffer(pid, { salary: v.askSalary, years: v.askYears, signingBonusPct: v.askBonusPct, clause, twoWay: v.askTwoWay ?? false }).signed
        }
        asks.push({ ...base, signed, team: t.id, finish: finish.get(t.id), price: when === 'june' && k.junePrice ? k.junePrice(p).price : undefined, ...(stance ? { stance: stance.stance, why: stance.reasonKey, wants: stance.wants?.map((w: any) => w.key) } : {}) })
      }
    }
  }

  const trace = runAutopilot(career, {
    seasons: SEASONS, source: 'fictional world',
    onStep: () => {
      const y = c.year
      if (c.contractStanceOf && (c.phase !== 'regularSeason' || Math.floor(c.currentDay / 7) !== week)) { week = Math.floor(c.currentDay / 7); if (c.offseason?.stage !== 'freeAgency' && c.offseason?.stage !== 'preseason') lookAll() }
      if (c.phase === 'regularSeason') {
        if (once(`open${y}`)) {
          const cap = c.userTeam.finances.salaryCap
          const pay = clubs(c).filter((t) => t.id !== c.userTeamId).map((t) => (capUsedFor(t, c.data.players) / cap) * 100)
          const men = clubs(c).flatMap((t) => t.roster.map((id: any) => c.data.players.get(id)))
          books.push({ year: y, payMean: r1(mean(pay)), payMin: r1(Math.min(...pay)), payMax: r1(Math.max(...pay)), avgSalaryPct: Math.round(mean(men.map((p: any) => p.contract.salary / cap)) * 1e5) / 1e3, user: r1((capUsedFor(c.userTeam, c.data.players) / cap) * 100), rank: c.strengthRanks().get(c.userTeamId), clauses: men.filter((p: any) => p.contract.noTradeClause).length })
          for (const p of men) firsts.push({ year: y, first: c.wantsOf ? c.wantsOf(p)[0].key : valuesInOrder(p)[0], ovr: ratedOverall(p), age: p.age })
          finals = new Map()
          for (const t of clubs(c)) for (const id of t.roster) {
            const p = c.data.players.get(id)
            if (p.contract.yearsRemaining === 1) finals.set(id, { team: t.id, ovr: ratedOverall(p), age: p.age })
          }
        }
        if (c.currentDay >= 40 && once(`aut${y}`)) askAll('autumn')
        if (c.currentDay >= 115 && once(`win${y}`)) askAll('winter')
      }
      if (c.phase === 'playoffs' && once(`tab${y}`)) {
        const st = [...c.standings.values()].map((s: any) => ({ id: s.teamId, p: s.points / Math.max(1, s.gamesPlayed * 2) })).sort((a, b) => b.p - a.p)
        table.push({ year: y, place: st.findIndex((s) => s.id === c.userTeamId) + 1, pct: Math.round((st.find((s) => s.id === c.userTeamId)?.p ?? 0) * 1000) / 1000 })
        st.forEach((s, i) => finish.set(s.id, i + 1))
        if (c.contractStanceOf) for (const t of clubs(c)) for (const id of t.roster) {
          const p = c.data.players.get(id)
          if (p.contract.yearsRemaining === 1) { const s = c.contractStanceOf(p); if (s) stances.push({ year: y, ovr: ratedOverall(p), age: p.age, stance: s.stance, why: s.reasonKey }) }
        }
      }
      const os = c.offseason
      if (os?.stage === 'draft' && c.contractsRolledOver() && once(`june${y}`)) {
        says.clear()
        if (c.aiWill) for (const t of clubs(c)) for (const id of t.roster) { const p = c.data.players.get(id); if (p.contract.yearsRemaining === 0) { says.set(id, c.aiWill(p, t).signs); juneStance.set(id, c.contractStanceOf(p)?.stance) } }
        askAll('june')
      }
      if (os?.stage === 'freeAgency' && once(`july${y}`)) {
        const pool = c.faPool.map((id: any) => c.data.players.get(id)).filter((p: any) => p && p.retiredYear === undefined && p.stats.length >= 0)
        const o = pool.map((p: any) => ratedOverall(p)).sort((a: number, b: number) => b - a)
        classes.push({ year: y, n70: o.filter((x: number) => x >= 70).length, n75: o.filter((x: number) => x >= 75).length, n80: o.filter((x: number) => x >= 80).length, top10: r1(mean(o.slice(0, 10))) })
        for (const [id, f] of finals) {
          const p = c.data.players.get(id)
          if (!p || p.retiredYear !== undefined) continue
          const at = clubs(c).find((t) => t.roster.includes(id) || c.data.teams.get(t.affiliateId)?.roster.includes(id))
          kept.push({ year: y, user: f.team === c.userTeamId, ovr: ratedOverall(p), age: p.age, end: c.faPool.includes(id) ? 'market' : at?.id === f.team ? 'kept' : at ? 'moved' : 'gone', ufa: contractStatus(p) === 'UFA', id, says: says.get(id), stance: juneStance.get(id), sign: sign.get(id), ...(at?.id !== f.team ? { history: history.get(id) } : {}) })
        }
        sign.clear()
        history.clear()
      }
    },
  })
  // How often a good man changes clubs, counted the way it was counted on NHL seasons 2005-06 to 2024-25: top 90
  // forwards by points, 60 defencemen by ice time, 20 goalies by games, aged 26 to 32, who played again the next season.
  const moves: any[] = []
  const first = books[0]?.year ?? c.year
  for (let y = first; y < c.year; y++) {
    const rows = [...c.data.players.values()].flatMap((p: any) => {
      const at = (yr: number): any => p.stats.find((s: any) => s.season === yr && (s.league ?? 'nhl') === 'nhl' && s.gamesPlayed > 0)
      const a = at(y)
      if (!a) return []
      const cl = (s: any): string[] => (s.clubs ? s.clubs.map((q: any) => q.teamId) : [s.teamId])
      const b = at(y + 1)
      const toi = a.ev.timeOnIce + a.pp.timeOnIce + a.pk.timeOnIce
      const pts = a.ev.goals + a.ev.assists + a.pp.goals + a.pp.assists + a.pk.goals + a.pk.assists
      return [{ pos: p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F', age: p.age - ((p.retiredYear ?? c.year) - y), v: p.position === 'G' ? a.gamesPlayed : p.position === 'D' ? (toi / a.gamesPlayed) * Math.min(60, a.gamesPlayed) : pts, a: cl(a), b: b ? cl(b) : null }]
    })
    for (const [pos, n] of [['F', 90], ['D', 60], ['G', 20]] as const) {
      for (const r of rows.filter((x) => x.pos === pos).sort((p, q) => q.v - p.v).slice(0, n)) {
        if (r.age < 26 || r.age > 32 || !r.b) continue
        moves.push({ year: y, pos, left: !r.b.some((t: string) => r.a.includes(t)), any: r.b.join() !== r.a.join() })
      }
    }
  }
  return { seed, moves, asks, classes, books, firsts, stances, kept, table, critical: trace.summary.critical, cups: trace.summary.cups, issues: trace.issues.filter((i: any) => i.severity === 'critical').slice(0, 5), stories: c.wantsTelemetry ?? null }
}

const rate = (rows: any[], key: (r: any) => string, hit: (r: any) => boolean): Record<string, string> => {
  const g: Record<string, any[]> = {}
  for (const r of rows) (g[key(r)] ??= []).push(r)
  return Object.fromEntries(Object.entries(g).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, `${Math.round((v.filter(hit).length / v.length) * 100)}% of ${v.length}`]))
}
const share = (rows: any[], key: (r: any) => string): Record<string, string> => {
  const g: Record<string, number> = {}
  for (const r of rows) g[key(r)] = (g[key(r)] ?? 0) + 1
  return Object.fromEntries(Object.entries(g).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, `${Math.round((n / rows.length) * 1000) / 10}%`]))
}

it.runIf(process.env.WA_RUN === '1')('what players want', () => {
  const runs = SEEDS.map(measure)
  const all = (k: string): any[] => runs.flatMap((r) => r[k])
  const asks = all('asks')
  const signed = (r: any): boolean => r.signed
  const summary = {
    asked: Object.fromEntries(['autumn', 'winter', 'june'].map((w) => [w, {
      all: rate(asks.filter((a) => a.when === w), (a) => a.status, signed),
      band: rate(asks.filter((a) => a.when === w && a.status === 'UFA'), (a) => band(a.ovr), signed),
      age: rate(asks.filter((a) => a.when === w && a.status === 'UFA'), (a) => ages(a.age), signed),
      stance: share(asks.filter((a) => a.when === w && a.stance), (a) => `${a.status}:${a.stance}`),
    }])),
    first: share(all('firsts'), (f) => f.first),
    firstByBand: Object.fromEntries(['star', 'regular', 'depth'].map((b) => [b, share(all('firsts').filter((f) => band(f.ovr) === b), (f) => f.first)])),
    firstByAge: Object.fromEntries(['<=23', '24-26', '27-30', '31-33', '34+'].map((b) => [b, share(all('firsts').filter((f) => ages(f.age) === b), (f) => f.first)])),
    why: share(asks.filter((a) => a.stance && a.when === 'june'), (a) => `${a.stance}:${a.why}`),
    classes: runs.map((r) => r.classes), books: runs.map((r) => r.books), table: runs.map((r) => r.table),
    movedOverSummer: rate(all('moves'), (m) => m.pos, (m) => m.left), movedAtAll: rate(all('moves'), (m) => m.pos, (m) => m.any),
    keptAi: rate(all('kept').filter((k) => !k.user && k.end !== 'moved' && k.ufa), (k) => band(k.ovr), (k) => k.end === 'kept'),
    keptUser: rate(all('kept').filter((k) => k.user && k.end !== 'moved' && k.ufa), (k) => band(k.ovr), (k) => k.end === 'kept'),
    critical: runs.map((r) => r.critical), issues: runs.flatMap((r) => r.issues), cups: runs.map((r) => r.cups),
  }
  if (process.env.WA_OUT) writeFileSync(process.env.WA_OUT, JSON.stringify({ summary, runs: runs.map((r) => ({ ...r, firsts: undefined })) }, null, 1))
  expect(asks.length).toBeGreaterThan(0)
}, 3_600_000)
