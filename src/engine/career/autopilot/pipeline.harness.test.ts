/**
 * Draftee pipeline tracer. Plays an autopilot career and writes one NDJSON line per
 * snapshot: every man with a recent draft pedigree and every man on an NHL or AHL
 * roster, with where he is, his rating, ceiling and deal.
 * Read-only: it must not change the run it observes.
 *
 *   AP_PIPE=1 AP_SEASONS=6 AP_SEED=2029 AP_PIPE_OUT=<file> AP_TIMEOUT_MS=7200000 \
 *     npx vitest run src/engine/career/autopilot/pipeline.harness.test.ts --no-file-parallelism
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { computeComposites, overall, ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { renderWorldSummary } from './worldHealth'
import type { Player, Team } from '@domain'
import { Career } from '../career'
import { runAutopilot } from './autopilot'

const SEED = Number(process.env.AP_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 6)
const OUT = process.env.AP_PIPE_OUT ?? join(process.cwd(), `pipeline-${SEED}.ndjson`)
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(): LeagueData {
  if (existsSync(MOD_DB)) return loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed: SEED })
  return generateFictionalWorld({ seed: SEED })
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function lineupIds(t: Team): Set<string> {
  const ids = new Set<string>()
  const l: any = t.lines
  for (const line of l?.forwards ?? []) for (const id of line ?? []) ids.add(id as string)
  for (const pair of l?.defensePairs ?? []) for (const id of pair ?? []) ids.add(id as string)
  if (l?.goalies) for (const id of l.goalies) ids.add(id as string)
  if (l?.startingGoalie) ids.add(l.startingGoalie as string)
  return ids
}

/** The competition a world club plays in (OHL, SHL, ...), for the junior-rule breakdown. */
let leagueIdx: Map<string, string> | null = null
function leagueOf(c: any, teamId: string): string | null {
  if (!leagueIdx) {
    leagueIdx = new Map()
    for (const comp of c.data.league.competitions ?? []) for (const t of comp.teamIds) leagueIdx.set(t as string, comp.abbrev as string)
  }
  return leagueIdx.get(teamId) ?? null
}

function row(c: any, start: number, p: Player, team: Team | undefined, dressed: boolean): Record<string, unknown> {
  const gp = (lg: 'nhl' | 'ahl'): number => p.stats.filter((s) => (s.league ?? 'nhl') === lg && s.season >= start).reduce((a, s) => a + s.gamesPlayed, 0)
  const allNhl = p.stats.filter((s) => (s.league ?? 'nhl') === 'nhl').reduce((a, s) => a + s.gamesPlayed, 0)
  const k = p.contract as any
  return {
    id: p.id, age: p.age, pos: p.position, ovr: ratedOverall(p as any), pot: ratedPotential(p as any), comp: Math.round(overall(p.composites, p.position)), bo: p.baseOverall ?? null, bp: p.basePotential ?? null,
    tier: team ? (team.tier ?? 'nhl') : (c.faPool.includes(p.id) ? 'fa' : 'none'), team: team?.abbreviation ?? null,
    dressed, rights: p.rightsTeamId ?? null, dy: p.draftYear ?? null, dr: p.draftRound ?? null, dov: p.draftOverall ?? null,
    elc: !!k?.entryLevel, cy: k?.yearsRemaining ?? k?.years ?? null, sal: k?.salary ?? null, tw: k?.twoWay ?? null,
    gpN: gp('nhl'), gpA: gp('ahl'), gpAll: allNhl, ret: p.retiredYear ?? null,
    lg: team && (team.tier ?? 'nhl') === 'world' ? leagueOf(c, team.id as string) : null,
    lapsed: p.lapsedRights ? 1 : 0, nat: (p as any).nationality ?? null,
    gen: (p.externalId ?? '').startsWith('gen-') ? 1 : 0,
  }
}

/** Ceiling of a man on the computed scale (what a generated man reads). */
const potComp = (p: Player): number => overall(computeComposites(p.potential, p.role, p.position), p.position)

