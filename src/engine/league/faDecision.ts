/**
 * How a free agent answers an offer: the days between "that works" and a signature.
 *
 * Owner, 2026-12-06: "if you go into talks with a free agent you can guarantee
 * you get them every time if you give what they ask for. They should wait and
 * give answer after deliberating their options."
 *
 * The rule, the same for the GM's offers and for every AI club's:
 *  - Meeting the ask gets the offer taken to the player. It does not sign him
 *    while another club is in on him.
 *  - He answers on a day set by who he is and where the calendar stands
 *    ({@link answerWaitDays}): a man nobody else wants, the same day; a name in
 *    the opening days of July, when his market has spoken.
 *  - On that day he weighs every real offer the way {@link rankOffers} scores
 *    them (money and term first, then the role, a contender, the standing of
 *    the club and its GM, any history) and one of four things happens
 *    ({@link answerOffer}): he signs; he signs elsewhere; his agent comes back
 *    with the rival's number and asks for a little more, once; or, a top name
 *    in the opening days with a close race, he takes one more day, once.
 *  - No dice. The same offers always get the same answer, and the price his
 *    agent names is binding: meet it and he signs.
 *
 * Pure: no career state, no Rng. contracts.ts runs the AI market through it and
 * the career runs the GM's offers through it.
 */
import type { FaChoice, FaMarketBid } from './contracts'
import { maxContract } from './economy'

/** Where a man stands in the market, by what he asks against the cap ceiling. */
export type FaStature = 'top' | 'middle' | 'depth'

/** A top name asks at least this share of the ceiling (about $4.2M of $104M). */
export const TOP_ASK_SHARE = 0.04
/** The middle class: a regular's money, down to about $1.6M of $104M. */
export const MIDDLE_ASK_SHARE = 0.015

export function faStature(askSalary: number, salaryCap: number): FaStature {
  const share = askSalary / Math.max(1, salaryCap)
  if (share >= TOP_ASK_SHARE) return 'top'
  if (share >= MIDDLE_ASK_SHARE) return 'middle'
  return 'depth'
}

/** The longest a camp sits on an offer before its first answer, in days. */
export const MAX_WAIT_DAYS: Record<FaStature, number> = { top: 3, middle: 2, depth: 1 }

/** The July market's opening days: where a close race for a top name earns him
 *  one more night. */
export const OPENING_MARKET_DAYS = 3

/**
 * Days until his camp answers an offer it has agreed to take to him.
 *
 * `rivals` is how many other clubs have a real offer in. `daysToMarketDay` is
 * the July clock: days until his own market day (0 once it has come), or null
 * outside the July market. A man with no other suitor answers the same day,
 * unless he is a name whose market has not opened yet: he hears it first.
 * Nobody waits past {@link MAX_WAIT_DAYS}.
 */
export function answerWaitDays(args: { stature: FaStature; rivals: number; daysToMarketDay: number | null }): number {
  const { stature, rivals, daysToMarketDay } = args
  const cap = MAX_WAIT_DAYS[stature]
  const toMarket = daysToMarketDay !== null && daysToMarketDay > 0 ? daysToMarketDay : 0
  if (rivals === 0) return stature === 'depth' ? 0 : Math.min(toMarket, cap)
  return Math.max(1, Math.min(toMarket, cap))
}

/** Ahead by more than this, an offer is the clear best: he signs it. In the
 *  units of rankOffers' utility, about 2.7% of his salary at an average
 *  weight on money (the scale shrank with the bounded side terms, 2026-12-14). */
export const CLEAR_MARGIN = 0.012
/**
 * The AI market's own measure of a race too close to call on the day. Its bids
 * each carry up to {@link CLEAR_MARGIN} of daily jitter (how hard a club sells
 * that morning), so two offers inside the full margin are an ordinary race, and
 * most of July 1 would sleep on it. Inside a quarter of it, the race is a coin
 * flip: that is the one a top name takes a night over. July 1 stays a frenzy.
 * (A third until 2026-12-14; with money leading, offers from like-minded GMs
 * sit closer together, and a third put most top names to bed on July 1.)
 */
