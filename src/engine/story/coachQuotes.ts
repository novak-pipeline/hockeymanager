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
import { REGULAR_SEASON_TALK } from '@engine/story/prose'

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
  const skip = facts.playoff ? (i: number): boolean => REGULAR_SEASON_TALK.test(pool[i]!) : undefined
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
  const skip = facts.playoff ? (i: number): boolean => REGULAR_SEASON_TALK.test(pool[i]!) : undefined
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
      `{opp} routed: "We were ruthless" — Coach after {diff}-goal win`,
      `Statement made against {opp} — Coach postgame`,
      `"That's the standard" — Coach after {diff}-goal rout`,
      `Coach wants more after {score} win over {opp}`,
      `"Don't let up" — Coach after beating {opp} {score}`,
      `Coach on the {score} win: "That's who we are"`,
      `"Every shift, every line" — Coach after {opp}`,
      `Coach after the {opp} rout: "Keep that edge"`,
      `"That's how you finish" — Coach after {score} over {opp}`,
      `Coach on the {diff}-goal win: "Nobody got comfortable"`,
      `{score} over {opp}, and Coach still has notes`,
      `"Tonight we set the tone" — Coach after {opp}`,
      `Coach after routing {opp}: "Now do it again"`,
    ],
    calm: [
      `"A pleasing performance" — Coach on the {opp} win`,
      `Composed and clinical — Coach postgame`,
      `"The plan, executed" — Coach after beating {opp}`,
      `Coach pleased with structure in {score} win`,
      `"We stayed patient" — Coach on {opp}`,
      `Coach keeps it measured after {diff}-goal win`,
      `"Details done properly" — Coach after {score} win`,
      `Coach credits depth in win over {opp}`,
      `Coach on the {score} result: "We stayed with it"`,
      `"Sixty minutes of our game" — Coach after {opp}`,
      `Coach credits the details in {diff}-goal win`,
      `"Nothing fancy" — Coach after {score} over {opp}`,
      `Coach calm after beating {opp} by {diff}`,
    ],
    analytical: [
      `"The underlying numbers were excellent" — Coach postgame`,
      `Process meets result: Coach on the {diff}-goal win`,
      `"All four lines generated" — Coach postgame`,
      `Coach points to 5v5 play in {score} win`,
      `"We won the neutral zone" — Coach on {opp}`,
      `Coach on the {opp} win: "Look at the shot map"`,
      `Coach breaks down the {score} win`,
      `"The small battles decided it" — Coach after {opp}`,
      `Coach: {score} over {opp} "matched the chances"`,
      `"We won the middle of the ice" — Coach after {opp}`,
      `Coach breaks down the {diff}-goal win`,
      `"The numbers backed it up" — Coach on {score}`,
      `Coach on {opp}: "Our exits were clean"`,
    ],
    motivator: [
      `"Proud of the group" — Coach postgame`,
      `"That's what belief looks like" — Coach after the {opp} win`,
      `"Everyone gave me something" — Coach postgame`,
      `Coach lauds the bench after {score} win`,
      `"Enjoy it tonight" — Coach after beating {opp}`,
      `Coach on {diff}-goal win: "That's a team"`,
      `"Bottle this feeling" — Coach after {opp}`,
      `Coach salutes the effort in {score} rout`,
      `"That room believed" — Coach after {score} over {opp}`,
      `Coach proud after {diff}-goal win`,
      `"Everybody contributed" — Coach on the {opp} win`,
      `Coach: "That's the team I see in practice"`,
      `"Enjoy it tonight" — Coach after routing {opp}`,
    ],
    pragmatic: [
      `"Two points is all that matters" — Coach postgame`,
      `Good night, next game — Coach after {opp}`,
      `"We can't lose our humility" — Coach postgame`,
      `Coach shrugs off the margin: "Two points"`,
      `"File it and forget the score" — Coach after {opp}`,
      `Coach unmoved by {score} win`,
      `"On to recovery" — Coach after beating {opp}`,
      `Coach on the rout: "{opp} will be different next time"`,
      `"Two points, same as any other" — Coach after {opp}`,
      `Coach shrugs off {score} rout of {opp}`,
      `"Nice night, next game" — Coach postgame`,
      `Coach after {diff}-goal win: "We'll take it"`,
      `"Don't read too much into it" — Coach on {score}`,
    ],
  },
  postBadLoss: {
    fiery: [
      `"Not acceptable" — Coach after {diff}-goal loss`,
      `Hard truths in the room — Coach after {opp} defeat`,
      `"It ends now" — Coach fumes postgame`,
      `Coach on {score} loss to {opp}: "Embarrassing"`,
      `Furious coach after {opp} rout`,
      `"Some guys need a mirror" — Coach after {score} loss`,
      `Coach doesn't hide it: "We were outworked"`,
      `"You wear that until you fix it" — Coach on {opp}`,
      `"Unacceptable" — Coach after {score} loss to {opp}`,
      `Coach fumes after {diff}-goal defeat`,
      `"Embarrassing" — Coach on the {opp} loss`,
      `Coach after {score}: "Somebody has to answer for that"`,
      `Coach unloads after {opp} rout`,
    ],
    calm: [
      `"We'll fix it" — Coach postgame`,
      `A difficult night, clear heads — Coach on the {opp} loss`,
      `"We didn't match their level" — Coach's honest read`,
      `Coach stays level after {score} loss to {opp}`,
      `"No panic" — Coach after {diff}-goal defeat`,
      `Coach on {opp}: "We'll respond next time"`,
      `Coach declines to point fingers after {score} loss`,
      `"The players know" — Coach after {opp}`,
      `Coach on {score}: "We weren't ourselves"`,
      `"Reset and go again" — Coach after {opp}`,
      `Coach calm after {diff}-goal loss`,
      `"A night to learn from" — Coach on {score}`,
      `Coach after {opp}: "We'll be better"`,
    ],
    analytical: [
      `"Structural issues to address" — Coach postgame`,
      `"The tape will not be kind" — Coach after {opp}`,
      `Breakdowns cost us — Coach postgame`,
      `Coach traces {score} loss to second-period coverage`,
      `"They got the middle, we got the perimeter" — Coach`,
      `Coach on {opp} loss: "One fixable number"`,
      `Coach blames transition defence for {score} defeat`,
      `"Shot quality against was too high" — Coach after {opp}`,
      `Coach: "{opp} won the slot all night"`,
      `"Too many chances against" — Coach after {score}`,
      `Coach maps the {diff}-goal loss to the neutral zone`,
      `"Our gap control wasn't there" — Coach on {opp}`,
      `Coach: the {score} loss "started with puck management"`,
    ],
    motivator: [
      `"We'll respond" — Coach postgame`,
      `"Pain is a teacher" — Coach after the {opp} loss`,
      `"This group will answer" — Coach postgame`,
      `Coach backs his players after {score} loss`,
      `"Watch what we do with it" — Coach after {opp}`,
      `Coach takes the blame for {diff}-goal defeat`,
      `"I didn't see quit" — Coach after {score} loss`,
      `Coach: one bad night doesn't define this team`,
      `"Heads up" — Coach after {score} loss to {opp}`,
      `Coach stands by his group after {diff}-goal loss`,
      `"This won't define us" — Coach on the {opp} loss`,
      `Coach after {score}: "We'll come back from this"`,
      `"I believe in that room" — Coach after {opp}`,
    ],
    pragmatic: [
      `"We assess and move on" — Coach postgame`,
      `Beaten tonight, back tomorrow — Coach`,
      `"No catastrophe, just corrections" — Coach postgame`,
      `Coach on {score} loss: "We were second best"`,
      `"It happens" — Coach after {opp} rout`,
      `Coach keeps {score} loss in perspective`,
      `"Video at ten, practice at eleven" — Coach after {opp}`,
      `Coach: "Don't let one become three"`,
      `"Flush it" — Coach after {score} loss to {opp}`,
      `Coach: {diff}-goal loss "one of eighty-two"`,
      `"Bad night, that's all" — Coach on {opp}`,
      `Coach after {score}: "Next one"`,
      `"It happens over a season" — Coach after {opp}`,
    ],
  },
  postWin: [
    `"We did the job" — Coach on the {opp} win`,
    `Two points banked — Coach postgame`,
    `Coach's read on the {score} win over {opp}`,
    `"Good teams win these" — Coach postgame`,
    `Coach on beating {opp}: "We earned it"`,
    `Coach after {score} win: "Quiet things win games"`,
    `"We refused to play their game" — Coach on {opp}`,
    `Coach likes the push in {score} win`,
  ],
  postLoss: [
    `"It got away from us" — Coach on the {opp} loss`,
    `Coach's read on the {score} defeat`,
    `A night to correct — Coach after {opp}`,
    `"Fine margins" — Coach postgame`,
    `Coach on {score} loss to {opp}: "Correctable"`,
    `"Not enough for sixty minutes" — Coach after {opp}`,
    `Coach after {opp}: "Credit to them"`,
    `"We had our chances" — Coach on {score} loss`,
  ],
  winStreak: [
    `{streak}-game win streak — Coach speaks`,
    `Streak hits {streak}: "Nobody here is satisfied" — Coach`,
    `{streak} straight — Coach credits the process`,
    `Rolling: Coach on the {streak}-game heater`,
    `Coach on {streak} in a row: "Next game is the only one that counts"`,
    `"Don't admire it" — Coach as streak reaches {streak}`,
    `{streak} wins running, and Coach wants more`,
    `Coach downplays the {streak}-game run`,
    `"Streaks die from admiring themselves" — Coach at {streak}`,
  ],
  losingStreak: [
    `{streak} in a row — Coach addresses the slump`,
    `Coach faces the slide head-on`,
    `{streak} straight losses: "The answers are on the tape" — Coach`,
    `A team searching: Coach on the skid`,
    `Coach on {streak}-game skid: "We refine, we don't reinvent"`,
    `"Changes are coming" — Coach after {streak} straight losses`,
    `Losing streak reaches {streak}; Coach stays the course`,
    `Coach after loss No. {streak}: "Not a crisis of talent"`,
    `"Better now than April" — Coach on the slide`,
  ],
  slumpingStar: [
    `{player} slump ({streak} games) — Coach speaks`,
    `Coach backs {player} through the drought`,
    `{streak} games without: Coach on {player}'s dry spell`,
    `Coach on {player}: "It will come"`,
    `"I've spoken to {player}" — Coach on the drought`,
    `Coach not worried about {player}, {streak} games in`,
    `Asked about {player}, Coach defends his minutes`,
    `Coach: {player} is "too good" for this stretch to last`,
  ],
  milestone: [
    `Coach on {player}'s milestone night`,
    `"{player} earned every bit of it" — Coach`,
    `A number worth stopping for: Coach salutes {player}`,
    `Coach on {player}: "Doing it the right way for a long time"`,
    `"Proud of him" — Coach on {player}'s milestone`,
    `Coach reflects on {player}'s career mark`,
    `"The work nobody sees" — Coach on {player}`,
    `Coach toasts {player}'s milestone`,
  ],
  signing: [
    `Coach welcomes {player}`,
    `"Exactly what we asked for" — Coach on the {player} signing`,
    `New face, clear role: Coach on adding {player}`,
    `Coach on {player}: "He fits how we play"`,
    `"I pushed for him" — Coach on {player}`,
    `Coach explains where {player} slots in`,
    `Coach likes the {player} addition`,
    `"He knows his role" — Coach on {player}`,
  ],
  tradeAdd: [
    `Coach on the {player} acquisition`,
    `"He makes us harder to play against" — Coach on {player}`,
    `The bench boss got his wish: Coach on landing {player}`,
    `Coach on {player}: "Makes us better immediately"`,
    `"A problem solved" — Coach on the {player} trade`,
    `Coach already has plans for {player}`,
    `Coach welcomes {player} after the trade`,
    `"We gave fair value" — Coach on {player}`,
  ],
}

