/**
 * COUNTER AUDIT harness (docs/COUNTERS.md): every pair of coach systems head to
 * head on mirror rosters, equal talent and with B half a star weaker, in the
 * quick sim and the agent engine. Skipped in `npm test` unless COUNTER_AUDIT=1.
 *
 *   COUNTER_AUDIT=1 npx vitest run src/engine/audit/counterAudit.harness.test.ts --no-file-parallelism
 *
 * COUNTER_GAMES (quick, per pair per roster, default 2000), COUNTER_AGENT_GAMES
 * (per pair per roster, default 0 = skip the agent engine), COUNTER_ROSTERS
 * (default 2), COUNTER_GAP (raw points off B for the talent-gap arm, default 6),
 * COUNTER_SYSTEMS (comma list to restrict the systems), COUNTER_ONLY
 * ('equal' | 'gap' | 'fit' | 'league': run that arm alone), COUNTER_FIT_GAMES
 * (specialist arm, default 4000), COUNTER_LEAGUE_REPS (league-totals arm,
 * default 2 round robins), COUNTER_OUT (append JSON there).
 */
import { appendFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canonProfile, decompose, makeGeneralist, makeSpecialist, pairedDiff, pairStat, runFitArm, runPair, slotValue, SYSTEMS, type CounterEngine, type PairResult } from './counterLab'
import { mirrorRink } from './leverLab'
import { generateLeague } from '@data/generate'
import { quickSimGame } from '@engine/quick/quickSim'
import { profileToTactics } from '@engine/league/coachProfile'
import type { Player, PlayerId, Team } from '@domain'
import { applySystemFit } from '@engine/league/systemFit'
import { overall } from '@engine/ratings/composites'
import type { CoachSystemId } from '@engine/league/coachProfile'

const ON = process.env.COUNTER_AUDIT === '1'
const GAMES = Number(process.env.COUNTER_GAMES ?? 2000)
const AGENT_GAMES = Number(process.env.COUNTER_AGENT_GAMES ?? 0)
const ROSTERS = Number(process.env.COUNTER_ROSTERS ?? 2)
const GAP = Number(process.env.COUNTER_GAP ?? 6)
const ONLY = process.env.COUNTER_ONLY ?? ''
const LIST = (process.env.COUNTER_SYSTEMS ?? '').split(',').filter(Boolean) as CoachSystemId[]
const SYS: CoachSystemId[] = LIST.length ? LIST : [...SYSTEMS]

const report = (title: string, body: unknown): void => {
  const text = `${title}\n${JSON.stringify(body, null, 1)}\n`
  console.log(text)
  if (process.env.COUNTER_OUT) appendFileSync(process.env.COUNTER_OUT, text)
}

function pooled(engine: CounterEngine, x: CoachSystemId, y: CoachSystemId, games: number, gap: number): PairResult {
  const parts: PairResult[] = []
  for (let t = 0; t < ROSTERS; t++) parts.push(runPair(engine, x, y, games, { teamIndex: t * 5, gap, seedBase: 700_000 + t * 50_000 }))
  return parts.reduce((acc, r) => {
    acc.games += r.games; acc.gd.push(...r.gd)
    acc.aGoals += r.aGoals; acc.bGoals += r.bGoals; acc.aShots += r.aShots; acc.bShots += r.bShots
    acc.aXg += r.aXg; acc.bXg += r.bXg; acc.aWins += r.aWins
    acc.aRush += r.aRush; acc.bRush += r.bRush; acc.aTakeaways += r.aTakeaways; acc.bTakeaways += r.bTakeaways
    return acc
  }, { games: 0, gd: [] as number[], aGoals: 0, bGoals: 0, aShots: 0, bShots: 0, aXg: 0, bXg: 0, aWins: 0, aRush: 0, bRush: 0, aTakeaways: 0, bTakeaways: 0 })
}

