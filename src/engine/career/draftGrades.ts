/**
 * Draft grades: the league's report card the morning after, and the honest
 * re-grades three and five years on.
 *
 * A day-one grade is a PUBLIC OPINION. It is built only from what a writer can
 * see that morning: where each man went against the public board, what the
 * club's roster needed, and how many picks it had. It never reads a prospect's
 * hidden potential, so it can be wrong, and the re-grades are where it finds
 * out. The re-grade reads only what happened: games, points, wins, and the
 * level a man has actually reached.
 *
 * Pure and deterministic: no Rng, no career state. The career gathers the
 * facts; draftGradeWriter.ts turns the result into prose.
 */
import { PER_82 } from '@engine/league/seasonLength'

export type DraftLetter = 'A+' | 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C' | 'C-' | 'D+' | 'D' | 'F' | 'INC'

/** 'analyst' = the public board every club sees on the draft screen. 'proxy' = an old
 *  save that filed no such board, where the writer worked from his own list. */
export type DraftBoardKind = 'analyst' | 'proxy'

export type DraftPosGroup = 'C' | 'W' | 'D' | 'G'

export function draftPosGroup(pos: string): DraftPosGroup {
  if (pos === 'G') return 'G'
  if (pos === 'D' || pos === 'LD' || pos === 'RD') return 'D'
  return pos === 'C' ? 'C' : 'W'
}

export interface GradedPick {
  playerId: string
  name: string
  pos: string
  overall: number
  round: number
  /** Public board rank that morning; null = not on the board. */
  rank: number | null
  /** The league he came out of, where the world has one. */
  from?: string
}

/** One club's draft, as gathered for the grader. */
export interface DraftClubFacts {
  teamId: string
  abbr: string
  name: string
  nick: string
  picks: GradedPick[]
  /** The position group the pro roster was thinnest at, if any was thin. */
  thin: DraftPosGroup | null
}

export interface ClubDraftGrade extends DraftClubFacts {
  letter: DraftLetter
  /** Sort key within the class. Never printed. */
  score: number
  stealId: string | null
  reachId: string | null
  /** The pick that answered the thin spot early, if one did. */
  needId: string | null
}

export type ArguedKind = 'goalie' | 'gap' | 'fall'

export interface DraftStorylines {
  stealId: string | null
  reachId: string | null
  argued: { playerId: string; kind: ArguedKind } | null
}

export interface GradedClass extends DraftStorylines {
  clubs: ClubDraftGrade[]
}

/** Sorts a club with no picks last. JSON-safe, unlike -Infinity. */
const INCOMPLETE_SCORE = -1e6

/** The rank a man off the board is priced at. */
const OFF_BOARD_RANK = 340

/** What a slot is worth, on a curve steep at the top and long in the tail. */
export function slotValue(slot: number): number {
  return 100 / (1 + (Math.max(1, slot) - 1) / 6)
}

const rankValue = (rank: number | null): number => slotValue(rank ?? OFF_BOARD_RANK)

/** Value gained on the pick against the public board. + = he fell to them. */
export function pickSurplus(p: Pick<GradedPick, 'rank' | 'overall'>): number {
  return rankValue(p.rank) - slotValue(p.overall)
}

/** The same, bounded for the grade: one pick can't be the whole class. */
const gradedSurplus = (p: GradedPick): number => Math.max(-45, Math.min(45, pickSurplus(p)))

/** He went late enough against the board for a writer to call it value. */
export function isSteal(p: Pick<GradedPick, 'rank' | 'overall'>): boolean {
  return p.rank !== null && p.overall - p.rank >= Math.max(6, Math.ceil(p.overall * 0.2))
}

/** He went early enough against the board for a writer to call it a reach. */
export function isReach(p: Pick<GradedPick, 'rank' | 'overall'>): boolean {
  if (p.rank === null) return true
  return p.rank - p.overall >= Math.max(8, Math.ceil(p.overall * 0.3))
}

/** Letters run from the best down; the curve below is in standard deviations. */
const LETTER_CURVE: Array<[number, DraftLetter]> = [
  [1.9, 'A+'], [1.35, 'A'], [0.95, 'A-'], [0.55, 'B+'], [0.2, 'B'], [-0.15, 'B-'],
  [-0.5, 'C+'], [-0.85, 'C'], [-1.2, 'C-'], [-1.5, 'D+'], [-1.85, 'D'],
]

