/**
 * THE HIGHLIGHTS DESK — what the career keeps between a game and the clip somebody opens days later.
 *
 *   moments   every moment worth a clip this season (moments.ts), bounded; the day's posts and the weekly Top 5
 *             both read from here.
 *   games     the night's lineups and goalies for each game that left a moment needing re-enactment: a clip opened
 *             after a trade still plays the men who dressed that night.
 *   tapes     real tape from the user's watched games, already cut (a few seconds each), bounded.
 *   lastTop5  the day key of the last Top 5, so one goes out every seven days.
 *
 * JSON-safe (it rides the save). The cost per sim day is the moment scan of each box score and a few small copies:
 * nothing is simulated until a clip is opened.
 */
import type { GameStream, Lines } from '@domain'
import type { HighlightMoment } from './moments'

export const DESK_LIMITS = { moments: 160, games: 90, tapes: 14, keepScore: 46 } as const
export const TOP5_EVERY_DAYS = 7
/** Highlights posts a day at most: the league's best, the user club's best, and the Top 5 on its day. */
export const HIGHLIGHT_DAILY_CAP = 3

export interface DeskGame {
  home: Lines
  away: Lines
  /** Who was in net for each side (most shots faced). */
  goalies: { home?: string; away?: string }
  /** Goalies changed during the game: from this moment the other man was in net. */
  hooks?: Array<{ side: 'home' | 'away'; out: string; in: string; period: number; t: number }>
  playoff: boolean
}

export interface DeskTape {
  stream: GameStream
  from: number
  to: number
  at: number
  /** A hat trick: his other goals that night, each its own short tape (parts.ts). Additive. */
  others?: Array<{ n: number; stream: GameStream; from: number; to: number; at: number }>
}

export interface HighlightDeskState {
  moments: HighlightMoment[]
  games: Array<[string, DeskGame]>
  tapes: Array<[string, DeskTape]>
  lastTop5: number
  /** The draft class on tape (prospects.ts): ranked prospects' goals in their own leagues, and those games' lineups. */
  prospects: HighlightMoment[]
  prospectGames: Array<[string, DeskGame]>
  /** The public board's top ranks as read at the start of the week (kept so a reload reads the same board). */
  prospectBoard: { week: number; ranks: Array<[string, number]> } | null
  /** `${year}:${playerId}` for every prospect posted, so each kid is shown once a spring. */
  prospectPosted: string[]
  lastProspectPost: number
  /** Clips the GM saved (a bookmarked Feed post): copies of their moments, lineups and tape, so a saved clip still
   *  plays after the rolling lists above have moved on. Kept only while a saved post points at them. Additive. */
  kept?: KeptClips
}

export interface KeptClips {
  moments: HighlightMoment[]
  games: Array<[string, DeskGame]>
  tapes: Array<[string, DeskTape]>
}

/** Saved Feed posts kept at most (the oldest save drops off; clips ride along, so this bounds the file). */
export const SAVED_POSTS_LIMIT = 100

export const PROSPECT_LIMITS = { moments: 80, games: 60, posted: 64 } as const

export function emptyDesk(): HighlightDeskState {
  return { moments: [], games: [], tapes: [], lastTop5: 0, prospects: [], prospectGames: [], prospectBoard: null, prospectPosted: [], lastProspectPost: 0 }
}

/** A day key that orders across seasons. */
export const deskDayKey = (year: number, day: number): number => year * 1000 + day

/** Keep the newest N (lists are appended in time order). */
/** Oldest out first, but nothing `keep` says is still wanted (the list may run over by those). */
function cap<T>(xs: T[], n: number, keep?: (x: T) => boolean): void {
  let over = xs.length - n
  for (let i = 0; over > 0 && i < xs.length;) {
    if (keep?.(xs[i]!)) { i++; continue }
    xs.splice(i, 1)
    over--
  }
}

const NOBODY: ReadonlySet<string> = new Set()

/** `posted`: the moments a post still on the timeline points at. Those keep their lineups, so a clip opens for as
 *  long as its post is there to be clicked (before 2026-12-23 a post outlived its clip by weeks). */
export function deskAddMoments(desk: HighlightDeskState, ms: readonly HighlightMoment[], posted: ReadonlySet<string> = NOBODY): void {
  for (const m of ms) if (m.score >= DESK_LIMITS.keepScore && !desk.moments.some((x) => x.id === m.id)) desk.moments.push(m)
  cap(desk.moments, DESK_LIMITS.moments, (m) => posted.has(m.id))
}

export function deskAddGame(desk: HighlightDeskState, key: string, g: DeskGame, posted: ReadonlySet<string> = NOBODY): void {
  if (desk.games.some(([k]) => k === key)) return
  desk.games.push([key, g])
  if (desk.games.length <= DESK_LIMITS.games) return
  const live = new Set(desk.moments.filter((m) => posted.has(m.id)).map((m) => m.gameKey))
  cap(desk.games, DESK_LIMITS.games, ([k]) => live.has(k))
}

export function deskAddTape(desk: HighlightDeskState, momentId: string, t: DeskTape): void {
  desk.tapes = desk.tapes.filter(([k]) => k !== momentId)
  desk.tapes.push([momentId, t])
  cap(desk.tapes, DESK_LIMITS.tapes)
}

