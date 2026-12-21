/**
 * Arc Engine — ongoing storylines as first-class state.
 *
 * This is the spine that kills repetitive-news-feed syndrome. Instead of
 * emitting a news item every time something happens, the arc engine tracks
 * multi-game narratives (hot streaks, cinderella runs, rookie races, etc.) and
 * only fires news at meaningful story beats: arc creation, escalation past a
 * tension threshold, and resolution.
 *
 * Design constraints:
 *  - JSON-safe state (no Maps / classes / functions) — embeds in CareerSnapshot.
 *  - All randomness via seeded Rng — no Math.random, no wall-clock.
 *  - Ruleset-aware: draft/trade-deadline existence taken as arguments, not
 *    hardcoded. Pass seasonLength from the caller.
 *  - Returns NewsSeed objects; never pushes news itself.
 *  - Cap at MAX_LIVE_ARCS; evict lowest-tension resolved arcs first.
 */

import type { NewsCategory } from '@domain'
import type { Rng } from '@engine/shared/rng'
import type { ContentVariant } from './contentEngine'
import { renderTemplate } from './contentEngine'
import { pickStable, possessive } from './prose'

/* ─────────────────────────── public types ─────────────────────────── */

export type ArcKind =
  | 'hotStreak'
  | 'coldSpell'
  | 'breakoutSeason'
  | 'bustWatch'
  | 'milestoneWatch'
  | 'feud'
  | 'mentorship'
  | 'tradeRumor'
  | 'contractStandoff'
  | 'cinderellaTeam'
  | 'collapseTeam'
  | 'goalieDuel'
  | 'rookieRace'

export interface ArcBeat {
  day: number
  year: number
  /** One factual line referencing what happened. */
  summary: string
}

export interface Arc {
  id: string
  kind: ArcKind
  actors: {
    playerIds: string[]
    teamIds: string[]
  }
  /** 0–100. Rises as story escalates; drops on resolution. */
  tension: number
  startedDay: number
  startedYear: number
  beats: ArcBeat[]
  status: 'building' | 'peak' | 'resolved'
  /** Human-readable resolution note, set when status becomes 'resolved'. */
  resolution?: string
}

/** Full arcs state — JSON-safe, goes into CareerSnapshot as optional field. */
export interface ArcsState {
  arcs: Arc[]
  /** Monotonically increasing; used to generate stable arc IDs. */
  counter: number
  /** Milestone approaches already told (`${playerId}|${stat}|${milestone}`).
   *  The approach arc can be evicted by the live-arc cap and re-created; this
   *  is what stops "closing in on 100 goals" running four times at 91.
   *  Optional/additive. */
  announced?: string[]
}

/**
 * A news seed returned by tickArcs. The career layer converts these to
 * NewsItem objects (assigning IDs, marking unread, etc.) and pushes them into
 * the inbox. Never pushed here.
 */
export interface NewsSeed {
  category: NewsCategory
  headline: string
  body: string
  playerId?: string
  teamId?: string
  /** A8: how far this beat travels. 'ambient' = speculation, never the inbox;
   *  'ownClub' = league colour, mail only when it is one of your men. */
  reach?: 'ambient' | 'ownClub'
}

/**
 * Per-match-day fact bundle supplied by the career layer to the arc engine.
 *
 * Design: the career already holds all the data; this interface just says
 * which fields the arc engine needs.  The caller populates it after resolving
 * all match results for the day, then calls tickArcs().
 */
export interface ArcInputs {
  day: number
  year: number
  /** The regular season's last match day, in calendar days — for "late season" checks and "days left". */
  seasonLength: number
  /** Games per club in the season (82, 84 from 2026-27, a mod's own), for paces ("on pace for 60 points").
   *  Absent: `seasonLength` (callers that pass one number for both). */
  seasonGames?: number
  /** Results for every game played on this match day. */
  results: Array<{
    teamId: string
    oppId: string
    won: boolean
    goalsFor: number
    goalsAgainst: number
  }>
  /** Per-player line scores for today's games. */
  playerLines: Array<{
    playerId: string
    teamId: string
    goals: number
    assists: number
    points: number
    /** True for forwards playing >=10 minutes — filters "expected producers". */
    isForward: boolean
    /** True when this is a rookie (first full NHL season). */
    isRookie: boolean
    /**
     * Number of consecutive games (including today) in which this player
     * has scored at least one point.  Provided by the career layer when it
     * tracks per-player streaks.  Required for hotStreak new-arc detection.
     */
    consecutivePointGames?: number
    /**
     * Number of consecutive games (including today) this forward has gone
     * without a point.  Required for coldSpell new-arc detection.
     */
    scorelessStreak?: number
  }>
  /** How each team's rank shifted (negative = improved). */
  standingsDelta: Array<{
    teamId: string
    rank: number
    prevRank: number
    /** Pre-season projection; used for cinderella/collapse detection. */
    expectedRank?: number
  }>
  /**
   * Season-to-date totals for a player.
   * The arc engine calls this lazily; the career passes a closure that reads
   * from its playerTotals map.
   */
  seasonTotals: (playerId: string) => {
    goals: number
    assists: number
    points: number
    gamesPlayed: number
  }
  /**
   * Career totals (all seasons combined) — used for milestone detection.
   * Optional: if absent, milestoneWatch arcs are not created.
   */
  careerTotals?: (playerId: string) => {
    goals: number
    points: number
    gamesPlayed: number
  }
  /**
   * Expected-production baseline for breakout/bust detection.
   * Optional: if absent those detectors are skipped.
   */
  expectedPoints?: (playerId: string) => number | undefined

  /**
   * True for the GM's own club and its division rivals: the clubs whose streaks
   * and slumps are worth a post at every rung. Everyone else's run is league
   * news only once it is a long one (STORY-ALIVE pillar 1: cut the volume
   * before deepening the pools). Absent: every club counts as near.
   */
  nearUser?: (teamId: string) => boolean
  /** Per-player name lookup (for headline text). */
  playerName: (playerId: string) => string
  /** Per-team name lookup. */
  teamName: (teamId: string) => string
}

/* ─────────────────────────── constants ─────────────────────────── */

/** Hard cap on live arcs to keep state size bounded. */
const MAX_LIVE_ARCS = 24

/** Tension thresholds that trigger escalation news. */
const TENSION_THRESHOLD_MID = 40
const TENSION_THRESHOLD_HIGH = 70
/** A point streak is first worth a post at this length (shorter runs are tracked, not posted). */
const STREAK_NEWS_AT = 7

/* ─────────────────────────── helpers ─────────────────────────── */

function makeId(counter: number): string {
  return `arc${counter}`
}

function addBeat(arc: Arc, day: number, year: number, summary: string): void {
  arc.beats.push({ day, year, summary })
}

/**
 * Clamp tension to [0, 100] and promote status:
 *   tension > 70 → 'peak'
 *   tension > 0  → 'building'
 */
function setTension(arc: Arc, t: number): void {
  arc.tension = Math.max(0, Math.min(100, t))
  if (arc.status !== 'resolved') {
    arc.status = arc.tension >= TENSION_THRESHOLD_HIGH ? 'peak' : 'building'
  }
}

/** Evict arcs to stay under MAX_LIVE_ARCS cap. Resolved + lowest-tension go first. */
function enforceCapInPlace(state: ArcsState): void {
  if (state.arcs.length <= MAX_LIVE_ARCS) return

  // Sort: resolved first, then by tension ascending within each status group.
  state.arcs.sort((a, b) => {
    const statusScore = (s: Arc['status']): number =>
      s === 'resolved' ? 0 : s === 'building' ? 1 : 2
    const ss = statusScore(a.status) - statusScore(b.status)
    if (ss !== 0) return ss
    return a.tension - b.tension
  })

  state.arcs = state.arcs.slice(state.arcs.length - MAX_LIVE_ARCS)
}

/* ─────────────────────────── public initializer ─────────────────────────── */

export function createInitialArcsState(): ArcsState {
  return { arcs: [], counter: 0 }
}

/* ─────────────────────────── external arc management helpers ─────────────────────────── */

/**
 * Create an arc externally (locker-room, tentpole, trade-rumor modules).
 * Returns the new Arc so callers can reference its id.
 */
export function createArc(
  state: ArcsState,
  kind: ArcKind,
  actors: Arc['actors'],
  summary: string,
  day: number,
  year: number,
): Arc {
  state.counter += 1
  const arc: Arc = {
    id: makeId(state.counter),
    kind,
    actors,
    tension: 30,
    startedDay: day,
    startedYear: year,
    beats: [{ day, year, summary }],
    status: 'building',
  }
  state.arcs.push(arc)
  enforceCapInPlace(state)
  return arc
}

/** Add a beat and adjust tension. */
export function escalateArc(
  state: ArcsState,
  arcId: string,
  beatSummary: string,
  tensionDelta: number,
  day: number,
  year: number,
): Arc | undefined {
  const arc = state.arcs.find(a => a.id === arcId)
  if (!arc || arc.status === 'resolved') return undefined
  addBeat(arc, day, year, beatSummary)
  setTension(arc, arc.tension + tensionDelta)
  return arc
}

/** Mark an arc resolved; sets resolution text and freezes tension. */
export function resolveArc(
  state: ArcsState,
  arcId: string,
  beatSummary: string,
  day: number,
  year: number,
): Arc | undefined {
  const arc = state.arcs.find(a => a.id === arcId)
  if (!arc || arc.status === 'resolved') return undefined
  addBeat(arc, day, year, beatSummary)
  arc.status = 'resolved'
  arc.resolution = beatSummary
  return arc
}

/** Order-independent key for the set of players a relationship arc links. */
function actorKey(playerIds: string[]): string {
  return [...playerIds].sort().join('|')
}

/**
 * Relationship arcs (feud/mentorship) are seeded by events, not game data. If an
 * unresolved arc of the same kind already links the SAME set of players, escalate
 * that one (new beat + tension) instead of spawning a duplicate — so a feud that
 * keeps flaring becomes one intensifying saga, not five parallel copies. Returns
 * the arc that was created or escalated.
 */
export function createOrEscalateRelationshipArc(
  state: ArcsState,
  kind: 'feud' | 'mentorship',
  playerIds: string[],
  teamIds: string[],
  summary: string,
  day: number,
  year: number,
  tensionDelta = 15,
): Arc {
  const key = actorKey(playerIds)
  const existing = state.arcs.find(
    a => a.kind === kind && a.status !== 'resolved' && actorKey(a.actors.playerIds) === key,
  )
  if (existing) {
    escalateArc(state, existing.id, summary, tensionDelta, day, year)
    return existing
  }
  return createArc(state, kind, { playerIds, teamIds }, summary, day, year)
}

/* ─────────────────────────── ordinal helper ─────────────────────────── */

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/* ─────────────────────────── detector: hot streak ─────────────────────────── */

/**
 * hotStreak: a player has recorded a point in 4 or more consecutive games.
 *  - Created at 4-game mark.
 *  - Escalates (news) each time tension crosses 40/70.
 *  - Resolved when the player goes scoreless.
 */
/* ───────────────────────── streak & slump vocabulary ─────────────────────
 * Measured over four simmed seasons, ONE sentence — "{name} has recorded a
 * point in each of their last {n} games, emerging as one of the hottest
 * players in the league" — accounted for 713 of the 10,000 sentences the game
 * wrote. Its partner, the snapped-streak line, another 358. That is not a
 * writing problem, it is an architecture problem: a detector that fires two
 * hundred times a season had exactly one thing to say.
 *
 * Authored pools, per EXCELLENCE.md §4. Selection is most-specific-wins with
 * a stable per-player key rather than a roll, so a given man's heater reads
 * the same way all week (it is one story, told once) while the next man's
 * reads differently. `text` is the headline, `text2` the body.
 *
 * Slots: {name} {n} {team}
 */

