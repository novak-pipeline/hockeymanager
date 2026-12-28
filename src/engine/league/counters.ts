/**
 * SYSTEM COUNTERS (docs/COUNTERS.md): what one coach's system does to ANOTHER.
 *
 * The lever audit priced every system against a fixed opponent; the counter
 * audit (src/engine/audit/counterAudit.harness.test.ts) then found that the
 * quick sim had no matchup at all and the agent engine only a little. This
 * layer is the hockey that was missing, written as a handful of readable
 * rules. Each rule names who it helps, which kind of chance it moves (the
 * shot `origin` both sims tag: rush, cycle, point, rebound, oneTimer,
 * scramble) and how hard, scaled by the PLAYERS on both benches:
 *
 *   trapBluntsRush      a 1-3-1 / 1-4 clogs the neutral zone: a rush team's
 *                       odd-man looks get worse (more so if the trapping
 *                       side positions well).
 *   stretchBeatsPinch   a 2-1-2 that pinches hard leaves the far blue line
 *                       open: a stretch-pass team gets behind it on the rush
 *                       (more so with passers and speed).
 *   forecheckPunishesD  two men in on the forecheck feast on slow or poor-
 *                       passing defence and on teams that want to break out
 *                       with control: turnovers become loose-puck chances.
 *   cycleBeatsMan       man-to-man in the D zone chases bodies: a heavy cycle
 *                       team with strong hands walks them out of the slot.
 *   possessionBeatsTrap the trap concedes the zone to a team that does not
 *                       need the rush: the possession game gets its cycle.
 *   dumpChaseBeatsTrap  the trap wants you to dump it in; a dump-and-chase
 *                       team with work rate wins those pucks back.
 *   collapseConcedesPoint  five men in the house leaves the points open: a
 *                       team with a bomb from the blue line makes the shell
 *                       pay, though the slot itself is shut.
 *
 * The output is a per-origin multiplier on the attacking side's chance
 * quality (xG and conversion together), read by both sims. Bounded (see
 * COUNTER_BOUNDS) so a well-countered matchup closes part of a talent gap,
 * never all of it; centred so the league's totals stay on calibration.
 * Pure and deterministic; no Rng.
 */
import type { Player, PlayerId, ShotOrigin, Team } from '@domain'
import { playbookFor, SYSTEM_META, type CoachSystemId, type Playbook } from './coachProfile'

export type CounterId =
  | 'trapBluntsRush'
  | 'stretchBeatsPinch'
  | 'forecheckPunishesD'
  | 'cycleBeatsMan'
  | 'possessionBeatsTrap'
  | 'dumpChaseBeatsTrap'
  | 'collapseConcedesPoint'

export type OriginMult = Record<ShotOrigin, number>

export const ORIGINS: readonly ShotOrigin[] = ['rush', 'cycle', 'point', 'rebound', 'oneTimer', 'scramble']

const ONE: Readonly<OriginMult> = Object.freeze({ rush: 1, cycle: 1, point: 1, rebound: 1, oneTimer: 1, scramble: 1 })

/** The traits of a dressed lineup the rules read (raw 0–100 ratings, team means). */
export interface SideTraits {
  /** Defence corps' breakout tools: passing and speed. */
  dMobility: number
  /** Skaters' speed. */
  speed: number
  /** Forwards' puck protection: stickhandling, strength, balance. */
  hands: number
  /** Structure: positioning, stick work, discipline. */
  structure: number
  /** Forwards' forechecking engine: work rate, checking, speed. */
  engine: number
  /** The best point shot among the top-four D (slap shot). */
  pointShot: number
  /** Stretch-pass tools: defence passing and forwards' vision. */
  stretch: number
}

export interface SideSystem {
  system: CoachSystemId | null
  playbook: Playbook
  traits: SideTraits
}

/** One rule that fires in this matchup, from the attacking side's point of view. */
export interface CounterHit {
  id: CounterId
  /** 0..1: how hard it bites tonight (from the players on both benches). */
  strength: number
  /** The chances it moves for the attacking side, and the multiplier at full strength. */
  origins: Partial<OriginMult>
  /** True when it helps the attacking side (false: it hurts the attacking side). */
  helpsAttacker: boolean
}

export interface MatchupEdges {
  /** Multipliers on the HOME side's chances (home attacking). */
  home: OriginMult
  away: OriginMult
  /** Rules that fire with the home side attacking / the away side attacking. */
  homeHits: CounterHit[]
  awayHits: CounterHit[]
  homeSystem: CoachSystemId | null
  awaySystem: CoachSystemId | null
}

