/**
 * Development audit harness (2026-12-21). STANDALONE — skipped unless DEV_RUN=1.
 *
 * Sims N seasons with the autopilot and measures career SHAPES the way the
 * real-NHL measurement does (K:/nhl-data/careers.mjs, drafts 2005-2013): by
 * draft slot, the share who become regulars / top-six F, top-four D, starting G
 * / stars / busts; late bloomers (picks 97+); how far the peak lands from the
 * hidden ceiling; age of peak by position; how persistent a player's league
 * rank is from 22 to 27 and year to year. Usage ranks in the real data, rating
 * ranks here (the same league share: 6 forwards, 4 defencemen, 1 goalie a club).
 *
 *   DEV_RUN=1 DEV_SEASONS=14 DEV_MOD=<path to database.json> PATH="/c/Program Files/nodejs:$PATH" \
 *     nice -n 15 npx vitest run src/engine/audit/devAudit.harness.test.ts --no-file-parallelism
 *
 * Writes docs/autopilot/dev-audit-<DEV_TAG|latest>.md (DEV_OUT=<dir> elsewhere). DEV_FICTIONAL=1 plays the
 * fictional world players get; DEV_VANILLA=1 the bare calibration league.
 */
import { describe, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import { agedPotential, computeComposites, overall } from '@engine/ratings/composites'
import { developmentSpread } from '@engine/league/ceilingRead'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

const SEED = Number(process.env.DEV_SEED ?? 2029)
const SEASONS = Number(process.env.DEV_SEASONS ?? 14)
const MOD_DB = process.env.DEV_MOD ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(): { data: LeagueData; source: string } {
  // What players get: the 32 clubs with their feeder leagues. DEV_VANILLA is the bare calibration league.
  if (process.env.DEV_FICTIONAL === '1') return { data: generateFictionalWorld({ seed: SEED }), source: 'fictional world' }
  if (process.env.DEV_VANILLA !== '1' && existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    return { data: loadModDatabase(db, { seed: SEED }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'}` }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla generated league' }
}

type Grp = 'F' | 'D' | 'G'
interface Snap { age: number; grp: Grp; ovr: number; nhl: boolean; gp: number; truth: number }
interface Draftee { year: number; slot: number; ceil: number; ovr0: number; grp: Grp }

const grpOf = (pos: string): Grp => (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F')

function spearman(a: number[], b: number[]): number {
  const rk = (v: number[]): number[] => {
    const ix = v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0])
    const r = new Array<number>(v.length)
    let i = 0
    while (i < ix.length) {
      let j = i
      while (j + 1 < ix.length && ix[j + 1]![0] === ix[i]![0]) j++
      for (let k = i; k <= j; k++) r[ix[k]![1]] = (i + j) / 2
      i = j + 1
    }
    return r
  }
  const ra = rk(a), rb = rk(b), n = a.length
  if (n < 3) return NaN
  const ma = ra.reduce((s, x) => s + x, 0) / n, mb = rb.reduce((s, x) => s + x, 0) / n
  let c = 0, va = 0, vb = 0
  for (let i = 0; i < n; i++) { c += (ra[i]! - ma) * (rb[i]! - mb); va += (ra[i]! - ma) ** 2; vb += (rb[i]! - mb) ** 2 }
  return c / Math.sqrt(va * vb)
}
const q = (a: number[], p: number): number => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))] ?? NaN }

