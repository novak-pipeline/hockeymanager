/**
 * PRODUCTION VALUE — what a man has shown, turned into the overall a trade
 * desk would price him at (docs/VALUE.md §2). Pure; the Career feeds it the
 * season accumulators once a day and installs the answer with
 * `setProductionRead` (trades.ts).
 *
 * Read BY RANK, not by a table: his points pace (a goalie's save rate) is
 * placed among the league's regulars at his position, and his production
 * overall is the rating of the regular at the same rank. So it calibrates
 * itself to whatever the league scores: a 57-point pace is a top-quarter
 * forward in a league that plays like the NHL, and it reads as one.
 *
 * Sample size is the guard against a hot month: this season counts in full,
 * last season at {@link LAST_SEASON_SHARE}, and the weight production gets in
 * the value (trades.ts `productionWeight`) grows with the games behind it.
 * A DEFENCEMAN IS READ TWICE (2026-12-27): by his points, and by the job points
 * do not show (penalty-kill time, minutes, and goals for and against with him on
 * the ice next to his own club's average). How much each read counts follows
 * the kind of defenceman he is ({@link offenceShare}). On points alone a
 * stay-at-home man was marked down every year for doing his job. Forwards keep
 * the one read: measured on a full league, theirs shows no such tilt.
 *
 * Role is evidence too: the coach's minutes (top six, top four, the first
 * power-play unit, the kill) nudge the read, because they are the staff's own
 * verdict on him, watched every night.
 */
import type { CompositeRatings, Position } from '@domain'
import type { ProductionRead } from './trades'
import { PER_82 } from '@engine/league/seasonLength'

/** Last season counts this much of a game played this season. */
export const LAST_SEASON_SHARE = 0.6
/** Fewest effective games before a skater has a read at all. */
export const MIN_READ_GAMES = 8
/** Effective games that put a skater in the reference population. */
export const REGULAR_GAMES = 25
/** A goalie's season is noisier than a skater's: his games count for this much. */
export const GOALIE_GAME_SHARE = 0.6
/** Effective shots against that put a goalie in the reference population. */
export const REGULAR_SHOTS = 400

export interface ProductionLine {
  /** NHL games, points, TOI (seconds) and special-teams TOI this season. */
  gp: number
  pts: number
  toi: number
  ppToi: number
  pkToi: number
  saves: number
  shotsAgainst: number
  plusMinus?: number
}

export interface ProductionInput {
  id: string
  position: Position
  /** Rated overall (true ratings: the population is read, never shown). */
  ovr: number
  teamId: string | null
  /** Defencemen: how far his defending outruns his attacking (rating points).
   *  Absent: he is read on points alone. */
  defenceTilt?: number
  now: ProductionLine
  /** His last NHL season, when there is one. */
  last: { gp: number; pts: number; saves: number; shotsAgainst: number } | null
}

type Group = 'F' | 'D' | 'G'
const groupOf = (p: Position): Group => (p === 'G' ? 'G' : p === 'D' ? 'D' : 'F')

/** Rank of `x` in an ascending array, as a 0..1 quantile (ties split). */
function quantile(sorted: number[], x: number): number {
  let lo = 0
  let eq = 0
  for (const v of sorted) {
    if (v < x) lo++
    else if (v === x) eq++
  }
  return sorted.length ? (lo + eq / 2) / sorted.length : 0.5
}

/** The value at quantile q of an ascending array, interpolated. */
function atQuantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0
  const pos = Math.max(0, Math.min(1, q)) * (sorted.length - 1)
  const i = Math.floor(pos)
  const f = pos - i
  return sorted[i]! + ((sorted[Math.min(sorted.length - 1, i + 1)]! - sorted[i]!) * f)
}

/** Games this season before a man's defending is read in full. */
const DEFENCE_FULL_GAMES = 40
/** The market pays a shade less for defending than for points (overall points).
 *  It also keeps the blue line's total where it was: taking the better of two
 *  reads would otherwise lift every defenceman. */
const DEFENCE_DISCOUNT = 1
/** Defending shows up in the numbers half as well as scoring does; the rest is
 *  what the scouts see, so the read moves him half way off his ratings. */
const DEFENCE_TRUST = 0.5
/** What his defending is ranked on: the kill, the minutes, the goals. */
const DEFENCE_MIX = { pk: 0.35, toi: 0.35, goals: 0.3 } as const

/** A defenceman's defending less his attacking, on the weights the overall uses. */
export const defenceTilt = (c: CompositeRatings): number =>
  (0.3 * c.defensiveZone + 0.15 * c.takeaway + 0.12 * c.blocking) / 0.57 - (0.13 * c.playmaking + 0.12 * c.scoring) / 0.25

