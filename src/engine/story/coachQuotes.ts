/**
 * Coach quote library — deterministic press-conference lines.
 *
 * coachQuote(coach, situation, facts, seed) returns a string that reads like
 * a real bench boss at the podium. Tone is governed by demeanor:
 *   fiery      — raw, confrontational, emotional
 *   calm       — measured, process-focused
 *   analytical — structured, evidence-driven
 *   motivator  — rallying, belief-forward
 *   pragmatic  — deflecting, expectation-managing
 *
 * All randomness flows through a stable hash of the seed + situation so the
 * same scenario always produces the same quote for the same coach.
 *
 * No side-effects, no wall-clock, no Math.random.
 */

import type { StaffMember } from '@engine/league/staff'
import { markUsed, type ContentUse } from '@engine/story/contentEngine'
import { possessive, REGULAR_SEASON_TALK } from '@engine/story/prose'
import { falsePointsTalk } from '@engine/league/customRules'

/* ─────────────────────────── public API ─────────────────────────── */

export type CoachSituation =
  | 'postBigWin'
  | 'postBadLoss'
  | 'postWin'
  | 'postLoss'
  | 'winStreak'
  | 'losingStreak'
  | 'milestone'
  | 'signing'
  | 'tradeAdd'
  | 'slumpingStar'

export interface CoachQuoteFacts {
  /** What actually decided the game (gameWhy.coachWhyLine): when set it is the
   *  quote's second sentence, in place of the generic star/goalie tail. */
  why?: string
  /** Opponent abbreviation (for win/loss context). */
  opponentAbbr?: string
  /** What people call them ("Stars"). A coach says "the Stars", never "DAL". */
  opponentNick?: string
  /** Score line e.g. "4-1". */
  score?: string
  /** Name of the player who reached a milestone, signed, was traded in, or is slumping. */
  playerName?: string
  /** Current win/loss streak count (positive = wins, negative = losses). */
  streakCount?: number
  /** Goal differential for a big win or bad loss. */
  goalDiff?: number
  /** Our best skater tonight (2+ points), for a fact-anchored second sentence. */
  starName?: string
  starGoals?: number
  starPoints?: number
  /** Our goalie tonight. */
  goalieName?: string
  saves?: number
  shotsAgainst?: number
  /** A playoff game: lines about points and the standings are skipped. */
  playoff?: boolean
}


/**
 * Return a deterministic coach press quote for the given situation.
 *
 * @param coach   - The head coach speaking (demeanor drives tone).
 * @param situation - Which event triggered the quote.
 * @param facts   - Optional factual context to fill placeholders.
 * @param seed    - Career-level seed; mixed with situation for line selection.
 */
export function coachQuote(
  coach: StaffMember,
  situation: CoachSituation,
  facts: CoachQuoteFacts,
  seed: number,
  /** Content-engine no-repeat ledger: with it, a line used this season is
   *  skipped (rotating through the pool before any repeat — EXCELLENCE.md
   *  B4.5). Without it, behaviour is the original pure hash pick. */
  noRepeat?: { ledger: ContentUse[]; year: number; day: number }
): string {
  const demeanor = coach.demeanor ?? 'calm'
  const pool = QUOTE_POOL[situation][demeanor]
  const skip = (i: number): boolean => (facts.playoff ? REGULAR_SEASON_TALK.test(pool[i]!) : falsePointsTalk(pool[i]!))
  const idx = firstAllowed(stableIndex(seed, situation, pool.length), pool.length, skip)
  if (!noRepeat) return fillTemplate(pool[idx]!, facts)
  const chosen = rotate(idx, pool.length, (i) => quoteVariantId(situation, demeanor, i), noRepeat, skip)
  markUsed(noRepeat.ledger, quoteVariantId(situation, demeanor, chosen), noRepeat.year, noRepeat.day)
  const lead = fillTemplate(pool[chosen]!, facts)
  // Round 2: every game gets a quote, so a pool of lines alone repeats 3-4
  // times a season. A second sentence anchored in THIS game (who carried it,
  // what the goalie faced) makes the night its own. Only when the facts hold.
  const tail = facts.why || quoteTail(situation, facts, seed, noRepeat)
  return tail ? `${lead} ${tail}` : lead
}

/** Which fact-anchored tail this game supports, if any. */
function tailKind(situation: CoachSituation, f: CoachQuoteFacts): string | null {
  const win = situation === 'postWin' || situation === 'postBigWin'
  const loss = situation === 'postLoss' || situation === 'postBadLoss'
  if (!win && !loss) return null
  const sa = f.shotsAgainst ?? 0
  const sv = sa > 0 ? (f.saves ?? 0) / sa : 0
  const goalieBig = !!f.goalieName && sa >= 30 && sv >= 0.93
  const star = !!f.starName && (f.starPoints ?? 0) >= 2
  if (win && goalieBig) return 'winGoalie'
  if (win && star) return (f.starGoals ?? 0) >= 2 ? 'winStarGoals' : 'winStar'
  if (loss && goalieBig) return 'lossGoalie'
  if (loss && star) return 'lossStar'
  return null
}

const TAILS: Record<string, string[]> = {
  winGoalie: [
    '{goalie} made {saves} saves. Start there.',
    'Our goalie was the best player on the ice. {saves} saves, and some of them were big ones.',
    '{goalie} bailed us out more than once. {saves} saves on {sa} shots.',
    'Give the puck to {goalie}. {saves} saves tonight.',
  ],
  winStarGoals: [
    '{star} scored {goals}. When he plays like that we are a different team.',
    '{goals} goals for {star}. He was on it from the first shift.',
    '{star} had {goals} and we needed every one.',
    'That was {star}\'s night. {goals} goals.',
  ],
  winStar: [
    '{star} had {pts} points and drove the play all night.',
    '{star} made things happen: {pts} points.',
    '{pts} points for {star}. He was the difference.',
    'Our best player was our best player tonight. {star}, {pts} points.',
  ],
  lossGoalie: [
    '{goalie} gave us a chance with {saves} saves. We didn\'t return the favour.',
    'We hung {goalie} out to dry. {saves} saves and he still took the loss.',
    '{saves} saves from {goalie}. He deserved better from the guys in front of him.',
    'Our goalie faced {sa} shots. That tells you how the night went.',
  ],
  lossStar: [
    '{star} did his part with {pts} points. He needed more help.',
    '{star} had {pts}. Nobody else showed up on the scoresheet like that.',
    'You can\'t ask {star} to do it alone. {pts} points and we still lost.',
    '{pts} points for {star}. The rest of us owe him one.',
  ],
}

function quoteTail(situation: CoachSituation, f: CoachQuoteFacts, seed: number, noRepeat: { ledger: ContentUse[]; year: number; day: number }): string | null {
  const kind = tailKind(situation, f)
  if (!kind) return null
  const pool = TAILS[kind]!
  const idx = stableIndex(seed ^ 0x7a11, kind as CoachSituation, pool.length)
  const chosen = rotate(idx, pool.length, (i) => `coach.tail.${kind}.${i}`, noRepeat)
  markUsed(noRepeat.ledger, `coach.tail.${kind}.${chosen}`, noRepeat.year, noRepeat.day)
  return pool[chosen]!
    .replace(/{goalie}/g, f.goalieName ?? '')
    .replace(/{saves}/g, String(f.saves ?? 0))
    .replace(/{sa}/g, String(f.shotsAgainst ?? 0))
    .replace(/{star}/g, f.starName ?? '')
    .replace(/{goals}/g, String(f.starGoals ?? 0))
    .replace(/{pts}/g, String(f.starPoints ?? 0))
}

