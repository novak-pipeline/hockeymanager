/**
 * Achievements (docs/STEAM-DECK.md §Achievements): 38 marks of a GM's career, read from real career state — the Office
 * ledgers (collectibles, challenges, draft picks, season history), the chronicle and the board — never from a separate
 * tally that could drift from what happened. Pure and deterministic: the same career state always unlocks the same set.
 *
 * Unlocks live in the career save (`CareerSnapshot.achievements`); the renderer also hands every unlock to an
 * AchievementSink (src/renderer/lib/achievements.ts), which keeps a per-install record and, later, Steam's.
 * Names and descriptions are UI strings (src/renderer/i18n: ach.<id>.name / ach.<id>.desc). Zero sim impact.
 */
import type { ChronicleEvent } from '@engine/story/chronicle'
import type { OfficeState } from './office'

export type AchievementCategory = 'firsts' | 'season' | 'playoffs' | 'building' | 'trades' | 'players' | 'gm'

export interface AchievementDef {
  id: string
  category: AchievementCategory
  /** The Steamworks API name the owner enters (docs/STEAM-DECK.md). Never change one once shipped. */
  steamApiName: string
  /** Hidden on Steam until unlocked (the description would spoil it). */
  hidden?: boolean
  test: (f: AchievementFacts, s: AchievementsState) => boolean
}

/** What the career knows right now, gathered by Career.achievementFacts(). */
export interface AchievementFacts {
  year: number
  userTeamId: string
  office: OfficeState
  /** The user club's regular-season record this season. */
  seasonWins: number
  seasonPoints: number
  /** The user club's captain now. */
  captainId: string | null
  boardConfidence: number
  firedAtYear: number | null
}

export interface AchievementUnlock {
  id: string
  year: number
  day: number
}

export interface AchievementsState {
  version: 1
  unlocked: AchievementUnlock[]
  /** Unlocked but not yet announced (the toast). */
  fresh: string[]
  /** Last chronicle counter folded into the tally. */
  cursor: number
  tally: {
    trades: number
    captainsNamed: number
    coachRecovered: number
    seriesWon: number
    sweeps: number
    game7Wins: number
    /** A season in which the board's confidence fell under 35 (the hot seat). */
    hotSeatYear?: number
  }
}

export function emptyAchievements(): AchievementsState {
  return { version: 1, unlocked: [], fresh: [], cursor: 0, tally: { trades: 0, captainsNamed: 0, coachRecovered: 0, seriesWon: 0, sweeps: 0, game7Wins: 0 } }
}

/** Old or hand-edited state: fill what is missing, drop ids that no longer exist. */
export function normalizeAchievements(s: AchievementsState): AchievementsState {
  const known = new Set(ACHIEVEMENTS.map((a) => a.id))
  const base = emptyAchievements()
  return {
    version: 1,
    unlocked: (s.unlocked ?? []).filter((u) => known.has(u.id)),
    fresh: (s.fresh ?? []).filter((id) => known.has(id)),
    cursor: s.cursor ?? 0,
    tally: { ...base.tally, ...(s.tally ?? {}) },
  }
}

/* ────────────────────────── reading the Office ────────────────────────── */

const challenge = (f: AchievementFacts, id: string): boolean => !!f.office.challenges[id]?.done
const keyCount = (f: AchievementFacts, prefix: string): number => f.office.keys.reduce((n, k) => n + (k.startsWith(prefix) ? 1 : 0), 0)
const hasKey = (f: AchievementFacts, prefix: string): boolean => f.office.keys.some((k) => k.startsWith(prefix))
const isPick = (f: AchievementFacts, pid: string): boolean => f.office.picks.some(([p]) => p === pid)
/** This regular season's lines for the user's club: [pid, gp, goals, assists]. */
const seasonLines = (f: AchievementFacts): Array<[string, number, number, number]> =>
  f.office.season.lines.map(([pid, [gp, g, a]]) => [pid, gp, g, a])

