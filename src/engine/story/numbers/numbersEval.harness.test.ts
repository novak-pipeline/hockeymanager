/**
 * DO THE MODELS SAY SOMETHING TRUE? Reads the weekly totals written by numbersMeasure.harness.test.ts and asks
 * each model two questions inside the sim: does the thing it measures repeat, and does it see what comes next?
 *   NE_IN=<dir with *-weeks.json> node vitest.mjs run src/engine/story/numbers/numbersEval.harness.test.ts
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { clubReads, expectedGoals, finishing, goaltending, money, pace, yardstick } from './models'
import { staffPace, staffPoints } from './reports'
import type { NClub, NMan, NSeason } from './types'

const WHO = { 'best man': { id: '', name: '', depth: 3, lean: 'chances' }, 'weakest man': { id: '', name: '', depth: 1, lean: 'results' }, 'record man': { id: '', name: '', depth: 3, lean: 'record' } } as const
const DIR = process.env.NE_IN ?? ''
type Row = [string, string, string, number, number, number, number, number, number, number, number, number, number, number, string, number?, number?, number?]
interface Week { year: number; day: number; final: boolean; rows: Row[]; st: Array<{ teamId: string; gamesPlayed: number; points: number; goalsFor: number; goalsAgainst: number }>; clubs?: Record<string, number[]> }

const corr = (xs: Array<[number, number]>): number => {
  const n = xs.length; const mx = xs.reduce((s, v) => s + v[0], 0) / n; const my = xs.reduce((s, v) => s + v[1], 0) / n
  let c = 0; let vx = 0; let vy = 0
  for (const [p, q] of xs) { c += (p - mx) * (q - my); vx += (p - mx) ** 2; vy += (q - my) ** 2 }
  return Math.round((c / Math.sqrt(vx * vy || 1)) * 1000) / 1000
}
const mean = (xs: number[]): number => Math.round((xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)) * 1000) / 1000

describe.runIf(!!DIR)('numbers: do the models repeat and predict', () => {
  it('measures them', () => {
    const out: string[] = []
    const say = (s: string): void => { out.push(s) }
    const pools: Record<string, Array<[number, number]>> = {}
    const add = (k: string, a: number, b: number): void => { if (Number.isFinite(a) && Number.isFinite(b)) (pools[k] ??= []).push([a, b]) }
    const errs: Record<string, number[]> = {}
    const err = (k: string, v: number): void => { (errs[k] ??= []).push(v) }
    for (const file of readdirSync(DIR).filter((x) => x.endsWith('-weeks.json'))) {
      const weeks = JSON.parse(readFileSync(join(DIR, file), 'utf8')) as Week[]
      const years = [...new Set(weeks.map((w) => w.year))]
      const past = new Map<string, NSeason[]>()
      let prevFinal: NMan[] | null = null
      for (const year of years) {
        const ws = weeks.filter((w) => w.year === year)
        const fin = ws.find((w) => w.final)
        if (!fin) continue
        const men = (w: Week): NMan[] => w.rows.map((r) => ({ id: r[0], teamId: r[1], pos: r[2] === 'G' ? 'G' : r[2] === 'D' ? 'D' : 'F', gp: r[4], g: r[5], a: r[6], shots: r[7], xg: r[8], sa: r[9], ga: r[10], xga: r[11], name: r[14], wins: r[15] ?? 0, salary: r[16] ?? 0, entry: r[17] === 1, past: past.get(r[0]) ?? [] }))
        const clubs = (w: Week): NClub[] => w.st.map((s) => {
          const c = w.clubs?.[s.teamId]
          const mine = w.rows.filter((r) => r[1] === s.teamId)
          return { id: s.teamId, abbr: s.teamId, name: s.teamId, gp: s.gamesPlayed, pts: s.points, gf: s.goalsFor, ga: s.goalsAgainst, xgf: c ? c[3]! : mine.reduce((n, r) => n + r[8], 0), xga: c ? c[5]! : mine.reduce((n, r) => n + r[11], 0) }
        })
        const end = men(fin); const endBy = new Map(end.map((m) => [m.id, m]))
        const endClubs = new Map(clubs(fin).map((c) => [c.id, c]))
        const at = (frac: number): Week => ws.reduce((b, w) => (Math.abs((w.st[0]?.gamesPlayed ?? 0) - 82 * frac) < Math.abs((b.st[0]?.gamesPlayed ?? 0) - 82 * frac) ? w : b), ws[0]!)
        const half = at(0.5); const third = at(0.35)
        const h = men(half)
        const f = { men: h, clubs: clubs(half), games: 82 }
        const y = yardstick(f); const yEnd = yardstick({ men: end })
        // 1. finishing: does the gap repeat, and which number knows the second half?
        for (const r of finishing(f, 5)) {
          const e = endBy.get(r.man.id); if (!e || e.gp - r.man.gp < 15) continue
          const g2 = (e.g - r.man.g) / (e.gp - r.man.gp)
          const x2 = (e.xg - r.man.xg) * yEnd.finish[r.man.pos as 'F' | 'D'] / (e.gp - r.man.gp)
          add('finish: gap repeats, half to half', r.gap / r.man.gp, g2 - x2)
          add('finish: next goals from goals so far', r.man.g / r.man.gp, g2)
          add('finish: next goals from the model', r.expected / r.man.gp, g2)
          if (Math.abs(r.gap) >= 5 && Math.abs(r.z) >= 1.6) {
            const warmer = g2 > r.man.g / r.man.gp
            err(r.gap < 0 ? 'finish: told cold, scored more often after' : 'finish: told hot, scored less often after', (r.gap < 0 ? warmer : !warmer) ? 1 : 0)
          }
        }
        // 2. goalies
        for (const r of goaltending(f, 350)) {
          const e = endBy.get(r.man.id); if (!e || e.sa - r.man.sa < 350) continue
          const n2 = e.sa - r.man.sa
          const s2 = ((e.xga - r.man.xga) * yEnd.against - (e.ga - r.man.ga)) / n2
          add('goalies: goals kept out repeats, half to half', r.saved / r.man.sa, s2)
          add('goalies: save % repeats, half to half', r.sv, 1 - (e.ga - r.man.ga) / n2)
          add('goalies: wins a game repeats, half to half', r.man.wins / r.man.gp, (e.wins - r.man.wins) / Math.max(1, e.gp - r.man.gp))
        }
        if (prevFinal) {
          const g0 = new Map(goaltending({ men: prevFinal }, 700).map((r) => [r.man.id, r.saved / r.man.sa]))
          for (const r of goaltending({ men: end }, 700)) if (g0.has(r.man.id)) add('goalies: goals kept out repeats, year to year', g0.get(r.man.id)!, r.saved / r.man.sa)
          const f0 = new Map(finishing({ men: prevFinal }, 8).map((r) => [r.man.id, (r.man.g - r.expected) / r.expected]))
          for (const r of finishing({ men: end.map((m) => ({ ...m, past: [] })) }, 8)) if (f0.has(r.man.id)) add('finish: gap repeats, year to year', f0.get(r.man.id)!, r.gap / r.expected)
        }
        // 3. clubs
        for (const r of clubReads(f)) {
          const e = endClubs.get(r.club.id)!; const gp2 = e.gp - r.club.gp
          const p2 = (e.pts - r.club.pts) / (2 * gp2)
          add('clubs: next points from points so far', r.ptsPct, p2)
          add('clubs: next points from goal share', r.share, p2)
          add('clubs: next points from expected share', r.xShare, p2)
          add('clubs: next points from half goals, half chances', r.play, p2)
          for (const [n, a] of Object.entries(WHO)) { const p = staffPoints(r, gp2, a); err(`calls, points, ${n}: inside the range`, e.pts >= p.low && e.pts <= p.high ? 1 : 0); err(`calls, points, ${n}: miss`, Math.abs(p.mid - e.pts)) }
          if (Math.abs(r.gapPts) >= 6) err(r.gapPts > 0 ? 'clubs: told flattered, fewer points after' : 'clubs: told unlucky, more points after', (r.gapPts > 0 ? p2 < r.ptsPct : p2 > r.ptsPct) ? 1 : 0)
        }
        // 4. pace, a third of the way in
        const t = men(third); const ft = { men: t, clubs: clubs(third), games: 82 }; const yt = yardstick(ft)
        for (const m of t) {
          if (m.pos === 'G' || m.gp < 18 || expectedGoals(m, yt) < 4) continue
          const e = endBy.get(m.id); if (!e || e.gp < 60) continue
          const p = pace(ft, m, yt)
          err('pace: miss by the pace itself', Math.abs(p.pace - e.g)); err('pace: miss by the model', Math.abs(p.land.mid - e.g))
          err('pace: landed inside the range', e.g >= p.land.low && e.g <= p.land.high ? 1 : 0)
          for (const [n, a] of Object.entries(WHO)) { const q = staffPace(ft, p, a); err(`calls, goals, ${n}: inside the range`, e.g >= q.land.low && e.g <= q.land.high ? 1 : 0); err(`calls, goals, ${n}: miss`, Math.abs(q.land.mid - e.g)) }
          if (p.pace - p.land.mid >= 6) err('pace: told he slows, did', (e.g - m.g) / Math.max(1, e.gp - m.gp) < m.g / m.gp ? 1 : 0)
        }
        // 6. money
        for (const pos of ['F', 'D'] as const) for (const r of money(f, pos, 20).reads) {
          const e = endBy.get(r.man.id); if (!e || e.gp - r.man.gp < 15) continue
          const per2 = ((e.g + e.a - r.man.g - r.man.a) / (e.gp - r.man.gp)) * 82
          add(`money ${pos}: gap repeats, half to half`, r.gap, per2 - r.fair)
        }
        // tried and dropped: game-to-game steadiness, and a hot stretch
        const byWeek = ws.filter((w) => !w.final)
        const wk = new Map<string, Array<[number, number, number]>>()
        const last = new Map<string, Row>()
        for (const w of byWeek) for (const r of w.rows) {
          const l = last.get(r[0]); last.set(r[0], r)
          const g = r[4] - (l?.[4] ?? 0); if (g > 0) { const a = wk.get(r[0]) ?? []; a.push([g, r[5] + r[6] - (l ? l[5] + l[6] : 0), r[8] - (l?.[8] ?? 0)]); wk.set(r[0], a) }
        }
        for (const a of wk.values()) {
          if (a.length < 16) continue
          const steady = (b: typeof a): number => { const r = b.reduce((s, z) => s + z[1], 0) / b.reduce((s, z) => s + z[0], 0); if (r < 0.4) return NaN; return b.reduce((s, z) => s + (z[1] - r * z[0]) ** 2 / (r * z[0]), 0) / b.length }
          const mid = a.length >> 1
          add('dropped, steadiness: repeats, half to half', steady(a.slice(0, mid)), steady(a.slice(mid)))
          for (let i = 8; i + 4 < a.length; i += 6) {
            const rate = (b: typeof a): number => b.reduce((s, z) => s + z[1], 0) / b.reduce((s, z) => s + z[0], 0)
            const before = rate(a.slice(0, i - 4)); const hot = rate(a.slice(i - 4, i)); const after = rate(a.slice(i, i + 4))
            if (rate(a) >= 0.4) add('dropped, the hot month: carries into the next', hot - before, after - before - 0)
            if (rate(a) >= 0.4) add('dropped, the hot month: next month from it alone', hot - rate([...a.slice(0, i - 4), ...a.slice(i + 4)]), after - rate([...a.slice(0, i - 4), ...a.slice(i + 4)]))
          }
        }
        for (const m of end) past.set(m.id, [...(past.get(m.id) ?? []), { season: year, gp: m.gp, g: m.g, a: m.a, shots: m.shots, xg: m.xg, sa: m.sa, ga: m.ga, xga: m.xga }])
        prevFinal = end
        void y
      }
    }
    for (const [k, v] of Object.entries(pools)) {
      // The shuffle test: the same pairs dealt out at random.
      const sh = corr(v.map((p, i) => [p[0], v[(i * 7919 + 13) % v.length]![1]]))
      say(`${k}: r ${corr(v)} (shuffled ${sh}), n ${v.length}`)
    }
    for (const [k, v] of Object.entries(errs)) say(`${k}: ${mean(v)}, n ${v.length}`)
    writeFileSync(join(DIR, 'eval.txt'), out.join('\n') + '\n')
    console.log(out.join('\n'))
    expect(out.length).toBeGreaterThan(5)
  }, 600_000)
})
