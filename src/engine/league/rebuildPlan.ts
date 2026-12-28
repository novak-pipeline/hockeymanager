/**
 * The rebuild plan: a promise with a clock (owner decision 2026-12-20, "no endless rebuilds";
 * docs/GM-CAREER-AUDIT.md gap 6).
 *
 * When the owner signs off on a rebuild he agrees a length (three seasons for a roster the GM
 * inherited or a club at the very bottom, two for a GM's second go) and four marks he will
 * watch: the young core plays, the picks stay in the cupboard, the cap stays open for later,
 * and the points start to rise. A climb (the playoffs, or the climb target: six places above
 * where the plan started, and out of the bottom quarter) ends the plan as a success at any
 * point. Past the agreed length with no climb the owner's patience runs down in steps: a
 * warning letter, then the hot seat, then the firing. Marks met at the end of the plan buy one
 * more season; real progress in an overdue year holds the clock once. A high pick on its own
 * buys nothing: no mark counts draft position.
 *
 * Pure, deterministic and JSON-safe; the career layer supplies the facts and applies the
 * outcome. The owner's letters are variant pools picked with `renderStable`.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable } from '@engine/story/prose'

/* ─────────────────────────────── the marks ─────────────────────────────── */

/** Men 23 and under who must play 40+ games for the big club. */
export const PLAN_YOUNG_CORE = 3
/** Games that make a young man a regular. */
export const PLAN_YOUNG_GP = 40
/** First- and second-round picks held over the next two drafts (a club's own is four). */
export const PLAN_PICKS = 4
/** Next season's committed payroll, as a share of the cap, at or under which there is room. */
export const PLAN_CAP_SHARE = 0.8
/** Points up on last season that count as rising. */
export const PLAN_POINTS_RISE = 5
/** Places up on last season, or points, that hold the clock in an overdue year. */
export const PLAN_HOLD_PLACES = 4
export const PLAN_HOLD_POINTS = 10
/** Places off the climb within which marks met can still buy a season. */
export const PLAN_EXTEND_REACH = 4

export type PlanMark = 'youngCore' | 'picks' | 'capRoom' | 'points'
export const PLAN_MARKS: PlanMark[] = ['youngCore', 'picks', 'capRoom', 'points']

export type PlanStage = 'onPlan' | 'extended' | 'overdue' | 'hotSeat'

/** One season under the plan, as the board saw it at the review. */
export interface PlanSeason {
  year: number
  rank: number
  points: number
  youngCore: number
  picks: number
  /** Next season's committed payroll as a share of the cap, 0–1+. */
  capShare: number
  met: PlanMark[]
  /** What the review made of it. */
  outcome: PlanOutcome
}

export interface RebuildPlan {
  teamId: string
  /** The first season the plan covers. */
  startYear: number
  /** Seasons agreed. */
  length: number
  /** Seasons added because the marks were met (once at most). */
  extensions: number
  /** Overdue seasons the clock was held for real progress (once at most). */
  holds: number
  /** Where the club stood when the plan was agreed (worse of roster read and last finish). */
  baseRank: number
  /** The finish that counts as the climb. */
  climbTarget: number
  stage: PlanStage
  /** Season the hot-seat letter went out in, so it goes once. */
  hotSeatYear?: number
  /** Season the overdue warning went out in. */
  warnedYear?: number
  /** Points last season, for the rising mark (absent before a season is played). */
  lastPoints?: number
  lastRank?: number
  seasons: PlanSeason[]
}

/** A finished plan, kept for the record and for the length of the next one. */
export interface PlanLogEntry {
  teamId: string
  startYear: number
  endYear: number
  length: number
  outcome: 'climbed' | 'fired' | 'left'
}

export type PlanOutcome =
  | 'onPlan'
  | 'climbed'
  | 'extended'
  | 'overdue'
  | 'held'
  | 'hotSeat'
  | 'fire'
  | 'spared'

/* ─────────────────────────────── agreeing one ─────────────────────────────── */

