/**
 * RE-ENACTMENT — tape for a moment no camera saw.
 *
 * A quick-simmed game carries a sparse stream: who scored, who assisted, the
 * period, the clock, the strength. Its shot spots are drawn from the danger
 * roll, not from bodies on the ice, so there is no play to show. This module
 * plays one honest stand-in: the AGENT engine (the one that plays watched
 * games) runs a period between the two clubs' lineups of that night, seeded
 * from the moment, and the first goal that matches the game sheet becomes the
 * clip. "Matches" means the credited scorer scores it, for the right club, in
 * the same period (overtime is 3-on-3 sudden death, as it was); a power-play or
 * shorthanded goal starts the period with a man in the box, so the strength is
 * the sheet's too. The goalie in net is the one who was beaten.
 *
 * What it is not: the real goal. The UI says "re-created from the game sheet"
 * under every re-enacted clip. The finish chance is raised (RE_SCORING) so the
 * search stays short; the play itself is the engine's, bodies and puck.
 *
 * Deterministic: the same moment and lineups give the same clip on every run.
 */
import type { GameEvent, GameStream, Player, PlayerId, Team } from '@domain'
import { playAbsT, streamPeriodBases } from '@domain'
import { Rng, deriveSeed } from '@engine/shared/rng'
import { gameLevelAvg } from '@engine/shared/ratingLevel'
import { agentPeriod } from '@engine/agent/agentSim'
import { TeamSim, budgetTactics } from '@engine/full/fullSim'
import type { Ctx } from '@engine/full/types'
import { GOAL_X, HALF_X, HALF_Y } from '@engine/agent/rink'

/** Finish-chance multiplier while searching (the play is untouched; only the dice on the finish are loaded). */
export const RE_SCORING = 2
/**
 * A defenceman's goal: the engine's D shoot from the point and rarely (about 1 shot in 20 in a stretch), so his
 * finish is loaded harder, and the career asks for a point shot (`pointShot`: TeamSim.pointShooter makes him shoot
 * whenever he has it out at the point, and a goal released 40 ft out or more is preferred). Measured on ten quick-sim
 * D goals (seed 99): 6 of 10 matched without it, 9 of 10 with it (8 from the point), most of them faster. A miss
 * still says there is no tape rather than show another man scoring.
 * 2026-12-23: only HIS finish is loaded, and the other men's is cut. With everybody's loaded, the forwards (who now shoot from
 * the slot) scored first and the try went back to centre ice: 8 of 12 matched, 12 of 12 since, in half the time.
 */
export const RE_SCORING_D = 14
export const RE_SCORING_OTHERS = 0.25
/**
 * The search plays short stretches, not whole periods: each try is one shift-and-a-half from a faceoff with the
 * scorer's unit sent out first, so most of the ice time in a try belongs to the men on the sheet. A try is ~0.05 s
 * of CPU; the budget keeps the worst click near 3 s.
 */
export const RE_MAX_TRIES = 60
/** From this try on a forward gets the defenceman's help (only his finish loaded): the last of the budget goes on finding him. */
export const RE_LOAD_FROM = 25
export const RE_STRETCH_S = 90
/** The beaten goalie's night in the re-enactment (TeamSim.goalieNight: >1 leaks), so the search mostly finds the scoring side. */
export const RE_LEAKY_GOALIE = 1.5
/** A release this far from the net (feet) is a point shot. */
export const RE_POINT_FT = 40

export type ReenactWant =
  | {
      kind: 'goal'; homeSide: boolean; scorer: string; period: number; strength: 'ev' | 'pp' | 'sh' | 'en'; assists?: readonly string[]
      /** A defenceman's goal re-created as a point shot: he shoots whenever he has it out at the point, and a goal
       *  released from there is the one kept (RE_POINT_FT). */
      pointShot?: boolean
    }
  | { kind: 'save'; homeSide: boolean; goalie: string; period: number }

export interface Reenacted {
  /** The period played, the whole of it (the caller slices it). */
  stream: GameStream
  /** Playback second of the moment in `stream`. */
  at: number
  /** The period that produced it, 0-based (for the record). */
  tries: number
  /** For a goal: how many of the sheet's assists the re-enactment also credited. */
  assistsMatched?: number
  /** The goal was released from the point (RE_POINT_FT or more from the net). */
  fromPoint?: boolean
}

const REG_PERIOD_S = 1200
const OT_PERIOD_S = 300

/** A lineup copy with this goalie in net (the man the sheet says was in it). */
function withGoalie(team: Team, goalie: string | undefined): Team {
  const lines = structuredClone(team.lines)
  if (goalie && (lines.goalies[1] as string) === goalie) lines.goalies = [lines.goalies[1], lines.goalies[0]]
  return { ...team, lines }
}

/**
 * Every slot of a unit list filled with the first unit that holds any of `ids` (the list keeps its length, so the
 * bench's weighted rotation still has a unit at every index). The engine rotates lines at random; with the sheet's
 * unit in every slot, the men credited are the men on the ice. Untouched when nobody on the sheet is in the list.
 */
