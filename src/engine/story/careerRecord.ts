/**
 * CAREER RECORD: one man's career, season by season and in total, from every place the game keeps it.
 *
 * Three books hold a career: the source database (`careerHistory`, before the save), the seasons this save has
 * filed (`stats`), and the season being played (the live totals). This module is the ONE join of the three; the
 * profile table, the biography, the Hall, the record boards and anything else that needs "what has he done" read
 * it from here, so no season is missing in one place and counted twice in another.
 *
 * What it promises:
 *  - a season the save played always wins over a database row for the same year and league;
 *  - a line in the top league names a club of the top league: a man filed under the farm club, or under nobody
 *    because his deal had run out, is given the club he played for when the record can prove it, else none;
 *  - a season the database does not have is reported as a gap, never read as a season he did not play.
 *
 * Pure: no clock, no dice, no state.
 */
import type { Player, SeasonStats } from '@domain/player'

export interface CareerLine {
  gamesPlayed: number
  goals: number
  assists: number
  points: number
  plusMinus: number
  penaltyMinutes: number
  wins: number
  losses: number
  shutouts: number
  saves: number
  shotsAgainst: number
  goalsAgainst: number
}

export interface CareerSeason extends CareerLine {
  /** The season's START year. */
  year: number
  /** The league this save plays, as against the farm, junior or another country's. */
  top: boolean
  /** The database's name for the league, or 'farm'. Absent on a top-league season. */
  league?: string
  /** Full club name; absent when nothing on record says who he played for. */
  club?: string
  teamId?: string
  source: 'database' | 'save' | 'live'
  /** Goalie minutes, when the row carries them (database rows). */
  minutes?: number
  /** The filed season behind a 'save' row, for the columns only the save keeps. */
  filed?: SeasonStats
  /** More than one club that season: what he did for each, in order. */
  split?: ClubShare[]
}

/** What a man did for one club in one season. */
export interface ClubShare {
  teamId: string
  gamesPlayed: number
  goals: number
  assists: number
  wins: number
  shutouts: number
}

export interface CareerRecordCtx {
  /** The top league's label in the database histories, null when they do not cover it. */
  label: string | null
  /** The save's current season (start year). */
  year: number
  nameOf: (teamId: string) => string | undefined
  /** A database club name to a club of this world, exact name only. */
  teamIdOf?: (club: string) => string | undefined
  /** The top-league club behind any club id: itself, or a farm club's parent. Null for anybody else's. */
  topClubOf: (teamId: string) => string | null
  /** The club a man retired from, which his last filed season does not know. */
  retiredFrom?: (playerId: string) => string | undefined
  /**
   * Seasons filed before the save counted games per club carry the club he belonged to AFTER that summer's moves.
   * Another book may know better: the club he finished the season with, null when he moved and nobody knows from
   * where, undefined when he did not move and the filing stands.
   */
  clubIn?: (playerId: string, year: number) => string | null | undefined
  /** The season in progress, or just finished and not yet filed. */
  live?: (p: Player) => CareerSeason[]
}

const goalsOf = (s: SeasonStats): number => s.ev.goals + s.pp.goals + s.pk.goals
const assistsOf = (s: SeasonStats): number => s.ev.assists + s.pp.assists + s.pk.assists

/** The top-league club a filed season belongs to, when the record can prove one. */
export function clubOfSeason(p: Player, s: SeasonStats, ctx: Pick<CareerRecordCtx, 'topClubOf' | 'retiredFrom' | 'clubIn'>): string | null {
  const direct = ctx.topClubOf(s.teamId)
  if (s.clubs) return direct // counted game by game: proven
  const id = p.id as string
  if (p.retiredYear === s.season) {
    const last = ctx.retiredFrom?.(id)
    if (last) return ctx.topClubOf(last)
  }
  const said = ctx.clubIn?.(id, s.season)
  return said === undefined ? direct : said === null ? null : ctx.topClubOf(said)
}

/** Every season on his record, oldest first; in one year the top league comes last (he finished there). */
export function careerSeasons(p: Player, ctx: CareerRecordCtx): CareerSeason[] {
  const out: CareerSeason[] = []
  const played = new Set<string>()
  for (const s of p.stats) {
    if (s.gamesPlayed <= 0) continue
    const top = s.league !== 'ahl'
    const g = goalsOf(s), a = assistsOf(s)
    const teamId = top ? clubOfSeason(p, s, ctx) : ctx.nameOf(s.teamId) !== undefined ? s.teamId : null
    const club = teamId ? ctx.nameOf(teamId) : undefined
    played.add(`${s.season}|${top}`)
    out.push({
      year: s.season, top, source: 'save', ...(top ? {} : { league: 'farm' }),
      ...(teamId && club ? { teamId, club } : {}),
      gamesPlayed: s.gamesPlayed, goals: g, assists: a, points: g + a, plusMinus: s.plusMinus, penaltyMinutes: s.penaltyMinutes,
      wins: s.wins ?? 0, losses: s.losses ?? 0, shutouts: s.shutouts, saves: s.saves, shotsAgainst: s.shotsAgainst, goalsAgainst: s.goalsAgainst,
      filed: s, ...(s.clubs && s.clubs.length > 1 ? { split: s.clubs } : {}),
    })
  }
  for (const h of p.careerHistory ?? []) {
    if (h.gamesPlayed <= 0) continue
    const top = ctx.label !== null && h.league === ctx.label
    if (top && played.has(`${h.year}|true`)) continue // the save played that one
    const teamId = ctx.teamIdOf?.(h.club)
    out.push({
      year: h.year, top, source: 'database', club: h.club, ...(teamId ? { teamId } : {}), ...(top ? {} : { league: h.league }),
      gamesPlayed: h.gamesPlayed, goals: h.goals, assists: h.assists, points: h.goals + h.assists, plusMinus: h.plusMinus,
      penaltyMinutes: h.penaltyMinutes, wins: h.wins, losses: h.losses + h.otLosses, shutouts: h.shutouts,
      saves: h.saves, shotsAgainst: h.saves + h.goalsAgainst, goalsAgainst: h.goalsAgainst, minutes: h.minutes,
    })
  }
  for (const l of ctx.live?.(p) ?? []) {
    // filed already: the live totals are the same games a second time
    if (l.gamesPlayed <= 0 || out.some((x) => x.year === l.year && x.top === l.top && (l.top || (x.league === 'farm') === (l.league === 'farm')))) continue
    out.push(l)
  }
  return out.sort((a, b) => a.year - b.year || Number(a.top) - Number(b.top))
}

