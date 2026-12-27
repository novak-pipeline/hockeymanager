/**
 * The firing, told across the table (docs/GM-CAREER-AUDIT.md, gap 1). The
 * season review used to end a career with one stock line ("You know how this
 * ends"). Now the owner gives the reason the record supports: the run of
 * finishes, the warnings he put in writing, the promises that did not hold.
 * He also names what the GM leaves behind (a pick, a trade, the playoff
 * springs), says what the contract pays out, and the AGM tells him how many
 * chairs are open. Then the GM gets a last word, and the league hears how he
 * left.
 *
 * Pure, deterministic and JSON-safe: plain facts in, lines out. Variant pools
 * at equal specificity per case; selection is `pickStable` on the year.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { pickStable, prosaicList } from '@engine/story/prose'
import { spokenRank } from '@engine/league/tiers'

export interface FiringFacts {
  teamName: string
  /** Seasons with the club, counting the one just finished. */
  seasons: number
  /** This club's finishes under him, oldest first (the last three at most). */
  ranks: Array<{ year: number; rank: number }>
  targetRank: number
  mandateText: string
  /** Disappointing seasons in a row, counting this one. */
  missStreak: number
  warnings: number
  promisesBroken: number
  playoffAppsHere: number
  /** The contract paid out, already in words ("two years, $5.4 million"). */
  severance: string | null
  /** The best player he drafted here who is a real player now. */
  draftee: { name: string; pick: number; year: number } | null
  /** A trade the re-grades call a win ("the Lardis trade"). */
  tradeWin: string | null
  /** Chairs on the market he can actually take. */
  openings: number
  /** The rebuild plan that ran out, when that is what ended it (rebuildPlan.ts).
   *  `length` counts any season the marks bought. Absent → no plan. Additive. */
  plan?: { startYear: number; length: number; baseRank: number }
}

export interface FiringLine {
  speakerId: 'owner' | 'agm'
  text: string
  /** Which part of the case it makes, so the scene can order it. */
  part: 'reason' | 'promise' | 'credit' | 'pay' | 'phone'
}

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const word = (n: number): string => NUM[n] ?? String(n)
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/** Which reason the record supports, most damning first. */
export function firingCase(f: Pick<FiringFacts, 'missStreak' | 'warnings'> & { plan?: FiringFacts['plan'] }): 'plan' | 'streak' | 'warned' | 'single' {
  if (f.plan) return 'plan'
  if (f.missStreak >= 2) return 'streak'
  if (f.warnings >= 1) return 'warned'
  return 'single'
}

const REASON_POOL: ContentVariant[] = [
  { id: 'fire.streak.a', conditions: { why: 'streak' }, text: `{rankRun}. That's {streak} straight seasons short of the bar, and I don't see the line turning.` },
  { id: 'fire.streak.b', conditions: { why: 'streak' }, text: `I went back over it last night. {rankRun}. {streakCap} years in a row we came up short of what we said in September.` },
  { id: 'fire.streak.c', conditions: { why: 'streak' }, text: `{streakCap} seasons running below the line. {rankRun}. I gave it another year once. I can't give it another one now.` },
  { id: 'fire.warned.a', conditions: { why: 'warned' }, text: `I put it in writing {warnTimes} this season. We finished {rankNow}, and the bar was {target}. That was the warning.` },
  { id: 'fire.warned.b', conditions: { why: 'warned' }, text: `{rankNow}. You had {warnLetters} from this office before the season was out, and nothing changed.` },
  { id: 'fire.warned.c', conditions: { why: 'warned' }, text: `The ask was {target}. We finished {rankNow}. I warned you {warnTimes}, on paper, and I meant every word.` },
  { id: 'fire.single.a', conditions: { why: 'single' }, text: `{rankNow}, and the ask was "{mandate}" After {seasons} seasons I need to see this going the other way, and it isn't.` },
  { id: 'fire.single.b', conditions: { why: 'single' }, text: `{seasonsCap} seasons in, and we finished {rankNow} against a bar of {target}. I can't sell another summer of patience to this market.` },
  { id: 'fire.single.c', conditions: { why: 'single' }, text: `The plan was "{mandate}" We finished {rankNow}. {seasonsCap} seasons is long enough to judge a plan.` },
]

