/**
 * Development cohort lab (2026-12-21). STANDALONE — skipped unless DEVC_RUN=1.
 *
 * A fast, offline companion to devAudit.harness.test.ts: generate draft classes, run the real
 * summer pass (developPlayers) and the real in-season passes on them from 18 to 33 with a
 * spread of ice time, and read how the hidden ceiling at 18 ranks the peak, how far peaks land
 * from it, and when each position peaks. Seconds, not hours, so a change can be checked before
 * the full autopilot measurement.
 *
 *   DEVC_RUN=1 PATH="/c/Program Files/nodejs:$PATH" npx vitest run src/engine/audit/devCohort.harness.test.ts
 */
import { describe, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { computeComposites, overall } from '@engine/ratings/composites'
import { Rng } from '@engine/shared/rng'
import { developPlayers, generateDraftClass } from '@engine/league/offseason'
import { tickInSeasonDevelopment } from '@engine/league/inSeasonDevelopment'

function spearman(a: number[], b: number[]): number {
  const rk = (v: number[]): number[] => {
    const ix = v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0])
    const r = new Array<number>(v.length)
    let i = 0
    while (i < ix.length) { let j = i; while (j + 1 < ix.length && ix[j + 1]![0] === ix[i]![0]) j++; for (let k = i; k <= j; k++) r[ix[k]![1]] = (i + j) / 2; i = j + 1 }
    return r
  }
  const ra = rk(a), rb = rk(b), n = a.length
  const ma = ra.reduce((s, x) => s + x, 0) / n, mb = rb.reduce((s, x) => s + x, 0) / n
  let c = 0, va = 0, vb = 0
  for (let i = 0; i < n; i++) { c += (ra[i]! - ma) * (rb[i]! - mb); va += (ra[i]! - ma) ** 2; vb += (rb[i]! - mb) ** 2 }
  return c / Math.sqrt(va * vb)
}
const q = (a: number[], p: number): number => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))] ?? NaN }