export interface AgreePlanArgs {
  teamId: string
  startYear: number
  teamsInLeague: number
  /** The roster read when the plan is agreed (1 = best). */
  strengthRank: number
  /** Last season's finish here, if any. */
  lastRank?: number
  lastPoints?: number
  /** True when the GM has not yet finished a season with this club. */
  firstSeasonHere: boolean
  /** Plans this GM already ran at this club. */
  priorPlansHere: number
}

/** The finish that counts as a climb: six places up, out of the bottom quarter, never asking
 *  for better than the playoff line. */
export function climbTargetFor(baseRank: number, n: number): number {
  const half = Math.round(n / 2)
  const quarter = Math.round(n * 0.75)
  return Math.max(1, Math.max(half, Math.min(baseRank - 6, quarter)))
}

export function agreePlan(a: AgreePlanArgs): RebuildPlan {
  const n = a.teamsInLeague
  const baseRank = Math.max(a.strengthRank, a.lastRank ?? 0)
  // Forgiving: a roster he inherited, or a club in the bottom five, gets three seasons; a second
  // rebuild by the same GM at the same club gets two.
  const length = a.priorPlansHere > 0 ? 2 : a.firstSeasonHere || baseRank > n - 5 ? 3 : 2
  return {
    teamId: a.teamId,
    startYear: a.startYear,
    length,
    extensions: 0,
    holds: 0,
    baseRank,
    climbTarget: climbTargetFor(baseRank, n),
    stage: 'onPlan',
    ...(a.lastPoints !== undefined ? { lastPoints: a.lastPoints } : {}),
    ...(a.lastRank !== undefined ? { lastRank: a.lastRank } : {}),
    seasons: [],
  }
}

/** Seasons the plan allows, extensions included. */
export function planAllowed(p: RebuildPlan): number {
  return p.length + p.extensions
}

/** The plan's season number for `year` (1 = its first). */
export function planYearOf(p: RebuildPlan, year: number): number {
  return year - p.startYear + 1
}

/** Past the agreed length (the standings now count). */
export function planOverdue(p: RebuildPlan | undefined | null): boolean {
  return !!p && (p.stage === 'overdue' || p.stage === 'hotSeat')
}

/* ─────────────────────────────── the marks, judged ─────────────────────────────── */

export interface PlanFacts {
  year: number
  rank: number
  points: number
  madePlayoffs: boolean
  youngCore: number
  picks: number
  capShare: number
  teamsInLeague: number
}

export interface MarkView {
  mark: PlanMark
  met: boolean
  /** Not judged yet (points in the plan's first season with no season before it). */
  pending: boolean
}

export function judgeMarks(p: RebuildPlan, f: Pick<PlanFacts, 'points' | 'youngCore' | 'picks' | 'capShare'>, seasonDone = true): MarkView[] {
  const pointsPending = p.lastPoints === undefined
  return [
    // Games pile up through the season: short of the bar is not judged until it ends.
    { mark: 'youngCore', met: f.youngCore >= PLAN_YOUNG_CORE, pending: !seasonDone && f.youngCore < PLAN_YOUNG_CORE },
    { mark: 'picks', met: f.picks >= PLAN_PICKS, pending: false },
    { mark: 'capRoom', met: f.capShare <= PLAN_CAP_SHARE, pending: false },
    {
      mark: 'points',
      met: !pointsPending && f.points >= (p.lastPoints ?? 0) + PLAN_POINTS_RISE,
      pending: pointsPending || !seasonDone,
    },
  ]
}

/** Did the club climb? The playoffs, or the climb target. */
export function climbed(p: RebuildPlan, f: Pick<PlanFacts, 'rank' | 'madePlayoffs'>): boolean {
  return f.madePlayoffs || f.rank <= p.climbTarget
}

export interface JudgePlanArgs {
  plan: RebuildPlan
  facts: PlanFacts
  /** A firing needs a second season here (the board's tenure rule). */
  tenureOk: boolean
  /** Career setting: false = the board never dismisses the GM. */
  canFire: boolean
}