/** A point in each of the last {n}. ctx: n, star. */
const HOT_STREAK_POOL: ContentVariant[] = [
  { id: 'arc.hot.monster', conditions: { minN: 14 },
    text: `{n} straight for {name}, and counting`,
    text2: `Fourteen games is where a hot stretch stops being a hot stretch. {name} has a point in every one of them, and the league has started building game plans around a single man.` },
  { id: 'arc.hot.monster.b', conditions: { minN: 14 },
    text: `{name} has not been stopped in {n} games`,
    text2: `Runs like this are how careers get remembered rather than merely recorded. {n} consecutive games with a point for {name}, and the {team} are being carried by one man.` },
  { id: 'arc.hot.long', conditions: { minN: 10 },
    text: `{name} makes it {n} in a row`,
    text2: `Double digits. {name} has not been held off the sheet in a month, and defencemen are starting to talk about him the way they talk about weather.` },
  { id: 'arc.hot.long.b', conditions: { minN: 10 },
    text: `{n} games, {n} nights on the scoresheet for {name}`,
    text2: `The kind of stretch that changes a season's arithmetic. {name} has a point in {n} straight, and the {team} have quietly climbed while he has done it.` },
  { id: 'arc.hot.long.c', conditions: { minN: 10 },
    text: `Somebody has to stop {name}`,
    text2: `Ten and counting. Nobody has found the answer to {name} in {n} games, and the coaches who thought they had one are watching the tape again.` },
  { id: 'arc.hot.monster.c', conditions: { minN: 14 },
    text: `{name} is at {n} and still going`,
    text2: `Nobody in the league has a longer active run. {name} has found the scoresheet in {n} straight games for the {team}.` },
  { id: 'arc.hot.monster.d', conditions: { minN: 14 },
    text: `{n} straight for {name}, and the {team} keep riding it`,
    text2: `Point streaks this long get remembered. {name} has one in every game since the run started, {n} of them.` },
  { id: 'arc.hot.long.d', conditions: { minN: 10 },
    text: `{name} pushes his run to {n}`,
    text2: `Three weeks and more without a blank night. {name} has a point in {n} straight for the {team}.` },
  { id: 'arc.hot.long.e', conditions: { minN: 10 },
    text: `{n} games and {name} still hasn't been held`,
    text2: `Matchups, checking lines, the other team's best pair: none of it has kept {name} off the sheet in {n} games.` },
  { id: 'arc.hot.long.f', conditions: { minN: 10 },
    text: `The run reaches {n} for {name}`,
    text2: `Whoever the other bench sends out against him, {name} has found a way onto the sheet for {n} games.` },
  { id: 'arc.hot.long.g', conditions: { minN: 10 },
    text: `{name}, {n} for {n}`,
    text2: `{n} games, at least a point in every one. {name} is the reason the {team} have been hard to beat this month.` },
  { id: 'arc.hot.long.h', conditions: { minN: 10 },
    text: `Another night on the sheet for {name}: {n} straight`,
    text2: `Somewhere around game eight it stopped being a hot week. At {n} games, {name} is the longest-running story on the {team}.` },
  { id: 'arc.hot.star', conditions: { star: true, minN: 7 },
    text: `{name}: the best player in the building, {n} nights running`,
    text2: `{name} is doing what {name} is paid to do, only without a night off: {n} consecutive games with a point, and no obvious sign of the end.` },
  { id: 'arc.hot.star.b', conditions: { star: true, minN: 7 },
    text: `{name} turns it on: {n} straight`,
    text2: `This is the version of {name} the {team} budgeted for. {n} games in a row with a point, and the bench has stopped holding its breath.` },
  { id: 'arc.hot.star.c', conditions: { star: true, minN: 7 },
    text: `{n} in a row, and {name} is dictating games again`,
    text2: `{name} has a point in {n} consecutive games, and the other bench has started matching lines against him.` },
  { id: 'arc.hot.star.d', conditions: { star: true, minN: 7 },
    text: `{name} will not cool off`,
    text2: `A week ago it was a nice stretch. At {n} games it is the story of {teamPoss} month.` },
  { id: 'arc.hot.star.e', conditions: { star: true, minN: 7 },
    text: `{name} has found another gear`,
    text2: `{n} straight games with a point. The {team} knew what they had; the rest of the league is being reminded nightly.` },
  { id: 'arc.hot.star.f', conditions: { star: true, minN: 7 },
    text: `{n} games, no quiet nights for {name}`,
    text2: `Every opponent has had a plan for {name} this week. None of them has kept him off the scoresheet. That's {n} in a row.` },
  { id: 'arc.hot.star.g', conditions: { star: true, minN: 7 },
    text: `The {team} ride {name} through a {n}-game run`,
    text2: `When the other lines go quiet, {name} does not. A point in each of his last {n}, and the room is following him.` },
  { id: 'arc.hot.star.h', conditions: { star: true, minN: 7 },
    text: `{name}'s streak reaches {n}`,
    text2: `No slump in sight: {n} consecutive games with a point, and {name} looks like he could keep this going for a while yet.` },
  { id: 'arc.hot.star.short', conditions: { star: true },
    text: `{name} is heating up: {n} straight with a point`,
    text2: `Nothing surprising about the name; the run is the story. {n} games in a row on the scoresheet for {name}.` },
  { id: 'arc.hot.star.short.b', conditions: { star: true },
    text: `{n} straight for {name}`,
    text2: `The best player on the {team} roster is playing like it. {name} has a point in each of his last {n}.` },
  { id: 'arc.hot.star.short.c', conditions: { star: true },
    text: `{name} finds his level: {n} in a row`,
    text2: `A quiet start and then this. {n} consecutive games with a point for {name}, and the underlying numbers say it is not luck.` },
  { id: 'arc.hot.star.short.d', conditions: { star: true },
    text: `{name} on the sheet again, {n} in a row now`,
    text2: `The {team} have needed him and he has turned up: {n} straight games with at least a point for {name}.` },
  { id: 'arc.hot.star.short.e', conditions: { star: true },
    text: `Another night, another point for {name}: {n} straight`,
    text2: `{n} games in a row. Nobody in this league does that by accident.` },
  { id: 'arc.hot.unlikely', conditions: { star: false, minN: 8 },
    text: `Nobody had {name} on {n} straight`,
    text2: `This is not the man anyone circled in October. {name} has a point in {n} consecutive games, and the {team} are finding him more ice time.` },
  { id: 'arc.hot.unlikely.b', conditions: { star: false, minN: 8 },
    text: `{name} is not supposed to do this`,
    text2: `Depth players get hot; they do not usually stay hot for {n} games. The {team} are not asking questions about it yet.` },
  { id: 'arc.hot.unlikely.c', conditions: { star: false, minN: 8 },
    text: `{n} in a row from an unlikely source`,
    text2: `{name} has a point in {n} straight, which is more than anyone projected for his whole quarter of the season.` },
  { id: 'arc.hot.a',
    text: `{name} on fire: a {n}-game point streak`,
    text2: `{name} has recorded a point in each of the last {n} games, one of the hottest runs in the league right now.` },
  { id: 'arc.hot.b',
    text: `{n} in a row for {name}`,
    text2: `Whatever {name} found, he has not put it down: {n} straight games with at least a point.` },
  { id: 'arc.hot.c',
    text: `{name} cannot be kept off the sheet`,
    text2: `A goal here, a secondary assist there, but always something. {n} consecutive games with a point for {name}.` },
  { id: 'arc.hot.d',
    text: `{name} rides a {n}-game run`,
    text2: `The {team} have been carried for a fortnight. {name} has a point in {n} straight and his linemates are eating off it.` },
  { id: 'arc.hot.e',
    text: `{name} keeps it going: {n} games`,
    text2: `Not spectacular, just relentless. {name} has found a point in {n} straight nights.` },
  { id: 'arc.hot.f',
    text: `{name} extends his streak to {n}`,
    text2: `Goals some nights, assists on others: {name} has found a way onto the sheet in {n} straight.` },
  { id: 'arc.hot.g',
    text: `{n} straight with a point: {name} is rolling`,
    text2: `The {team} keep putting {name} over the boards and he keeps producing. That's {n} games running.` },
  { id: 'arc.hot.h',
    text: `{name} does it again`,
    text2: `Another point, another night. {name} is up to {n} consecutive games for the {team}.` },
  { id: 'arc.hot.i',
    text: `Hard to keep {name} quiet right now`,
    text2: `{n} games in a row with a point. Opposing coaches have started talking about {name} by name.` },
]

/** The streak ends. ctx: n. */
const STREAK_SNAPPED_POOL: ContentVariant[] = [
  { id: 'arc.snap.monster', conditions: { minN: 14 },
    text: `It ends at {n}: {name} held off the sheet`,
    text2: `Every streak ends and this one took a long time to. {name} finishes at {n} games, a number that belongs on a franchise list.` },
  { id: 'arc.snap.monster.b', conditions: { minN: 14 },
    text: `{n} games, and then it stops`,
    text2: `The run is over. {name} goes without a point for the first time since the calendar turned, and {n} straight is a number the {team} will be quoting for years.` },
  { id: 'arc.snap.long', conditions: { minN: 10 },
    text: `{namePoss} {n}-game point streak is over`,
    text2: `A quiet night, and a run that lasted more than a month is done. {n} games, and the {team} will take that trade every time.` },
  { id: 'arc.snap.long.b', conditions: { minN: 10 },
    text: `Held scoreless: {namePoss} run dies at {n}`,
    text2: `Somebody finally solved him. {name} finishes a {n}-game point streak with a quiet sixty minutes, and the {team} will not be complaining about the month it bought them.` },
  { id: 'arc.snap.long.c', conditions: { minN: 10 },
    text: `The {n}-game streak is done`,
    text2: `{name} could not extend it. It ends at {n}, which is long enough that the ending is a story in itself.` },
  { id: 'arc.snap.long.d', conditions: { minN: 10 },
    text: `{namePoss} run ends at {n}`,
    text2: `Held off the scoresheet for the first time in {n} games. The {team} got a month of offence out of it.` },
  { id: 'arc.snap.long.e', conditions: { minN: 10 },
    text: `No point for {name}, and {n} straight goes in the books`,
    text2: `It ended on an ordinary night against an ordinary checking line. {n} games is not ordinary.` },
  { id: 'arc.snap.long.f', conditions: { minN: 10 },
    text: `{name} blanked for the first time in {n}`,
    text2: `The streak is over. {name} had a point in {n} straight before tonight.` },
  { id: 'arc.snap.a',
    text: `{namePoss} {n}-game point streak snapped`,
    text2: `{name} went scoreless tonight, ending a {n}-game run that had put him among the hottest players in the league.` },
  { id: 'arc.snap.b',
    text: `The run stops at {n} for {name}`,
    text2: `No point tonight for {name}, and the {n}-game streak goes into the books. He looked like he wanted it in the third.` },
  { id: 'arc.snap.c',
    text: `{name} blanked, streak done at {n}`,
    text2: `It had to happen. {name} is off the scoresheet for the first time in {n} games. The {team} need the version of him that made the run.` },
  { id: 'arc.snap.d',
    text: `{n} games, then nothing: {namePoss} streak closes`,
    text2: `The chances were there. They did not go in. {namePoss} point streak ends at {n}.` },
  { id: 'arc.snap.e',
    text: `{name} finally goes quiet`,
    text2: `A {n}-game point streak ends the way most of them do: not with a bad night, just an ordinary one.` },
  { id: 'arc.snap.f',
    text: `{name} held off the sheet; streak over at {n}`,
    text2: `A quiet sixty minutes ends it. {name} had a point in each of his previous {n} games.` },
  { id: 'arc.snap.g',
    text: `{namePoss} streak stops at {n}`,
    text2: `{name} took his shots and didn't get one. The run that carried the {team} for two weeks is over.` },
  { id: 'arc.snap.h',
    text: `Nothing for {name} tonight, and the run is done`,
    text2: `{n} straight games with a point, then a blank. He'll start another one soon enough.` },
]

