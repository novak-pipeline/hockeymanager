/**
 * RECORD CHASES — a man on pace for a mark in the save's own record books,
 * told as the chase goes: first on pace, closing in, tied, broken.
 * (docs/CHRONICLE.md.)
 *
 * Pure + deterministic: Career hands in the books (league single-season marks,
 * the GM's club book, the franchise career book, the rookie books, the streak
 * book) and the live season lines; this module says which chases are real
 * today and which stage each has reached. Nothing here invents a mark: a book
 * that is not established yet (a young league's half-written board, a club
 * with no imported history and fewer than three seasons of its own) holds no
 * record and starts no chase.
 *
 * Honest thresholds (the old league pace watch measured 22 goalie "chases" a
 * season off game 30): a pace needs 40% of the schedule gone AND 30 games from
 * the man himself, and must clear the mark by 3% and two units. Closing in
 * means within reach on a pace that gets there. Rates (save percentage) only
 * carry a pace, never a tie or a break mid-season.
 */

export type ChaseScope = 'league' | 'club' | 'franchise' | 'leagueRookie' | 'clubRookie' | 'streak' | 'clubStreak'
export type ChaseStat = 'goals' | 'assists' | 'points' | 'wins' | 'shutouts' | 'pim' | 'games' | 'savePct' | 'pointStreak'
export type ChaseStage = 'pace' | 'closing' | 'tied' | 'broken'

export const STAGE_RANK: Record<ChaseStage, number> = { pace: 1, closing: 2, tied: 3, broken: 4 }

/** The mark to beat. */
export interface ChaseMark {
  value: number
  holder: string
  holderId?: string
  /** Season start year the mark was set (absent for a career mark). */
  year?: number
}

export interface ChaseTarget {
  scope: ChaseScope
  stat: ChaseStat
  mark: ChaseMark
  /** Sim-era books only: the first season the book covers ("since 2025"). */
  since?: number
}

/** One man's line toward a target. */
export interface ChaseSubject {
  playerId: string
  name: string
  position: string
  teamId: string | null
  /** Games he has played this season. */
  gp: number
  /** His number toward the target (season total, career-at-club total, live streak). */
  value: number
}

export interface ChaseContext {
  /** Games his club has played this season. */
  teamGp: number
  totalGames: number
}

export const CHASE = {
  /** Share of the schedule gone before any pace is trusted. */
  paceSeasonFraction: 0.4,
  /** The man's own sample. Goalies start fewer games. */
  paceMinGp: 30,
  paceMinGpGoalie: 25,
  /** A pace must clear the mark by this much... */
  paceMargin: 1.03,
  /** ...and by at least this many units (a 10-shutout mark is not "chased" at 10.3). */
  paceMinUnits: 2,
  /** Season marks: within this share of the mark (or 2 units) on a pace that gets there. */
  closingShare: 0.06,
  closingMinUnits: 2,
  /** Career marks: within this share (or 3 units). No pace for a career. */
  careerClosingShare: 0.02,
  careerClosingMinUnits: 3,
  /** A rate needs two thirds of the season and the man's share of the shots. */
  rateSeasonFraction: 2 / 3,
  /** Streak books: closing once a live streak is within 2 of a mark of 8+. */
  streakMinMark: 8,
  streakClosing: 2,
} as const

const CAREER_SCOPES: ReadonlySet<ChaseScope> = new Set(['franchise'])
const STREAK_SCOPES: ReadonlySet<ChaseScope> = new Set(['streak', 'clubStreak'])

/** Projected season total from the current line (counting stats only). */
export function projectSeason(value: number, ctx: ChaseContext): number {
  if (ctx.teamGp <= 0) return value
  return (value / ctx.teamGp) * ctx.totalGames
}

/**
 * Which stage a chase is at today, or null when it is not a chase. The single
 * judge every surface (news, profile) asks, so the two can never disagree.
 */
export function chaseStage(t: ChaseTarget, s: ChaseSubject, ctx: ChaseContext): ChaseStage | null {
  const mark = t.mark.value
  if (!(mark > 0)) return null
  if (STREAK_SCOPES.has(t.scope)) {
    if (mark < CHASE.streakMinMark) return null
    if (s.value > mark) return 'broken'
    if (s.value === mark) return 'tied'
    if (s.value >= mark - CHASE.streakClosing) return 'closing'
    return null
  }
  if (CAREER_SCOPES.has(t.scope)) {
    if (s.value > mark) return 'broken'
    if (s.value === mark) return 'tied'
    const gap = mark - s.value
    if (gap <= Math.max(CHASE.careerClosingMinUnits, Math.round(mark * CHASE.careerClosingShare))) return 'closing'
    return null
  }
  if (t.stat === 'savePct') {
    if (ctx.totalGames <= 0 || ctx.teamGp < CHASE.rateSeasonFraction * ctx.totalGames) return null
    if (s.gp < CHASE.paceMinGpGoalie) return null
    return s.value > mark + 0.002 ? 'pace' : null
  }
  // Season counting stats.
  if (s.value > mark) return 'broken'
  if (s.value === mark) return 'tied'
  if (ctx.totalGames <= 0 || ctx.teamGp >= ctx.totalGames) return null
  if (ctx.teamGp < CHASE.paceSeasonFraction * ctx.totalGames) return null
  const minGp = s.position === 'G' ? CHASE.paceMinGpGoalie : CHASE.paceMinGp
  if (s.gp < minGp) return null
  const proj = projectSeason(s.value, ctx)
  const gap = mark - s.value
  if (proj >= mark && gap <= Math.max(CHASE.closingMinUnits, Math.round(mark * CHASE.closingShare))) return 'closing'
  if (proj >= mark * CHASE.paceMargin && proj >= mark + CHASE.paceMinUnits) return 'pace'
  return null
}

