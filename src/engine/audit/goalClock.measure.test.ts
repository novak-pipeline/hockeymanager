/**
 * GOAL CLOCK: when goals fall inside a period, in both sims. Prints goals per minute of each regulation period, how many
 * land in the last seconds, and how close together goals come. Run with GC_RUN=1 (GC_QUICK / GC_FULL = games, GC_OUT = the file to add to).
 */
import { appendFileSync } from 'node:fs'
import { describe, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { quickSimGame } from '@engine/quick/quickSim'
import { fullSimGame } from '@engine/full/fullSim'
import type { GameEvent } from '@domain/events'

type Goal = Extract<GameEvent, { type: 'goal' }>

function report(name: string, streams: GameEvent[][]): string[] {
  const out: string[] = []
  const all = streams.map((s) => s.filter((e): e is Goal => e.type === 'goal'))
  out.push(`== ${name}: ${streams.length} games, ${(all.flat().length / streams.length).toFixed(3)} goals a game`)
  for (const period of [1, 2, 3]) {
    const mins = new Array<number>(21).fill(0)
    for (const g of all.flat()) if (g.period === period) mins[Math.min(20, Math.floor(g.t / 60))]!++
    const mean = mins.slice(0, 19).reduce((a, b) => a + b, 0) / 19
    out.push(`P${period} per minute (1 = mean of minutes 1-19): ${mins.slice(0, 20).map((n) => (n / mean).toFixed(2)).join(' ')} past the horn ${mins[20]}`)
  }
  const reg = all.flat().filter((g) => g.period <= 3)
  const tail = (sec: number, p: number): number => reg.filter((g) => g.period === p && g.t >= 1200 - sec).length
  for (const p of [1, 2, 3]) out.push(`P${p} last 1s ${tail(1, p)}, last 5s ${tail(5, p)}, last 10s ${tail(10, p)}, last 60s ${tail(60, p)}`)
  let close5 = 0, close10 = 0, back = 0, pairs = 0
  for (const gs of all) for (let i = 1; i < gs.length; i++) {
    if (gs[i]!.period !== gs[i - 1]!.period) continue
    pairs++
    const d = gs[i]!.t - gs[i - 1]!.t
    if (d < 0) back++
    if (Math.abs(d) < 5) close5++
    if (Math.abs(d) < 10) close10++
  }
  out.push(`same-period pairs ${pairs}: under 5s ${close5}, under 10s ${close10}, out of order ${back}`)
  return out
}

describe.skipIf(!process.env['GC_RUN'])('goal clock', () => {
  it('goals by minute', { timeout: 3_600_000 }, () => {
    const say = (t: string): void => (process.env['GC_OUT'] ? appendFileSync(process.env['GC_OUT'], `${t}\n`) : console.log(t))
    const data = generateLeague({ seed: 7 })
    const teams = [...data.teams.values()].filter((t) => t.tier !== 'ahl')
    const pick = (i: number): [(typeof teams)[number], (typeof teams)[number]] => [teams[i % teams.length]!, teams[(i * 7 + 1 + (i % 5)) % teams.length]!]
    const resolve = (id: Parameters<Parameters<typeof quickSimGame>[2]>[0]) => data.players.get(id)!
    const run = (n: number, f: (a: (typeof teams)[number], b: (typeof teams)[number], seed: number) => GameEvent[]): GameEvent[][] => {
      const r: GameEvent[][] = []
      for (let i = 0; r.length < n; i++) { const [a, b] = pick(i); if (a !== b) r.push(f(a, b, 1000 + i).filter((e) => e.type === 'goal')) }
      return r
    }
    say(report('quick', run(Number(process.env['GC_QUICK'] ?? 4000), (a, b, seed) => quickSimGame(a, b, resolve, { seed }).stream)).join('\n'))
    say(report('full', run(Number(process.env['GC_FULL'] ?? 400), (a, b, seed) => fullSimGame(a, b, resolve, { seed }).stream)).join('\n'))
  })
})
