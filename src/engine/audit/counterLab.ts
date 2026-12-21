/**
 * COUNTER LAB — the measurement rig behind docs/COUNTERS.md: does one coach's
 * system beat ANOTHER system, beyond what the systems are worth against a
 * fixed opponent? (The lever audit priced each system against one control;
 * it never asked whether the trap beats the rush team and loses to the cycle.)
 *
 * Mirror matchups from leverLab: two byte-identical clubs, A runs system X,
 * B runs system Y, home ice alternates, so the goal difference is the X-vs-Y
 * matchup and nothing else. An optional talent gap takes `gap` points off
 * every raw attribute of B's players (composites recomputed), about half a
 * star at gap 6, so we can ask whether the right system lets a weaker team
 * close part of that gap.
 *
 * Reading the matrix: v(X,Y) is X's edge over Y in standings points / 82.
 * If every cell were s(X) − s(Y) for some per-system strength s, there would be
 * no counters at all, just better and worse systems. The COUNTER part of a
 * cell is what is left: v(X,Y) − (s(X) − s(Y)), with s the row means. That
 * residual is the rock-paper-scissors the owner asked about.
 */
import type { Player, PlayerId, Team } from '@domain'
import type { GameOutcome } from '@engine/shared/outcome'
import { quickSimGame } from '@engine/quick/quickSim'
import { agentSimGame } from '@engine/agent/agentSim'
import { profileToTactics, SYSTEM_META, type CoachProfile, type CoachSystemId } from '@engine/league/coachProfile'
import { computeComposites, overall } from '@engine/ratings/composites'
import { applySystemFit, SYSTEM_SKILLS } from '@engine/league/systemFit'
import { gdToSeasonPoints, mirrorRink, type Rink } from './leverLab'

export type CounterEngine = 'quick' | 'agent'

export const SYSTEMS: readonly CoachSystemId[] = ['lowEventTrap', 'aggressiveForecheck', 'speedTransition', 'cyclePossession', 'structuredTwoWay', 'runAndGun', 'defensiveShell']

type Axes = Omit<CoachProfile, 'system' | 'philosophy' | 'meta'>
const AX = (aggression: number, tempo: number, offence: number, structure: number, forecheckDepth: number, riskTolerance: number): Axes => ({
  aggression, tempo, offence, structure, forecheckDepth, riskTolerance, ppCompetence: 0.5, pkCompetence: 0.5, tacticsKnowledge: 0.5,
})

/** A textbook coach of each system (axes that deriveSystem reads back as that system). */
export const CANON_AXES: Record<CoachSystemId, Axes> = {
  lowEventTrap: AX(0.45, 0.25, 0.3, 0.75, 0.3, 0.3),
  aggressiveForecheck: AX(0.8, 0.55, 0.55, 0.5, 0.8, 0.5),
  speedTransition: AX(0.5, 0.75, 0.6, 0.45, 0.5, 0.65),
  cyclePossession: AX(0.5, 0.45, 0.65, 0.65, 0.5, 0.45),
  structuredTwoWay: AX(0.5, 0.5, 0.5, 0.5, 0.5, 0.5),
  runAndGun: AX(0.6, 0.75, 0.8, 0.35, 0.6, 0.75),
  defensiveShell: AX(0.4, 0.45, 0.3, 0.75, 0.25, 0.3),
}

export function canonProfile(system: CoachSystemId): CoachProfile {
  return { system, philosophy: '', meta: SYSTEM_META[system], ...CANON_AXES[system] }
}

/** Give a lab club a textbook coach of `system`: the tactics he would write for this roster, and the system the agent engine runs. Coach fit is cleared on purpose (both clubs neutral) so only the matchup is measured. */
export function applySystem(rink: Rink, side: 'a' | 'b', system: CoachSystemId): void {
  const team: Team = rink[side]
  const roster = team.roster.map((id) => rink.players.get(id)!).filter(Boolean)
  team.tactics = profileToTactics(canonProfile(system), roster, team.tactics)
  team.coachSystem = system
  delete team.coachFit
}

