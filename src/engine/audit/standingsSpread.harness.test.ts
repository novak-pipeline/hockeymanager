/**
 * STANDINGS SPREAD: how far apart 32 clubs finish over real careers, beside the goals, shots and save
 * percentage that must not move with it. Self-skips; run on demand:
 *
 *   SS_RUN=1 SS_SEED=2029 SS_SEASONS=3 SS_OUT=<file.jsonl> [SS_MOD_DB=<database.json>] \
 *     npx vitest run src/engine/audit/standingsSpread.harness.test.ts --no-file-parallelism
 *
 * SS_PARITY=<0..1> replaces the season's parity rule (0 = none); SS_BEST=1 gives the user the best club (by its
 * dressed skaters); SS_WATCH=1 plays that club's regular season on the watched engine, without parity, as the
 * career does (about five minutes a season). The row then carries that club's points as `user`.
 *
 * SS_STACK=1: that GM also trades like a good human who only wants to win now - every few days he looks for a better
 * skater of the same position (`read`, the six skills that decide a shift) whose club says yes for his man, his man and
 * a pick, or his man and a prospect, through the game's own trade desk and cap. SS_SET=TABLE.key=value,... sets engine
 * tables. The row carries each season's ability by club: best, mean, worst, sd, the user's, and `capMax`, the best
 * eighteen skaters the cap could ever buy from the whole league at their present contracts.
 *
 * Without SS_MOD_DB it plays the fictional world. Real NHL, ten full seasons 2014-15 to 2025-26 (league standings
 * API): SD of points 12.6-20.0, mean 15.5; SD of goal difference 30-59, mean 45.
 */
import { describe, expect, it, vi } from 'vitest'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import type { Player, PlayerId, Team } from '@domain'
import type { GameOutcome } from '@engine/shared/outcome'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from '@engine/career/career'
import { agentSimGame } from '@engine/agent/agentSim'
import * as sim from '@engine/agent/agentSim'
import * as brain from '@engine/agent/brain'
import * as physics from '@engine/agent/physics'
import * as special from '@engine/agent/specialTeams'
import { runAutopilot } from '@engine/career/autopilot/autopilot'

type Tap = (home: Team, away: Team, resolve: (id: PlayerId) => Player, res: GameOutcome) => void
const holder = vi.hoisted(() => ({ tap: null as unknown, watch: null as unknown }))
vi.mock('@engine/quick/quickSim', async (orig) => {
  const mod = await orig<typeof import('@engine/quick/quickSim')>()
  return {
    ...mod,
    quickSimGame: (home: Team, away: Team, resolve: (id: PlayerId) => Player, ...rest: unknown[]) => {
      const o = rest[0] as { parity?: number; seed: number } | undefined
      const own = (holder.watch as string | null) !== null && o?.parity !== undefined && (home.id === holder.watch || away.id === holder.watch)
      const { parity: _parity, ...plain } = o ?? { seed: 0 }
      if (o?.parity !== undefined && process.env.SS_PARITY) rest = [{ ...o, parity: Number(process.env.SS_PARITY) }]
      const res = own ? agentSimGame(home, away, resolve, plain as never) : (mod.quickSimGame as (...a: unknown[]) => GameOutcome)(home, away, resolve, ...rest)
      ;(holder.tap as Tap | null)?.(home, away, resolve, res)
      return res
    },
  }
})

const sd = (xs: number[]): number => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) }
const corr = (a: number[], b: number[]): number => {
  const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length
  return a.reduce((s, x, i) => s + (x - ma) * (b[i]! - mb), 0) / a.length / (sd(a) * sd(b) || 1)
}

/** The six skills that decide a shift, 0-100. */
const read = (p: Player): number => { const c = p.composites; return (c.scoring + c.playmaking + c.puckControl + c.skating + c.defensiveZone + c.takeaway) / 6 }
const ceiling = (p: Player): number => { const v = Object.values(p.potential.technical) as number[]; return v.reduce((a, b) => a + b, 0) / v.length }
const dressed = (t: Team): PlayerId[] => [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()].filter(Boolean)