export const COACH_TAIL_POOLS = TAILS

/** Stable ledger key for one authored line. */
function quoteVariantId(situation: CoachSituation, demeanor: string, idx: number): string {
  return `coach.${situation}.${demeanor}.${idx}`
}

/**
 * Walk forward from the hash pick to the first line unused this season. When
 * the coach has said them all, repeat the one he said LONGEST ago — the old
 * fallback repeated the hash pick, which in a heavy season meant the same
 * line twice in a week while others sat untouched since October.
 */
/** The first index from `idx` (wrapping) that `skip` allows; `idx` when none does. */
function firstAllowed(idx: number, len: number, skip?: (i: number) => boolean): number {
  if (!skip) return idx
  for (let step = 0; step < len; step++) {
    const cand = (idx + step) % len
    if (!skip(cand)) return cand
  }
  return idx
}

function rotate(
  idx: number,
  len: number,
  idOf: (i: number) => string,
  noRepeat: { ledger: ContentUse[]; year: number },
  skip?: (i: number) => boolean,
): number {
  // Recency by ledger POSITION (append-only), not by day stamp — two uses on
  // one day would otherwise tie.
  const lastUse = new Map<string, number>()
  const usedThisSeason = new Set<string>()
  noRepeat.ledger.forEach((u, i) => {
    lastUse.set(u.variantId, i)
    if (u.year === noRepeat.year) usedThisSeason.add(u.variantId)
  })
  let oldest = idx
  let oldestPos = Infinity
  for (let step = 0; step < len; step++) {
    const cand = (idx + step) % len
    if (skip?.(cand)) continue
    if (!usedThisSeason.has(idOf(cand))) return cand
    const pos = lastUse.get(idOf(cand)) ?? -1
    if (pos < oldestPos) { oldest = cand; oldestPos = pos }
  }
  return oldest
}

/**
 * Inbox HEADLINE for a coach-quote item — pooled and no-repeat-rotated like
 * the body, because the headline is what the GM actually scans: one line per
 * demeanor meant every big win read identically all season.
 */
export function coachHeadline(
  coach: StaffMember,
  situation: CoachSituation,
  facts: CoachQuoteFacts,
  seed: number,
  noRepeat?: { ledger: ContentUse[]; year: number; day: number }
): string {
  const demeanor = coach.demeanor ?? 'calm'
  const bySituation = HEADLINE_POOL[situation]
  const pool = Array.isArray(bySituation) ? bySituation : bySituation[demeanor]
  const key = Array.isArray(bySituation) ? 'any' : demeanor
  const skip = (i: number): boolean => (facts.playoff ? REGULAR_SEASON_TALK.test(pool[i]!) : falsePointsTalk(pool[i]!))
  const idx = firstAllowed(stableIndex(seed ^ 0x51ed, situation, pool.length), pool.length, skip)
  if (!noRepeat) return fillTemplate(pool[idx]!, facts)
  const chosen = rotate(idx, pool.length, (i) => `hl.${situation}.${key}.${i}`, noRepeat, skip)
  markUsed(noRepeat.ledger, `hl.${situation}.${key}.${chosen}`, noRepeat.year, noRepeat.day)
  return fillTemplate(pool[chosen]!, facts)
}

/** Demeanor-keyed for the podium reactions; situation-flat for streak beats.
 *  Eight or more per bucket: a big loss happens a dozen times a season, and
 *  three headlines per coach meant "Breakdowns cost us — Coach postgame" read
 *  like a form letter by November. Most lines now carry the opponent or the
 *  score, because a headline that could sit on any game says nothing about
 *  this one. */
