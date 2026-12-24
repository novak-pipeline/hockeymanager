/**
 * The one number beside a goal scorer while his replay is held on the release. Every fact is counted from the career's
 * own totals before tonight (BroadcastContext) plus what the stream has shown so far tonight, so it matches the stats
 * screen; a fact that cannot be known is not offered. Pure.
 */
import type { GameStream } from '@domain'
import { playAbsT, streamPeriodBases } from '@domain'
import type { BroadcastContext, BroadcastPlayer } from '@engine/story/broadcastStorylines'

export type ShooterFactKind = 'firstEver' | 'tonight' | 'run' | 'lastFive' | 'drought' | 'percent' | 'season'

export interface ShooterFact {
  kind: ShooterFactKind
  /** The number, as shown. */
  value: string
  /** What it counts. */
  label: string
}

/** What each fact needs before it is worth a line. */
export const FACT_MIN = { run: 3, lastFive: 3, drought: 8, percentShots: 40, percentF: 12, percentD: 7, season: 2 } as const
/** How much a fact is worth; one already used tonight is worth less each time. */
const WORTH: Record<ShooterFactKind, number> = { firstEver: 100, tonight: 50, run: 9, drought: 8, lastFive: 7, percent: 6, season: 4 }
const USED = 4

/** Everything true and worth saying about his `n`th goal tonight, with `shots` on goal so far tonight (this one included). */
export function shooterFacts(p: BroadcastPlayer, n: number, shots: number, playoff: boolean): ShooterFact[] {
  const out: ShooterFact[] = []
  const add = (kind: ShooterFactKind, value: string | number, label: string): void => void out.push({ kind, value: String(value), label })
  if (n >= 2) add('tonight', n, n === 3 ? 'goals tonight: a hat trick' : 'goals tonight')
  // (no game log = a stand-in context without the career's numbers: nothing about his season can be said)
  const log = p.recentGoals
  if (!log) return out
  if (n === 1 && p.careerGoalsBefore === 0) add('firstEver', '1st', 'NHL goal of his career')
  {
    let run = 1
    for (let i = log.length - 1; i >= 0 && log[i]! > 0; i--) run++
    if (run >= FACT_MIN.run) add('run', run, 'straight games with a goal')
    const five = log.slice(-4).reduce((a, b) => a + b, n)
    if (log.length >= 4 && five >= FACT_MIN.lastFive) add('lastFive', five, 'goals in his last five games')
    // (only when the log reaches back to the last one: further back than it goes, the count is not known)
    const last = log.map((g) => g > 0).lastIndexOf(true)
    if (n === 1 && last >= 0 && log.length - 1 - last >= FACT_MIN.drought) add('drought', log.length - 1 - last, 'games without a goal before tonight')
  }
  // (the season's totals do not count playoff games)
  if (!playoff) {
    const goals = p.seasonGoals + n
    if (p.seasonShots !== undefined) {
      const all = p.seasonShots + shots
      const pct = (100 * goals) / all
      if (all >= FACT_MIN.percentShots && pct >= (/D$/.test(p.position) ? FACT_MIN.percentD : FACT_MIN.percentF)) add('percent', `${pct.toFixed(1)}%`, 'of his shots have gone in this season')
    }
    if (goals >= FACT_MIN.season) add('season', goals, 'goals this season')
    else add('season', '1st', 'goal of his season')
  }
  return out
}

/** The fact for each goal of the game, by the goal's absolute time: the best one, turned over so a night does not repeat itself. */
export function shooterFactsOf(stream: GameStream, ctx: BroadcastContext): Array<{ at: number; scorer: string; fact: ShooterFact }> {
  const bases = streamPeriodBases(stream)
  const goals = new Map<string, number>()
  const shots = new Map<string, number>()
  const used = new Map<ShooterFactKind, number>()
  const out: Array<{ at: number; scorer: string; fact: ShooterFact }> = []
  for (const e of stream) {
    if (e.type === 'shot') shots.set(e.shooter, (shots.get(e.shooter) ?? 0) + 1)
    if (e.type !== 'goal') continue
    const id = e.scorer as string
    const n = (goals.get(id) ?? 0) + 1
    goals.set(id, n)
    const p = ctx.players[id]
    if (!p) continue
    const worth = (f: ShooterFact): number => WORTH[f.kind] - USED * (used.get(f.kind) ?? 0)
    const best = shooterFacts(p, n, shots.get(id) ?? 0, ctx.playoff).sort((a, b) => worth(b) - worth(a))[0]
    if (!best) continue
    used.set(best.kind, (used.get(best.kind) ?? 0) + 1)
    out.push({ at: playAbsT(e, bases), scorer: id, fact: best })
  }
  return out
}
