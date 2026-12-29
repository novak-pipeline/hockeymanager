/**
 * DRAFT HIT-RATE HARNESS — how accurate are our scouts, and is it too easy to find gems?
 * (Owner, 2026-12-20/21: "is it too easy for our scouts to find high potential players?",
 * "how accurate are they?")
 *
 * Plays real careers (Career.step, the GM drafts from his scouts' board via autoDraft, AI clubs
 * on their own reads) through DH_SEASONS drafts. On each draft day, before a pick, it files
 * every eligible: knowledge, distinct scouts who saw him, the read the profile shows (mid,
 * range, confidence), the hidden truth, public and our-board ranks. After the draft it files
 * who took whom. Each class is then developed offline to 26 with the real offseason pass
 * (three lucks) and judged: NHL regular / top-six-top-four / star bars from the league's
 * own rosters. Also counts the scouting reports that reach the desk claiming 4★+.
 *
 *   DH_RUN=1 DH_SEED=2029 DH_SEASONS=3 DH_TAG=before npx vitest run src/engine/career/draftHitRate.harness.test.ts --no-file-parallelism
 *   DH_REPORT=1 DH_TAG=before npx vitest run src/engine/career/draftHitRate.harness.test.ts
 *
 * DH_KEEP=1 keeps a GM the board lets go in his job, for long runs.
 * Env: DH_MOD_DB (imported database.json, read only) · DH_OUT (JSON dir, default $TMP/draft-hit-rate).
 * Gated; excluded from the suite like every *.harness.test.ts.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { agedPotential, overallToStars, ratedOverall } from '@engine/ratings/composites'
import { knowledgeOf, accuracyOf, scoutsWhoSaw } from '@engine/league/scouting'
import { developPlayers } from '@engine/league/offseason'
import { frameTraits } from '@engine/league/frame'
import { Rng } from '@engine/shared/rng'
import type { Player } from '@domain/player'
import type { PlayerId } from '@domain/ids'
import { Career } from './career'

const OUT = process.env.DH_OUT ?? join(tmpdir(), 'draft-hit-rate')
const MOD_DB = process.env.DH_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

/* eslint-disable @typescript-eslint/no-explicit-any */

interface Row {
  id: string; pos: string; age: number
  k: number; acc: number; scouts: number
  mid: number; lo: number; hi: number; conf: string
  stars: number; loStars: number; hiStars: number
  truth: number; current: number
  pub: number            // public (analyst) full rank, 1 = best
  ours: number           // our scouts' board rank, 1 = best (999 off board)
  pick?: number          // overall pick, 1-based
  team?: string
  user?: boolean
  peaks: number[]
  /** Growing into his body (frame.ts): draft-day weight, weight at 23 per luck, hidden timing and fill. */
  kg0?: number
  kg23?: number[]
  timing?: number
  fill?: number
}
interface Bars { regular: { s: number; g: number }; top: { s: number; g: number }; star: { s: number; g: number } }
interface ClassFile { seed: number; year: number; userTeam: string; bars: Bars; rows: Row[]; /** Every eligible in the world by age, before the class is cut to its size. */ pool?: Record<number, number>; flags: { year: number; filed: number; filed4: number; filed45: number }[]; credit?: { scouts: number; found: Record<string, number>; pushed: Record<string, number> } }

function loadLeague(seed: number): LeagueData {
  if (existsSync(MOD_DB)) return loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed })
  return generateFictionalWorld({ seed })
}

/** Median over clubs of the n-th best skater / goalie (1-based). */
function bars(career: any): Bars {
  const data: LeagueData = career.data
  const nth = (sk: number, gk: number): { s: number; g: number } => {
    const s: number[] = [], g: number[] = []
    for (const tid of data.league.teams) {
      const ps = (data.teams.get(tid)?.roster ?? []).map((id) => data.players.get(id)).filter((p): p is Player => !!p)
      const ss = ps.filter((p) => p.position !== 'G').map(ratedOverall).sort((a, b) => b - a)
      const gg = ps.filter((p) => p.position === 'G').map(ratedOverall).sort((a, b) => b - a)
      if (ss[sk - 1] !== undefined) s.push(ss[sk - 1]!)
      if (gg[gk - 1] !== undefined) g.push(gg[gk - 1]!)
    }
    const med = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 60
    return { s: med(s), g: med(g) }
  }
  // Regular: 18th skater / 2nd goalie. Top: 6th skater (top-six F / top-four D) / 1st goalie. Star: 2nd skater / 1st goalie +3.
  const star = nth(2, 1)
  return { regular: nth(18, 2), top: nth(6, 1), star: { s: star.s, g: star.g + 3 } }
}