const HEADLINE_POOL: Record<CoachSituation, DemeanorPool | string[]> = {
  postBigWin: {
    fiery: [
      `Coach likes the bite in a {diff}-goal win over {opp}`,
      `Coach after the {score} win over {opp}: "More of that"`,
      `Coach after {diff}-goal rout: "That's the standard"`,
      `Coach wants more after {score} win over {opp}`,
      `Coach after beating {opp} {score}: "Don't let up"`,
      `Coach on the {score} win: "That's who we are"`,
      `Coach after {opp}: "Every shift, every line"`,
      `Coach after the {opp} rout: "Keep that edge"`,
      `Coach after {score} over {opp}: "That's how you finish"`,
      `Coach on the {diff}-goal win: "Nobody got comfortable"`,
      `{score} over {opp}, and Coach still has notes`,
      `Coach after {opp}: "Tonight we set the tone"`,
      `Coach after beating {opp}: "Now do it again"`,
    ],
    calm: [
      `Coach on the {opp} win: "I'm happy with that one"`,
      `Coach happy with a calm {score} win`,
      `Coach after beating {opp}: "We stuck to the plan"`,
      `Coach likes what he saw in the {score} win`,
      `Coach on {opp}: "We stayed patient"`,
      `Coach keeps it measured after {diff}-goal win`,
      `Coach after the {score} win: "Good at both ends"`,
      `Coach credits depth in win over {opp}`,
      `Coach on the {score} result: "We stayed with it"`,
      `Coach after {opp}: "Sixty minutes of our game"`,
      `Coach has little to complain about after a {diff}-goal win`,
      `Coach after {score} over {opp}: "Nothing fancy"`,
      `Coach calm after beating {opp} by {diff}`,
    ],
    analytical: [
      `Coach wants to see the video of the {score} win first`,
      `Coach on the {diff}-goal win: "Can we do it again?"`,
      `Coach on the {score} win: "That's about the game I saw"`,
      `Coach takes notes even after a {score} win`,
      `Coach on {opp}: "We made it hard for them"`,
      `Coach on the {opp} win: "A lot of small things"`,
      `Coach breaks down the {score} win`,
      `Coach after {opp}: "We had a plan and they played it"`,
      `Coach: {score} over {opp} "about right"`,
      `Coach after {opp}: "Fewer things to fix tonight"`,
      `Coach breaks down the {diff}-goal win`,
      `Coach on {score}: "You don't get that on luck"`,
      `Coach on {opp}: "We moved the puck well"`,
    ],
    motivator: [
      `Coach postgame: "Proud of the group"`,
      `Coach after the {opp} win: "They played for each other"`,
      `Coach postgame: "Everyone gave me something"`,
      `Coach lauds the bench after {score} win`,
      `Coach after beating {opp}: "Enjoy it tonight"`,
      `Coach on {diff}-goal win: "That's a team"`,
      `Coach after {opp}: "That was fun"`,
      `Coach salutes the effort in {score} rout`,
      `Coach after {score} over {opp}: "That room believed"`,
      `Coach proud after {diff}-goal win`,
      `Coach on the {opp} win: "Everybody contributed"`,
      `Coach: "That's the team I see in practice"`,
      `Coach after routing {opp}: "Enjoy it tonight"`,
    ],
    pragmatic: [
      `Coach postgame: "Two points is all that matters"`,
      `Good night, next game — Coach after {opp}`,
      `Coach after {score}: "I'll find something I don't like"`,
      `Coach shrugs off the margin: "Two points"`,
      `Coach after {opp}: "File it and forget the score"`,
      `Coach unmoved by {score} win`,
      `Coach after beating {opp}: "Get some rest"`,
      `Coach on the rout: "{opp} will be different next time"`,
      `Coach after {opp}: "Two points, same as any other"`,
      `Coach shrugs off {score} rout of {opp}`,
      `Coach postgame: "Nice night, next game"`,
      `Coach after {diff}-goal win: "We'll take it"`,
      `Coach on {score}: "Don't read too much into it"`,
    ],
  },
  postBadLoss: {
    fiery: [
      `Coach after {diff}-goal loss: "Not acceptable"`,
      `Coach had words with the room after losing to {opp}`,
      `Coach fumes postgame: "It ends now"`,
      `Coach on {score} loss to {opp}: "Embarrassing"`,
      `Furious coach after {opp} rout`,
      `Coach after {score} loss: "They know who they are"`,
      `Coach doesn't hide it: "We were outworked"`,
      `Coach on {opp}: "Nothing nice to say about it"`,
      `Coach after {score} loss to {opp}: "Unacceptable"`,
      `Coach fumes after {diff}-goal defeat`,
      `Coach on the {opp} loss: "Embarrassing"`,
      `Coach after {score}: "Somebody has to answer for that"`,
      `Coach unloads after {opp} rout`,
    ],
    calm: [
      `Coach postgame: "We'll fix it"`,
      `Coach on the {opp} loss: "A bad night"`,
      `Coach on {opp}: "We were nowhere near them"`,
      `Coach stays level after {score} loss to {opp}`,
      `Coach after {diff}-goal defeat: "No panic"`,
      `Coach on {opp}: "We'll respond next time"`,
      `Coach declines to point fingers after {score} loss`,
      `Coach after {opp}: "The players know"`,
      `Coach on {score}: "We weren't ourselves"`,
      `Coach after {opp}: "Reset and go again"`,
      `Coach calm after {diff}-goal loss`,
      `Coach on {score}: "A night to learn from"`,
      `Coach after {opp}: "We'll be better"`,
    ],
    analytical: [
      `Coach postgame: "We were a step late all night"`,
      `Coach after {opp}: "The tape will not be kind"`,
      `Coach wants to see the goals against again after {score}`,
      `Coach has questions after the {score} loss`,
      `Coach on {opp}: "Too many good looks"`,
      `Coach on the {opp} loss: "The players will hear it first"`,
      `Coach on the {score} defeat: "An ugly score"`,
      `Coach after {opp}: "That's not how we defend"`,
      `Coach on {opp}: "We weren't careful with the puck"`,
      `Coach after {score}: "Too many chances against"`,
      `Coach heads for the video room after a {diff}-goal loss`,
      `Coach on {opp}: "They got to us too easily"`,
      `Coach on {score}: "Work to do, starting tomorrow"`,
    ],
    motivator: [
      `Coach postgame: "We'll respond"`,
      `Coach after the {opp} loss: "I want them mad about it"`,
      `Coach postgame: "This group will answer"`,
      `Coach backs his players after {score} loss`,
      `Coach after {opp}: "Watch what we do with it"`,
      `Coach takes the blame for {diff}-goal defeat`,
      `Coach after {score} loss: "They were angry in there"`,
      `Coach after {opp}: "It's one game"`,
      `Coach after {score} loss to {opp}: "Heads up"`,
      `Coach stands by his group after {diff}-goal loss`,
      `Coach on the {opp} loss: "They'll come back from it"`,
      `Coach after {score}: "We'll come back from this"`,
      `Coach after {opp}: "I believe in that room"`,
    ],
    pragmatic: [
      `Coach postgame: "We assess and move on"`,
      `Coach on {opp}: "They beat us. We go again"`,
      `Coach after {score}: "I'm not going to overreact"`,
      `Coach on {score} loss: "We were second best"`,
      `Coach after {opp} rout: "It happens"`,
      `Coach keeps {score} loss in perspective`,
      `Coach after {opp}: "No speech tonight"`,
      `Coach after {opp}: "Don't take two in a row"`,
      `Coach after {score} loss to {opp}: "Flush it"`,
      `Coach: a {diff}-goal loss "happens over a season"`,
      `Coach on {opp}: "Bad night, that's all"`,
      `Coach after {score}: "Next one"`,
      `Coach after {opp}: "It happens over a season"`,
    ],
  },
  postWin: [
    `Coach on the {opp} win: "We did the job"`,
    `Two points banked — Coach postgame`,
    `Coach's read on the {score} win over {opp}`,
    `Coach postgame: "Good teams win these"`,
    `Coach on beating {opp}: "We earned it"`,
    `Coach after the {score} win: "We did our jobs"`,
    `Coach on {opp}: "They made us work for it"`,
    `Coach likes the push in {score} win`,
  ],
  postLoss: [
    `Coach on the {opp} loss: "It got away from us"`,
    `Coach's read on the {score} defeat`,
    `Coach has a list after the loss to {opp}`,
    `Coach on {opp}: "They did a little more than we did"`,
    `Coach on the {score} loss to {opp}: "We can fix it"`,
    `Coach after {opp}: "Not enough"`,
    `Coach after {opp}: "Credit to them"`,
    `Coach on {score} loss: "We had our chances"`,
  ],
  winStreak: [
    `{streak}-game win streak — Coach speaks`,
    `Streak hits {streak}: "Nobody here is satisfied" — Coach`,
    `{streak} straight, and Coach hasn't changed much`,
    `Coach on {streak} in a row: "Same as the last one"`,
    `Coach on {streak} in a row: "Next game is the only one that counts"`,
    `Coach at {streak} straight: "Now win tonight"`,
    `{streak} wins running, and Coach wants more`,
    `Coach downplays the {streak}-game run`,
    `Coach at {streak}: "It won't last forever, they never do"`,
  ],
  losingStreak: [
    `{streak} in a row, and Coach addresses the slump`,
    `Coach faces the slide head-on`,
    `Coach after {streak} straight losses: "The answers are on the tape"`,
    `Coach on {streak} losses in a row: "We know what we have to fix"`,
    `Coach after {streak} straight losses: no big changes`,
    `Coach after {streak} straight losses: "Changes are coming"`,
    `Losing streak reaches {streak}; Coach stays the course`,
    `Coach after loss No. {streak}: "We have the players"`,
    `Coach on the slide: "Better now than April"`,
  ],
  slumpingStar: [
    `{player} slump ({streak} games) — Coach speaks`,
    `Coach backs {player} through the drought`,
    `{streak} games without: Coach on {player}'s dry spell`,
    `Coach on {player}: "It will come"`,
    `Coach on the drought: "I've spoken to {player}"`,
    `Coach not worried about {player}, {streak} games in`,
    `Asked about {player}, Coach defends his minutes`,
    `Coach: {player} is "too good" for this stretch to last`,
  ],
  milestone: [
    `Coach on {player}'s milestone night`,
    `Coach: "{player} earned every bit of it"`,
    `Coach stops to talk about {player}`,
    `Coach on {player}: "Doing it the right way for a long time"`,
    `Coach on {player}'s milestone: "Proud of him"`,
    `Coach reflects on {player}'s career mark`,
    `Coach on {player}: "The work nobody sees"`,
    `Coach toasts {player}'s milestone`,
  ],
  signing: [
    `Coach welcomes {player}`,
    `Coach on the {player} signing: "Exactly what we asked for"`,
    `New face, clear role: Coach on adding {player}`,
    `Coach on {player}: "He fits how we play"`,
    `Coach on {player}: "I pushed for him"`,
    `Coach explains where {player} slots in`,
    `Coach likes the {player} addition`,
    `Coach on {player}: "He knows his role"`,
  ],
  tradeAdd: [
    `Coach on the {player} acquisition`,
    `Coach on {player}: "He makes us harder to play against"`,
    `The bench boss got his wish: Coach on landing {player}`,
    `Coach on {player}: "Makes us better immediately"`,
    `Coach on the {player} trade: "A problem solved"`,
    `Coach already has plans for {player}`,
    `Coach welcomes {player} after the trade`,
    `Coach on {player}: "We gave fair value"`,
  ],
}

