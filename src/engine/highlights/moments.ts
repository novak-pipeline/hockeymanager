/**
 * HIGHLIGHT MOMENTS — what from tonight's games is worth a clip, and how much.
 *
 * Reads one game's stream (dense from the agent engine, sparse from the quick
 * sim: both carry goals with scorer, assists, strength, period and clock, and
 * saves after shots with a danger) and returns the moments a highlights desk
 * would cut: overtime winners, late go-ahead and tying goals, hat tricks, a
 * first NHL goal, a 50th of the season, a career hundred, shorthanded goals, a
 * save in the last minutes of a one-goal game, the save that kept a shutout. A
 * watched game (real tape) can add the big hits and the fights.
 *
 * THE SCORE (0-100) is a table, not a feel: a base per kind (MOMENT_BASE), plus
 * playoff +10, plus the user's club +12, plus late-and-close +6 on goals in the
 * last five minutes of a one-goal game. The day's posts and the weekly Top 5
 * both rank by it. Pure: same game in, same moments out.
 */
import { nominalGoal } from '@domain'
import type { GameEvent, GameStream, GoalStrength } from '@domain'

export type MomentKind =
  | 'otWinner'
  | 'lateWinner'
  | 'lateEqualizer'
  | 'hatTrick'
  | 'firstGoal'
  | 'fiftieth'
  | 'careerHundred'
  | 'shorthanded'
  | 'lateSave'
  | 'shutoutSave'
  | 'bigHit'
  | 'fight'
  /** A goalie shot it the length of the ice into the empty net (shared/goalieGoal.ts): about once a season in the whole league. */
  | 'goalieGoal'
  /** A goal by a ranked draft prospect in his own league (prospects.ts); never in the daily picks or the Top 5. */
  | 'prospectGoal'

/**
 * Base score per kind. A day posts the league's best moment at or above DAILY_FLOOR, and the best moment of the
 * user's own game at or above USER_FLOOR when it is a different one: one or two clips a day, never a flood.
 */
export const MOMENT_BASE: Record<MomentKind, number> = {
  goalieGoal: 95,
  careerHundred: 84,
  fiftieth: 82,
  hatTrick: 70,
  otWinner: 66,
  firstGoal: 66,
  lateWinner: 60,
  lateEqualizer: 56,
  fight: 56,
  shorthanded: 52,
  lateSave: 52,
  bigHit: 48,
  shutoutSave: 46,
  prospectGoal: 0,
}
export const BONUS = { playoff: 10, userClub: 12, lateClose: 6 } as const
export const DAILY_FLOOR = 64
export const USER_FLOOR = 56
export const TOP5_SIZE = 5

/** One goal of a man's night, as the game sheet has it. */
export interface NightGoal {
  n: number
  period: number
  t: number
  strength: GoalStrength
  assists: string[]
  scoreAfter: { home: number; away: number }
}

export interface HighlightMoment {
  /** `${gameKey}#${n}` — stable for the save. */
  id: string
  gameKey: string
  year: number
  day: number
  playoff: boolean
  kind: MomentKind
  score: number
  /** Period (4+ = overtime) and clock seconds elapsed in it. */
  period: number
  t: number
  homeTeamId: string
  awayTeamId: string
  /** The side that made the moment: scorer's, goalie's, hitter's (a fight: the home man). */
  homeSide: boolean
  /** Scorer / goalie / hitter / home fighter. */
  playerId: string
  assists?: string[]
  /** The man hit, the away fighter, or the goalie beaten. */
  otherId?: string
  strength?: GoalStrength
  /** Score just after the moment, and at the end. */
  scoreAfter: { home: number; away: number }
  final: { home: number; away: number; overtime: boolean; shootout: boolean }
  /** Career goal number (firstGoal = 1, careerHundred = 100, 200 …) or season goal number (fiftieth = 50). */
  number?: number
  /** Goals tonight by the scorer, this one included (hat tricks). */
  tonight?: number
  /** On a third goal: every goal he scored that night, in order (the clip shows them all). Additive. */
  goals?: NightGoal[]
  /** prospectGoal: his place on the public draft board when the post went up, his league, the draft year. */
  rank?: number
  league?: string
  draftYear?: number
  /** 'real' = cut from a watched game's own stream; 'reenact' = re-created from the sheet when asked for. */
  tape: 'real' | 'reenact'
}

export interface MomentContext {
  gameKey: string
  year: number
  day: number
  playoff: boolean
  homeTeamId: string
  awayTeamId: string
  homeGoals: number
  awayGoals: number
  decidedBy: 'regulation' | 'overtime' | 'shootout'
  isHomePlayer(id: string): boolean
  userTeamId: string
  /** Season goals BEFORE tonight. */
  seasonGoalsBefore(id: string): number
  /** Career goals before tonight, or null when his career before the save is unknown (no claim is made). */
  careerGoalsBefore(id: string): number | null
  /** May tonight's first goal be called his first NHL goal (careerLedger.canClaimFirstGoal)? */
  canClaimFirst(id: string, goalsBefore: number): boolean
  /** A goalie: his goal is its own moment, whatever else it was. */
  isGoalie?(id: string): boolean
}

