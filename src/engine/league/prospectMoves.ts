/**
 * Where an organisation's prospect may go today: the big club, the farm, or
 * nowhere yet, and why, in plain words (work queue L, docs/FARM-SYSTEM.md
 * "In the system: the real rules").
 *
 * The rules, as reported (the NHL-CHL transfer agreement itself is private):
 *  - A drafted major-junior player (OHL, WHL, QMJHL) under twenty who has not
 *    played four junior seasons may play for the NHL club or his junior club,
 *    not the minors.
 *  - Sent back to junior, he can't come back up until his junior club's season
 *    is over, playoffs included. Then he can join the NHL club, or the farm on
 *    an amateur tryout for its stretch.
 *  - From 2026-27 each club may place one 19-year-old major-junior player in the
 *    AHL for the season (reported from the 2025 CBA memorandum; a rules toggle).
 *  - An unsigned pick plays nowhere for the club until he signs. A college
 *    player who signs ends his college career, so the deal waits for his
 *    team's season to end.
 *  - A signed European on loan stays with his club until its season is over.
 *  - Up to nine NHL games and a teenager's entry-level year slides; the tenth
 *    and it counts.
 *
 * Pure and deterministic: the career layer passes the facts, this module
 * answers. Nothing here moves anyone.
 */
import { SLIDE_GAMES } from './entryLevel'

/** What kind of amateur road he is on. `usJunior` is the USHL/NTDP/NAHL/BCHL
 *  college track, which the transfer agreement doesn't bind. */
export type AmateurKind = 'chl' | 'college' | 'usJunior' | 'europe' | 'none'

/** Where the NHL calendar is. `preseason` = camp is done, opening night isn't. */
export type MoveWindow = 'summer' | 'camp' | 'preseason' | 'season' | 'playoffs'

/** Where his own club's season is. */
export type ClubSeason = 'summer' | 'playing' | 'playoffs' | 'over' | 'none'

/** The four seasons of junior that free a CHL player for the minors. */
export const CHL_FREE_SEASONS = 4
/** The age that frees him (in the season's calendar year, as the game ages). */
export const CHL_FREE_AGE = 20

/** When each kind of amateur regular season ends (month-day, the spring of the
 *  season). Real calendars: the CHL closes about the third week of March, the
 *  NCAA's conference tournaments run to mid-March, the big European leagues
 *  wrap their regular seasons in early March. The world sim's own schedule can
 *  finish sooner; the calendar decides when a kid is free. */
export const AMATEUR_SEASON_CLOSE: Record<Exclude<AmateurKind, 'none'>, string> = {
  chl: '03-22',
  college: '03-15',
  usJunior: '03-29',
  europe: '03-08',
}

export interface ProspectMoveFacts {
  name: string
  age: number
  position: string
  kind: AmateurKind
  /** His amateur club, by name (absent when he has none). */
  club?: string
  /** On a live entry-level deal. */
  signed: boolean
  /** Major-junior seasons played, this one included once it has started. */
  chlSeasons: number
  window: MoveWindow
  clubSeason: ClubSeason
  /** When his club's regular season ends, as the GM reads it ("March 22"). */
  closeDate?: string
  /** The 2026-27 one-19-year-old rule is in force. */
  teenSlotRule: boolean
  /** Who holds this season's one 19-year-old AHL spot, if anyone. */
  teenSlotHeldBy?: string
  /** He holds it himself. */
  holdsTeenSlot?: boolean
  /** NHL games he has played this season. */
  nhlGames: number
  /** His deal can still slide a year. */
  canSlide: boolean
}

export interface MoveGate {
  ok: boolean
  /** Why not, or what it means when he goes. Always a full sentence. */
  why: string
}

export interface ProspectMoveRead {
  /** A short label for his club's season: "In season", "Season over"... */
  seasonLabel: string
  nhl: MoveGate
  ahl: MoveGate & { via?: 'ato' | 'assign' | 'teenSlot' }
  /** He needs an entry-level deal before he can go anywhere. */
  needsElc: boolean
  /** The nine-game look, when it matters. */
  slideNote?: string
}

/** Bound by the transfer agreement: the minors are closed to him. */
export function chlBound(f: Pick<ProspectMoveFacts, 'kind' | 'age' | 'chlSeasons'>): boolean {
  return f.kind === 'chl' && f.age < CHL_FREE_AGE && f.chlSeasons < CHL_FREE_SEASONS
}

export function seasonLabelFor(s: ClubSeason, window: MoveWindow): string {
  if (window === 'summer' || window === 'camp') return s === 'none' ? 'No club' : 'Summer'
  switch (s) {
    case 'playing': return 'In season'
    case 'playoffs': return 'In the playoffs'
    case 'over': return 'Season over'
    case 'summer': return 'Season not started'
    case 'none': return 'No club'
  }
}

