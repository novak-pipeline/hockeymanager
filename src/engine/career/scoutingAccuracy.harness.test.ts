/**
 * SCOUTING ACCURACY HARNESS — is it too easy for our scouts to find gems?
 * (docs/SCOUTING-ACCURACY.md has the numbers and the verdict.)
 *
 * Runs only when asked; one (seed, budget) per process so heavy runs go one at a time:
 *
 *   SA_RUN=1 SA_SEED=2029 SA_BUDGET=typical SA_SEASONS=3 \
 *     npx vitest run src/engine/career/scoutingAccuracy.harness.test.ts --no-file-parallelism
 *   SA_REPORT=1 npx vitest run src/engine/career/scoutingAccuracy.harness.test.ts   (merges every JSON in SA_OUT)
 *
 * Env: SA_MOD_DB (imported database.json; default mods/nhl-ehm/database.json, else the
 * fictional league) · SA_OUT (JSON dir, default $TMP/scouting-accuracy) · SA_TAG (file tag).
 *
 * What one run does: plays SA_SEASONS seasons as a GM who leaves the scouts on their
 * default draft-class brief. Budget `typical` keeps the club's own scouting staff;
 * `maxed` replaces it with twelve elite scouts (rating 92, judgment 95). Every week it
 * samples how well the department knows the public top 100. On each draft day, before a
 * pick, it files the class: knowledge, the ceiling the profile shows, its stars, the
 * hidden truth, the public rank and the department's board value. Each class is then
 * developed OFFLINE to age 26 with the real offseason development pass (developPlayers:
 * devArc, ceiling drift, growth), three times with different luck, and its peak is the
 * outcome the scouts' read is judged against. (Offline means no in-season pass and no
 * production feedback: a fair, identical treatment for every kid, not the full career.)
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { agedPotential, overallToStars, ratedOverall } from '@engine/ratings/composites'
import { knowledgeOf, accuracyOf, eyesOn, seenCurrent } from '@engine/league/scouting'
import { developPlayers } from '@engine/league/offseason'
import { positionFactor, productionStanding, productionWeight, reentryPenalty } from '@engine/league/draftRankings'
import { Rng } from '@engine/shared/rng'
import type { Player } from '@domain/player'
import type { PlayerId } from '@domain/ids'
import { Career } from './career'

const OUT = process.env.SA_OUT ?? join(tmpdir(), 'scouting-accuracy')
const MOD_DB = process.env.SA_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

/* eslint-disable @typescript-eslint/no-explicit-any */

interface ProspectRow {
  id: string
  pos: string
  age: number
  k: number            // department knowledge at the draft
  acc: number          // read accuracy (best judgment that watched him)
  shown: number        // the ceiling our department shows (overall points)
  shownLo?: number     // the shown range, when the build exposes one
  shownHi?: number
  shownStars: number
  truth: number        // hidden agedPotential at the draft
  current: number
  publicRank: number   // analyst full-order rank (1 = best)
  value: number        // department board value (the scout board's sort key)
  /** His current game as our file shows it (seenCurrent), what a GM weighs beside the stars. */
  seen?: number
  /** How many different scouts of ours saw him. */
  eyes?: number
  peaks: number[]      // offline peak overall at <= 26, one per luck seed
  /** Where each AI club has him on its own draft board (career.teamDraftBias on the class order; lower = sooner). */
  clubs?: number[]
  /** The pick he really went at in this career (1-based), and whether the GM made it. */
  pick?: number
  user?: boolean
}
interface ClassFile {
  seed: number
  budget: string
  year: number
  scouts: number
  /** Scouts per club across the league (median, min, max) — what "typical" means in this world. */
  leagueScouts?: { median: number; min: number; max: number; meanRating: number }
  regularBar: { skater: number; goalie: number }
  weekly: Array<{ day: number; k95: number; k80: number; meanK: number }>
  rows: ProspectRow[]
  /** In-career check (end of the run): each kid's real rating and NHL games so far. */
  after?: { year: number; rows: Array<{ id: string; age: number; now: number; nhlGp: number }> }
}