function offlinePeaks(clones: Player[], seeds: number[], kg23?: Map<string, number[]>): Map<string, number[]> {
  const out = new Map<string, number[]>()
  for (const s of seeds) {
    const players = new Map<PlayerId, Player>()
    for (const p of clones) players.set(p.id, structuredClone(p))
    const peak = new Map<string, number>()
    for (const p of players.values()) peak.set(p.id as string, ratedOverall(p))
    const rng = new Rng(s)
    for (let y = 0; y < 9; y++) {
      developPlayers({ players, gamesPlayedById: () => 60, year: 2026 + y, rng })
      for (const p of players.values()) if (p.age <= 27) peak.set(p.id as string, Math.max(peak.get(p.id as string) ?? 0, ratedOverall(p)))
      if (kg23) for (const p of players.values()) if (p.age === 23 && p.weightKg !== undefined) { const a = kg23.get(p.id as string) ?? []; if (a.length < seeds.indexOf(s) + 1) a.push(p.weightKg); kg23.set(p.id as string, a) }
    }
    for (const [id, v] of peak) { const a = out.get(id) ?? []; a.push(v); out.set(id, a) }
  }
  return out
}

function fileClass(career: any): Row[] {
  const ranks = career.getDraftRankings()
  const full: Record<string, number> = ranks.fullRankById
  const ours = new Map<string, number>((ranks.scoutBoard as Array<{ playerId: string }>).map((r, i) => [r.playerId, i + 1]))
  const draft = career.offseason?.draft
  const cls = (career.data as LeagueData).league.draftClasses.find((c) => c.year === draft?.year)
  const ids = (cls?.prospects ?? []).map((x) => x.playerId as string).filter((id) => career.data.players.has(id))
  const rows: Row[] = []
  for (const id of ids) {
    const p: Player = career.data.players.get(id)
    const k = knowledgeOf(career.scouting, id), acc = accuracyOf(career.scouting, id)
    const read = career.ceilingReadWith(p, k, acc)
    rows.push({
      id, pos: p.position, age: p.age, k: Math.round(k), acc: Math.round(acc * 100) / 100,
      scouts: scoutsWhoSaw(career.scouting, id).length,
      mid: read.mid, lo: read.lo, hi: read.hi, conf: read.confidence,
      stars: overallToStars(read.mid), loStars: overallToStars(read.lo), hiStars: overallToStars(read.hi),
      truth: agedPotential(p), current: ratedOverall(p),
      pub: full[id] ?? 999, ours: ours.get(id) ?? 999, peaks: [],
    })
  }
  return rows
}