/* ─────────────────────────── template filler ─────────────────────────── */

/**
 * Simple template substitution. Tokens: {opp}, {score}, {player},
 * {streak}, {diff}, {rating} (a generic superlative adjective from seed).
 */
function fillTemplate(template: string, facts: CoachQuoteFacts): string {
  const nick = facts.opponentNick
  const opp = nick ? `the ${nick}` : facts.opponentAbbr ?? 'them'
  const score = facts.score ?? 'the final'
  const player = facts.playerName ?? 'the player'
  const streak = facts.streakCount !== undefined ? Math.abs(facts.streakCount) : 0
  const diff = facts.goalDiff !== undefined ? Math.abs(facts.goalDiff) : 0

  return template
    // "the {opp} win" already carries the article; a sentence (or a quote) that opens on the club takes the capital.
    .replace(/\bthe {opp}/g, `the ${nick ?? opp}`)
    .replace(/(^|[.!?] |[:—] "|^"){opp}/g, (_m, lead: string) => lead + opp.charAt(0).toUpperCase() + opp.slice(1))
    .replace(/{opp}'s/g, possessive(opp))
    .replace(/{opp}/g, opp)
    .replace(/{score}/g, score)
    .replace(/{player}/g, player)
    .replace(/{streak}/g, String(streak))
    .replace(/{diff}/g, String(diff))
}

/* ─────────────────────────── stable index ─────────────────────────── */

/** Hash seed + situation string into a stable index within [0, length). */
function stableIndex(seed: number, situation: string, length: number): number {
  let h = (seed >>> 0) ^ 0x45d9f3b
  for (let i = 0; i < situation.length; i++) {
    h = Math.imul(h ^ situation.charCodeAt(i), 0x9e3779b1)
    h = ((h << 13) | (h >>> 19)) >>> 0
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  return h % length
}

/* ─────────────────────────── quote pool ─────────────────────────── */

type DemeanorPool = Record<NonNullable<StaffMember['demeanor']>, string[]>

const QUOTE_POOL: Record<CoachSituation, DemeanorPool> = {

  /* ═══════════ postBigWin ═══════════ */
  postBigWin: {
    fiery: [
      "That's how I want us to play. Hard on every puck, every line.",
      "That's the standard now. I expect to see it again next game.",
      "We won by {diff} and I was still yelling at the end. They'll live.",
      "I liked how hard we were on them. {opp} didn't get much for free.",
      "When we work like that I like our chances against anybody.",
      "That was a hard team to play against tonight. I want that team to show up every night.",
      "I've been after them to keep going when they're ahead. Tonight they did.",
      "{opp} are a good team and we made it a bad night for them. I'm happy with that.",
      "We kept coming at {opp} for sixty minutes. That's the only way I want us to play.",
      "{score}. Good. I still want the last five minutes cleaner.",
      "Nobody took a shift off tonight. That's what a {diff}-goal win looks like.",
      "We set the tone early and never gave it back.",
    ],
    calm: [
      "We had a plan and we stuck to it. I'm happy with that one.",
      "Nobody got ahead of himself, even when we were up. I liked that.",
      "We were good at both ends tonight. That was hard work for {opp}.",
      "{score} is about right. We were the better team.",
      "Good game from a lot of people. We'll watch it back and keep the parts we liked.",
      "I liked our patience. We didn't force plays, and the goals came.",
      "I hardly had to say anything on the bench tonight. Those are nice nights.",
      "I could play all four lines tonight. That saves the top guys some minutes.",
      "A complete game. We'll enjoy it tonight and get back to work tomorrow.",
      "{score} against {opp}. We stayed patient and the goals came.",
      "We did the simple things well for a long time. That adds up.",
      "Pleased, not surprised. That's how we practice.",
    ],
    analytical: [
      "I'll check the chances on video, but from the bench that looked like a {score} game.",
      "I'd like to see it again before I call it a great game. It was a good one.",
      "You don't win by {diff} on luck. We did a lot of things right.",
      "We moved the puck well, and that's where it starts for us.",
      "There are things to fix in every game, even a {score} one. Fewer tonight.",
      "We'll go through it tomorrow. I think we'll like most of what we see.",
      "We had a plan for {opp} and the guys played it.",
      "We did the small things right, and you need a lot of those to win by {diff}.",
      "{score} is a big number. I want to know how much of it we can do again next week.",
      "We made it hard for {opp} to get anything going. That was the idea.",
      "The score looks like the game I saw.",
      "We won the matchups we planned for. Credit to the staff and the players.",
    ],
    motivator: [
      "I'm proud of them. They played for each other tonight and you could see it.",
      "Every line gave me something tonight. That's a team. That's what we're building here.",
      "When we play like that, together, we're hard to beat.",
      "They didn't let up when they had the lead. That's a good group in there.",
      "Winning like that builds confidence. I want the guys to enjoy it tonight, because we've earned it.",
      "You should have heard our bench tonight. Every goal, everybody was up.",
      "I don't know about a statement. It was a really good night for these guys.",
      "That was fun. I told them to remember what it felt like.",
      "That's a group that plays for each other. You could feel it from the first shift.",
      "Everybody chipped in tonight. That's what makes me proud.",
      "Nights like this are built in practice. The guys earned it.",
      "{score}. Let them enjoy it. They worked for it.",
    ],
    pragmatic: [
      "We got the two points, which is all that matters. We'll move on and prepare for the next one.",
      "One game. We'll take it, get some rest and go again.",
      "{opp} had their chances too. We'll look at those.",
      "Good score. I'm sure I'll find something I don't like on the video.",
      "Good win. We've got another one coming, so that's enough about this one.",
      "We won by {diff}. {opp} will be a lot better next time we see them.",
      "It went our way tonight. Some nights it goes the other way by the same score.",
      "I'll take it. We won't get many as easy as that.",
      "It's two points. Same as a one-goal win. We'll move on.",
      "{opp} had an off night and we took advantage. That's the league.",
      "Nice result. Doesn't change anything about tomorrow.",
      "We'll take the {score} and get ready for the next one.",
    ],
  },

  /* ═══════════ postBadLoss ═══════════ */
  postBadLoss: {
    fiery: [
      "That is not acceptable. Not the effort, not the compete level. {diff} goals — that's embarrassing.",
      "I told them in the room: that can't happen again. Period. No excuses. We play with pride or we don't play.",
      "I'm angry, and I should be. They worked harder than we did.",
      "Some guys had a bad night and they know who they are. So do I.",
      "We gave {opp} that game. You can't make those mistakes in this league.",
      "I'm not going to talk about systems. We lost the battles, all over the rink.",
      "{opp} were ready to play and we weren't. That's on me too.",
      "We lost by {diff}. I'm not going to stand here and find something nice to say about it.",
      "{score}. I don't have a lot to say that I haven't said in the room.",
      "We got pushed around tonight and nobody pushed back. That's the part that bothers me.",
      "{opp} wanted it more from the drop of the puck. That can't happen.",
      "Everybody has to look at his own game after that, me included.",
    ],
    calm: [
      "A bad night. I'm not going to panic about one game. We'll fix it.",
      "There's a lot to go through on video. We'll do it tomorrow, with cooler heads.",
      "{opp} played well and we were nowhere near them. I can't tell you anything else.",
      "Not our best work. These nights happen. The key is how we respond in the next one.",
      "We'll watch it tomorrow, when everybody has slept, and go from there.",
      "I don't have much to say tonight. The guys know how that was.",
      "I'm not going to stand here and name names. We all lost that one.",
      "{score} hurts, and we earned most of it.",
      "It got away from us. We'll go through it tomorrow and move on.",
      "{opp} were better tonight by a lot. We'll be better next time.",
      "Not our night. One game, and we treat it like one game.",
      "We didn't manage the puck well and it cost us. It's correctable.",
    ],
    analytical: [
      "We broke down in our own end. I need to see the video before I say who and where.",
      "We didn't get inside on them. Everything we had came from too far out.",
      "They got good looks at our net, and too many of them.",
      "We gave the puck away coming through the middle and it came back at us. That's how you lose by {diff}.",
      "We were a step late all night. I have a few ideas why, and the players will hear them first.",
      "{diff} goals is a big gap. I'd like to know how much of it was us before I say more.",
      "I'll watch every goal against tonight and again in the morning. Then we'll talk about it.",
      "It's an ugly score. I want to see the chances before I decide how worried to be.",
      "We gave up too many chances from the slot. That's the first thing on the video.",
      "We weren't careful enough with the puck, and {opp} are too good for that.",
      "That's not how we usually defend. We'll find out what changed.",
      "We've got work to do, and it starts tomorrow morning.",
    ],
    motivator: [
      "I believe in this group. Tonight wasn't us at our best, but I've seen what this team is capable of.",
      "I want them mad about it at practice tomorrow. I'll be mad too.",
      "Nobody feels good in there right now, and that's fine. I'd worry if they did.",
      "It's a good group. They'll come back from this one.",
      "It's one game. I want to see how we start the next one.",
      "They were angry in the room after. I'd rather have that than quiet.",
      "Every good team gets one of these in a season. I hope this was ours.",
      "Put that one on me. I'll talk to the players on my own.",
      "I told them: one night doesn't change who we are.",
      "Nobody in that room quit. The result was ugly, the effort wasn't.",
      "We'll find out about this group in the next game. I'm not worried.",
      "Tough one to swallow. We'll come back from it together.",
    ],
    pragmatic: [
      "We got beat tonight. {opp} was the better team. We regroup and move on.",
      "It happens over a long season. We don't change everything because of it.",
      "Not much to say other than we need to be better. We will be.",
      "I'm not going to overreact. We'll look at the video and fix what we can.",
      "We lost. We'll fix what we can and get back to work.",
      "You get a few beatings every season. The trick is not taking two in a row.",
      "{opp} played a good game and we played a bad one. You're allowed a few of those.",
      "No speech tonight. We've got video in the morning and we'll go through it there.",
      "{score}. You lose a few like that over a season. We'll move on.",
      "Bad night. We'll look at it, fix what we can, and get ready.",
      "It's one loss. The standings don't care how big it was.",
      "{opp} played well and we didn't. Not much more to it.",
    ],
  },

  /* ═══════════ postWin (any ordinary win — the nightly receipt) ═══════════ */
  postWin: {
    fiery: [
      "We had to work for that one. I like that kind better than the easy ones.",
      "I liked how we answered when they pushed. Nobody backed off.",
      "{opp} came to play and we still beat them. Good.",
      "That's how we have to play. Hard, and all the way to the end.",
      "Two points, and nobody gave them to us.",
      "We won enough battles in front of the nets tonight. That's where these games go.",
      "They were still working when the horn went. I'll take that over a pretty goal.",
      "It wasn't perfect. We wanted it more, and that was enough tonight.",
      "{opp} are a pain to play against. Tonight so were we.",
      "I want teams to hate playing us. Tonight was a start.",
      "Two points against {opp}. I'll take them, and I'll still have a list for the morning skate.",
      "We were harder to play against than they were. That's the standard, and it doesn't drop because we won.",
      "Nobody in that room is satisfied with one win. Good. Neither am I.",
      "That's the effort I want every night. Not most nights. Every night.",
      "We made {opp} chase it all night. I want that to be what people say about playing us.",
      "{score}. Fine. There's a lot in there I'd like to do better.",
      "Good win. Don't get comfortable, we've got another one coming.",
    ],
    calm: [
      "A good, professional win. We did our jobs.",
      "{opp} pushed and we didn't get rattled. I was happy to see that.",
      "Our changes were good, our coverage was good. It doesn't sound like much, but it wins you games.",
      "It wasn't always pretty, but we earned it.",
      "A solid game. There are a few shifts I'd like back, and we'll look at those.",
      "I thought we deserved that. It was close enough that you could argue.",
      "I liked our patience tonight. We waited for our chances.",
      "I never felt like we lost our heads out there, and that's not always been true.",
      "{opp} played the way we thought they would, and we were ready for it.",
      "The bench was calm the whole game. It makes my job easier.",
      "Two points against {opp}. We'll take them and keep our heads down.",
      "We stuck to the plan and the plan held. Nothing more complicated than that.",
      "Good night for the guys. Short video tomorrow and then we move on.",
      "We didn't need anything special tonight. We needed everyone doing their job, and we got it.",
      "{score} against {opp}. We stuck to the plan when it would have been easy not to.",
      "A steady sixty minutes. Not flashy, and it didn't need to be.",
      "We did the simple things for long enough. That usually wins, and tonight it did.",
    ],
    analytical: [
      "It went our way tonight. I'll know more about why once I've watched it.",
      "I'll count the chances tonight. I think we'll come out all right.",
      "We were where we were supposed to be most of the night. That's most of coaching.",
      "It's two points. Ask me tomorrow how good it was.",
      "I liked our game. There's a stretch or two I want to look at.",
      "It could have gone either way for a while. We did a bit more than they did.",
      "I thought we handled {opp} pretty well. The video will tell me if I'm wrong.",
      "We did a few of the things we worked on this week. Not all of them.",
      "I've got a page of notes, and more of them are good than bad.",
      "The players are starting to do it without me telling them. That's what you want.",
      "{score}. We'll see on the video how much of that was us and how much was bounces.",
      "The parts we got ready for went well. The rest we'll look at in the morning.",
      "You can miss a lot when you win. We'll go over it like we lost.",
      "I haven't seen the numbers yet. From the bench it felt like we deserved it.",
      "{score} sounds about right to me.",
      "We got the puck out of our end without much trouble. That helps everything else.",
      "We had a good plan for {opp}. The assistants did a lot of that work.",
    ],
    motivator: [
      "Proud of the guys tonight. That was a team win.",
      "You need these ones over a season. Not the big nights, the ones you just go and get.",
      "The bench was into it all night. It's a fun group to stand behind.",
      "We talked before the game about trusting each other. I thought they did.",
      "They believe in what we're doing. Winning helps with that.",
      "Everybody gave us something tonight. That's how you win in this league.",
      "I could go down the bench and find something good about everybody tonight.",
      "I'm happy for them. They put a lot into that one.",
      "We've asked a lot of these guys, and they keep giving it to us.",
      "It was loud in the room after. I like it loud.",
      "I told them before the game to play for the guy beside them. They listened.",
      "Enjoy it on the bus. Tomorrow we go back to work.",
      "Two points against {opp} and a room full of guys who earned them. Good night to be a coach.",
      "A win like that helps. You could see it on their faces.",
      "They never stopped believing they'd win it.",
      "Big two points against {opp}. The guys earned a good night's sleep.",
      "That's a group playing for each other. I'm proud of that one.",
    ],
    pragmatic: [
      "We got the two points. That's the job. On to the next one.",
      "A win's a win. Some things to clean up, but I'd rather correct after a W than an L.",
      "Good win. We'll still have a list for tomorrow. It's just a nicer meeting.",
      "{opp} gave us trouble at times. We got through it and we scored enough.",
      "Nobody asks how in April. Two points, next game.",
      "We did enough. Some nights that's all it takes.",
      "I'm not going to oversell it. We were all right, and all right was enough.",
      "You take the points when they're there. You never know when you'll need them.",
      "It doesn't change anything. We practise tomorrow like we would have anyway.",
      "It's a win. I'll be asleep by midnight.",
      "Two points. That's what we came for, that's what we leave with.",
      "It's a win. The details we'll go through on video.",
      "Not pretty everywhere, but the standings don't print style points.",
      "Job done against {opp}. Get some sleep, there's another one coming.",
      "Two points against {opp}. We'll take them and move on.",
      "{score}. It counts the same as a pretty one.",
      "Not our best, good enough. That's a win in this league.",
    ],
  },

  /* ═══════════ postLoss (any ordinary loss — the nightly receipt) ═══════════ */
  postLoss: {
    fiery: [
      "That one stings and it should. We had it there to take and we let it slide. I won't pretend otherwise.",
      "Not enough. You have to play the whole game in this league, and we didn't.",
      "We weren't hard enough in front of the nets. You don't win like that.",
      "{opp} wanted it more when it counted. That's on all of us.",
      "I've said what I had to say in the room. Now I want to see it next game.",
      "You can't take shifts off against {opp}. We took a few off.",
      "I'm not calling that bad luck. We got beat.",
      "Don't tell me we worked hard. Everybody works hard. We have to be better than that.",
      "They wanted the puck more than we did. I can't draw that up for anybody.",
      "Nobody in that room should sleep well tonight. Including me.",
      "{score}. I don't need to watch the tape to know we didn't compete hard enough.",
      "We gave {opp} the game. I want it back next time we see them.",
      "That one should bother people. It bothers me.",
    ],
    calm: [
      "It was there for us and we didn't get it. We'll look at the two or three plays that turned it.",
      "{opp} did a little more than we did. That's all it takes.",
      "I saw some things I liked. I'm not going to panic over one night.",
      "We didn't get the bounces. We didn't do enough to deserve them, either.",
      "Give {opp} credit. They made the plays and we didn't.",
      "It was small things tonight. Small things you can fix.",
      "I'm not going to say anything big after one game. Let me watch it first.",
      "We had some chances and we didn't score on enough of them.",
      "I don't think we were far off. Far enough, I guess.",
      "They kept playing until the end. I'll give them that.",
      "{opp} were the better team tonight. We'll be better next time.",
      "It got away from us at times. We have to make those times shorter.",
      "A {score} loss. There's work to do and we'll do it tomorrow.",
    ],
    analytical: [
      "I think I know where we lost it. I want to see it on video before I say so.",
      "I want to see the chances before I judge it. The score I don't like at all.",
      "We'll go goal by goal tomorrow. That's always where I start.",
      "We had trouble getting the puck out of our end. We'll work on it tomorrow.",
      "{opp} were a little better than us in most things tonight. That adds up.",
      "I'll look at where the shots came from. I have a feeling I won't like it.",
      "We let them come through the middle with speed. You can't do that against {opp}.",
      "We have to be better around our own net.",
      "I've got a page of notes, and it's not a good page.",
      "I didn't like where our shots came from. We have to get closer.",
      "We gave up too much off the rush against {opp}. That's fixable.",
      "Some nights you lose and the numbers look fine. I'll find out if this was one of them.",
      "Three or four bad reads cost us. We'll show them on video and move on.",
    ],
    motivator: [
      "I told them it's one loss. We get to play again soon, and I'm glad.",
      "I don't want anybody hanging his head. They worked for it.",
      "One loss doesn't change what I think of these guys.",
      "We lost as a team. We'll fix it as a team too.",
      "We'll be in a lot of games like that. We'll win our share.",
      "I like the fight in this group. We need to clean a few things up.",
      "It hurts. If we learn something from it, I can live with that.",
      "They'll be down tonight, and by practice they'll be fine. I know this group.",
      "We're not far off. I believe that, and so do they.",
      "Heads up. It's a long season.",
      "Heads up. One loss to {opp} doesn't change who we are.",
      "We'll learn from it. That group will be back, I promise you that.",
      "The effort was there. The bounces weren't. Keep showing up like that and they come.",
    ],
    pragmatic: [
      "They got the points tonight. It happens. We correct and move on.",
      "It's a loss. We'll have more of them. I just want a gap before the next one.",
      "We'll look at the mistakes and fix them. There's nothing more to say about it.",
      "{opp} did their job better than we did ours tonight. Tomorrow we get back to work.",
      "A couple of plays cost us. We'll work on those.",
      "We'll play again soon enough. That's the best thing for it.",
      "You're going to lose some. You don't want to lose them all in the same week.",
      "No complaints about the refs, no complaints about the bounces. They were better.",
      "Video in the morning, practice after. Same as it would have been if we'd won.",
      "I'm not going to look at the standings tonight.",
      "{score}. We'll flush it and get ready for the next one.",
      "It happens over a long season. We're not going to overreact.",
      "{opp} played well. We didn't play well enough. That's the whole story.",
    ],
  },

  /* ═══════════ winStreak ═══════════ */
  winStreak: {
    fiery: [
      "{streak} in a row, and I want the next one just as much.",
      "We're going well. I don't want anybody easing off because of it.",
      "{streak} wins is a nice number. It doesn't get us the next one.",
      "The guys are feeling good about themselves. They should. Just keep working.",
      "We win because we compete harder. {streak} games of that. I'm not letting up on them.",
      "Everybody asks me when it ends. I'd like them to ask somebody else.",
      "I told them this morning: great, now win tonight. That was the whole meeting.",
      "I've seen teams win {streak} and start thinking it's easy. I'm watching for that.",
    ],
    calm: [
      "We're playing well. {streak} wins is a good stretch and the team deserves credit. We stay disciplined.",
      "We've played about the same way every night. It's been working.",
      "You pick up good habits when you win. I'd like to keep those longer than the streak.",
      "I'm happy with how we're playing. The wins come from that.",
      "{streak} games now where we've executed the plan. The group is in a good place.",
      "We haven't changed much in these {streak} games. That's what I like about it.",
      "I say the same things now as I did before the first one. It's a bit boring for the players.",
      "We're rested, we're healthy enough and the guys are playing the way we asked. That's about it.",
    ],
    analytical: [
      "{streak} in a row. I've gone back through them, and we didn't steal many.",
      "I like most of what I see in these {streak} games. There are two or three things I keep to myself.",
      "I make the same list after a win as I do after a loss. It's just been shorter lately.",
      "When we have the puck we don't have to defend. We've had it a lot.",
      "The guys are reading each other well in our own end. That takes time, and we've put it in.",
      "I don't look at the streak. I look at how many good chances we give up, and I'm all right with that right now.",
      "It won't last forever, they never do. I just want us to play the same way when it stops.",
      "Some of these {streak} we won easily and some we got away with. I know which were which.",
    ],
    motivator: [
      "{streak} wins, and I think these guys can still be better.",
      "What a run by these guys. I'm enjoying it as much as they are.",
      "I told them in September they could be good. It's nice when they listen.",
      "You can hear it when you walk into the room. It's a happy place right now.",
      "{streak} in a row. I keep telling them to enjoy it, because it's hard to do.",
      "The guys on the bench are as happy about the goals as the guys who score them. I love that.",
      "{streak} in a row, and nobody in there wants a day off. That tells me a lot.",
      "They're playing for each other. {streak} in a row doesn't happen without that.",
    ],
    pragmatic: [
      "We're winning games. That's the goal. We stay focused on the next one and don't overthink it.",
      "{streak} straight is good. We'll look at the standings some other time.",
      "We get ready the same way whether we've won {streak} or lost {streak}.",
      "People want to talk about the streak. I just want to talk about the next game.",
      "It's a good stretch. I still have to pick a lineup for the next one.",
      "It's points. That's all a streak is good for.",
      "{streak} in a row is nice. I'll get excited in the spring.",
      "They don't give you anything for a hot month. Ask me about it in April.",
    ],
  },

  /* ═══════════ losingStreak ═══════════ */
  losingStreak: {
    fiery: [
      "{streak} losses. I'm not accepting that. Changes are coming — in mindset, in compete, in everything.",
      "I called them out today. Straight to their faces. This ends now. I guarantee it ends now.",
      "We need some guys to stand up in that room. Enough analysis. We need some fire and we need it tonight.",
      "We've got the players. We're not working hard enough, and I've told them that.",
      "I've been coaching long enough to know when a team needs a wake-up call. They got one today.",
      "Practice was hard today. It was supposed to be.",
      "Somebody told you the room is tense. Good. We've lost {streak} in a row, it should be.",
      "I don't need anybody to be a hero. I need guys to win their battles along the wall.",
    ],
    calm: [
      "{streak} losses is a difficult stretch, but I've been through these before. We address it methodically.",
      "We're not panicking. We identify the issues, we correct them in practice, and we execute better.",
      "We've watched a lot of video this week. We know what we have to fix.",
      "These guys can turn it around. I've seen them play better than this.",
      "You find out about people in a stretch like this. I'm paying attention.",
      "We've lost {streak}. If I change everything now, we'll lose more.",
      "I've made practice shorter. They're tired, and tired guys squeeze their sticks.",
      "They still listen and they still work. If that stopped I'd be worried.",
    ],
    analytical: [
      "{streak} games, and I keep finding the same tape. The puck gets through the middle and we're a step late to it.",
      "I don't want a speech, I want us in the slot before they are. Everything else we've talked about comes after that.",
      "I've gone back through the goals against in these {streak} games. We work on it today, one situation at a time.",
      "Give me the wall battles in our own end and I'll take my chances with the rest of it.",
      "We spend too long in our own end, and by the time we get out nobody has the legs to do anything with it.",
      "Take the emotion out of {streak} losses and you're left with a list of small things. I like lists. You can cross things off a list.",
      "I'm careful after {streak} losses. You start changing the things that work along with the things that don't.",
      "I kept the video short this morning. When the mistake repeats, so does the fix.",
    ],
    motivator: [
      "{streak} losses doesn't change what I know about this group. We've got the people. We get back up.",
      "I've seen this team at its best and I know what it can do. Rough patch. We come out of it together.",
      "Everybody has a part in this, me too. We'll get out of it together.",
      "I believe in these players. I'm not saying it because you asked.",
      "Winning streaks end. Losing streaks end. Our job is to end this one with the next game.",
      "I told them not to read anything this week. I'll read it for them.",
      "When you lose {streak}, guys can start blaming each other. I haven't seen any of that.",
      "Somebody has to step up and get us out of this. I'd love to see who.",
    ],
    pragmatic: [
      "{streak} in a row is not ideal. We make adjustments and put it behind us. That's the job.",
      "We haven't played well. It's not the end of the world either.",
      "Every team goes through one of these. We'd like ours to be over.",
      "There are two or three things we have to do better. We're working on them.",
      "{streak} losses is bad. It isn't the season.",
      "Every season has a stretch you'd rather forget. This is ours, and I'd like it to stop at {streak}.",
      "No, I'm not going to blow up the lines because of {streak} games.",
      "{streak} losses is {streak} losses. The next game counts the same as the last one, so we get ready for it.",
    ],
  },

  /* ═══════════ milestone ═══════════ */
  milestone: {
    fiery: [
      "{player} has earned every bit of this. Hard-nosed, never quits, plays the right way. Proud of him.",
      "Milestones like this don't happen by accident. {player} puts in the work that nobody sees.",
      "Good for {player}. He works hard, and he hates talking about this stuff.",
      "I've coached some great players. {player} is right up there in terms of compete and professionalism.",
      "That number means {player} has been doing it the right way for a long time. Couldn't be happier for him.",
    ],
    calm: [
      "I'm happy for {player}. He's earned it.",
      "You want to see good people get nights like this. {player} is one.",
      "I'm pleased for {player}. That's a lot of years of doing it right.",
      "Well earned. {player} has contributed in many ways this season and this moment reflects that.",
      "{player} comes to the rink the same way every day. That's how you get there.",
    ],
    analytical: [
      "{player} does a lot of things you don't see on the scoresheet. It's nice he gets a night for the things you do.",
      "You can put {player} out there and not think about it. That's worth a lot to a coach.",
      "I looked up how many of those {player} got with us. I'd sign for the same again.",
      "You don't get to a number like that by having one good year. {player} has had a lot of them.",
      "It's a big number. You have to be good for a long time, and {player} has been.",
    ],
    motivator: [
      "The guys love {player}. You saw the bench.",
      "I told the group today: this is what happens when you dedicate yourself the way {player} has.",
      "I got a bit emotional watching that. {player} has worked for it.",
      "When a teammate achieves something like this, it lifts everyone. {player} makes us all better.",
      "I couldn't be prouder of {player}. The whole organisation is celebrating with him tonight.",
    ],
    pragmatic: [
      "Well earned by {player}. Now let's win the next one.",
      "Good for {player}. He'll move on and keep working — that's who he is.",
      "A nice milestone. We acknowledge it, but the schedule doesn't slow down. {player} knows that.",
      "Good for {player}. He'll be at practice tomorrow like everybody else.",
      "Pleased for {player}. These moments are important. Now we focus on the next game.",
    ],
  },

  /* ═══════════ signing ═══════════ */
  signing: {
    fiery: [
      "I wanted {player} here and I said so. I'm glad we got it done.",
      "I asked for {player}. He knows I'm going to push him.",
      "{player} is in. Now he has to win his spot like everybody else.",
      "I've coached against {player}. I'd rather have him on my bench.",
      "Good. {player} is signed, so let's get to work.",
    ],
    calm: [
      "{player} will help us. He knows what he's coming into.",
      "I talked to {player} this morning. He sounded happy, and so was I.",
      "We're glad to have {player}. I'll find the right spot for him.",
      "I like {player}. We'll give him some time to learn how we play.",
      "It's a sensible signing. {player} knows his job.",
    ],
    analytical: [
      "We watched a lot of {player} before we did this. I like what I saw.",
      "I've got a job in mind for {player}. I'll tell him before I tell you.",
      "We had a hole and {player} fits it. That's how you should sign people.",
      "I gave them three names I'd be happy with. {player} was one of them.",
      "I asked for video on {player} and watched it twice. I said yes both times.",
    ],
    motivator: [
      "The guys are going to like {player}. He'll fit in fast.",
      "I told {player} he'll love it here. Now I have to make that true.",
      "{player} picked us. I don't forget that kind of thing.",
      "Everybody I called said the same thing about {player}: good guy to have around.",
      "I'm excited about {player}, and I think he's excited too.",
    ],
    pragmatic: [
      "We needed somebody and we got {player}. That's a good day.",
      "{player} gives me one more option when I write the lineup.",
      "It's a signing. {player} still has to play well when the puck drops.",
      "We had a job open and {player} can do it.",
      "Ask me about {player} in twenty games. Today I'm happy.",
    ],
  },

  /* ═══════════ tradeAdd ═══════════ */
  tradeAdd: {
    fiery: [
      "I've wanted {player} for a while. He can start tonight if he's got his gear.",
      "We didn't trade for {player} so he could watch. He's going to play.",
      "I told the room this morning: we got {player} because we want to win.",
      "{player} never let us have an easy night when he was on the other side. I'm glad that's over.",
      "You make a trade, somebody loses a job. The guys know that. {player} is here to take one.",
    ],
    calm: [
      "We're happy to have {player}. I'll let him settle in before I ask for too much.",
      "{player} is a good player and a good addition. We'll find the right place for him.",
      "We've liked {player} for some time. It took a while to get here.",
      "It's a hard day for a player, being traded. I told {player} to take a breath and come to the rink.",
      "{player} will fit in. The guys will look after him.",
    ],
    analytical: [
      "I've watched a lot of {player} this week. I know where I want to use him.",
      "{player} can do a job for us that we didn't have anybody for.",
      "I told them what we were missing and they came back with {player}. I can't complain.",
      "It'll take {player} a few games to learn how we play. I'll be patient with that.",
      "I know what we gave up. I still like it with {player} on our side.",
    ],
    motivator: [
      "The guys were happy when they heard about {player}. You could hear it down the hall.",
      "I called {player} right away and told him we want him here.",
      "When the club goes out and gets a player like {player}, the room notices.",
      "{player} walked in and half the room already knew him. That helps.",
      "It's never fun to lose a friend in a trade. But they'll like {player}.",
    ],
    pragmatic: [
      "We had a problem and {player} is how we fixed it.",
      "We gave something up and we got {player}. That's how trades work.",
      "{player} practises tomorrow. We'll go from there.",
      "I had a hole in the lineup and now I've got {player}.",
      "He's a good player. I'll know more about {player} when I've had him for two weeks.",
    ],
  },

  /* ═══════════ slumpingStar ═══════════ */
  slumpingStar: {
    fiery: [
      "I've talked to {player}. He knows what I want. Now he has to go and do it.",
      "{player} is too good to go {streak} games like this. I've told him so.",
      "I'm on {player} pretty hard right now. He can take it.",
      "Everybody sees it, and {player} sees it too. We need him going again.",
      "I told {player} to stop waiting for the perfect chance and shoot the puck.",
    ],
    calm: [
      "{player} has scored his whole life. He'll score again.",
      "It happens to all of them. {streak} games feels long to him, I know that.",
      "I'm not worried. {player} looks fine at practice, and it'll come.",
      "We've had a quiet talk. Nobody is harder on {player} than he is.",
      "{player} is handling it well. It's not easy when everybody asks.",
    ],
    analytical: [
      "{player} needs one to go in off his pants. I'd rather he kept shooting than started thinking.",
      "{streak} games is long enough to notice and too short to change what I think of {player}.",
      "We went through his shifts, {player} and I. He knows which ones he'd like back.",
      "I'm not taking the puck off {player} because of {streak} games. He gets the next one the same as the last one.",
      "You want a number from me on {player}? {streak}. He knows it too. Next question.",
    ],
    motivator: [
      "We're all behind {player}. When he gets one, the whole bench is going to go nuts.",
      "I told {player} it doesn't last. It never does.",
      "The guys are looking after {player}. That's what a good room does.",
      "Nobody here has stopped believing in {player}. I haven't either.",
      "{player} still comes to work with a smile. He'll get one soon.",
    ],
    pragmatic: [
      "He's in a slump. {player} will come out of it, and I'll keep playing him until he does.",
      "It's {streak} games. It's a long season for {player} and for me.",
      "If I sat every good player who went {streak} games without one, I'd have nobody left to dress.",
      "{player} helps us in other ways too. He'd still like a goal.",
      "I could move {player} down a line. I don't think that fixes it.",
    ],
  },
}