// The rebuild that ran out of time: the plan's own years read back.
REASON_POOL.push(
  { id: 'fire.plan.a', conditions: { why: 'plan' }, text: `We agreed {planLength} seasons for the rebuild in {planYear}. {rankRun}. The plan ran out and the club never climbed.` },
  { id: 'fire.plan.b', conditions: { why: 'plan' }, text: `You sat in that chair in {planYear} and asked for {planLength} years. You got them, and a warning after. {rankRun}. That's the record.` },
  { id: 'fire.plan.c', conditions: { why: 'plan' }, text: `{planLengthCap} seasons to rebuild, starting {planYear}, from {planBase}. {rankRun}. I gave the plan its time. It didn't take us anywhere.` },
)

const PROMISE_POOL: ContentVariant[] = [
  { id: 'fire.prom.a', conditions: { many: false }, text: `And the promise you made in this room in September didn't hold. That counted.` },
  { id: 'fire.prom.b', conditions: { many: false }, text: `You sat in that chair in September and gave me your word on something. It didn't happen.` },
  { id: 'fire.prom.c', conditions: { many: true }, text: `And {broken} of the things you promised in this room didn't happen. I keep the minutes.` },
  { id: 'fire.prom.d', conditions: { many: true }, text: `{brokenCap} promises from September, none of them kept. That's in the file too.` },
]

const CREDIT_POOL: ContentVariant[] = [
  { id: 'fire.credit.draft.a', conditions: { credit: 'draft' }, text: `{draftee}, {pick} overall in {draftYear}. That was your pick, and he can play. Put it on your side of the ledger.` },
  { id: 'fire.credit.draft.b', conditions: { credit: 'draft' }, text: `For the record: you drafted {draftee} at {pick} in {draftYear}. Whoever sits in your chair next gets him for free.` },
  { id: 'fire.credit.trade.a', conditions: { credit: 'trade' }, text: `{tradeCap} was a win for us. I said so at the time and the numbers still say so.` },
  { id: 'fire.credit.trade.b', conditions: { credit: 'trade' }, text: `{tradeCap} looks better every year. That one's yours.` },
  { id: 'fire.credit.playoffs.a', conditions: { credit: 'playoffs' }, text: `{springsCap} in {seasons} seasons. That's on the record too.` },
  { id: 'fire.credit.playoffs.b', conditions: { credit: 'playoffs' }, text: `You got this building {springs} in {seasons} seasons. Nobody's taking that off the record.` },
]

const PAYOUT_POOL: ContentVariant[] = [
  { id: 'fire.pay.a', text: `The contract gets paid out in full: {severance}.` },
  { id: 'fire.pay.b', text: `Your deal is honoured to the last dollar. {severanceCap}.` },
]

const PHONE_POOL: ContentVariant[] = [
  { id: 'fire.phone.one.a', conditions: { many: false }, text: `For what it's worth, the phone's already ringing. One club has a GM's chair open this summer.` },
  { id: 'fire.phone.one.b', conditions: { many: false }, text: `There's one chair open around the league. They've asked for your number.` },
  { id: 'fire.phone.many.a', conditions: { many: true }, text: `For what it's worth, the phone's already ringing. {openings} clubs have a GM's chair open this summer.` },
  { id: 'fire.phone.many.b', conditions: { many: true }, text: `{openingsCap} chairs are open around the league. You'll be hearing from some of them.` },
]

/**
 * The owner's case for the dismissal, the credit he owes, the money, and the
 * AGM's word about the market. Every line is a fact from `f`.
 */