export interface JudgePlanResult {
  outcome: PlanOutcome
  /** The plan after the review (null when it ended: climbed or fired). */
  plan: RebuildPlan | null
  met: PlanMark[]
  /** For the log when the plan ends. */
  log?: PlanLogEntry
}

/**
 * The season review of a plan. Order of the checks: a climb always ends it as a success; inside
 * the agreed length the club is on plan; at the end of it the marks can buy one season, else the
 * warning; an overdue season with real progress holds the clock once, else the hot seat; a hot
 * seat with no climb is the firing.
 */
export function judgePlanSeason(a: JudgePlanArgs): JudgePlanResult {
  const p: RebuildPlan = structuredClone(a.plan)
  const f = a.facts
  const marks = judgeMarks(p, f)
  const met = marks.filter((m) => m.met).map((m) => m.mark)
  const yearIn = planYearOf(p, f.year)
  const season = (outcome: PlanOutcome): PlanSeason => ({
    year: f.year, rank: f.rank, points: f.points, youngCore: f.youngCore, picks: f.picks,
    capShare: Math.round(f.capShare * 100) / 100, met, outcome,
  })
  const roll = (outcome: PlanOutcome): JudgePlanResult => {
    p.seasons.push(season(outcome))
    p.lastPoints = f.points
    p.lastRank = f.rank
    return { outcome, plan: p, met }
  }

  if (climbed(p, f)) {
    p.seasons.push(season('climbed'))
    return {
      outcome: 'climbed', plan: null, met,
      log: { teamId: p.teamId, startYear: p.startYear, endYear: f.year, length: planAllowed(p), outcome: 'climbed' },
    }
  }

  if (p.stage === 'onPlan' || p.stage === 'extended') {
    if (yearIn < planAllowed(p)) return roll('onPlan')
    // The last agreed season, no climb. Points rising plus two more marks buy one season, but
    // only for a club within reach of the climb: last place never buys time.
    if (p.extensions === 0 && met.includes('points') && met.length >= 3 && f.rank <= p.climbTarget + PLAN_EXTEND_REACH) {
      p.extensions = 1
      p.stage = 'extended'
      return roll('extended')
    }
    p.stage = 'overdue'
    p.warnedYear = f.year
    return roll('overdue')
  }

  // Past the plan. Real progress (places or points up on last season, and out of the bottom
  // three) holds the clock once, even from the hot seat.
  const placesUp = p.lastRank !== undefined ? p.lastRank - f.rank : 0
  const pointsUp = p.lastPoints !== undefined ? f.points - p.lastPoints : 0
  if (p.holds === 0 && f.rank <= f.teamsInLeague - 3 && (placesUp >= PLAN_HOLD_PLACES || pointsUp >= PLAN_HOLD_POINTS)) {
    p.holds = 1
    p.stage = 'overdue'
    return roll('held')
  }
  if (p.stage === 'overdue') {
    p.stage = 'hotSeat'
    return roll('hotSeat')
  }

  // The hot seat, and still no climb.
  if (a.tenureOk && a.canFire) {
    p.seasons.push(season('fire'))
    return {
      outcome: 'fire', plan: null, met,
      log: { teamId: p.teamId, startYear: p.startYear, endYear: f.year, length: planAllowed(p), outcome: 'fired' },
    }
  }
  return roll('spared')
}

/** In season: an overdue club past the halfway mark and off the climb pace goes on the hot seat
 *  now (once a season). */
export function hotSeatNow(p: RebuildPlan, year: number, progress: number, currentRank: number): boolean {
  return p.stage === 'overdue' && p.hotSeatYear !== year && progress >= 0.5 && currentRank > p.climbTarget + 2
}

/** Budget raises stop for a club stuck past its plan, and for a plan year with less than two
 *  marks met. A climb is always paid. */
export function planBlocksRaise(outcome: PlanOutcome | null, metCount: number): boolean {
  if (outcome === null || outcome === 'climbed') return false
  if (outcome === 'onPlan' || outcome === 'extended') return metCount < 2
  return true
}