/**
 * The size of each rule at full strength: the change in chance quality on the
 * origins it touches. Tuned with the counter audit (docs/COUNTERS.md) so the
 * strongest real matchup is worth about 8–12 standings points over a season:
 * roughly what NHL coaching is worth, under half of what a half-star talent
 * gap costs.
 */
export const COUNTER_BOUNDS = {
  trapBluntsRush: 0.62,
  stretchBeatsPinch: 0.62,
  forecheckPunishesD: 0.5,
  cycleBeatsMan: 0.36,
  possessionBeatsTrap: 0.3,
  dumpChaseBeatsTrap: 0.5,
  collapsePoint: 0.5,
  collapseSlot: 0.12,
  /** No origin ever moves outside this band, however many rules stack. */
  floor: 0.5,
  ceil: 1.6,
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
/** A trait as 0..1 around the league's typical team (≈57 on the raw scale, ±6 covers the league). */
const around = (x: number, mid = 57, span = 12): number => clamp01(0.5 + (x - mid) / span)

const RUSH_SYSTEMS: ReadonlySet<string> = new Set(['speedTransition', 'runAndGun'])
const TRAP_PLANS: ReadonlySet<string> = new Set(['1-3-1', '1-4'])

/** The system a club plays tonight against `oppId`: a one-game plan the coach agreed to, else his own. */
export function systemTonight(team: Team, oppId?: string): CoachSystemId | null {
  const plan = team.gamePlan
  const raw = plan && oppId !== undefined && plan.vs === oppId ? plan.system : team.coachSystem
  return raw && raw in SYSTEM_META ? (raw as CoachSystemId) : null
}

/** The dressed skaters of a club (lines and pairs), resolved. */
function dressed(team: Team, resolve: (id: PlayerId) => Player): Player[] {
  const out: Player[] = []
  for (const l of team.lines.forwards) for (const id of l) if (id) { try { out.push(resolve(id)) } catch { /* unknown id: skip */ } }
  for (const l of team.lines.defensePairs) for (const id of l) if (id) { try { out.push(resolve(id)) } catch { /* skip */ } }
  return out
}

const mean = (xs: number[], d = 57): number => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : d)

export function sideTraits(skaters: Player[]): SideTraits {
  const D = skaters.filter((p) => p.position === 'D')
  const F = skaters.filter((p) => p.position !== 'D' && p.position !== 'G')
  const r = (p: Player) => p.ratings
  const topD = [...D].sort((a, b) => b.composites.scoring - a.composites.scoring).slice(0, 4)
  return {
    dMobility: mean(D.map((p) => (r(p).technical.passing + r(p).physical.speed) / 2)),
    speed: mean(skaters.map((p) => r(p).physical.speed)),
    hands: mean(F.map((p) => (r(p).technical.stickhandling + r(p).physical.strength + r(p).physical.balance) / 3)),
    structure: mean(skaters.map((p) => (r(p).mental.positioning + r(p).defensive.stickChecking + r(p).mental.discipline) / 3)),
    engine: mean(F.map((p) => (r(p).mental.workRate + r(p).defensive.checking + r(p).physical.speed) / 3)),
    pointShot: topD.length ? Math.max(...topD.map((p) => r(p).technical.slapShot)) : 60,
    stretch: (mean(D.map((p) => r(p).technical.passing)) + mean(F.map((p) => r(p).mental.vision))) / 2,
  }
}

export function sideSystem(team: Team, resolve: (id: PlayerId) => Player, oppId?: string): SideSystem {
  const system = systemTonight(team, oppId)
  return { system, playbook: playbookFor(system, team.tactics), traits: sideTraits(dressed(team, resolve)) }
}

