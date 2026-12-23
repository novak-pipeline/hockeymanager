/**
 * FEEDER LEAGUES HARNESS: the shipped fictional world's junior, college and European
 * leagues, measured (docs/WORLD-AUDIT.md, "The fictional world"). Gated:
 *
 *   FL_RUN=1 FL_WORLD=fictional FL_SEED=2029 FL_SEASONS=3 FL_OUT=<dir> \
 *     npx vitest run src/engine/career/autopilot/feederLeagues.harness.test.ts --maxWorkers=1
 *
 * FL_WORLD: fictional (what ships) | bare (no feeder leagues) | import (AP_MOD_DB).
 * FL_MODE:  play (autopilot career, league bands) | time (creation, days, save size).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import type { Player } from '@domain'
import { generateLeague, type LeagueData } from '@data/generate'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data'
import { eyesOn, knowledgeOf } from '@engine/league/scouting'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { Career } from '../career'
import { runAutopilot } from './autopilot'
import { samplePayroll } from './worldHealth'

const SEED = Number(process.env.FL_SEED ?? 2029)
const SEASONS = Number(process.env.FL_SEASONS ?? 3)
const WORLD = process.env.FL_WORLD ?? 'fictional'
const OUT = process.env.FL_OUT ?? join(tmpdir(), 'feeder-leagues')
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function load(): LeagueData {
  if (WORLD === 'import') return loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed: SEED })
  return WORLD === 'bare' ? generateLeague({ seed: SEED }) : generateFictionalWorld({ seed: SEED })
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const round1 = (x: number): number => Math.round(x * 10) / 10
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const out = (tag: string, rows: unknown): void => {
  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, `${tag}-${WORLD}-${SEED}.json`), JSON.stringify(rows, null, 1))
}

/** Every man on a world club, by age. */
function worldMen(c: any): Player[] {
  const men: Player[] = []
  for (const comp of c.data.league.competitions ?? []) for (const tid of comp.teamIds) for (const id of c.data.teams.get(tid)?.roster ?? []) {
    const p = c.data.players.get(id) as Player | undefined
    if (p) men.push(p)
  }
  return men
}

function opening(c: any): Record<string, unknown> {
  const men: Player[] = []
  let minRoster = 99
  let minAiRoster = 99
  for (const tid of c.data.league.teams) {
    const t = c.data.teams.get(tid)
    minRoster = Math.min(minRoster, t.roster.length)
    if (tid !== c.userTeamId) minAiRoster = Math.min(minAiRoster, t.roster.length)
    for (const id of t.roster) men.push(c.data.players.get(id))
  }
  const n = (f: (p: Player) => boolean): number => men.filter(f).length
  const ovr = men.map(ratedOverall).sort((a, b) => b - a)
  const at = (lo: number, hi: number): Player[] => men.filter((p) => p.age >= lo && p.age <= hi)
  const band = (lo: number, hi: number): string => `${at(lo, hi).length} @ ${round1(mean(at(lo, hi).map(ratedOverall)))}`
  const pay = [...samplePayroll(c).entries()].filter(([id]) => id !== c.userTeamId).map(([, v]) => v)
  const world = worldMen(c)
  const cohort: Record<string, unknown> = {}
  for (let a = 15; a <= 22; a++) {
    const all = ([...c.data.players.values()] as Player[]).filter((p) => p.age === a && p.retiredYear === undefined)
    const pot = all.map(ratedPotential).sort((x, y) => y - x)
    const ge = (v: number): number => pot.filter((x) => x >= v).length
    const cur = all.map(ratedOverall)
    cohort[a] = `${all.length} (world ${world.filter((p) => p.age === a).length}, undrafted ${all.filter((p) => !p.nhlDrafted).length}) pot 60+/70+/80+ ${ge(60)}/${ge(70)}/${ge(80)} rank1/10/32/64/224 ${[1, 10, 32, 64, 224].map((r) => pot[r - 1] ?? '-').join('/')} cur 50+/60+/70+ ${cur.filter((x) => x >= 50).length}/${cur.filter((x) => x >= 60).length}/${cur.filter((x) => x >= 70).length}`
  }
  return {
    year: c.year, bigClubMen: men.length, minRoster, minAiRoster,
    under20: n((p) => p.age < 20), elc: n((p) => !!p.contract.entryLevel), a23to29: n((p) => p.age >= 23 && p.age <= 29),
    a23to29noClub: c.faPool.map((id: any) => c.data.players.get(id)).filter((p: Player | undefined) => p && p.age >= 23 && p.age <= 29).length,
    faPool: c.faPool.length,
    meanAge: round1(mean(men.map((p) => p.age))), meanOvr: round1(mean(ovr)), top200: round1(mean(ovr.slice(0, 200))), top20: round1(mean(ovr.slice(0, 20))),
    byAge: { '18-19': band(18, 19), '20-22': band(20, 22), '23-26': band(23, 26), '27-30': band(27, 30), '31-34': band(31, 34), '35+': band(35, 60) },
    aiBelowFloor: pay.filter((v) => v.belowFloor).length, aiMedianCap: round1([...pay.map((v) => v.capPct * 100)].sort((a, b) => a - b)[pay.length >> 1] ?? 0),
    players: c.data.players.size, worldMen: world.length, cohort,
  }
}

