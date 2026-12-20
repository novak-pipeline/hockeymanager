/**
 * ROLE LAB — the measurement rig behind docs/ROLES.md: what a GM-set role or
 * duty does to a player's numbers and to a team's results, in both sims.
 *
 * Mirror matchups from leverLab (two byte-identical clubs), with a resolver
 * that composes line synergy and the role layer exactly as career.ts
 * storyResolve does (chemistry is left at 1: the lab has no locker room).
 * Arms change roles/duties on team A only; B is the control.
 */
import type { Duty, Player, PlayerId, SkaterRole, Team } from '@domain'
import type { GameOutcome } from '@engine/shared/outcome'
import { quickSimGame } from '@engine/quick/quickSim'
import { agentSimGame } from '@engine/agent/agentSim'
import { lineSynergy, pairSynergy, UNIT_MULT_RANGE } from '@engine/league/archetypes'
import { applyRoleLayer, fitMultiplier, roleFit, rolesFor } from '@engine/league/roles'
import { gdToSeasonPoints, mirrorRink, type Rink } from './leverLab'

export type LabEngine = 'quick' | 'agent'

/** Resolver with line synergy + the role layer (career.ts storyResolve without chemistry). */
export function roleResolver(rink: Rink, teams: Team[]): (id: PlayerId) => Player {
  const unitMult = new Map<string, number>()
  const clamp = (v: number): number => Math.max(UNIT_MULT_RANGE.lo, Math.min(UNIT_MULT_RANGE.hi, v))
  for (const t of teams) {
    for (const line of t.lines.forwards) {
      const ps = line.map((id) => rink.players.get(id)!).filter(Boolean)
      const m = clamp(lineSynergy(ps).multiplier)
      for (const id of line) unitMult.set(id as string, m)
    }
    for (const pair of t.lines.defensePairs) {
      const ps = pair.map((id) => rink.players.get(id)!).filter(Boolean)
      const m = clamp(pairSynergy(ps).multiplier)
      for (const id of pair) unitMult.set(id as string, m)
    }
  }
  return (id: PlayerId): Player => {
    const raw = rink.players.get(id)
    if (!raw) throw new Error(`roleLab: unknown ${id}`)
    return applyRoleLayer(raw, raw, unitMult.get(id as string) ?? 1)
  }
}

export interface PlayerLine { gp: number; shots: number; goals: number; assists: number; hits: number; pim: number; blocks: number; toi: number }
const emptyLine = (): PlayerLine => ({ gp: 0, shots: 0, goals: 0, assists: 0, hits: 0, pim: 0, blocks: 0, toi: 0 })

export interface ArmResult {
  games: number
  gd: number[]
  aGoals: number; bGoals: number
  aShots: number; bShots: number
  aHits: number; bHits: number
  aPim: number; bPim: number
  /** Penalty calls, both clubs. */
  penalties: number
  /** Per-player lines for both clubs (A ids end _A, B ids _B). */
  players: Map<string, PlayerLine>
}

function accumulate(r: ArmResult, rink: Rink, out: GameOutcome, aIsHome: boolean): void {
  const aG = aIsHome ? out.homeGoals : out.awayGoals
  const bG = aIsHome ? out.awayGoals : out.homeGoals
  r.games++
  r.gd.push(aG - bG)
  r.aGoals += aG
  r.bGoals += bG
  for (const e of out.stream) if (e.type === 'penalty') r.penalties++
  for (const [pid, s] of out.playerStats) {
    const k = pid as string
    const a = rink.aRoster.has(k)
    if (!a && !rink.bRoster.has(k)) continue
    if (a) { r.aShots += s.shots; r.aHits += s.hits; r.aPim += s.penaltyMinutes } else { r.bShots += s.shots; r.bHits += s.hits; r.bPim += s.penaltyMinutes }
    const l = r.players.get(k) ?? emptyLine()
    if ((s.toi ?? 0) > 0) l.gp++
    l.shots += s.shots; l.goals += s.goals; l.assists += s.assists; l.hits += s.hits; l.pim += s.penaltyMinutes
    l.blocks += s.blockedShots ?? 0; l.toi += s.toi ?? 0
    r.players.set(k, l)
  }
}