/** Per birth cohort (age) and origin: size, positions, ceilings and where they sit now. */
function cohortCensus(c: any): Record<string, unknown> {
  const groups = new Map<string, Player[]>()
  for (const p of c.data.players.values() as Iterable<Player>) {
    if (p.retiredYear !== undefined || p.age < 16 || p.age > 30) continue
    const k = `${p.age}|${(p.externalId ?? '').startsWith('gen-') ? 'gen' : 'imp'}`
    const g = groups.get(k)
    if (g) g.push(p)
    else groups.set(k, [p])
  }
  const out: Record<string, unknown> = {}
  for (const [k, ps] of groups) {
    const pot = ps.map((p) => ratedPotential(p as any)).sort((a, b) => b - a)
    const cur = ps.map((p) => ratedOverall(p as any))
    const comp = ps.map((p) => overall(p.composites, p.position))
    const pc = ps.map(potComp)
    const ge = (xs: number[], v: number): number => xs.filter((x) => x >= v).length
    const byPot = [...ps].sort((a, b) => ratedPotential(b as any) - ratedPotential(a as any))
    const posIn = (n: number, x: string): number => byPot.slice(0, n).filter((p) => p.position === x).length
    out[k] = {
      n: ps.length,
      pos: ['C', 'W', 'D', 'G'].map((x) => ps.filter((p) => p.position === x).length),
      pot: [60, 70, 80].map((v) => ge(pot, v)), potC: [60, 70, 80].map((v) => ge(pc, v)),
      rank: [1, 10, 32, 64, 100, 224].map((r) => pot[r - 1] ?? null),
      cur: [60, 70, 80].map((v) => ge(cur, v)), comp: [60, 70, 80].map((v) => ge(comp, v)),
      top32: { D: posIn(32, 'D'), G: posIn(32, 'G') }, top64: { D: posIn(64, 'D'), G: posIn(64, 'G') },
      liftOver60: (() => { const xs = ps.filter((p) => overall(p.composites, p.position) >= 60); return xs.length ? Math.round(xs.reduce((s, p) => s + ratedOverall(p as any) - overall(p.composites, p.position), 0) / xs.length * 100) / 100 : null })(),
    }
  }
  return out
}

/** League shape for the season just played: talent on both scales, the weakest club, ages. */
function leagueShape(c: any): Record<string, unknown> {
  const rated: number[] = []
  const comp: number[] = []
  const clubs: Array<{ abbr: string; rated: number; comp: number }> = []
  const ages: number[] = []
  for (const tid of c.data.league.teams) {
    const t = c.data.teams.get(tid) as Team | undefined
    if (!t) continue
    const ps = t.roster.map((id) => c.data.players.get(id) as Player | undefined).filter((p): p is Player => !!p)
    for (const p of ps) { rated.push(ratedOverall(p as any)); comp.push(overall(p.composites, p.position)); ages.push(p.age) }
    const sk = ps.filter((p) => p.position !== 'G')
    const top18 = (f: (p: Player) => number): number => { const v = sk.map(f).sort((a, b) => b - a).slice(0, 18); return v.reduce((s, x) => s + x, 0) / Math.max(1, v.length) }
    clubs.push({ abbr: t.abbreviation, rated: top18((p) => ratedOverall(p as any)), comp: top18((p) => overall(p.composites, p.position)) })
  }
  const top = (xs: number[]): number => { const v = [...xs].sort((a, b) => b - a).slice(0, 200); return Math.round(v.reduce((s, x) => s + x, 0) / v.length * 10) / 10 }
  clubs.sort((a, b) => a.rated - b.rated)
  const weakComp = Math.min(...clubs.map((x) => x.comp))
  const share = (lo: number, hi: number): number => Math.round(ages.filter((a) => a >= lo && a <= hi).length / ages.length * 1000) / 10
  return {
    top200Rated: top(rated), top200Comp: top(comp),
    weakestTop18Rated: Math.round(clubs[0]!.rated * 10) / 10, weakestClub: clubs[0]!.abbr, weakestTop18Comp: Math.round(weakComp * 10) / 10,
    medianTop18Rated: Math.round(clubs[clubs.length >> 1]!.rated * 10) / 10,
    ageShare: { u23: share(0, 22), a23_26: share(23, 26), a27_30: share(27, 30), o30: share(31, 99) },
    meanAge: Math.round(ages.reduce((s, a) => s + a, 0) / ages.length * 10) / 10,
  }
}