/** Dedupe key for one stage of one chase (stored in RecordsState.emittedPaceKeys). */
export function chaseKey(t: Pick<ChaseTarget, 'scope' | 'stat'>, playerId: string, year: number, stage: ChaseStage): string {
  return `chase:${t.scope}:${t.stat}:${playerId}:${year}:${stage}`
}

/** The stages at or below `stage` (a break marks the pace and the tie as told). */
export function stagesThrough(stage: ChaseStage): ChaseStage[] {
  return (['pace', 'closing', 'tied', 'broken'] as ChaseStage[]).filter((s) => STAGE_RANK[s] <= STAGE_RANK[stage])
}

/* ─────────────────────────────── books ─────────────────────────────── */

/** One season line the books are built from (archived sim season or imported row). */
export interface BookLine {
  playerId: string
  name: string
  position: string
  year: number
  gp: number
  goals: number
  assists: number
  wins: number
  shutouts: number
  pim: number
  rookie: boolean
}

/** One imported franchise record row (the mod's club book). */
export interface ImportedMark {
  type: string
  year: number
  value: number
  player: string
}

const SEASON_TYPE: Record<string, ChaseStat> = {
  'Most goals in a season': 'goals',
  'Most assists in a season': 'assists',
  'Most points in a season': 'points',
  'Most wins in a season': 'wins',
  'Most shutouts in a season': 'shutouts',
  'Most PIM in a season': 'pim',
}
const ROOKIE_TYPE: Record<string, ChaseStat> = {
  'Most rookie goals in a season': 'goals',
  'Most rookie assists in a season': 'assists',
  'Most rookie points in a season': 'points',
}
const CAREER_TYPE: Record<string, ChaseStat> = {
  'Most career goals': 'goals',
  'Most career assists': 'assists',
  'Most career points': 'points',
  'Most career games': 'games',
  'Most career wins': 'wins',
  'Most career shutouts': 'shutouts',
}

/** Sim seasons a book needs before it can hold a record when no imported book backs it. */
export const SIM_BOOK_MIN_SEASONS = 3

function lineValue(l: BookLine, stat: ChaseStat): number {
  switch (stat) {
    case 'goals': return l.position === 'G' ? 0 : l.goals
    case 'assists': return l.position === 'G' ? 0 : l.assists
    case 'points': return l.position === 'G' ? 0 : l.goals + l.assists
    case 'wins': return l.position === 'G' ? l.wins : 0
    case 'shutouts': return l.position === 'G' ? l.shutouts : 0
    case 'pim': return l.position === 'G' ? 0 : l.pim
    case 'games': return l.gp
    default: return 0
  }
}

/**
 * A club's season and career marks, from every line it ever iced (sim +
 * imported careers) checked against the imported franchise book. A stat with
 * no imported mark needs SIM_BOOK_MIN_SEASONS of the club's own sim seasons.
 */