/** A producer goes {n} without a point. ctx: n. */
const COLD_SPELL_POOL: ContentVariant[] = [
  { id: 'arc.cold.deep', conditions: { minN: 12 },
    text: `{n} games without a point for {name}`,
    text2: `This has stopped being a slump and started being a question. {name} has gone {n} games without a point, and the coaching staff are running out of places to hide the minutes.` },
  { id: 'arc.cold.deep.b', conditions: { minN: 12 },
    text: `Nothing for {n} games: what is wrong with {name}?`,
    text2: `A dozen games is not variance. {name} has not registered a point in {n}, and the {team} have started asking whether it is the body or the head.` },
  { id: 'arc.cold.deep.c', conditions: { minN: 12 },
    text: `{name}: {n} games, no points`,
    text2: `{n} games is long enough for the line combinations to start changing around him. {name} still hasn't found the sheet.` },
  { id: 'arc.cold.deep.d', conditions: { minN: 12 },
    text: `{namePoss} drought hits {n}`,
    text2: `{name} is {n} games without a point, and every one of those games is on the record.` },
  { id: 'arc.cold.deep.e', conditions: { minN: 12 },
    text: `{n} straight without a point: the {team} wait on {name}`,
    text2: `A month of hockey and nothing to show for it. Healthy scratches have been threatened for less than {n} blank games.` },
  { id: 'arc.cold.deep.f', conditions: { minN: 12 },
    text: `Still waiting on {name}`,
    text2: `{n} games now. Whatever {name} is doing right, the {team} need the part that ends up on the scoresheet.` },
  { id: 'arc.cold.long', conditions: { minN: 9 },
    text: `Still nothing for {name}: {n} games and counting`,
    text2: `{n} games, no points. {name} is getting looks and not getting bounces, and the difference between those two things matters less every night.` },
  { id: 'arc.cold.long.b', conditions: { minN: 9 },
    text: `{name} is stuck on empty`,
    text2: `The minutes are still there and the production is not. {n} games without a point for {name}, and the coach's patience is a finite resource.` },
  { id: 'arc.cold.long.c', conditions: { minN: 9 },
    text: `{n} straight blanks for {name}`,
    text2: `It is long past a bad week. {name} has gone {n} games without a point and the {team} are carrying him while he works it out.` },
  { id: 'arc.cold.long.d', conditions: { minN: 9 },
    text: `{name} goes {n} without a point`,
    text2: `It has been {n} games since he last got one, and every shift of his is being watched now.` },
  { id: 'arc.cold.long.e', conditions: { minN: 9 },
    text: `{n} games and nothing for {name}`,
    text2: `None of {namePoss} shifts have counted for {n} games. That's how long since his last point.` },
  { id: 'arc.cold.long.f', conditions: { minN: 9 },
    text: `The {team} are still waiting on {name}`,
    text2: `{n} straight games without a point. Coaches call it a grind. {name} would call it something else.` },
  { id: 'arc.cold.long.g', conditions: { minN: 9 },
    text: `{namePoss} slump reaches {n}`,
    text2: `{name} has gone {n} games without a goal or an assist. At this point the {team} would take one off a skate.` },
  { id: 'arc.cold.long.h', conditions: { minN: 9 },
    text: `{name}, {n} games dry`,
    text2: `No points in {n}. For a player the {team} lean on for offence, that is a long time.` },
  { id: 'arc.cold.long.i', conditions: { minN: 9 },
    text: `When does it turn for {name}?`,
    text2: `{n} games without a point, and the {team} are asking the question out loud now.` },
  { id: 'arc.cold.long.j', conditions: { minN: 9 },
    text: `{n} blank nights for {name}`,
    text2: `{name} has played {n} straight without a point. Nobody on the {team} needs a reminder of the number.` },
  { id: 'arc.cold.a',
    text: `{name} in a {n}-game point drought`,
    text2: `{name}, expected to produce, has gone {n} games without a point. The slump is raising eyebrows around the league.` },
  { id: 'arc.cold.b',
    text: `{name} cannot buy one: {n} straight blanks`,
    text2: `Posts, pads, and a goalie's glove. {name} has gone {n} games without a point and it is not for want of trying.` },
  { id: 'arc.cold.c',
    text: `{n} quiet nights in a row for {name}`,
    text2: `The {team} need more than this. {name} has not registered a point in {n} games.` },
  { id: 'arc.cold.d',
    text: `{name} has gone cold`,
    text2: `{n} games without a point for {name}. Nobody is calling it a bad week any more.` },
  { id: 'arc.cold.e',
    text: `The chances are there for {name}; the points are not`,
    text2: `{name} is {n} games without a point. Watch the shifts and he looks fine, which is either reassuring or the most worrying part.` },
  { id: 'arc.cold.f',
    text: `{name} is stuck at {n} without a point`,
    text2: `{name} has been held off the sheet for {n} straight. The {team} expected more by now.` },
  { id: 'arc.cold.g',
    text: `A dry spell for {name}`,
    text2: `{n} games, no goals, no assists. It happens to everybody who plays long enough. It is happening to {name} now.` },
  { id: 'arc.cold.h',
    text: `{n} games without a point: {name} needs one`,
    text2: `The {team} count on {name} for offence and haven't had any from him in {n}.` },
  { id: 'arc.cold.i',
    text: `{name} looking for his first point in {n}`,
    text2: `It has been {n} games since {name} was on the scoresheet. One bounce and nobody remembers this week.` },
  { id: 'arc.cold.j',
    text: `Quiet stretch for {name}`,
    text2: `{name} hasn't registered a point in {n} games. The {team} will want that number to stop climbing.` },
]

/** A drought ends. {n} = games it lasted. */
const SLUMP_BROKEN_POOL: ContentVariant[] = [
  { id: 'arc.unslump.a', text: `{name} ends {n}-game drought`,
    text2: `{name} got on the scoresheet again after {n} games without a point.` },
  { id: 'arc.unslump.b', text: `Finally: {name} back on the board`,
    text2: `{n} games without a point, and then one. {name} will take it however it came.` },
  { id: 'arc.unslump.c', text: `{name} breaks through after {n} quiet games`,
    text2: `The drought is over for {name}. It lasted {n} games.` },
  { id: 'arc.unslump.d', text: `{name} snaps his point drought`,
    text2: `{name} had gone {n} games without a point. Not any more.` },
  { id: 'arc.unslump.e', text: `The {n}-game wait is over for {name}`,
    text2: `{name} finally found the scoresheet. The {team} will hope it opens something up.` },
  { id: 'arc.unslump.f', text: `{name} gets one`,
    text2: `{n} games without, and then a point. That's one off his back.` },
  { id: 'arc.unslump.g', text: `{namePoss} {n}-game wait ends`,
    text2: `Back on the sheet. {name} ends a {n}-game dry spell for the {team}.` },
  { id: 'arc.unslump.h', text: `Drought over for {name}`,
    text2: `{n} games was as long as it got. {name} finally has a point to show for his shifts.` },
  { id: 'arc.unslump.i', text: `{name} back on the scoresheet`,
    text2: `The first point for {name} in {n} games. The {team} will take it.` },
  { id: 'arc.unslump.j', text: `{name} snaps out of it`,
    text2: `{n} straight blanks, then a point. That's the slump done for {name}.` },
  { id: 'arc.unslump.long.a', conditions: { minN: 10 }, text: `{name} ends a {n}-game drought`,
    text2: `{n} games is a long time for a player the {team} count on to score. {name} is back on the board.` },
  { id: 'arc.unslump.long.b', conditions: { minN: 10 }, text: `Relief for {name}: {n} games, then a point`,
    text2: `The longest stretch of {namePoss} season without a point is over at {n} games.` },
  { id: 'arc.unslump.long.c', conditions: { minN: 10 }, text: `{name} off the schneid after {n} games`,
    text2: `{name} had not registered a point in {n} games. He did tonight.` },
  { id: 'arc.unslump.long.d', conditions: { minN: 10 }, text: `{name} finally scores again`,
    text2: `{n} games without a point is over, and the {team} get a scorer back.` },
  { id: 'arc.unslump.long.e', conditions: { minN: 10 }, text: `The {n}-game slump is done for {name}`,
    text2: `{name} had gone the better part of a month without a point. He has one now.` },
  { id: 'arc.unslump.long.f', conditions: { minN: 10 }, text: `At last for {name}: a point after {n}`,
    text2: `{n} games. Every one of them a question about {name}. Tonight he answered one.` },
  { id: 'arc.unslump.long.g', conditions: { minN: 10 }, text: `{name} ends the drought at {n}`,
    text2: `{n} games of nothing, then a point. {name} can stop being asked about it.` },
  { id: 'arc.unslump.long.h', conditions: { minN: 10 }, text: `{name} on the board after {n} dry games`,
    text2: `{name} goes {n} games without a point and then finds one. The {team} hope it's the first of many.` },
]

/** A player running well above his projection. {pace} {pct} */
const BREAKOUT_POOL: ContentVariant[] = [
  { id: 'arc.bo.a', text: `Breakout season: {name} on pace for {pace} points`,
    text2: `{name} is running {pct}% ahead of what anyone projected. The {team} did not plan for this, and will not complain.` },
  { id: 'arc.bo.b', text: `{name} is having the year of his career`,
    text2: `On pace for {pace} points, well clear of the preseason number. Whether it holds is the question.` },
  { id: 'arc.bo.c', text: `Nobody saw {name} coming`,
    text2: `{name} is on a {pace}-point pace, {pct}% above his projection.` },
  { id: 'arc.bo.d', text: `{namePoss} numbers keep climbing`,
    text2: `A {pace}-point pace for {name}. He is making the preseason projection look silly.` },
  { id: 'arc.bo.e', text: `{name} outrunning his projection`,
    text2: `{pct}% above expectations and holding. {name} is on pace for {pace}.` },
  { id: 'arc.bo.f', text: `Is {name} for real?`,
    text2: `{name} is on pace for {pace} points. The underlying game suggests some of it is.` },
  { id: 'arc.bo.g', text: `{name} forcing his way up the depth chart`,
    text2: `On a {pace}-point pace, {name} is producing like a top-six player whatever the lineup card says.` },
  { id: 'arc.bo.h', text: `Surprise of the season: {name}`,
    text2: `{name} was projected well short of this. He is on pace for {pace} points.` },
]

/** A player running well below his projection. {pace} {expected} */
const BUST_POOL: ContentVariant[] = [
  { id: 'arc.bu.a', text: `{name} off to a costly slow start`,
    text2: `{name} is on pace for {pace} points, well short of the {expected} expected of him.` },
  { id: 'arc.bu.b', text: `Where is {namePoss} offence?`,
    text2: `A {pace}-point pace for a player projected for {expected}. The {team} need more.` },
  { id: 'arc.bu.c', text: `{name} not producing`,
    text2: `{name} is tracking for {pace} points. The projection was {expected}.` },
  { id: 'arc.bu.d', text: `Slow start for {name}`,
    text2: `The points have not come for {name}: on pace for {pace}, against an expectation of {expected}.` },
  { id: 'arc.bu.e', text: `{name} well off his pace`,
    text2: `{name} was projected for {expected} points. At this rate he gets {pace}.` },
  { id: 'arc.bu.f', text: `The {team} are waiting on {name}`,
    text2: `{name} has not found his game yet. A {pace}-point pace from a man expected to put up {expected}.` },
  { id: 'arc.bu.g', text: `Early questions about {name}`,
    text2: `On pace for {pace} points. Nobody expected {name} to be this quiet.` },
  { id: 'arc.bu.h', text: `{name} searching for his game`,
    text2: `{name} is well behind his usual production: a {pace}-point pace against a projection of {expected}.` },
]

