/**
 * LINE CHEMISTRY AUDIT — how the coach's forward lines read on the Tactics
 * screen (docs/WORK-QUEUE.md overnight item 3: "Poor chemistry: Nobody to
 * finish" on coach-built lines). Numbers in docs/ROLES.md "Coach-built lines".
 *
 * For several generated leagues and the real-roster mod (when present), every
 * NHL club's forward lines as (a) the season opens (generator / importer
 * lines) and (b) its head coach builds them (coachSetLineup, as the weekly AI
 * re-optimisation and the GM's "coach sets the lines" button do). Per line:
 * every negative chemistry reason, whether the line holds a man who can finish
 * (the sims' read: scoring in the top 37% of the league's dressed forwards,
 * a sniper / power forward five points lower), and whether the same 12
 * forwards held three finishers (so no top-9 line had to go without).
 *
 * The finisher rule is restated here (not imported) so the same file measures
 * the code before the fix too.
 *
 * Excluded from the normal suite. Run on demand:
 *   LC_RUN=1 [LC_SEEDS=6] [AP_MOD_DB=<database.json>] [LC_OUT=<file>] \
 *     npx vitest run src/engine/audit/lineChemAudit.harness.test.ts --no-file-parallelism
 *
 * Pure observation: reads the real Career and never changes a rule.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague, validateModDatabase, loadModDatabase } from '@data'
import type { LeagueData } from '@data'
import type { Lines, Player, PlayerId } from '@domain'
import * as arch from '@engine/league/archetypes'
import { coachSetLineup } from '@engine/league/lineup'
import { Rng } from '@engine/shared/rng'
import { Career } from '../career/career'

const SEEDS = Number(process.env.LC_SEEDS ?? 6)
const MOD_DB = process.env.AP_MOD_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

/* the finisher rule (archetypes.isFinisher / finishBarOf), restated */
const SHARE = 0.37
function barOf(fs: Player[]): number {
  const xs = fs.filter((p) => p.position === 'C' || p.position === 'W').map((p) => p.composites.scoring).sort((a, b) => a - b)
  return xs[Math.min(xs.length - 1, Math.floor((1 - SHARE) * xs.length))]!
}
const finisher = (p: Player, bar: number): boolean => {
  const r = arch.lineRoleOf(p)
  return p.composites.scoring >= bar - (r === 'sniper' || r === 'powerForward' ? 5 : 0)
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const synergy = (ps: Player[], bar: number) => (arch.lineSynergy as any)(ps, { finishBar: bar }) as ReturnType<typeof arch.lineSynergy>

interface Tally {
  clubs: number
  lines: number[]
  reasons: Map<string, number[]>
  poor: number[]
  noScorerWithFinisher: number
  noScorer9: number
  top9NoFinisher: number
  top9NoFinisherFixable: number
  thinClubs: number
  l4Checkers: number
}
const newTally = (): Tally => ({ clubs: 0, lines: [0, 0, 0, 0], reasons: new Map(), poor: [0, 0, 0, 0], noScorerWithFinisher: 0, noScorer9: 0, top9NoFinisher: 0, top9NoFinisherFixable: 0, thinClubs: 0, l4Checkers: 0 })

function tallyLines(t: Tally, lines: Lines, players: Map<PlayerId, Player>, bar: number): void {
  t.clubs++
  const fwd = lines.forwards.map((l) => l.map((id) => players.get(id)).filter((p): p is Player => !!p))
  const finishers = fwd.flat().filter((p) => finisher(p, bar)).length
  if (finishers < 3) t.thinClubs++
  fwd.forEach((ps, i) => {
    if (ps.length !== 3) return
    t.lines[i]!++
    const syn = synergy(ps, bar)
    if (syn.score < 50) t.poor[i]!++
    for (const r of syn.reasons) {
      if (r.delta >= 0) continue
      const arr = t.reasons.get(r.key) ?? [0, 0, 0, 0]
      arr[i]!++
      t.reasons.set(r.key, arr)
    }
    const noScorer = syn.reasons.some((r) => r.key === 'noScorer')
    const hasFinisher = ps.some((p) => finisher(p, bar))
    if (i === 3) t.l4Checkers += ps.filter((p) => ['grinder', 'enforcer', 'twoWayForward'].includes(arch.lineRoleOf(p))).length
    if (i < 3) {
      if (noScorer) t.noScorer9++
      if (noScorer && hasFinisher) t.noScorerWithFinisher++
      if (!hasFinisher) {
        t.top9NoFinisher++
        if (finishers >= 3) t.top9NoFinisherFixable++
      }
    }
  })
}

const pct = (a: number, b: number): string => (b === 0 ? '-' : `${Math.round((a / b) * 1000) / 10}%`)
const byLine = (arr: number[], t: Tally): string => `| ${pct(arr[0]!, t.lines[0]!)} | ${pct(arr[1]!, t.lines[1]!)} | ${pct(arr[2]!, t.lines[2]!)} | ${pct(arr[3]!, t.lines[3]!)} |`

function report(label: string, t: Tally): string[] {
  const top9 = t.lines[0]! + t.lines[1]! + t.lines[2]!
  const out = [`### ${label} (${t.clubs} clubs)`, '', '| | L1 | L2 | L3 | L4 |', '|---|---|---|---|---|']
  out.push(`| poor chemistry (<50) ${byLine(t.poor, t)}`)
  const rs = [...t.reasons.entries()].sort((a, b) => b[1].reduce((x, y) => x + y) - a[1].reduce((x, y) => x + y))
  for (const [k, arr] of rs) out.push(`| ${k} ${byLine(arr, t)}`)
  out.push('')
  out.push(`- top-9 lines reading 'Nobody to finish': ${pct(t.noScorer9, top9)}; of those, a finisher on the line: ${t.noScorer9 === 0 ? '-' : pct(t.noScorerWithFinisher, t.noScorer9)}`)
  out.push(`- top-9 lines with no finisher: ${pct(t.top9NoFinisher, top9)}; with 3+ finishers in the same 12 (avoidable): ${pct(t.top9NoFinisherFixable, top9)}`)
  out.push(`- clubs whose 12 hold <3 finishers: ${t.thinClubs}/${t.clubs}; checkers per 4th line: ${(t.l4Checkers / Math.max(1, t.lines[3]!)).toFixed(2)}`)
  out.push('')
  return out
}

function leagues(): Array<{ label: string; data: LeagueData; seed: number }> {
  const out: Array<{ label: string; data: LeagueData; seed: number }> = []
  for (let s = 0; s < SEEDS; s++) out.push({ label: 'generated', data: generateLeague({ seed: 1000 + s * 77 }), seed: 1000 + s * 77 })
  if (existsSync(MOD_DB)) {
    const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
    out.push({ label: 'real-roster mod', data: loadModDatabase(db, { seed: 2029 }), seed: 2029 })
  }
  return out
}

describe.skipIf(!process.env.LC_RUN)('line chemistry audit', () => {
  it('measures coach-built forward lines', () => {
    const tallies = new Map<string, Tally>()
    const get = (k: string): Tally => { let t = tallies.get(k); if (!t) { t = newTally(); tallies.set(k, t) } return t }
    const bars: string[] = []
    for (const { label, data, seed } of leagues()) {
      const career = new Career(data, seed, data.league.teams[0]!)
      const fwds: Player[] = []
      for (const tid of data.league.teams) for (const l of data.teams.get(tid)!.lines.forwards) for (const id of l) fwds.push(data.players.get(id)!)
      const bar = barOf(fwds)
      bars.push(`${label} ${seed}: bar ${bar}`)
      for (const teamId of data.league.teams) {
        const team = data.teams.get(teamId)!
        tallyLines(get(`${label} / opening lines`), team.lines, data.players, bar)
        const coach = career.getTeamStaff(teamId as string).headCoach
        const roster = team.roster.map((id) => data.players.get(id)!).filter(Boolean)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const res = (coachSetLineup as any)({ roster, coach, rng: new Rng(seed), finishBar: bar, system: team.coachSystem ?? null }) as ReturnType<typeof coachSetLineup>
        tallyLines(get(`${label} / coach lines`), res.lines, data.players, bar)
      }
    }
    const lines: string[] = [bars.join('; '), '']
    for (const [k, t] of tallies) lines.push(...report(k, t))
    console.log(lines.join('\n'))
    if (process.env.LC_OUT) writeFileSync(process.env.LC_OUT, lines.join('\n'))
    expect(tallies.size).toBeGreaterThan(0)
  }, 600_000)

  // LC_SEASON=1: one regular season per league through the real Career (both
  // sims read the lines: the user's games on the watched engine's path are
  // quick-simmed here like every other), league goals per game and the user
  // club's finish, to check the coach's lines move no calibration band.
  it.skipIf(!process.env.LC_SEASON)('plays a season: goals per game', () => {
    const rows: string[] = []
    for (const { label, data, seed } of leagues().slice(-Number(process.env.LC_SEASON_N ?? 3))) {
      const career = new Career(data, seed, data.league.teams[0]!)
      // Line chemistry of the user's club (lines left to his coach) vs the AI clubs, sampled weekly.
      let userSyn = 0
      let aiSyn = 0
      let samples = 0
      let day = 0
      while (career.advanceDay()) {
        if (++day % 7 !== 0) continue
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const bar = (career as any).leagueFinishBar?.() ?? 61
        let ai = 0
        let n = 0
        for (const tid of data.league.teams) {
          const t = data.teams.get(tid)!
          const m = t.lines.forwards.slice(0, 3).reduce((s, l) => s + synergy(l.map((id) => data.players.get(id)!).filter(Boolean), bar).score, 0) / 3
          if (tid === data.league.teams[0]) userSyn += m
          else { ai += m; n++ }
        }
        aiSyn += ai / n
        samples++
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const st = [...((career as any).standings as Map<string, { goalsFor: number; gamesPlayed: number; points: number; teamId: string }>).values()]
      const gf = st.reduce((s, x) => s + x.goalsFor, 0)
      const gp = st.reduce((s, x) => s + x.gamesPlayed, 0)
      const user = st.find((x) => x.teamId === (data.league.teams[0] as string))!
      rows.push(`${label} ${seed}: goals/game (both teams) ${(2 * gf / gp).toFixed(3)} over ${gp / 2} games; user club ${user.points} pts; top-9 chemistry user ${(userSyn / samples).toFixed(1)} vs AI ${(aiSyn / samples).toFixed(1)}`)
    }
    console.log(rows.join('\n'))
    if (process.env.LC_OUT) writeFileSync(process.env.LC_OUT + '.season.txt', rows.join('\n'))
  }, 3_600_000)

  // LC_SNAP=<isolated user-data dir>: a save for the Tactics screenshot
  // (scripts/dev/lines-snap.mjs), real-roster league when present.
  it.skipIf(!process.env.LC_SNAP)('writes a save for the Tactics screenshot', () => {
    const dir = process.env.LC_SNAP!
    const { data, seed } = leagues().slice(-1)[0]!
    const career = new Career(data, seed, data.league.teams[Number(process.env.LC_SNAP_TEAM ?? 0)]!)
    for (let d = 0; d < 3; d++) career.advanceDay()
    mkdirSync(join(dir, 'saves'), { recursive: true })
    writeFileSync(join(dir, 'saves', 'lines-snap.json'), JSON.stringify(career.exportSnapshot('lines-snap', new Date(0).toISOString())))
  }, 600_000)
})