export function buildClubChaseBook(args: {
  lines: BookLine[]
  imported: ImportedMark[]
  simSeasons: number
}): { season: ChaseTarget[]; rookie: ChaseTarget[]; career: ChaseTarget[] } {
  const season: ChaseTarget[] = []
  const rookie: ChaseTarget[] = []
  const career: ChaseTarget[] = []
  const simOk = args.simSeasons >= SIM_BOOK_MIN_SEASONS
  const best = (pool: BookLine[], stat: ChaseStat): ChaseMark | null => {
    let top: BookLine | null = null
    for (const l of pool) {
      const v = lineValue(l, stat)
      if (v > 0 && (!top || v > lineValue(top, stat) || (v === lineValue(top, stat) && l.year < top.year))) top = l
    }
    return top ? { value: lineValue(top, stat), holder: top.name, holderId: top.playerId, year: top.year } : null
  }
  const pickMark = (imp: ImportedMark | undefined, live: ChaseMark | null): ChaseMark | null => {
    if (imp && imp.value > 0 && (!live || imp.value >= live.value)) {
      // The book's holder may be one of ours: keep his id so the UI can link him.
      const same = live && live.holder === imp.player ? live.holderId : undefined
      return { value: imp.value, holder: imp.player, year: imp.year, ...(same ? { holderId: same } : {}) }
    }
    if (live && (imp || simOk)) return live
    return null
  }
  for (const [type, stat] of Object.entries(SEASON_TYPE)) {
    const m = pickMark(args.imported.find((r) => r.type === type), best(args.lines, stat))
    if (m) season.push({ scope: 'club', stat, mark: m })
  }
  for (const [type, stat] of Object.entries(ROOKIE_TYPE)) {
    const m = pickMark(args.imported.find((r) => r.type === type), best(args.lines.filter((l) => l.rookie), stat))
    if (m) rookie.push({ scope: 'clubRookie', stat, mark: m })
  }
  // Career: totals per man at the club.
  const tot = new Map<string, BookLine>()
  for (const l of args.lines) {
    const t = tot.get(l.playerId) ?? { ...l, gp: 0, goals: 0, assists: 0, wins: 0, shutouts: 0, pim: 0 }
    t.gp += l.gp; t.goals += l.goals; t.assists += l.assists; t.wins += l.wins; t.shutouts += l.shutouts; t.pim += l.pim
    tot.set(l.playerId, t)
  }
  const totals = [...tot.values()]
  for (const [type, stat] of Object.entries(CAREER_TYPE)) {
    const liveTop = best(totals, stat)
    const live = liveTop ? { value: liveTop.value, holder: liveTop.holder, ...(liveTop.holderId ? { holderId: liveTop.holderId } : {}) } : null
    const m = pickMark(args.imported.find((r) => r.type === type), live)
    if (m) career.push({ scope: 'franchise', stat, mark: { value: m.value, holder: m.holder, ...(m.holderId ? { holderId: m.holderId } : {}) } })
  }
  return { season, rookie, career }
}

/**
 * The league's rookie marks: the best rookie season any of this league's clubs
 * has on its books (imported), or the best sim rookie season once the save has
 * SIM_BOOK_MIN_SEASONS of its own.
 */
export function buildLeagueRookieBook(args: { lines: BookLine[]; imported: ImportedMark[]; simSeasons: number }): ChaseTarget[] {
  const out: ChaseTarget[] = []
  for (const [type, stat] of Object.entries(ROOKIE_TYPE)) {
    let imp: ImportedMark | undefined
    for (const r of args.imported) if (r.type === type && r.value > 0 && (!imp || r.value > imp.value)) imp = r
    let live: ChaseMark | null = null
    for (const l of args.lines) {
      if (!l.rookie) continue
      const v = lineValue(l, stat)
      if (v > 0 && (!live || v > live.value)) live = { value: v, holder: l.name, holderId: l.playerId, year: l.year }
    }
    if (imp && (!live || imp.value >= live.value)) out.push({ scope: 'leagueRookie', stat, mark: { value: imp.value, holder: imp.player, year: imp.year } })
    else if (live && (imp || args.simSeasons >= SIM_BOOK_MIN_SEASONS)) out.push({ scope: 'leagueRookie', stat, mark: live })
  }
  return out
}

/* ──────────────────────────── streak book ──────────────────────────── */

/** One finished run, kept on the save's streak book (sim era only). */
export interface StreakMark {
  value: number
  /** playerId for a point streak, teamId for a win streak. */
  id: string
  name: string
  teamId: string
  teamAbbr: string
  year: number
}

export interface StreakBook {
  /** First season the book covers. */
  since: number
  /** Longest point streaks, longest first (top 10). */
  points: StreakMark[]
  /** Longest team winning streaks, longest first (top 10). */
  teamWins: StreakMark[]
}

export function emptyStreakBook(since: number): StreakBook {
  return { since, points: [], teamWins: [] }
}

/** A streak book needs this many finished runs before it holds a record. */
export const STREAK_BOOK_MIN_ENTRIES = 3
/** Runs shorter than this are not worth a line in the book. */
export const STREAK_BOOK_MIN_RUN = 5

/** File a finished run (mutates the book). */
export function fileStreak(book: StreakBook, kind: 'points' | 'teamWins', run: StreakMark): void {
  if (run.value < STREAK_BOOK_MIN_RUN) return
  const list = book[kind]
  list.push(run)
  list.sort((a, b) => b.value - a.value || a.year - b.year)
  if (list.length > 10) list.length = 10
}

/** The book's mark, or null while it is too thin to hold one. */
export function streakRecord(book: StreakBook, kind: 'points' | 'teamWins', teamId?: string): StreakMark | null {
  const list = teamId ? book[kind].filter((m) => m.teamId === teamId) : book[kind]
  if (book[kind].length < STREAK_BOOK_MIN_ENTRIES) return null
  return list[0] ?? null
}
