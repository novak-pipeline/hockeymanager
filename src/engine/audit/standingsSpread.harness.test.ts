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

describe.skipIf(!process.env.SS_RUN)('standings spread', () => {
  it('plays careers and reports the spread', () => {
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
    interface Row { gp: number; pts: number; gf: number; ga: number; sf: number; sa: number; off: number; def: number; gol: number }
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
        if (!r) y.set(t.id as string, (r = { gp: 0, pts: 0, gf: 0, ga: 0, sf: 0, sa: 0, off: 0, def: 0, gol: 0 }))
        r.gp++
        r.pts += gf > ga ? 2 : res.decidedBy === 'regulation' ? 0 : 1
        r.gf += gf - (so && gf > ga ? 1 : 0); r.ga += ga - (so && ga > gf ? 1 : 0); r.sf += sf; r.sa += sa
        const sk = [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()].map(resolve)
        r.off += sk.reduce((s, p) => s + p.composites.scoring * 0.6 + p.composites.playmaking * 0.4, 0) / sk.length
        r.def += sk.reduce((s, p) => s + p.composites.defensiveZone * 0.6 + p.composites.takeaway * 0.4, 0) / sk.length
        r.gol += resolve(t.lines.goalies[0]!).composites.goaltending
      }
    }) as Tap
    runAutopilot(career, { seasons, source: 'spread' })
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
      }
      if (process.env.SS_OUT) appendFileSync(process.env.SS_OUT, JSON.stringify(row) + '\n')
      else console.log(JSON.stringify(row))
    }
    expect(years.size).toBeGreaterThan(0)
  }, 7_200_000)
})
