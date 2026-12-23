/**
 * Who a home bench sends out against the other club's top line (line matching):
 * the choice both sims make, in one place, so the playoff staff meeting can name
 * the men who would really get the job.
 */
import type { Player, PlayerId } from '@domain/index'

type Units = readonly (readonly PlayerId[])[]
type Resolve = (id: PlayerId) => Player
type Composites = Player['composites']

/** An empty unit reads as league average, as in the quick sim. */
const EMPTY = 50
const mean = (unit: readonly PlayerId[], resolve: Resolve, pick: (c: Composites) => number): number =>
  unit.length === 0 ? EMPTY : unit.reduce((s, id) => s + pick(resolve(id).composites), 0) / unit.length

const defence = (c: Composites): number => c.defensiveZone * 0.6 + c.takeaway * 0.4

/** The matchup line: best defensive read among lines that can still hold
 *  their own (within 6 overall of the best line). A coach matches with his
 *  best CREDIBLE checkers, never a badly overmatched fourth line. */
export function checkingLineIdx(lines: Units, resolve: Resolve): number {
  const ovr = (line: readonly PlayerId[]): number => mean(line, resolve, (c) => (c.scoring + c.playmaking + c.skating + c.defensiveZone) / 4)
  const best = Math.max(...lines.filter((l) => l.length > 0).map(ovr))
  let idx = 0
  let bestDef = -1
  lines.forEach((line, i) => {
    if (line.length === 0 || ovr(line) < best - 6) return
    const d = mean(line, resolve, defence)
    if (d > bestDef) { bestDef = d; idx = i }
  })
  return idx
}

const bestIdx = (units: Units, resolve: Resolve, pick: (c: Composites) => number): number => {
  let best = 0
  let bestAvg = -1
  units.forEach((unit, i) => {
    if (unit.length === 0) return
    const a = mean(unit, resolve, pick)
    if (a > bestAvg) { bestAvg = a; best = i }
  })
  return best
}

/** The defense pair with the best defensive read: the shutdown pair. */
export const shutdownPairIdx = (pairs: Units, resolve: Resolve): number => bestIdx(pairs, resolve, defence)
/** The forward line with the highest offense: the one worth matching against. */
export const topLineIdx = (lines: Units, resolve: Resolve): number => bestIdx(lines, resolve, (c) => c.scoring * 0.6 + c.playmaking * 0.4)