/* ─────────────────────────── template filler ─────────────────────────── */

/**
 * Simple template substitution. Tokens: {opp}, {score}, {player},
 * {streak}, {diff}, {rating} (a generic superlative adjective from seed).
 */
function fillTemplate(template: string, facts: CoachQuoteFacts): string {
  const opp = facts.opponentAbbr ?? 'them'
  const score = facts.score ?? 'the final'
  const player = facts.playerName ?? 'the player'
  const streak = facts.streakCount !== undefined ? Math.abs(facts.streakCount) : 0
  const diff = facts.goalDiff !== undefined ? Math.abs(facts.goalDiff) : 0

  return template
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
      "That's what we're capable of when we play with some fire. Every shift, every line — I don't want them to ever let up like that.",
      "We wanted a statement tonight and we got one. That's the standard. That's what I expect from this group every single night.",
      "{diff} goals — and it could've been more. We were ruthless. I want that edge to stay with us.",
      "We owed {opp} nothing and gave them nothing. That's the mentality we need to carry into every rink in this league.",
      "Nobody outworks us when we're locked in like that. I don't care who we play next — bring them on.",
      "You saw the first shift — we hit everything that moved and the game bent to us from there. That's not luck. That's intent.",
      "I've been asking for sixty minutes of teeth. Tonight I got sixty-two, because the boys didn't stop when it was decided. Love it.",
      "{opp} wanted a track meet and we made it an alley. You pick the fight you can win. We picked right.",
      "We kept coming at {opp} for sixty minutes. That's the only way I want us to play.",
      "{score}. Good. I still want the last five minutes cleaner.",
      "Nobody took a shift off tonight. That's what a {diff}-goal win looks like.",
      "We set the tone early and never gave it back.",
    ],
    calm: [
      "A pleasing performance. We executed the game plan with real discipline and the results followed.",
      "We stayed composed through all three periods. That's a good sign for where this group is heading.",
      "I was pleased with the structure today. Both ends of the ice were organized and we made it difficult for {opp}.",
      "The {score} result was fair. We controlled large stretches, and when we needed to tighten up we did.",
      "Good hockey tonight. Everyone contributed. We'll review the tape and look to replicate the good things.",
      "I liked our patience most of all. We didn't force anything, and when {opp} cracked we were positioned to take everything they gave us.",
      "Wins like this are quiet wins — no drama, no heroics, just details done properly for sixty minutes. Those travel well.",
      "We asked the fourth line to set a tone and they did. When your depth leads, nights like this follow.",
      "A complete game. We'll enjoy it tonight and get back to work tomorrow.",
      "{score} against {opp}. We stayed patient and the goals came.",
      "We did the simple things well for a long time. That adds up.",
      "Pleased, not surprised. That's how we practice.",
    ],
    analytical: [
      "Our shot attempts at 5v5 were significantly above our season average — that's the underlying number I care about most.",
      "We generated from all four lines, which is what you need to sustain pressure in a game like this.",
      "The penalty kill was excellent — holding {opp} to zero on the power play was a decisive factor.",
      "Our zone exits were clean and our transition game created most of the danger. That's process producing results.",
      "I'll point to our neutral-zone play. We won a high percentage of those battles and it showed in our zone time.",
      "Look at the shot map: everything from the slot, almost nothing conceded from the middle. When the game is played in the right places, the score takes care of itself.",
      "We denied {opp}'s controlled entries all night and forced them to dump. Take away the blue line and you take away their offense — that was the whole plan.",
      "Faceoffs, forecheck retrievals, second touches — we won the small-number battles, and the big number followed. That's how this works.",
      "We controlled the shot share and finished our chances. That's a {diff}-goal win.",
      "Our neutral-zone play forced turnovers all night against {opp}.",
      "The chance quality was lopsided. The score reflects it.",
      "We won the matchups we planned for. Credit to the staff and the players.",
    ],
    motivator: [
      "I couldn't be prouder of how this group showed up tonight. That's what belief in each other looks like.",
      "Every line gave me something tonight. That's a team. That's what we're building here.",
      "When we play together and trust the system, we're a hard team to beat. Nights like this prove it.",
      "This group refused to let off the gas. That's character. That's heart. Carry it with you.",
      "Winning like that builds confidence. I want the guys to enjoy it tonight, because we've earned it.",
      "The bench was the best part. Every goal, twenty guys on their feet for each other. You can't coach that in — but you can build a room where it grows.",
      "Somebody asked me if this was a statement. It's better than a statement — it's evidence. This group is becoming what it believes it is.",
      "Nights like tonight are why you play. I told them: remember this feeling, bottle it, and bring it to the next building.",
      "That's a group that plays for each other. You could feel it from the first shift.",
      "Everybody chipped in tonight. That's what makes me proud.",
      "Nights like this are built in practice. The guys earned it.",
      "{score}. Let them enjoy it. They worked for it.",
    ],
    pragmatic: [
      "We got the two points, which is all that matters. We'll move on and prepare for the next one.",
      "One game. We'll take it and focus on recovering well.",
      "{opp} had some dangerous sequences. We need to stay sharp — there are no easy nights in this league.",
      "The scoreboard looked good. The tape will tell me more. We can't lose our humility.",
      "Good result. The schedule doesn't give you time to dwell — we're back at it shortly.",
      "Big margin, sure. I promise you {opp} will be a different animal next time — file the win and forget the score.",
      "We executed, they didn't, and the league table gives the same two points either way. On to recovery.",
      "I'd rather win ugly than lose pretty, and tonight we happened to do both halves of the winning part. Moving on.",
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
      "I won't sugarcoat it. We were outworked, outcompeted, and out-everything. I'm furious and I should be.",
      "Some guys out there tonight need to look themselves in the mirror. Hard truths. That's my job to say it.",
      "We gave {opp} the game. Mistakes that had no business happening at this level. It ends now.",
      "Don't ask me about systems. Systems didn't lose that game — battles did. We lost the wall, we lost the net-front, we lost the fifty-fifties. All of it.",
      "The first ten minutes told you everything. They were ready and we were still stretching. That's on the room, and I let the room hear it.",
      "I don't do moral victories and I don't do 'we'll flush it.' You don't flush {diff} goals. You wear it until you fix it.",
      "{score}. I don't have a lot to say that I haven't said in the room.",
      "We got pushed around tonight and nobody pushed back. That's the part that bothers me.",
      "{opp} wanted it more from the drop of the puck. That can't happen.",
      "Every one of us has to look at that game, me included.",
    ],
    calm: [
      "A difficult night. We didn't execute the way we prepared to, but I'm not going to panic. We'll fix it.",
      "There are elements to address on both ends of the ice. We'll handle it with clear heads in the film session.",
      "We respect {opp} — they played well. We didn't match their level. That's an honest assessment.",
      "Not our best work. These nights happen. The key is how we respond in the next one.",
      "We'll regroup, watch the tape without emotion, and put together a better performance next time.",
      "I'm going to resist the urge to say much tonight. The players know. Sometimes the quietest room is the one that learned the most.",
      "There's a version of this press conference where I throw people under the bus. You won't get it. We win as a group and we lose as one.",
      "The margin flatters {opp} a little — but only a little. We earned most of what happened to us tonight.",
      "It got away from us. We'll go through it tomorrow and move on.",
      "{opp} were better tonight by a lot. We'll be better next time.",
      "Not our night. One game, and we treat it like one game.",
      "We didn't manage the puck well and it cost us. It's correctable.",
    ],
    analytical: [
      "Our defensive-zone breakdowns in the second period cost us the game. That's clear on the tape.",
      "The underlying numbers weren't where they needed to be. We struggled to generate quality from the inside.",
      "Shot quality against was too high. Our coverage at the back post was inconsistent throughout.",
      "We turned the puck over in transition {diff} times more than our season average. Those margins matter.",
      "Structurally we were a step slow. I've already identified the areas to address before the next game.",
      "Strip out the empty-netter and the story is still the same: they generated from the middle, we generated from the perimeter. That gap IS the score.",
      "Our forecheck retrieval rate fell off a cliff in the second period, and every goal against traces back to it. One fixable number.",
      "I'm less worried than the scoreline suggests. The expected-goals gap was narrow. Narrow still loses, so we fix it anyway.",
      "We gave up too many chances from the slot. That's the first thing on the video.",
      "Our turnovers in the neutral zone fed their rush all night.",
      "The shot quality against was well above our normal. We know why.",
      "Special teams lost us that game. We'll work on both units.",
    ],
    motivator: [
      "I believe in this group. Tonight wasn't us at our best, but I've seen what this team is capable of.",
      "We're going to use this. Pain is a teacher. I want them hungry coming into the next practice.",
      "Nobody in that room should feel good about that result. Good. Use it. Channel it the right way.",
      "We've bounced back before and we will again. This group has the character — I've seen it.",
      "One game doesn't define us. How we respond defines us. I'll be watching closely.",
      "I looked around that room after the horn and I didn't see quit — I saw anger. Good. Anger is fuel if you point it the right way.",
      "Every team I've ever loved got embarrassed once on the way to becoming itself. Tonight was our once. Watch what we do with it.",
      "I'll take the blame for this one publicly, and privately the room knows the standard. That's the deal between us — and it works.",
      "I told them: one night doesn't change who we are.",
      "Nobody in that room quit. The result was ugly, the effort wasn't.",
      "We'll find out about this group in the next game. I'm not worried.",
      "Tough one to swallow. We'll come back from it together.",
    ],
    pragmatic: [
      "We got beat tonight. {opp} was the better team. We regroup and move on.",
      "The margin is what it is. These games happen over a long season. We stay the course.",
      "Not much to say other than we need to be better. We will be.",
      "I'm not in the business of over-reacting. We'll look at the tape and correct the mistakes.",
      "We lost. We assess it, fix what we can, and get back to work. That's the job.",
      "Eighty-two of these. You're going to take a few beatings. The teams that go anywhere are the ones that keep the beatings boring — correct, don't combust.",
      "{opp} played a good game and we played a bad one. It happens roughly ten times a season to everyone. The trick is not letting one become three.",
      "No speeches tonight. Video at ten tomorrow, practice at eleven, and the schedule gives us a chance to fix the taste in our mouths within the week.",
      "{score}. You lose a few like that over a season. We'll move on.",
      "Bad night. We'll look at it, fix what we can, and get ready.",
      "It's one loss. The standings don't care how big it was.",
      "{opp} played well and we didn't. Not much more to it.",
    ],
  },

  /* ═══════════ postWin (any ordinary win — the nightly receipt) ═══════════ */
  postWin: {
    fiery: [
      "We earned that one the hard way. Every inch of it. That's the kind of win that builds a team's spine.",
      "I liked our push when it mattered. When the game asked a question tonight, we answered with our fists up.",
      "{opp} came to play and we still took it. Good. I want wins where the other guys leave sore.",
      "That third period is who we are. Keep the boot on the throat and the scoreboard takes care of itself.",
      "Two points, and we took them — nobody handed us anything tonight. That's how I want every night to feel.",
      "We won the battles that decide hockey games. The wall, the net-front, the slot. Everything else is decoration.",
      "I saw guys finishing checks in the last four minutes of a game we already had. That tells me more than the score does.",
      "Did we play a perfect game? No. Did we out-want them? Yes. I'll take that trade every night of the week.",
      "{opp} tried to slow it down and drag us into their game. We refused. You have to refuse, or you become them.",
      "Somebody's got to set the temperature in a building and tonight it was us. Keep doing that and this becomes a hard place to visit.",
      "Two points against {opp}. I'll take them, and I'll still have a list for the morning skate.",
      "We were harder to play against than they were. That's the standard, and it doesn't drop because we won.",
      "Nobody in that room is satisfied with one win. Good. Neither am I.",
      "That's the effort I want every night. Not most nights. Every night.",
      "We made {opp} chase it all night. I want that to be what people say about playing us.",
      "{score}. Fine. I'd have liked the last ten minutes to look like the first fifty.",
      "Good win. Don't read the clippings, we've got another one coming.",
    ],
    calm: [
      "A professional night's work. We managed the game well and closed it out properly.",
      "Pleased with the composure. {opp} pushed and we didn't blink — that's a sign of maturity.",
      "The details held up: line changes, coverage, puck management. Quiet things win games like that one.",
      "We took what the game gave us tonight. Not every win is pretty; this one was earned sensibly.",
      "A solid sixty minutes. We'll bank the points, review the shifts we didn't like, and move along.",
      "I thought we deserved it on balance. The stretches we controlled were the stretches that decided it.",
      "There was a stretch in the second where we could have opened it up and chose to be patient instead. That's growth.",
      "We defended a lead without retreating into our own end. That's a harder skill than it sounds, and we did it well.",
      "Nothing in that game surprised me — which is exactly what you want. Prepared teams get boring results like this one.",
      "The bench was calm the whole way. When the group doesn't panic, the game usually comes to you.",
      "Two points against {opp}. We'll take them and keep our heads down.",
      "We stuck to the plan and the plan held. Nothing more complicated than that.",
      "Good night for the group. Short video tomorrow, then we turn the page.",
      "We didn't need anything special tonight. We needed everyone doing their job, and we got it.",
      "{score} against {opp}. We stuck to the plan when it would have been easy not to.",
      "A steady sixty minutes. Not flashy, and it didn't need to be.",
      "We did the simple things for long enough. That usually wins, and tonight it did.",
    ],
    analytical: [
      "We tilted the ice when it mattered — our zone time in the deciding stretch was excellent.",
      "The chances ledger favored us tonight, and for once the scoreboard agreed with it.",
      "Structurally sound. We forced {opp} to the outside all night and the danger against stayed low.",
      "Winning the special-teams minutes decided this one — look at where the momentum shifted.",
      "Our forecheck created the turnovers, the turnovers created the goals. Clean cause and effect tonight.",
      "The score flatters nobody — it was a one-battle game and we won that battle more often.",
      "We conceded almost nothing from the inside. Hold that number down and you win a lot of hockey games.",
      "Our entries were controlled instead of dumped, and you can see it in how long we held the puck in their end.",
      "Faceoff percentage was the quiet story. Starting with the puck changes every read that follows.",
      "Two of our goals came off recoveries below the dots — that's the pattern we've been drilling. It's showing up now.",
      "A {score} night. The tape will tell us how much of it was process and how much was bounces.",
      "We won the minutes we prepared for. The rest we'll grade in the morning.",
      "Wins can hide problems, so we'll grade this one as hard as a loss.",
      "We'll look at the shot maps tomorrow, but the result matched how the game felt from the bench.",
      "We controlled the middle of the ice, and the {score} reflects that.",
      "Our zone exits were clean tonight. Most of what went right started there.",
      "We won the shot quality battle against {opp}. That's the part that repeats.",
    ],
    motivator: [
      "Proud of the group tonight. Someone different steps up every night — that's becoming our identity.",
      "Wins like this are the bricks. Not the highlight-reel nights — these. The team that shows up and does it.",
      "The bench was alive all night. When they pull for each other like that, we're hard to beat.",
      "We talked before the game about trusting each other in the hard minutes. You saw the answer out there.",
      "That room believes right now, and belief compounds. Enjoy tonight, then bring it to the next one.",
      "Every guy on that sheet gave us something. You win in this league twenty men at a time.",
      "The fourth line set the tone and the top guys followed them. That's the order I want it in.",
      "I watched our young guys handle a tight third period without flinching. That's the part I'll remember.",
      "We've asked a lot of this group lately and they keep answering. At some point you stop being surprised and start expecting it.",
      "The best sound in hockey is twenty guys on the bench standing up at once. Heard it twice tonight.",
      "I told them before the game to play for the guy beside them. They listened.",
      "Enjoy it on the bus. Tomorrow we go back to work.",
      "Two points against {opp} and a room full of guys who earned them. Good night to be a coach.",
      "Wins build belief, and belief is the best thing a group can carry into the next one.",
      "That room believed for sixty minutes. You could feel it on the bench.",
      "Big two points against {opp}. The guys earned a good night's sleep.",
      "That's a group playing for each other. I'm proud of that one.",
    ],
    pragmatic: [
      "We got the two points. That's the job. On to the next one.",
      "A win's a win. Some things to clean up, but I'd rather correct after a W than an L.",
      "Good result. The tape will show plenty to fix — winning just makes the meeting shorter.",
      "{opp} gave us trouble in stretches. We survived them, we scored our goals, we move on.",
      "The league table doesn't ask how. Two points, next game.",
      "We did enough, and some nights enough is exactly what's required. Recovery starts now.",
      "I'm not going to oversell a regular-season win in {opp}. We were competent. Competent gets points.",
      "You bank these in the fall so you're not begging for them in the spring. That's the whole philosophy.",
      "Nothing about tonight changes our plan. That's the point of having one.",
      "Two points and no injuries. By my standards that's an excellent evening.",
      "Two points. That's what we came for, that's what we leave with.",
      "It goes in the win column and the details go in the video room.",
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
      "Not enough. Not for sixty minutes. Pockets of good hockey don't beat anybody in this league.",
      "We lost the hard areas tonight and you don't deserve points when you lose the hard areas. Simple.",
      "I'm not interested in close. {opp} wanted it more in the moments that decide games. That's on all of us.",
      "The response better come Thursday. I've said my piece in the room — now I want to see it on the ice.",
      "One shift. One shift where we fall asleep and the game turns. That can't keep being our story.",
      "We got outmuscled in front of our own net and I refuse to call that bad luck. That's a choice, and it was the wrong one.",
      "I don't want to hear about effort. Effort is the price of admission. We needed execution and we didn't have it.",
      "They wanted the puck more than we did in the third. Say what you like about systems — that part is character.",
      "Nobody in that room should sleep well tonight. Including me.",
      "{score}. I don't need to watch the tape to know we didn't compete hard enough.",
      "We gave {opp} the game. I want it back next time we see them.",
      "Losses like that should bother you. If it doesn't bother somebody in that room, I want to know who.",
    ],
    calm: [
      "A tight game that went their way. We'll look at the two or three moments that tipped it.",
      "Not much between the teams tonight. The margins went to {opp}; our job is to earn them back next game.",
      "I saw plenty to like and a few things to fix. We'll be measured about it — no panic over one night.",
      "We didn't get the bounce, and we didn't quite force it either. That second part is what we control.",
      "Credit {opp}, they executed late. We'll take the lesson and keep building.",
      "These games come down to detail, and tonight the detail wasn't quite ours. It's correctable.",
      "I won't be making sweeping statements after one night. We'll watch it properly and decide properly.",
      "We had our chances and didn't take them. That's the game — you don't get to keep the ones you missed.",
      "Their goalie was good. Ours was fine. The difference was in the details around both nets.",
      "The group stayed with it, which matters. Now we need the result to follow the performance.",
      "{opp} were the better team tonight. We'll be better next time.",
      "It got away from us in stretches. We'll clean up those stretches.",
      "A {score} loss. There's work to do and we'll do it tomorrow.",
    ],
    analytical: [
      "The game was decided in a five-minute stretch — our coverage broke twice and that's the story.",
      "We generated enough to win; the finishing wasn't there. The process I can live with, the result no.",
      "Look at where their goals came from — the middle of our ice. That's the whole review right there.",
      "Our exits under pressure failed us tonight. Fix the first pass and most of what went wrong disappears.",
      "{opp} won the special-teams exchange and in a one-goal game that IS the game.",
      "The shot map says close; the goal map says they got the slot and we didn't. That gap is the work.",
      "We lost the neutral zone. Every goal against started with a clean entry we should have denied at the line.",
      "Our second-chance defending was poor — we won the first save and lost every rebound that mattered.",
      "Faceoffs in our own end were a problem all night, and it put us on our heels for entire shifts.",
      "I can defend the volume we generated. I can't defend where we generated it from.",
      "We gave up too much off the rush against {opp}. That's fixable.",
      "Our shot share was fine; finishing wasn't. One of those regresses, one we have to work on.",
      "Three or four bad reads cost us. We'll show them on video and move on.",
    ],
    motivator: [
      "I told the group: nights like this are information, not identity. We answer in the next one.",
      "Nobody hangs their head in that room. We were in it to the end and the effort was honest.",
      "One result doesn't shake what we're building. The response is where character shows — watch us.",
      "We fell short tonight, together. And together is exactly how we'll put it right.",
      "The margins were thin and they'll be thin again. Next time they fall our way — because we'll make them.",
      "I still like this group's fight. Keep the belief, sharpen the details, and this flips.",
      "I'd rather lose a game like that than win one where we learned nothing. Small comfort, but it's true.",
      "The young guys got a lesson tonight that no video session can give them. They'll be better for it.",
      "We're not far away. I'd be lying if I said otherwise, and this room knows when I'm lying.",
      "Heads up in there. The season's long and this group has more to say.",
      "Heads up. One loss to {opp} doesn't change who we are.",
      "We'll learn from it. That group will be back, I promise you that.",
      "The effort was there. The bounces weren't. Keep showing up like that and they come.",
    ],
    pragmatic: [
      "They got the points tonight. It happens. We correct and move on.",
      "A loss, not a crisis. There are eighty-two of these; the response matters more than the result.",
      "We'll take the tape, mark the mistakes, and fix them. That's the whole speech.",
      "{opp} did their job better than we did ours tonight. Tomorrow we get back to work.",
      "No dramatics. A couple of moments cost us; a couple of corrections get us back.",
      "The schedule gives us a quick chance to make this a footnote. Let's use it.",
      "You're going to lose thirty-odd games a year. The question is only whether you lose them in clusters.",
      "I've got no complaints about the officiating, the bounces, or the schedule. We were second best. Next.",
      "Video in the morning, practice after. Same as it would have been if we'd won.",
      "One point, no points — either way the standings are decided in March, not tonight.",
      "{score}. We'll flush it and get ready for the next one.",
      "It happens over a long season. We're not going to overreact.",
      "{opp} played well. We didn't play well enough. That's the whole story.",
    ],
  },

  /* ═══════════ winStreak ═══════════ */
  winStreak: {
    fiery: [
      "{streak} in a row. We're not stopping. I want more. This team is hungry and we're going to feed it.",
      "We've built some momentum and I don't want this group to let it slip. Stay aggressive. Stay relentless.",
      "Keep the foot on the gas. {streak} wins is a number. The next game is the only one that counts.",
      "The boys are playing with swagger right now and that's dangerous — in a good way. Keep feeding the wolf.",
      "We win because we compete harder. {streak} games of that. I'm not letting up on them.",
      "Everybody's asking when it ends. Wrong question. Ask the other twenty-nine teams how they plan to end it — because we sure won't.",
      "You know what I told them this morning? Great. Now win tonight. That's the whole speech. Streaks die from admiring themselves.",
      "I've seen hot runs turn soft when guys start protecting them. Not here. We play every night like we're the ones chasing.",
    ],
    calm: [
      "We're playing well. {streak} wins is a good stretch and the team deserves credit. We stay disciplined.",
      "Consistency has been the theme. We've stuck to our structure and it's paying off.",
      "A run like this builds habits. Good habits. We want to make this the expectation, not the exception.",
      "I'm pleased with the process. The results are following the work. That's how it should go.",
      "{streak} games now where we've executed the plan. The group is in a good place.",
      "The mark of this run isn't the wins — it's that the game plan has barely changed. We're not riding luck. We're repeating ourselves, deliberately.",
      "I keep the same message on night {streak} as on night one: play our structure, respect the opponent, let the table sort itself out.",
      "People use the word 'streak' like it's magic. It's not. It's rest, preparation, and players buying what we're selling. All renewable resources.",
    ],
    analytical: [
      "During this {streak}-game run our Corsi is among the best in the league. The underlying game is strong.",
      "We've held opponents below their expected goal output in each of those wins. Defensive structure is excellent.",
      "The power play has contributed in consecutive games — that's a big factor in the streak.",
      "Zone time has been exceptional. When we control the puck we win. Simple as that.",
      "Our defensive-zone coverage has been airtight. That consistency over {streak} games is encouraging.",
      "Here's the number I watch: high-danger chances against, down 30% across the run. The wins are the shadow — that number is the object.",
      "Sustainability is the only question worth asking about a streak, and our shooting percentage is NOT inflated. This is real.",
      "Every one of the {streak} wins had a different top line on the score sheet. Distributed offense doesn't slump all at once — that's the moat.",
    ],
    motivator: [
      "{streak} wins and I genuinely believe the best hockey is still ahead of us. This group is growing.",
      "What a run by these guys. Every night someone steps up. That's the sign of a real team.",
      "I told them before the season: if they trust each other, they'll surprise people. They're doing it.",
      "The energy in the building, the energy in the room — it's real. This team believes. Keep going.",
      "Each win adds a brick to the wall we're building. {streak} bricks and we're just getting started.",
      "You know what I love most? The guys on the bench celebrating harder than the guys on the ice. That's a team falling in love with itself, the healthy way.",
      "Somebody in that room said 'why not us?' about three weeks ago. Nobody laughed. {streak} wins later, nobody's laughing anywhere.",
      "Streaks are stories teams tell themselves. Ours is simple: nobody gets left behind, nobody skips the hard part. Chapter {streak} tonight.",
    ],
    pragmatic: [
      "We're winning games. That's the goal. We stay focused on the next one and don't overthink it.",
      "{streak} consecutive wins is a good number. We'll enjoy the standings position and keep working.",
      "The streak is a byproduct of preparation. We prepare the same way every game. That won't change.",
      "People want to talk about the streak. I just want to talk about the next game.",
      "Good stretch. Means nothing if we drop the next one. Full attention on preparation.",
      "Streaks buy you standings points and nothing else. We'll bank the points and skip the poetry.",
      "You know when I'll get excited about {streak} wins? When it's sixteen of them in May and June.",
      "The league doesn't hand out anything for a hot month. Ask me about this run again at the deadline — if it still matters, I'll have more to say.",
    ],
  },

  /* ═══════════ losingStreak ═══════════ */
  losingStreak: {
    fiery: [
      "{streak} losses. I'm not accepting that. Changes are coming — in mindset, in compete, in everything.",
      "I called them out today. Straight to their faces. This ends now. I guarantee it ends now.",
      "We need some guys to stand up in that room. Enough analysis. We need some fire and we need it tonight.",
      "This is a crisis of compete, not a crisis of talent. I will not let this group quit on itself.",
      "I've been coaching long enough to know when a team needs a wake-up call. They got one today.",
      "Practice today was not pleasant, and it was not supposed to be. Comfort is how you get to {streak} — discomfort is how you get out.",
      "Somebody leaked that the room is 'tense.' Good. It should be tense. Relaxed teams lose {streak} in a row and sleep fine. Not here.",
      "I don't need heroes tomorrow. I need twelve forwards who win their wall battles. Do the ugly thing first and the pretty thing comes back.",
    ],
    calm: [
      "{streak} losses is a difficult stretch, but I've been through these before. We address it methodically.",
      "We're not panicking. We identify the issues, we correct them in practice, and we execute better.",
      "The answers are on the tape. They always are. We focus on the controllables and we get back to work.",
      "This group has the capability to turn this around. I've seen it. We stay the course with adjustments.",
      "Adversity reveals character. I'm watching how this team responds and I'll have a better read on that.",
      "The worst thing I could do right now is rip up a system the players believe in because of {streak} bad results. We refine; we don't reinvent.",
      "I've shortened practice, not lengthened it. Tired teams in a skid press harder and think slower. Fresh legs make brave plays.",
      "There's a difference between losing and being lost. Watch our last two third periods — this team is not lost. The results will catch up.",
    ],
    analytical: [
      "Over this {streak}-game run our shot quality against has doubled. We need to close passing lanes faster.",
      "We're giving up too many grade-A chances from the slot. The system breakdown is specific and fixable.",
      "I've mapped out the sequence failures. Our transition defense has been the root cause. We address it today.",
      "The data is clear: we're getting outworked on puck battles in the defensive zone. That's a culture fix.",
      "Our 5v5 possession numbers have dropped sharply. We're spending too much time in our own end.",
      "Strip the emotion out and the skid is two problems: entry defense and second-save recovery. Two problems is a Tuesday, not a crisis.",
      "Our underlying numbers during the {streak} games are better than the results — which sounds like an excuse until you realize it tells us exactly what NOT to change.",
      "I showed the group ten clips this morning. Same structural error in seven of them. When the mistake is that repeatable, so is the fix.",
    ],
    motivator: [
      "{streak} losses doesn't change what I know about this group. We've got the people. We get back up.",
      "I've seen this team at its best and I know what it can do. Rough patch. We come out of it together.",
      "Every one of us in that room owns a piece of this. And every one of us will fix it together.",
      "I genuinely believe in these players. That's not a line — it's why I'm not throwing them under the bus.",
      "Winning streaks end. Losing streaks end. Our job is to end this one with the next game.",
      "I stood in front of them today and read out what people are saying about us. Then I said: 'They might be right about yesterday. They know nothing about tomorrow.'",
      "The easiest thing in sport is to splinter during a skid. This room refuses to. That, more than any tactic, is why I know we're coming out of it.",
      "Careers are made in stretches like this one. Somebody in that room is about to become a leader. I'm looking forward to finding out who.",
    ],
    pragmatic: [
      "{streak} in a row is not ideal. We make adjustments and put it behind us. That's the job.",
      "We haven't played well. I won't deny it. We also won't catastrophize. We fix it and move on.",
      "Every team goes through stretches like this. How you respond is what separates organizations.",
      "I've identified the tactical areas to address. We make those corrections and get back to winning hockey.",
      "We're still very much in the picture. {streak} losses isn't a death sentence. It's a challenge.",
      "Every season has a stretch you'd rather forget. Ours is now. Better November than April.",
      "No, I'm not going to blow up the lines because of {streak} results. Panic is a decision, and I'm declining to make it.",
      "The math is boring: play .500 hockey the rest of the way and we're in the conversation. Skids feel apocalyptic. They rarely are.",
    ],
  },

  /* ═══════════ milestone ═══════════ */
  milestone: {
    fiery: [
      "{player} has earned every bit of this. Hard-nosed, never quits, plays the right way. Proud of him.",
      "Milestones like this don't happen by accident. {player} puts in the work that nobody sees.",
      "{player} is one of the best in this league at what he does. This milestone just makes it official.",
      "I've coached some great players. {player} is right up there in terms of compete and professionalism.",
      "That number means {player} has been doing it the right way for a long time. Couldn't be happier for him.",
    ],
    calm: [
      "{player} is a fine player who has handled this season with real maturity. A well-deserved recognition.",
      "A milestone worth celebrating. {player} has been consistent and reliable throughout.",
      "I'm pleased for {player}. It reflects sustained quality over a long period.",
      "Well earned. {player} has contributed in many ways this season and this moment reflects that.",
      "{player} does things the right way. Milestones like this are a natural outcome of that approach.",
    ],
    analytical: [
      "{player} has been exceptional at the details — zone exits, positioning, board battles. The numbers reflect it.",
      "What stands out about {player}'s game is how little he gives away at the other end. That's elite awareness.",
      "When you look at {player}'s underlying numbers over this stretch, the milestone is no surprise.",
      "{player}'s possession metrics have been consistently strong. The points follow from that foundation.",
      "The data backs up what we see every night: {player} is one of the most productive players in the league.",
    ],
    motivator: [
      "{player} is an inspiration to everyone in that room. This milestone is for him and for the whole team.",
      "I told the group today: this is what happens when you dedicate yourself the way {player} has.",
      "Moments like this remind you why the game is beautiful. {player} has worked so hard for this.",
      "When a teammate achieves something like this, it lifts everyone. {player} makes us all better.",
      "I couldn't be prouder of {player}. The whole organisation is celebrating with him tonight.",
    ],
    pragmatic: [
      "Well earned by {player}. He's had a solid season and this is a fair reflection of that.",
      "Good for {player}. He'll move on and keep working — that's who he is.",
      "A nice milestone. We acknowledge it, but the schedule doesn't slow down. {player} knows that.",
      "{player} has been a quality contributor. The milestone is deserved and we move on from here.",
      "Pleased for {player}. These moments are important. Now we focus on the next game.",
    ],
  },

  /* ═══════════ signing ═══════════ */
  signing: {
    fiery: [
      "{player} is a warrior. We wanted him in this room and we got him. He's going to make us harder to beat.",
      "I pushed hard for {player}. He competes, he battles, he'll fit right in with how we play.",
      "Signing {player} sends a message. We're not satisfied with where we are. We're pushing for more.",
      "{player} has the mindset I want in this locker room. Physical, accountable, never takes a night off.",
      "We added a player who will make life miserable for the opposition. That's exactly what I asked for.",
    ],
    calm: [
      "{player} brings real experience and professionalism. He understands his role and he'll contribute.",
      "We're pleased to add {player} to the group. He brings qualities that complement what we already have.",
      "{player} fits our system well. He's a reliable player and we're looking forward to integrating him.",
      "A thoughtful addition. {player} gives us depth and options in a position where we needed it.",
      "We did our due diligence and {player} was the right fit. I'm confident he'll settle in quickly.",
    ],
    analytical: [
      "{player}'s underlying numbers translate well to our system. His possession and transition metrics are exactly what we needed.",
      "We identified {player} through our process. His defensive deployment numbers are elite and that was the priority.",
      "{player} excels in the areas our model flagged. Off-the-rush offense and defensive-zone coverage stand out.",
      "The analytics supported the decision. {player} brings measurable value in zone exit and entry percentages.",
      "We looked at {player} for some time. His shot suppression numbers are among the best at his position.",
    ],
    motivator: [
      "Having {player} in the room is going to energize this group. He's a proven winner and that matters.",
      "{player} believes in what we're building here. That's why he's here. That means everything.",
      "Adding {player} tells the locker room we're serious. Management backed us and the players see that.",
      "{player} is the kind of person who makes teams better just by being there. We're excited to have him.",
      "This is a statement that we're not standing still. {player} raises everyone's level around him.",
    ],
    pragmatic: [
      "{player} fills a specific need in our roster. We assessed the market and he was the best available fit.",
      "Solid addition. {player} knows his role and will deliver on it. That's what we needed.",
      "The signing makes sense from a depth perspective. {player} gives the coaching staff more options.",
      "We identified a need, we found the right player in {player}, we moved. Simple process.",
      "{player} adds a capable piece. We don't need him to be the saviour — just to do his job. He will.",
    ],
  },

  /* ═══════════ tradeAdd ═══════════ */
  tradeAdd: {
    fiery: [
      "{player} is coming here to compete and to win. We don't make moves like this to play it safe.",
      "I demanded a player who can go to the hard areas. Management delivered with {player}. Now we perform.",
      "When {player} is in the lineup every opponent knows about it. That changes how games are played.",
      "We acquired {player} because we want to win now. No apologies for that mindset. Let's go.",
      "This trade tells everyone in this room that the organization wants to win. {player} makes us better immediately.",
    ],
    calm: [
      "{player} adds valuable versatility. He's a measured, reliable professional and we're glad to have him.",
      "The addition of {player} improves our depth without disrupting what's already working.",
      "We've tracked {player} for some time. He fits the style we want to play and he knows how to win.",
      "A calculated move. {player} gives us quality at a position we identified as a need.",
      "We feel good about adding {player}. He'll integrate well and contribute in a number of ways.",
    ],
    analytical: [
      "{player}'s shot suppression numbers are excellent — that's what drove the decision from a coaching perspective.",
      "We acquired {player} specifically for his deployment flexibility. He can play multiple situations for us.",
      "The data on {player} was compelling. His zone exits under pressure and his defensive-zone structure are top-tier.",
      "{player} adds shot volume from the point — an area our models identified as an opportunity for improvement.",
      "We looked at {player}'s adjusted scoring rates in his previous role. The translation should be positive.",
    ],
    motivator: [
      "Adding {player} at this stage sends a signal: we believe in this room and we're going all in.",
      "{player} is a winner. Having that DNA in our locker room elevates everyone around him.",
      "The guys are energized. {player} is a high-character player who makes everything around him better.",
      "This is an exciting addition. {player} brings experience and winning habits. We're fired up.",
      "{player} wanted to come here. He chose this group. That says something and I hope the team feels that.",
    ],
    pragmatic: [
      "{player} addresses a gap in our roster. Straightforward move — we needed it and we made it.",
      "We gave up fair value and we got fair value. {player} makes us more competitive. That's the goal.",
      "Trades at this stage are about solving problems. {player} solves one for us. We move forward.",
      "He knows the role, he's played the role, and he'll do it here. Clear-eyed on what we're adding.",
      "A professional acquisition. {player} comes with the right experience and the right mindset for what we need.",
    ],
  },

  /* ═══════════ slumpingStar ═══════════ */
  slumpingStar: {
    fiery: [
      "I've spoken to {player} directly. He knows my expectations. That conversation is done and it's time to perform.",
      "{player} is too good to be going through a drought this long. I'm pushing him harder and he knows it.",
      "A player of {player}'s caliber shouldn't accept this stretch. I've told him that. The rest is on him.",
      "We all see it. {player} sees it. We need him back. The pushback stops and the production has to start.",
      "I've challenged {player} publicly — in the room first, now here. He has to answer on the ice.",
    ],
    calm: [
      "{player} is a proven player and I have complete confidence this will turn around. We're patient.",
      "Every elite player goes through stretches like this. We're managing {player}'s ice time carefully.",
      "I'm not concerned in the long run. {player} is working on it, I can see it in practice. It'll come.",
      "We've discussed it quietly. {player} is his own harshest critic and that's actually a good sign.",
      "Slumps are part of hockey. {player} understands that and he's handling it with professionalism.",
    ],
    analytical: [
      "{player}'s shot volume has stayed consistent — the goals will come. This is a variance issue, not a skill issue.",
      "The underlying numbers for {player} are still strong. Puck luck has been against him. We expect regression.",
      "We've looked at {player}'s chances during this stretch — the quality is there, the finishing isn't. Temporary.",
      "{player}'s ice time and usage aren't the issue. His zone-entry success rate is actually up. Trust the process.",
      "I track this closely. {player} is generating at his normal rate. The puck isn't going in right now. It will.",
    ],
    motivator: [
      "{player} is a cornerstone of this team and we're in this with him completely. He has our full support.",
      "I told {player}: slumps don't last but character does. This moment will make him stronger.",
      "Every player on this team knows {player} works harder than anybody. The belief in him has not wavered.",
      "We lift {player} up, not tear him down. That's this locker room. That's why he'll come out of it.",
      "{player} is too mentally tough to stay down for long. I've seen this before with elite players. Watch this space.",
    ],
    pragmatic: [
      "We've managed through slumps before. {player} is a quality player — we adjust his deployment and wait.",
      "The drought is real but {player} has earned the right to work through it. We give him that space.",
      "I'll protect {player} publicly. Privately we're working on it. That's how it should be handled.",
      "These things resolve themselves with a quality player. {player} is a quality player. We stay the course.",
      "{player}'s value isn't only in points. He's still contributing in ways that don't show in the box score.",
    ],
  },
}