const UNTOUCHED = new Set(['height', 'aggression'])

/** Weaken one side by `gap` points on every raw attribute (height and temper untouched), composites recomputed. ~6 points is half a star. */
export function weakenSide(rink: Rink, side: 'a' | 'b', gap: number): void {
  if (gap <= 0) return
  const ids = side === 'a' ? rink.aRoster : rink.bRoster
  for (const id of ids) {
    const p = rink.players.get(id as PlayerId)
    if (!p) continue
    const r = p.ratings as unknown as Record<string, Record<string, number> | undefined>
    for (const group of Object.keys(r)) {
      const g = r[group]
      if (!g) continue
      for (const k of Object.keys(g)) if (!UNTOUCHED.has(k)) g[k] = Math.max(1, g[k]! - gap)
    }
    p.composites = computeComposites(p.ratings, p.role, p.position)
    if (p.baseOverall !== undefined) p.baseOverall = Math.max(1, p.baseOverall - gap)
  }
}

export interface PairResult {
  games: number
  gd: number[]
  aGoals: number
  bGoals: number
  aShots: number
  bShots: number
  aXg: number
  bXg: number
  aWins: number
  /** Rush shots for / against (agent engine origin tags, quick-sim origin when present). */
  aRush: number
  bRush: number
  aTakeaways: number
  bTakeaways: number
}

function accumulate(r: PairResult, rink: Rink, out: GameOutcome, aIsHome: boolean): void {
  const aG = aIsHome ? out.homeGoals : out.awayGoals
  const bG = aIsHome ? out.awayGoals : out.homeGoals
  r.games++
  r.gd.push(aG - bG)
  r.aGoals += aG
  r.bGoals += bG
  if (aG > bG) r.aWins++
  for (const [pid, s] of out.playerStats) {
    const k = pid as string
    if (rink.aRoster.has(k)) { r.aShots += s.shots; r.aXg += s.xg ?? 0 } else if (rink.bRoster.has(k)) { r.bShots += s.shots; r.bXg += s.xg ?? 0 }
  }
  for (const e of out.stream) {
    if (e.type === 'shot' && e.origin === 'rush') {
      if (rink.aRoster.has(e.shooter as string)) r.aRush++
      else if (rink.bRoster.has(e.shooter as string)) r.bRush++
    } else if (e.type === 'takeaway') {
      if (rink.aRoster.has(e.by as string)) r.aTakeaways++
      else if (rink.bRoster.has(e.by as string)) r.bTakeaways++
    }
  }
}

/** X (A) against Y (B) for `games` games, home ice alternating, fixed seeds. */
export function runPair(engine: CounterEngine, x: CoachSystemId, y: CoachSystemId, games: number, opts: { seed?: number; teamIndex?: number; gap?: number; seedBase?: number } = {}): PairResult {
  const rink = mirrorRink(opts.seed ?? 99, opts.teamIndex ?? 0)
  weakenSide(rink, 'b', opts.gap ?? 0)
  applySystem(rink, 'a', x)
  applySystem(rink, 'b', y)
  const r: PairResult = { games: 0, gd: [], aGoals: 0, bGoals: 0, aShots: 0, bShots: 0, aXg: 0, bXg: 0, aWins: 0, aRush: 0, bRush: 0, aTakeaways: 0, bTakeaways: 0 }
  const seedBase = opts.seedBase ?? 700_000
  for (let i = 0; i < games; i++) {
    const aIsHome = i % 2 === 0
    const home = aIsHome ? rink.a : rink.b
    const away = aIsHome ? rink.b : rink.a
    const out = engine === 'quick'
      ? quickSimGame(home, away, rink.resolve, { seed: seedBase + i })
      : agentSimGame(home, away, rink.resolve, { seed: seedBase + i })
    accumulate(r, rink, out, aIsHome)
  }
  return r
}

