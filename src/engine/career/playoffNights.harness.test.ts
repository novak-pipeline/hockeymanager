/**
 * PLAYOFF NIGHTS HARNESS: plays the same springs many times over in the career layer (fatigue, injuries and rest days
 * included, which playoffCalibration.harness.test.ts leaves out) and counts games per night, rest days, the length of the
 * playoffs, series lengths and upsets. docs/PLAYOFFS.md, section 7, holds the numbers.
 *
 * Self-excluded from the suite:
 *   PN_RUN=1 PN_LEAGUES=4 PN_SPRINGS=40 npx vitest run src/engine/career/playoffNights.harness.test.ts --no-file-parallelism
 */
import { expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import type { PlayoffsState } from '@domain'
import { Career, buildTeamList } from './career'

const RUN = process.env.PN_RUN === '1'
const LEAGUES = Number(process.env.PN_LEAGUES ?? 2)
const SPRINGS = Number(process.env.PN_SPRINGS ?? 20)
const TEAMS = Number(process.env.PN_TEAMS ?? 32)

type Inside = { seed: number; currentDay: number; phase: string; playoffs: PlayoffsState; playPlayoffDay(watch: boolean): unknown; playoffSkipping: boolean; lastRegularDay(): number; data: { players: Map<string, { fatigue: number }>; teams: Map<string, { roster: string[] }> } }

it.skipIf(!RUN)('counts the nights', () => {
  const bump = (m: Record<string, number>, k: string | number): void => { m[k] = (m[k] ?? 0) + 1 }
  const nights: Array<Record<string, number>> = [{}, {}, {}, {}], gaps: Record<string, number> = {}, before1: Record<string, number> = {}
  const len: Record<string, number> = {}, days: number[] = [], roundGap: Record<string, number> = {}, tired: number[] = []
  let series = 0, high = 0, games = 0, home = 0
  const t0 = Date.now()
  for (let l = 0; l < LEAGUES; l++) {
    const data = generateLeague({ seed: 900 + l, teamCount: TEAMS })
    const career = new Career(data, 900 + l, buildTeamList(data).sort((a, b) => b.strength - a.strength)[TEAMS - 1]!.teamId as never)
    while (career.advanceDay()) { /* the regular season */ }
    const snap = JSON.stringify(career.exportSnapshot('nights', '2026-01-01'))
    for (let k = 0; k < SPRINGS; k++) {
      const c = Career.fromSnapshot(JSON.parse(snap)) as unknown as Inside
      c.seed = 5000 + 31 * k
      const po = c.playoffs, opened = c.lastRegularDay()
      c.playoffSkipping = true
      let finals = false
      for (let i = 0; i < 200 && c.phase === 'playoffs'; i++) {
        if (po.currentRound === po.rounds.length && !finals) {
          finals = true
          for (const t of po.rounds.at(-1)!.series.flatMap((s) => [s.highSeedTeamId, s.lowSeedTeamId])) {
            const f = c.data.teams.get(t as string)!.roster.map((id) => c.data.players.get(id)!.fatigue).sort((a, b) => b - a).slice(0, 18)
            tired.push(f.reduce((a, b) => a + b, 0) / f.length)
          }
        }
        c.playPlayoffDay(false)
      }
      const last = new Map<string, number>()
      let end = opened
      po.rounds.forEach((r, ri) => {
        const all = r.series.flatMap((s) => s.games.map((g) => g.day!)), a = Math.min(...all), b = Math.max(...all)
        bump(roundGap, a - end)
        end = b
        for (let d = a; d <= b; d++) bump(nights[ri]!, all.filter((x) => x === d).length)
        for (const s of r.series) {
          series++
          bump(len, s.games.length)
          if (s.winnerTeamId === s.highSeedTeamId) high++
          s.games.forEach((g, i) => {
            games++
            if (g.homeGoals > g.awayGoals) home++
            if (i > 0) bump(gaps, g.day! - s.games[i - 1]!.day!)
            else if (ri > 0) for (const t of [g.homeTeamId, g.awayTeamId]) bump(before1, g.day! - last.get(t as string)!)
          })
          for (const t of [s.highSeedTeamId, s.lowSeedTeamId]) last.set(t as string, s.games.at(-1)!.day!)
        }
      })
      days.push(end - opened)
    }
  }
  days.sort((a, b) => a - b)
  const pct = (m: Record<string, number>): string => { const n = Object.values(m).reduce((a, b) => a + b, 0); return Object.entries(m).map(([k, v]) => `${k}: ${((100 * v) / n).toFixed(1)}%`).join('  ') }
  const out = [
    `${LEAGUES} leagues x ${SPRINGS} springs, ${series} series, ${games} games, ${Math.round((Date.now() - t0) / 1000)} s`,
    ...nights.map((n, i) => `round ${i + 1} games per night   ${pct(n)}`),
    `days between a series' games   ${pct(gaps)}`,
    `a club's days before game 1 (rounds 2 to 4)   ${pct(before1)}`,
    `last game of a round to the first of the next   ${pct(roundGap)}`,
    `days from the last regular night to the Cup   min ${days[0]} median ${days[days.length >> 1]} max ${days.at(-1)}`,
    `higher seed wins ${((100 * high) / series).toFixed(2)}%   home wins ${((100 * home) / games).toFixed(2)}%   length ${pct(len)}`,
    `fatigue of the finalists' regulars before the final ${(tired.reduce((a, b) => a + b, 0) / tired.length).toFixed(1)}`,
  ].join('\n')
  console.log(out)
  if (process.env.PN_OUT) writeFileSync(process.env.PN_OUT, out)
  expect(series).toBeGreaterThan(0)
}, 3_600_000)