function loadLeague(seed: number): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    return { data: loadModDatabase(db, { seed }), source: 'imported' }
  }
  return { data: generateFictionalWorld({ seed }), source: 'fictional' }
}

/** The bar for an NHL regular: the 18th-best skater / 2nd-best goalie on a club, median over the league. */
function regularBar(career: any): { skater: number; goalie: number } {
  const data: LeagueData = career.data
  const sk: number[] = [], gk: number[] = []
  for (const tid of data.league.teams) {
    const t = data.teams.get(tid)
    if (!t) continue
    const ps = t.roster.map((id) => data.players.get(id)).filter((p): p is Player => !!p)
    const s = ps.filter((p) => p.position !== 'G').map(ratedOverall).sort((a, b) => b - a)
    const g = ps.filter((p) => p.position === 'G').map(ratedOverall).sort((a, b) => b - a)
    if (s[17] !== undefined) sk.push(s[17])
    if (g[1] !== undefined) gk.push(g[1])
  }
  const med = (xs: number[]): number => { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(a.length / 2)] ?? 60 }
  return { skater: med(sk), goalie: med(gk) }
}

/** The department's board value for every candidate — the same formula getDraftRankings sorts on. */
function boardValues(career: any): Map<string, { value: number; current: number; publicCeil: number }> {
  const { board } = career.buildDraftBoard()
  const phase = career.draftRankPhase()
  const own = new Set((career.userTeam.roster as string[]).map(String))
  const standing = productionStanding([...board.values()].map((c: any) => c.input))
  const out = new Map<string, { value: number; current: number; publicCeil: number }>()
  for (const c of board.values()) {
    const id = c.row.playerId as string
    const isOwn = own.has(id)
    const k = isOwn ? 100 : knowledgeOf(career.scouting, id)
    const ceil = career.scoutedCeilingOf(c.player)
    const kw = Math.max(0, Math.min(1, k / 100))
    const valueCeil = ceil * kw + c.input.ceiling * (1 - kw)
    const base = valueCeil * 0.74 + c.input.current * 0.26
    const prod = standing(c.input) * productionWeight(phase)
    out.set(id, { value: base * positionFactor(c.input.position) - reentryPenalty(c.input.eligibility) + prod, current: c.input.current, publicCeil: c.input.ceiling })
  }
  return out
}

function offlinePeaks(clones: Player[], seeds: number[]): Map<string, number[]> {
  const out = new Map<string, number[]>()
  for (const s of seeds) {
    const players = new Map<PlayerId, Player>()
    for (const p of clones) players.set(p.id, structuredClone(p))
    const peak = new Map<string, number>()
    for (const p of players.values()) peak.set(p.id as string, ratedOverall(p))
    const rng = new Rng(s)
    for (let y = 0; y < 26 - 17; y++) {
      developPlayers({ players, gamesPlayedById: () => 60, year: 2026 + y, rng })
      for (const p of players.values()) {
        if (p.age > 27) continue
        peak.set(p.id as string, Math.max(peak.get(p.id as string) ?? 0, ratedOverall(p)))
      }
    }
    for (const [id, v] of peak) { const a = out.get(id) ?? []; a.push(v); out.set(id, a) }
  }
  return out
}

