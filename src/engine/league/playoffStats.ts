/**
 * PLAYOFF STATISTICS — the spring's own stat book, kept apart from the regular
 * season (docs/PLAYOFFS.md §5). PURE: the career layer hands each playoff
 * game's outcome in, with who dressed for whom, and this module counts.
 *
 * Skaters: GP, G, A, +/-, PIM, PPG, SHG, GWG, OTG, shots, TOI. Goalies: GP,
 * W, L, saves, shots against, goals against, shutouts, TOI. A goalie's
 * decision follows the regular-season rule (creditExtraStats): the man with
 * the most ice time on each side takes the W or the L, and a win with no goal
 * against him is a shutout.
 *
 * The book is JSON-safe (plain records) and saved verbatim. Past springs are
 * kept as compact arrays, newest first, the last PAST_SPRINGS_KEPT of them.
 */
import type { GameOutcome } from '@engine/shared/outcome'
import type { GameStream } from '@domain'

export const PAST_SPRINGS_KEPT = 10

export interface PlayoffStatLine {
  id: string
  name: string
  teamId: string
  pos: string
  gp: number
  g: number
  a: number
  pm: number
  pim: number
  ppg: number
  shg: number
  gwg: number
  otg: number
  shots: number
  /** Seconds. */
  toi: number
  // Goalies (0 for skaters).
  w: number
  l: number
  sa: number
  sv: number
  ga: number
  so: number
}

export interface PlayoffStatBook {
  /** The spring the live lines belong to. */
  year: number
  lines: Record<string, PlayoffStatLine>
  /** Earlier springs, newest first. */
  past: Array<{ year: number; lines: PlayoffStatLine[] }>
  /** Springs that have dropped off `past`, added up per man, so a long career keeps its playoff totals. Optional/additive. */
  older?: Record<string, PlayoffCareerSum>
}

export interface PlayoffCareerSum { springs: number; gp: number; g: number; a: number; w: number; so: number }

/** One player's line in one game, as the engines report it (GamePlayerStat's shape). */
export interface PlayoffGameStat {
  goals: number
  assists: number
  shots: number
  penaltyMinutes: number
  toi: number
  saves: number
  shotsAgainst: number
  goalsAgainst: number
  plusMinus: number
}

export interface PlayoffGameInput {
  /** The goalies of record and the starters taken out (shared/goalieHook.ts); absent on older records. */
  decision?: GameOutcome['decision']
  hooks?: GameOutcome['hooks']
  homeTeamId: string
  awayTeamId: string
  homeGoals: number
  awayGoals: number
  decidedBy: 'regulation' | 'overtime' | 'shootout'
  stream: GameStream
  playerStats: ReadonlyMap<string, PlayoffGameStat>
}

export interface PlayoffPlayerInfo {
  name: string
  pos: string
  /** The club he dressed for tonight; null when he belongs to neither side. */
  teamId: string | null
}

export function emptyPlayoffStatBook(year: number): PlayoffStatBook {
  return { year, lines: {}, past: [] }
}

/** A new spring opens: last spring's lines go to the archive, the live book starts empty. */
export function openPlayoffSpring(book: PlayoffStatBook, year: number): void {
  if (book.year === year) return
  const done = Object.values(book.lines)
  if (done.length > 0) {
    book.past = [{ year: book.year, lines: done }, ...book.past.filter((p) => p.year !== book.year)]
    for (const spring of book.past.splice(PAST_SPRINGS_KEPT)) {
      const older = (book.older ??= {})
      for (const l of spring.lines) {
        if (l.gp <= 0) continue
        const s = (older[l.id] ??= { springs: 0, gp: 0, g: 0, a: 0, w: 0, so: 0 })
        s.springs++; s.gp += l.gp; s.g += l.g; s.a += l.a; s.w += l.w; s.so += l.so
      }
    }
  }
  book.year = year
  book.lines = {}
}

/** Goals in the order they went in. */
function goalsInOrder(stream: GameStream): Array<{ scorer: string; strength: string; period: number }> {
  const out: Array<{ scorer: string; strength: string; period: number; t: number; i: number }> = []
  stream.forEach((e, i) => {
    if (e.type === 'goal') out.push({ scorer: e.scorer as string, strength: e.strength, period: e.period, t: e.t, i })
  })
  out.sort((a, b) => a.period - b.period || a.t - b.t || a.i - b.i)
  return out
}

/** Who won it: the game-winning goal (the winner's goal one past the loser's
 *  final total) and the period the game ended in (4 = first overtime). */