/** Equal talent: the upper triangle (X vs Y and Y vs X are mirror images), then the strength / counter split. */
function equalMatrix(engine: CounterEngine, games: number): Record<string, unknown> {
  const n = SYS.length
  const m: number[][] = SYS.map(() => SYS.map(() => 0))
  const cells: Record<string, unknown> = {}
  const null0 = pairStat(pooled(engine, SYS[0]!, SYS[0]!, games, 0))
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const st = pairStat(pooled(engine, SYS[i]!, SYS[j]!, games, 0))
    m[i]![j] = st.points
    m[j]![i] = -st.points
    cells[`${SYS[i]} vs ${SYS[j]}`] = st
  }
  const d = decompose(m)
  const r1 = (x: number): number => Math.round(x * 10) / 10
  return {
    engine, games: games * ROSTERS, null: null0, cells,
    strength: Object.fromEntries(SYS.map((s, i) => [s, r1(d.strength[i]!)])),
    residual: Object.fromEntries(SYS.map((s, i) => [s, Object.fromEntries(SYS.map((t, j) => [t, r1(d.residual[i]![j]!)]))])),
    residualRms: r1(d.residualRms), cellRms: r1(d.cellRms),
  }
}

/** B half a star weaker: what the gap costs with the same system, and the best / worst system B can pick against each A system. */
function gapMatrix(engine: CounterEngine, games: number): Record<string, unknown> {
  const rows: Record<string, unknown> = {}
  for (const x of SYS) {
    const vs: Record<string, number> = {}
    let same = 0
    for (const y of SYS) {
      const st = pairStat(pooled(engine, x, y, games, GAP))
      vs[y] = st.points
      if (x === y) same = st.points
    }
    const sorted = Object.entries(vs).sort((p, q) => p[1] - q[1])
    rows[x] = { gapSameSystem: same, vs, bestReplyForWeaker: sorted[0], worstReplyForWeaker: sorted[sorted.length - 1], shareOfGapClosed: same !== 0 ? Math.round(((same - sorted[0]![1]) / same) * 100) / 100 : null }
  }
  return { engine, gap: GAP, games: games * ROSTERS, rows }
}

