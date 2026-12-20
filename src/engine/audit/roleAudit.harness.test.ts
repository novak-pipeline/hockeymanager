/**
 * ROLE AUDIT harness (docs/ROLES.md): measures what GM-set roles and duties do,
 * in the quick sim and the agent engine. Skipped in `npm test` unless ROLE_AUDIT=1 (minutes).
 *
 *   ROLE_AUDIT=1 npx vitest run src/engine/audit/roleAudit.harness.test.ts --no-file-parallelism
 *
 * ROLE_GAMES (quick, per arm per roster, default 1200), ROLE_AGENT_GAMES
 * (default 0 = skip the agent engine), ROLE_ROSTERS (default 3), ROLE_ONLY
 * (comma list of arm names). Prints one JSON block per section.
 */
import { appendFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Player, PlayerId, SkaterRole } from '@domain'
import { naturalRole, roleFit, rolesFor } from '@engine/league/roles'
import { SYNERGY_RANGE, UNIT_MULT_RANGE } from '@engine/league/archetypes'
import { armStat, freshRink, optimiseUnit, runArm, setRole, type LabEngine } from './roleLab'
import type { Rink } from './leverLab'

const ON = process.env.ROLE_AUDIT === '1'
const GAMES = Number(process.env.ROLE_GAMES ?? 1200)
const AGENT_GAMES = Number(process.env.ROLE_AGENT_GAMES ?? 0)
const ROSTERS = Number(process.env.ROLE_ROSTERS ?? 3)
const ONLY = (process.env.ROLE_ONLY ?? '').split(',').filter(Boolean)
// ROLE_SYN_SPAN=0.1: try a wider synergy band (lo = 1 - span/2), unit clamp to match.
if (process.env.ROLE_SYN_SPAN) {
  const span = Number(process.env.ROLE_SYN_SPAN)
  SYNERGY_RANGE.lo = 1 - span / 2
  SYNERGY_RANGE.span = span
  UNIT_MULT_RANGE.lo = 1 - span / 2
  UNIT_MULT_RANGE.hi = 1 + span / 2
}
/** ROLE_OUT=<file>: also append each section's JSON there (vitest may swallow console output). */
const report = (title: string, body: unknown): void => {
  const text = `${title}\n${JSON.stringify(body, null, 1)}\n`
  console.log(text)
  if (process.env.ROLE_OUT) appendFileSync(process.env.ROLE_OUT, text)
}

const fwdLines = (rink: Rink, side: 'a' | 'b'): PlayerId[][] => rink[side].lines.forwards.map((l) => [...l])
const dPairs = (rink: Rink, side: 'a' | 'b'): PlayerId[][] => rink[side].lines.defensePairs.map((l) => [...l])
const P = (rink: Rink, id: PlayerId): Player => rink.players.get(id)!

type Arm = { name: string; setup: (rink: Rink) => void }

const forAllSkaters = (rink: Rink, side: 'a' | 'b', fn: (id: PlayerId, p: Player) => void): void => {
  for (const l of [...fwdLines(rink, side), ...dPairs(rink, side)]) for (const id of l) fn(id, P(rink, id))
}

const TEAM_ARMS: Arm[] = [
  { name: 'control (no roles)', setup: () => {} },
  { name: 'top line all snipers', setup: (r) => { for (const id of fwdLines(r, 'a')[0]!) setRole(r, id, 'sniper') } },
  { name: 'top line all snipers vs best-built top line', setup: (r) => {
    for (const id of fwdLines(r, 'a')[0]!) setRole(r, id, 'sniper')
    optimiseUnit(r, fwdLines(r, 'b')[0]!, 'F', 1)
  } },
  { name: 'all forwards enforcers', setup: (r) => { for (const l of fwdLines(r, 'a')) for (const id of l) setRole(r, id, 'enforcer') } },
  { name: 'all forwards snipers', setup: (r) => { for (const l of fwdLines(r, 'a')) for (const id of l) setRole(r, id, 'sniper') } },
  { name: 'best-built (roles 3+ stars) vs natural', setup: (r) => {
    for (const l of fwdLines(r, 'a')) optimiseUnit(r, l, 'F', 1)
    for (const l of dPairs(r, 'a')) optimiseUnit(r, l, 'D', 1)
  } },
  { name: 'best-built (any fit, even 1 star) vs natural', setup: (r) => {
    for (const l of fwdLines(r, 'a')) optimiseUnit(r, l, 'F', 1, 1)
    for (const l of dPairs(r, 'a')) optimiseUnit(r, l, 'D', 1, 1)
  } },
  { name: 'badly built (roles 3+ stars) vs natural', setup: (r) => {
    for (const l of fwdLines(r, 'a')) optimiseUnit(r, l, 'F', -1)
    for (const l of dPairs(r, 'a')) optimiseUnit(r, l, 'D', -1)
  } },
  { name: 'best-built vs badly built', setup: (r) => {
    for (const l of fwdLines(r, 'a')) optimiseUnit(r, l, 'F', 1)
    for (const l of dPairs(r, 'a')) optimiseUnit(r, l, 'D', 1)
    for (const l of fwdLines(r, 'b')) optimiseUnit(r, l, 'F', -1)
    for (const l of dPairs(r, 'b')) optimiseUnit(r, l, 'D', -1)
  } },
  { name: 'everyone attack', setup: (r) => forAllSkaters(r, 'a', (id) => setRole(r, id, undefined, 'attack')) },
  { name: 'everyone defend', setup: (r) => forAllSkaters(r, 'a', (id) => setRole(r, id, undefined, 'defend')) },
  { name: 'one goes one stays (F: wing attack, C defend; D: LD attack, RD defend)', setup: (r) => {
    for (const l of fwdLines(r, 'a')) { setRole(r, l[0]!, undefined, 'attack'); setRole(r, l[1]!, undefined, 'defend') }
    for (const l of dPairs(r, 'a')) { setRole(r, l[0]!, undefined, 'attack'); setRole(r, l[1]!, undefined, 'defend') }
  } },
  { name: 'random roles + duties (any fit)', setup: (r) => {
    let k = 7
    const rnd = (): number => { k = (k * 1103515245 + 12345) >>> 0; return k / 2 ** 32 }
    forAllSkaters(r, 'a', (id, p) => {
      const roles = rolesFor(p)
      setRole(r, id, roles[Math.floor(rnd() * roles.length)]!, (['attack', 'support', 'defend'] as const)[Math.floor(rnd() * 3)]!)
    })
  } },
]