const LATE_S = 1080 // the last two minutes of the third
const LATE_CLOSE_S = 900 // the last five

/** The moments in one game, best first. */
export function findMoments(stream: GameStream, c: MomentContext): HighlightMoment[] {
  const real = stream.some((e) => e.type === 'frame')
  const out: HighlightMoment[] = []
  let n = 0
  const score = { home: 0, away: 0 }
  const tonight = new Map<string, number>()
  const nights = new Map<string, NightGoal[]>()
  const userClub = (homeSide: boolean): boolean => (homeSide ? c.homeTeamId : c.awayTeamId) === c.userTeamId
  const final = { home: c.homeGoals, away: c.awayGoals, overtime: c.decidedBy === 'overtime', shootout: c.decidedBy === 'shootout' }
  const homeWon = c.homeGoals > c.awayGoals
  // the user's club: the full bonus for his men's moments, half for a moment against them
  const base = (kind: MomentKind, homeSide: boolean): number =>
    MOMENT_BASE[kind] + (c.playoff ? BONUS.playoff : 0) + (userClub(homeSide) ? BONUS.userClub : userClub(!homeSide) ? BONUS.userClub / 2 : 0)
  const push = (m: Omit<HighlightMoment, 'id' | 'gameKey' | 'year' | 'day' | 'playoff' | 'homeTeamId' | 'awayTeamId' | 'final' | 'tape'>): void => {
    out.push({
      id: `${c.gameKey}#${n++}`, gameKey: c.gameKey, year: c.year, day: c.day, playoff: c.playoff,
      homeTeamId: c.homeTeamId, awayTeamId: c.awayTeamId, final, tape: real ? 'real' : 'reenact', ...m,
    })
  }
  let lastShotDanger = 0
  // the winning goal: the losing side's total + 1 (regulation or overtime)
  const gwgIndex = c.decidedBy === 'shootout' ? -1 : (homeWon ? c.awayGoals : c.homeGoals) + 1
  const shutoutHome = c.awayGoals === 0 // the home goalie kept one
  const shutoutAway = c.homeGoals === 0
  let shutoutBest: { e: Extract<GameEvent, { type: 'save' }>; danger: number; homeSide: boolean } | null = null
  for (const e of stream) {
    if (e.type === 'shot') {
      lastShotDanger = e.danger
      continue
    }
    if (e.type === 'save') {
      const goalieHome = c.isHomePlayer(e.goalie as string)
      const lead = goalieHome ? score.home - score.away : score.away - score.home
      if (e.period === 3 && e.t >= LATE_S && lead === 1 && lastShotDanger >= 0.75 && (goalieHome ? homeWon : !homeWon)) {
        push({ kind: 'lateSave', score: base('lateSave', goalieHome) + BONUS.lateClose, period: e.period, t: e.t, homeSide: goalieHome, playerId: e.goalie as string, scoreAfter: { ...score } })
      }
      if ((goalieHome ? shutoutHome : shutoutAway) && e.period <= 3 && (!shutoutBest || lastShotDanger > shutoutBest.danger)) {
        shutoutBest = { e, danger: lastShotDanger, homeSide: goalieHome }
      }
      continue
    }
    if (e.type === 'goal' && !nominalGoal(e)) {
      const sc = e.scorer as string
      const homeSide = c.isHomePlayer(sc)
      const before = { ...score }
      if (homeSide) score.home++
      else score.away++
      const goalNo = homeSide ? score.home : score.away
      const t = (tonight.get(sc) ?? 0) + 1
      tonight.set(sc, t)
      const night = nights.get(sc) ?? []
      nights.set(sc, night)
      night.push({ n: t, period: e.period, t: e.t, strength: e.strength, assists: e.assists.map((a) => a as string), scoreAfter: { ...score } })
      // An empty-netter alone is not worth re-creating (the net was empty because of a game we did not play): real tape only.
      // The one that made a hat trick is: his night is the moment, and the re-creation plays the last minute with the net empty.
      if (e.strength === 'en' && !real && t !== 3) continue
      const isGwg = goalNo === gwgIndex && (homeSide ? homeWon : !homeWon)
      const tiedNow = score.home === score.away
      const lateClose = e.period === 3 && e.t >= LATE_CLOSE_S && Math.abs(before.home - before.away) <= 1
      const common = { period: e.period, t: e.t, homeSide, playerId: sc, assists: e.assists.map((a) => a as string), strength: e.strength, scoreAfter: { ...score }, tonight: t }
      const cands: Array<{ kind: MomentKind; number?: number }> = []
      if (c.isGoalie?.(sc)) cands.push({ kind: 'goalieGoal' })
      if (e.period > 3 && isGwg) cands.push({ kind: 'otWinner' })
      if (e.period === 3 && e.t >= LATE_CLOSE_S && isGwg && before.home === before.away) cands.push({ kind: 'lateWinner' })
      if (e.period === 3 && e.t >= LATE_CLOSE_S && tiedNow) cands.push({ kind: 'lateEqualizer' })
      if (t === 3) cands.push({ kind: 'hatTrick' })
      const seasonNo = c.seasonGoalsBefore(sc) + t
      if (seasonNo === 50 && !c.playoff) cands.push({ kind: 'fiftieth', number: 50 })
      const careerBefore = c.careerGoalsBefore(sc)
      if (careerBefore !== null) {
        const no = careerBefore + t
        if (no >= 100 && no % 100 === 0) cands.push({ kind: 'careerHundred', number: no })
      }
      if (t === 1 && !c.isGoalie?.(sc) && c.canClaimFirst(sc, careerBefore ?? 0)) cands.push({ kind: 'firstGoal', number: 1 })
      if (e.strength === 'sh') cands.push({ kind: 'shorthanded' })
      if (cands.length === 0) continue
      // one moment per goal: the biggest reason to show it
      cands.sort((a, b) => MOMENT_BASE[b.kind] - MOMENT_BASE[a.kind])
      const top = cands[0]!
      push({ kind: top.kind, score: base(top.kind, homeSide) + (lateClose ? BONUS.lateClose : 0), ...common, ...(t === 3 ? { goals: night } : {}), ...(top.number !== undefined ? { number: top.number } : {}) })
      continue
    }
    if (!real) continue
    if (e.type === 'hit' && (e.force ?? 0) >= 0.85 && e.knockdown) {
      const homeSide = c.isHomePlayer(e.by as string)
      push({ kind: 'bigHit', score: base('bigHit', homeSide), period: e.period, t: e.t, homeSide, playerId: e.by as string, otherId: e.on as string, scoreAfter: { ...score } })
      continue
    }
    if (e.type === 'fight') {
      push({ kind: 'fight', score: base('fight', true), period: e.period, t: e.t, homeSide: true, playerId: e.home as string, otherId: e.away as string, scoreAfter: { ...score } })
    }
  }
  if (shutoutBest && shutoutBest.danger >= 0.5) {
    const s = shutoutBest
    push({ kind: 'shutoutSave', score: base('shutoutSave', s.homeSide), period: s.e.period, t: s.e.t, homeSide: s.homeSide, playerId: s.e.goalie as string, scoreAfter: { home: c.homeGoals, away: c.awayGoals } })
  }
  return out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
}