/** How much of a defenceman's read is his points: 0.2 for a pure shutdown man
 *  to 0.8 for a pure puck-mover, half for the league's middle man. */
export const offenceShare = (tilt: number, leagueMean: number): number =>
  Math.max(0.2, Math.min(0.8, 0.5 - (tilt - leagueMean) / 50))

const mean = (xs: number[]): number => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0)

/** Each defenceman's defending as an overall, by rank among the regulars. */
function defenceReads(inputs: ReadonlyArray<ProductionInput>, regulars: ReadonlySet<string>, ovrs: number[]): Map<string, number> {
  const out = new Map<string, number>()
  const club = new Map<string, number[]>()
  for (const p of inputs) {
    if (!p.teamId || p.position === 'G' || p.now.gp < 1) continue
    const xs = club.get(p.teamId) ?? []
    xs.push((p.now.plusMinus ?? 0) / p.now.gp)
    club.set(p.teamId, xs)
  }
  const clubMean = new Map([...club].map(([t, xs]) => [t, mean(xs)]))
  const men = inputs.filter((p) => p.position === 'D' && p.now.gp >= MIN_READ_GAMES).map((p) => ({
    p,
    pk: p.now.pkToi / p.now.gp,
    toi: p.now.toi / p.now.gp,
    goals: (p.now.plusMinus ?? 0) / p.now.gp - (clubMean.get(p.teamId ?? '') ?? 0),
  }))
  const ref = men.filter((m) => regulars.has(m.p.id))
  if (ref.length < 12) return out
  const sorted = (f: (m: (typeof men)[number]) => number): number[] => ref.map(f).sort((a, b) => a - b)
  const pk = sorted((m) => m.pk)
  const toi = sorted((m) => m.toi)
  const goals = sorted((m) => m.goals)
  const score = (m: (typeof men)[number]): number =>
    DEFENCE_MIX.pk * quantile(pk, m.pk) + DEFENCE_MIX.toi * quantile(toi, m.toi) + DEFENCE_MIX.goals * quantile(goals, m.goals)
  const scores = sorted(score)
  for (const m of men) {
    const read = atQuantile(ovrs, quantile(scores, score(m)))
    out.set(m.p.id, m.p.ovr + (read - m.p.ovr) * Math.min(1, m.p.now.gp / DEFENCE_FULL_GAMES) * DEFENCE_TRUST)
  }
  return out
}

const fmtSv = (v: number): string => v.toFixed(3).replace(/^0/, '')

/**
 * Every NHL player's production read, keyed by id. Players without enough of a
 * record (a rookie in October, a man just up from the farm) are absent: their
 * ratings are all there is to go on.
 */