/** The rules that fire with `att` attacking `def`'s net. */
export function counterHits(att: SideSystem, def: SideSystem): CounterHit[] {
  const B = COUNTER_BOUNDS
  const hits: CounterHit[] = []
  const a = att.playbook
  const d = def.playbook
  const rushTeam = (att.system !== null && RUSH_SYSTEMS.has(att.system)) || a.regroup === 'stretch'
  const defTraps = TRAP_PLANS.has(d.forecheck)

  if (defTraps && rushTeam) {
    // half strength from the trap itself, the rest from how well they position
    const s = 0.5 + 0.5 * around(def.traits.structure)
    hits.push({ id: 'trapBluntsRush', strength: s, origins: { rush: 1 - B.trapBluntsRush * s, oneTimer: 1 - B.trapBluntsRush * 0.5 * s }, helpsAttacker: false })
  }
  if (rushTeam && d.forecheck === '2-1-2' && d.pinch >= 0.55) {
    const s = 0.4 + 0.6 * around((att.traits.stretch + att.traits.speed) / 2)
    hits.push({ id: 'stretchBeatsPinch', strength: s, origins: { rush: 1 + B.stretchBeatsPinch * s, oneTimer: 1 + B.stretchBeatsPinch * 0.5 * s }, helpsAttacker: true })
  }
  const hardForecheck = a.forecheck === '2-1-2' && (att.system === 'aggressiveForecheck' || att.system === 'runAndGun' || att.system === 'cyclePossession')
  if (hardForecheck) {
    const controlled = (d.breakout.reverse ?? 0) >= 0.4 || d.regroup === 'controlled' ? 0.3 : 0
    const slowD = clamp01((60 - def.traits.dMobility) / 10)
    const weight = att.system === 'cyclePossession' ? 0.5 : 1
    const s = clamp01((slowD + controlled) * weight * (0.6 + 0.4 * around(att.traits.engine)))
    if (s > 0.08) hits.push({ id: 'forecheckPunishesD', strength: s, origins: { scramble: 1 + B.forecheckPunishesD * s, cycle: 1 + B.forecheckPunishesD * 0.5 * s }, helpsAttacker: true })
  }
  if (d.dZone === 'man' && (att.system === 'cyclePossession' || att.system === 'aggressiveForecheck' || a.regroup === 'controlled')) {
    const s = clamp01((att.system === 'cyclePossession' ? 0.5 : 0.25) + 0.5 * around(att.traits.hands))
    hits.push({ id: 'cycleBeatsMan', strength: s, origins: { cycle: 1 + B.cycleBeatsMan * s }, helpsAttacker: true })
  }
  if (defTraps && att.system === 'cyclePossession') {
    const s = 0.5 + 0.5 * around(att.traits.hands)
    hits.push({ id: 'possessionBeatsTrap', strength: s, origins: { cycle: 1 + B.possessionBeatsTrap * s }, helpsAttacker: true })
  }
  if (defTraps && att.system === 'aggressiveForecheck') {
    const s = 0.5 + 0.5 * around(att.traits.engine)
    hits.push({ id: 'dumpChaseBeatsTrap', strength: s, origins: { scramble: 1 + B.dumpChaseBeatsTrap * s }, helpsAttacker: true })
  }
  if (d.dZone === 'collapse') {
    const s = clamp01((att.traits.pointShot - 62) / 20)
    hits.push({ id: 'collapseConcedesPoint', strength: Math.max(s, 0.01), origins: { point: 1 + B.collapsePoint * s, oneTimer: 1 + B.collapsePoint * 0.5 * s, cycle: 1 - B.collapseSlot }, helpsAttacker: s >= 0.32 })
  }
  return hits
}

/** Fold a side's hits into one multiplier per origin, inside the floor / ceiling. */
export function foldHits(hits: CounterHit[]): OriginMult {
  const m: OriginMult = { ...ONE }
  for (const h of hits) for (const o of ORIGINS) {
    const k = h.origins[o]
    if (k !== undefined) m[o] *= k
  }
  for (const o of ORIGINS) m[o] = Math.max(COUNTER_BOUNDS.floor, Math.min(COUNTER_BOUNDS.ceil, m[o]))
  return m
}

/** Tonight's counter edges for both clubs (both sims call this once at puck drop). */
export function matchupEdges(home: Team, away: Team, resolve: (id: PlayerId) => Player): MatchupEdges {
  const h = sideSystem(home, resolve, away.id as string)
  const a = sideSystem(away, resolve, home.id as string)
  const homeHits = counterHits(h, a)
  const awayHits = counterHits(a, h)
  return { home: foldHits(homeHits), away: foldHits(awayHits), homeHits, awayHits, homeSystem: h.system, awaySystem: a.system }
}

/** True when the multipliers change nothing (both sims skip the work then). */
export function isNeutral(m: OriginMult): boolean {
  return ORIGINS.every((o) => m[o] === 1)
}