describe.skipIf(!process.env.DEVC_RUN)('development cohort lab', () => {
  it('reads ceiling vs peak and peak ages', () => {
    const rng = new Rng(Number(process.env.DEVC_SEED ?? 11))
    let n = 0
    const players = new Map<PlayerId, Player>()
    for (let c = 0; c < 6; c++) {
      const { players: ps } = generateDraftClass({ year: 2026, count: 224, rng, nextPlayerNumber: () => ++n })
      for (const p of ps) { p.age = 18; players.set(p.id, p) }
    }
    const ceil0 = new Map<string, number>()
    for (const p of players.values()) ceil0.set(p.id as string, overall(computeComposites(p.potential, p.role, p.position), p.position))
    // Ice time leans on ability: the better a kid is for his age, the more he plays (noisy).
    const games = new Map<string, number>()
    const series = new Map<string, Array<[number, number]>>()
    for (let y = 0; y < 15; y++) {
      const byOvr = [...players.values()].sort((a, b) => overall(b.composites, b.position) - overall(a.composites, a.position))
      byOvr.forEach((p, i) => games.set(p.id as string, Math.max(0, Math.min(82, Math.round(75 - (i / byOvr.length) * 60 + rng.normal(0, 12))))))
      const ids = new Set(players.keys())
      for (let k = 0; k < 13; k++) {
        tickInSeasonDevelopment({ players, developIds: ids, gamesPlayedById: (id) => Math.round((games.get(id as string) ?? 0) * (k + 1) / 13), rng: new Rng(rng.int(1e9)) })
      }
      developPlayers({ players, gamesPlayedById: (id) => games.get(id as string) ?? 0, year: 2026 + y, rng: new Rng(rng.int(1e9)), growthScale: 0.65 })
      for (const p of players.values()) {
        const s = series.get(p.id as string) ?? []
        s.push([p.age, overall(p.composites, p.position)])
        series.set(p.id as string, s)
      }
    }
    const out: string[] = []
    const ids = [...players.keys()].map((x) => x as string)
    const peak = ids.map((id) => Math.max(...series.get(id)!.map((s) => s[1])))
    const c0 = ids.map((id) => ceil0.get(id)!)
    out.push(`n=${ids.length} Spearman(ceiling at 18, peak) = ${spearman(c0, peak).toFixed(3)}`)
    const gap = ids.map((_, i) => peak[i]! - c0[i]!)
    { const m = c0.reduce((t, x) => t + x, 0) / c0.length; out.push(`ceiling at 18: mean ${m.toFixed(1)} SD ${Math.sqrt(c0.reduce((t, x) => t + (x - m) ** 2, 0) / c0.length).toFixed(2)}`) }
    for (const [lo_, hi_] of [[0, 55], [55, 62], [62, 68], [68, 74], [74, 100]] as const) {
      const ix = ids.map((_, i) => i).filter((i) => c0[i]! >= lo_ && c0[i]! < hi_)
      if (ix.length < 10) continue
      const pk = ix.map((i) => peak[i]!)
      out.push(`ceiling ${lo_}-${hi_} (n=${ix.length}): peak p10 ${q(pk, 0.1)} p50 ${q(pk, 0.5)} p90 ${q(pk, 0.9)}`)
    }
    out.push(`peak − ceiling: median ${q(gap, 0.5)} IQR ${q(gap, 0.25)}..${q(gap, 0.75)} p10 ${q(gap, 0.1)} p90 ${q(gap, 0.9)}; beat by 3+ ${((100 * gap.filter((g) => g >= 3).length) / gap.length).toFixed(0)}%; 8+ short ${((100 * gap.filter((g) => g <= -8).length) / gap.length).toFixed(0)}%`)
    // top-decile ceilings
    const cut = q(c0, 0.9)
    const top = ids.map((_, i) => i).filter((i) => c0[i]! >= cut)
    out.push(`top-decile ceilings: within 3 ${((100 * top.filter((i) => gap[i]! >= -3).length) / top.length).toFixed(0)}%; 8+ short ${((100 * top.filter((i) => gap[i]! <= -8).length) / top.length).toFixed(0)}%`)
    const lo = ids.map((_, i) => i).filter((i) => c0[i]! <= q(c0, 0.5))
    const topPeakCut = q(peak, 0.85)
    out.push(`bottom-half ceilings reaching the top 15% of peaks: ${((100 * lo.filter((i) => peak[i]! >= topPeakCut).length) / lo.length).toFixed(1)}%`)
    for (const g of ['F', 'D', 'G']) {
      const ages: number[] = []
      for (const id of ids) {
        const p = players.get(id as unknown as PlayerId)!
        const grp = p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F'
        if (grp !== g) continue
        const s = series.get(id)!
        let best = -1, bestAge = 0
        for (let i = 0; i + 1 < s.length; i++) { const v = (s[i]![1] + s[i + 1]![1]) / 2; if (v > best + 0.25) { best = v; bestAge = s[i]![0] + 0.5 } }
        ages.push(bestAge)
      }
      out.push(`${g}: peak age (2-season window, first max) median ${q(ages, 0.5)} IQR ${q(ages, 0.25)}-${q(ages, 0.75)}; 28+: ${((100 * ages.filter((a) => a >= 28).length) / ages.length).toFixed(0)}% (n=${ages.length})`)
    }
    // year-to-year
    const by = new Map<number, number[]>()
    for (const id of ids) { const s = series.get(id)!; for (let i = 0; i + 1 < s.length; i++) { const a = s[i]![0]; (by.get(a) ?? by.set(a, []).get(a)!).push(s[i + 1]![1] - s[i]![1]) } }
    for (const a of [19, 21, 23, 25, 27]) { const v = by.get(a)!; const m = v.reduce((t, x) => t + x, 0) / v.length; out.push(`Δovr at ${a}: mean ${m.toFixed(2)} SD ${Math.sqrt(v.reduce((t, x) => t + (x - m) ** 2, 0) / v.length).toFixed(2)} ≤−1: ${((100 * v.filter((x) => x <= -1).length) / v.length).toFixed(0)}% ≥+5: ${((100 * v.filter((x) => x >= 5).length) / v.length).toFixed(0)}%`) }
    const mean27 = ids.map((id) => series.get(id)!.find((s) => s[0] === 27)?.[1] ?? NaN).filter((x) => !Number.isNaN(x))
    out.push(`peak p90 ${q(peak, 0.9)} p97 ${q(peak, 0.97)}; top-5% mean ${(() => { const s = [...peak].sort((x, y) => y - x).slice(0, Math.round(peak.length * 0.05)); return (s.reduce((t, x) => t + x, 0) / s.length).toFixed(2) })()}`)
    out.push(`mean overall at 27: ${(mean27.reduce((t, x) => t + x, 0) / mean27.length).toFixed(2)}; mean peak ${(peak.reduce((t, x) => t + x, 0) / peak.length).toFixed(2)}`)
    // eslint-disable-next-line no-console
    console.log(out.join('\n'))
  }, 30 * 60 * 1000)
})