/** The nine-game look in words. Only for a man whose deal can still slide. */
export function slideNote(nhlGames: number, canSlide: boolean): string | undefined {
  if (!canSlide) return undefined
  if (nhlGames >= SLIDE_GAMES) return `${nhlGames} games with the big club this season: this year counts on his deal.`
  const left = SLIDE_GAMES - 1 - nhlGames
  if (nhlGames === 0) return `Nine games with the big club and his deal still slides a year. The tenth and this season counts.`
  return `${nhlGames} game${nhlGames === 1 ? '' : 's'} with the big club this season. ${left === 0 ? 'One more' : `${left + 1} more`} and this year counts on his deal.`
}

export function prospectMoves(f: ProspectMoveFacts): ProspectMoveRead {
  const club = f.club ?? 'his club'
  const bound = chlBound(f)
  const seasonLabel = seasonLabelFor(f.clubSeason, f.window)
  const slide = f.signed ? slideNote(f.nhlGames, f.canSlide) : undefined
  const no = (why: string): MoveGate => ({ ok: false, why })
  const out = (nhl: MoveGate, ahl: ProspectMoveRead['ahl'], needsElc = false): ProspectMoveRead => ({
    seasonLabel, nhl, ahl, needsElc, ...(slide ? { slideNote: slide } : {}),
  })

  // Unsigned: a deal first, and a college kid's deal waits for his season.
  if (!f.signed) {
    const midCollege = f.kind === 'college' && (f.clubSeason === 'playing' || f.clubSeason === 'playoffs')
    const why = midCollege
      ? `Unsigned, and still at ${club}. A pro deal ends his college career, so it waits until their season is over.`
      : (f.kind === 'europe' && f.age >= 25) || f.age >= 28
        ? `Unsigned. At ${f.age} his first deal is a standard contract, not an entry-level one; sign him to bring him over.`
        : `Unsigned. He needs an entry-level deal before he can play for you.`
    return out(no(why), no(why), true)
  }

  if (f.window === 'camp') {
    const why = `He's at training camp. Cut day decides where he plays.`
    return out(no(why), no(why))
  }

  const eighteen = bound && f.age < 19
  const teenAhl = (): ProspectMoveRead['ahl'] => {
    if (eighteen) return no(`He's ${f.age}: the big club or back to ${club}, not the farm.`)
    if (!f.teenSlotRule) return no(`He's 19 and signed out of major junior: the big club or back to ${club}, not the farm.`)
    if (f.teenSlotHeldBy && !f.holdsTeenSlot) {
      return no(`Each club gets one 19-year-old from major junior on the farm a season, and ${f.teenSlotHeldBy} has yours.`)
    }
    return { ok: true, why: `Uses your one farm spot for a 19-year-old this season. He plays the year there, not in junior.`, via: 'teenSlot' }
  }

  // Summer: the roster is set at camp.
  if (f.window === 'summer') {
    const nhl = no(`He reports to training camp in September, and cut day is your call.`)
    if (bound) return out(nhl, teenAhl())
    return out(nhl, { ok: true, why: `He can start the year on the farm instead of with ${club}.`, via: 'assign' })
  }

  // Camp is done and the season hasn't opened: the cut-day call can still be changed.
  if (f.window === 'preseason') {
    const nhl: MoveGate = { ok: true, why: `Camp is over but opening night isn't here yet: he can still make the club.` }
    if (bound) return out(nhl, teenAhl())
    return out(nhl, { ok: true, why: `He can start the year on the farm instead of with ${club}.`, via: 'assign' })
  }

  // In season or the NHL playoffs.
  if (f.clubSeason === 'playing' || f.clubSeason === 'playoffs' || f.clubSeason === 'summer') {
    const until = f.clubSeason === 'playoffs'
      ? `${club} are still in the playoffs. He's free to join you when they're out.`
      : f.kind === 'chl'
        ? `Back with ${club} until their season is over, playoffs included${f.closeDate ? `. Their regular season ends ${f.closeDate}` : ''}.`
        : f.kind === 'europe'
          ? `On loan to ${club} until their season is over${f.closeDate ? ` (regular season ends ${f.closeDate})` : ''}.`
          : `With ${club} until their season is over${f.closeDate ? ` (regular season ends ${f.closeDate})` : ''}.`
    if (bound && eighteen) return out(no(until), no(`He's ${f.age}: the big club or back to ${club}, not the farm. And not until their season is over.`))
    return out(no(until), no(until))
  }

  // His club's season is over (or he has none).
  const nhl: MoveGate = f.clubSeason === 'over'
    ? { ok: true, why: `${club}'s season is over: he can join the big club for the rest of yours.` }
    : { ok: true, why: `He has no club: he can join the big club.` }
  if (f.window === 'playoffs') return out(nhl, no(`The farm's season is over.`))
  if (bound) {
    return out(nhl, { ok: true, why: `His junior season is over, so the farm can take him on an amateur tryout for the stretch.`, via: 'ato' })
  }
  return out(nhl, { ok: true, why: `He can join the farm for the stretch.`, via: 'assign' })
}