describe.skipIf(!process.env.DEV_RUN)('development audit', () => {
  it(`measures career shapes over ${SEASONS} seasons`, () => {
    const { data, source } = loadLeague()
    const career = new Career(data, SEED, data.league.teams[Math.min(3, data.league.teams.length - 1)]!)
    const self = career as unknown as { gp: Map<string, number>; year: number; totals: Map<string, { goals?: number; points?: number }> }
    const startYear = self.year
    const T = data.league.teams.length
    const bySeason = new Map<number, Map<string, Snap>>()
    const draftees = new Map<string, Draftee>()
    const scoring = new Map<number, { goals: number; skaterGames: number }>()
    let lastPhase = career.seasonPhase

    const captureDraftees = (): void => {
      for (const p of data.players.values()) {
        const id = p.id as string
        if (draftees.has(id) || p.draftYear === undefined || p.draftOverall === undefined) continue
        if (p.draftYear < startYear) continue
        const ceil = overall(computeComposites(p.potential, p.role, p.position), p.position)
        draftees.set(id, { year: p.draftYear, slot: p.draftOverall, ceil, ovr0: overall(p.composites, p.position), grp: grpOf(p.position) })
      }
    }
    const snap = (): void => {
      const y = self.year
      if (bySeason.has(y)) return
      const leagueTeams = new Set(data.league.teams.map((t) => t as string))
      const onNhl = new Set<string>()
      for (const team of data.teams.values()) if (leagueTeams.has(team.id as string)) for (const pid of team.roster) onNhl.add(pid as string)
      const m = new Map<string, Snap>()
      for (const p of data.players.values()) {
        if (p.retiredYear !== undefined) continue
        const id = p.id as string
        m.set(id, { age: p.age, grp: grpOf(p.position), ovr: overall(p.composites, p.position), nhl: onNhl.has(id), gp: onNhl.has(id) ? self.gp.get(id) ?? 0 : 0, truth: p.age <= 26 ? agedPotential(p) : 0 })
      }
      bySeason.set(y, m)
      // League scoring: NHL goals per team-game (18 skaters dress a night).
      let goals = 0, sg = 0
      for (const id of onNhl) {
        const p = data.players.get(id as never)
        if (!p || p.position === 'G') continue
        goals += self.totals.get(id)?.goals ?? 0
        sg += self.gp.get(id) ?? 0
      }
      scoring.set(y, { goals, skaterGames: sg })
    }
    runAutopilot(career, {
      seasons: SEASONS,
      source,
      onStep: () => {
        const ph = career.seasonPhase
        if (ph !== lastPhase) {
          if (lastPhase === 'regularSeason') snap()
          captureDraftees()
        }
        lastPhase = ph
      },
    })
    captureDraftees()
    // DEV_JSON=<file>: the raw numbers, so several seeds can be pooled.
    const dump: { levels: Record<string, Record<string, number>>; peaks: Record<string, number[]>; late: number[]; bust11: number[]; bands: Record<string, number[]> } = { levels: {}, peaks: {}, late: [], bust11: [], bands: {} }

    const years = [...bySeason.keys()].sort((a, b) => a - b)
    // Season tags: top (6F/4D/1G a club by overall among all active players), star (1F, 1/2 D, 1/3 G a club).
    const top = new Map<string, number>(), star = new Map<string, number>(), nhlGp = new Map<string, number>()
    const pctOf = new Map<string, number>() // `${id}|${year}` -> percentile among NHL 40+ GP of his group
    for (const y of years) {
      const m = bySeason.get(y)!
      for (const g of ['F', 'D', 'G'] as const) {
        const rows = [...m].filter(([, s]) => s.grp === g).sort((a, b) => b[1].ovr - a[1].ovr)
        const nTop = g === 'F' ? 6 * T : g === 'D' ? 4 * T : T
        const nStar = g === 'F' ? T : g === 'D' ? Math.round(T / 2) : Math.round(T / 3)
        rows.slice(0, nTop).forEach(([id]) => top.set(id, (top.get(id) ?? 0) + 1))
        rows.slice(0, nStar).forEach(([id]) => star.set(id, (star.get(id) ?? 0) + 1))
        const reg = rows.filter(([, s]) => s.nhl && s.gp >= 40).reverse()
        reg.forEach(([id], i) => pctOf.set(`${id}|${y}`, i / Math.max(1, reg.length - 1)))
      }
      for (const [id, s] of m) if (s.nhl) nhlGp.set(id, (nhlGp.get(id) ?? 0) + s.gp)
    }

    // ── draft outcomes (drafts with 8+ seasons observed after) ──
    const lastYear = years[years.length - 1]!
    const obs = [...draftees.entries()].filter(([, d]) => d.year <= lastYear - 8)
    const draftYears = [...new Set(obs.map(([, d]) => d.year))].sort()
    const maxSlot = Math.max(0, ...obs.map(([, d]) => d.slot))
    const bands: Array<[number, number]> = [[1, 3], [4, 10], [11, 20], [21, 32], [33, 64], [65, 96], [97, 224], [1, 10], [1, 32]]
    const out: string[] = [
      `# Development audit — ${source} · seed ${SEED} · ${SEASONS} seasons (${years.length} snapshots)`,
      '',
      `Drafts observed 8+ seasons: ${draftYears.join(', ')} (${obs.length} picks, deepest slot ${maxSlot}).`,
      'Regular = 200+ NHL GP; top = 2+ seasons among the 6F/4D/1G-a-club best by overall; star = 2+ seasons among the 1F / ½D / ⅓G-a-club best; bust = <100 NHL GP.',
      '',
      'pick band | picks | regular | top-six/four/starter | star | bust',
      '---|---|---|---|---|---',
    ]
    const career_ = (id: string): { gp: number; top: boolean; star: boolean } => ({ gp: nhlGp.get(id) ?? 0, top: (top.get(id) ?? 0) >= 2, star: (star.get(id) ?? 0) >= 2 })
    for (const [lo, hi] of bands) {
      const xs = obs.filter(([, d]) => d.slot >= lo && d.slot <= hi).map(([id]) => career_(id))
      if (!xs.length) continue
      dump.bands[`${lo}-${hi}`] = [xs.length, xs.filter((x) => x.gp >= 200).length, xs.filter((x) => x.top).length, xs.filter((x) => x.star).length, xs.filter((x) => x.gp < 100).length]
      const pct = (n: number): string => `${((100 * n) / xs.length).toFixed(0)}%`
      out.push(`${lo}-${hi} | ${xs.length} | ${pct(xs.filter((x) => x.gp >= 200).length)} | ${pct(xs.filter((x) => x.top).length)} | ${pct(xs.filter((x) => x.star).length)} | ${pct(xs.filter((x) => x.gp < 100).length)}`)
    }
    const late = obs.filter(([, d]) => d.slot >= 97).map(([id]) => career_(id))
    dump.late = [late.filter((x) => x.top).length, late.length]
    { const v = obs.filter(([, d]) => d.slot >= 11 && d.slot <= 20).map(([id]) => career_(id)); dump.bust11 = [v.filter((x) => x.gp < 100).length, v.length] }
    if (late.length) out.push('', `Late bloomers: picks 97+ who became top-six F / top-four D / starter G: ${((100 * late.filter((x) => x.top).length) / late.length).toFixed(1)}% of ${late.length}; stars ${((100 * late.filter((x) => x.star).length) / late.length).toFixed(1)}%`)
    {
      const t64 = obs.filter(([, d]) => d.slot <= 64)
      const val = t64.map(([id]) => (nhlGp.get(id) ?? 0) + (top.get(id) ?? 0) * 50 + (star.get(id) ?? 0) * 100)
      out.push(`Spearman(draft slot, career value), picks 1-64: ${spearman(t64.map(([, d]) => -d.slot), val).toFixed(2)}`)
    }

    // ── ceiling vs peak (all draftees with 6+ seasons after the draft) ──
    {
      const rows = [...draftees.entries()].filter(([, d]) => d.year <= lastYear - 6).map(([id, d]) => {
        let peak = d.ovr0
        for (const y of years) { const s = bySeason.get(y)!.get(id); if (s) peak = Math.max(peak, s.ovr) }
        return { id, d, peak, gap: peak - d.ceil }
      })
      if (rows.length) {
        const gaps = rows.map((r) => r.gap)
        out.push('', `Hidden ceiling at draft vs peak overall (${rows.length} draftees, 6+ seasons): Spearman ${spearman(rows.map((r) => r.d.ceil), rows.map((r) => r.peak)).toFixed(2)}; peak − ceiling median ${q(gaps, 0.5)}, IQR ${q(gaps, 0.25)}..${q(gaps, 0.75)}; beat ceiling by 3+: ${((100 * gaps.filter((g) => g >= 3).length) / gaps.length).toFixed(0)}%; fell 8+ short: ${((100 * gaps.filter((g) => g <= -8).length) / gaps.length).toFixed(0)}%`)
        const hi = rows.filter((r) => r.d.ceil >= q(rows.map((x) => x.d.ceil), 0.9))
        out.push(`Top-decile ceilings (${hi.length}): reached within 3 of ceiling ${((100 * hi.filter((r) => r.gap >= -3).length) / hi.length).toFixed(0)}%; fell 8+ short ${((100 * hi.filter((r) => r.gap <= -8).length) / hi.length).toFixed(0)}%`)
        const lo = rows.filter((r) => r.d.ceil <= q(rows.map((x) => x.d.ceil), 0.5))
        out.push(`Bottom-half ceilings (${lo.length}): beat ceiling by 3+ ${((100 * lo.filter((r) => r.gap >= 3).length) / lo.length).toFixed(0)}%; reached a top-six/four/starter rank ${((100 * lo.filter((r) => (top.get(r.id) ?? 0) >= 2).length) / lo.length).toFixed(0)}%`)
      }
    }

    // ── peak age by position: players seen at <=23 (G <=25) and >=31, best 2-season window ──
    {
      const firstYear = years[0]!
      const peaks: Record<Grp, number[]> = { F: [], D: [], G: [] }
      for (const [id, s0] of bySeason.get(firstYear)!) {
        const series: Array<[number, number]> = []
        for (const y of years) { const s = bySeason.get(y)!.get(id); if (s) series.push([s.age, s.ovr]) }
        if (series.length < 6) continue
        if (series[0]![0] > (s0.grp === 'G' ? 25 : 23) || series[series.length - 1]![0] < 31) continue
        // only men who were NHL-calibre at some point (a club's 13 F / 8 D / 2 G)
        if (!years.some((y) => (pctOf.get(`${id}|${y}`) ?? -1) >= 0)) continue
        let best = -1, bestAge = 0
        for (let i = 0; i < series.length; i++) {
          const nx = series[i + 1]?.[1] ?? series[i]![1]
          const v = (series[i]![1] + nx) / 2
          if (v > best) { best = v; bestAge = series[i]![0] + (series[i + 1] ? 0.5 : 0) }
        }
        peaks[s0.grp].push(bestAge)
      }
      out.push('', 'Peak age (best 2-season window of overall), NHL players seen at <=23 (G <=25) and >=31:')
      dump.peaks = peaks
      for (const g of ['F', 'D', 'G'] as const) {
        const a = peaks[g]
        if (!a.length) { out.push(`${g}: n=0`); continue }
        out.push(`${g}: n=${a.length} median ${q(a, 0.5)} IQR ${q(a, 0.25)}-${q(a, 0.75)} share peaking 28+: ${((100 * a.filter((x) => x >= 28).length) / a.length).toFixed(0)}%`)
      }
    }

    // ── persistence ──
    {
      const a22: number[] = [], a27: number[] = [], d1: number[] = []
      for (const y of years) for (const [id, s] of bySeason.get(y)!) {
        const p0 = pctOf.get(`${id}|${y}`), p1 = pctOf.get(`${id}|${y + 1}`)
        if (s.grp !== 'G' && p0 !== undefined && p1 !== undefined && s.age >= 21 && s.age <= 30) d1.push(Math.abs(p1 - p0))
        if (s.grp !== 'G' && s.age === 22 && p0 !== undefined) { const p5 = pctOf.get(`${id}|${y + 5}`); if (p5 !== undefined) { a22.push(p0); a27.push(p5) } }
      }
      out.push('', `Rank persistence: Spearman(overall percentile at 22, at 27; NHL skaters 40+ GP) = ${spearman(a22, a27).toFixed(2)} (n=${a22.length})`)
      if (d1.length) out.push(`Year-to-year: mean |change| in percentile, ages 21-30: ${(d1.reduce((s, x) => s + x, 0) / d1.length).toFixed(3)}; share moving 25+ points: ${((100 * d1.filter((x) => x >= 0.25).length) / d1.length).toFixed(0)}%`)
    }

    // ── rating volatility by age (all active players): SD of yearly overall change ──
    {
      out.push('', 'Yearly overall change by age (all players): mean / SD / share +5 or more / share −3 or worse')
      const by = new Map<number, number[]>()
      for (let i = 0; i + 1 < years.length; i++) {
        const a = bySeason.get(years[i]!)!, b = bySeason.get(years[i + 1]!)!
        for (const [id, s] of a) { const nx = b.get(id); if (!nx || s.grp === 'G') continue; const k = Math.min(34, s.age); (by.get(k) ?? by.set(k, []).get(k)!).push(nx.ovr - s.ovr) }
      }
      for (const age of [...by.keys()].sort((x, y) => x - y)) {
        const v = by.get(age)!
        if (v.length < 30) continue
        const m = v.reduce((s, x) => s + x, 0) / v.length
        const sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length)
        out.push(`${age}: ${m.toFixed(2)} / ${sd.toFixed(2)} / ${((100 * v.filter((x) => x >= 5).length) / v.length).toFixed(0)}% / ${((100 * v.filter((x) => x <= -3).length) / v.length).toFixed(0)}% (n=${v.length})`)
      }
    }

    // ── how far the peak lands from the hidden truth (the scouting target), by age at the read ──
    {
      out.push('', 'Peak vs hidden ceiling (agedPotential) by age at the read, players seen to 27+: n / SD / robust SD (IQR/1.35) / inside the future-only range (truth −1.1/+0.9 × 1.3 × developmentSpread)')
      for (let a = 17; a <= 25; a++) {
        const diffs: number[] = []
        for (const y of years) for (const [id, s] of bySeason.get(y)!) {
          if (s.age !== a || s.truth <= 0) continue
          let peak = s.ovr, lastAge = a
          for (const y2 of years) { if (y2 <= y) continue; const s2 = bySeason.get(y2)!.get(id); if (s2) { peak = Math.max(peak, s2.ovr); lastAge = s2.age } }
          if (lastAge < 27) continue
          diffs.push(peak - s.truth)
        }
        if (diffs.length < 30) continue
        const m = diffs.reduce((t, x) => t + x, 0) / diffs.length
        const sd = Math.sqrt(diffs.reduce((t, x) => t + (x - m) ** 2, 0) / diffs.length)
        const half = 1.3 * developmentSpread(a)
        out.push(`${a}: n=${diffs.length} mean ${m.toFixed(2)} SD ${sd.toFixed(2)} robust ${((q(diffs, 0.75) - q(diffs, 0.25)) / 1.35).toFixed(2)} inside ${((100 * diffs.filter((d) => d >= -1.1 * half && d <= (a <= 23 ? 0.9 : 1) * half).length) / diffs.length).toFixed(0)}% (spread ${developmentSpread(a)})`)
      }
    }

    // ── talent distribution check: NHL mean overall by season ──
    out.push('', 'NHL mean overall by season (40+ GP skaters / top-6F per club) · league scoring:')
    for (const y of years) {
      const rs = [...bySeason.get(y)!.values()].filter((s) => s.nhl && s.gp >= 40 && s.grp !== 'G')
      const f = [...bySeason.get(y)!.values()].filter((s) => s.grp === 'F').map((s) => s.ovr).sort((a, b) => b - a).slice(0, 6 * T)
      const sc = scoring.get(y)
      const gpg = sc && sc.skaterGames > 0 ? (sc.goals / (sc.skaterGames / 18)).toFixed(2) : '?'
      const best = (g: Grp, k: number): number => { const v = [...bySeason.get(y)!.values()].filter((x) => x.grp === g).map((x) => x.ovr).sort((a, b) => b - a).slice(0, k); return v.reduce((t, x) => t + x, 0) / Math.max(1, v.length) }
      dump.levels[String(y)] = { all: rs.reduce((t, x) => t + x.ovr, 0) / Math.max(1, rs.length), F: best('F', 6 * T), D: best('D', 4 * T), G: best('G', T), gpg: Number(gpg) }
      out.push(`${y}: ${(rs.reduce((s, r) => s + r.ovr, 0) / Math.max(1, rs.length)).toFixed(2)} (n=${rs.length}) / ${(f.reduce((s, x) => s + x, 0) / Math.max(1, f.length)).toFixed(2)} · goals per team-game ${gpg}`)
    }

    const path = join(process.env.DEV_OUT ?? join(process.cwd(), 'docs', 'autopilot'), `dev-audit-${process.env.DEV_TAG ?? 'latest'}.md`)
    writeFileSync(path, out.join('\n') + '\n')
    if (process.env.DEV_JSON) writeFileSync(process.env.DEV_JSON, JSON.stringify(dump))
    // eslint-disable-next-line no-console
    console.log(out.join('\n'))
  }, 6 * 60 * 60 * 1000)
})