function snapshotClass(career: any, seed: number, budget: string, weekly: ClassFile['weekly']): ClassFile {
  const draft = career.offseason?.draft
  const board = boardValues(career)
  const full: Record<string, number> = career.getDraftRankings().fullRankById
  // The pool is the draft class the clubs pick from, in its public (consensus) order.
  const cls = (career.data as LeagueData).league.draftClasses.find((c) => c.year === draft?.year)
  const publicOrder: string[] = cls?.prospects.length
    ? [...cls.prospects].sort((a, b) => a.rank - b.rank).map((x) => x.playerId as string)
    : Object.entries(full).sort((a, b) => a[1] - b[1]).map(([id]) => id)
  const ids = publicOrder.filter((id) => career.data.players.has(id)).slice(0, 400)
  const clones: Player[] = []
  const rows: ProspectRow[] = []
  const rankOfId = new Map(cls?.prospects.map((x) => [x.playerId as string, x.rank]) ?? [])
  const clubIds = (career.data as LeagueData).league.teams.filter((t) => t !== career.userTeamId)
  ids.forEach((id, i) => {
    const p: Player = career.data.players.get(id)
    const k = knowledgeOf(career.scouting, id)
    const acc = accuracyOf(career.scouting, id)
    const shown = career.scoutedCeilingOf(p) as number
    const range = typeof career.scoutedCeilingRangeOf === 'function' ? career.scoutedCeilingRangeOf(p) : undefined
    const b = board.get(id)
    rows.push({
      id, pos: p.position, age: p.age, k: Math.round(k), acc: Math.round(acc * 100) / 100,
      shown, ...(range ? { shownLo: range.lo, shownHi: range.hi } : {}),
      shownStars: overallToStars(shown), truth: agedPotential(p), current: ratedOverall(p), eyes: eyesOn(career.scouting, id).length, seen: seenCurrent(ratedOverall(p), k, id, acc).currentSeen,
      publicRank: i + 1, value: b?.value ?? -999, peaks: [],
      clubs: clubIds.map((t) => {
        const pr = { playerId: p.id, rank: rankOfId.get(id) ?? i + 1 }
        return Math.round((pr.rank - (career.teamDraftBias(t, pr) as number)) * 10) / 10
      }),
    })
    clones.push(structuredClone(p))
  })
  const peaks = offlinePeaks(clones, [seed * 7 + 1, seed * 7 + 2, seed * 7 + 3])
  for (const r of rows) r.peaks = peaks.get(r.id) ?? []
  return {
    seed, budget, year: career.year, scouts: career.userScoutStaff().length, leagueScouts: leagueScouts(career),
    regularBar: regularBar(career), weekly: [...weekly], rows,
  }
}

function leagueScouts(career: any): NonNullable<ClassFile['leagueScouts']> {
  const counts: number[] = [], ratings: number[] = []
  for (const tid of (career.data as LeagueData).league.teams) {
    const sc = career.getTeamStaff(tid as string).scouts as Array<{ rating: number }>
    counts.push(sc.length)
    for (const s of sc) ratings.push(s.rating)
  }
  counts.sort((a, b) => a - b)
  return { median: counts[Math.floor(counts.length / 2)] ?? 0, min: counts[0] ?? 0, max: counts[counts.length - 1] ?? 0, meanRating: Math.round(mean(ratings)) }
}

/** A thin department: three average scouts (the fictional league's stock staff). */
function smallStaff(career: any): void {
  const staff = career.getTeamStaff(career.userTeamId as string)
  staff.scouts.splice(0, staff.scouts.length, ...Array.from({ length: 3 }, (_, i) => ({
    id: `stock-${i}`, name: `Stock Scout ${i + 1}`, role: 'scout', rating: 64, judgment: 68, demeanor: 'analytical',
  })))
  career.syncScoutRoster()
}

function eliteStaff(career: any): void {
  const staff = career.getTeamStaff(career.userTeamId as string)
  const nations = ['Canada', 'United States', 'Sweden', 'Finland', 'Russia', 'Czechia']
  staff.scouts.splice(0, staff.scouts.length, ...Array.from({ length: 12 }, (_, i) => ({
    id: `elite-${i}`, name: `Elite Scout ${i + 1}`, role: 'scout', rating: 92, judgment: 95,
    specialty: nations[i % nations.length], demeanor: 'analytical',
  })))
  career.syncScoutRoster()
}