/* ────────────────────────── the list ────────────────────────── */

const A = (id: string, category: AchievementCategory, test: AchievementDef['test'], hidden = false): AchievementDef => ({
  id, category, steamApiName: `ACH_${id.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`, test, ...(hidden ? { hidden } : {}),
})

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // Firsts
  A('firstWin', 'firsts', (f) => f.seasonWins >= 1),
  A('firstTrade', 'firsts', (_f, s) => s.tally.trades >= 1),
  A('firstPick', 'firsts', (f) => f.office.picks.length >= 1),
  A('captainNamed', 'firsts', (_f, s) => s.tally.captainsNamed >= 1),
  A('firstShutout', 'firsts', (f) => (f.office.soForYou ?? []).some(([, n]) => n >= 1)),
  // The regular season
  A('tenStraight', 'season', (f) => challenge(f, 'tenStraight')),
  A('hundredPoints', 'season', (f) => f.seasonPoints >= 100),
  A('divisionTitle', 'season', (f) => hasKey(f, 'division:')),
  A('bestRecord', 'season', (f) => hasKey(f, 'bestRecord:')),
  A('worstToFirst', 'season', (f) => challenge(f, 'worstToFirst')),
  A('rebuildDone', 'season', (f) => challenge(f, 'rebuildDone')),
  A('rivalryOwned', 'season', (f) => challenge(f, 'rivalryOwned')),
  // The playoffs
  A('playoffs', 'playoffs', (f) => f.office.history.some((h) => h.playoffs)),
  A('seriesWin', 'playoffs', (_f, s) => s.tally.seriesWon >= 1),
  A('sweep', 'playoffs', (_f, s) => s.tally.sweeps >= 1),
  A('gameSeven', 'playoffs', (_f, s) => s.tally.game7Wins >= 1),
  A('down31', 'playoffs', (f) => challenge(f, 'down31')),
  A('roadWarriors', 'playoffs', (f) => challenge(f, 'roadWarriors')),
  A('conferenceTitle', 'playoffs', (f) => hasKey(f, 'conf:')),
  A('cup', 'playoffs', (f) => keyCount(f, 'cup:') >= 1),
  A('backToBack', 'playoffs', (f) => challenge(f, 'backToBack')),
  A('dynasty', 'playoffs', (f) => challenge(f, 'dynasty'), true),
  // Building through the draft
  A('firstOverall', 'building', (f) => f.office.picks.some(([, [, , overall]]) => overall === 1)),
  A('draftedCaptain', 'building', (f) => !!f.captainId && isPick(f, f.captainId)),
  A('drafted100', 'building', (f) => seasonLines(f).some(([pid, , g, a]) => g + a >= 100 && isPick(f, pid))),
  A('rookieOurs', 'building', (f) => challenge(f, 'rookieOurs')),
  A('lateRoundFind', 'building', (f) => challenge(f, 'lateRoundFind')),
  A('homegrown', 'building', (f) => challenge(f, 'homegrown')),
  A('oneClubMan', 'building', (f) => challenge(f, 'oneClubMan'), true),
  // Trades
  A('wonTheTrade', 'trades', (f) => challenge(f, 'wonTheTrade')),
  A('deadlineAce', 'trades', (f) => challenge(f, 'deadlineAce')),
  A('goalieWhisperer', 'trades', (f) => challenge(f, 'goalieWhisperer')),
  // Your players
  A('fiftyGoals', 'players', (f) => seasonLines(f).some(([, , g]) => g >= 50)),
  A('awardWinner', 'players', (f) => hasKey(f, 'award:')),
  A('recordBreaker', 'players', (f) => hasKey(f, 'record:')),
  // The GM
  A('hotSeat', 'gm', (f, s) => s.tally.hotSeatYear !== undefined && f.year > s.tally.hotSeatYear && (f.firedAtYear === null || f.firedAtYear < s.tally.hotSeatYear)),
  A('manOfHisWord', 'gm', (f) => challenge(f, 'manOfHisWord')),
  A('tenSeasons', 'gm', (f) => f.office.history.length >= 10),
]