/** A club running well ahead of its projection. {name} {rank} {expected} {gap} */
const CINDERELLA_POOL: ContentVariant[] = [
  { id: 'arc.cin.a', text: `{name} beating all expectations`,
    text2: `Projected {expected}, sitting {rank}. {name} are {gap} places ahead of where anyone had them.` },
  { id: 'arc.cin.b', text: `{name} are for real, or close to it`,
    text2: `{rank} in the league against a preseason projection of {expected}. It is getting harder to call it a hot start.` },
  { id: 'arc.cin.c', text: `Nobody picked {name} to be here`,
    text2: `The preseason consensus had them {expected}. They are {rank}.` },
  { id: 'arc.cin.d', text: `{name} {gap} places ahead of schedule`,
    text2: `{name} are {rank}, well clear of a projected {expected}.` },
  { id: 'arc.cin.e', text: `Nobody saw {name} coming`,
    text2: `{name} were supposed to be {expected}. They are {rank}, and nobody around the league is laughing.` },
  { id: 'arc.cin.f', text: `{name} keep proving the projections wrong`,
    text2: `{rank} in the standings, {gap} places better than forecast.` },
  { id: 'arc.cin.g', text: `The {name} question: can it last?`,
    text2: `Ranked {rank} after being projected {expected}. The schedule gets harder from here.` },
  { id: 'arc.cin.h', text: `{name} outrunning their forecast`,
    text2: `A projected {expected}-place team is sitting {rank}. At some point that stops being luck.` },
]

/** A club running well behind its projection. {name} {rank} {expected} {gap} */
const COLLAPSE_TEAM_POOL: ContentVariant[] = [
  { id: 'arc.col.a', text: `{name} in freefall, {gap} places below projection`,
    text2: `{name} were projected around {expected} and sit {rank}. Something has gone wrong.` },
  { id: 'arc.col.b', text: `What happened to {name}?`,
    text2: `A preseason {expected} is now {rank}. {gap} places of daylight between the plan and the table.` },
  { id: 'arc.col.c', text: `{name} well off the pace`,
    text2: `{name} were meant to be {expected}. They are {rank}.` },
  { id: 'arc.col.d', text: `Trouble for {name}: {rank} and sinking`,
    text2: `The projection said {expected}. The standings say {rank}.` },
  { id: 'arc.col.e', text: `{name} can't find their game`,
    text2: `Ranked {rank} against a preseason {expected}. The questions are starting to get pointed.` },
  { id: 'arc.col.f', text: `Where does it go from here for {name}?`,
    text2: `{name} are {gap} places below where they were projected to be. There is time, but less every week.` },
  { id: 'arc.col.g', text: `{name} sliding the wrong way`,
    text2: `{rank} in the league. The preseason number was {expected}.` },
  { id: 'arc.col.h', text: `{name} {gap} places behind the plan`,
    text2: `{name} sit {rank}, a long way short of a projected {expected}.` },
]

/** A breakout holds: {pace} {expected} {pts} {gp}. */
const BREAKOUT_HOLDS_POOL: ContentVariant[] = [
  { id: 'arc.boh.a', text: `{namePoss} breakout season continues`, text2: `{name} is on pace for {pace} points, well above the {expected} anyone projected.` },
  { id: 'arc.boh.b', text: `{name} keeps it up`, text2: `{pts} points in {gp} games. The {pace}-point pace is holding, and the projection was {expected}.` },
  { id: 'arc.boh.c', text: `No sign of {name} slowing down`, text2: `Still on a {pace}-point pace. The preseason number was {expected}, and nobody is quoting it any more.` },
  { id: 'arc.boh.d', text: `{name} is still outrunning his projection`, text2: `{pts} in {gp}: a {pace}-point season if it holds, against an expectation of {expected}.` },
]
/** A breakout cools. {pts} {gp} */
const PACE_COOLS_POOL: ContentVariant[] = [
  { id: 'arc.boc.a', text: `{namePoss} breakout pace cools`, text2: `{namePoss} scoring has settled after the hot start. He sits at {pts} points in {gp} games.` },
  { id: 'arc.boc.b', text: `{name} comes back to earth`, text2: `The scoring has slowed. {name} is at {pts} points in {gp} games, closer to what was expected of him.` },
  { id: 'arc.boc.c', text: `The hot start is over for {name}`, text2: `{pts} points in {gp} games is still a good season. It is no longer a surprising one.` },
  { id: 'arc.boc.d', text: `{namePoss} pace levels off`, text2: `After a fast start, {name} has {pts} points in {gp} games, and the pace is back near his projection.` },
]
/** A slow start deepens. {pace} {expected} {pts} {gp} */
const BUST_DEEPENS_POOL: ContentVariant[] = [
  { id: 'arc.bud.a', text: `{name} falling far short of expectations`, text2: `{name} is on pace for {pace} points, against an expectation of {expected}.` },
  { id: 'arc.bud.b', text: `Still no offence from {name}`, text2: `{pts} points in {gp} games. The projection was {expected} for the season; the pace is {pace}.` },
  { id: 'arc.bud.c', text: `{namePoss} slow start is now a slow season`, text2: `{gp} games in, {name} has {pts} points. He was expected to be on his way to {expected}.` },
  { id: 'arc.bud.d', text: `{name} is still searching`, text2: `A {pace}-point pace from a man projected for {expected}.` },
]
/** A slow start recovers. {pts} {gp} */
const BUST_LIFTS_POOL: ContentVariant[] = [
  { id: 'arc.bul.a', text: `{name} quiets the talk about his start`, text2: `{namePoss} numbers have come back. He now has {pts} points in {gp} games.` },
  { id: 'arc.bul.b', text: `{name} has found his game`, text2: `The slow start is behind him: {pts} points in {gp} games and climbing.` },
  { id: 'arc.bul.c', text: `{name} is producing again`, text2: `{pts} points through {gp} games, and the pace is back near his projection.` },
  { id: 'arc.bul.d', text: `Back on track for {name}`, text2: `After a quiet first stretch, {name} is up to {pts} points in {gp} games.` },
]

/** A pace beat: stable per man and rung. */
function paceBeat(
  pool: ContentVariant[], key: string, name: string,
  t: { points: number; gamesPlayed: number }, extra: Record<string, string> = {},
): { headline: string; body: string } {
  return streakBeat(pool, {}, key, { ...slotsFor(name, 0, extra['team'] ?? 'club'), pts: String(t.points), gp: String(t.gamesPlayed), ...extra })
}

/** Slots every streak/slump frame may use. Possessives are built, never
 *  hard-coded: half the club names in hockey end in s. */
function slotsFor(name: string, n: number, team: string): Record<string, string> {
  return { name, n: String(n), team, namePoss: possessive(name), teamPoss: possessive(team) }
}

/** The season line closing a long-run post, phrased several ways so the same
 *  fact doesn't read as the same sentence every time. Stable per man and rung. */