export interface PairStat {
  games: number
  points: number
  ci: [number, number]
  se: number
  aWinPct: number
  shotsDelta: number
  xgDelta: number
  rushDelta: number
  takeawayDelta: number
  goalsPerTeamGame: number
  shotsPerTeamGame: number
}

export function pairStat(r: PairResult): PairStat {
  const n = Math.max(1, r.games)
  const mean = r.gd.reduce((s, x) => s + x, 0) / n
  const v = n > 1 ? r.gd.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) : 0
  const se = Math.sqrt(v / n)
  const r1 = (x: number): number => Math.round(x * 10) / 10
  const r2 = (x: number): number => Math.round(x * 100) / 100
  return {
    games: r.games,
    points: r1(gdToSeasonPoints(mean)),
    ci: [r1(gdToSeasonPoints(mean - 1.96 * se)), r1(gdToSeasonPoints(mean + 1.96 * se))],
    se: r2(gdToSeasonPoints(se)),
    aWinPct: r2(r.aWins / n),
    shotsDelta: r2((r.aShots - r.bShots) / n),
    xgDelta: r2((r.aXg - r.bXg) / n),
    rushDelta: r2((r.aRush - r.bRush) / n),
    takeawayDelta: r2((r.aTakeaways - r.bTakeaways) / n),
    goalsPerTeamGame: r2((r.aGoals + r.bGoals) / (2 * n)),
    shotsPerTeamGame: r2((r.aShots + r.bShots) / (2 * n)),
  }
}

/**
 * Split an antisymmetric matrix of edges into per-system strength and the
 * counter residual. `m[i][j]` = edge of system i over system j (points), with
 * m[j][i] = −m[i][j] filled in by the caller. Strength s_i = mean over j of
 * m[i][j] (diagonal 0 included); residual r_ij = m[i][j] − (s_i − s_j).
 */
export function decompose(m: number[][]): { strength: number[]; residual: number[][]; residualRms: number; cellRms: number } {
  const n = m.length
  const strength = m.map((row) => row.reduce((s, x) => s + x, 0) / n)
  const residual = m.map((row, i) => row.map((x, j) => (i === j ? 0 : x - (strength[i]! - strength[j]!))))
  let rs = 0
  let cs = 0
  let k = 0
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { rs += residual[i]![j]! ** 2; cs += m[i]![j]! ** 2; k++ }
  return { strength, residual, residualRms: Math.sqrt(rs / Math.max(1, k)), cellRms: Math.sqrt(cs / Math.max(1, k)) }
}

/** Player lookup on a lab rink (tests). */
export function labPlayer(rink: Rink, id: PlayerId): Player {
  return rink.players.get(id)!
}

/* ───────────────────────── individual system fit (step 3) ───────────────────────── */

/** A skater's two-way value as the quick sim reads it (offence: scoring/playmaking; defence: D-zone/takeaway). */
export function slotValue(p: Player): number {
  const c = p.composites
  return ((c.scoring * 0.6 + c.playmaking * 0.4) + (c.defensiveZone * 0.6 + c.takeaway * 0.4)) / 2
}

/**
 * A specialist built from `base`: the skills `system` rewards raised by `boost`,
 * everything else lowered until his displayed rating lands on `targetOverall`.
 * Same man, same age and role; only the shape of his skills changes.
 */
export function makeSpecialist(base: Player, system: CoachSystemId, targetOverall: number, boost = 14): Player {
  const set = SYSTEM_SKILLS[system][base.position === 'D' ? 'D' : 'F']
  const keys = new Set(set.skills.map(([a]) => `${a.g}.${a.k}`))
  const build = (drop: number): Player => {
    const p = structuredClone(base)
    const r = p.ratings as unknown as Record<string, Record<string, number>>
    for (const g of ['technical', 'physical', 'mental', 'defensive']) {
      const grp = r[g]
      if (!grp) continue
      for (const k of Object.keys(grp)) {
        if (UNTOUCHED.has(k)) continue
        grp[k] = Math.max(1, Math.min(99, keys.has(`${g}.${k}`) ? grp[k]! + boost : grp[k]! - drop))
      }
    }
    p.composites = computeComposites(p.ratings, p.role, p.position)
    delete p.baseOverall
    return p
  }
  let lo = -10
  let hi = 30
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (overall(build(mid).composites, base.position) > targetOverall) lo = mid
    else hi = mid
  }
  return build(hi)
}

