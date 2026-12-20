/**
 * The GM job interview, decided (docs/GM-CAREER-AUDIT.md, gap 2). The owner
 * asks about the club AND about the man: why he was let go, why he walked out
 * on a contract, whether his word holds, what a Cup ring wants with a
 * rebuild. He is not the only candidate: the club's own assistant GM and
 * the GMs fired elsewhere this summer are in the room too. His reputation is
 * where he starts; his answers, read against his real record and the club's
 * real situation, move him up or down; the owner hires whoever comes out ahead.
 *
 * Forgiving by construction: a club that is courting him, a club that came to
 * him, and the one chair on every market that will take him (the "sure" seat)
 * always offer. Only an open seat can be lost, and each club interviews him
 * once a summer (no re-rolling answers).
 *
 * Pure, deterministic, JSON-safe. No RNG: rival strength comes from the
 * rival's record (seasons, Cups) and the staff rating the save already holds.
 */
import { pickStable, possessive, prosaicList } from '@engine/story/prose'
import { renderTemplate, type ContentVariant } from '@engine/story/contentEngine'

/* ────────────────────────── the record ────────────────────────── */

export interface GMRecord {
  reputation: number
  seasons: number
  cupWins: number
  /** The most recent job he left in the last few years, if any. */
  last: {
    teamName: string
    seasons: number
    endReason: 'fired' | 'moved' | 'resigned'
    /** His finishes there, oldest first (last three at most). */
    ranks: number[]
    /** League rank of the roster the day he took over, when known. */
    inheritedRank: number | null
  } | null
  /** Labels he has earned (consequences.ts GMLabel ids) with the reason. */
  labels: string[]
  labelWhy: Record<string, string>
  /** Clubs he left with years still on his deal, most recent last. */
  walkedOutOf: string[]
  /** A club he took from the bottom five to the playoffs. */
  turnaroundClub: string | null
  teams: number
}

export interface ClubSituation {
  teamName: string
  owner: string
  /** Roster strength rank (1 = best). */
  rank: number
  n: number
}

export interface InterviewQuestion {
  id: string
  prompt: string
  options: Array<{ id: string; label: string }>
}

const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const word = (n: number): string => NUM[n] ?? String(n)
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

const topThird = (c: ClubSituation): boolean => c.rank <= Math.ceil(c.n / 3)
const bottomHalf = (c: ClubSituation): boolean => c.rank > Math.ceil(c.n / 2)

/**
 * Up to two questions about his record, most pointed first: a firing, a
 * walk-out, a broken word, a ring, a turnaround, a trade habit, the draft,
 * a short résumé. Each is asked only when the record says it is true.
 */