export function buildProductionReads(inputs: ReadonlyArray<ProductionInput>): Map<string, ProductionRead> {
  const out = new Map<string, ProductionRead>()

  // Skater pace and goalie save rate, each on its blended sample.
  const rows = inputs.map((p) => {
    const g = groupOf(p.position)
    const lastGp = p.last?.gp ?? 0
    const games = p.now.gp + LAST_SEASON_SHARE * lastGp
    if (g === 'G') {
      const sa = p.now.shotsAgainst + LAST_SEASON_SHARE * (p.last?.shotsAgainst ?? 0)
      const sv = p.now.saves + LAST_SEASON_SHARE * (p.last?.saves ?? 0)
      return { p, g, games, metric: sa > 0 ? sv / sa : 0, sample: sa }
    }
    const pts = p.now.pts + LAST_SEASON_SHARE * (p.last?.pts ?? 0)
    return { p, g, games, metric: games > 0 ? (pts / games) * PER_82 : 0 /* points per 82: a rate convention, not the season length */, sample: games }
  })

  // The reference population per group: regulars, their metric and ratings.
  const pop: Record<Group, { metric: number[]; ovr: number[] }> = { F: { metric: [], ovr: [] }, D: { metric: [], ovr: [] }, G: { metric: [], ovr: [] } }
  for (const r of rows) {
    const regular = r.g === 'G' ? r.sample >= REGULAR_SHOTS : r.sample >= REGULAR_GAMES
    if (!regular) continue
    pop[r.g].metric.push(r.metric)
    pop[r.g].ovr.push(r.p.ovr)
  }
  for (const g of ['F', 'D', 'G'] as const) {
    pop[g].metric.sort((a, b) => a - b)
    pop[g].ovr.sort((a, b) => a - b)
  }

  const regularD = rows.filter((r) => r.g === 'D' && r.sample >= REGULAR_GAMES)
  const defence = defenceReads(inputs, new Set(regularD.map((r) => r.p.id)), pop.D.ovr)
  const meanTilt = mean(regularD.flatMap((r) => (r.p.defenceTilt === undefined ? [] : [r.p.defenceTilt])))

  // The coach's minutes: rank by TOI per game within team and group.
  const byTeam = new Map<string, Array<{ id: string; g: Group; toiPg: number }>>()
  for (const p of inputs) {
    if (!p.teamId || p.now.gp < 10) continue
    const list = byTeam.get(p.teamId) ?? []
    list.push({ id: p.id, g: groupOf(p.position), toiPg: p.now.toi / p.now.gp })
    byTeam.set(p.teamId, list)
  }
  const toiRank = new Map<string, number>()
  for (const list of byTeam.values()) {
    for (const g of ['F', 'D', 'G'] as const) {
      list.filter((e) => e.g === g).sort((a, b) => b.toiPg - a.toiPg).forEach((e, i) => toiRank.set(e.id, i + 1))
    }
  }

  for (const r of rows) {
    const { p, g } = r
    const minGames = g === 'G' ? MIN_READ_GAMES / GOALIE_GAME_SHARE : MIN_READ_GAMES
    if (r.games < minGames || pop[g].metric.length < 12) continue
    let prodOvr = atQuantile(pop[g].ovr, quantile(pop[g].metric, r.metric))
    const notes: Array<{ label: string; tone: 'up' | 'down' | 'flat' }> = []
    const rank = toiRank.get(p.id)
    if (g !== 'G' && p.now.gp >= 10) {
      // Minutes are the staff's verdict, seen every night.
      if (g === 'F') {
        if (rank !== undefined && rank <= 3) { prodOvr += 1.5; notes.push({ label: 'First-line minutes', tone: 'up' }) }
        else if (rank !== undefined && rank <= 6) { prodOvr += 1; notes.push({ label: 'Top-six minutes', tone: 'up' }) }
        else if (rank !== undefined && rank > 9) prodOvr -= 1
      } else {
        if (rank !== undefined && rank <= 2) { prodOvr += 1.5; notes.push({ label: 'Top-pair minutes', tone: 'up' }) }
        else if (rank !== undefined && rank <= 4) { prodOvr += 0.8; notes.push({ label: 'Top-four minutes', tone: 'up' }) }
        else if (rank !== undefined && rank > 6) prodOvr -= 1
      }
      if (p.now.ppToi / p.now.gp >= 100) { prodOvr += 0.7; notes.push({ label: 'Runs a power-play unit', tone: 'up' }) }
      if (p.now.pkToi / p.now.gp >= 80) { prodOvr += 0.4; notes.push({ label: 'Kills penalties', tone: 'up' }) }
    }
    // A defenceman is paid for what he does best: his defending can lift the
    // share of the read that is not points, never drag a puck-mover under them.
    if (g === 'D' && p.defenceTilt !== undefined) {
      const share = offenceShare(p.defenceTilt, meanTilt)
      // Too few games to judge his defending: his ratings stand in for it.
      const def = defence.get(p.id) ?? p.ovr
      if (share < 0.5 && defence.has(p.id) && def > p.ovr && def >= prodOvr + 3) notes.push({ label: 'Does his work without the puck', tone: 'up' })
      prodOvr = share * prodOvr + (1 - share) * Math.max(prodOvr, def - DEFENCE_DISCOUNT)
    }
    const diff = prodOvr - p.ovr
    const tone: 'up' | 'down' | 'flat' = diff >= 2 ? 'up' : diff <= -2 ? 'down' : 'flat'
    if (g === 'G') {
      const nowSv = p.now.shotsAgainst > 0 ? p.now.saves / p.now.shotsAgainst : null
      if (nowSv !== null && p.now.gp >= 5) notes.unshift({ label: `${fmtSv(nowSv)} save percentage in ${p.now.gp} GP`, tone })
      else if (p.last && p.last.shotsAgainst > 0) notes.unshift({ label: `${fmtSv(p.last.saves / p.last.shotsAgainst)} last season`, tone })
    } else if (p.now.gp >= 5) {
      notes.unshift({ label: `${p.now.pts} pts in ${p.now.gp} GP`, tone })
    } else if (p.last && p.last.gp > 0) {
      notes.unshift({ label: `${p.last.pts} pts in ${p.last.gp} GP last season`, tone })
    }
    out.set(p.id, {
      prodOvr,
      games: g === 'G' ? r.games * GOALIE_GAME_SHARE : r.games,
      notes,
    })
  }
  return out
}
