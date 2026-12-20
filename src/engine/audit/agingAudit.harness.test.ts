/**
 * Aging audit harness (2026-12-20). STANDALONE — excluded from `npm test`.
 *
 * Sims N seasons on the real-roster mod league (vanilla if absent) and builds
 * the same age curves as the real-NHL measurement (K:/nhl-data/curves.mjs,
 * 2005-06 to 2024-25, delta method): for every player who played 20+ league
 * games in two straight seasons, the change in points per 82 games and in
 * overall, by age; plus the league's age mix. The point is to put our curve
 * beside the real one, not to assert a bound.
 *
 *   AGE_RUN=1 AGE_SEASONS=6 PATH="/c/Program Files/nodejs:$PATH" \
 *     npx vitest run src/engine/audit/agingAudit.harness.test.ts --no-file-parallelism
 *
 * Writes docs/autopilot/aging-audit-<AGE_TAG|latest>.md.
 */
import { describe, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import { overall } from '@engine/ratings/composites'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

const SEED = Number(process.env.AGE_SEED ?? 2029)
const SEASONS = Number(process.env.AGE_SEASONS ?? 6)
const MOD_DB = join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(): { data: LeagueData; source: string } {
  if (process.env.AGE_VANILLA !== '1' && existsSync(MOD_DB)) {
    try {
      const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
      return { data: loadModDatabase(db, { seed: SEED }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'}` }
    } catch { /* vanilla */ }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla generated league' }
}

interface Row { age: number; pos: string; gp: number; pts: number; p82: number; ovr: number }

describe.skipIf(!process.env.AGE_RUN)('aging audit', () => {
  it(`builds age curves over ${SEASONS} seasons`, () => {
    const { data, source } = loadLeague()
    const career = new Career(data, SEED, data.league.teams[Math.min(3, data.league.teams.length - 1)]!)
    const self = career as unknown as {
      totals: Map<string, { points?: number; goals?: number; assists?: number }>
      gp: Map<string, number>
      year: number
    }
    const bySeason = new Map<number, Map<string, Row>>()
    const perfDiag: string[] = []
    let lastPhase = career.seasonPhase
    const snap = (): void => {
      const y = self.year
      if (bySeason.has(y)) return
      const leagueTeams = new Set(data.league.teams.map((t) => t as string))
      const m = new Map<string, Row>()
      for (const team of data.teams.values()) {
        if (!leagueTeams.has(team.id as string)) continue
        for (const pid of team.roster) {
          const p = data.players.get(pid)
          if (!p || p.position === 'G') continue
          const gp = self.gp.get(pid as string) ?? 0
          if (gp <= 0) continue
          const t = self.totals.get(pid as string) ?? {}
          const pts = t.points ?? ((t.goals ?? 0) + (t.assists ?? 0))
          m.set(pid as string, { age: p.age, pos: p.position, gp, pts, p82: (pts / gp) * 82, ovr: overall(p.composites, p.position) })
        }
      }
      bySeason.set(y, m)
      // Diagnostic: how the summer pass will read each man's season (perfRatio).
      const c = career as unknown as { devExpectation: (id: unknown, ws: unknown) => number; worldStrengthByPlayer: () => unknown }
      const ws = c.worldStrengthByPlayer()
      const band = new Map<string, { n: number; lo: number; hi: number; r: number }>()
      for (const [pid, r] of m) {
        if (r.gp < 20) continue
        const exp = c.devExpectation(pid, ws)
        const ratio = exp > 0 ? r.pts / r.gp / exp : 1
        const k = r.age <= 22 ? 'U23' : r.age <= 25 ? '23-25' : r.age <= 29 ? '26-29' : '30+'
        const x = band.get(k) ?? { n: 0, lo: 0, hi: 0, r: 0 }
        x.n++; x.r += ratio; if (ratio < 0.6) x.lo++; if (ratio > 1.35) x.hi++
        band.set(k, x)
      }
      const fit = new Map<string, { n: number; ppg: number; exp: number }>()
      for (const [pid, r] of m) {
        if (r.gp < 20) continue
        const k = `${r.pos === 'D' ? 'D' : 'F'}${Math.floor(r.ovr / 5) * 5}`
        const x = fit.get(k) ?? { n: 0, ppg: 0, exp: 0 }
        x.n += r.gp; x.ppg += r.pts; x.exp += c.devExpectation(pid, ws) * r.gp
        fit.set(k, x)
      }
      perfDiag.push(`${y} fit: ` + [...fit].sort().map(([k, x]) => `${k}(gp ${x.n}) actual ${(x.ppg / x.n).toFixed(2)} exp ${(x.exp / x.n).toFixed(2)}`).join(' | '))
      perfDiag.push(`${y}: ` + [...band].map(([k, x]) => `${k} n=${x.n} meanRatio=${(x.r / x.n).toFixed(2)} under0.6=${((100 * x.lo) / x.n).toFixed(0)}% over1.35=${((100 * x.hi) / x.n).toFixed(0)}%`).join(' | '))
    }
    runAutopilot(career, {
      seasons: SEASONS,
      source,
      onStep: () => {
        const ph = career.seasonPhase
        if (lastPhase === 'regularSeason' && ph !== 'regularSeason') snap()
        lastPhase = ph
      },
    })

    type Acc = { n: number; dp82: number; dovr: number }
    const acc = new Map<string, Acc>()
    const ageMix = new Map<number, number>()
    const years = [...bySeason.keys()].sort((a, b) => a - b)
    for (const y of years) for (const r of bySeason.get(y)!.values()) ageMix.set(r.age, (ageMix.get(r.age) ?? 0) + 1)
    for (let i = 0; i + 1 < years.length; i++) {
      const a = bySeason.get(years[i]!)!, b = bySeason.get(years[i + 1]!)!
      for (const [pid, r] of a) {
        const nx = b.get(pid)
        if (!nx || r.gp < 20 || nx.gp < 20) continue
        const k = `${r.pos === 'D' ? 'D' : 'F'}${r.age}`
        const w = Math.min(r.gp, nx.gp)
        const x = acc.get(k) ?? { n: 0, dp82: 0, dovr: 0 }
        x.n += w; x.dp82 += w * (nx.p82 - r.p82); x.dovr += w * (nx.ovr - r.ovr)
        acc.set(k, x)
      }
    }
    const f = (x: Acc | undefined, k: 'dp82' | 'dovr'): string => (x ? (x[k] / x.n).toFixed(2) : '')
    const out = [
      `# Aging audit — ${source} · seed ${SEED} · ${SEASONS} seasons (${years.length} snapshots)`,
      '',
      'Delta method, skaters with 20+ GP in both seasons, weighted by min GP. Compare with K:/nhl-data/curves.md.',
      '',
      'age | F dP82 | F dOVR | D dP82 | D dOVR | GP-weight F/D',
      '---|---|---|---|---|---',
    ]
    for (let age = 18; age <= 40; age++) {
      const F = acc.get(`F${age}`), D = acc.get(`D${age}`)
      if (!F && !D) continue
      out.push(`${age}→${age + 1} | ${f(F, 'dp82')} | ${f(F, 'dovr')} | ${f(D, 'dp82')} | ${f(D, 'dovr')} | ${F?.n ?? 0}/${D?.n ?? 0}`)
    }
    out.push('', 'Cumulative forward P82 (age 20 = 0):')
    let c = 0
    for (let age = 20; age <= 38; age++) { out.push(`${age}: ${c.toFixed(1)}`); const F = acc.get(`F${age}`); if (F) c += F.dp82 / F.n }
    out.push('', 'League skater mean overall by season (inflation check):')
    for (const y of years) {
      const rs = [...bySeason.get(y)!.values()]
      out.push(`${y}: ${(rs.reduce((s, r) => s + r.ovr, 0) / Math.max(1, rs.length)).toFixed(2)} (n=${rs.length})`)
    }
    out.push('', 'Season read by the summer pass (actual P/G over devExpectation):', ...perfDiag)
    const tot = [...ageMix.values()].reduce((s, x) => s + x, 0)
    out.push('', 'League age mix (skater-seasons with 1+ GP):')
    for (const age of [...ageMix.keys()].sort((a, b) => a - b)) out.push(`${age}: ${((100 * ageMix.get(age)!) / tot).toFixed(1)}%`)
    const path = join(process.cwd(), 'docs', 'autopilot', `aging-audit-${process.env.AGE_TAG ?? 'latest'}.md`)
    writeFileSync(path, out.join('\n') + '\n')
    // eslint-disable-next-line no-console
    console.log(out.join('\n'))
  }, 60 * 60 * 1000)
})