export function recordQuestions(rec: GMRecord, club: ClubSituation): InterviewQuestion[] {
  const o = club.owner
  const out: InterviewQuestion[] = []
  const last = rec.last
  if (last && last.endReason === 'fired') {
    const ranks = last.ranks.slice(-2)
    const finish = ranks.length === 0 ? '' : ranks.length === 1 ? ` You finished ${ordinal(ranks[0]!)}.` : ` You finished ${prosaicList(ranks.map(ordinal))}.`
    const options: InterviewQuestion['options'] = [
      { id: 'own', label: `I got the roster wrong. I know which calls, and I won't make them twice.` },
    ]
    if (last.inheritedRank !== null) options.push({ id: 'inherited', label: `The roster I was handed ranked ${ordinal(last.inheritedRank)}. It needed more time than I got.` })
    options.push({ id: 'owner', label: 'Ownership changed the plan on me halfway through.' })
    out.push({ id: 'rec.fired', prompt: `${o}: "${last.teamName} let you go after ${word(last.seasons)} season${last.seasons === 1 ? '' : 's'}.${finish} What happened there?"`, options })
  }
  const walked = rec.walkedOutOf[rec.walkedOutOf.length - 1]
  if (walked) {
    out.push({
      id: 'rec.walked',
      prompt: `${o}: "You left ${walked} with time still on your contract. Why would we be any different?"`,
      options: [
        { id: 'term', label: 'Give me the term. I finish what I sign.' },
        { id: 'honest', label: `A better job came along and I took it. I'd tell you the same to your face.` },
        { id: 'deny', label: 'That was a different situation.' },
      ],
    })
  }
  if (rec.labels.includes('promiseBreaker')) {
    out.push({
      id: 'rec.promises',
      prompt: `${o}: "Agents tell me your word doesn't hold. ${cap(rec.labelWhy.promiseBreaker ?? 'Broken promises')}. Is that fair?"`,
      options: [
        { id: 'own', label: `It's fair. I promised ice time I couldn't give, and I've stopped doing it.` },
        { id: 'deny', label: 'Agents say a lot of things.' },
      ],
    })
  }
  if (rec.cupWins > 0) {
    out.push({
      id: 'rec.cup',
      prompt: `${o}: "You've won ${rec.cupWins === 1 ? 'a Cup' : `${word(rec.cupWins)} Cups`}. What do you want with this club?"`,
      options: [
        { id: 'build', label: 'I want to build one from the ground up.' },
        { id: 'window', label: 'This roster can win now, and I know what that takes.' },
        { id: 'money', label: 'The offer was right.' },
      ],
    })
  }
  if (rec.turnaroundClub) {
    out.push({
      id: 'rec.turn',
      prompt: `${o}: "You took ${rec.turnaroundClub} from the bottom of the league to the playoffs. Can you do it twice?"`,
      options: [
        { id: 'patient', label: 'Same way: draft well, stay patient, add when the kids are ready.' },
        { id: 'faster', label: `This club's further along than they were. It won't take as long.` },
      ],
    })
  }
  if (rec.labels.includes('wheelerDealer')) {
    out.push({
      id: 'rec.dealer',
      prompt: `${o}: "${cap(rec.labelWhy.wheelerDealer ?? 'A lot of trades')}. We don't want a revolving door here."`,
      options: [
        { id: 'fix', label: `If the roster needs fixing, I'll fix it. I won't trade for the sake of it.` },
        { id: 'calm', label: 'This roster needs fewer moves than my last one.' },
      ],
    })
  }
  if (rec.labels.includes('drafter')) {
    out.push({
      id: 'rec.drafter',
      prompt: `${o}: "Your draft classes grade well: ${rec.labelWhy.drafter ?? 'better than the book'}. Do we get that here?"`,
      options: [
        { id: 'scouts', label: 'I bring my process and keep the scouts who earn their place.' },
        { id: 'myself', label: 'I make the picks myself. That part travels with me.' },
      ],
    })
  }
  if (out.length === 0 && rec.seasons <= 2) {
    out.push({
      id: 'rec.new',
      prompt: `${o}: "You've run a club for ${rec.seasons <= 0 ? 'less than a season' : `${word(rec.seasons)} season${rec.seasons === 1 ? '' : 's'}`}. Why trust you with this one?"`,
      options: [
        { id: 'plan', label: `Because I've told you the plan, and it fits this roster.` },
        { id: 'work', label: 'Look at what I did with what I had.' },
      ],
    })
  }
  return out.slice(0, 2)
}

/** How an answer about his record lands with this owner (−1 … +1). True
 *  claims help; claims the record contradicts hurt. */
export function recordFit(q: string, a: string, rec: GMRecord, club: ClubSituation): number {
  const last = rec.last
  switch (q) {
    case 'rec.fired':
      if (a === 'own') return 1
      if (a === 'inherited') return last?.inheritedRank != null && last.inheritedRank > Math.round(club.n * 0.66) ? 1 : -1
      return -1
    case 'rec.walked':
      if (a === 'term') return rec.walkedOutOf.length <= 1 ? 1 : 0
      if (a === 'honest') return 0.5
      return -1
    case 'rec.promises':
      return a === 'own' ? 1 : -1
    case 'rec.cup':
      if (a === 'build') return bottomHalf(club) ? 1 : 0
      if (a === 'window') return topThird(club) ? 1 : -1
      return -0.5
    case 'rec.turn':
      if (a === 'patient') return bottomHalf(club) ? 1 : 0
      return bottomHalf(club) ? -0.5 : 1
    case 'rec.dealer':
      if (a === 'fix') return bottomHalf(club) ? 1 : 0.5
      return bottomHalf(club) ? -1 : 1
    case 'rec.drafter':
      return a === 'scouts' ? 1 : 0
    case 'rec.new': {
      if (a === 'plan') return 0.5
      const r = last?.ranks ?? []
      return r.length >= 2 && r[r.length - 1]! < r[0]! ? 1 : -0.5
    }
    default:
      return 0
  }
}

/* ────────────────────────── the owner's reactions ────────────────────────── */

