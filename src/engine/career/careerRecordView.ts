/**
 * The profile's career table: every season on a man's record in one list with the league beside it, his totals in the
 * league this save plays, what he did for each club, and the playoffs the save has seen. Built from the one career
 * join (story/careerRecord.ts), so the table, the biography above it and the Hall's plaque add up to the same numbers.
 */
import { clubSpells, gapsIn, sumSeasons, type CareerSeason } from '@engine/story/careerRecord'
import type { PlayoffStatBook, PlayoffStatLine } from '@engine/league/playoffStats'
import type { CareerRecordRowView, CareerRecordView, CareerPlayoffRowView } from './views'

export interface CareerRecordInputs {
  goalie: boolean
  rows: CareerSeason[]
  missing: readonly number[]
  /** What the table calls the top league and the farm league. */
  topName: string
  /** The league's name for the division his club was in that season, when it plays in two. */
  topNameIn?: (teamId: string, year: number) => string
  farmName: string
  nameOf: (teamId: string) => string | undefined
  honours: ReadonlyArray<{ year: number; award: string }>
  playoffs: CareerPlayoffRowView[]
  /** Springs older than the book keeps line by line, added up. */
  olderPlayoffs?: { springs: number; gamesPlayed: number; goals: number; assists: number; wins: number; shutouts: number }
  liveRating?: { year: number; value: number }
}

const pct = (saves: number, shots: number): number | null => (shots > 0 ? saves / shots : null)

export function buildCareerRecord(x: CareerRecordInputs): CareerRecordView | null {
  if (x.rows.length === 0) return null
  const honours = new Map<number, string[]>()
  for (const h of x.honours) honours.set(h.year, [...(honours.get(h.year) ?? []), h.award])
  // A season's trophies sit on the season's main line, not on every league he passed through that year.
  const mainOf = new Map<number, CareerSeason>()
  for (const r of x.rows) {
    const m = mainOf.get(r.year)
    if (!m || (r.top && !m.top) || (r.top === m.top && r.gamesPlayed > m.gamesPlayed)) mainOf.set(r.year, r)
  }
  const rows: CareerRecordRowView[] = x.rows.map((r) => {
    const f = r.filed
    const gp = r.gamesPlayed
    const minutes = r.minutes ?? (f ? (f.ev.timeOnIce + f.pp.timeOnIce + f.pk.timeOnIce) / 60 : 0)
    const won = mainOf.get(r.year) === r ? honours.get(r.year) : undefined
    const rating = f?.avgRating ?? (r.source === 'live' && r.top && x.liveRating?.year === r.year ? x.liveRating.value : undefined)
    return {
      year: r.year, league: r.top ? (r.teamId && x.topNameIn?.(r.teamId, r.year)) || x.topName : r.league === 'farm' ? x.farmName : r.league ?? '', top: r.top,
      ...(r.club ? { club: r.club } : {}), ...(r.teamId ? { teamId: r.teamId } : {}),
      ...(r.source === 'live' ? { live: true as const } : {}),
      gamesPlayed: gp, goals: r.goals, assists: r.assists, points: r.points, plusMinus: r.plusMinus, penaltyMinutes: r.penaltyMinutes,
      wins: r.wins, losses: r.losses, shutouts: r.shutouts, savePct: pct(r.saves, r.shotsAgainst),
      gaa: x.goalie ? (minutes > 0 ? (r.goalsAgainst * 60) / minutes : gp > 0 && r.shotsAgainst > 0 ? r.goalsAgainst / gp : null) : null,
      ...(f && r.top && !x.goalie && gp > 0 ? {
        toiPerGame: Math.round((f.ev.timeOnIce + f.pp.timeOnIce + f.pk.timeOnIce) / gp),
        ppPoints: f.pp.goals + f.pp.assists, shPoints: f.pk.goals + f.pk.assists,
      } : {}),
      ...(rating !== undefined ? { avgRating: rating } : {}),
      ...(r.split ? { split: r.split.map((s) => ({ ...s, club: x.nameOf(s.teamId) ?? '', points: s.goals + s.assists })) } : {}),
      ...(won ? { honours: won } : {}),
    }
  }).reverse()

  const top = x.rows.filter((r) => r.top)
  const t = sumSeasons(top)
  const older = x.olderPlayoffs
  const po = x.playoffs
  const springs = po.length + (older?.springs ?? 0)
  const add = (key: 'gamesPlayed' | 'goals' | 'assists' | 'wins' | 'shutouts'): number => po.reduce((n, r) => n + r[key], older?.[key] ?? 0)
  return {
    league: x.topName,
    rows,
    ...(top.length > 0 ? {
      totals: {
        seasons: t.seasons, gamesPlayed: t.gamesPlayed, goals: t.goals, assists: t.assists, points: t.points, plusMinus: t.plusMinus,
        penaltyMinutes: t.penaltyMinutes, wins: t.wins, losses: t.losses, shutouts: t.shutouts, savePct: pct(t.saves, t.shotsAgainst),
      },
    } : {}),
    clubs: clubSpells(top, x.nameOf),
    missing: gapsIn(x.rows, x.missing),
    playoffs: po,
    ...(springs > 0 ? {
      playoffTotals: {
        springs, gamesPlayed: add('gamesPlayed'), goals: add('goals'), assists: add('assists'), points: add('goals') + add('assists'),
        wins: add('wins'), shutouts: add('shutouts'),
      },
    } : {}),
  }
}

/** His playoff lines in this save, newest first. */
export function playoffRowsOf(book: PlayoffStatBook, playerId: string, nameOf: (teamId: string) => string | undefined): CareerPlayoffRowView[] {
  const row = (year: number, l: PlayoffStatLine): CareerPlayoffRowView => ({
    year, teamId: l.teamId, club: nameOf(l.teamId) ?? '', gamesPlayed: l.gp, goals: l.g, assists: l.a, points: l.g + l.a, plusMinus: l.pm,
    penaltyMinutes: l.pim, wins: l.w, losses: l.l, shutouts: l.so, savePct: pct(l.sv, l.sa), gameWinners: l.gwg,
  })
  const out: CareerPlayoffRowView[] = []
  const now = book.lines[playerId]
  if (now && now.gp > 0) out.push(row(book.year, now))
  for (const s of book.past) {
    const l = s.year === book.year ? undefined : s.lines.find((x) => x.id === playerId)
    if (l && l.gp > 0) out.push(row(s.year, l))
  }
  return out
}
