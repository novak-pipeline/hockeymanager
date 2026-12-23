/**
 * Is the Development page's outlook true? (docs/DEVELOPMENT-AUDIT.md "The outlook"): the autopilot plays the shipped
 * fictional world; at 60% of each season every man of 23 or younger gets the page's own call, and after the summer his
 * growth is read back by that call and by age. Runs only when asked, about 80 s a season:
 *   OUTLOOK_RUN=1 [OUTLOOK_SEED=2029] [OUTLOOK_SEASONS=3] npx vitest run src/engine/audit/devOutlook.harness.test.ts --maxWorkers=1
 */
import { describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { runAutopilot } from '@engine/career/autopilot/autopilot'
import { Career } from '@engine/career/career'
import type { DevelopmentOutlookView } from '@engine/career/developmentCenter'
import { overall } from '@engine/ratings/composites'

const SEED = Number(process.env.OUTLOOK_SEED ?? 2029)
const SEASONS = Number(process.env.OUTLOOK_SEASONS ?? 3)

describe.skipIf(!process.env.OUTLOOK_RUN)('the development outlook against what the summers did', () => {
  it('a man told he will stall grows less than one told he is on track, at every age', () => {
    const data = generateFictionalWorld({ seed: SEED })
    const career = new Career(data, SEED, data.league.teams[3]!)
    const self = career as unknown as { developmentOutlooks(ids: PlayerId[]): Map<string, DevelopmentOutlookView>; year: number; currentDay: number }
    const ovr = (p: Player): number => overall(p.composites, p.position)
    const grown: Array<{ kind: string; age: number; up: number }> = []
    let open: Array<{ p: Player; kind: string; age: number; from: number }> = []
    let done = -1
    runAutopilot(career, {
      seasons: SEASONS,
      source: 'outlook',
      onStep: () => {
        const lastDay = data.league.schedule.reduce((m, g) => Math.max(m, g.day), 0)
        if (career.seasonPhase === 'regularSeason' && self.year !== done && self.currentDay >= lastDay * 0.6) {
          done = self.year
          const kids = [...data.players.values()].filter((p) => p.age <= 23 && p.retiredYear === undefined)
          open = [...self.developmentOutlooks(kids.map((p) => p.id))].map(([id, o]) => { const p = data.players.get(id as PlayerId)!; return { p, kind: o.kind, age: p.age, from: ovr(p) } })
        }
        // his age moves in the summer pass
        if (open.length && career.seasonPhase === 'offseason' && open[0]!.p.age > open[0]!.age) {
          for (const r of open) grown.push({ kind: r.kind, age: r.age, up: ovr(r.p) - r.from })
          open = []
        }
      },
    })
    const mean = (kind: string, age: number): [number, number] => { const v = grown.filter((g) => g.kind === kind && g.age === age).map((g) => g.up); return [v.reduce((a, b) => a + b, 0) / Math.max(1, v.length), v.length] }
    for (let age = 17; age <= 23; age++) {
      const row = ['stall', 'behind', 'track', 'leap'].map((k) => mean(k, age))
      console.log(`age ${age}: ${row.map(([m, n], i) => `${['stall', 'behind', 'track', 'leap'][i]} ${m.toFixed(2)} (${n})`).join('  ')}`)
      if (row[0]![1] >= 50 && row[2]![1] >= 50) expect(row[0]![0]).toBeLessThan(row[2]![0])
      if (row[2]![1] >= 50 && row[3]![1] >= 50) expect(row[2]![0]).toBeLessThan(row[3]![0])
    }
    expect(grown.length).toBeGreaterThan(1000)
  }, 3_600_000)
})