/** The best 12 forwards and 6 defencemen `cap` dollars buy (a price per point of cap, searched). */
function capMax(all: Player[], cap: number): number {
  let lo = 0, hi = 1e-4, best = 0
  for (let i = 0; i < 60; i++) {
    const k = (lo + hi) / 2
    const pick = (d: boolean, n: number): Player[] => all.filter((p) => (p.position === 'D') === d && p.position !== 'G').sort((x, y) => read(y) - k * y.contract.salary - (read(x) - k * x.contract.salary)).slice(0, n)
    const men = [...pick(false, 12), ...pick(true, 6)]
    if (men.reduce((n, p) => n + p.contract.salary, 0) > cap) lo = k
    else { hi = k; best = Math.max(best, men.reduce((n, p) => n + read(p), 0) / 18) }
  }
  return best
}

interface Desk {
  data: { players: Map<PlayerId, Player>; teams: Map<Team['id'], Team>; league: { teams: Team['id'][] } }
  picks: Array<{ ownerTeamId: Team['id']; round: number }>
  currentDay: number
  pendingTrades: unknown[]
  tradingOpen(): boolean
  pickId(p: unknown): string
  proposalPackages(p: object): { give: { players: Player[] }; receive: { players: Player[] } }
  userTradeBlockReason(r: PlayerId[], g: PlayerId[], t: Team['id'], kept?: unknown): string | null
  evaluateUserProposal(...a: unknown[]): { verdict: string }
  rngFor(...a: number[]): unknown
}
/** One look at the market: the biggest gain a club says yes to today. */
function shop(career: Career, prospects: PlayerId[]): number {
  const c = career as unknown as Desk, me = career.userTeamId, mine = c.data.teams.get(me)!
  if (!c.tradingOpen() || c.pendingTrades.length > 2) return 0
  const get = (id: PlayerId): Player => c.data.players.get(id)!
  const own = dressed(mine).map(get).filter((p) => p && !p.contract.noTradeClause)
  const deals: Array<{ g: Player; t: Player; team: Team['id']; gain: number }> = []
  for (const id of c.data.league.teams) {
    if (id === me) continue
    for (const t of dressed(c.data.teams.get(id)!).map(get)) {
      if (!t || t.contract.noTradeClause) continue
      for (const g of own) if ((g.position === 'D') === (t.position === 'D') && read(t) - read(g) >= 3) deals.push({ g, t, team: id, gain: read(t) - read(g) })
    }
  }
  deals.sort((x, y) => y.gain - x.gain)
  const picks = c.picks.filter((p) => p.ownerTeamId === me).sort((x, y) => y.round - x.round).map((p) => c.pickId(p))
  const extras: Array<{ pk: string[]; men: PlayerId[] }> = [{ pk: [], men: [] }, ...[...new Set([0, Math.floor(picks.length / 2), picks.length - 1])].filter((i) => picks[i]).map((i) => ({ pk: [picks[i]!], men: [] })), ...prospects.slice(0, 3).map((x) => ({ pk: [], men: [x] })), { pk: picks.slice(-2), men: prospects.slice(0, 1) }]
  let looked = 0
  for (const d of deals) {
    if (c.userTradeBlockReason([d.t.id], [d.g.id], d.team, {})) continue
    if (++looked > 250) break
    for (const x of extras) {
      const proposal = { partnerTeamId: d.team as string, givePlayerIds: [d.g.id, ...x.men] as string[], givePickIds: x.pk, receivePlayerIds: [d.t.id as string], receivePickIds: [] }
      const { give, receive } = c.proposalPackages(proposal)
      if (c.evaluateUserProposal(c.data.teams.get(d.team)!, give, receive, c.rngFor(7006, c.currentDay, looked), new Set(), new Set(x.men)).verdict !== 'accept') continue
      const v = career.proposeTrade(proposal).verdict
      if (v === 'accept' || v === 'pending') return 1
    }
  }
  return 0
}