export const COIN_FLIP_MARGIN = CLEAR_MARGIN / 4
/** The most "a little more" can mean, as a share of the offer on the table. */
export const LITTLE_MORE = 0.1

const to25k = (n: number): number => Math.ceil(n / 25_000) * 25_000

/**
 * The salary at which `mine` would lead `rival` in his eyes, everything else
 * held; null when that is more than "a little more" ({@link LITTLE_MORE}).
 * `moneyWeight` is his weight on money and `askSalary` his ask: together they
 * are what a dollar is worth to him (see rankOffers).
 */
export function salaryToLead(args: { mine: FaChoice; rival: FaChoice; moneyWeight: number; askSalary: number }): number | null {
  const { mine, rival, moneyWeight, askSalary } = args
  const gap = rival.utility - mine.utility
  if (gap < 0) return mine.bid.salary
  const perDollar = Math.max(1e-12, moneyWeight / Math.max(1, askSalary))
  // A hair past level, so meeting the number is a lead and not a tie.
  const need = to25k(mine.bid.salary + (gap + 0.002) / perDollar)
  return need <= Math.min(maxContract(), mine.bid.salary * (1 + LITTLE_MORE)) ? need : null
}

/** What his camp comes back with. */
export type FaAnswer =
  /** The offer wins. `rivals` = how many other offers it beat. */
  | { kind: 'sign'; rivals: number }
  /** A close race for a top name in the opening days: one more day, once. */
  | { kind: 'moreTime'; rival: FaChoice }
  /** A rival's real offer leads and the gap is small: his agent names the
   *  salary that wins him. Once. */
  | { kind: 'leverage'; rival: FaChoice; salary: number }
  /** A rival's offer wins. */
  | { kind: 'elsewhere'; rival: FaChoice }

/**
 * Answer one offer against the field. `mine` and `field` come out of one
 * rankOffers call, so they are scored on the same scale; `field` is best first.
 * `extended` / `leveraged` say whether his camp has already taken its extra day
 * or come back for more on this offer: each happens once.
 */
export function answerOffer(args: {
  mine: FaChoice
  field: FaChoice[]
  stature: FaStature
  /** The opening days of the July market. */
  openingDays: boolean
  extended: boolean
  leveraged: boolean
  moneyWeight: number
  askSalary: number
}): FaAnswer {
  const { mine, field, stature, openingDays, extended, leveraged } = args
  const top = field[0]
  if (!top) return { kind: 'sign', rivals: 0 }
  const margin = mine.utility - top.utility
  if (margin > CLEAR_MARGIN) return { kind: 'sign', rivals: field.length }
  if (margin >= 0) {
    // Ahead, but close. A top name in the opening days sleeps on it, once.
    if (stature === 'top' && openingDays && !extended) return { kind: 'moreTime', rival: top }
    return { kind: 'sign', rivals: field.length }
  }
  if (!leveraged) {
    const salary = salaryToLead({ mine, rival: top, moneyWeight: args.moneyWeight, askSalary: args.askSalary })
    if (salary !== null) return { kind: 'leverage', rival: top, salary }
  }
  return { kind: 'elsewhere', rival: top }
}

/**
 * A rival GM's answer when the agent calls back with a better number on the
 * table: an aggressive one with the room adds a little; the rest stand pat.
 * Returns the new salary, or null. Deterministic.
 */
export function rivalRaise(args: {
  bid: FaMarketBid
  /** The salary that would put his club in front. */
  need: number
  aggression: number
  /** Cap room he can spend (his cushion already taken off). */
  room: number
}): number | null {
  const { bid, need, aggression, room } = args
  if (aggression < 0.55) return null
  if (need <= bid.salary) return null
  if (need > bid.salary * (1 + 0.03 + 0.05 * aggression)) return null
  if (need > room || need > maxContract()) return null
  return need
}