describe.skipIf(!process.env.DH_RUN)('draft hit rate — run', () => {
  it('plays careers through drafts and files each class', () => {
    const seed = Number(process.env.DH_SEED ?? 2029)
    const seasons = Number(process.env.DH_SEASONS ?? 3)
    const tag = process.env.DH_TAG ?? 'x'
    const data = loadLeague(seed)
    const teamIdx = Number(process.env.DH_TEAM ?? 3)
    const career: any = new Career(data, seed, data.league.teams[Math.min(teamIdx, data.league.teams.length - 1)]!)
    mkdirSync(OUT, { recursive: true })
    const t0 = Date.now()
    const startYear = career.year
    const seenRec = new Set<string>()
    let flags = { year: career.year, filed: 0, filed4: 0, filed45: 0 }
    const flagLog: ClassFile['flags'] = []
    let guard = 0
    let drafts = 0
    const born = new Map<string, string>()
    while (career.year < startYear + seasons && guard++ < 40000) {
      if (career.draftPending()) {
        const rows = fileClass(career)
        // Everybody in the class is 18 by 15 September, and nobody's birth date has moved since the last draft.
        if (career.data.league.draftAge) for (const p of career.data.players.values() as Iterable<Player>) {
          const day = career.birthDateOf(p) as string, was = born.get(p.id as string)
          if (was !== undefined && p.retiredYear === undefined) expect(day).toBe(was)
          born.set(p.id as string, day)
        }
        if (career.data.league.draftAge) for (const r of rows) expect(born.get(r.id)! <= `${career.offseason.draft.year - 18}-09-15`).toBe(true)
        const b = bars(career), pool: Record<number, number> = {}
        for (const p of career.realDraftEligibles() as Player[]) pool[p.age] = (pool[p.age] ?? 0) + 1
        career.autoDraft()
        const d = career.offseason?.draft
        const order = d.order as Array<{ ownerTeamId: string }>
        ;(d.selections as Array<{ playerId: string }>).forEach((s, i) => {
          const r = rows.find((x) => x.id === (s.playerId as string))
          if (r) { r.pick = i + 1; r.team = order[i]!.ownerTeamId as string; r.user = r.team === (career.userTeamId as string) }
        })
        const clones = rows.map((r) => structuredClone(career.data.players.get(r.id) as Player))
        const kg23 = new Map<string, number[]>()
        const peaks = offlinePeaks(clones, [seed * 7 + 1, seed * 7 + 2, seed * 7 + 3], kg23)
        for (const r of rows) {
          r.peaks = peaks.get(r.id) ?? []
          const p = career.data.players.get(r.id) as Player
          if (p.weightKg !== undefined) r.kg0 = p.weightKg
          const k = kg23.get(r.id)
          if (k) r.kg23 = k
          const t = frameTraits(p, p.frame)
          r.timing = t.timing; r.fill = t.fill
        }
        flagLog.push(flags)
        flags = { year: career.year + 1, filed: 0, filed4: 0, filed45: 0 }
        // Who the finds and pushes on this class are credited to (scoutFinds.ts).
        const credit = { scouts: career.userScoutStaff().length as number, found: {} as Record<string, number>, pushed: {} as Record<string, number> }
        for (const e of career.scoutCredits as Array<{ found?: { scoutId: string; year: number }; pushed?: Array<{ scoutId: string; year: number }> }>) {
          if (e.found && e.found.year === career.year) credit.found[e.found.scoutId] = (credit.found[e.found.scoutId] ?? 0) + 1
          for (const c of e.pushed ?? []) if (c.year === d.year) credit.pushed[c.scoutId] = (credit.pushed[c.scoutId] ?? 0) + 1
        }
        const cf: ClassFile = { seed, year: career.year, userTeam: career.userTeamId as string, bars: b, pool, rows, flags: [...flagLog], credit }
        writeFileSync(join(OUT, `class-${seed}-${cf.year}-${tag}.json`), JSON.stringify(cf))
        drafts++
        process.stdout.write(`[DH] seed=${seed} filed ${cf.year} (${rows.length} kids, ${rows.filter((r) => r.pick).length} picked) after ${((Date.now() - t0) / 1000).toFixed(0)}s\n`)
        continue
      }
      if (process.env.DH_KEEP) career.boardState.firedAtYear = null
      career.step()
      for (const rec of (career.scouting.recommendations ?? []) as Array<{ playerId: string }>) {
        if (seenRec.has(rec.playerId)) continue
        seenRec.add(rec.playerId)
        const p: Player | undefined = career.data.players.get(rec.playerId)
        if (!p) continue
        const st = overallToStars(career.scoutedCeilingOf(p))
        flags.filed++
        if (st >= 4) flags.filed4++
        if (st >= 4.5) flags.filed45++
      }
    }
    // A career can stop early (the GM is let go, or something waits for an answer): say so instead of passing quietly.
    if (career.year < startYear + seasons) process.stdout.write(`[DH] seed=${seed} STOPPED in ${career.year} (${career.seasonPhase}, day ${career.day}, let go: ${JSON.stringify(career.boardState?.firedAtYear ?? null)})\n`)
    expect(drafts).toBeGreaterThan(0)
  })
})

/* ───────────────────────────── report ───────────────────────────── */

const mean = (xs: number[]): number => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0)
const pct = (x: number): string => `${Math.round(x * 100)}%`