/** Per-player role swaps: find a man on A whose natural role is `from`, move him to `to`. */
const SWAPS: Array<{ from: SkaterRole[]; to: SkaterRole; duty?: 'attack' | 'defend'; label: string }> = [
  { from: ['sniper'], to: 'playmaker', label: 'sniper -> playmaker' },
  { from: ['playmaker'], to: 'sniper', label: 'playmaker -> sniper' },
  { from: ['twoWayForward', 'playmaker', 'sniper'], to: 'enforcer', label: 'skill forward -> enforcer' },
  { from: ['twoWayForward', 'grinder'], to: 'powerForward', duty: 'attack', label: 'two-way/grinder -> power forward (attack)' },
  { from: ['twoWayDefenseman', 'puckMover'], to: 'offensiveDefenseman', label: 'D -> offensive D' },
  { from: ['twoWayDefenseman', 'offensiveDefenseman', 'puckMover'], to: 'shutdownDefenseman', label: 'D -> shutdown D' },
]

function runTeamArms(engine: LabEngine, games: number): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const arm of TEAM_ARMS) {
    if (ONLY.length && !ONLY.some((o) => arm.name.startsWith(o))) continue
    const per = []
    for (let t = 0; t < ROSTERS; t++) {
      const rink = freshRink(99, t * 5)
      arm.setup(rink)
      per.push(runArm(rink, engine, games, 700_000 + t * 10_000))
    }
    // pool the rosters
    const pooled = per.reduce((acc, r) => {
      acc.games += r.games; acc.gd.push(...r.gd)
      acc.aGoals += r.aGoals; acc.bGoals += r.bGoals; acc.aShots += r.aShots; acc.bShots += r.bShots
      acc.aHits += r.aHits; acc.bHits += r.bHits; acc.aPim += r.aPim; acc.bPim += r.bPim; acc.penalties += r.penalties
      return acc
    }, { games: 0, gd: [] as number[], aGoals: 0, bGoals: 0, aShots: 0, bShots: 0, aHits: 0, bHits: 0, aPim: 0, bPim: 0, penalties: 0, players: new Map() })
    out[arm.name] = armStat(pooled)
  }
  return out
}

function runSwaps(engine: LabEngine, games: number): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const sw of SWAPS) {
    const rows = []
    for (let t = 0; t < ROSTERS; t++) {
      const rink = freshRink(99, t * 5)
      const pool = [...fwdLines(rink, 'a').flat(), ...dPairs(rink, 'a').flat()]
      const id = pool.find((x) => sw.from.includes(naturalRole(P(rink, x))!) && rolesFor(P(rink, x)).includes(sw.to))
      if (!id) continue
      const fit = roleFit(P(rink, id), sw.to)
      const base = runArm(freshRink(99, t * 5), engine, games, 800_000 + t * 10_000)
      setRole(rink, id, sw.to, sw.duty)
      const r = runArm(rink, engine, games, 800_000 + t * 10_000)
      const a = r.players.get(id as string)!
      const b0 = base.players.get(id as string)!
      const per = (x: number, gp: number): number => Math.round((x / Math.max(1, gp)) * 1000) / 1000
      rows.push({
        player: P(rink, id).name, natural: naturalRole(P(rink, id)), fit: fit.score,
        before: { shots: per(b0.shots, b0.gp), goals: per(b0.goals, b0.gp), assists: per(b0.assists, b0.gp), hits: per(b0.hits, b0.gp), pim: per(b0.pim, b0.gp), blocks: per(b0.blocks, b0.gp) },
        after: { shots: per(a.shots, a.gp), goals: per(a.goals, a.gp), assists: per(a.assists, a.gp), hits: per(a.hits, a.gp), pim: per(a.pim, a.gp), blocks: per(a.blocks, a.gp) },
        teamGdBefore: armStat(base).gdPerGame, teamGdAfter: armStat(r).gdPerGame,
      })
    }
    out[sw.label] = rows
  }
  return out
}

describe.skipIf(!ON)('role audit (docs/ROLES.md)', () => {
  it('quick sim: team arms', () => {
    const res = runTeamArms('quick', GAMES)
    report('ROLE_AUDIT quick team arms', res)
    expect(Object.keys(res).length).toBeGreaterThan(0)
  }, 3_600_000)

  it('quick sim: per-player role swaps', () => {
    if (ONLY.length) return
    const res = runSwaps('quick', GAMES)
    report('ROLE_AUDIT quick swaps', res)
  }, 3_600_000)

  it.skipIf(AGENT_GAMES <= 0)('agent engine: team arms + swaps', () => {
    const res = runTeamArms('agent', AGENT_GAMES)
    report('ROLE_AUDIT agent team arms', res)
    if (!ONLY.length) {
      const sw = runSwaps('agent', AGENT_GAMES)
      report('ROLE_AUDIT agent swaps', sw)
    }
  }, 14_400_000)
})