export interface CareerTotals extends CareerLine {
  seasons: number
}

/** Add seasons up. Two clubs in one year is one season. */
export function sumSeasons(rows: readonly CareerSeason[]): CareerTotals {
  const t: CareerTotals = {
    seasons: new Set(rows.map((r) => r.year)).size, gamesPlayed: 0, goals: 0, assists: 0, points: 0, plusMinus: 0,
    penaltyMinutes: 0, wins: 0, losses: 0, shutouts: 0, saves: 0, shotsAgainst: 0, goalsAgainst: 0,
  }
  for (const r of rows) {
    t.gamesPlayed += r.gamesPlayed; t.goals += r.goals; t.assists += r.assists; t.points += r.points
    t.plusMinus += r.plusMinus; t.penaltyMinutes += r.penaltyMinutes; t.wins += r.wins; t.losses += r.losses
    t.shutouts += r.shutouts; t.saves += r.saves; t.shotsAgainst += r.shotsAgainst; t.goalsAgainst += r.goalsAgainst
  }
  return t
}

/** His clubs in the top league, in order, with what he did for each. */
export interface ClubSpell {
  teamId?: string
  club: string
  from: number
  to: number
  seasons: number
  gamesPlayed: number
  goals: number
  points: number
  wins: number
  shutouts: number
}

export function clubSpells(rows: readonly CareerSeason[], nameOf: (teamId: string) => string | undefined): ClubSpell[] {
  const out = new Map<string, ClubSpell & { years: Set<number> }>()
  const add = (club: string, teamId: string | undefined, year: number, l: { gamesPlayed: number; goals: number; points: number; wins: number; shutouts: number }): void => {
    const e = out.get(club) ?? { club, ...(teamId ? { teamId } : {}), from: year, to: year, seasons: 0, gamesPlayed: 0, goals: 0, points: 0, wins: 0, shutouts: 0, years: new Set<number>() }
    e.from = Math.min(e.from, year); e.to = Math.max(e.to, year)
    e.years.add(year)
    e.gamesPlayed += l.gamesPlayed; e.goals += l.goals; e.points += l.points; e.wins += l.wins; e.shutouts += l.shutouts
    out.set(club, e)
  }
  for (const r of rows) {
    if (!r.top) continue
    if (r.split) {
      for (const s of r.split) {
        const club = nameOf(s.teamId)
        if (club) add(club, s.teamId, r.year, { ...s, points: s.goals + s.assists })
      }
    } else if (r.club) add(r.club, r.teamId, r.year, r)
  }
  return [...out.values()].map(({ years, ...e }) => ({ ...e, seasons: years.size })).sort((a, b) => a.from - b.from || a.to - b.to)
}

/** A filed season cut by club; one share when he played it all in one place. */
export function clubShares(s: SeasonStats): ClubShare[] {
  if (s.clubs && s.clubs.length > 0) return s.clubs
  return [{ teamId: s.teamId, gamesPlayed: s.gamesPlayed, goals: goalsOf(s), assists: assistsOf(s), wins: s.wins ?? 0, shutouts: s.shutouts }]
}

/**
 * The seasons nobody has: after the database's last one and before the save's first. A database that stops in the
 * spring of 2025 under a save that opens in the autumn of 2026 has lost 2025-26 for every man in it.
 */
export function missingSeasons(players: Iterable<Player>, saveFirstYear: number): number[] {
  let last = -Infinity
  for (const p of players) for (const h of p.careerHistory ?? []) if (h.year < saveFirstYear && h.year > last) last = h.year
  const out: number[] = []
  if (Number.isFinite(last)) for (let y = last + 1; y < saveFirstYear; y++) out.push(y)
  return out
}

/** The missing seasons that fall inside this man's career: he played before, and was still about after. */
export function gapsIn(rows: readonly CareerSeason[], missing: readonly number[]): number[] {
  return missing.filter((y) => rows.some((r) => r.year < y && r.year >= y - 2) && rows.some((r) => r.year > y))
}