function seasonLineSentence(pid: string, year: number, n: number, t: { points: number; gamesPlayed: number; goals: number }): string {
  const forms = [
    `He has ${t.points} points in ${t.gamesPlayed} games this season.`,
    `That puts him at ${t.points} points through ${t.gamesPlayed} games.`,
    `His season line: ${t.goals} ${t.goals === 1 ? 'goal' : 'goals'}, ${t.points} points, ${t.gamesPlayed} games.`,
    `${t.points} points in ${t.gamesPlayed} games, and climbing.`,
    `On the year he's at ${t.points} points in ${t.gamesPlayed} games played.`,
  ]
  let h = n
  for (const ch of `${pid}|${year}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return forms[h % forms.length]!
}

/** Render an authored streak/slump beat. Stable per man per season, so one
 *  story is told one way — and two men's runs never read identically. */
function streakBeat(
  pool: ContentVariant[],
  ctx: Record<string, string | number | boolean>,
  key: string,
  slots: Record<string, string>
): { headline: string; body: string } {
  const v = pickStable(pool, ctx, key) ?? pool[pool.length - 1]!
  return { headline: renderTemplate(v.text, slots), body: renderTemplate(v.text2 ?? '', slots) }
}

function detectHotStreak(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  // Build per-player game-by-game point flags from today's lines.
  const scorersToday = new Set(
    inputs.playerLines
      .filter(pl => pl.points > 0)
      .map(pl => pl.playerId),
  )

  // Find existing hotStreak arcs.
  const existing = state.arcs.filter(
    a => a.kind === 'hotStreak' && a.status !== 'resolved',
  )

  const handled = new Set<string>()

  for (const arc of existing) {
    const pid = arc.actors.playerIds[0]
    if (!pid) continue
    handled.add(pid)

    if (!scorersToday.has(pid)) {
      // Streak broken — resolve. Only a genuinely long run earns a "snapped"
      // story; quiet resolution otherwise keeps the feed signal-dense.
      const streak = arc.beats.length
      const name = inputs.playerName(pid)
      const summary = `Streak ends at ${streak} games`
      addBeat(arc, inputs.day, inputs.year, summary)
      arc.status = 'resolved'
      arc.resolution = summary
      const nearSnap = inputs.nearUser?.(arc.actors.teamIds[0] ?? '') ?? true
      if (streak >= (nearSnap ? 7 : 10)) {
        const beat = streakBeat(
          STREAK_SNAPPED_POOL, { n: streak }, `snap|${pid}|${inputs.year}|${inputs.day}`,
          slotsFor(name, streak, inputs.teamName(arc.actors.teamIds[0] ?? '')),
        )
        seeds.push({ category: 'league', headline: beat.headline, body: beat.body, playerId: pid, reach: 'ownClub' })
      }
    } else {
      // Streak continues.
      const streak = arc.beats.length + 1
      const totals = inputs.seasonTotals(pid)
      const summary = `${ordinal(streak)} straight game with a point`
      addBeat(arc, inputs.day, inputs.year, summary)

      const prevTension = arc.tension
      // Tension climbs: +8 per game, capped at 95.
      setTension(arc, Math.min(95, arc.tension + 8))

      const name = inputs.playerName(pid)

      // 2026-12-20 (prose audit): a run is news at 7 games, then once more if
      // it becomes a long one. Posting at 5, 6 and 10 for every 0.55-point
      // scorer put the same streak lines ~190 times each into four seasons.
      const nearHot = inputs.nearUser?.(arc.actors.teamIds[0] ?? '') ?? true
      const longRung = streak > STREAK_NEWS_AT && prevTension < TENSION_THRESHOLD_HIGH && arc.tension >= TENSION_THRESHOLD_HIGH
      if ((nearHot && streak === STREAK_NEWS_AT) || longRung) {
        // The run lengthens: drawn from the same pool as the opening beat, keyed
        // by its length so each rung reads differently. (It used to be one
        // fixed sentence that called the player "they".)
        const t = inputs.playerLines.find(pl => pl.playerId === pid)?.teamId ?? arc.actors.teamIds[0]
        const beat = streakBeat(
          HOT_STREAK_POOL, { n: streak }, `hot|${pid}|${inputs.year}|${streak}`,
          slotsFor(name, streak, inputs.teamName(t ?? '')),
        )
        seeds.push({
          category: 'league',
          headline: beat.headline,
          body: `${beat.body} ${seasonLineSentence(pid, inputs.year, streak, totals)}`,
          playerId: pid,
          ...(t !== undefined ? { teamId: t } : {}),
          reach: 'ownClub',
        })
      }
    }
  }

  // Check for new streaks starting (arc created at exactly 4 games).
  // We track streak length via seasonTotals — approximation: if a player
  // scored today and has no existing arc, we detect new 4+ streaks by
  // checking that this is their 4th straight game with points. Since we
  // don't have per-game history in inputs, we create an arc with 4 beats
  // pre-populated when a player explicitly enters with a 4-game run.
  // The caller is expected to call tickArcs every match day, so existing
  // arcs track ongoing streaks. For cold-start or newly qualifying players
  // the caller may pass `hotStreakSeed` via playerLines (see below).
  //
  // We use the consec field if provided; otherwise fall back to a heuristic
  // (points/gamesPlayed ratio check is too noisy — just skip new detection
  // when no explicit streak length is provided).
  for (const pl of inputs.playerLines) {
    if (handled.has(pl.playerId)) continue
    const streak = pl.consecutivePointGames ?? 0
    if (!pl.points) continue
    // A heater is only a story when it is unusual: prominent scorers earn an
    // arc at 5 straight, anyone else needs 8. Without this, a quarter of the
    // league is "on fire" at any given moment and the feed becomes noise.
    const expected = inputs.expectedPoints?.(pl.playerId)
    const threshold = expected !== undefined && expected >= 0.55 ? 5 : 8
    if (streak < threshold) continue

    state.counter += 1
    const arc: Arc = {
      id: makeId(state.counter),
      kind: 'hotStreak',
      actors: { playerIds: [pl.playerId], teamIds: [pl.teamId] },
      tension: 30 + Math.min(40, (streak - 4) * 6),
      startedDay: inputs.day - (streak - 1),
      startedYear: inputs.year,
      beats: [],
      status: 'building',
    }
    for (let i = streak - 1; i >= 0; i--) {
      arc.beats.push({
        day: inputs.day - i,
        year: inputs.year,
        summary: i === 0 ? `${ordinal(streak)} straight game with a point` : `Point in game ${streak - i}`,
      })
    }
    if (arc.tension >= TENSION_THRESHOLD_HIGH) arc.status = 'peak'
    state.arcs.push(arc)
    handled.add(pl.playerId)

    // Tracked from 5 (stars) or 8 (others), but only posted once it is a real run;
    // a club far from yours waits for the long rung.
    if (streak < STREAK_NEWS_AT) continue
    if (!(inputs.nearUser?.(pl.teamId) ?? true) && streak < 10) continue
    const name = inputs.playerName(pl.playerId)
    const beat = streakBeat(
      HOT_STREAK_POOL,
      { n: streak, star: expected !== undefined && expected >= 0.55 },
      `hot|${pl.playerId}|${inputs.year}|${inputs.day}`,
      slotsFor(name, streak, inputs.teamName(pl.teamId)),
    )
    seeds.push({
      category: 'league',
      headline: beat.headline,
      body: beat.body,
      playerId: pl.playerId,
      teamId: pl.teamId,
      // A8: every producer in a 32-team league runs hot at some point. Yours
      // is mail; the other 700 are the Feed's business.
      reach: 'ownClub',
    })
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: cold spell ─────────────────────────── */

/**
 * coldSpell: a top-6 forward goes 6+ games without a point.
 * Uses isForward flag and a passed-in scorelessStreak.
 */
function detectColdSpell(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  const existing = state.arcs.filter(
    a => a.kind === 'coldSpell' && a.status !== 'resolved',
  )
  const handled = new Set<string>()

  for (const arc of existing) {
    const pid = arc.actors.playerIds[0]
    if (!pid) continue
    handled.add(pid)

    const pl = inputs.playerLines.find(p => p.playerId === pid)
    const scoredToday = pl && pl.points > 0

    if (scoredToday) {
      const drought = arc.beats.length
      const name = inputs.playerName(pid)
      const summary = `Ended ${drought}-game drought with a point`
      addBeat(arc, inputs.day, inputs.year, summary)
      arc.status = 'resolved'
      arc.resolution = summary
      if (!(inputs.nearUser?.(arc.actors.teamIds[0] ?? '') ?? true) && drought < 10) continue
      const beat = streakBeat(
        SLUMP_BROKEN_POOL, { n: drought }, `unslump|${pid}|${inputs.year}|${inputs.day}`,
        slotsFor(name, drought, inputs.teamName(arc.actors.teamIds[0] ?? '')),
      )
      seeds.push({
        category: 'league',
        headline: beat.headline,
        body: beat.body,
        playerId: pid,
        teamId: arc.actors.teamIds[0],
        // A8: the league's slumps end every week; yours is mail.
        reach: 'ownClub',
      })
    } else {
      const games = arc.beats.length + 1
      const summary = `${ordinal(games)} straight game without a point`
      addBeat(arc, inputs.day, inputs.year, summary)
      const prevTension = arc.tension
      setTension(arc, Math.min(95, arc.tension + 7))
      const name = inputs.playerName(pid)

      // One more post when it turns long (the old game-7 rung fired the day after
      // the game-6 opening one and said the same thing twice).
      if (prevTension < TENSION_THRESHOLD_HIGH && arc.tension >= TENSION_THRESHOLD_HIGH) {
        // The deepening drought draws from the same pool as its opening beat —
        // keyed by length, so game 9 and game 12 are told differently.
        const beat = streakBeat(
          COLD_SPELL_POOL, { n: games }, `cold|${pid}|${inputs.year}|${games}`,
          slotsFor(name, games, inputs.teamName(arc.actors.teamIds[0] ?? '')),
        )
        seeds.push({
          category: 'league',
          headline: beat.headline,
          body: beat.body,
          playerId: pid,
          teamId: arc.actors.teamIds[0],
          reach: 'ownClub',
        })
      }
    }
  }

  // New cold spells: check scorelessStreak field on playerLines. Only
  // PROMINENT scorers qualify — a fourth-liner going six games without a
  // point is not a story, and without this gate the feed drowns in droughts.
  for (const pl of inputs.playerLines) {
    if (handled.has(pl.playerId)) continue
    if (!pl.isForward) continue
    const expected = inputs.expectedPoints?.(pl.playerId)
    if (expected === undefined || expected < 0.55) continue
    const drought = pl.scorelessStreak ?? 0
    if (drought < 6) continue

    state.counter += 1
    const arc: Arc = {
      id: makeId(state.counter),
      kind: 'coldSpell',
      actors: { playerIds: [pl.playerId], teamIds: [pl.teamId] },
      tension: 35 + Math.min(35, (drought - 6) * 5),
      startedDay: inputs.day - (drought - 1),
      startedYear: inputs.year,
      beats: [],
      status: 'building',
    }
    for (let i = drought - 1; i >= 0; i--) {
      arc.beats.push({
        day: inputs.day - i,
        year: inputs.year,
        summary: `Game ${drought - i} without a point`,
      })
    }
    if (arc.tension >= TENSION_THRESHOLD_HIGH) arc.status = 'peak'
    state.arcs.push(arc)
    handled.add(pl.playerId)

    // A club far from yours: tracked, posted only if it turns long (above).
    if (!(inputs.nearUser?.(pl.teamId) ?? true)) continue
    const name = inputs.playerName(pl.playerId)
    const beat = streakBeat(
      COLD_SPELL_POOL, { n: drought }, `cold|${pl.playerId}|${inputs.year}|${inputs.day}`,
      slotsFor(name, drought, inputs.teamName(pl.teamId)),
    )
    seeds.push({
      category: 'league',
      headline: beat.headline,
      body: beat.body,
      playerId: pl.playerId,
      teamId: pl.teamId,
      reach: 'ownClub',
    })
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: breakout / bust ─────────────────────────── */

const BREAKOUT_GAMES_MIN = 15
const BREAKOUT_PACE_MULTIPLIER = 1.4
const BUST_PACE_MULTIPLIER = 0.55

function detectBreakoutBust(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  if (!inputs.expectedPoints) return

  const existingBreakout = new Set(
    state.arcs
      .filter(a => a.kind === 'breakoutSeason' && a.status !== 'resolved')
      .flatMap(a => a.actors.playerIds),
  )
  const existingBust = new Set(
    state.arcs
      .filter(a => a.kind === 'bustWatch' && a.status !== 'resolved')
      .flatMap(a => a.actors.playerIds),
  )

  // Check escalation / resolution on existing arcs.
  for (const arc of state.arcs.filter(
    a => (a.kind === 'breakoutSeason' || a.kind === 'bustWatch') && a.status !== 'resolved',
  )) {
    const pid = arc.actors.playerIds[0]
    if (!pid) continue
    const totals = inputs.seasonTotals(pid)
    if (totals.gamesPlayed < BREAKOUT_GAMES_MIN) continue

    const expected = inputs.expectedPoints(pid)
    if (expected === undefined) continue
    // expectedPoints is PER GAME; pace is a full-season projection, so scale the
    // expectation to a season total before comparing or displaying the two.
    const expectedSeason = expected * (inputs.seasonGames ?? inputs.seasonLength)
    const pace = totals.gamesPlayed > 0
      ? (totals.points / totals.gamesPlayed) * (inputs.seasonGames ?? inputs.seasonLength)
      : 0

    const name = inputs.playerName(pid)

    if (arc.kind === 'breakoutSeason') {
      if (pace < expectedSeason * 1.2) {
        // Pace has regressed to normal — resolve.
        const summary = `Production pace normalized — breakout slowed`
        addBeat(arc, inputs.day, inputs.year, summary)
        arc.status = 'resolved'
        arc.resolution = summary
        if (inputs.nearUser?.(arc.actors.teamIds[0] ?? '') ?? true) {
          const b = paceBeat(PACE_COOLS_POOL, `cools|${pid}|${inputs.year}`, name, totals)
          seeds.push({ category: 'league', headline: b.headline, body: b.body, playerId: pid })
        }
      } else {
        const prevTension = arc.tension
        setTension(arc, Math.min(95, arc.tension + 5))
        const summary = `On pace for ${Math.round(pace)} points (expected ${Math.round(expectedSeason)})`
        addBeat(arc, inputs.day, inputs.year, summary)
        if (
          (inputs.nearUser?.(arc.actors.teamIds[0] ?? '') ?? true) &&
          ((prevTension < TENSION_THRESHOLD_MID && arc.tension >= TENSION_THRESHOLD_MID) ||
          (prevTension < TENSION_THRESHOLD_HIGH && arc.tension >= TENSION_THRESHOLD_HIGH))
        ) {
          const b = paceBeat(BREAKOUT_HOLDS_POOL, `holds|${pid}|${inputs.year}|${arc.tension >= TENSION_THRESHOLD_HIGH ? 2 : 1}`, name, totals,
            { pace: String(Math.round(pace)), expected: String(Math.round(expectedSeason)) })
          seeds.push({ category: 'league', headline: b.headline, body: b.body, playerId: pid, ...(arc.actors.teamIds[0] !== undefined ? { teamId: arc.actors.teamIds[0] } : {}) })
        }
      }
    } else {
      // bustWatch
      if (pace > expectedSeason * 0.75) {
        const summary = `Production recovering — bust watch lifted`
        addBeat(arc, inputs.day, inputs.year, summary)
        arc.status = 'resolved'
        arc.resolution = summary
        if (inputs.nearUser?.(arc.actors.teamIds[0] ?? '') ?? true) {
          const b = paceBeat(BUST_LIFTS_POOL, `lifts|${pid}|${inputs.year}`, name, totals)
          seeds.push({ category: 'league', headline: b.headline, body: b.body, playerId: pid })
        }
      } else {
        const prevTension = arc.tension
        setTension(arc, Math.min(95, arc.tension + 5))
        const summary = `On pace for ${Math.round(pace)} points (expected ${Math.round(expectedSeason)})`
        addBeat(arc, inputs.day, inputs.year, summary)
        if (
          (inputs.nearUser?.(arc.actors.teamIds[0] ?? '') ?? true) &&
          ((prevTension < TENSION_THRESHOLD_MID && arc.tension >= TENSION_THRESHOLD_MID) ||
          (prevTension < TENSION_THRESHOLD_HIGH && arc.tension >= TENSION_THRESHOLD_HIGH))
        ) {
          const b = paceBeat(BUST_DEEPENS_POOL, `deepens|${pid}|${inputs.year}|${arc.tension >= TENSION_THRESHOLD_HIGH ? 2 : 1}`, name, totals,
            { pace: String(Math.round(pace)), expected: String(Math.round(expectedSeason)) })
          seeds.push({
            category: 'league',
            headline: b.headline,
            body: b.body,
            playerId: pid,
            ...(arc.actors.teamIds[0] !== undefined ? { teamId: arc.actors.teamIds[0] } : {}),
          })
        }
      }
    }
  }

  // New breakout/bust — scan all players in today's lines.
  const playersInGame = new Set(inputs.playerLines.map(pl => pl.playerId))
  for (const pid of playersInGame) {
    if (existingBreakout.has(pid) || existingBust.has(pid)) continue
    const totals = inputs.seasonTotals(pid)
    if (totals.gamesPlayed < BREAKOUT_GAMES_MIN) continue
    // One breakout and one slow-start story per man per season. A pace that
    // hovers at the line resolved the arc and re-created it every few games,
    // and the stable pick told the same line each time (writing pass
    // 2026-12-21: one breakout headline 19 times in a season).
    const told = (state.announced ??= [])

    const expected = inputs.expectedPoints?.(pid)
    if (expected === undefined || expected <= 0) continue
    // expectedPoints is PER GAME; scale to a season total to meet the pace.
    const expectedSeason = expected * (inputs.seasonGames ?? inputs.seasonLength)
    const pace = (totals.points / totals.gamesPlayed) * (inputs.seasonGames ?? inputs.seasonLength)
    const name = inputs.playerName(pid)
    const pl = inputs.playerLines.find(p => p.playerId === pid)
    // pl is always found since pid comes from playerLines; teamId is always string.
    const teamId: string | undefined = pl?.teamId

    if (pace >= expectedSeason * BREAKOUT_PACE_MULTIPLIER) {
      const toldKey = `breakout|${pid}|${inputs.year}`
      if (told.includes(toldKey)) continue
      told.push(toldKey)
      if (told.length > 800) told.splice(0, told.length - 800)
      state.counter += 1
      const arc: Arc = {
        id: makeId(state.counter),
        kind: 'breakoutSeason',
        actors: { playerIds: [pid], teamIds: teamId !== undefined ? [teamId] : [] },
        tension: 40,
        startedDay: inputs.day,
        startedYear: inputs.year,
        beats: [
          {
            day: inputs.day,
            year: inputs.year,
            summary: `On pace for ${Math.round(pace)} points — ${Math.round((pace / expectedSeason - 1) * 100)}% above expectations`,
          },
        ],
        status: 'building',
      }
      state.arcs.push(arc)
      // A club far from yours: a breakout is league news only when it is a big one.
      if (!(inputs.nearUser?.(teamId ?? '') ?? true) && pace < 50) continue
      const beat = streakBeat(BREAKOUT_POOL, {}, `breakout|${pid}|${inputs.year}`, {
        ...slotsFor(name, 0, teamId !== undefined ? inputs.teamName(teamId) : 'club'),
        pace: String(Math.round(pace)),
        pct: String(Math.round((pace / expectedSeason - 1) * 100)),
      })
      seeds.push({
        category: 'league',
        headline: beat.headline,
        body: beat.body,
        playerId: pid,
        ...(teamId !== undefined ? { teamId } : {}),
        // A8: a breakout elsewhere in the league is the Feed's story.
        reach: 'ownClub',
      })
    } else if (pace <= expectedSeason * BUST_PACE_MULTIPLIER) {
      const toldKey = `bust|${pid}|${inputs.year}`
      if (told.includes(toldKey)) continue
      told.push(toldKey)
      if (told.length > 800) told.splice(0, told.length - 800)
      state.counter += 1
      const arc: Arc = {
        id: makeId(state.counter),
        kind: 'bustWatch',
        actors: { playerIds: [pid], teamIds: teamId !== undefined ? [teamId] : [] },
        tension: 40,
        startedDay: inputs.day,
        startedYear: inputs.year,
        beats: [
          {
            day: inputs.day,
            year: inputs.year,
            summary: `On pace for only ${Math.round(pace)} points — ${Math.round((1 - pace / expectedSeason) * 100)}% below expectations`,
          },
        ],
        status: 'building',
      }
      state.arcs.push(arc)
      // A club far from yours: a slow start is news only for a star (an
      // 80-point projection); prose audit 2026-12-21 had 130 a season.
      if (!(inputs.nearUser?.(teamId ?? '') ?? true) && expectedSeason < 80) continue
      const beat = streakBeat(BUST_POOL, {}, `bust|${pid}|${inputs.year}`, {
        ...slotsFor(name, 0, teamId !== undefined ? inputs.teamName(teamId) : 'club'),
        pace: String(Math.round(pace)),
        expected: String(Math.round(expectedSeason)),
      })
      seeds.push({
        category: 'league',
        headline: beat.headline,
        body: beat.body,
        playerId: pid,
        ...(teamId !== undefined ? { teamId } : {}),
        // A8: two dozen players league-wide start slowly every season. Yours
        // is mail; the rest is the Feed's.
        reach: 'ownClub',
      })
    }
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: milestone watch ─────────────────────────── */

/**
 * The ladders are MARQUEE ONLY, and they match the career layer's rung for rung
 * (Career.GOAL_MILES / POINT_MILES / GAME_MILES). Two consequences, both
 * deliberate: a chase we start is a chase the game finishes with a headline,
 * and "reaches 50 career points" — a number a depth forward passes in his
 * second year — never reaches anyone's inbox again.
 *
 * Careers are now counted from a player's REAL record, imported seasons and
 * all, so these rungs are crossed by the men who have actually earned them.
 */
const GOAL_MILESTONES = [100, 200, 300, 400, 500, 600, 700, 800]
/** Points accumulate ~2.5× faster than goals, so the points ladder is coarser. */
const POINT_MILESTONES = [500, 1000, 1250, 1500, 1750, 2000]
/** Games-played is a coarser, marquee-only ladder (ironman markers) — a 100th
 *  game isn't news, but a 500th / 1000th is. */
const GAMES_MILESTONES = [500, 1000, 1500]
const MILESTONE_APPROACH_WINDOW = 10

/**
 * The approach to a career milestone, by stat and distance (2026-12-20). One
 * fixed sentence used to carry every approach (85 a season in the prose audit),
 * said "1 more goals", and promised "within the next few games" to a man nine
 * goals short. Every line here states only the count and the gap.
 * Slots: {name} {namePoss} {team} {milestone} {current} {gap} ("9 more goals" / "one more goal") {stat} {statOne}
 */
const MILESTONE_APPROACH_POOL: ContentVariant[] = [
  { id: 'ms.goals.one.a', conditions: { stat: 'goals', band: 'one' },
    text: `Next goal is number {milestone} for {name}`,
    text2: `{name} sits on {current} career goals. One more and he has {milestone}.` },
  { id: 'ms.goals.one.b', conditions: { stat: 'goals', band: 'one' },
    text: `{name} is one goal from {milestone}`,
    text2: `{current} career goals for {name}. The next one is a round number, and the {team} would like it at home.` },
  { id: 'ms.goals.close.a', conditions: { stat: 'goals', band: 'close' },
    text: `{name} is {gap} from {milestone}`,
    text2: `{name} has {current} career goals, {gap} short of {milestone}.` },
  { id: 'ms.goals.close.b', conditions: { stat: 'goals', band: 'close' },
    text: `{milestone} goals within reach for {name}`,
    text2: `At {current} career goals, {name} needs {gap} to reach {milestone}.` },
  { id: 'ms.goals.far.a', conditions: { stat: 'goals', band: 'far' },
    text: `{name} closing in on {milestone} career goals`,
    text2: `{name} has {current}, and {gap} gets him to {milestone}.` },
  { id: 'ms.goals.far.b', conditions: { stat: 'goals', band: 'far' },
    text: `{milestone} goals in sight for {name}`,
    text2: `{current} career goals and counting for {name}. {milestone} is {gap} away.` },
  { id: 'ms.goals.far.c', conditions: { stat: 'goals', band: 'far' },
    text: `The count toward {milestone} starts for {name}`,
    text2: `{name} is at {current} career goals. {milestone} is {gap} off, close enough that people have started doing the arithmetic.` },
  { id: 'ms.points.one.a', conditions: { stat: 'points', band: 'one' },
    text: `{name} is one point from {milestone}`,
    text2: `{current} career points for {name}. A goal or an assist in the next game gets him to {milestone}.` },
  { id: 'ms.points.one.b', conditions: { stat: 'points', band: 'one' },
    text: `Point number {milestone} is next for {name}`,
    text2: `{name} has {current} career points. The next one makes {milestone}.` },
  { id: 'ms.points.close.a', conditions: { stat: 'points', band: 'close' },
    text: `{name} is {gap} from {milestone}`,
    text2: `{name} has {current} career points and needs {gap} for {milestone}.` },
  { id: 'ms.points.close.b', conditions: { stat: 'points', band: 'close' },
    text: `{milestone} points within reach for {name}`,
    text2: `{gap} for {name} and {milestone} career points is done. He sits on {current}.` },
  { id: 'ms.points.far.a', conditions: { stat: 'points', band: 'far' },
    text: `{name} closing in on {milestone} career points`,
    text2: `{name} has {current} career points, {gap} short of {milestone}.` },
  { id: 'ms.points.far.b', conditions: { stat: 'points', band: 'far' },
    text: `{milestone} points in sight for {name}`,
    text2: `{current} career points for {name}; {milestone} is {gap} away.` },
  { id: 'ms.points.far.c', conditions: { stat: 'points', band: 'far' },
    text: `{namePoss} road to {milestone} points`,
    text2: `{name} is {gap} away from {milestone} career points. He has {current}.` },
  { id: 'ms.games.one.a', conditions: { stat: 'games', band: 'one' },
    text: `{name} plays game {milestone} next`,
    text2: `{name} has {current} career games. The next time he dresses for the {team}, it is {milestone}.` },
  { id: 'ms.games.one.b', conditions: { stat: 'games', band: 'one' },
    text: `Game {milestone} is next for {name}`,
    text2: `{current} games played. The {team} will mark the next one.` },
  { id: 'ms.games.close.a', conditions: { stat: 'games', band: 'close' },
    text: `{name} is {gap} from {milestone}`,
    text2: `{name} has played {current} career games. {milestone} is {gap} away if he stays in the lineup.` },
  { id: 'ms.games.close.b', conditions: { stat: 'games', band: 'close' },
    text: `{milestone} career games coming up for {name}`,
    text2: `{name} is at {current} games played, {gap} short of {milestone}.` },
  { id: 'ms.games.far.a', conditions: { stat: 'games', band: 'far' },
    text: `{name} closing in on {milestone} career games`,
    text2: `{name} has played {current} games, and {gap} gets him to {milestone}.` },
  { id: 'ms.games.far.b', conditions: { stat: 'games', band: 'far' },
    text: `{milestone} games in sight for {name}`,
    text2: `{current} career games for {name}. {milestone} is {gap} off, if he stays healthy and in the lineup.` },
]
const STAT_ONE: Record<string, string> = { goals: 'goal', points: 'point', games: 'game' }
const NUM_WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

function nearestMilestone(
  current: number,
  numbers: number[] = GOAL_MILESTONES,
  window = MILESTONE_APPROACH_WINDOW,
): number | null {
  for (const m of [...numbers].sort((a, b) => a - b)) {
    if (current < m && m - current <= window) return m
    if (current >= m && current - m < window) return m
  }
  return null
}

function detectMilestone(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  if (!inputs.careerTotals) return

  const existingMilestoneIds = new Set(
    state.arcs
      .filter(a => a.kind === 'milestoneWatch' && a.status !== 'resolved')
      .flatMap(a => a.actors.playerIds),
  )

  for (const pl of inputs.playerLines) {
    const ct = inputs.careerTotals(pl.playerId)
    const name = inputs.playerName(pl.playerId)

    // Goals milestone.
    const goalMilestone = nearestMilestone(ct.goals)
    // Points milestone (its own, coarser ladder).
    const pointsMilestone = nearestMilestone(ct.points, POINT_MILESTONES)
    // Games-played milestone (ironman markers) — coarser ladder.
    const gamesMilestone = nearestMilestone(ct.gamesPlayed, GAMES_MILESTONES)

    for (const [stat, milestone, currentVal] of [
      ['goals', goalMilestone, ct.goals],
      ['points', pointsMilestone, ct.points],
      ['games', gamesMilestone, ct.gamesPlayed],
    ] as Array<[string, number | null, number]>) {
      if (!milestone) continue

      const matchesMilestone = (a: Arc): boolean =>
        a.kind === 'milestoneWatch' &&
        a.actors.playerIds[0] === pl.playerId &&
        (a.beats[0]?.summary.includes(`${milestone} career ${stat}`) ?? false)
      const existingArc = state.arcs.find(a => a.status !== 'resolved' && matchesMilestone(a))
      // Any arc for this exact milestone, resolved or not — the fired-marker guard
      // so a "just crossed" headline can't re-announce every game past the mark.
      const anyMilestoneArc = state.arcs.find(matchesMilestone)

      if (currentVal >= milestone) {
        // Hit the milestone — resolve the arc. The CROSSING itself is announced
        // by the career layer (Career.emitCareerMilestones), which shares these
        // rungs and applies the scope rule — your own men at every tier, the
        // rest of the league only for the historic ones. Announcing it here too
        // put the same milestone in the inbox twice.
        if (existingArc) {
          const summary = `Reached ${milestone} career ${stat}`
          addBeat(existingArc, inputs.day, inputs.year, summary)
          existingArc.status = 'resolved'
          existingArc.resolution = summary
          existingArc.tension = 100
        } else if (currentVal - milestone < 5 && !anyMilestoneArc) {
          // Just crossed it with no prior arc — drop a resolved marker so a
          // chase can't start for a milestone already behind him.
          state.counter += 1
          state.arcs.push({
            id: makeId(state.counter),
            kind: 'milestoneWatch',
            actors: { playerIds: [pl.playerId], teamIds: [pl.teamId] },
            tension: 100,
            startedDay: inputs.day,
            startedYear: inputs.year,
            beats: [{ day: inputs.day, year: inputs.year, summary: `Reached ${milestone} career ${stat}` }],
            status: 'resolved',
            resolution: `Reached ${milestone} career ${stat}`,
          })
        }
      } else if (!existingMilestoneIds.has(pl.playerId) && !existingArc && milestone - currentVal <= MILESTONE_APPROACH_WINDOW) {
        // Approaching — create arc. Told once per milestone, however often the
        // arc is evicted and re-created.
        const toldKey = `${pl.playerId}|${stat}|${milestone}`
        const announced = (state.announced ??= [])
        const alreadyTold = announced.includes(toldKey)
        if (!alreadyTold) {
          announced.push(toldKey)
          if (announced.length > 800) announced.splice(0, announced.length - 800)
        }
        const remaining = milestone - currentVal
        state.counter += 1
        const arc: Arc = {
          id: makeId(state.counter),
          kind: 'milestoneWatch',
          actors: { playerIds: [pl.playerId], teamIds: [pl.teamId] },
          tension: 50 + Math.round((1 - remaining / MILESTONE_APPROACH_WINDOW) * 40),
          startedDay: inputs.day,
          startedYear: inputs.year,
          beats: [
            {
              day: inputs.day,
              year: inputs.year,
              summary: `${remaining} away from ${milestone} career ${stat}`,
            },
          ],
          status: 'building',
        }
        state.arcs.push(arc)
        const fmt = (n: number): string => n.toLocaleString('en-US')
        const gap = `${NUM_WORD[remaining] ?? fmt(remaining)} more ${remaining === 1 ? STAT_ONE[stat] ?? stat : stat}`
        const msSlots: Record<string, string> = {
          name, namePoss: possessive(name), team: inputs.teamName(pl.teamId),
          milestone: fmt(milestone), current: fmt(currentVal), gap, stat, statOne: STAT_ONE[stat] ?? stat,
        }
        const msV = pickStable(
          MILESTONE_APPROACH_POOL,
          { stat, band: remaining === 1 ? 'one' : remaining <= 3 ? 'close' : 'far' },
          `ms|${pl.playerId}|${stat}|${milestone}`,
        )
        const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
        if (!alreadyTold) seeds.push({
          category: 'milestone',
          headline: msV ? cap(renderTemplate(msV.text, msSlots)) : `${name} closing in on ${fmt(milestone)} career ${stat}`,
          body: msV ? cap(renderTemplate(msV.text2 ?? '', msSlots)) : `${name} has ${fmt(currentVal)} career ${stat}.`,
          playerId: pl.playerId,
          teamId: pl.teamId,
          // A8: the approach is anticipation. The milestone itself is the news,
          // and it fires on its own when he actually gets there.
          reach: 'ambient',
        })
      } else if (existingArc) {
        // Update the approach arc.
        const remaining = milestone - currentVal
        const summary = `${remaining} away from ${milestone} career ${stat}`
        addBeat(existingArc, inputs.day, inputs.year, summary)
        setTension(existingArc, Math.min(95, existingArc.tension + 6))
      }
    }
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: cinderella / collapse ─────────────────────────── */

const OVERPERFORM_RANKS = 6   // ranked X spots above expected
const UNDERPERFORM_RANKS = 6
// ~12 games in. Before that the standings are noise, and a story that says a
// club is "beating all expectations" on day 11 is a coin flip in a nice suit.
const CINDERELLA_DAYS_MIN = 24
// Hysteresis: a story OPENS two places past the line it CLOSES at, so a club
// hovering at the boundary does not flap — the same team was announced as
// "beating all expectations" four times in one autumn.
const OPEN_MARGIN = 2

function detectCinderellaCollapse(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  const existingCinderella = new Map(
    state.arcs
      .filter(a => a.kind === 'cinderellaTeam' && a.status !== 'resolved')
      .map(a => [a.actors.teamIds[0], a]),
  )
  const existingCollapse = new Map(
    state.arcs
      .filter(a => a.kind === 'collapseTeam' && a.status !== 'resolved')
      .map(a => [a.actors.teamIds[0], a]),
  )

  for (const sd of inputs.standingsDelta) {
    if (sd.expectedRank === undefined) continue
    const name = inputs.teamName(sd.teamId)
    const overperforming = sd.rank <= sd.expectedRank - OVERPERFORM_RANKS
    const underperforming = sd.rank >= sd.expectedRank + UNDERPERFORM_RANKS

    // Cinderella.
    const cArc = existingCinderella.get(sd.teamId)
    if (cArc) {
      const daysRunning = inputs.day - cArc.startedDay
      if (!overperforming) {
        const summary = `Fell back to expected range (rank ${sd.rank})`
        addBeat(cArc, inputs.day, inputs.year, summary)
        cArc.status = 'resolved'
        cArc.resolution = summary
        seeds.push({
          category: 'league',
          headline: `${name}'s cinderella run comes to an end`,
          body: `${name} have dropped back to their expected range after a remarkable ${daysRunning}-day run above expectations. The dream is over — for now.`,
          teamId: sd.teamId,
        })
      } else {
        const summary = `Still ${sd.expectedRank - sd.rank} places above expected rank`
        addBeat(cArc, inputs.day, inputs.year, summary)
        const prevTension = cArc.tension
        setTension(cArc, Math.min(95, cArc.tension + 4))
        if (
          (prevTension < TENSION_THRESHOLD_MID && cArc.tension >= TENSION_THRESHOLD_MID) ||
          (prevTension < TENSION_THRESHOLD_HIGH && cArc.tension >= TENSION_THRESHOLD_HIGH)
        ) {
          seeds.push({
            category: 'league',
            headline: `${name}'s improbable run now at ${daysRunning} days`,
            body: `${name} remain ${sd.expectedRank - sd.rank} places above their preseason projection, and the hockey world is starting to take notice.`,
            teamId: sd.teamId,
          })
        }
      }
    } else if (sd.rank <= sd.expectedRank - OVERPERFORM_RANKS - OPEN_MARGIN && inputs.day >= CINDERELLA_DAYS_MIN) {
      state.counter += 1
      const arc: Arc = {
        id: makeId(state.counter),
        kind: 'cinderellaTeam',
        actors: { playerIds: [], teamIds: [sd.teamId] },
        tension: 45,
        startedDay: inputs.day,
        startedYear: inputs.year,
        beats: [
          {
            day: inputs.day,
            year: inputs.year,
            summary: `Ranked ${sd.rank}, expected ${sd.expectedRank} — ${sd.expectedRank - sd.rank} above projection`,
          },
        ],
        status: 'building',
      }
      state.arcs.push(arc)
      const beat = streakBeat(CINDERELLA_POOL, {}, `cind|${sd.teamId}|${inputs.year}|${inputs.day}`, {
        name,
        rank: ordinal(sd.rank),
        expected: ordinal(sd.expectedRank),
        gap: String(sd.expectedRank - sd.rank),
      })
      seeds.push({ category: 'league', headline: beat.headline, body: beat.body, teamId: sd.teamId })
    }

    // Collapse.
    const colArc = existingCollapse.get(sd.teamId)
    if (colArc) {
      const daysRunning = inputs.day - colArc.startedDay
      if (!underperforming) {
        const summary = `Climbed back to expected range (rank ${sd.rank})`
        addBeat(colArc, inputs.day, inputs.year, summary)
        colArc.status = 'resolved'
        colArc.resolution = summary
        seeds.push({
          category: 'league',
          headline: `${name} steadies the ship after ${daysRunning}-day collapse`,
          body: `${name} have climbed back to their expected range after a rough ${daysRunning}-day stretch where they fell well below preseason projections.`,
          teamId: sd.teamId,
        })
      } else {
        const summary = `Still ${sd.rank - sd.expectedRank} places below expected rank`
        addBeat(colArc, inputs.day, inputs.year, summary)
        const prevTension = colArc.tension
        setTension(colArc, Math.min(95, colArc.tension + 4))
        if (
          (prevTension < TENSION_THRESHOLD_MID && colArc.tension >= TENSION_THRESHOLD_MID) ||
          (prevTension < TENSION_THRESHOLD_HIGH && colArc.tension >= TENSION_THRESHOLD_HIGH)
        ) {
          seeds.push({
            category: 'league',
            headline: `${name}'s collapse deepens — ${daysRunning} days below par`,
            body: `${name} remain ${sd.rank - sd.expectedRank} places below where they were projected, and questions are mounting about the organisation's direction.`,
            teamId: sd.teamId,
          })
        }
      }
    } else if (sd.rank >= sd.expectedRank + UNDERPERFORM_RANKS + OPEN_MARGIN && inputs.day >= CINDERELLA_DAYS_MIN) {
      state.counter += 1
      const arc: Arc = {
        id: makeId(state.counter),
        kind: 'collapseTeam',
        actors: { playerIds: [], teamIds: [sd.teamId] },
        tension: 45,
        startedDay: inputs.day,
        startedYear: inputs.year,
        beats: [
          {
            day: inputs.day,
            year: inputs.year,
            summary: `Ranked ${sd.rank}, expected ${sd.expectedRank} — ${sd.rank - sd.expectedRank} below projection`,
          },
        ],
        status: 'building',
      }
      state.arcs.push(arc)
      const beat = streakBeat(COLLAPSE_TEAM_POOL, {}, `coll|${sd.teamId}|${inputs.year}|${inputs.day}`, {
        name,
        rank: ordinal(sd.rank),
        expected: ordinal(sd.expectedRank),
        gap: String(sd.rank - sd.expectedRank),
      })
      seeds.push({ category: 'league', headline: beat.headline, body: beat.body, teamId: sd.teamId })
    }
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: rookie race ─────────────────────────── */