/**
 * The quick sim has no positional play, so it decides each shot's origin from
 * the shooting side's system: what share of a team's shots come off the rush,
 * the cycle, the point and so on. Shares read off the agent engine's own tags
 * The league mix is the agent engine's own tags (counter audit, docs/COUNTERS.md);
 * the tilt per system (more rush for a speed team, more cycle for a
 * possession team, more loose-puck chances for a forechecking team) is the
 * system's identity, because the agent engine's tags vary too little between
 * systems at the sample we can afford to read them off.
 */
export const ORIGIN_MIX: Record<CoachSystemId | 'default', OriginMult> = {
  default: { rush: 0.15, cycle: 0.32, point: 0.14, rebound: 0.08, oneTimer: 0.22, scramble: 0.09 },
  lowEventTrap: { rush: 0.15, cycle: 0.3, point: 0.16, rebound: 0.08, oneTimer: 0.22, scramble: 0.09 },
  defensiveShell: { rush: 0.14, cycle: 0.3, point: 0.17, rebound: 0.09, oneTimer: 0.21, scramble: 0.09 },
  aggressiveForecheck: { rush: 0.12, cycle: 0.34, point: 0.13, rebound: 0.08, oneTimer: 0.2, scramble: 0.13 },
  cyclePossession: { rush: 0.11, cycle: 0.39, point: 0.15, rebound: 0.08, oneTimer: 0.2, scramble: 0.07 },
  speedTransition: { rush: 0.24, cycle: 0.28, point: 0.12, rebound: 0.07, oneTimer: 0.21, scramble: 0.08 },
  runAndGun: { rush: 0.22, cycle: 0.27, point: 0.12, rebound: 0.09, oneTimer: 0.21, scramble: 0.09 },
  structuredTwoWay: { rush: 0.15, cycle: 0.32, point: 0.14, rebound: 0.08, oneTimer: 0.22, scramble: 0.09 },
}

/** Deterministic origin for a quick-sim shot from a hash in [0,1) (never the game's Rng). */
export function originFromHash(system: CoachSystemId | null, u: number): ShotOrigin {
  const mix = ORIGIN_MIX[system ?? 'default']
  let acc = 0
  for (const o of ORIGINS) {
    acc += mix[o]
    if (u < acc) return o
  }
  return 'cycle'
}