export function deskAddProspect(desk: HighlightDeskState, m: HighlightMoment, key: string, g: DeskGame, posted: ReadonlySet<string> = NOBODY): void {
  if (desk.prospects.some((x) => x.id === m.id)) return
  desk.prospects.push(m)
  cap(desk.prospects, PROSPECT_LIMITS.moments, (x) => posted.has(x.id))
  if (!desk.prospectGames.some(([k]) => k === key)) desk.prospectGames.push([key, g])
  // drop games no kept moment points at, then cap
  const live = new Set(desk.prospects.map((x) => x.gameKey))
  desk.prospectGames = desk.prospectGames.filter(([k]) => live.has(k))
  const shown = new Set(desk.prospects.filter((x) => posted.has(x.id)).map((x) => x.gameKey))
  cap(desk.prospectGames, PROSPECT_LIMITS.games, ([k]) => shown.has(k))
}

/** Pin a saved post's clip: copy its moments, their lineups and any real tape into `kept`. Idempotent. */
export function deskKeep(desk: HighlightDeskState, momentIds: readonly string[]): void {
  const kept = desk.kept ?? (desk.kept = { moments: [], games: [], tapes: [] })
  for (const id of momentIds) {
    const m = desk.moments.find((x) => x.id === id) ?? desk.prospects.find((x) => x.id === id)
    if (m && !kept.moments.some((x) => x.id === id)) kept.moments.push(structuredClone(m))
    const km = m ?? kept.moments.find((x) => x.id === id)
    if (km && !kept.games.some(([k]) => k === km.gameKey)) {
      const g = (desk.games.find(([k]) => k === km.gameKey) ?? desk.prospectGames.find(([k]) => k === km.gameKey))?.[1]
      if (g) kept.games.push([km.gameKey, structuredClone(g)])
    }
    if (!kept.tapes.some(([k]) => k === id)) {
      const t = desk.tapes.find(([k]) => k === id)?.[1]
      if (t) kept.tapes.push([id, structuredClone(t)])
    }
  }
}

/** Drop kept clips no saved post points at any more. */
export function deskReleaseKept(desk: HighlightDeskState, stillSaved: ReadonlySet<string>): void {
  const kept = desk.kept
  if (!kept) return
  kept.moments = kept.moments.filter((m) => stillSaved.has(m.id))
  const games = new Set(kept.moments.map((m) => m.gameKey))
  kept.games = kept.games.filter(([k]) => games.has(k))
  kept.tapes = kept.tapes.filter(([k]) => stillSaved.has(k))
  if (kept.moments.length === 0 && kept.games.length === 0 && kept.tapes.length === 0) delete desk.kept
}

/** The week's moments since the last Top 5 (inclusive of today). */
export function momentsSince(desk: HighlightDeskState, fromKey: number, toKey: number): HighlightMoment[] {
  return desk.moments.filter((m) => {
    const k = deskDayKey(m.year, m.day)
    return k > fromKey && k <= toKey
  })
}

/** Old saves and odd files: a usable desk whatever came off the disk. */
export function normalizeDesk(x: unknown): HighlightDeskState {
  const d = x as Partial<HighlightDeskState> | null | undefined
  if (!d || typeof d !== 'object') return emptyDesk()
  return {
    moments: Array.isArray(d.moments) ? d.moments : [],
    games: Array.isArray(d.games) ? d.games : [],
    tapes: Array.isArray(d.tapes) ? d.tapes : [],
    lastTop5: typeof d.lastTop5 === 'number' ? d.lastTop5 : 0,
    prospects: Array.isArray(d.prospects) ? d.prospects : [],
    prospectGames: Array.isArray(d.prospectGames) ? d.prospectGames : [],
    prospectBoard: d.prospectBoard && typeof d.prospectBoard === 'object' && Array.isArray(d.prospectBoard.ranks) ? d.prospectBoard : null,
    prospectPosted: Array.isArray(d.prospectPosted) ? d.prospectPosted : [],
    lastProspectPost: typeof d.lastProspectPost === 'number' ? d.lastProspectPost : 0,
    ...(d.kept && typeof d.kept === 'object' && Array.isArray(d.kept.moments)
      ? { kept: { moments: d.kept.moments, games: Array.isArray(d.kept.games) ? d.kept.games : [], tapes: Array.isArray(d.kept.tapes) ? d.kept.tapes : [] } }
      : {}),
  }
}

/**
 * A milestone mail's clip (the first goal, a hat trick, a shutout, the 100th goal, the 1000th point): which of
 * tonight's moments shows the milestone itself, or null when none does honestly. A count milestone reached on a
 * night with more than one goal (or point) only takes the moment that is that number; the third goal is the hat
 * trick whatever the moment is called; fights and hits never stand in for a milestone.
 */
export interface MilestoneClipAsk {
  playerId: string
  want: 'firstGoal' | 'hatTrick' | 'shutout' | 'goal' | 'point'
  /** 'goal': the career goal number reached. */
  number?: number
  /** 'goal' / 'point': he had exactly one of them tonight, so any clip of it is the milestone. */
  sole?: boolean
}

export function milestoneMoment(moments: readonly HighlightMoment[], ask: MilestoneClipAsk): HighlightMoment | null {
  const pid = ask.playerId
  const isGoal = (m: HighlightMoment): boolean => m.tonight !== undefined && m.kind !== 'prospectGoal'
  const hit = moments.filter((m) => {
    switch (ask.want) {
      case 'firstGoal': return m.kind === 'firstGoal' && m.playerId === pid
      case 'hatTrick': return isGoal(m) && m.playerId === pid && m.tonight === 3
      case 'shutout': return m.kind === 'shutoutSave' && m.playerId === pid
      case 'goal':
        return isGoal(m) && m.playerId === pid && ((m.kind === 'careerHundred' && m.number === ask.number) || ask.sole === true)
      case 'point':
        return ask.sole === true && isGoal(m) && (m.playerId === pid || (m.assists ?? []).includes(pid))
    }
    return false
  })
  hit.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
  return hit[0] ?? null
}