const ROOKIE_RACE_SEASON_FRACTION = 0.6   // last 40% of season
const ROOKIE_RACE_GAP_MAX = 5             // within 5 points

function detectRookieRace(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  const lateSeason = inputs.day / inputs.seasonLength >= ROOKIE_RACE_SEASON_FRACTION
  if (!lateSeason) return

  const rookies = inputs.playerLines.filter(pl => pl.isRookie)
  if (rookies.length < 2) return

  // Gather season totals for all rookies.
  const rookieStats = rookies.map(pl => ({
    ...pl,
    totals: inputs.seasonTotals(pl.playerId),
  }))

  // Sort by points desc.
  rookieStats.sort((a, b) => b.totals.points - a.totals.points)

  const leader = rookieStats[0]
  const second = rookieStats[1]
  if (!leader || !second) return

  const gap = leader.totals.points - second.totals.points
  if (gap > ROOKIE_RACE_GAP_MAX) return

  const existing = state.arcs.find(
    a => a.kind === 'rookieRace' && a.status !== 'resolved',
  )

  if (existing) {
    const summary = `${inputs.playerName(leader.playerId)} leads ${leader.totals.points}–${second.totals.points} (${gap}-pt gap)`
    addBeat(existing, inputs.day, inputs.year, summary)
    const prevTension = existing.tension
    setTension(existing, Math.min(98, existing.tension + 6))

    if (
      (prevTension < TENSION_THRESHOLD_MID && existing.tension >= TENSION_THRESHOLD_MID) ||
      (prevTension < TENSION_THRESHOLD_HIGH && existing.tension >= TENSION_THRESHOLD_HIGH)
    ) {
      seeds.push({
        category: 'league',
        headline: `Rookie race tightens: ${gap}-point gap with ${inputs.seasonLength - inputs.day} days left`,
        body: `${inputs.playerName(leader.playerId)} leads rookie scoring with ${leader.totals.points} points, just ${gap} ahead of ${inputs.playerName(second.playerId)} (${second.totals.points}). The award race is on.`,
        playerId: leader.playerId,
      })
    }
  } else {
    // Create the arc.
    state.counter += 1
    const arc: Arc = {
      id: makeId(state.counter),
      kind: 'rookieRace',
      actors: {
        playerIds: rookieStats.slice(0, 3).map(r => r.playerId),
        teamIds: [...new Set(rookieStats.slice(0, 3).map(r => r.teamId))],
      },
      tension: 55,
      startedDay: inputs.day,
      startedYear: inputs.year,
      beats: [
        {
          day: inputs.day,
          year: inputs.year,
          summary: `${inputs.playerName(leader.playerId)} leads ${leader.totals.points}–${second.totals.points}`,
        },
      ],
      status: 'building',
    }
    state.arcs.push(arc)
    seeds.push({
      category: 'league',
      headline: `Rookie race is on — just ${gap} points separate the leaders`,
      body: `With ${inputs.seasonLength - inputs.day} days left, ${inputs.playerName(leader.playerId)} (${leader.totals.points} pts) leads ${inputs.playerName(second.playerId)} (${second.totals.points} pts) in the rookie scoring race.`,
      playerId: leader.playerId,
    })
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: goalie duel ─────────────────────────── */

/**
 * goalieDuel: two goalies on teams playing today are both on hot runs
 * (e.g. both in top-N SV% over last N games). Since per-game goalie splits
 * aren't in ArcInputs, this detector triggers when the result data shows a
 * low-scoring game (both teams held to 1 goal or fewer) — the implicit
 * narrative that the goalies were dominant.
 */
function detectGoalieDuel(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
  rng: Rng,
): void {
  const existing = state.arcs.find(
    a => a.kind === 'goalieDuel' && a.status !== 'resolved',
  )

  // Find low-scoring, closely contested games today.
  const duels = inputs.results.filter(
    r => r.goalsFor <= 2 && r.goalsAgainst <= 2,
  )
  if (duels.length === 0) {
    // No duel today — tick down existing arc.
    if (existing) {
      setTension(existing, existing.tension - 10)
      if (existing.tension <= 10) {
        const summary = `Duel arc faded without further drama`
        addBeat(existing, inputs.day, inputs.year, summary)
        existing.status = 'resolved'
        existing.resolution = summary
      }
    }
    return
  }

  // Pick one duel to spotlight (rng keeps it deterministic).
  const duel = rng.pick(duels)
  const homeTeam = inputs.teamName(duel.teamId)
  const awayTeam = inputs.teamName(duel.oppId)

  if (existing) {
    const summary = `Another low-scoring battle: ${homeTeam} ${duel.goalsFor}–${duel.goalsAgainst} ${awayTeam}`
    addBeat(existing, inputs.day, inputs.year, summary)
    const prevTension = existing.tension
    setTension(existing, Math.min(95, existing.tension + 8))
    if (
      (prevTension < TENSION_THRESHOLD_MID && existing.tension >= TENSION_THRESHOLD_MID) ||
      (prevTension < TENSION_THRESHOLD_HIGH && existing.tension >= TENSION_THRESHOLD_HIGH)
    ) {
      seeds.push({
        category: 'league',
        headline: `Goaltending masterclass: ${homeTeam} and ${awayTeam} in another tight battle`,
        body: `The latest matchup between ${homeTeam} and ${awayTeam} ended ${duel.goalsFor}–${duel.goalsAgainst} — part of a string of goalie-dominated games this season.`,
        teamId: duel.teamId,
      })
    }
  } else if (rng.chance(0.4)) {
    // Only create ~40% of the time to avoid noise.
    state.counter += 1
    const arc: Arc = {
      id: makeId(state.counter),
      kind: 'goalieDuel',
      actors: { playerIds: [], teamIds: [duel.teamId, duel.oppId] },
      tension: 35,
      startedDay: inputs.day,
      startedYear: inputs.year,
      beats: [
        {
          day: inputs.day,
          year: inputs.year,
          summary: `${homeTeam} ${duel.goalsFor}–${duel.goalsAgainst} ${awayTeam} — goalies dominate`,
        },
      ],
      status: 'building',
    }
    state.arcs.push(arc)
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── main tick ─────────────────────────── */

export interface TickArcsArgs {
  state: ArcsState
  inputs: ArcInputs
  rng: Rng
}

export interface TickArcsResult {
  newsSeeds: NewsSeed[]
}

/**
 * Main entry point. Call once per match day after all results for the day are
 * resolved. Returns news seeds; mutates state in-place.
 *
 * Deterministic: given the same state + inputs + rng sequence, always produces
 * the same output.
 */
/* ─────────────────────── relationship arc resolution ─────────────────────── */

const FEUD_COOL_PER_DAY = 1.5
const FEUD_BOILOVER_TENSION = 78
const FEUD_COOLED_TENSION = 12
const REL_MIN_AGE_DAYS = 8
const MENTORSHIP_RESOLVE_DAYS = 55

/**
 * feud/mentorship arcs are seeded by events (locker room, press), not game data,
 * and before this they never ended — lingering forever with a generic annual
 * beat. Here they finally RESOLVE in the feed: a feud's tension bleeds off each
 * match day, so it cools to peace if it isn't re-stoked, or boils over if repeated
 * flare-ups push it past the boil-over line; a mentorship runs its course once the
 * protégé has had a full run. Each resolves exactly once (resolveArc is idempotent).
 */
function tickRelationshipArcs(state: ArcsState, inputs: ArcInputs, seeds: NewsSeed[]): void {
  const ageDays = (a: Arc): number =>
    (inputs.year - a.startedYear) * Math.max(1, inputs.seasonLength) + (inputs.day - a.startedDay)
  const pairNames = (a: Arc): string => {
    const names = a.actors.playerIds.map(id => inputs.playerName(id)).filter(Boolean)
    if (names.length >= 2) return `${names[0]} and ${names[1]}`
    return names[0] ?? 'two teammates'
  }
  for (const arc of state.arcs) {
    if (arc.status === 'resolved') continue
    if (arc.kind === 'feud') {
      setTension(arc, arc.tension - FEUD_COOL_PER_DAY)
      if (arc.tension >= FEUD_BOILOVER_TENSION) {
        resolveArc(state, arc.id, `The feud between ${pairNames(arc)} boiled over — a locker-room blow-up the staff had to step in on.`, inputs.day, inputs.year)
        seeds.push({
          category: 'league',
          headline: `Locker-room feud boils over`,
          body: `The simmering feud involving ${pairNames(arc)} finally erupted — a confrontation the coaching staff had to break up. The room will need to reset.`,
          playerId: arc.actors.playerIds[0],
          teamId: arc.actors.teamIds[0],
        })
      } else if (arc.tension <= FEUD_COOLED_TENSION && ageDays(arc) >= REL_MIN_AGE_DAYS) {
        resolveArc(state, arc.id, `${pairNames(arc)} have put their differences behind them.`, inputs.day, inputs.year)
        seeds.push({
          category: 'league',
          headline: `A locker-room feud cools`,
          body: `Whatever was brewing between ${pairNames(arc)} has settled — teammates say the two have made their peace.`,
          playerId: arc.actors.playerIds[0],
          teamId: arc.actors.teamIds[0],
        })
      }
    } else if (arc.kind === 'mentorship') {
      if (ageDays(arc) >= MENTORSHIP_RESOLVE_DAYS) {
        resolveArc(state, arc.id, `The mentorship linking ${pairNames(arc)} has run its course — the young player has found his feet.`, inputs.day, inputs.year)
        seeds.push({
          category: 'league',
          headline: `A mentorship pays off`,
          body: `The partnership between ${pairNames(arc)} has borne fruit — the mentorship that shaped the youngster's season has run its course.`,
          playerId: arc.actors.playerIds[0],
          teamId: arc.actors.teamIds[0],
        })
      }
    }
  }
}

export function tickArcs({ state, inputs, rng }: TickArcsArgs): TickArcsResult {
  const seeds: NewsSeed[] = []

  detectHotStreak(state, inputs, seeds)
  detectColdSpell(state, inputs, seeds)
  detectBreakoutBust(state, inputs, seeds)
  detectMilestone(state, inputs, seeds)
  detectCinderellaCollapse(state, inputs, seeds)
  detectRookieRace(state, inputs, seeds)
  detectGoalieDuel(state, inputs, seeds, rng)
  tickRelationshipArcs(state, inputs, seeds)

  // Final cap enforcement across all detectors.
  enforceCapInPlace(state)

  // A reader can absorb only so much per match day: cap the day's arc news.
  // Detectors run goal-stories-first, so truncation drops the least vital.
  if (seeds.length > 4) seeds.length = 4

  return { newsSeeds: seeds }
}