export const ACHIEVEMENT_IDS: readonly string[] = ACHIEVEMENTS.map((a) => a.id)

/* ────────────────────────── the tally ────────────────────────── */

const counterOf = (e: ChronicleEvent): number => Number(e.id.slice(e.id.lastIndexOf('-') + 1)) || 0

/** Fold chronicle events past the cursor into the tally (idempotent: each event is read once). */
export function tallyChronicle(s: AchievementsState, events: readonly ChronicleEvent[], userTeamId: string): void {
  let top = s.cursor
  for (const e of events) {
    const n = counterOf(e)
    if (n <= s.cursor) continue
    if (n > top) top = n
    if (!e.userInvolved) continue
    if (e.kind === 'trade' && e.teamIds.includes(userTeamId)) s.tally.trades++
    else if (e.kind === 'captaincy' && e.details?.media === 'named' && e.teamIds[0] === userTeamId) s.tally.captainsNamed++
    else if (e.kind === 'hotSeat' && e.details?.media === 'recovered') s.tally.coachRecovered++
  }
  s.cursor = top
}

/** The user's club won a playoff series; `games` = did the user win each game, in order. */
export function tallySeries(s: AchievementsState, games: readonly boolean[]): void {
  s.tally.seriesWon++
  const lost = games.filter((g) => !g).length
  if (lost === 0 && games.length >= 4) s.tally.sweeps++
  if (games.length === 7 && games[6] === true) s.tally.game7Wins++
}

/** The board's confidence now: under 35 is the hot seat (board.ts). */
export function tallyBoard(s: AchievementsState, f: Pick<AchievementFacts, 'year' | 'boardConfidence' | 'firedAtYear'>): void {
  if (f.boardConfidence >= 35) return
  const h = s.tally.hotSeatYear
  // A hot seat that ended in a firing does not count; the next one (at a new club) starts over.
  if (h === undefined || (f.firedAtYear !== null && f.firedAtYear >= h && f.year > f.firedAtYear)) s.tally.hotSeatYear = f.year
}

/**
 * Unlock every achievement whose test now passes. `announce` = false for the first look at a career that predates
 * achievements (an old save): what it already earned is recorded quietly instead of firing a dozen toasts.
 * Returns the ids unlocked by this call, in list order.
 */
export function evaluateAchievements(s: AchievementsState, f: AchievementFacts, day: number, announce = true): string[] {
  tallyBoard(s, f)
  const have = new Set(s.unlocked.map((u) => u.id))
  const out: string[] = []
  for (const a of ACHIEVEMENTS) {
    if (have.has(a.id)) continue
    if (!a.test(f, s)) continue
    s.unlocked.push({ id: a.id, year: f.year, day })
    if (announce) s.fresh.push(a.id)
    out.push(a.id)
  }
  return out
}

/* ────────────────────────── the view ────────────────────────── */

export interface AchievementViewRow {
  id: string
  category: AchievementCategory
  steamApiName: string
  hidden: boolean
  unlocked: boolean
  year?: number
  day?: number
}

export interface AchievementsViewData {
  rows: AchievementViewRow[]
  unlockedCount: number
  total: number
  /** Unlocked since the GM last looked (toast these, then markAchievementsSeen). */
  fresh: string[]
}

export function achievementsView(s: AchievementsState): AchievementsViewData {
  const got = new Map(s.unlocked.map((u) => [u.id, u]))
  const rows = ACHIEVEMENTS.map((a): AchievementViewRow => {
    const u = got.get(a.id)
    return { id: a.id, category: a.category, steamApiName: a.steamApiName, hidden: !!a.hidden, unlocked: !!u, ...(u ? { year: u.year, day: u.day } : {}) }
  })
  return { rows, unlockedCount: got.size, total: ACHIEVEMENTS.length, fresh: [...s.fresh] }
}
