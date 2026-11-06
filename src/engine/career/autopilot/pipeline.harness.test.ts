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
import { generateLeague, type LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { overall, ratedOverall, ratedPotential } from '@engine/ratings/composites'
import type { Player, Team } from '@domain'
import { Career } from '../career'
import { runAutopilot } from './autopilot'

const SEED = Number(process.env.AP_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 6)
const OUT = process.env.AP_PIPE_OUT ?? join(process.cwd(), `pipeline-${SEED}.ndjson`)
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(): LeagueData {
  if (existsSync(MOD_DB)) return loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed: SEED })
  return generateLeague({ seed: SEED })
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
    lapsed: p.lapsedRights ? 1 : 0, nat: (p as any).nationality ?? null,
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
        board = {
          outsidePublicTop224: ids.filter((id) => (pub.get(id) ?? 9999) > 224).length,
          goaliesInClass: ids.filter((id) => pos(id) === 'G').length,
          goaliesOnPublicTop224: [...pub.entries()].filter(([id, r]) => r <= 224 && pos(id) === 'G').length,
        }
      }
      // League scoring for the season just played, to catch calibration drift.
      let scoring: Record<string, unknown> | undefined
      if (c.seasonPhase === 'playoffs') {
        const rows = c.getStandings().overall as Array<{ goalsFor: number; gamesPlayed: number }>
        const lines = [...c.totals.values()] as Array<{ goals: number; assists: number }>
        const pts = lines.map((t) => t.goals + t.assists)
        scoring = {
          goalsPerGame: Math.round((rows.reduce((s, r) => s + r.goalsFor, 0) * 2 / Math.max(1, rows.reduce((s, r) => s + r.gamesPlayed, 0))) * 100) / 100,
          topPoints: Math.max(...pts), topGoals: Math.max(...lines.map((t) => t.goals)),
          hundredPoints: pts.filter((x) => x >= 100).length, fiftyGoals: lines.filter((t) => t.goals >= 50).length,
        }
      }
      appendFileSync(OUT, JSON.stringify({ tag, year: c.year, user: c.userTeamId, phase: c.seasonPhase, players, perf, board, scoring }) + '\n')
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
    expect(trace.meta.seasonsPlayed).toBeGreaterThan(0)
  }, Number(process.env.AP_TIMEOUT_MS ?? 7_200_000))
})
