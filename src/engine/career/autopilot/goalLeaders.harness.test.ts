/**
 * GOAL-LEADERS HARNESS — dev-only season reporting for the scoring distribution
 * of a real autopilot campaign. Answers "is this 90-goal season a hot streak, a
 * thin bench, or an accounting fault?" with numbers instead of an anecdote.
 *
 * Every regular-season NHL quickSimGame is tapped, so the harness keeps its OWN
 * ledger of goals/shots/GP and compares it with what the career credited. Per
 * season it writes the top 10 goal scorers (GP, TOI, shots, S%, team, ratings),
 * league goals per team-game, how many games were played against which rating
 * baseline, how many lines were short, and every pace flag the autopilot's
 * `goals > gp + 5` rule would raise at ANY point (the autopilot only samples).
 *
 * Off the normal suite (it self-skips). Run on demand:
 *   GOALS_RUN=1 AP_SEASONS=10 AP_SEED=2029 GOALS_OUT=<file.json> \
 *     npx vitest run src/engine/career/autopilot/goalLeaders.harness.test.ts --no-file-parallelism
 * AP_MOD_DB / AP_TEAM as in run.harness.test.ts.
 */
import { describe, expect, it, vi } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Player, PlayerId, Team } from '@domain'
import type { GameOutcome } from '@engine/shared/outcome'
import { gameLevelAvg } from '@engine/shared/ratingLevel'
import { generateFictionalWorld } from '@data/fictionalWorld'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import { Career } from '../career'
import { runAutopilot } from './autopilot'

type Tap = (home: Team, away: Team, resolve: (id: PlayerId) => Player, res: GameOutcome) => void
const tapHolder = vi.hoisted(() => ({ tap: null as unknown }))

vi.mock('@engine/quick/quickSim', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@engine/quick/quickSim')>()
  return {
    ...mod,
    quickSimGame: (home: Team, away: Team, resolve: (id: PlayerId) => Player, ...rest: unknown[]) => {
      const res = (mod.quickSimGame as (...a: unknown[]) => GameOutcome)(home, away, resolve, ...rest)
      ;(tapHolder.tap as Tap | null)?.(home, away, resolve, res)
      return res
    },
  }
})

const SEED = Number(process.env.AP_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 10)
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
const OUT = process.env.GOALS_OUT ?? join(process.cwd(), `goal-leaders-${SEED}.json`)

/** One game: goals, shots, TOI seconds, effective scoring, line slot (-1 none), PP unit (-1 none), opposing goalie's effective rating, baseline, linemates' mean scoring, opponent. */
type GameRow = [number, number, number, number, number, number, number, number, number, string]
interface Ledger { g: number; a: number; s: number; toi: number; gp: number; scoringSum: number; baseSum: number; flatGames: number; thinGames: number; log: GameRow[] }
interface SeasonTap {
  games: number; goals: number; shots: number
  /** Games whose baseline stayed at the flat 50 vs games read against a shifted one. */
  flatGames: number; flatGoals: number; shiftedGames: number; shiftedGoals: number
  levelSum: number; baseSum: number
  thinForwardLines: number; thinPairs: number; emptyLines: number
  ledger: Map<string, Ledger>
  flagged: Map<string, { name: string; g: number; gp: number; first: string }>
  teamGames: number; fwdSum: number; ahlFwdSum: number; doubleShiftTeamGames: number
  doubleShift: Map<string, { games: number; first: OrgDepth & { undressed: string[]; lineup: string[] }; names: Record<string, number> }>
}
interface OrgDepth { nhlSize: number; nhlF: number; nhlD: number; nhlG: number; ahlSize: number; ahlF: number; ahlD: number }
const emptySeason = (): SeasonTap => ({
  games: 0, goals: 0, shots: 0, flatGames: 0, flatGoals: 0, shiftedGames: 0, shiftedGoals: 0,
  levelSum: 0, baseSum: 0, thinForwardLines: 0, thinPairs: 0, emptyLines: 0, ledger: new Map(), flagged: new Map(),
  teamGames: 0, fwdSum: 0, ahlFwdSum: 0, doubleShiftTeamGames: 0, doubleShift: new Map(),
})

function dressedLevel(home: Team, away: Team, resolve: (id: PlayerId) => Player): number {
  let s = 0
  let n = 0
  for (const t of [home, away]) {
    for (const id of [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()]) {
      const p = resolve(id)
      s += (p.composites.scoring + p.composites.puckControl + p.composites.skating) / 3
      n++
    }
  }
  return n ? s / n : 0
}