function classKnowledge(c: any): Record<string, unknown> {
  const r = c.getDraftRankings()
  const ranks = Object.entries(r.fullRankById as Record<string, number>).sort((a, b) => a[1] - b[1])
  const k = ranks.map(([id]) => knowledgeOf(c.scouting, id))
  const known = (n: number, v: number): number => k.slice(0, n).filter((x) => x >= v).length
  const recs = (c.scouting.recommendations ?? []) as Array<{ playerId: string }>
  return {
    day: c.currentDay, board: ranks.length, seen20: known(9999, 20), seen40: known(9999, 40), seen60: known(9999, 60),
    top100seen20: known(100, 20), top100seen60: known(100, 60),
    top100twoEyes: ranks.slice(0, 100).filter(([id]) => eyesOn(c.scouting, id).length >= 2).length, twoEyes: ranks.filter(([id]) => eyesOn(c.scouting, id).length >= 2).length, scouts: c.scouting.assignments.length, scoutBoard: r.scoutBoard?.length ?? 0, finds: recs.length,
  }
}

describe.skipIf(!process.env.FL_RUN)('feeder leagues', () => {
  it.skipIf(process.env.FL_MODE !== undefined && process.env.FL_MODE !== 'play')('plays a career and files the league bands', () => {
    const c = new Career(load(), SEED, (() => 't3' as any)()) as any
    const rows: Array<Record<string, any>> = []
    const seen = new Set<string>()
    const once = (key: string, f: () => void): void => { if (!seen.has(key)) { seen.add(key); f() } }
    const rowOf = (year: number): Record<string, any> => {
      let r = rows.find((x) => x.year === year)
      if (!r) { r = { year }; rows.push(r) }
      return r
    }
    const look = (): void => {
      const y = c.year as number
      const os = c.offseason
      if (!os && c.phase === 'regularSeason') {
        once(`open${y}`, () => { rowOf(y).opening = opening(c) })
        if (c.currentDay >= 20) once(`oct${y}`, () => { rowOf(y).october = classKnowledge(c) })
        if (c.currentDay >= 100) once(`jan${y}`, () => { rowOf(y).january = classKnowledge(c) })
      }
      if (c.phase === 'playoffs') once(`po${y}`, () => {
        const pts = c.getStandings().overall.map((s: any) => s.points) as number[]
        const m = mean(pts)
        rowOf(y).pointsSD = round1(Math.sqrt(mean(pts.map((p) => (p - m) ** 2))))
      })
      if (os?.stage === 'draft') once(`dr${y}`, () => {
        rowOf(y).draft = classKnowledge(c)
        const cls = c.data.league.draftClasses.find((x: any) => x.year === y + 1)
        const homes = c.worldClubInfoByPid() as Map<string, { leagueAbbr: string }>
        const by: Record<string, number> = {}
        for (const p of (cls?.prospects ?? []).slice(0, 224)) { const k = homes.get(p.playerId)?.leagueAbbr ?? 'none'; by[k] = (by[k] ?? 0) + 1 }
        rowOf(y).draftFrom = by
      })
      if (os?.stage === 'freeAgency') once(`fa${y}`, () => {
        const pool = c.faPool.map((id: any) => c.data.players.get(id)).filter(Boolean) as Player[]
        const ge = (v: number): number => pool.filter((p) => ratedOverall(p) >= v).length
        rowOf(y).faClass = { size: pool.length, u21: pool.filter((p) => p.age < 21).length, o50: ge(50), o60: ge(60), o70: ge(70) }
      })
      out('play', rows)
    }
    look()
    const trace = runAutopilot(c, { seasons: SEASONS, source: `feeder ${WORLD}`, onStep: look })
    look()
    for (const e of c.data.league.worldHistory?.international ?? []) (rowOf(e.year).intl ??= []).push(`${e.name}: ${e.rosters.length} nations, ${e.rosters.reduce((s: number, [, ids]: any) => s + ids.length, 0)} men, gold ${e.gold}`)
    rows.push({ issues: { critical: trace.summary.critical, major: trace.summary.major, minor: trace.summary.minor }, list: trace.issues.filter((i: any) => i.severity !== 'minor').slice(0, 40).map((i: any) => `${i.severity} s${i.season} d${i.day} ${i.message} ${i.context ?? ''}`), telemetryElcs: c.telemetry.all() })
    out('play', rows)
    if (process.env.FL_SAVE) writeFileSync(process.env.FL_SAVE, JSON.stringify(c.exportSnapshot('feeder', new Date(0).toISOString())))
    expect(trace.meta.seasonsPlayed).toBeGreaterThan(0)
  }, 14_400_000)

  it.skipIf(process.env.FL_MODE !== 'census')('files opening night, league by league', () => {
    const c = new Career(load(), SEED, 't3' as any) as any
    const q = (xs: number[], f: number): number => xs.sort((a, b) => a - b)[Math.floor(f * (xs.length - 1))] ?? 0
    const leagues = (c.data.league.competitions ?? []).map((comp: any) => {
      const men = comp.teamIds.flatMap((t: any) => c.data.teams.get(t).roster.map((id: any) => c.data.players.get(id))) as Player[]
      const o = men.map(ratedOverall)
      return `${comp.abbrev} ${comp.tier} ${comp.teamIds.length}t ${men.length}p games ${comp.schedule.length} ovr ${[0.1, 0.5, 0.9, 1].map((f) => q(o, f)).join('/')} age ${q(men.map((p) => p.age), 0.5)} drafted ${men.filter((p) => p.nhlDrafted).length}`
    })
    out('census', [{ year: c.year, opening: opening(c), leagues, sample: worldMen(c).slice(0, 12).map((p) => `${p.name} ${p.age} ${p.position} ${p.nationality} ${p.birthplace}`) }])
  }, 600_000)

  it.skipIf(process.env.FL_MODE !== 'time')('times creation, days and the save', () => {
    const t0 = performance.now()
    const data = load()
    const t1 = performance.now()
    const c = new Career(data, SEED, 't3' as any) as any
    const t2 = performance.now()
    const size = (): Record<string, number> => {
      const s = JSON.stringify(c.exportSnapshot('t', new Date(0).toISOString()))
      return { rawMB: round1(s.length / 1e6), gzMB: Math.round(gzipSync(s).length / 1e4) / 100 }
    }
    const res: Record<string, any> = { world: WORLD, seed: SEED, loadMs: Math.round(t1 - t0), careerMs: Math.round(t2 - t1), players: data.players.size, saveNew: size() }
    const by: Record<string, { ms: number; steps: number; max: number }> = {}
    const start = c.year as number
    let guard = 0
    while (c.year < start + SEASONS && guard++ < 6000) {
      const year = c.year
      const phase = `${year}-${c.phase}`
      const a = performance.now()
      if (c.draftPending()) c.autoDraft()
      else c.step()
      const ms = performance.now() - a
      const b = (by[c.year !== year ? `${year}-rollover` : phase] ??= { ms: 0, steps: 0, max: 0 })
      b.ms += ms; b.steps++; b.max = Math.max(b.max, ms)
      if (c.year !== year) res[`saveAfter${year}`] = { ...size(), players: c.data.players.size }
    }
    res.perStep = Object.fromEntries(Object.entries(by).map(([k, b]) => [k, `${round1(b.ms / b.steps)} ms x ${b.steps} (max ${Math.round(b.max)})`]))
    out('time', res)
    expect(c.year).toBeGreaterThan(start)
  }, 14_400_000)
})