export function letterFor(z: number): DraftLetter {
  for (const [floor, letter] of LETTER_CURVE) if (z >= floor) return letter
  return 'F'
}

/** Position on the scale, 0 = A+. INC sits off it. */
export function letterIndex(l: DraftLetter): number {
  const order: DraftLetter[] = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F']
  return order.indexOf(l)
}

/** A letter's broad mood, for the writer. */
export function gradeBand(l: DraftLetter): 'high' | 'mid' | 'low' {
  const i = letterIndex(l)
  return i <= 3 ? 'high' : i <= 7 ? 'mid' : 'low'
}

function spread(values: number[], floor: number): { mean: number; sd: number } {
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)
  const v = values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, values.length)
  // The floor keeps a flat class flat: small gaps stay small letters.
  return { mean, sd: Math.max(floor, Math.sqrt(v)) }
}

function bestBy<T>(items: T[], score: (x: T) => number): T | null {
  let best: T | null = null
  let top = -Infinity
  for (const x of items) {
    const s = score(x)
    if (s > top) { top = s; best = x }
  }
  return best
}

/** Grade one class. Clubs come back best first, incompletes last. */
export function gradeDraftClass(facts: DraftClubFacts[]): GradedClass {
  const active = facts.filter((c) => c.picks.length > 0)
  const haulOf = (c: DraftClubFacts): number => c.picks.reduce((a, p) => a + rankValue(p.rank), 0)
  const meanHaul = active.reduce((a, c) => a + haulOf(c), 0) / Math.max(1, active.length)

  const needPick = (c: DraftClubFacts): GradedPick | null =>
    c.thin === null ? null : [...c.picks].sort((a, b) => a.overall - b.overall).slice(0, 2).find((p) => draftPosGroup(p.pos) === c.thin) ?? null

  const raw = new Map<string, number>()
  for (const c of active) {
    const surplus = c.picks.reduce((a, p) => a + gradedSurplus(p), 0)
    const need = c.thin === null ? 0 : needPick(c) ? 5 : c.picks.some((p) => p.round <= 3 && draftPosGroup(p.pos) === c.thin) ? 0 : -2
    raw.set(c.teamId, 0.55 * surplus + 0.3 * (haulOf(c) - meanHaul) + need + (c.picks.length - 7) * 0.6)
  }
  const { mean, sd } = spread([...raw.values()], 10)

  const clubs: ClubDraftGrade[] = facts.map((c) => {
    if (c.picks.length === 0) return { ...c, letter: 'INC', score: INCOMPLETE_SCORE, stealId: null, reachId: null, needId: null }
    const score = raw.get(c.teamId)!
    const steal = bestBy(c.picks.filter(isSteal), pickSurplus)
    const reach = bestBy(c.picks.filter(isReach), (p) => -pickSurplus(p))
    return {
      ...c,
      letter: letterFor((score - mean) / sd),
      score,
      stealId: steal?.playerId ?? null,
      reachId: reach?.playerId ?? null,
      needId: needPick(c)?.playerId ?? null,
    }
  })
  clubs.sort((a, b) => b.score - a.score || a.abbr.localeCompare(b.abbr))
  return { clubs, ...classStorylines(clubs) }
}

function classStorylines(clubs: ClubDraftGrade[]): DraftStorylines {
  const all = clubs.flatMap((c) => c.picks)
  const steal = bestBy(all.filter(isSteal), pickSurplus)
  const reach = bestBy(all.filter(isReach), (p) => -pickSurplus(p))
  const others = all.filter((p) => p !== steal && p !== reach)
  // The argument, most natural first: a goalie taken high, a first-rounder who
  // divides the room, a name who lasted well past his number.
  const goalie = others.filter((p) => draftPosGroup(p.pos) === 'G' && p.overall <= 20).sort((a, b) => a.overall - b.overall)[0]
  const gap = bestBy(others.filter((p) => p.overall <= 32 && isReach(p)), (p) => -pickSurplus(p))
  const fall = bestBy(others.filter((p) => p.overall <= 64 && isSteal(p)), pickSurplus)
  const argued = goalie ? { playerId: goalie.playerId, kind: 'goalie' as const }
    : gap ? { playerId: gap.playerId, kind: 'gap' as const }
      : fall ? { playerId: fall.playerId, kind: 'fall' as const }
        : null
  return { stealId: steal?.playerId ?? null, reachId: reach?.playerId ?? null, argued }
}