function only<T extends readonly unknown[]>(units: T[], ids: readonly string[]): T[] {
  for (const id of ids) {
    const u = units.find((x) => x.some((y) => (y as string) === id))
    if (u) return units.map(() => u)
  }
  return units
}

/** The scoring side's lineup down to the men on the sheet: their line, their pair, their PP/PK unit. */
function sheetOnly(team: Team, ids: readonly string[]): Team {
  const l = team.lines
  return {
    ...team,
    lines: {
      ...l,
      forwards: only(l.forwards, ids),
      defensePairs: only(l.defensePairs, ids),
      powerPlayUnits: only(l.powerPlayUnits, ids),
      penaltyKillUnits: only(l.penaltyKillUnits, ids),
    },
  }
}

/**
 * Three-on-three overtime sends out the best skaters, not a line (TeamSim.bestSkaters reads every dressed man), so
 * the sheet's unit is built by hand: the scorer and his helpers, topped up from his line and pair to three (four on
 * a power play), and those are the only men left in the lineup lists.
 */
function sheetTrio(team: Team, ids: readonly string[], count: number): Team {
  const l = team.lines
  const his = [l.forwards.find((u) => u.some((x) => (x as string) === ids[0])) ?? [], l.defensePairs.find((u) => u.some((x) => (x as string) === ids[0])) ?? [], ...l.forwards, ...l.defensePairs]
  const men: PlayerId[] = []
  for (const id of [...ids.map((x) => x as PlayerId), ...his.flat()]) {
    if (id && !men.includes(id)) men.push(id)
    if (men.length >= count) break
  }
  const [a, b, c, d] = [men[0]!, men[1] ?? men[0]!, men[2] ?? men[0]!, men[3]]
  return {
    ...team,
    lines: {
      ...l,
      forwards: l.forwards.map(() => [a, b, c] as [PlayerId, PlayerId, PlayerId]),
      defensePairs: l.defensePairs.map(() => [d ?? a, b] as [PlayerId, PlayerId]),
    },
  }
}

/** Somebody to sit in the box at the drop: a dressed forward who is not on the sheet for this goal. */
function boxMan(team: Team, avoid: ReadonlySet<string>): PlayerId | null {
  for (const line of [...team.lines.forwards].reverse()) {
    for (const id of line) if (id && !avoid.has(id as string)) return id
  }
  return null
}

/**
 * Play periods until one matches `want`, or give up after `maxTries`. `home`/`away` are the night's lineups
 * (with `goalies` per side: who was in net). Returns null when nothing matched: the post then carries no tape.
 */