export function playoffGameDecider(
  game: Pick<PlayoffGameInput, 'homeTeamId' | 'awayTeamId' | 'homeGoals' | 'awayGoals' | 'stream'>,
  teamOf: (playerId: string) => string | null,
): { gwgScorerId: string | null; finalPeriod: number } {
  const goals = goalsInOrder(game.stream)
  const finalPeriod = Math.max(3, ...goals.map((g) => g.period))
  if (game.homeGoals === game.awayGoals) return { gwgScorerId: null, finalPeriod }
  const winner = game.homeGoals > game.awayGoals ? game.homeTeamId : game.awayTeamId
  const loserGoals = Math.min(game.homeGoals, game.awayGoals)
  let n = 0
  for (const g of goals) {
    if (teamOf(g.scorer) !== winner) continue
    n++
    if (n === loserGoals + 1) return { gwgScorerId: g.scorer, finalPeriod }
  }
  return { gwgScorerId: null, finalPeriod }
}

/** Count one playoff game into the live book. */
export function recordPlayoffGame(
  book: PlayoffStatBook,
  game: PlayoffGameInput,
  info: (playerId: string) => PlayoffPlayerInfo | null,
): void {
  const lineOf = (pid: string, p: PlayoffPlayerInfo, teamId: string): PlayoffStatLine => {
    const cur = book.lines[pid]
    if (cur) {
      cur.teamId = teamId
      return cur
    }
    const fresh: PlayoffStatLine = {
      id: pid, name: p.name, teamId, pos: p.pos,
      gp: 0, g: 0, a: 0, pm: 0, pim: 0, ppg: 0, shg: 0, gwg: 0, otg: 0, shots: 0, toi: 0,
      w: 0, l: 0, sa: 0, sv: 0, ga: 0, so: 0,
    }
    book.lines[pid] = fresh
    return fresh
  }
  const teamOf = (pid: string): string | null => info(pid)?.teamId ?? null

  // Goalie of record per side: most ice time among those who faced a shot.
  const keeper: Record<string, { id: string; toi: number } | undefined> = {}
  for (const [pid, s] of game.playerStats) {
    const p = info(pid)
    if (!p || !p.teamId) continue
    if (s.toi <= 0 && s.shotsAgainst <= 0) continue
    const line = lineOf(pid, p, p.teamId)
    line.gp++
    line.g += s.goals
    line.a += s.assists
    line.pim += s.penaltyMinutes
    line.shots += s.shots
    line.toi += s.toi
    if (p.pos === 'G') {
      line.sa += s.shotsAgainst
      line.sv += s.saves
      line.ga += s.goalsAgainst
      if (s.shotsAgainst > 0) {
        const best = keeper[p.teamId]
        if (!best || s.toi > best.toi) keeper[p.teamId] = { id: pid, toi: s.toi }
      }
    } else {
      line.pm += s.plusMinus
    }
  }

  // (the engine names the goalies of record; a starter taken out can still wear the loss)
  if (game.decision) for (const id of [game.decision.win, game.decision.loss]) {
    const p = info(id)
    if (p?.teamId && keeper[p.teamId]) keeper[p.teamId] = { id, toi: 0 }
  }

  for (const goal of goalsInOrder(game.stream)) {
    const line = book.lines[goal.scorer]
    if (!line) continue
    if (goal.strength === 'pp') line.ppg++
    else if (goal.strength === 'sh') line.shg++
  }

  const decider = playoffGameDecider(game, teamOf)
  if (decider.gwgScorerId && book.lines[decider.gwgScorerId]) {
    const line = book.lines[decider.gwgScorerId]!
    line.gwg++
    if (game.decidedBy === 'overtime') line.otg++
  }

  if (game.homeGoals !== game.awayGoals) {
    const winner = game.homeGoals > game.awayGoals ? game.homeTeamId : game.awayTeamId
    for (const side of [game.homeTeamId, game.awayTeamId]) {
      const k = keeper[side]
      if (!k) continue
      const line = book.lines[k.id]!
      if (side === winner) {
        line.w++
        if ((game.playerStats.get(k.id)?.goalsAgainst ?? 1) === 0 && !game.hooks?.some((h) => h.in === k.id)) line.so++
      } else {
        line.l++
      }
    }
  }
}

/** The lines of one spring: the live one, or an archived year. Null when the book has no such spring. */
export function playoffLinesFor(book: PlayoffStatBook, year: number): PlayoffStatLine[] | null {
  if (book.year === year) return Object.values(book.lines)
  return book.past.find((p) => p.year === year)?.lines ?? null
}

/** Every spring the book can show, newest first. */
export function playoffYearsIn(book: PlayoffStatBook): number[] {
  const years = new Set<number>()
  if (Object.keys(book.lines).length > 0) years.add(book.year)
  for (const p of book.past) years.add(p.year)
  return [...years].sort((a, b) => b - a)
}