describe.skipIf(!process.env.SS_RUN)('standings spread', () => {
  it('plays careers and reports the spread', () => {
    for (const kv of (process.env.SS_SET ?? '').split(',').filter(Boolean)) {
      const [path, v] = kv.split('=') as [string, string], [tn, k] = path.split('.') as [string, string]
      const t = ({ ...physics, ...special, ...brain, ...sim } as unknown as Record<string, Record<string, number | boolean>>)[tn]
      if (!t || !(k in t)) throw new Error(`unknown ${path}`)
      t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
    }
    const seed = Number(process.env.SS_SEED ?? 2029), seasons = Number(process.env.SS_SEASONS ?? 3)
    const db = process.env.SS_MOD_DB
    const data = db && existsSync(db) ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))), { seed }) : generateFictionalWorld({ seed })
    const skill = (id: Team['id']): number => {
      const t = data.teams.get(id)!
      const sk = [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()].map((x) => data.players.get(x)).filter((x): x is Player => !!x)
      return sk.reduce((n, q) => n + q.composites.scoring + q.composites.playmaking + q.composites.puckControl + q.composites.skating + q.composites.defensiveZone + q.composites.takeaway, 0) / Math.max(1, sk.length)
    }
    const club = process.env.SS_BEST ? [...data.league.teams].sort((x, y) => skill(y) - skill(x))[0]! : data.league.teams[3]!
    if (process.env.SS_WATCH) holder.watch = club
    const career = new Career(data, seed, club)
    interface Row { gp: number; pts: number; gf: number; ga: number; sf: number; sa: number; off: number; def: number; gol: number; abi: number }
    const years = new Map<number, Map<string, Row>>()
    const nhl = new Set(data.league.teams.map((t) => t as string))
    holder.tap = ((home, away, resolve, res) => {
      if (career.seasonPhase !== 'regularSeason' || !nhl.has(home.id as string) || !nhl.has(away.id as string)) return
      let y = years.get(career.year)
      if (!y) years.set(career.year, (y = new Map()))
      const shots = (t: Team): number => t.roster.reduce((n, id) => n + (res.playerStats.get(id)?.shots ?? 0), 0)
      const so = res.decidedBy === 'shootout'
      for (const [t, gf, ga, sf, sa] of [[home, res.homeGoals, res.awayGoals, shots(home), shots(away)], [away, res.awayGoals, res.homeGoals, shots(away), shots(home)]] as Array<[Team, number, number, number, number]>) {
        let r = y.get(t.id as string)
        if (!r) y.set(t.id as string, (r = { gp: 0, pts: 0, gf: 0, ga: 0, sf: 0, sa: 0, off: 0, def: 0, gol: 0, abi: 0 }))
        r.gp++
        r.pts += gf > ga ? 2 : res.decidedBy === 'regulation' ? 0 : 1
        r.gf += gf - (so && gf > ga ? 1 : 0); r.ga += ga - (so && ga > gf ? 1 : 0); r.sf += sf; r.sa += sa
        const sk = [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()].map(resolve)
        r.off += sk.reduce((s, p) => s + p.composites.scoring * 0.6 + p.composites.playmaking * 0.4, 0) / sk.length
        r.def += sk.reduce((s, p) => s + p.composites.defensiveZone * 0.6 + p.composites.takeaway * 0.4, 0) / sk.length
        r.abi += dressed(t).reduce((n, id) => n + read((career as unknown as Desk).data.players.get(id) ?? resolve(id)), 0) / Math.max(1, dressed(t).length)
        r.gol += resolve(t.lines.goalies[0]!).composites.goaltending
      }
    }) as Tap
    const caps = new Map<number, number>()
    let last = -99, tries = 0, deals = 0
    const look = (): void => {
      const c = career as unknown as Desk
      if (career.seasonPhase === 'regularSeason' && !caps.has(career.year)) {
        const mine = c.data.teams.get(career.userTeamId)!
        const goalies = mine.roster.map((id) => c.data.players.get(id)!).filter((p) => p?.position === 'G').reduce((n, p) => n + p.contract.salary, 0)
        caps.set(career.year, capMax([...nhl].flatMap((t) => c.data.teams.get(t as Team['id'])!.roster.map((id) => c.data.players.get(id)!)).filter(Boolean), mine.finances.salaryCap * 0.96 - goalies))
      }
      if (!process.env.SS_STACK || Math.abs(c.currentDay - last) < 4) return
      last = c.currentDay; tries++
      const farm = [...c.data.players.values()].filter((p) => p.rightsTeamId === career.userTeamId && p.age <= 22 && !dressed(c.data.teams.get(career.userTeamId)!).includes(p.id)).sort((x, y) => ceiling(y) - ceiling(x)).slice(0, 3).map((p) => p.id)
      deals += shop(career, farm)
    }
    runAutopilot(career, { seasons, source: 'spread', onStep: look })
    if (process.env.SS_STACK) console.log(`stacked: ${tries} looks, ${deals} deals tabled`)
    for (const [year, m] of years) {
      const rs = [...m.values()]
      const n = rs.reduce((s, r) => s + r.gp, 0)
      if (n < 32 * 70) continue
      const pts = rs.map((r) => (r.pts / r.gp) * 82)
      const row = {
        tag: process.env.SS_TAG ?? '', seed, year, import: !!db, sd: +sd(pts).toFixed(1), top: Math.round(Math.max(...pts)), bottom: Math.round(Math.min(...pts)), user: Math.round(((m.get(club as string)?.pts ?? 0) / Math.max(1, m.get(club as string)?.gp ?? 1)) * 82),
        gdSd: +sd(rs.map((r) => ((r.gf - r.ga) / r.gp) * 82)).toFixed(1), gf: +(rs.reduce((s, r) => s + r.gf, 0) / n).toFixed(3),
        shots: +(rs.reduce((s, r) => s + r.sf, 0) / n).toFixed(2), svPct: +(1 - rs.reduce((s, r) => s + r.ga, 0) / rs.reduce((s, r) => s + r.sa, 0)).toFixed(4),
        offSd: +sd(rs.map((r) => r.off / r.gp)).toFixed(2), defSd: +sd(rs.map((r) => r.def / r.gp)).toFixed(2), golSd: +sd(rs.map((r) => r.gol / r.gp)).toFixed(2),
        cOff: +corr(pts, rs.map((r) => r.off / r.gp)).toFixed(2), cDef: +corr(pts, rs.map((r) => r.def / r.gp)).toFixed(2), cGol: +corr(pts, rs.map((r) => r.gol / r.gp)).toFixed(2),
        abiSd: +sd(rs.map((r) => r.abi / r.gp)).toFixed(2), abiBest: +Math.max(...rs.map((r) => r.abi / r.gp)).toFixed(1), abiMean: +(rs.reduce((n, r) => n + r.abi / r.gp, 0) / rs.length).toFixed(1), abiWorst: +Math.min(...rs.map((r) => r.abi / r.gp)).toFixed(1),
        abiUser: +((m.get(club as string)?.abi ?? 0) / Math.max(1, m.get(club as string)?.gp ?? 1)).toFixed(1), capMax: +(caps.get(year) ?? 0).toFixed(1), stack: !!process.env.SS_STACK, parity: process.env.SS_PARITY ?? 'game', watch: !!process.env.SS_WATCH, set: process.env.SS_SET ? 1 : 0,
      }
      if (process.env.SS_OUT) appendFileSync(process.env.SS_OUT, JSON.stringify(row) + '\n')
      else console.log(JSON.stringify(row))
    }
    expect(years.size).toBeGreaterThan(0)
  }, 7_200_000)
})