/** The mandate an overdue plan imposes in September. */
export function overdueMandateText(p: RebuildPlan, ord: (n: number) => string): string {
  return p.stage === 'hotSeat'
    ? `The rebuild has run out of time. Finish ${ord(p.climbTarget)} or better, or this is the last season.`
    : `The rebuild had its ${numberWord(planAllowed(p))} seasons. Finish ${ord(p.climbTarget)} or better.`
}

/* ─────────────────────────────── the owner's letters ─────────────────────────────── */

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
export function numberWord(n: number): string { return NUM[n] ?? String(n) }
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** A plain line for each mark, true to the number. */
export function markLine(mark: PlanMark, f: Pick<PlanFacts, 'youngCore' | 'picks' | 'capShare' | 'points'>, lastPoints: number | undefined): string {
  switch (mark) {
    case 'youngCore': return `${cap(numberWord(f.youngCore))} of our kids played ${PLAN_YOUNG_GP} games or more`
    case 'picks': return `${cap(numberWord(f.picks))} first- and second-round picks in the next two drafts`
    case 'capRoom': return `${Math.round(f.capShare * 100)}% of next year's cap already spent`
    case 'points': return lastPoints === undefined ? `${f.points} points, the first season to measure from` : `${f.points} points, against ${lastPoints} the year before`
  }
}

export interface PlanLetterSlots {
  owner: string
  club: string
  length: number
  startYear: number
  rank: number
  climbTarget: number
  metCount: number
  points: number
  lastPoints?: number
}

const AGREED_POOL: ContentVariant[] = [
  { id: 'plan.agreed.a', text: `We're agreed, then. You get {lengthWord} seasons to rebuild this club. I'll watch four things: the kids playing real minutes, the picks staying ours, the cap staying open for when it matters, and the points starting to climb. By the end of it I want to see us at {target} or better.` },
  { id: 'plan.agreed.b', text: `{lengthCap} seasons. That's what I'm giving the rebuild, and I've told the board the same. Play the kids, keep the picks, don't spend next year's cap this year, and get the points moving. {targetCap} or better when the {lengthWord} years are up.` },
  { id: 'plan.agreed.c', text: `I'll back a rebuild, and I'll put a number on it: {lengthWord} seasons. The standings can wait. The kids playing, the picks, the cap and the points can't. At the end I want {target} or better.` },
  { id: 'plan.agreed.d', text: `{lengthCap} years, starting now. I don't need wins this season. I need to see young men playing, picks in the cupboard, cap room for later and the points going the right way. Then {target} or better.` },
]

/** The same agreement with a club that has no past to rebuild from. */
const NEW_CLUB_POOL: ContentVariant[] = [
  { id: 'plan.new.a', text: `I paid for a hockey team and I got an empty dressing room and a list of names. You've filled the first part. You have {lengthWord} seasons to build the rest. Play the kids, keep our picks, leave cap room for the summer we need it. By the end of it I want {target} or better.` },
  { id: 'plan.new.b', text: `{lengthCap} seasons. That's what I've told the board a new club needs, and that's what you have. I'll be watching the kids' ice time, the picks, the cap and the points. The standings can wait until the {lengthWord} years are up. Then I want {target} or better.` },
  { id: 'plan.new.c', text: `Nobody in this building has won a game for us yet, so I won't start by asking for forty. You get {lengthWord} seasons. Use them on young players and draft picks, and don't spend a cap we'll need later. {targetCap} or better when they're done.` },
  { id: 'plan.new.d', text: `Every man you took was somebody else's spare. I know what that makes our first winter. So we agree on {lengthWord} seasons: kids in the lineup, picks kept, room under the cap, points going up. After that it's {target} or better.` },
]

