/**
 * ICE TIME: who plays how much, in both engines. Self-skips; run on demand:
 *
 *   IT_RUN=1 [IT_SEEDS=7,21,33] [IT_GAMES=1312] [IT_FULL=40] [IT_MOD_DB=<database.json>] vitest run src/engine/audit/iceTime.harness.test.ts
 *
 * Real NHL, a full season: the busiest forward averages 21 to 23 minutes, a first line 18 to 21, a fourth line 8 to 11,
 * the busiest defenceman 25 to 26. Also counts overtime games that end by more than one goal (there are none in hockey).
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import type { PlayerId } from '@domain'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from '@engine/career/career'
import { fullSimGame } from '@engine/full/fullSim'
import { LEAGUE_PARITY, quickSimGame } from '@engine/quick/quickSim'

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)

describe.skipIf(!process.env.IT_RUN)('ice time', () => {
  it('reports minutes by role and overtime margins', () => {
    const db = process.env.IT_MOD_DB
    for (const seed of (process.env.IT_SEEDS ?? '7,21,33').split(',').map(Number)) {
      const data = db && existsSync(db) ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))), { seed }) : generateFictionalWorld({ seed })
      new Career(data, seed, data.league.teams[3]!)
      const resolve = (id: PlayerId): NonNullable<ReturnType<typeof data.players.get>> => data.players.get(id)!
      const games = data.league.schedule
      for (const engine of ['quick', 'full'] as const) {
        const n = engine === 'quick' ? Number(process.env.IT_GAMES ?? 1312) : Number(process.env.IT_FULL ?? 0)
        if (n === 0) continue
        const toi = new Map<string, { gp: number; toi: number; pp: number; pk: number }>()
        let ot = 0, byTwo = 0, goals = 0, reg = 0, pims = 0, shots = 0
        const slice = games.slice(0, n)
        slice.forEach((g, i) => {
          const h = data.teams.get(g.homeTeamId)!, a = data.teams.get(g.awayTeamId)!
          const res = engine === 'quick' ? quickSimGame(h, a, resolve, { seed: seed * 100003 + i, parity: LEAGUE_PARITY }) : fullSimGame(h, a, resolve, { seed: seed * 100003 + i })
          goals += res.homeGoals + res.awayGoals - (res.decidedBy === 'shootout' ? 1 : 0)
          if (res.decidedBy === 'overtime') { ot++; if (Math.abs(res.homeGoals - res.awayGoals) !== 1) byTwo++ }
          if (res.decidedBy === 'regulation') reg++
          for (const [pid, s] of res.playerStats) {
            if (s.toi <= 0) continue
            const t = toi.get(pid as string) ?? { gp: 0, toi: 0, pp: 0, pk: 0 }
            t.gp++; t.toi += s.toi; t.pp += s.ppToi ?? 0; t.pk += s.pkToi ?? 0
            pims += s.penaltyMinutes; shots += s.shots
            toi.set(pid as string, t)
          }
        })
        const per = (id: string): number => { const t = toi.get(id); return t ? t.toi / t.gp / 60 : 0 }
        const f: number[] = [], d: number[] = [], ppMax: number[] = [], pkMax: number[] = []
        const line: number[][] = [[], [], [], []], pair: number[][] = [[], [], []]
        for (const tid of data.league.teams) {
          const t = data.teams.get(tid)!
          for (const id of t.roster) {
            const p = resolve(id), v = toi.get(id as string)
            if (!v || p.position === 'G') continue
            ;(p.position === 'D' ? d : f).push(per(id as string))
            ppMax.push(v.pp / v.gp / 60); pkMax.push(v.pk / v.gp / 60)
          }
          t.lines.forwards.forEach((l, i) => l.forEach((id) => line[i]?.push(per(id as string))))
          t.lines.defensePairs.forEach((l, i) => l.forEach((id) => pair[i]?.push(per(id as string))))
        }
        const top = (xs: number[], k: number): string => [...xs].sort((a, b) => b - a).slice(0, k).map((x) => x.toFixed(1)).join(' ')
        console.log(`[IT] seed ${seed} ${engine} ${slice.length}g goals/g ${(goals / slice.length).toFixed(3)} shots/g ${(shots / slice.length).toFixed(1)} pim/g ${(pims / slice.length).toFixed(2)} reg ${(reg / slice.length).toFixed(3)} OT ${ot} byTwo ${byTwo}\n` +
          `  top F ${top(f, 10)} | F over 23: ${f.filter((x) => x > 23).length} | top D ${top(d, 6)}\n` +
          `  lines ${line.map((l) => mean(l).toFixed(1)).join(' ')} pairs ${pair.map((l) => mean(l).toFixed(1)).join(' ')} | PP top ${top(ppMax, 3)} PK top ${top(pkMax, 3)}`)
        expect(slice.length).toBeGreaterThan(0)
      }
    }
  }, 3_600_000)
})
