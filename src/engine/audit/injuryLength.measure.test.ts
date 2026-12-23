/**
 * What an injury costs a club, measured (WORK-QUEUE 4d, 2026-12-23). `injuryStatus.gamesRemaining` is counted down once a
 * league DAY for every man who did not play, and an NHL club plays about every other day, so the figure is days, never club
 * games. This follows every injury on an NHL roster through one regular season and puts the figure at the time beside the
 * club games he really missed.
 *
 *   IL_RUN=1 [IL_DB=<database.json>] [IL_SEED=7] [IL_OUT=<file>] vitest run src/engine/audit/injuryLength.measure.test.ts
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import type { Player } from '@domain'
import { generateLeague } from '@data/generate'
import { loadModDatabase, modCareerStartYear, validateModDatabase } from '@data'
import { Career } from '../career/career'

describe.skipIf(!process.env.IL_RUN)('injury lengths, figure against games missed', () => {
  it('follows a regular season', () => {
    const seed = Number(process.env.IL_SEED ?? 7)
    const db = process.env.IL_DB ? validateModDatabase(JSON.parse(readFileSync(process.env.IL_DB, 'utf8'))) : null
    const data = db ? loadModDatabase(db, { seed, startYear: modCareerStartYear(db, 'offseason') }) : generateLeague({ seed })
    const career = new Career(data, seed, data.league.teams[3]!)
    type Row = { figure: number; from: number; to: number; team: string }
    const open = new Map<string, Row>()
    const done: Row[] = []
    const men = (): Array<[Player, string]> => data.league.teams.flatMap((t) => data.teams.get(t)!.roster.map((id) => [data.players.get(id)!, t as string] as [Player, string]))
    for (let i = 0; i < 260 && career.seasonPhase === 'regularSeason'; i++) {
      const day = career.getDay()
      career.step()
      const hurtNow = new Set<string>()
      for (const [p, team] of men()) {
        if (!p?.injuryStatus) continue
        hurtNow.add(p.id as string)
        if (!open.has(p.id as string)) open.set(p.id as string, { figure: p.injuryStatus.totalGames ?? p.injuryStatus.gamesRemaining, from: day, to: -1, team })
      }
      for (const [id, r] of open) if (!hurtNow.has(id)) { done.push({ ...r, to: day }); open.delete(id) }
    }
    const missed = (r: Row): number => data.league.schedule.filter((g) => g.day > r.from && g.day <= r.to && ((g.homeTeamId as string) === r.team || (g.awayTeamId as string) === r.team)).length
    const bands: Array<[string, number, number]> = [['1-3', 1, 3], ['4-7', 4, 7], ['8-14', 8, 14], ['15-24', 15, 24], ['25+', 25, 999], ['all', 1, 999]]
    const mean = (xs: number[]): string => (xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length)).toFixed(1)
    const L = [`injuries followed: ${done.length} (seed ${seed}, ${db ? 'imported' : 'fictional'})`, 'figure shown | n | mean figure | mean days out | mean club games missed']
    for (const [label, lo, hi] of bands) {
      const xs = done.filter((r) => r.figure >= lo && r.figure <= hi)
      L.push(`${label} | ${xs.length} | ${mean(xs.map((r) => r.figure))} | ${mean(xs.map((r) => r.to - r.from))} | ${mean(xs.map(missed))}`)
    }
    const ex = done.filter((r) => r.figure >= 24).slice(0, 6).map((r) => `${r.figure} shown: ${r.to - r.from} days, ${missed(r)} club games`)
    const text = [...L, ...ex].join('\n')
    if (process.env.IL_OUT) writeFileSync(process.env.IL_OUT, text + '\n')
    console.log(text)
    expect(done.length).toBeGreaterThan(50)
  }, 3_600_000)
})