export function reenact(
  home: Team,
  away: Team,
  resolve: (id: PlayerId) => Player,
  want: ReenactWant,
  opts: { seed: number; goalies?: { home?: string; away?: string }; maxTries?: number; playoff?: boolean; /** Help a forward's finish from this try on (RE_LOAD_FROM). */ loadFrom?: number },
): Reenacted | null {
  const sheet = want.kind === 'goal' ? [want.scorer, ...(want.assists ?? [])] : []
  const h0 = withGoalie(home, opts.goalies?.home)
  const a0 = withGoalie(away, opts.goalies?.away)
  const ot = want.period > 3
  const period = ot ? 4 : Math.max(1, Math.min(3, want.period))
  const threeOnThree = ot && !opts.playoff
  const steer = (t: Team): Team =>
    want.kind !== 'goal' ? t : threeOnThree ? sheetTrio(t, sheet, want.strength === 'pp' ? 4 : 3) : sheetOnly(t, sheet)
  const h = budgetTactics(want.kind === 'goal' && want.homeSide ? steer(h0) : h0)
  const a = budgetTactics(want.kind === 'goal' && !want.homeSide ? steer(a0) : a0)
  const levelAvg = gameLevelAvg(h, a, resolve)
  const scorerIsD = want.kind === 'goal' && resolve(want.scorer as PlayerId)?.position === 'D'
  const tries = opts.maxTries ?? RE_MAX_TRIES
  let fallback: { stream: GameStream; hit: NonNullable<ReturnType<typeof findMatch>>; k: number } | null = null
  for (let k = 0; k < tries; k++) {
    const loaded = want.kind === 'goal' && (scorerIsD || k >= (opts.loadFrom ?? RE_LOAD_FROM))
    const ctx: Ctx = {
      rng: new Rng(deriveSeed(opts.seed, 0x7e5, k)),
      stream: [],
      stats: new Map(),
      telemetry: null,
      net: [],
      hooks: [],
      levelAvg,
      scoringMult: want.kind !== 'goal' || loaded ? 1 : RE_SCORING,
      ...(want.kind === 'goal' && loaded ? { loadedMan: { id: want.scorer, k: RE_SCORING_D, rest: RE_SCORING_OTHERS } } : {}),
    }
    const hs = new TeamSim(h, resolve)
    const as = new TeamSim(a, resolve)
    hs.isHome = true
    hs.relieved = as.relieved = true // (one goal: nobody is taken out in it)
    if (want.kind === 'goal') (want.homeSide ? as : hs).goalieNight = RE_LEAKY_GOALIE
    // Into an empty net: the end of the third, the other side a goal down, so their coach pulls his goalie as he would have.
    if (want.kind === 'goal' && want.strength === 'en') (want.homeSide ? hs : as).goals = 1
    if (want.kind === 'goal' && want.pointShot) (want.homeSide ? hs : as).pointShooter = want.scorer
    // A power-play goal starts a man down for the other side; a shorthanded one a man down for the scorer's.
    if (want.kind === 'goal' && (want.strength === 'pp' || want.strength === 'sh')) {
      const boxedHome = want.strength === 'pp' ? !want.homeSide : want.homeSide
      const side = boxedHome ? h0 : a0
      const avoid = new Set<string>([want.scorer, ...(want.assists ?? [])])
      const man = boxMan(side, avoid)
      if (man) (boxedHome ? hs : as).penalties.push({ expiresAt: (period - 1) * REG_PERIOD_S + 110, playerId: man })
    }
    try {
      agentPeriod(ctx, hs, as, {
        period,
        lengthSeconds: want.kind === 'save' ? REG_PERIOD_S : threeOnThree ? OT_PERIOD_S : RE_STRETCH_S,
        // never sudden death: the period plays on past the goal, so the clip has the puck in the net and the celebration
        suddenDeath: false,
        absBase: (period - 1) * REG_PERIOD_S,
        baseSkaters: threeOnThree ? 3 : 5,
      }, null, { playBase: 0, stops: 0 })
    } catch {
      continue // a lineup the engine cannot dress: try the next seed, then give up
    }
    const hit = findMatch(ctx.stream, want, new Set(h.roster.map((id) => id as string)), new Set(h.lines.forwards.flat().concat(h.lines.defensePairs.flat()).map((id) => id as string)))
    if (hit && want.kind === 'goal' && want.pointShot && !hit.fromPoint) {
      // his goal, but from in close: kept in case no try finds one from the point
      fallback ??= { stream: ctx.stream, hit, k }
      continue
    }
    if (hit) {
      const bases = streamPeriodBases(ctx.stream)
      return {
        stream: ctx.stream,
        at: playAbsT(hit.ev, bases),
        tries: k,
        ...(hit.assistsMatched !== undefined ? { assistsMatched: hit.assistsMatched } : {}),
        ...(hit.fromPoint ? { fromPoint: true } : {}),
      }
    }
  }
  if (fallback) {
    const bases = streamPeriodBases(fallback.stream)
    return {
      stream: fallback.stream,
      at: playAbsT(fallback.hit.ev, bases),
      tries: fallback.k,
      ...(fallback.hit.assistsMatched !== undefined ? { assistsMatched: fallback.hit.assistsMatched } : {}),
    }
  }
  return null
}

/** Feet from the release (a stream position, normalised to the half rink) to the net it was shot at. */
function feetFromNet(p: { x: number; y: number }): number {
  return Math.hypot(GOAL_X - Math.abs(p.x * HALF_X), p.y * HALF_Y)
}

function findMatch(
  stream: GameStream,
  want: ReenactWant,
  homeRoster: ReadonlySet<string>,
  homeDressed: ReadonlySet<string>,
): { ev: GameEvent; assistsMatched?: number; fromPoint?: boolean } | null {
  const isHome = (id: string): boolean => homeDressed.has(id) || homeRoster.has(id)
  if (want.kind === 'goal') {
    let best: { ev: GameEvent; assistsMatched: number; fromPoint: boolean } | null = null
    // the release of the scorer's last shot: a point-shot re-creation keeps only a goal from out there
    let release: number | null = null
    for (const e of stream) {
      if (e.type === 'shot' && (e.shooter as string) === want.scorer) { release = feetFromNet(e.from); continue }
      if (e.type !== 'goal' || (e.scorer as string) !== want.scorer) continue
      const fromPoint = release !== null && release >= RE_POINT_FT
      release = null
      if (isHome(e.scorer as string) !== want.homeSide) continue
      // The sheet's strength: a power-play goal is one (the try starts with a man in the box), an even one is even.
      if (e.strength !== want.strength) continue
      const m = (want.assists ?? []).filter((x) => e.assists.some((y) => (y as string) === x)).length
      // (a point-shot re-creation prefers a goal from the point to any assist match)
      const better = !best || (want.pointShot && fromPoint !== best.fromPoint ? fromPoint : m > best.assistsMatched)
      if (better) best = { ev: e, assistsMatched: m, fromPoint }
    }
    return best
  }
  // A save that mattered: the hardest shot this goalie stopped in the period.
  let best: { ev: GameEvent; danger: number } | null = null
  let lastShot: { danger: number } | null = null
  for (const e of stream) {
    if (e.type === 'shot') { lastShot = { danger: e.danger }; continue }
    if (e.type !== 'save' || (e.goalie as string) !== want.goalie) continue
    const d = lastShot?.danger ?? 0
    if (d >= 0.55 && (!best || d > best.danger)) best = { ev: e, danger: d }
  }
  return best ? { ev: best.ev } : null
}