describe.skipIf(!process.env.SA_RUN)('scouting accuracy — run', () => {
  it('plays seasons and files each draft class', () => {
    const seed = Number(process.env.SA_SEED ?? 2029)
    const budget = process.env.SA_BUDGET ?? 'typical'
    const seasons = Number(process.env.SA_SEASONS ?? 3)
    const { data, source } = loadLeague(seed)
    const teamIdx = Number(process.env.SA_TEAM ?? 3)
    const career: any = new Career(data, seed, data.league.teams[Math.min(teamIdx, data.league.teams.length - 1)]!)
    if (budget === 'maxed') eliteStaff(career)
    if (budget === 'small') smallStaff(career)
    mkdirSync(OUT, { recursive: true })
    const t0 = Date.now()
    const startYear = career.year
    let weekly: ClassFile['weekly'] = []
    let filedYear = -1
    let lastDay = -1
    const filed: Array<{ file: string; cls: ClassFile }> = []
    let guard = 0
    while (career.year < startYear + seasons && guard++ < 40000) {
      if (career.draftPending()) {
        if (filedYear !== career.year) {
          const cls = snapshotClass(career, seed, budget, weekly)
          career.autoDraft()
          const d = career.offseason?.draft
          ;((d?.selections ?? []) as Array<{ playerId: string }>).forEach((sel, i) => {
            const row = cls.rows.find((x) => x.id === sel.playerId)
            if (row) { row.pick = i + 1; row.user = d.order[i]?.ownerTeamId === career.userTeamId }
          })
          const tag = process.env.SA_TAG ? `-${process.env.SA_TAG}` : ''
          const file = join(OUT, `class-${seed}-${budget}-${cls.year}${tag}.json`)
          writeFileSync(file, JSON.stringify(cls))
          filed.push({ file, cls })
          process.stdout.write(`[SA] ${source} seed=${seed} ${budget} filed ${cls.year} class (${cls.rows.length}) after ${((Date.now() - t0) / 1000).toFixed(0)}s\n`)
          filedYear = career.year
          weekly = []
        } else career.autoDraft()
        continue
      }
      // A dismissed GM holds the calendar until he takes a vacancy: take one and carry on.
      if (!career.step() && career.getGMJobMarket().available) {
        const m = career.getGMJobMarket()
        const pick = m.openings.find((o: any) => o.sure) ?? m.openings.find((o: any) => o.interest !== 'longshot') ?? m.openings[0]
        if (!pick || !career.acceptGMJob(pick.teamId).ok) break
      }
      const day = career.currentDay as number
      if (career.seasonPhase !== 'offseason' && day !== lastDay && day % 7 === 0) {
        lastDay = day
        try {
          const full: Record<string, number> = career.getDraftRankings().fullRankById
          const top = Object.entries(full).sort((a, b) => a[1] - b[1]).slice(0, 100).map(([id]) => id)
          const ks = top.map((id) => knowledgeOf(career.scouting, id))
          weekly.push({
            day,
            k95: ks.filter((k) => k >= 95).length / Math.max(1, ks.length),
            k80: ks.filter((k) => k >= 80).length / Math.max(1, ks.length),
            meanK: ks.reduce((s, v) => s + v, 0) / Math.max(1, ks.length),
          })
        } catch { /* board unavailable on this day */ }
      }
    }
    // In-career outcomes so far: the real development pass, production feedback included.
    for (const { file, cls } of filed) {
      cls.after = {
        year: career.year,
        rows: cls.rows.map((r) => {
          const p: Player | undefined = career.data.players.get(r.id)
          const nhl = (p?.careerHistory ?? []).filter((h: any) => h.league === 'NHL' || h.leagueAbbr === 'NHL' || h.tier === 'nhl')
          const gp = nhl.reduce((s: number, h: any) => s + (h.gamesPlayed ?? 0), 0) + (career.gp?.get(r.id) ?? 0)
          return { id: r.id, age: p?.age ?? 0, now: p ? ratedOverall(p) : 0, nhlGp: gp }
        }),
      }
      writeFileSync(file, JSON.stringify(cls))
    }
    expect(filedYear).toBeGreaterThan(0)
  })
})

/* ───────────────────────────── report ───────────────────────────── */