describe.skipIf(!ON)('counter audit (docs/COUNTERS.md)', () => {
  it.skipIf(ONLY !== '' && ONLY !== 'equal')('quick sim: equal talent, every pair', () => {
    const res = equalMatrix('quick', GAMES)
    report('COUNTER quick equal', res)
    expect(res.cells).toBeTruthy()
  }, 14_400_000)

  it.skipIf(ONLY !== '' && ONLY !== 'gap')('quick sim: half-star gap', () => {
    report('COUNTER quick gap', gapMatrix('quick', GAMES))
  }, 14_400_000)

  it.skipIf(AGENT_GAMES <= 0 || (ONLY !== '' && ONLY !== 'equal'))('agent engine: equal talent, every pair', () => {
    report('COUNTER agent equal', equalMatrix('agent', AGENT_GAMES))
  }, 28_800_000)

  it.skipIf(AGENT_GAMES <= 0 || (ONLY !== '' && ONLY !== 'gap'))('agent engine: half-star gap', () => {
    report('COUNTER agent gap', gapMatrix('agent', AGENT_GAMES))
  }, 28_800_000)

  // Step 3: a 2.5-star specialist against a 3-star generalist in the same slot (A's
  // second-line left wing), paired seeds, quick sim with system fit applied.
  it.skipIf(ONLY !== '' && ONLY !== 'fit')('system fit: specialist vs generalist', () => {
    const games = Number(process.env.COUNTER_FIT_GAMES ?? 4000)
    const out: Record<string, unknown> = { games }
    for (const sys of ['aggressiveForecheck', 'speedTransition', 'lowEventTrap'] as CoachSystemId[]) {
      const rink = mirrorRink(99, 0)
      const base = rink.resolve(rink.a.lines.forwards[1]![0]!)
      const gen = makeGeneralist(base, 64)
      const spec = makeSpecialist(base, sys, 60)
      const low = makeSpecialist(base, sys, 54)
      const row: Record<string, unknown> = {
        overall: { gen: overall(gen.composites, gen.position), spec: overall(spec.composites, spec.position), low: overall(low.composites, low.position) },
      }
      for (const play of [sys, sys === 'lowEventTrap' ? 'aggressiveForecheck' : 'lowEventTrap'] as CoachSystemId[]) {
        const g = runFitArm(gen, play, games)
        const s = runFitArm(spec, play, games)
        const l = runFitArm(low, play, games)
        const sv = (p: typeof gen) => Math.round(slotValue(applySystemFit(p, p, play)) * 10) / 10
        row[play === sys ? 'fittingSystem' : 'otherSystem'] = {
          system: play,
          slotValue: { gen: sv(gen), spec: sv(spec), low: sv(low) },
          ppg: { gen: Math.round(g.ppg * 1000) / 1000, spec: Math.round(s.ppg * 1000) / 1000, low: Math.round(l.ppg * 1000) / 1000 },
          specMinusGen: pairedDiff(s, g),
          lowMinusGen: pairedDiff(l, g),
        }
      }
      out[sys] = row
    }
    report('COUNTER fit', out)
  }, 14_400_000)

  // League totals with every club on a system (round robin, systems dealt in turn):
  // no systems / systems + counters / systems + counters + individual fit.
  it.skipIf(ONLY !== '' && ONLY !== 'league')('league totals with counters and fit', () => {
    const reps = Number(process.env.COUNTER_LEAGUE_REPS ?? 2)
    const out: Record<string, unknown> = { reps }
    for (const arm of ['none', 'counters', 'countersAndFit'] as const) {
      const data = generateLeague({ seed: 99 })
      const ids = data.league.teams
      ids.forEach((id, i) => {
        const t = data.teams.get(id)! as Team
        if (arm === 'none') { delete t.coachSystem; return }
        const sys = SYSTEMS[i % SYSTEMS.length]!
        t.coachSystem = sys
        t.tactics = profileToTactics(canonProfile(sys), t.roster.map((r) => data.players.get(r)!), t.tactics)
        delete t.coachFit
      })
      const sysOf = new Map<string, string>()
      for (const id of ids) { const t = data.teams.get(id)!; for (const p of t.roster) if (t.coachSystem) sysOf.set(p as string, t.coachSystem) }
      const cache = new Map<string, Player>()
      const resolve = (pid: PlayerId): Player => {
        let p = cache.get(pid as string)
        if (!p) {
          const raw = data.players.get(pid)!
          p = arm === 'countersAndFit' ? applySystemFit(raw, raw, sysOf.get(pid as string)) : raw
          cache.set(pid as string, p)
        }
        return p
      }
      let games = 0, goals = 0, shots = 0, homeWins = 0, ot = 0, ppg = 0
      let seed = 1_300_000
      for (let r = 0; r < reps; r++) for (let a = 0; a < ids.length; a++) for (let b = 0; b < ids.length; b++) {
        if (a === b) continue
        const o = quickSimGame(data.teams.get(ids[a]!)!, data.teams.get(ids[b]!)!, resolve, { seed: seed++ })
        games++
        goals += o.homeGoals + o.awayGoals
        if (o.homeGoals > o.awayGoals) homeWins++
        if (o.decidedBy !== 'regulation') ot++
        for (const st of o.playerStats.values()) shots += st.shots
        for (const e of o.stream) if (e.type === 'goal' && e.strength === 'pp') ppg++
      }
      out[arm] = { games, goalsPerTeamGame: Math.round((goals / games / 2) * 1000) / 1000, shotsPerTeamGame: Math.round((shots / games / 2) * 100) / 100, homeWinPct: Math.round((homeWins / games) * 1000) / 1000, nonRegPct: Math.round((ot / games) * 1000) / 1000, ppGoalsPerTeamGame: Math.round((ppg / games / 2) * 1000) / 1000 }
    }
    report('COUNTER league', out)
  }, 14_400_000)
})