/** A plain generalist from `base`: every skill shifted evenly to land on `targetOverall`. */
export function makeGeneralist(base: Player, targetOverall: number): Player {
  const build = (shift: number): Player => {
    const p = structuredClone(base)
    const r = p.ratings as unknown as Record<string, Record<string, number>>
    for (const g of ['technical', 'physical', 'mental', 'defensive']) {
      const grp = r[g]
      if (!grp) continue
      for (const k of Object.keys(grp)) if (!UNTOUCHED.has(k)) grp[k] = Math.max(1, Math.min(99, grp[k]! + shift))
    }
    p.composites = computeComposites(p.ratings, p.role, p.position)
    delete p.baseOverall
    return p
  }
  let lo = -30
  let hi = 30
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (overall(build(mid).composites, base.position) < targetOverall) lo = mid
    else hi = mid
  }
  return build(hi)
}

export interface FitArm {
  /** Side A's goal difference per game, and its standard error. */
  gd: number
  se: number
  /** The slot player's points per game. */
  ppg: number
  games: number
  gds: number[]
}

/**
 * Side A (system `aSystem`, with system fit applied to its players) against side B
 * (structured two-way, fit applied too) with `slot` (A's second-line left wing)
 * filled by `player`. Fixed seeds, so two arms with the same seeds are paired.
 */
export function runFitArm(player: Player, aSystem: CoachSystemId, games: number, opts: { seed?: number; teamIndex?: number; seedBase?: number } = {}): FitArm {
  const rink = mirrorRink(opts.seed ?? 99, opts.teamIndex ?? 0)
  applySystem(rink, 'a', aSystem)
  applySystem(rink, 'b', 'structuredTwoWay')
  const slotId = rink.a.lines.forwards[1]![0]!
  rink.players.set(slotId, { ...player, id: slotId })
  const sysOf = (id: PlayerId): CoachSystemId => (rink.aRoster.has(id as string) ? aSystem : 'structuredTwoWay')
  const cache = new Map<string, Player>()
  const resolve = (id: PlayerId): Player => {
    let p = cache.get(id as string)
    if (!p) {
      const raw = rink.resolve(id)
      p = applySystemFit(raw, raw, sysOf(id))
      cache.set(id as string, p)
    }
    return p
  }
  const gds: number[] = []
  let pts = 0
  const seedBase = opts.seedBase ?? 900_000
  for (let i = 0; i < games; i++) {
    const aIsHome = i % 2 === 0
    const out = quickSimGame(aIsHome ? rink.a : rink.b, aIsHome ? rink.b : rink.a, resolve, { seed: seedBase + i })
    const aG = aIsHome ? out.homeGoals : out.awayGoals
    const bG = aIsHome ? out.awayGoals : out.homeGoals
    gds.push(aG - bG)
    const s = out.playerStats.get(slotId)
    if (s) pts += s.goals + s.assists
  }
  const m = gds.reduce((a, b) => a + b, 0) / games
  const sd = Math.sqrt(gds.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, games - 1))
  return { gd: m, se: sd / Math.sqrt(games), ppg: pts / games, games, gds }
}

/** Paired difference of two arms run on the same seeds: mean and standard error. */
export function pairedDiff(x: FitArm, y: FitArm): { diff: number; se: number } {
  const d = x.gds.map((v, i) => v - y.gds[i]!)
  const m = d.reduce((a, b) => a + b, 0) / d.length
  const sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, d.length - 1))
  return { diff: m, se: sd / Math.sqrt(d.length) }
}