/* ═══════════════════════════════ the re-grade ═══════════════════════════════ */

export type PickStatus = 'league' | 'farm' | 'amateur' | 'unsigned' | 'lapsed' | 'retired' | 'gone'

/** What became of one pick, read at the re-grade. */
export interface PickOutcome {
  playerId: string
  /** League games, points and (for a goalie) wins. Farm and junior don't count. */
  gp: number
  pts: number
  wins: number
  /** The level he has reached, on the sim's own scale. Never printed. */
  rating: number
  /** That level in the game's role words, e.g. 'Top-six F'. */
  role: string
  status: PickStatus
  /** Where he plays now, when he plays anywhere. */
  clubAbbr?: string
}

/** What a pick has returned so far. */
export function outcomeValue(pos: string, o: PickOutcome): number {
  const production = pos === 'G' ? o.wins / 25 : o.pts / 40
  // A man who hasn't reached the league still counts for the level he has
  // reached, at a discount: a class three years old is mostly still in the
  // minors, and those clubs are not all the same.
  const level = o.gp >= 10 ? Math.max(0, (o.rating - 62) / 4) : Math.max(0, (o.rating - 58) / 10)
  return o.gp / PER_82 + production + level // career games in units of 82, a fixed yardstick
}

export interface ClubRegrade {
  teamId: string
  letter: DraftLetter
  score: number
  /** His club's best return from the class, if anyone has played. */
  bestId: string | null
}

export interface PassedOver {
  /** The man taken. */
  pickId: string
  /** The man taken after him who has done far more. */
  laterId: string
}

export interface ClassRegrade {
  years: number
  clubs: ClubRegrade[]
  bestId: string | null
  riserId: string | null
  fallerId: string | null
  passedOver: PassedOver | null
  /** Men with a league game to their name, and men past 100. */
  played: number
  regulars: number
  picks: number
}

/** The class of picks a re-grade needs from the stored card. */
export interface RegradeInput {
  clubs: Array<Pick<ClubDraftGrade, 'teamId' | 'letter' | 'picks'>>
}

/**
 * Re-grade a class on what happened. A club is measured on what it got back,
 * and on what it got back against what its slots should have returned, so a
 * team that hit at 28 is not buried by a team that merely owned the first pick.
 */
export function regradeClass(cls: RegradeInput, outcomes: Map<string, PickOutcome>, years: number): ClassRegrade {
  const valueOf = (p: GradedPick): number => {
    const o = outcomes.get(p.playerId)
    return o ? outcomeValue(p.pos, o) : 0
  }
  const active = cls.clubs.filter((c) => c.picks.length > 0)
  const actual = new Map(active.map((c) => [c.teamId, c.picks.reduce((a, p) => a + valueOf(p), 0)]))
  const capital = new Map(active.map((c) => [c.teamId, c.picks.reduce((a, p) => a + slotValue(p.overall), 0)]))
  const totalValue = [...actual.values()].reduce((a, b) => a + b, 0)
  const totalCapital = [...capital.values()].reduce((a, b) => a + b, 0) || 1
  const meanValue = totalValue / Math.max(1, active.length)

  const raw = new Map<string, number>()
  for (const c of active) {
    const got = actual.get(c.teamId)!
    const expected = (totalValue * capital.get(c.teamId)!) / totalCapital
    // Careers are heavy-tailed: one star would otherwise take the whole curve
    // and leave every other club on the same letter. The root keeps the order
    // and lets the middle of the card separate.
    const score = 0.6 * (got - expected) + 0.4 * (got - meanValue)
    raw.set(c.teamId, Math.sign(score) * Math.sqrt(Math.abs(score)))
  }
  const { mean, sd } = spread([...raw.values()], 0.5)

  const clubs: ClubRegrade[] = cls.clubs.map((c) => {
    if (c.picks.length === 0) return { teamId: c.teamId, letter: 'INC', score: INCOMPLETE_SCORE, bestId: null }
    const best = bestBy(c.picks.filter((p) => valueOf(p) > 0), valueOf)
    const score = raw.get(c.teamId)!
    return { teamId: c.teamId, letter: letterFor((score - mean) / sd), score, bestId: best?.playerId ?? null }
  })
  clubs.sort((a, b) => b.score - a.score)

  const moved = active.map((c) => ({
    teamId: c.teamId,
    move: letterIndex(c.letter) - letterIndex(clubs.find((x) => x.teamId === c.teamId)!.letter),
  }))
  const riser = bestBy(moved.filter((m) => m.move >= 2), (m) => m.move)
  const faller = bestBy(moved.filter((m) => m.move <= -2), (m) => -m.move)

  const all = active.flatMap((c) => c.picks)
  const best = bestBy(all.filter((p) => (outcomes.get(p.playerId)?.gp ?? 0) > 0), valueOf)
  const played = all.filter((p) => (outcomes.get(p.playerId)?.gp ?? 0) > 0).length
  const regulars = all.filter((p) => (outcomes.get(p.playerId)?.gp ?? 0) >= 100).length

  return {
    years,
    clubs,
    bestId: best?.playerId ?? null,
    riserId: riser?.teamId ?? null,
    fallerId: faller?.teamId ?? null,
    passedOver: findPassedOver(all, valueOf),
    played,
    regulars,
    picks: all.length,
  }
}