const EXTENDED_POOL: ContentVariant[] = [
  { id: 'plan.ext.a', text: `The {lengthWord} years are up and we finished {rank}. On the standings alone that's the end of it. But you hit {metWord} of the four marks, the points went from {lastPoints} to {points}, and I can see it turning. One more season. {targetCap} or better.` },
  { id: 'plan.ext.b', text: `I was ready to write a different letter. {rankCap} isn't where I wanted us. {metCap} of the four marks were met, though, and {points} points is real progress. You've earned one more year. Make it count: {target} or better.` },
  { id: 'plan.ext.c', text: `The plan said {lengthWord} seasons. I'm adding one, because the work shows: {metWord} of four marks, the points up to {points}. Next spring I want {target} or better, and there won't be a second extension.` },
  { id: 'plan.ext.d', text: `{rankCap} again, but not the same club. {metCap} marks out of four, the points climbing. I'll give the rebuild a season it didn't have. {targetCap} or better.` },
]

const OVERDUE_POOL: ContentVariant[] = [
  { id: 'plan.over.a', text: `We agreed {lengthWord} seasons in {startYear}. They're done, and we finished {rank}. From September the standings count: {target} or better. I'm writing this down so neither of us can say we weren't clear.` },
  { id: 'plan.over.b', text: `The rebuild had its {lengthWord} years. {rankCap} is where it left us. I'm not tearing anything up tonight, but the patience is gone. Next season I want {target} or better.` },
  { id: 'plan.over.c', text: `This is the letter I hoped not to write. {lengthCap} seasons, the plan we shook on in {startYear}, and we're {rank}. No more rebuild years. {targetCap} or better, or we'll be having a different conversation.` },
  { id: 'plan.over.d', text: `{rankCap}. That was the last season of the plan. I gave you the time and the picks, and the club is still at the bottom. From here, {target} or better is the job.` },
]

const HELD_POOL: ContentVariant[] = [
  { id: 'plan.held.a', text: `Still short of {target}, but we went from {lastRank} to {rank}. That's movement and I'm not blind to it. Same bar next season. I won't hold the clock twice.` },
  { id: 'plan.held.b', text: `{rankCap}. Not the climb we agreed on, but {points} points against {lastPoints} tells me something's working. One more season at the same bar, {target} or better.` },
  { id: 'plan.held.c', text: `I watched the points go from {lastPoints} to {points}. That bought you this summer. It won't buy the next one: {target} or better.` },
]

const HOT_SEAT_POOL: ContentVariant[] = [
  { id: 'plan.hot.a', text: `We're {rank} with half a season gone. I asked for {target}. I'll be honest with you before I'm honest with the press: if this doesn't turn, the season ends with a change.` },
  { id: 'plan.hot.b', text: `The plan we agreed in {startYear} ran out a year ago, and we're {rank}. Consider this your notice. Get to {target} or I make the call I've been putting off.` },
  { id: 'plan.hot.c', text: `I don't enjoy writing these. {rankCap}, the bar was {target}, and the rebuild clock ran out last spring. You're on the hot seat. The board knows it and so should you.` },
  { id: 'plan.hot.d', text: `I've defended the rebuild to the board for {seasonsWord} seasons. I can't anymore. We're {rank}. Climb to {target} this spring or this is your last season here.` },
]

const HOT_SEAT_SEPT_POOL: ContentVariant[] = [
  { id: 'plan.hotsep.a', text: `Last season was the year past the plan, and we finished {rank}. This one is the last. {targetCap} or better, or I make a change in the spring.` },
  { id: 'plan.hotsep.b', text: `You start this season on the hot seat, and I'd rather you heard it from me. {rankCap} last spring, {target} or better this one. There's no rebuild left to ask for.` },
  { id: 'plan.hotsep.c', text: `No surprises: the board wanted a change in the spring and I talked them out of it. One season. {targetCap} or better.` },
]