/** Stable [0,1) from integers (FNV-style), for the quick sim's origin tags. */
export function hash01(...xs: number[]): number {
  let h = 2166136261
  for (const x of xs) {
    h ^= x | 0
    h = Math.imul(h, 16777619)
    h ^= h >>> 13
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

/* ───────────────────────── the scouting read (pregame) ───────────────────────── */

/** Net matchup edge for `us` in expected-goal share terms: what the counters add to our chances minus what they add to theirs. */
export function matchupScore(edges: MatchupEdges, usHome: boolean): number {
  const usM = usHome ? edges.home : edges.away
  const themM = usHome ? edges.away : edges.home
  const usMix = ORIGIN_MIX[(usHome ? edges.homeSystem : edges.awaySystem) ?? 'default']
  const themMix = ORIGIN_MIX[(usHome ? edges.awaySystem : edges.homeSystem) ?? 'default']
  let s = 0
  for (const o of ORIGINS) s += usMix[o] * (usM[o] - 1) - themMix[o] * (themM[o] - 1)
  return s
}

/** One line per rule, from OUR side of the bench: what it means for us tonight. */
export function counterNote(hit: CounterHit, weAttack: boolean): string {
  switch (hit.id) {
    case 'trapBluntsRush':
      return weAttack ? 'Their trap clogs the neutral zone. Our rush game will find less room.' : 'Our trap should take their rush away.'
    case 'stretchBeatsPinch':
      return weAttack ? 'Their D pinch hard. The stretch pass behind them is there.' : 'Our D pinch, and they have the passers to go over the top.'
    case 'forecheckPunishesD':
      return weAttack ? 'Their D struggle to break out under pressure. Two men in will win pucks.' : 'Their forecheck will hunt our D on the breakout.'
    case 'cycleBeatsMan':
      return weAttack ? 'They play man-to-man in their end. Our cycle can pull them apart.' : 'Our man coverage is open to their cycle down low.'
    case 'possessionBeatsTrap':
      return weAttack ? 'Their trap gives up the blue line. Hold it in their end and cycle.' : 'Our trap concedes the zone to a team that likes to keep the puck.'
    case 'dumpChaseBeatsTrap':
      return weAttack ? 'Their trap invites the dump-in, and our forecheck can win it back.' : 'They will chip it past our trap and chase.'
    case 'collapseConcedesPoint':
      return weAttack ? 'They collapse to the slot. Shots from the point will get through.' : 'Our collapse leaves the points to their shooters.'
  }
}

export interface ScoutedMatchup {
  oppSystem: CoachSystemId | null
  userSystem: CoachSystemId | null
  /** Net edge with our usual system (expected-goal share; ~0.03 is a real edge). */
  current: number
  /** The rules that fire tonight, with our side's note. */
  notes: Array<{ id: CounterId; forUs: boolean; text: string }>
  /** The one-game switch that would help most, if it beats our own system by a real margin. */
  best: { system: CoachSystemId; score: number } | null
}

/** Read tonight's matchup for `user` against `opp`, and the best one-game reply. */
export function scoutMatchup(user: Team, opp: Team, userHome: boolean, resolve: (id: PlayerId) => Player): ScoutedMatchup {
  const edgesOf = (u: Team): MatchupEdges => (userHome ? matchupEdges(u, opp, resolve) : matchupEdges(opp, u, resolve))
  const now = edgesOf(user)
  const current = matchupScore(now, userHome)
  const usHits = userHome ? now.homeHits : now.awayHits
  const themHits = userHome ? now.awayHits : now.homeHits
  const notes: ScoutedMatchup['notes'] = []
  for (const h of usHits) notes.push({ id: h.id, forUs: h.helpsAttacker, text: counterNote(h, true) })
  for (const h of themHits) notes.push({ id: h.id, forUs: !h.helpsAttacker, text: counterNote(h, false) })
  let best: ScoutedMatchup['best'] = null
  const own = user.coachSystem && user.coachSystem in SYSTEM_META ? (user.coachSystem as CoachSystemId) : null
  for (const sys of Object.keys(SYSTEM_META) as CoachSystemId[]) {
    if (sys === own) continue
    const trial = { ...user, gamePlan: { vs: opp.id as string, system: sys } } as Team
    const sc = matchupScore(edgesOf(trial), userHome)
    if (sc > current + 0.012 && (!best || sc > best.score)) best = { system: sys, score: sc }
  }
  return { oppSystem: userHome ? now.awaySystem : now.homeSystem, userSystem: userHome ? now.homeSystem : now.awaySystem, current, notes, best }
}

/**
 * BENCH_PLANS (28 December): the one-game reply was the user's alone. Any other coach now looks for one by the same rules (scoutMatchup: the
 * club's own system, never tonight's secret plan) and runs it `base` + `know` x his tactics knowledge (0..1) of the times there is one.
 */
export const BENCH_PLANS = { on: false, base: 0.1, know: 0.6 }
/** Another club's one-game plan against `opp` (null: his own game). `draw` is a stable 0..1 for this club and this game. */
export function benchPlan(team: Team, opp: Team, home: boolean, resolve: (id: PlayerId) => Player, knowledge: number, draw: number): string | null {
  if (!BENCH_PLANS.on || draw >= BENCH_PLANS.base + BENCH_PLANS.know * knowledge) return null
  const { gamePlan: _his, ...known } = opp
  const { gamePlan: _ours, ...own } = team
  return scoutMatchup(own as Team, known as Team, home, resolve).best?.system ?? null
}

/** The coach's one-line reason for a one-game reply to the opponent's system. */
export function counterWhy(reply: CoachSystemId, opp: CoachSystemId): string {
  const oppRush = RUSH_SYSTEMS.has(opp)
  const oppTrap = opp === 'lowEventTrap' || opp === 'defensiveShell'
  const oppPinch = opp === 'aggressiveForecheck' || opp === 'runAndGun'
  if ((reply === 'lowEventTrap' || reply === 'defensiveShell') && oppRush) return 'Sit in the neutral zone and their speed has nowhere to go.'
  if (reply === 'aggressiveForecheck' && oppTrap) return 'Chip it past their trap and go win it back.'
  if (reply === 'cyclePossession' && oppTrap) return 'Their trap gives us the blue line. We hold it and cycle.'
  if ((reply === 'speedTransition' || reply === 'runAndGun') && oppPinch) return 'Their D pinch. We go over the top.'
  if ((reply === 'cyclePossession' || reply === 'aggressiveForecheck') && oppPinch) return 'They play man-to-man down low, and our cycle can pull them apart.'
  if (reply === 'aggressiveForecheck' || reply === 'cyclePossession') return 'Their D struggle to move it under pressure. Two men in.'
  return 'It suits our group better against what they do.'
}