export function firingLines(f: FiringFacts, key: string): FiringLine[] {
  const now = f.ranks[f.ranks.length - 1]?.rank
  const out: FiringLine[] = []
  const why = firingCase(f)
  const rankRun = f.ranks.length >= 2
    ? prosaicList(f.ranks.map((r) => ordinal(spokenRank(r.rank))))
    : now !== undefined ? `we finished ${ordinal(spokenRank(now))}` : 'we finished short again'
  const slots: Record<string, string> = {
    rankRun: cap(rankRun),
    rankNow: now !== undefined ? ordinal(spokenRank(now)) : 'where we finished',
    target: ordinal(spokenRank(f.targetRank)),
    mandate: f.mandateText,
    streak: word(Math.min(f.missStreak, f.seasons)),
    streakCap: cap(word(Math.min(f.missStreak, f.seasons))),
    warnTimes: f.warnings === 1 ? 'once' : f.warnings === 2 ? 'twice' : `${word(f.warnings)} times`,
    warnLetters: f.warnings === 1 ? 'a letter' : `${word(f.warnings)} letters`,
    seasons: word(f.seasons),
    seasonsCap: cap(word(f.seasons)),
    planLength: word(f.plan?.length ?? 0),
    planLengthCap: cap(word(f.plan?.length ?? 0)),
    planYear: String(f.plan?.startYear ?? ''),
    planBase: f.plan ? ordinal(spokenRank(f.plan.baseRank)) : '',
  }
  const reason = pickStable(REASON_POOL, { why }, `${key}|why`)
  if (reason) out.push({ speakerId: 'owner', part: 'reason', text: renderTemplate(reason.text, slots) })

  if (f.promisesBroken > 0) {
    const p = pickStable(PROMISE_POOL, { many: f.promisesBroken > 1 }, `${key}|prom`)
    if (p) out.push({ speakerId: 'owner', part: 'promise', text: renderTemplate(p.text, { broken: word(f.promisesBroken), brokenCap: cap(word(f.promisesBroken)) }) })
  }

  const credit = f.draftee ? 'draft' : f.tradeWin ? 'trade' : f.playoffAppsHere > 0 ? 'playoffs' : null
  if (credit) {
    const c = pickStable(CREDIT_POOL, { credit }, `${key}|credit`)
    if (c) {
      out.push({
        speakerId: 'owner',
        part: 'credit',
        text: renderTemplate(c.text, {
          draftee: f.draftee?.name ?? '',
          pick: f.draftee ? ordinal(f.draftee.pick) : '',
          draftYear: f.draftee ? String(f.draftee.year) : '',
          tradeCap: f.tradeWin ? cap(f.tradeWin) : '',
          springs: f.playoffAppsHere === 1 ? 'one playoff spring' : `${word(f.playoffAppsHere)} playoff springs`,
          springsCap: f.playoffAppsHere === 1 ? 'One playoff spring' : `${cap(word(f.playoffAppsHere))} playoff springs`,
          seasons: word(f.seasons),
        }),
      })
    }
  }

  if (f.severance) {
    const m = pickStable(PAYOUT_POOL, {}, `${key}|pay`)
    if (m) out.push({ speakerId: 'owner', part: 'pay', text: renderTemplate(m.text, { severance: f.severance, severanceCap: cap(f.severance) }) })
  }

  if (f.openings > 0) {
    const ph = pickStable(PHONE_POOL, { many: f.openings > 1 }, `${key}|phone`)
    if (ph) out.push({ speakerId: 'agm', part: 'phone', text: renderTemplate(ph.text, { openings: word(f.openings), openingsCap: cap(word(f.openings)) }) })
  }
  return out
}

/** The GM's last word, and what it does: the league hears how he left. A
 *  handshake is remembered (+2 reputation); speaking his mind costs nothing
 *  but changes what the papers print. Never a penalty. */
export const FIRED_OPTIONS = [
  { id: 'handshake', label: 'Shake hands and thank the room', detail: `Thank the staff and the players by name on the way out. Other owners hear how a man leaves: +2 reputation.` },
  { id: 'speak', label: 'Say what you think of the decision', detail: `Tell him he is wrong, and why. It changes nothing here; the papers print it.` },
] as const

export function firedOutcome(choice: string, ownerName: string): { reputationDelta: number; text: string; summary: string } {
  if (choice === 'speak') {
    return {
      reputationDelta: 0,
      text: `You've said it. I heard it. Good luck, and I mean that.`,
      summary: `You told ${ownerName} he had it wrong before you cleared the office. The papers have the quote.`,
    }
  }
  return {
    reputationDelta: 2,
    text: `That's a class exit. People around the league will hear about it, and not from me.`,
    summary: `You shook hands, thanked the staff by name and cleared the office. Other owners noticed how you left.`,
  }
}