describe.skipIf(!process.env.DH_REPORT)('draft hit rate — report', () => {
  it('merges filed classes', () => {
    const tag = process.env.DH_TAG ?? 'x'
    const files = existsSync(OUT) ? readdirSync(OUT).filter((f) => f.startsWith('class-') && f.endsWith(`-${tag}.json`)) : []
    const all: ClassFile[] = files.map((f) => JSON.parse(readFileSync(join(OUT, f), 'utf8')))
    // The career opens on draft day: that first class was never scouted, so it is left out unless DH_ALL=1.
    const firstYear = new Map<number, number>()
    for (const c of all) firstYear.set(c.seed, Math.min(firstYear.get(c.seed) ?? 9999, c.year))
    const classes = process.env.DH_ALL ? all : all.filter((c) => c.year !== firstYear.get(c.seed))
    expect(classes.length).toBeGreaterThan(0)
    const L: string[] = []
    L.push(`=== ${tag}: ${classes.length} classes, seeds ${[...new Set(classes.map((c) => c.seed))].join(',')} ===`)
    // Outcome rate over rows × lucks.
    type Pred = (r: Row, c: ClassFile, l: number) => boolean
    const isReg: Pred = (r, c, l) => (r.peaks[l] ?? 0) >= (r.pos === 'G' ? c.bars.regular.g : c.bars.regular.s)
    const isTop: Pred = (r, c, l) => (r.peaks[l] ?? 0) >= (r.pos === 'G' ? c.bars.top.g : c.bars.top.s)
    const isStar: Pred = (r, c, l) => (r.peaks[l] ?? 0) >= (r.pos === 'G' ? c.bars.star.g : c.bars.star.s)
    const rate = (sel: (r: Row, c: ClassFile) => boolean, out: Pred): { n: number; p: number } => {
      let n = 0, hit = 0
      for (const c of classes) for (const r of c.rows) if (sel(r, c)) for (let l = 0; l < r.peaks.length; l++) { n++; if (out(r, c, l)) hit++ }
      return { n: Math.round(n / 3), p: hit / Math.max(1, n) }
    }
    const count = (sel: (r: Row, c: ClassFile) => boolean): number => classes.reduce((s, c) => s + c.rows.filter((r) => sel(r, c)).length, 0)
    const b = classes[0]!.bars
    L.push(`bars (overall): regular ${b.regular.s}/${b.regular.g}G · top-six/top-four ${b.top.s}/${b.top.g}G · star ${b.star.s}/${b.star.g}G`)

    // (a) knowledge and the shown read
    const pub224 = (r: Row): boolean => r.pub <= 224
    L.push(`\n(a) knowledge on draft day (public top 224): >=95 ${pct(count((r) => pub224(r) && r.k >= 95) / count(pub224))} · >=80 ${pct(count((r) => pub224(r) && r.k >= 80) / count(pub224))}`)
    L.push(`    exact ceiling shown (range collapses, lo==hi): ${count((r) => r.lo === r.hi)} kids · shown mid == truth: ${pct(count((r) => pub224(r) && r.mid === r.truth) / count(pub224))}`)
    L.push(`    range width (top 224): ${mean(classes.flatMap((c) => c.rows.filter(pub224).map((r) => r.hi - r.lo))).toFixed(1)} pts · |mid-truth| ${mean(classes.flatMap((c) => c.rows.filter(pub224).map((r) => Math.abs(r.mid - r.truth)))).toFixed(1)}`)
    for (const conf of ['guess', 'early', 'fair', 'strong']) L.push(`    ${conf.padEnd(6)}: ${count((r) => pub224(r) && r.conf === conf)} kids`)
    L.push(`    kids at k>=90 seen by ONE scout: ${pct(count((r) => r.k >= 90 && r.scouts <= 1) / Math.max(1, count((r) => r.k >= 90)))} (of ${count((r) => r.k >= 90)})`)

    // HEADLINE: how accurate are 4-5★ reads where the public disagrees?
    L.push(`\nHEADLINE: our read at 4★+ by confidence and public rank → NHL regular / top-six-four / star (offline peak, 3 lucks)`)
    const segs: Array<[string, (r: Row) => boolean]> = [
      ['4★+ strong, public >100', (r) => r.stars >= 4 && r.conf === 'strong' && r.pub > 100],
      ['4★+ strong, public >200', (r) => r.stars >= 4 && r.conf === 'strong' && r.pub > 200],
      ['5★ any, public >100', (r) => r.stars >= 5 && r.pub > 100],
      ['4★+ any conf, public >100', (r) => r.stars >= 4 && r.pub > 100],
      ['4★+ strong, public <=32', (r) => r.stars >= 4 && r.conf === 'strong' && r.pub <= 32],
      ['public 101-224, any read', (r) => r.pub > 100 && r.pub <= 224],
      ['our board top 32, public >100', (r) => r.ours <= 32 && r.pub > 100],
    ]
    for (const [name, f] of segs) {
      const reg = rate((r) => f(r), isReg), top = rate((r) => f(r), isTop), star = rate((r) => f(r), isStar)
      const tr = mean(classes.flatMap((c) => c.rows.filter(f).map((r) => r.truth - r.mid)))
      L.push(`  ${name.padEnd(32)} n=${String(reg.n).padStart(4)} · regular ${pct(reg.p).padStart(4)} · top ${pct(top.p).padStart(4)} · star ${pct(star.p).padStart(4)} · truth-mid ${tr.toFixed(1)}`)
    }

    // Confidently wrong, both ways (public top 224): truth stars vs shown stars.
    const tStars = (r: Row): number => overallToStars(r.truth)
    for (const [label, f] of [['all reads', (_r: Row) => true], ['strong reads', (r: Row) => r.conf === 'strong']] as const) {
      const hiR = (r: Row): boolean => pub224(r) && f(r) && r.stars >= 4
      const loR = (r: Row): boolean => pub224(r) && f(r) && r.stars <= 3
      L.push(`  ${label}: our 4★+ reads whose truth is 1★+ lower ${pct(count((r) => hiR(r) && tStars(r) <= r.stars - 1) / Math.max(1, count(hiR)))} (of ${count(hiR)}) · our ≤3★ reads whose truth is 1★+ higher ${pct(count((r) => loR(r) && tStars(r) >= r.stars + 1) / Math.max(1, count(loR)))} (of ${count(loR)})`)
      // Same against the outcome: 4★+ reads that never became regulars; ≤3★ reads that became top-six/four.
      L.push(`    outcome: 4★+ reads never a regular ${pct(rate(hiR, (r, c, l) => !isReg(r, c, l)).p)} · ≤3★ reads became top-six/four ${pct(rate(loR, isTop).p)}`)
    }

    // (b) hit rate by round, GM vs AI
    L.push(`\n(b) actual picks by round: regular / top-six-four / star   (real NHL 2005-13: R1 65/52/16 · R2 32/19/3 · R3 22/15/3 · R4-7 12/6/1)`)
    const rnd = (r: Row): number => Math.ceil((r.pick ?? 999) / 32)
    for (const [label, lo, hi] of [['R1', 1, 1], ['R2', 2, 2], ['R3', 3, 3], ['R4-7', 4, 7], ['R3-7', 3, 7]] as const) {
      for (const who of ['GM', 'AI'] as const) {
        const f = (r: Row): boolean => !!r.pick && rnd(r) >= lo && rnd(r) <= hi && (who === 'GM' ? !!r.user : !r.user)
        L.push(`  ${label.padEnd(5)} ${who}: n=${String(rate(f, isReg).n).padStart(4)} · ${pct(rate(f, isReg).p)} / ${pct(rate(f, isTop).p)} / ${pct(rate(f, isStar).p)}`)
      }
    }

    // The top of the round (real NHL 2005-13, careers.md: 1-3 100/96/59 · 4-10 89/73/22 · 1-10 92/80/33 · 11-20 67/52/11 · 21-32 40/34/6).
    for (const [lo, hi] of [[1, 3], [4, 10], [1, 10], [11, 20], [21, 32], [1, 32]] as const) {
      const f = (r: Row): boolean => !!r.pick && r.pick >= lo && r.pick <= hi
      L.push(`  picks ${`${lo}-${hi}`.padEnd(5)}: n=${String(rate(f, isReg).n).padStart(4)} · ${pct(rate(f, isReg).p)} / ${pct(rate(f, isTop).p)} / ${pct(rate(f, isStar).p)}`)
    }
    for (const c of classes) if (c.credit) {
      const v = Object.values(c.credit.found).sort((a, b) => b - a), t = v.reduce((s, x) => s + x, 0)
      const pv = Object.values(c.credit.pushed).sort((a, b) => b - a), pt = pv.reduce((s, x) => s + x, 0)
      L.push(`  finds ${c.seed}/${c.year}: ${t} on ${v.length} of ${c.credit.scouts} scouts, the busiest has ${pct((v[0] ?? 0) / Math.max(1, t))} [${v.join(',')}] · pushes ${pt} on ${pv.length}, busiest ${pct((pv[0] ?? 0) / Math.max(1, pt))}`)
    }

    // Counterfactual at the GM's real slots: best available by his scouts' stars (mid), or by the public rank.
    for (const [name, key] of [['stars', (r: Row) => -(r.mid * 0.74 + r.current * 0.26)], ['public', (r: Row) => r.pub], ['our board', (r: Row) => r.ours]] as const) {
      const got: Array<{ r: Row; c: ClassFile; round: number }> = []
      for (const c of classes) {
        const taken = new Set<string>()
        const slots = c.rows.filter((r) => r.user && r.pick).map((r) => r.pick!).sort((a, b) => a - b)
        for (const s of slots) {
          const avail = c.rows.filter((r) => (!r.pick || r.pick >= s) && !taken.has(r.id)).sort((a, b) => key(a) - key(b))
          const pk = avail[0]
          if (!pk) continue
          taken.add(pk.id); got.push({ r: pk, c, round: Math.ceil(s / 32) })
        }
      }
      const rr = (lo: number, hi: number): string => {
        let n = 0, h = 0
        for (const g of got) if (g.round >= lo && g.round <= hi) for (let l = 0; l < g.r.peaks.length; l++) { n++; if (isReg(g.r, g.c, l)) h++ }
        return `${pct(h / Math.max(1, n))}(n${Math.round(n / 3)})`
      }
      L.push(`  GM slots by ${name.padEnd(9)}: regulars R1 ${rr(1, 1)} · R2 ${rr(2, 2)} · R3-7 ${rr(3, 7)}`)
    }
    // AI clubs' spread in rounds 3-7.
    const byClub = new Map<string, { n: number; h: number }>()
    for (const c of classes) for (const r of c.rows) {
      if (!r.pick || r.user || r.pick <= 64 || !r.team) continue
      const e = byClub.get(r.team) ?? { n: 0, h: 0 }
      for (let l = 0; l < r.peaks.length; l++) { e.n++; if (isReg(r, c, l)) e.h++ }
      byClub.set(r.team, e)
    }
    const clubRates = [...byClub.values()].map((e) => e.h / Math.max(1, e.n)).sort((a, b) => a - b)
    const meanN = mean([...byClub.values()].map((e) => e.n / 3))
    L.push(`  AI clubs R3-7 regular rate: worst ${pct(clubRates[0] ?? 0)} · median ${pct(clubRates[Math.floor(clubRates.length / 2)] ?? 0)} · best ${pct(clubRates.at(-1) ?? 0)} (≈${meanN.toFixed(0)} picks/club, so ±${pct(Math.sqrt(0.13 * 0.87 / Math.max(1, meanN)))} is luck)`)

    // Honest ranges and predictive power.
    let inR = 0, nR = 0
    for (const c of classes) for (const r of c.rows) if (r.pub <= 224) for (const v of r.peaks) { nR++; if (v >= r.lo && v <= r.hi) inR++ }
    L.push(`\n    shown range contains the peak (public top 224): ${pct(inR / Math.max(1, nR))}`)
    const sp = (xs: number[], ys: number[]): number => {
      const rk = (a: number[]): number[] => { const o = a.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0]); const r = new Array<number>(a.length); o.forEach(([, i], j) => { r[i] = j }); return r }
      const a = rk(xs), b2 = rk(ys), n = a.length, ma = mean(a), mb = mean(b2)
      let sxy = 0, sxx = 0, syy = 0
      for (let i = 0; i < n; i++) { sxy += (a[i]! - ma) * (b2[i]! - mb); sxx += (a[i]! - ma) ** 2; syy += (b2[i]! - mb) ** 2 }
      return sxy / Math.sqrt(sxx * syy || 1)
    }
    const pool = classes.flatMap((c) => c.rows.filter((r) => r.pub <= 224))
    const pk = pool.map((r) => mean(r.peaks))
    L.push(`    rank corr with peak (top 224): hidden truth ${sp(pool.map((r) => r.truth), pk).toFixed(2)} · our shown mid ${sp(pool.map((r) => r.mid), pk).toFixed(2)} · public rank ${sp(pool.map((r) => -r.pub), pk).toFixed(2)} · our board ${sp(pool.map((r) => -r.ours), pk).toFixed(2)}`)
    const flag4 = (r: Row): boolean => r.pub <= 224 && r.stars >= 4
    L.push(`    4★+ flags (public top 224) that bust: never a regular ${pct(rate(flag4, (r, c, l) => !isReg(r, c, l)).p)} · never top-six/four ${pct(rate(flag4, (r, c, l) => !isTop(r, c, l)).p)} (n=${count(flag4)})`)

    // (c) late gems flagged
    let gems = 0, flagged = 0, flaggedStrong = 0
    for (const c of classes) for (const r of c.rows) {
      if (!r.pick || r.pick <= 64) continue
      for (let l = 0; l < r.peaks.length; l++) if (isTop(r, c, l)) { gems++; if (r.stars >= 4) flagged++; if (r.stars >= 4 && r.conf === 'strong') flaggedStrong++ }
    }
    L.push(`\n(c) picks 65+ who became top-six/top-four (per luck): ${(gems / 3).toFixed(1)} · our board showed 4★+ before the draft: ${pct(flagged / Math.max(1, gems))} (4★+ strong: ${pct(flaggedStrong / Math.max(1, gems))})`)
    const flagRows = classes.sort((a, b) => b.flags.length - a.flags.length)[0]?.flags ?? []
    const perSeed = new Map<number, ClassFile>()
    for (const c of classes) if (!perSeed.has(c.seed) || perSeed.get(c.seed)!.flags.length < c.flags.length) perSeed.set(c.seed, c)
    const allFlags = [...perSeed.values()].flatMap((c) => c.flags)
    L.push(`    scout reports filed per season: ${mean(allFlags.map((f) => f.filed)).toFixed(1)} · claiming 4★+: ${mean(allFlags.map((f) => f.filed4)).toFixed(1)} · 4½★+: ${mean(allFlags.map((f) => f.filed45)).toFixed(1)}  (${allFlags.length} seasons; ${flagRows.length})`)
    // (d) growing into his body (frame.ts): weight from draft day to 23, and the late fillers.
    const grown = classes.flatMap((c) => c.rows.filter((r) => r.pick && r.kg0 !== undefined && (r.kg23?.length ?? 0) > 0 && r.age <= 19).flatMap((r) => r.kg23!.map((k) => k - r.kg0!)))
    if (grown.length) {
      const sh = (x: number): string => pct(grown.filter((g) => g >= x).length / grown.length)
      const sorted = [...grown].sort((a, b) => a - b)
      L.push(`\n(d) draftees' weight, draft day to 23 (n=${grown.length} careers): mean +${mean(grown).toFixed(1)} kg · median +${sorted[Math.floor(sorted.length / 2)]} · gained 3+ ${sh(3)} · 5+ ${sh(5)} · 9+ ${sh(9)} · none or lost ${pct(grown.filter((g) => g <= 0).length / grown.length)}`)
      const late = (r: Row): boolean => (r.timing ?? 0) >= 1
      for (const [name, f] of [['late fillers (timing 1+)', late], ['everyone else', (r: Row) => !late(r)]] as const) {
        const sel = (r: Row): boolean => !!r.pick && r.pick > 64 && f(r)
        L.push(`    picks 65+, ${name.padEnd(24)} n=${String(count(sel)).padStart(4)} · top-six/four ${pct(rate(sel, isTop).p)} · regular ${pct(rate(sel, isReg).p)} · truth-mid ${mean(classes.flatMap((c) => c.rows.filter(sel).map((r) => r.truth - r.mid))).toFixed(1)}`)
      }
      let lateGems = 0, gemsAll = 0
      for (const c of classes) for (const r of c.rows) {
        if (!r.pick || r.pick <= 64) continue
        for (let l = 0; l < r.peaks.length; l++) if (isTop(r, c, l)) { gemsAll++; if (late(r)) lateGems++ }
      }
      L.push(`    late-round breakouts (picks 65+ who became top-six/four) that were late fillers: ${pct(lateGems / Math.max(1, gemsAll))} (late fillers are ${pct(count((r) => !!r.pick && r.pick > 64 && late(r)) / Math.max(1, count((r) => !!r.pick && r.pick > 64)))} of those picks)`)
    }
    const text = L.join('\n') + '\n'
    process.stdout.write(text)
    writeFileSync(join(OUT, `report-${tag}.txt`), text)
  })
})
