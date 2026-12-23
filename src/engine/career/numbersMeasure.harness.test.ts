/**
 * STORIES IN THE NUMBERS, the measuring tape (docs/STORIES-IN-NUMBERS-DESIGN.md): plays seasons with the
 * autopilot and writes down every NHL man's running totals each week, every result, the save's size and the
 * day's cost, so a model can be asked "do you repeat, do you predict?" before it is allowed to say anything.
 *   NM_OUT=<dir> [NM_SEED=2029] [NM_SEASONS=2] [NM_MOD=<database.json>] [NM_REPORTS=1] node vitest.mjs run src/engine/career/numbersMeasure.harness.test.ts
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const OUT = process.env.NM_OUT ?? ''

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.runIf(!!OUT)('numbers: the measuring tape', () => {
  it('plays and writes it all down', () => {
    mkdirSync(OUT, { recursive: true })
    const seed = Number(process.env.NM_SEED ?? 2029)
    const tag = `${process.env.NM_MOD ? 'real' : 'fic'}-${seed}`
    const d = process.env.NM_MOD
      ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.NM_MOD, 'utf8'))), { seed })
      : generateFictionalWorld({ seed })
    const c = new Career(d, seed, d.league.teams[(seed * 11) % d.league.teams.length]!)
    const i = c as any
    const weeks: any[] = []
    const sizes: any[] = []
    const dayMs: number[] = []
    const asked: unknown[] = []
    const hubs: unknown[] = []
    const wraps: unknown[] = []
    const step = i.step.bind(c)
    i.step = (...a: unknown[]) => { const t = performance.now(); const r = step(...a); if (i.phase === 'regularSeason') dayMs.push(performance.now() - t); return r }
    let last = ''
    const save = (name: string): void => {
      const s = JSON.stringify(c.exportSnapshot(name, new Date(0).toISOString()))
      sizes.push({ name, json: s.length, gz: gzipSync(s).length })
      writeFileSync(join(OUT, `${tag}-${name}.json`), s)
    }
    const snap = (final: boolean): void => {
      const rows: any[] = []
      for (const tid of i.data.league.teams) for (const pid of i.data.teams.get(tid).roster) {
        const t = i.totals.get(pid); const p = i.data.players.get(pid); const gp = i.gp.get(pid) ?? 0
        if (!t || !gp) continue
        const r = (x: number | undefined): number => Math.round((x ?? 0) * 100) / 100
        rows.push([pid, tid, p.position, p.age, gp, t.goals, t.assists, t.shots, r(t.xg), t.shotsAgainst, t.goalsAgainst, r(t.xgAgainst), Math.round(t.toi), r(t.xA), p.name, i.goalieWins.get(pid) ?? 0, p.contract.salary, p.contract.entryLevel || p.age <= 21 ? 1 : 0])
      }
      const st = [...i.standings.values()].map((s: any) => ({ ...s }))
      weeks.push({ year: i.year, day: i.currentDay, final, rows, st, ...(i.numbers ? { clubs: structuredClone(i.numbers.clubs) } : {}) })
    }
    runAutopilot(c, {
      seasons: Number(process.env.NM_SEASONS ?? 2), source: 'vanilla',
      onStep: () => {
        const wk = i.phase === 'regularSeason' ? Math.floor(i.currentDay / 7) : -1
        const key = `${i.year}:${i.phase}:${wk}`
        if (key === last) return
        const was = last
        last = key
        if (wk > 0) snap(false)
        // A GM who uses his analyst every week, so the size measured is a busy desk's.
        if (wk > 6 && process.env.NM_REPORTS) {
          if (!i.dataAnalyst) c.hireDataAnalyst(c.getDataAnalyst().candidates[0]!.id)
          const men = i.numbersMen().filter((m: any) => m.gp >= 10)
          const [a, b] = [men[(wk * 37) % men.length], men[(wk * 91 + 5) % men.length]]
          asked.push(wk % 3 === 0 ? c.requestNumbersReport('team', [i.data.league.teams[wk % 32]]) : wk % 3 === 1 ? c.requestNumbersReport('player', [a.id]) : c.requestNumbersReport('compare', [a.id, b.id]))
          hubs.push({ year: i.year, day: i.currentDay, live: c.getNumbersHub().findings })
        }
        if (was.includes('regularSeason') && i.phase !== 'regularSeason') { snap(true); save(`${i.year}-spring`) }
        if (wk === 12) save(`${i.year}-mid`)
      },
    })
    for (const y of i.wrapped?.years ?? []) wraps.push(y.cards.filter((x: any) => x.numbers).map((x: any) => ({ year: y.year, kind: x.kind, headline: x.headline, body: x.body })))
    if (i.numbers) writeFileSync(join(OUT, `${tag}-desk.json`), JSON.stringify({ desk: i.numbers, asked, hubs, wraps, posts: i.feedPosts.filter((p: any) => p.numbersId) }))
    const games = i.data.league.schedule?.length
    dayMs.sort((a, b) => a - b)
    const q = (x: number): number => Math.round((dayMs[Math.floor(x * dayMs.length)] ?? 0) * 10) / 10
    const meta = { tag, sizes, days: dayMs.length, meanMs: Math.round(dayMs.reduce((a, b) => a + b, 0) / Math.max(1, dayMs.length) * 10) / 10, p50: q(0.5), p90: q(0.9), games }
    writeFileSync(join(OUT, `${tag}-weeks.json`), JSON.stringify(weeks))
    writeFileSync(join(OUT, `${tag}-meta.json`), JSON.stringify(meta, null, 1))
    console.log(JSON.stringify(meta))
    expect(weeks.length).toBeGreaterThan(5)
  }, 3_600_000)
})