/** The owner's word on one answer, from its fit and the facts. */
export function replyLine(q: string, a: string, fit: number, rec: GMRecord, club: ClubSituation): string {
  const last = rec.last
  if (q === 'rec.fired') {
    if (a === 'own') return `"Good. Most people sitting there blame somebody else."`
    if (a === 'inherited') return fit > 0 ? `"${ordinal(last?.inheritedRank ?? club.n)}. I checked. That's fair."` : `"It ranked ${ordinal(last?.inheritedRank ?? 1)} the day you walked in. I looked it up."`
    return `"Every candidate I talk to says that about his last owner."`
  }
  if (q === 'rec.walked') {
    if (a === 'term') return fit > 0 ? `"I'll hold you to the term, then."` : `"You've said that before, to other owners."`
    if (a === 'honest') return `"At least you're straight about it."`
    return `"They're all different situations."`
  }
  if (q === 'rec.promises') return a === 'own' ? `"That's the first straight answer I've had on it."` : `"I asked around before you came in. That's not what I heard."`
  if (q === 'rec.cup') {
    if (a === 'build') return fit > 0 ? `"That's the job here. Good."` : `"We're not tearing anything down. Keep that in mind."`
    if (a === 'window') return fit > 0 ? `"That's what I wanted to hear."` : `"Our roster projects ${ordinal(club.rank)}. Have you looked at it?"`
    return `"Honest, at least."`
  }
  if (q === 'rec.turn') return fit > 0 ? `"That's the right read on this roster."` : `"We're further back than you think: ${ordinal(club.rank)}."`
  if (q === 'rec.dealer') return fit > 0 ? `"Fine. Just don't trade my captain."` : `"This roster projects ${ordinal(club.rank)}. It needs moves."`
  if (q === 'rec.drafter') return fit > 0 ? `"Our scouts will like hearing that."` : `"We'll see how our scouts take it."`
  if (q === 'rec.new') return fit > 0 ? `"Fair enough."` : `"That's not much of a record to point at."`
  // The club's own questions (career.ts interviewFit): plan, cap, age, prospects.
  const topic: Record<string, [string, string, string]> = {
    plan: [`"That's the plan I'd have picked."`, `"I'm not sure that plan fits what's in our room."`, `"We'll see."`],
    cap: [`"Good. Somebody has to say it."`, `"Living with it is how we got here."`, `"Maybe."`],
    age: [`"Somebody's finally said it."`, `"Riding them is how windows close."`, `"Maybe."`],
    prospects: [`"The fans will like that."`, `"That's not what the building wants to hear."`, `"They'll want to hear that downstairs."`],
  }
  const t = topic[q]
  if (!t) return ''
  return fit > 0 ? t[0] : fit < 0 ? t[1] : t[2]
}

/* ────────────────────────── the other candidates ────────────────────────── */

export interface Rival {
  name: string
  /** "their assistant GM", "fired by Nashville this week after nine seasons". */
  line: string
  strength: number
}

/** The club's own assistant GM: strength from his staff rating (40–90). */
export function internalCandidate(name: string, rating: number, club: ClubSituation): Rival {
  return { name, line: `${possessive(club.teamName)} assistant GM`, strength: Math.round(30 + rating * 0.35 + (topThird(club) ? 4 : 0)) }
}

/** A GM another club let go this summer: seasons in the chair and Cups won. */
export function formerGmCandidate(name: string, club: string, seasons: number, cups: number, hiring: ClubSituation): Rival {
  const line = cups > 0
    ? `let go by ${club} after ${word(seasons)} season${seasons === 1 ? '' : 's'} and ${cups === 1 ? 'a Cup' : `${word(cups)} Cups`}`
    : `let go by ${club} after ${word(seasons)} season${seasons === 1 ? '' : 's'}`
  return { name, line, strength: Math.min(78, Math.round(38 + Math.min(18, seasons * 1.5) + cups * 8 + (topThird(hiring) ? 4 : 0))) }
}

/* ────────────────────────── the decision ────────────────────────── */

/** Points per unit of answer fit. Five well-judged answers are worth a tier. */
export const FIT_WEIGHT = 6

export type SeatKind = 'courting' | 'open' | 'sure' | 'approach'