/** The widest miss: a high pick who has done little, and a man taken after him
 *  who has done a lot. */
function findPassedOver(all: GradedPick[], valueOf: (p: GradedPick) => number): PassedOver | null {
  let found: PassedOver | null = null
  let widest = 3.5
  for (const p of all) {
    if (p.overall > 62) continue
    const v = valueOf(p)
    if (v >= 2) continue
    for (const later of all) {
      if (later.overall <= p.overall) continue
      // A top pick who misses costs more than a late one: the slot weighs in.
      const gap = (valueOf(later) - v) * (0.6 + slotValue(p.overall) / 100)
      if (gap > widest) { widest = gap; found = { pickId: p.playerId, laterId: later.playerId } }
    }
  }
  return found
}

/** Did this pick return real value by now? */
export function pickHit(pos: string, o: PickOutcome, years: number): boolean {
  return o.gp >= 27 * years || outcomeValue(pos, o) >= years * 1.7
}

/** Has this pick come to nothing so far? */
export function pickMissed(o: PickOutcome, years: number): boolean {
  return o.gp < (years >= 5 ? 40 : 10)
}

/* ═══════════════════════════════ stored record ═══════════════════════════════ */

/** What the GM's scouts said about a man before the draft. */
export interface DraftScoutRead {
  playerId: string
  name: string
  /** The scout who saw him, or null when only the department's name is on it. */
  scoutName: string | null
  /** The role our read projected, e.g. 'Top-six F'. */
  role: string
  /** He sat high on our read: a top-of-the-lineup projection. */
  high: boolean
}

export type DraftPieceKind = 'card' | 'own' | 'regrade' | 'review'

/** A published piece, kept so it can be read again after the inbox forgets it. */
export interface DraftPiece {
  kind: DraftPieceKind
  /** Draft years since the class: 0 on the day, then 3 or 5. */
  years: number
  headline: string
  body: string
  byline: string
}

export interface DraftClassRecord {
  /** The draft year. */
  year: number
  boardKind: DraftBoardKind
  /** The GM's club that June. */
  userTeamId: string
  /** The writer who graded it, who comes back to mark his own work. */
  writer: string
  byline: string
  clubs: ClubDraftGrade[]
  storylines: DraftStorylines
  scoutReads: DraftScoutRead[]
  /** Each re-grade's letters, keyed by years on. */
  regrades: Array<{ years: number; clubs: Array<{ teamId: string; letter: DraftLetter; bestId: string | null }> }>
  pieces: DraftPiece[]
}

/** Additive on CareerSnapshot. Old saves load with no history. */
export interface DraftGradeLedger {
  classes: DraftClassRecord[]
}

/** How many classes stay on file. */
export const DRAFT_GRADE_CLASSES_KEPT = 30

/** Years after the draft a class is graded again. */
export const REGRADE_YEARS = [3, 5] as const