const byScore = (a: HighlightMoment, b: HighlightMoment): number => b.score - a.score || (a.id < b.id ? -1 : 1)

/** Today's posts: the league's best moment over DAILY_FLOOR, and the user's club's best over USER_FLOOR if it is another one. */
export function pickDaily(moments: readonly HighlightMoment[], userTeamId: string): HighlightMoment[] {
  const sorted = [...moments].sort(byScore)
  const out: HighlightMoment[] = []
  const best = sorted[0]
  if (best && best.score >= DAILY_FLOOR) out.push(best)
  const mine = sorted.find((m) => m.homeTeamId === userTeamId || m.awayTeamId === userTeamId)
  if (mine && mine !== best && mine.score >= USER_FLOOR) out.push(mine)
  return out
}

/** At most this many of one kind in a Top 5 (four first goals in a row is a list, not a show). */
export const TOP5_PER_KIND = 2

/**
 * The week's Top 5: best scores first, no game twice, no man twice, no kind more than TOP5_PER_KIND times. Ties
 * break on the later day, then the id, so the list is the same on every run. Ranked 5 → 1 when shown; returned 1 first.
 */
export function pickTop5(moments: readonly HighlightMoment[], size = TOP5_SIZE): HighlightMoment[] {
  const out: HighlightMoment[] = []
  const games = new Set<string>()
  const men = new Set<string>()
  const kinds = new Map<string, number>()
  for (const m of [...moments].sort((a, b) => b.score - a.score || b.day - a.day || (a.id < b.id ? -1 : 1))) {
    if (out.length >= size) break
    if (games.has(m.gameKey) || men.has(m.playerId) || (kinds.get(m.kind) ?? 0) >= TOP5_PER_KIND) continue
    games.add(m.gameKey)
    men.add(m.playerId)
    kinds.set(m.kind, (kinds.get(m.kind) ?? 0) + 1)
    out.push(m)
  }
  return out
}