export interface InterviewVerdict {
  offered: boolean
  score: number
  /** The candidate who beat him, when he lost. */
  beatenBy: Rival | null
  lines: Array<{ speakerId: 'owner'; text: string }>
  summary: string
}

/** Where he stands with this owner: reputation plus what his answers earned. */
export function interviewScore(reputation: number, fitSum: number): number {
  return Math.round(reputation + FIT_WEIGHT * fitSum)
}

const OFFER_POOL: ContentVariant[] = [
  { id: 'iv.offer.field.a', conditions: { kind: 'field' }, text: `I've sat down with {rivals}. You're the one I want.` },
  { id: 'iv.offer.field.b', conditions: { kind: 'field' }, text: `{rivalsCap} gave me good answers. Yours were better. The job's yours if you want it.` },
  { id: 'iv.offer.field.c', conditions: { kind: 'field' }, text: `I talked to {rivals} this week. I'm offering it to you.` },
  { id: 'iv.offer.court.a', conditions: { kind: 'courting' }, text: `I'd made up my mind before you sat down. The answers just tell me what I'm getting.` },
  { id: 'iv.offer.court.b', conditions: { kind: 'courting' }, text: `You were the first call I made. Nothing you said changed it.` },
  { id: 'iv.offer.court.c', conditions: { kind: 'courting' }, text: `We wanted you before this started, and we still do.` },
  { id: 'iv.offer.sure.a', conditions: { kind: 'sure' }, text: `We're in no position to be choosy, and I'll be straight about that. The job is yours.` },
  { id: 'iv.offer.sure.b', conditions: { kind: 'sure' }, text: `Nobody's lining up for this chair. You showed up. It's yours.` },
  { id: 'iv.offer.sure.c', conditions: { kind: 'sure' }, text: `I need a GM by the draft, and you're here. Let's talk money.` },
]

const LOSS_POOL: ContentVariant[] = [
  { id: 'iv.loss.a', text: `We're going with {rival}, {line}. Thanks for coming in.` },
  { id: 'iv.loss.b', text: `I'm offering it to {rival}, {line}. It was close enough that I wanted to tell you myself.` },
  { id: 'iv.loss.c', text: `{rival} gets the job. {lineCap}, and his answers fit this club better than yours did.` },
]

/**
 * The owner decides. A courting club, an approach and the sure seat always
 * offer; an open seat goes to whoever comes out ahead of the shortlist.
 */
export function decideInterview(args: {
  kind: SeatKind
  reputation: number
  fitSum: number
  rivals: Rival[]
  owner: string
  key: string
}): InterviewVerdict {
  const score = interviewScore(args.reputation, args.fitSum)
  const best = [...args.rivals].sort((a, b) => b.strength - a.strength || a.name.localeCompare(b.name))[0] ?? null
  const guaranteed = args.kind !== 'open'
  const offered = guaranteed || !best || score >= best.strength
  const names = args.rivals.map((r) => r.name)
  if (offered) {
    const kind = args.kind === 'sure' ? 'sure' : args.kind === 'open' && names.length > 0 ? 'field' : 'courting'
    const v = pickStable(OFFER_POOL, { kind }, `${args.key}|offer`)
    const rivals = prosaicList(names)
    return {
      offered: true, score, beatenBy: null,
      lines: v ? [{ speakerId: 'owner', text: renderTemplate(v.text, { rivals, rivalsCap: cap(rivals) }) }] : [],
      summary: `${args.owner} offered you the job.`,
    }
  }
  const v = pickStable(LOSS_POOL, {}, `${args.key}|loss`)
  return {
    offered: false, score, beatenBy: best,
    lines: v ? [{ speakerId: 'owner', text: renderTemplate(v.text, { rival: best!.name, line: best!.line, lineCap: cap(best!.line) }) }] : [],
    summary: `${args.owner} hired ${best!.name}, ${best!.line}.`,
  }
}

/** The answer an honest, prepared candidate gives: the best-fitting option
 *  for each question. Used by the AI-GM brain (autopilot), never shown. */
export function preparedAnswers(questions: InterviewQuestion[], fit: (q: string, a: string) => number): Record<string, string> {
  const out: Record<string, string> = {}
  for (const q of questions) {
    let best = q.options[0]!.id
    let bestFit = -Infinity
    for (const o of q.options) {
      const f = fit(q.id, o.id)
      if (f > bestFit) { best = o.id; bestFit = f }
    }
    out[q.id] = best
  }
  return out
}