function rankOf(xs: number[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0])
  const r = new Array<number>(xs.length)
  for (let i = 0; i < idx.length;) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++
    for (let t = i; t <= j; t++) r[idx[t]![1]] = (i + j) / 2 + 1
    i = j + 1
  }
  return r
}
function pearson(xs: number[], ys: number[]): number {
  const n = xs.length
  if (n < 2) return 0
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { const dx = xs[i]! - mx, dy = ys[i]! - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0
}
const spearman = (xs: number[], ys: number[]): number => pearson(rankOf(xs), rankOf(ys))
const mean = (xs: number[]): number => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0)
const pct = (x: number): string => `${Math.round(x * 100)}%`

/** The AI clubs' boards. `own` (the default, what the game does): every club's real board, filed with the
 *  class. `public`: every club drafts straight off the book. That is the game BEFORE 2026-12-20, kept for
 *  comparison only: it leaves the talent the book missed on the table for the GM, and on one and the same set
 *  of classes it doubles his late-round rate (31% -> 61%), so never read a `public` report against an `own` one. */
function clubBoards(rows: ProspectRow[], mode: 'own' | 'public'): Array<(r: ProspectRow) => number> {
  if (mode === 'own' && !rows.every((r) => r.clubs?.length)) throw new Error('these classes were filed without the clubs\' boards: file them again, or ask for SA_AI=public')
  const n = rows[0]?.clubs?.length ?? 31
  return Array.from({ length: 32 }, (_, c) => (r: ProspectRow) => (mode === 'own' ? r.clubs![c % n]! : r.publicRank))
}

/** Simulate a 7-round, 32-club draft many times: AI clubs take the best left on their own
 *  boards; the GM, at every slot in turn, takes his strategy's best available. */
function draftSim(rows: ProspectRow[], strategy: (r: ProspectRow) => number, luck: number, isRegular: (r: ProspectRow, l: number) => boolean, rng: Rng, random: boolean, boards: Array<(r: ProspectRow) => number>): { r1: number; r2: number; r3p: number; meanPeak: number; regularsPerDraft: number; ai: number[] } {
  const ROUNDS = 7, CLUBS = 32
  let r1 = 0, r1n = 0, r2 = 0, r2n = 0, r3 = 0, r3n = 0, peakSum = 0, picks = 0, regs = 0
  const ai = [0, 0, 0, 0, 0, 0]
  const byMine = random ? null : [...rows].sort((a, b) => strategy(b) - strategy(a) || a.publicRank - b.publicRank)
  for (let slot = 0; slot < CLUBS; slot++) {
    const taken = new Set<string>()
    for (let round = 0; round < ROUNDS; round++) {
      for (let c = 0; c < CLUBS; c++) {
        if (c === slot) {
          let pick: ProspectRow | undefined
          if (byMine) pick = byMine.find((r) => !taken.has(r.id))
          else {
            const avail = rows.filter((r) => !taken.has(r.id))
            pick = avail[rng.int(avail.length)]
          }
          if (!pick) continue
          taken.add(pick.id)
          const reg = isRegular(pick, luck) ? 1 : 0
          peakSum += pick.peaks[luck] ?? 0; picks++; regs += reg
          if (round === 0) { r1 += reg; r1n++ } else if (round === 1) { r2 += reg; r2n++ } else { r3 += reg; r3n++ }
        } else {
          const b = boards[c]!
          let best: ProspectRow | undefined, bv = Infinity
          for (const r of rows) { if (taken.has(r.id)) continue; const v = b(r); if (v < bv) { bv = v; best = r } }
          if (best) {
            taken.add(best.id)
            const k = round === 0 ? 0 : round === 1 ? 2 : 4
            ai[k] += isRegular(best, luck) ? 1 : 0; ai[k + 1]++
          }
        }
      }
    }
  }
  return { r1: r1 / Math.max(1, r1n), r2: r2 / Math.max(1, r2n), r3p: r3 / Math.max(1, r3n), meanPeak: peakSum / Math.max(1, picks), regularsPerDraft: regs / CLUBS, ai }
}