const CLIMBED_POOL: ContentVariant[] = [
  { id: 'plan.climb.a', text: `{rankCap}. We started this from {baseRank} in {startYear} and you said it would take time. It did, and it worked. The rebuild is over. Now we find out how good this club can be.` },
  { id: 'plan.climb.b', text: `I've kept every letter about the rebuild. This is the one I'll frame. From {baseRank} to {rank}. You did what we agreed.` },
  { id: 'plan.climb.c', text: `The plan was {lengthWord} seasons and a climb at the end of it. {rankCap} is the climb. No more talk of rebuilding in this building.` },
  { id: 'plan.climb.d', text: `{baseRankCap} when we shook on the plan, {rank} tonight. That's a rebuilt club, and it's yours.` },
]

/** One line for the owner's season letter, on plan. */
const ONPLAN_POOL: ContentVariant[] = [
  { id: 'plan.on.a', text: `The rebuild: season {yearIn} of {allowed}, {metWord} of the four marks met. {targetCap} or better by the end of it.` },
  { id: 'plan.on.b', text: `Year {yearIn} of the plan is done. {metCap} of four marks. I want {target} or better when it's up.` },
  { id: 'plan.on.c', text: `On the rebuild, {metWord} of the four marks this season, and {leftWord} season{leftS} left to climb to {target}.` },
]

export type PlanLetterKind = 'agreed' | 'extended' | 'overdue' | 'held' | 'hotSeat' | 'hotSeatSept' | 'climbed' | 'onPlan' | 'newClub'

const POOLS: Record<PlanLetterKind, ContentVariant[]> = {
  agreed: AGREED_POOL, extended: EXTENDED_POOL, overdue: OVERDUE_POOL, held: HELD_POOL,
  hotSeat: HOT_SEAT_POOL, hotSeatSept: HOT_SEAT_SEPT_POOL, climbed: CLIMBED_POOL, onPlan: ONPLAN_POOL, newClub: NEW_CLUB_POOL,
}

export const PLAN_LETTER_POOLS = POOLS

export function planLetter(kind: PlanLetterKind, p: RebuildPlan, f: { year: number; rank: number; points?: number; metCount?: number; lastRank?: number; lastPoints?: number }, ord: (n: number) => string, key: string): string {
  const yearIn = Math.max(1, planYearOf(p, f.year))
  const allowed = planAllowed(p)
  const left = Math.max(0, allowed - yearIn)
  const met = f.metCount ?? 0
  const slots: Record<string, string> = {
    lengthWord: numberWord(allowed),
    lengthCap: cap(numberWord(allowed)),
    startYear: String(p.startYear),
    rank: ord(f.rank),
    rankCap: cap(ord(f.rank)),
    target: ord(p.climbTarget),
    targetCap: cap(ord(p.climbTarget)),
    baseRank: ord(p.baseRank),
    baseRankCap: cap(ord(p.baseRank)),
    metWord: numberWord(met),
    metCap: cap(numberWord(met)),
    points: String(f.points ?? 0),
    lastPoints: String(f.lastPoints ?? p.lastPoints ?? 0),
    lastRank: ord(f.lastRank ?? p.lastRank ?? f.rank),
    yearIn: String(yearIn),
    allowed: String(allowed),
    leftWord: numberWord(left),
    leftS: left === 1 ? '' : 's',
    seasonsWord: numberWord(Math.max(1, f.year - p.startYear + 1)),
  }
  return renderStable(POOLS[kind], {}, `${key}|${kind}|${p.teamId}|${f.year}`, slots)
}

export const PLAN_HEADLINES: Record<PlanLetterKind, (club: string) => string> = {
  agreed: (c) => `The owner puts a clock on the ${c} rebuild`,
  extended: (c) => `${c} owner gives the rebuild one more season`,
  overdue: (c) => `The ${c} rebuild is out of time: a warning from the owner`,
  held: (c) => `${c} owner sees progress and holds the clock`,
  hotSeat: (c) => `The ${c} GM is on the hot seat`,
  hotSeatSept: (c) => `The ${c} GM starts the season on the hot seat`,
  climbed: (c) => `The ${c} rebuild is over`,
  onPlan: (c) => `${c} rebuild progress`,
  newClub: (c) => `The ${c} owner puts a number on it`,
}