function loadLeague(): LeagueData {
  if (existsSync(MOD_DB)) return loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8'))), { seed: SEED })
  return generateFictionalWorld({ seed: SEED })
}

describe.skipIf(!process.env.GOALS_RUN)('goal leaders', () => {
  it('reports the scoring distribution of a campaign', () => {
    const data = loadLeague()
    const teamIdx = process.env.AP_TEAM != null ? Number(process.env.AP_TEAM) : Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    const nhl = new Set(data.league.teams.map((t) => t as string))
    const taps = new Map<number, SeasonTap>()
    const report: unknown[] = []
    const seasonOf = (y: number): SeasonTap => {
      let s = taps.get(y)
      if (!s) { s = emptySeason(); taps.set(y, s) }
      return s
    }

    /** Bodies an organization can dress right now, by group, on both rosters. */
    const orgDepth = (t: Team): OrgDepth => {
      const count = (ids: readonly PlayerId[], want: (p: Player) => boolean): number =>
        ids.reduce((n, id) => {
          const p = data.players.get(id)
          return p && p.injuryStatus === null && want(p) ? n + 1 : n
        }, 0)
      const isF = (p: Player): boolean => p.position !== 'G' && p.position !== 'D'
      const ahl = t.affiliateId ? data.teams.get(t.affiliateId) : undefined
      return {
        nhlSize: t.roster.length,
        nhlF: count(t.roster, isF),
        nhlD: count(t.roster, (p) => p.position === 'D'),
        nhlG: count(t.roster, (p) => p.position === 'G'),
        ahlSize: ahl?.roster.length ?? 0,
        ahlF: ahl ? count(ahl.roster, isF) : 0,
        ahlD: ahl ? count(ahl.roster, (p) => p.position === 'D') : 0,
      }
    }

    tapHolder.tap = ((home, away, resolve, res) => {
      if (career.seasonPhase !== 'regularSeason') return
      if (!nhl.has(home.id as string) || !nhl.has(away.id as string)) return
      const s = seasonOf(career.year)
      const base = gameLevelAvg(home, away, resolve, 50)
      const flat = base === 50
      const goals = res.homeGoals + res.awayGoals
      s.games++
      s.goals += goals
      s.levelSum += dressedLevel(home, away, resolve)
      s.baseSum += base
      if (flat) { s.flatGames++; s.flatGoals += goals } else { s.shiftedGames++; s.shiftedGoals += goals }
      const onThinTeam = new Set<string>()
      for (const t of [home, away]) {
        let thin = false
        for (const line of t.lines.forwards as PlayerId[][]) {
          if (line.length === 0) s.emptyLines++
          if (line.length < 3) { s.thinForwardLines++; thin = true }
        }
        for (const pair of t.lines.defensePairs as PlayerId[][]) {
          if (pair.length === 0) s.emptyLines++
          if (pair.length < 2) { s.thinPairs++; thin = true }
        }
        if (thin) for (const id of t.lines.forwards.flat()) onThinTeam.add(id as string)
        // A man in two skater slots double-shifts: he plays (and shoots) twice.
        const slots = [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()].map((x) => x as string).filter(Boolean)
        const twice = [...new Set(slots.filter((id, i) => slots.indexOf(id) !== i))]
        const depth = orgDepth(t)
        s.fwdSum += depth.nhlF
        s.ahlFwdSum += depth.ahlF
        s.teamGames++
        if (twice.length) {
          s.doubleShiftTeamGames++
          // Anyone healthy who sat while a teammate played two slots, and why he might have.
          const undressed = t.roster.map((id) => data.players.get(id)).filter((p): p is Player =>
            !!p && p.injuryStatus === null && p.position !== 'G' && !slots.includes(p.id as string))
            .map((p) => `${p.name} ${p.position}${p.resting ? ' resting' : ''}`)
          const lineup = [...t.lines.forwards, ...t.lines.defensePairs].map((l) => (l as PlayerId[]).map((id) => { const p = data.players.get(id); return p ? `${p.name} ${p.position}${p.injuryStatus ? ' hurt' : ''}` : `?${id as string}` }).join(' / '))
          const row = s.doubleShift.get(t.abbreviation) ?? { games: 0, first: { ...depth, undressed, lineup }, names: {} as Record<string, number> }
          row.games++
          for (const id of twice) {
            const n = data.players.get(id as unknown as PlayerId)?.name ?? id
            row.names[n] = (row.names[n] ?? 0) + 1
          }
          s.doubleShift.set(t.abbreviation, row)
        }
      }
      for (const [pid, st] of res.playerStats) {
        s.shots += st.shots
        const id = pid as string
        let l = s.ledger.get(id)
        if (!l) {
          l = { g: 0, a: 0, s: 0, toi: 0, gp: 0, scoringSum: 0, baseSum: 0, flatGames: 0, thinGames: 0, log: [] }
          s.ledger.set(id, l)
        }
        l.g += st.goals
        l.a += st.assists
        l.s += st.shots
        l.toi += st.toi
        if (st.toi > 0) {
          l.gp++
          l.baseSum += base
          if (flat) l.flatGames++
          if (onThinTeam.has(id)) l.thinGames++
          l.scoringSum += resolve(pid).composites.scoring
          if (resolve(pid).position !== 'G') {
            const own = home.roster.includes(pid) ? home : away
            const opp = own === home ? away : home
            const lineIdx = own.lines.forwards.findIndex((ln) => ln.includes(pid))
            const line = lineIdx >= 0 ? own.lines.forwards[lineIdx]! : []
            const mates = line.filter((m) => m !== pid).map((m) => resolve(m).composites.scoring)
            const goalie = [...res.playerStats.keys()].find((k) => opp.roster.includes(k) && resolve(k).position === 'G')
            l.log.push([
              st.goals, st.shots, Math.round(st.toi), resolve(pid).composites.scoring, lineIdx,
              own.lines.powerPlayUnits.findIndex((u) => u.includes(pid)),
              goalie ? resolve(goalie).composites.goaltending : 0, +base.toFixed(1),
              mates.length ? +(mates.reduce((a, b) => a + b, 0) / mates.length).toFixed(1) : 0, opp.abbreviation,
            ])
          }
        }
        if (l.gp > 0 && l.g > l.gp + 5) {
          const f = s.flagged.get(id)
          if (f) { f.g = l.g; f.gp = l.gp } else s.flagged.set(id, { name: resolve(pid).name, g: l.g, gp: l.gp, first: `${l.g}G/${l.gp}GP` })
        }
      }
    }) as Tap

    const c = career as unknown as {
      archiveSeasonStats: () => void
      totals: Map<PlayerId, { goals: number; assists: number; shots: number; toi: number; ppToi?: number }>
      gp: Map<PlayerId, number>
      ppGoals: Map<PlayerId, number>
      teamOf: (id: PlayerId) => Team['id'] | undefined
    }
    const archive = c.archiveSeasonStats
    c.archiveSeasonStats = function (this: unknown) {
      const tap = seasonOf(career.year)
      const rows = [...c.totals.entries()].map(([pid, t]) => ({ pid, t, gp: c.gp.get(pid) ?? 0 }))
      // Ledger vs career: every game's goals and GP must land in the totals exactly once.
      let goalDiff = 0
      let gpDiff = 0
      let totalGoals = 0
      for (const r of rows) {
        const l = tap.ledger.get(r.pid as string)
        goalDiff += Math.abs(r.t.goals - (l?.g ?? 0))
        gpDiff += Math.abs(r.gp - (l?.gp ?? 0))
        totalGoals += r.t.goals
      }
      const teamGoals = new Map<string, number>()
      for (const r of rows) {
        const tid = c.teamOf(r.pid) as string | undefined
        if (tid) teamGoals.set(tid, (teamGoals.get(tid) ?? 0) + r.t.goals)
      }
      const top = rows.filter((r) => data.players.get(r.pid)?.position !== 'G').sort((a, b) => b.t.goals - a.t.goals).slice(0, 10).map((r) => {
        const p = data.players.get(r.pid)!
        const tid = c.teamOf(r.pid)
        const team = tid ? data.teams.get(tid) : undefined
        const l = tap.ledger.get(r.pid as string)
        return {
          name: p.name, pos: p.position, age: p.age, team: team?.abbreviation ?? 'FA',
          gp: r.gp, g: r.t.goals, a: r.t.assists, shots: r.t.shots,
          shPct: r.t.shots ? +(100 * r.t.goals / r.t.shots).toFixed(1) : 0,
          toiPg: r.gp ? +(r.t.toi / r.gp / 60).toFixed(1) : 0,
          ppToiPg: r.gp ? +((r.t.ppToi ?? 0) / r.gp / 60).toFixed(1) : 0,
          ppg: c.ppGoals.get(r.pid) ?? 0,
          scoring: p.composites.scoring, playmaking: p.composites.playmaking,
          effScoring: l && l.gp ? +(l.scoringSum / l.gp).toFixed(1) : 0,
          meanBase: l && l.gp ? +(l.baseSum / l.gp).toFixed(1) : 0,
          flatGames: l?.flatGames ?? 0,
          thinGames: l?.thinGames ?? 0,
          teamGoals: tid ? teamGoals.get(tid as string) ?? 0 : 0,
        }
      })
      const goalsByPlayer = rows.map((r) => r.t.goals)
      const fwdScoring = [...data.teams.values()].filter((t) => nhl.has(t.id as string))
        .flatMap((t) => t.lines.forwards.flat()).map((id) => data.players.get(id)?.composites.scoring ?? 0)
        .sort((a, b) => b - a)
      report.push({
        year: career.year,
        games: tap.games,
        goalsPerTeamGame: tap.games ? +(tap.goals / tap.games / 2).toFixed(3) : 0,
        shotsPerTeamGame: tap.games ? +(tap.shots / tap.games / 2).toFixed(2) : 0,
        leagueShPct: tap.shots ? +(100 * tap.goals / tap.shots).toFixed(2) : 0,
        dressedLevel: tap.games ? +(tap.levelSum / tap.games).toFixed(2) : 0,
        meanBase: tap.games ? +(tap.baseSum / tap.games).toFixed(2) : 0,
        flatGames: tap.flatGames,
        flatGoalsPerTeamGame: tap.flatGames ? +(tap.flatGoals / tap.flatGames / 2).toFixed(3) : 0,
        shiftedGoalsPerTeamGame: tap.shiftedGames ? +(tap.shiftedGoals / tap.shiftedGames / 2).toFixed(3) : 0,
        thinForwardLines: tap.thinForwardLines, thinPairs: tap.thinPairs, emptyLines: tap.emptyLines,
        ledgerGoalDiff: goalDiff, ledgerGpDiff: gpDiff, careerGoals: totalGoals, tapGoals: tap.goals,
        fifty: goalsByPlayer.filter((g) => g >= 50).length,
        forty: goalsByPlayer.filter((g) => g >= 40).length,
        topForwardScoring: fwdScoring.slice(0, 5),
        forwardScoring90: fwdScoring.filter((x) => x >= 90).length,
        forwardScoringMedian: fwdScoring[Math.floor(fwdScoring.length / 2)] ?? 0,
        flagged: [...tap.flagged.values()],
        top,
        meanNhlForwards: tap.teamGames ? +(tap.fwdSum / tap.teamGames).toFixed(2) : 0,
        meanAhlForwards: tap.teamGames ? +(tap.ahlFwdSum / tap.teamGames).toFixed(2) : 0,
        doubleShiftTeamGames: tap.doubleShiftTeamGames,
        doubleShift: Object.fromEntries(tap.doubleShift),
        // Game logs: the flagged men and the top scorer, plus every skater's goals-by-game
        // rate spread so a streak can be read against the season's other scorers.
        logs: Object.fromEntries(
          [...new Set([...tap.flagged.keys(), ...rows.filter((r) => data.players.get(r.pid)?.position !== 'G').sort((a, b) => b.t.goals - a.t.goals).slice(0, 30).map((r) => r.pid as string)])]
            .map((id) => [data.players.get(id as unknown as PlayerId)?.name ?? id, tap.ledger.get(id)?.log ?? []]),
        ),
      })
      writeFileSync(OUT, JSON.stringify({ seed: SEED, seasons: report }, null, 1))
      return archive.apply(this)
    }

    const trace = runAutopilot(career, { seasons: SEASONS, source: 'goal-leaders' })
    tapHolder.tap = null
    const issues = trace.issues.filter((i) => i.message.includes('implausible')).map((i) => `${i.season} d${i.day}: ${i.message}`)
    writeFileSync(OUT, JSON.stringify({ seed: SEED, seasons: report, implausible: issues, summary: trace.summary }, null, 1))
    expect(report.length).toBeGreaterThan(0)
  }, Number(process.env.AP_TIMEOUT_MS ?? 7_200_000))
})