describe.skipIf(!process.env.AP_PIPE)('draftee pipeline trace', () => {
  it('plays and traces', () => {
    const data = loadLeague()
    const teamIdx = process.env.AP_TEAM != null ? Number(process.env.AP_TEAM) : Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!) as any
    const start: number = career.year
    writeFileSync(OUT, '')
    let last = ''
    let censusTaken = false
    const snap = (c: any, tag: string): void => {
      const players: Record<string, unknown>[] = []
      const owner = new Map<string, Team>()
      const dressed = new Set<string>()
      const parent = new Map<string, string>()
      for (const t of c.data.teams.values() as Iterable<Team>) if (t.affiliateId) parent.set(t.affiliateId as string, t.abbreviation)
      for (const t of c.data.teams.values() as Iterable<Team>) {
        for (const id of t.roster) owner.set(id as string, t)
        if ((t.tier ?? 'nhl') !== 'world') for (const id of lineupIds(t)) dressed.add(id)
      }
      for (const p of c.data.players.values() as Iterable<Player>) {
        const t = owner.get(p.id as string)
        const pro = t && (t.tier ?? 'nhl') !== 'world'
        const drafted = p.draftYear !== undefined && p.draftYear >= start - 6
        if (!pro && !drafted) continue
        players.push({ ...row(c, start, p, t, dressed.has(p.id as string)), org: t ? parent.get(t.id as string) ?? t.abbreviation : null })
      }
      // How young men in the wider world measure up against the development expectation.
      const perf: Record<string, unknown>[] = []
      if (c.seasonPhase === 'playoffs') {
        const strength = c.worldStrengthByPlayer()
        for (const comp of c.data.league.competitions ?? []) {
          if (comp.tier !== 'simulated') continue
          for (const tid of comp.teamIds) {
            for (const id of c.data.teams.get(tid)?.roster ?? []) {
              const p = c.data.players.get(id) as Player
              if (!p || p.position === 'G' || p.age > 21) continue
              const d = c.combinedDevPerformance(id, strength)
              if (d.gamesPlayed < 20) continue
              const raw = c.worldSim.totals.get(id)
              perf.push({ lg: comp.abbrev, s: comp.strength, age: p.age, pos: p.position, comp: overall(p.composites, p.position), gp: d.gamesPlayed, nhle: d.points, rawPts: raw ? raw.goals + raw.assists : null })
            }
          }
        }
      }
      // The class order the clubs draft from, against the public board on draft morning.
      let board: Record<string, unknown> | undefined
      const cls = c.data.league.draftClasses.find((x: { year: number }) => x.year === c.year + 1)
      if (tag.endsWith('|draft') && cls) {
        const pub: Map<string, number> = c.analystRankMap('final')
        const ids: string[] = cls.prospects.slice(0, 224).map((x: { playerId: string }) => x.playerId as string)
        const pos = (id: string): string | undefined => (c.data.players.get(id) as Player | undefined)?.position
        const byPub = [...pub.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id)
        const clsPlayers = cls.prospects.map((x: { playerId: string }) => c.data.players.get(x.playerId) as Player | undefined).filter((p: Player | undefined): p is Player => !!p)
        const byCeil = [...clsPlayers].sort((a, b) => ratedPotential(b as any) - ratedPotential(a as any)).map((p) => p.id as string)
        const dIn = (xs: string[], n: number): number => xs.slice(0, n).filter((id) => pos(id) === 'D').length
        board = {
          classOrderTop32D: dIn(ids, 32), publicTop32D: dIn(byPub, 32), ceilingTop32D: dIn(byCeil, 32),
          classOrderTop64D: dIn(ids, 64), publicTop64D: dIn(byPub, 64), ceilingTop64D: dIn(byCeil, 64),
          classSize: cls.prospects.length, classGen: clsPlayers.filter((p: Player) => (p.externalId ?? '').startsWith('gen-')).length,
          outsidePublicTop224: ids.filter((id) => (pub.get(id) ?? 9999) > 224).length,
          goaliesInClass: ids.filter((id) => pos(id) === 'G').length,
          goaliesOnPublicTop224: [...pub.entries()].filter(([id, r]) => r <= 224 && pos(id) === 'G').length,
        }
      }
      // Where each man in the class plays on draft morning: the junior-rule origin.
      let classOrigin: Record<string, string | null> | undefined
      if (tag.endsWith('|draft') && cls) {
        classOrigin = {}
        for (const x of cls.prospects as Array<{ playerId: string }>) {
          const t = owner.get(x.playerId)
          classOrigin[x.playerId] = t ? leagueOf(c, t.id as string) ?? (t.tier ?? 'nhl') : null
        }
      }
      // League scoring for the season just played, to catch calibration drift.
      let scoring: Record<string, unknown> | undefined
      if (c.seasonPhase === 'playoffs') {
        const rows = c.getStandings().overall as Array<{ goalsFor: number; gamesPlayed: number }>
        const lines = [...c.totals.values()] as Array<{ goals: number; assists: number }>
        const pts = lines.map((t) => t.goals + t.assists)
        const skaterPts = [...c.totals.entries()].filter(([id]: [string]) => (c.data.players.get(id) as Player | undefined)?.position !== 'G').map(([, t]: [string, { goals: number; assists: number }]) => t.goals + t.assists).sort((a: number, b: number) => b - a)
        // Per NHL skater: composite, rated, origin, position, minutes, goals, assists.
        // Lets a run ask whether the rated lift over the composite buys anything on the ice.
        const prod: unknown[] = []
        for (const [id, t] of c.totals.entries() as Iterable<[string, { goals: number; assists: number; toi: number }]>) {
          const p = c.data.players.get(id) as Player | undefined
          if (!p || p.position === 'G' || !(t.toi > 0)) continue
          prod.push([overall(p.composites, p.position), ratedOverall(p as any), (p.externalId ?? '').startsWith('gen-') ? 1 : 0, p.position, Math.round(t.toi / 60), t.goals, t.assists, p.age])
        }
        scoring = {
          prod,
          shape: leagueShape(c),
          top10Pts: skaterPts.slice(0, 10), pts90: skaterPts.filter((x: number) => x >= 90).length, pts80: skaterPts.filter((x: number) => x >= 80).length,
          goalsPerGame: Math.round((rows.reduce((s, r) => s + r.goalsFor, 0) * 2 / Math.max(1, rows.reduce((s, r) => s + r.gamesPlayed, 0))) * 100) / 100,
          topPoints: Math.max(...pts), topGoals: Math.max(...lines.map((t) => t.goals)),
          hundredPoints: pts.filter((x) => x >= 100).length, fiftyGoals: lines.filter((t) => t.goals >= 50).length,
        }
      }
      const cohorts = !censusTaken || tag.endsWith('|draft') || tag === 'final' || tag.endsWith('|preseason') ? cohortCensus(c) : undefined
      censusTaken = true
      appendFileSync(OUT, JSON.stringify({ tag, year: c.year, user: c.userTeamId, phase: c.seasonPhase, players, perf, board, classOrigin, scoring, cohorts }) + '\n')
    }
    const trace = runAutopilot(career, {
      seasons: SEASONS,
      source: 'pipeline',
      onStep: (c: any) => {
        const os = c.seasonPhase === 'offseason' ? c.getOffseason()?.stage ?? '' : ''
        const key = `${c.year}|${c.seasonPhase}|${os}`
        if (key === last) return
        last = key
        if (c.seasonPhase !== 'offseason' || os === 'draft' || os === 'preseason') snap(c, key)
      },
    })
    snap(career, 'final')
    writeFileSync(OUT + '.telemetry.json', JSON.stringify({
      telemetry: career.telemetry.all(),
      world: trace.world, worldSummary: trace.worldSummary, seasons: trace.seasons, summary: trace.summary,
    }))
    if (trace.world && trace.worldSummary) writeFileSync(OUT + '.world.md', renderWorldSummary(trace.world, trace.worldSummary))
    expect(trace.meta.seasonsPlayed).toBeGreaterThan(0)
  }, Number(process.env.AP_TIMEOUT_MS ?? 7_200_000))
})