describe.skipIf(!process.env.SA_REPORT)('scouting accuracy — report', () => {
  it('merges the filed classes into one table', () => {
    const files = existsSync(OUT) ? readdirSync(OUT).filter((f) => f.startsWith('class-') && f.endsWith('.json')) : []
    const filt = process.env.SA_TAG
      ? files.filter((f) => f.endsWith(`-${process.env.SA_TAG}.json`))
      : files.filter((f) => /^class-\d+-(small|typical|maxed)-\d+\.json$/.test(f))
    const classes: ClassFile[] = filt.map((f) => JSON.parse(readFileSync(join(OUT, f), 'utf8')))
    expect(classes.length).toBeGreaterThan(0)
    const AI = process.env.SA_AI === 'public' ? 'public' : 'own'
    const lines: string[] = []
    for (const budget of ['small', 'typical', 'maxed']) {
      const cs = classes.filter((c) => c.budget === budget)
      if (!cs.length) continue
      const agg: Record<string, number[]> = {}
      /** The same figures per seed, for the ranges. */
      const bySeed: Record<string, Record<number, number[]>> = {}
      let seedNow = 0
      const push = (k: string, v: number): void => { (agg[k] ??= []).push(v); ((bySeed[k] ??= {})[seedNow] ??= []).push(v) }
      for (const c of cs) {
        seedNow = c.seed
        const bar = (r: ProspectRow): number => (r.pos === 'G' ? c.regularBar.goalie : c.regularBar.skater)
        const isRegular = (r: ProspectRow, l: number): boolean => (r.peaks[l] ?? 0) >= bar(r)
        const pool = c.rows.slice(0, 320)
        for (let l = 0; l < 3; l++) {
          const peak = pool.map((r) => r.peaks[l] ?? 0)
          push('rhoShown', spearman(pool.map((r) => r.shown), peak))
          push('rhoValue', spearman(pool.map((r) => r.value), peak))
          push('rhoPublic', spearman(pool.map((r) => -r.publicRank), peak))
          push('rhoTruth', spearman(pool.map((r) => r.truth), peak))
          // Gems: the class's top 10% of peaks.
          const cut = [...peak].sort((a, b) => b - a)[Math.floor(pool.length * 0.1)] ?? 99
          const gems = pool.filter((r) => (r.peaks[l] ?? 0) > cut)
          push('gemsFlagged4', gems.filter((r) => r.shownStars >= 4).length / Math.max(1, gems.length))
          const flagged = pool.filter((r) => r.shownStars >= 4)
          push('flag4Count', flagged.length)
          push('flag4Bust', flagged.filter((r) => !isRegular(r, l)).length / Math.max(1, flagged.length))
          push('flag4Gem', flagged.filter((r) => (r.peaks[l] ?? 0) > cut).length / Math.max(1, flagged.length))
          // Late gems the board finds: public rank 65+ that the board ranks in its top 64.
          const boardTop = new Set([...pool].sort((a, b) => b.value - a.value).slice(0, 64).map((r) => r.id))
          const lateOnBoard = pool.filter((r) => r.publicRank > 64 && boardTop.has(r.id))
          push('lateOnBoard', lateOnBoard.length)
          push('lateOnBoardReg', lateOnBoard.filter((r) => isRegular(r, l)).length / Math.max(1, lateOnBoard.length))
          // The draft this career really held: the clubs' own picks, need and reaches included.
          for (const [key, lo, hi] of [['r1', 1, 32], ['r2', 33, 64], ['r3p', 65, 999]] as const) {
            const took = c.rows.filter((r) => r.pick !== undefined && !r.user && r.pick >= lo && r.pick <= hi)
            if (took.length) push(`held.${key}`, took.filter((r) => isRegular(r, l)).length / took.length)
          }
          push('classRegs', pool.filter((r) => isRegular(r, l)).length)
          const rng = new Rng(c.seed * 31 + l)
          const boards = clubBoards(pool, AI)
          for (const [name, fn, rnd] of [
            ['board', (r: ProspectRow) => r.value, false],
            ['shown', (r: ProspectRow) => r.shown * 0.74 + (r.seen ?? r.current) * 0.26, false],
            // By stars, leaving goalies alone: the market waits on goalies, so a list of raw stars is mostly goalies late.
            ['skaters', (r: ProspectRow) => (r.pos === 'G' ? -1000 : 0) + r.shown * 0.74 + (r.seen ?? r.current) * 0.26, false],
            ['public', (r: ProspectRow) => -r.publicRank, false],
            ['truth', (r: ProspectRow) => r.truth * 0.74 + r.current * 0.26, false],
            ['random', (_r: ProspectRow) => 0, true],
          ] as const) {
            const s = draftSim(pool, fn, l, isRegular, rng, rnd, boards)
            push(`${name}.r1`, s.r1); push(`${name}.r2`, s.r2); push(`${name}.r3p`, s.r3p)
            if (name === 'public') { push('ai.r1', s.ai[0]! / Math.max(1, s.ai[1]!)); push('ai.r2', s.ai[2]! / Math.max(1, s.ai[3]!)); push('ai.r3p', s.ai[4]! / Math.max(1, s.ai[5]!)) }
            push(`${name}.peak`, s.meanPeak); push(`${name}.regs`, s.regularsPerDraft)
          }
        }
        const top100 = c.rows.slice(0, 100), top224 = c.rows.slice(0, 224)
        push('k95top100', top100.filter((r) => r.k >= 95).length / top100.length)
        push('k95top224', top224.filter((r) => r.k >= 95).length / top224.length)
        push('meanKtop224', mean(top224.map((r) => r.k)))
        push('exactTop224', top224.filter((r) => r.shown === r.truth).length / top224.length)
        push('absErrTop224', mean(top224.map((r) => Math.abs(r.shown - r.truth))))
        push('absErrPeakShown', mean(top224.map((r) => Math.abs(r.shown - mean(r.peaks)))))
        push('absErrPeakTruth', mean(top224.map((r) => Math.abs(r.truth - mean(r.peaks)))))
        // What watching buys: the spread of the read's miss on thin files and on full ones.
        for (const [key, lo, hi] of [['missThin', 0, 25], ['missFull', 80, 101]] as const) {
          const e = c.rows.slice(0, 320).filter((r) => r.k >= lo && r.k < hi).map((r) => r.shown - r.truth)
          if (e.length >= 15) push(key, Math.sqrt(mean(e.map((v) => (v - mean(e)) ** 2))))
        }
        const ranged = top224.filter((r) => r.shownLo !== undefined && r.shownHi !== undefined)
        if (ranged.length) {
          push('rangeWidth', mean(ranged.map((r) => r.shownHi! - r.shownLo!)))
          push('rangeCover', mean(ranged.map((r) => r.peaks.filter((v) => v >= r.shownLo! && v <= r.shownHi!).length / Math.max(1, r.peaks.length))))
        }
        // In-career check: classes with at least two real seasons behind them.
        if (c.after && c.after.year - c.year >= 2) {
          const now = new Map(c.after.rows.map((r) => [r.id, r.now]))
          const pool = c.rows.slice(0, 224).filter((r) => now.has(r.id))
          const nowV = pool.map((r) => now.get(r.id)!)
          push('career.rhoShown', spearman(pool.map((r) => r.shown), nowV))
          push('career.rhoPublic', spearman(pool.map((r) => -r.publicRank), nowV))
          push('career.rhoTruth', spearman(pool.map((r) => r.truth), nowV))
          push('career.rhoOffline', spearman(pool.map((r) => mean(r.peaks)), nowV))
          push('career.years', c.after.year - c.year)
        }
        const firstWeek = c.weekly.find((w) => w.k95 >= 0.5)
        push('day50pct95', firstWeek ? firstWeek.day : 999)
        push('scouts', c.scouts)
        if (c.leagueScouts) { push('lgMedian', c.leagueScouts.median); push('lgRating', c.leagueScouts.meanRating) }
      }
      const m = (k: string): number => mean(agg[k] ?? [])
      const span = (k: string): string => {
        const v = Object.values(bySeed[k] ?? {}).map(mean)
        return v.length > 1 ? ` [${Math.round(Math.min(...v) * 100)}-${Math.round(Math.max(...v) * 100)}]` : ''
      }
      lines.push(`\n=== ${budget.toUpperCase()} — ${cs.length} classes (${[...new Set(cs.map((c) => c.seed))].join(',')}) · scouts ${m('scouts').toFixed(1)} (league median ${m('lgMedian').toFixed(0)}, mean rating ${m('lgRating').toFixed(0)}) ===`)
      lines.push(`knowledge @draft: top100 >=95: ${pct(m('k95top100'))} · top224 >=95: ${pct(m('k95top224'))} · mean k top224 ${m('meanKtop224').toFixed(0)} · day half the top100 hit 95: ${m('day50pct95').toFixed(0)}`)
      lines.push(`shown ceiling: exact (== hidden truth) ${pct(m('exactTop224'))} of top224 · |shown-truth| ${m('absErrTop224').toFixed(1)} · |shown-peak| ${m('absErrPeakShown').toFixed(1)} · |truth-peak| ${m('absErrPeakTruth').toFixed(1)}`)
      lines.push(`spread of the miss: thin files (under 25) ${m('missThin').toFixed(1)} · full files (80+) ${m('missFull').toFixed(1)}`)
      if (agg.rangeWidth) lines.push(`shown range: width ${m('rangeWidth').toFixed(1)} · peak inside it ${pct(m('rangeCover'))}`)
      lines.push(`rank corr vs peak (Spearman, top320): shown ${m('rhoShown').toFixed(2)} · board ${m('rhoValue').toFixed(2)} · public ${m('rhoPublic').toFixed(2)} · hidden truth ${m('rhoTruth').toFixed(2)}`)
      lines.push(`gems (top-10% peaks) flagged 4★+ before the draft: ${pct(m('gemsFlagged4'))} · 4★+ flags/class ${m('flag4Count').toFixed(0)} · of those: bust ${pct(m('flag4Bust'))}, gem ${pct(m('flag4Gem'))}`)
      lines.push(`late (public 65+) on our top-64 board: ${m('lateOnBoard').toFixed(1)}/class · become regulars ${pct(m('lateOnBoardReg'))}`)
      if (agg['career.rhoShown']) lines.push(`in-career check (${m('career.years').toFixed(1)} real seasons on, rating now vs): shown ${m('career.rhoShown').toFixed(2)} · public ${m('career.rhoPublic').toFixed(2)} · hidden truth ${m('career.rhoTruth').toFixed(2)} · offline peak ${m('career.rhoOffline').toFixed(2)}`)
      lines.push(`draft sim (GM at every slot): regular rate R1 / R2 / R3+ · mean peak · regulars per 7-pick draft`)
      lines.push(`  (AI clubs on ${AI === 'own' ? 'their own' : 'THE PUBLIC'} boards: their picks ${pct(m('ai.r1'))} / ${pct(m('ai.r2'))} / ${pct(m('ai.r3p'))}${span('ai.r3p')})`)
      if (agg['held.r3p']) lines.push(`  (the drafts these careers held, AI clubs: ${pct(m('held.r1'))} / ${pct(m('held.r2'))} / ${pct(m('held.r3p'))}${span('held.r3p')})`)
      lines.push(`  (kids per class who end up regulars: ${m('classRegs').toFixed(0)} · bar ${mean(cs.map((c) => c.regularBar.skater)).toFixed(1)} skater, ${mean(cs.map((c) => c.regularBar.goalie)).toFixed(1)} goalie)`)
      for (const name of ['board', 'shown', 'skaters', 'public', 'truth', 'random']) {
        lines.push(`  ${name.padEnd(7)} ${pct(m(`${name}.r1`))} / ${pct(m(`${name}.r2`))} / ${pct(m(`${name}.r3p`))}${span(`${name}.r3p`)} · ${m(`${name}.peak`).toFixed(1)} · ${m(`${name}.regs`).toFixed(2)}`)
      }
    }
    const text = lines.join('\n') + '\n'
    process.stdout.write(text)
    writeFileSync(join(OUT, `report${process.env.SA_TAG ? `-${process.env.SA_TAG}` : ''}.txt`), text)
  })
})