/** Sim a mirror series with A's roles as `arm` set them; home ice alternates. */
export function runArm(rink: Rink, engine: LabEngine, games: number, seedBase: number): ArmResult {
  const r: ArmResult = { games: 0, gd: [], aGoals: 0, bGoals: 0, aShots: 0, bShots: 0, aHits: 0, bHits: 0, aPim: 0, bPim: 0, penalties: 0, players: new Map() }
  const resolve = roleResolver(rink, [rink.a, rink.b])
  for (let i = 0; i < games; i++) {
    const aIsHome = i % 2 === 0
    const home = aIsHome ? rink.a : rink.b
    const away = aIsHome ? rink.b : rink.a
    const out = engine === 'quick'
      ? quickSimGame(home, away, resolve, { seed: seedBase + i })
      : agentSimGame(home, away, resolve, { seed: seedBase + i })
    accumulate(r, rink, out, aIsHome)
  }
  return r
}

export interface ArmStat { games: number; gdPerGame: number; se: number; seasonPoints: number; ci95: [number, number]; shotsDelta: number; hitsDelta: number; pimDelta: number; goalsPerTeamGame: number; shotsPerTeamGame: number; hitsPerTeamGame: number; pimPerTeamGame: number; penaltiesPerTeamGame: number }

export function armStat(r: ArmResult): ArmStat {
  const n = Math.max(1, r.games)
  const mean = r.gd.reduce((s, x) => s + x, 0) / n
  const v = n > 1 ? r.gd.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) : 0
  const se = Math.sqrt(v / n)
  const pts = gdToSeasonPoints(mean)
  const r1 = (x: number): number => Math.round(x * 100) / 100
  return {
    games: r.games, gdPerGame: r1(mean), se: r1(se), seasonPoints: r1(pts),
    ci95: [r1(gdToSeasonPoints(mean - 1.96 * se)), r1(gdToSeasonPoints(mean + 1.96 * se))],
    shotsDelta: r1((r.aShots - r.bShots) / n), hitsDelta: r1((r.aHits - r.bHits) / n), pimDelta: r1((r.aPim - r.bPim) / n),
    goalsPerTeamGame: r1((r.aGoals + r.bGoals) / (2 * n)), shotsPerTeamGame: r1((r.aShots + r.bShots) / (2 * n)),
    hitsPerTeamGame: r1((r.aHits + r.bHits) / (2 * n)), pimPerTeamGame: r1((r.aPim + r.bPim) / (2 * n)), penaltiesPerTeamGame: r1(r.penalties / (2 * n)),
  }
}

/* ─────────────────────────── arms ─────────────────────────── */

export function setRole(rink: Rink, id: PlayerId | string, role: SkaterRole | undefined, duty?: Duty): void {
  const p = rink.players.get(id as PlayerId)!
  if (role === undefined) delete p.lineRole
  else p.lineRole = role
  if (duty === undefined || duty === 'support') delete p.duty
  else p.duty = duty
}

/** Value of a unit's role assignment: mean over its men of synergy × fit. */
function unitValue(ps: Player[], kind: 'F' | 'D'): number {
  const syn = kind === 'F' ? lineSynergy(ps).multiplier : pairSynergy(ps).multiplier
  const m = Math.max(UNIT_MULT_RANGE.lo, Math.min(UNIT_MULT_RANGE.hi, syn))
  return ps.reduce((s, p) => s + m * fitMultiplier(p), 0) / ps.length
}

/**
 * Brute-force every role assignment for one unit (roles of 3+ stars only, as a
 * GM would pick from the picker) and keep the best (`sign` 1) or worst (−1).
 */
export function optimiseUnit(rink: Rink, ids: PlayerId[], kind: 'F' | 'D', sign: 1 | -1, minStars = 3): void {
  const ps = ids.map((id) => rink.players.get(id)!)
  const opts = ps.map((p) => {
    delete p.lineRole
    return rolesFor(p).filter((r) => roleFit(p, r).stars >= minStars)
  })
  let best = -Infinity
  let pick: SkaterRole[] = []
  const cur: SkaterRole[] = []
  const rec = (i: number): void => {
    if (i === ps.length) {
      const v = sign * unitValue(ps, kind)
      if (v > best + 1e-12) { best = v; pick = cur.slice() }
      return
    }
    for (const r of opts[i]!) { ps[i]!.lineRole = r; cur.push(r); rec(i + 1); cur.pop() }
    delete ps[i]!.lineRole
  }
  rec(0)
  ps.forEach((p, i) => { p.lineRole = pick[i]! })
}

export function freshRink(seed: number, teamIndex: number): Rink {
  return mirrorRink(seed, teamIndex)
}
