/**
 * Trade TEXTS: what a rival GM types back when you ask him about one of his men.
 *
 * Owner (2026-12-06): "i want ability to enquire about a player, essentially
 * gauge with the gm what they'd be looking for in return, if they are even keen
 * on trading them ... it should come in form of the phone texts."
 *
 * A text is not a call. It is two or three short lines typed with a thumb, in
 * the man's own register (`talkPersona`: the shark sells, the stone gives you
 * nothing extra, the straight shooter just answers). The FACTS are never this
 * layer's: whether the man is for sale and what gets him come from
 * `availabilityOf` and `buildAsk` (the acceptance math itself); this module
 * only chooses the words. Every slot is filled by the caller from those facts.
 */
import type { ContentVariant } from './contentEngine'
import { renderStable } from './prose'
import type { TalkPersona } from './tradeTalk'

/** What kind of answer the facts support. */
export type TextKind =
  /** For sale; one package gets him. Slots: target, ask, named. */
  | 'price'
  /** For sale; two shapes get him. Slots: target, ask, named, ask2, named2. */
  | 'either'
  /** A contender's core piece: only a hockey trade. Slots: target, ask, named. */
  | 'hockeyOnly'
  /** A cornerstone: only a player of his own class. Slots: target, ask, named. */
  | 'classOnly'
  /** Moving him leaves them short at his position and you have no man who
   *  covers it. Slots: target, pos ("a goalie"). */
  | 'needBack'
  /** For sale, but his cap hit does not fit under YOUR cap. Slots: target, cap. */
  | 'yourCap'
  /** For sale, but nothing in your organisation gets there. Slots: target, size. */
  | 'noMatch'
  /** He holds a no-trade clause. */
  | 'noTrade'
  /** First season of a long deal the club gave him. */
  | 'justSigned'
  /** Young and central: not for a package. */
  | 'cornerstone'
  /** A contender's core piece and no player of yours steps into his job. */
  | 'winNowCore'
  /** You asked about him already this window. Slots: target, recap. */
  | 'again'
  /** The market is shut. */
  | 'closed'

export interface TextSlots {
  target: string
  /** The package in classes ("a first and a real prospect"). */
  ask?: string
  /** The same package by name ("your 2028 1st and Korczak"). */
  named?: string
  ask2?: string
  named2?: string
  /** How big the price is when you cannot pay it ("two firsts and more"). */
  size?: string
  /** One line recalling the earlier answer. */
  recap?: string
  /** The kind of player they would be short of ("a goalie"). */
  pos?: string
  /** His cap hit in words ("$10.9 million"). */
  cap?: string
}

const v = (id: string, text: string): ContentVariant => ({ id, text })

const POOLS: Record<TextKind, Record<TalkPersona, ContentVariant[]>> = {
  price: {
    shark: [
      v('tx.price.sh1', "{target}? I'd move him. {ask}. From your side that's {named}. Say the word."),
      v('tx.price.sh2', 'Funny, I was about to call you. {target} costs {ask}. I mean {named}. Send it over and it gets done.'),
      v('tx.price.sh3', "He's gettable. {ask}, which for you means {named}. I'm not waiting on this for long."),
    ],
    stone: [
      v('tx.price.st1', '{target} is available. {ask}. {named}.'),
      v('tx.price.st2', "I'd listen on {target}. The price is {ask}. From you: {named}."),
      v('tx.price.st3', 'For {target} I need {ask}. {named}. That is the number.'),
    ],
    straight: [
      v('tx.price.sr1', "I'd move {target} for the right return. I'm looking for {ask}. Off your list that's {named}."),
      v('tx.price.sr2', "{target} isn't untouchable. It takes {ask}. In your terms, {named}. Offer that and we have a deal."),
      v('tx.price.sr3', "Honest answer on {target}: {ask}. I've looked at your group and it's {named}."),
    ],
  },
  either: {
    shark: [
      v('tx.either.sh1', "{target}? Two ways to do it. {ask}, so {named}. Or {ask2}, so {named2}. Pick one and call me."),
      v('tx.either.sh2', "I'd move {target}. Give me {named} ({ask}) or give me {named2} ({ask2}). Either gets done today."),
    ],
    stone: [
      v('tx.either.st1', '{target} is available. {ask}: {named}. Or {ask2}: {named2}.'),
      v('tx.either.st2', 'Two prices on {target}. {named}. Or {named2}. I do not have a third.'),
    ],
    straight: [
      v('tx.either.sr1', "I'd move {target}. I'm looking for {ask}, which from you is {named}. I'd also do {ask2}: {named2}."),
      v('tx.either.sr2', "{target} can be had two ways. {ask} ({named}), or {ask2} ({named2}). Either one and it's a deal."),
    ],
  },
  hockeyOnly: {
    shark: [
      v('tx.hockey.sh1', "We're going for it, so {target} doesn't leave for picks. Hockey trade only. {ask}. That's {named}."),
      v('tx.hockey.sh2', "Not for futures. I need a player back who plays tonight. {named} gets you {target}."),
    ],
    stone: [
      v('tx.hockey.st1', '{target} only moves in a hockey trade. {ask}. {named}.'),
      v('tx.hockey.st2', 'No picks for {target}. A player for a player. {named}.'),
    ],
    straight: [
      v('tx.hockey.sr1', "We think we can win this year, so {target} isn't going for futures. I'd need {ask} coming back. For you that's {named}."),
      v('tx.hockey.sr2', "It would have to be a hockey trade for {target}. {named} works for us. Picks alone don't."),
    ],
  },
  classOnly: {
    shark: [
      v('tx.class.sh1', "{target} isn't going for a package. One name gets him and it's on your roster: {named}."),
      v('tx.class.sh2', "Everybody asks about {target}. You're the one club with an answer. {named}. Nothing less."),
    ],
    stone: [
      v('tx.class.st1', '{target} only moves for a player of his class. {named}.'),
      v('tx.class.st2', 'A player for a player on {target}. {named}. No packages.'),
    ],
    straight: [
      v('tx.class.sr1', "We build around {target}, so picks and prospects don't do it. I'd need {ask} back. From you that's {named}."),
      v('tx.class.sr2', "{target} would only go for a player like him. {named} is that deal. I wouldn't do it for futures."),
    ],
  },
  needBack: {
    shark: [
      v('tx.need.sh1', "Can't move {target} without {pos} coming back, and you don't have one I'd take. Find me one and call."),
      v('tx.need.sh2', "{target} leaves and I'm short. I need {pos} in the deal. Nobody on your side does it for me."),
    ],
    stone: [
      v('tx.need.st1', 'Not without {pos} coming back for {target}. You do not have one that works.'),
      v('tx.need.st2', '{target} leaves a hole. I need {pos} back. I do not see him on your roster.'),
    ],
    straight: [
      v('tx.need.sr1', "I'd listen on {target}, but I'd be short at his position. It has to include {pos}, and I don't see one on your side that works for us."),
      v('tx.need.sr2', "Trouble with {target} is the hole he leaves. I'd need {pos} back in the deal, and you don't have a fit."),
    ],
  },
  yourCap: {
    shark: [
      v('tx.cap.sh1', "I'd move {target} tomorrow. He carries {cap} and you can't fit it. Clear the room and call me back."),
      v('tx.cap.sh2', "{target} is yours if you can take {cap} on your cap. You can't today. Fix that first."),
    ],
    stone: [
      v('tx.cap.st1', '{target} is available. His cap hit is {cap}. You do not have the room.'),
      v('tx.cap.st2', 'You cannot fit {target} at {cap}. Make room, then ask.'),
    ],
    straight: [
      v('tx.cap.sr1', "I'd move {target}, but he carries {cap} and you don't have the cap room. Clear some space and we can talk price."),
      v('tx.cap.sr2', "{target} could be had. The trouble is on your side: {cap} doesn't fit under your cap as it stands."),
    ],
  },
  noMatch: {
    shark: [
      v('tx.nomatch.sh1', "I'd move {target}, but you can't afford him. It's {size} and I don't see it on your side."),
      v('tx.nomatch.sh2', "{target} is for sale. Not at your prices. I'd want {size}, and you don't have it to give."),
    ],
    stone: [
      v('tx.nomatch.st1', '{target} is available. The price is {size}. You do not have it.'),
      v('tx.nomatch.st2', 'I would listen on {target}. Nothing in your organisation gets there. It takes {size}.'),
    ],
    straight: [
      v('tx.nomatch.sr1', "I'd move {target}, but I've been through your group and I can't make it work. It would take {size}."),
      v('tx.nomatch.sr2', "{target} could be had for {size}. I don't see that in what you can send me right now."),
    ],
  },
  noTrade: {
    shark: [
      v('tx.ntc.sh1', "{target} has a no-trade clause and he likes it here. Can't help you."),
      v('tx.ntc.sh2', "I'd listen, but {target} holds a no-trade clause. He isn't waiving it."),
    ],
    stone: [
      v('tx.ntc.st1', '{target} has a no-trade clause. No.'),
      v('tx.ntc.st2', 'No-trade clause on {target}. It is not my call.'),
    ],
    straight: [
      v('tx.ntc.sr1', "{target} has a no-trade clause, and he hasn't given me any reason to think he'd waive it. That one's a no."),
      v('tx.ntc.sr2', "Can't do it. {target} holds a no-trade clause."),
    ],
  },
  justSigned: {
    shark: [
      v('tx.signed.sh1', "We just signed {target}. First year of the deal. Ask me again next summer."),
      v('tx.signed.sh2', "{target}? The ink's still wet on his contract. No."),
    ],
    stone: [
      v('tx.signed.st1', '{target} is in the first year of his deal here. No.'),
      v('tx.signed.st2', 'We signed {target} to keep him. Not this season.'),
    ],
    straight: [
      v('tx.signed.sr1', "We only just committed to {target}. I'm not moving a man in the first year of the contract I gave him."),
      v('tx.signed.sr2', "No on {target}. He signed here a few months ago and I gave him my word with it."),
    ],
  },
  cornerstone: {
    shark: [
      v('tx.corner.sh1', "{target}? No. We're building around him. Next name."),
      v('tx.corner.sh2', "Everybody asks about {target}. Everybody gets the same answer. He's ours."),
    ],
    stone: [
      v('tx.corner.st1', '{target} is not available.'),
      v('tx.corner.st2', 'No. {target} is who we build around.'),
    ],
    straight: [
      v('tx.corner.sr1', "{target} isn't for sale. He's the player we're building around, and a package doesn't change that."),
      v('tx.corner.sr2', "I'll save you the time: {target} stays. If he ever went it would be for a player just like him."),
    ],
  },
  winNowCore: {
    shark: [
      v('tx.win.sh1', "We're trying to win this spring and {target} is in the middle of it. Nobody you have steps into his job. No."),
      v('tx.win.sh2', "{target} plays too big a part here this year. Picks don't help me in April, and you've got no player who replaces him."),
    ],
    stone: [
      v('tx.win.st1', '{target} is not available this season. We are trying to win.'),
      v('tx.win.st2', 'No. {target} only leaves for a player who does his job, and you do not have one.'),
    ],
    straight: [
      v('tx.win.sr1', "We think we can win this year, and {target} is a big part of why. I'd only move him for a player who does his job, and I don't see that man on your roster."),
      v('tx.win.sr2', "Not this season. {target} is in our plans for the spring. Ask me again in the summer."),
    ],
  },
  again: {
    shark: [
      v('tx.again.sh1', "You asked me about {target} already. {recap} Nothing's changed."),
      v('tx.again.sh2', "Same answer as last time on {target}. {recap}"),
    ],
    stone: [
      v('tx.again.st1', 'Same answer on {target}. {recap}'),
      v('tx.again.st2', 'I told you. {recap}'),
    ],
    straight: [
      v('tx.again.sr1', "Nothing new on {target} since you last asked. {recap}"),
      v('tx.again.sr2', "My answer on {target} is the same one. {recap}"),
    ],
  },
  closed: {
    shark: [v('tx.closed.sh1', "Market's shut. Call me when it opens and we'll talk about {target}.")],
    stone: [v('tx.closed.st1', 'Nothing can be done on {target} until the market opens.')],
    straight: [v('tx.closed.sr1', "We can't do anything on {target} right now. The market is closed.")],
  },
}

/** The GM's own text, first. */
const MINE: ContentVariant[] = [
  v('tx.me.1', 'What would it take to get {target}?'),
  v('tx.me.2', 'Is {target} available? What are you looking for?'),
  v('tx.me.3', 'Would you move {target}? What would you want back?'),
]
const MINE_AGAIN: ContentVariant[] = [
  v('tx.me.a1', 'Any movement on {target}?'),
  v('tx.me.a2', 'Still thinking about {target}. Has the price changed?'),
]

/** What the user's GM types. */
export function enquiryText(target: string, again: boolean, key: string): string {
  return renderStable(again ? MINE_AGAIN : MINE, {}, `${key}#me`, { target })
}

/** What the rival GM types back. */
export function replyText(kind: TextKind, persona: TalkPersona, slots: TextSlots, key: string): string {
  const filled: Record<string, string> = {
    target: slots.target,
    ask: slots.ask ?? '',
    named: slots.named ?? '',
    ask2: slots.ask2 ?? '',
    named2: slots.named2 ?? '',
    size: slots.size ?? '',
    recap: slots.recap ?? '',
    pos: slots.pos ?? '',
    cap: slots.cap ?? '',
  }
  const text = renderStable(POOLS[kind][persona], {}, `${key}#${kind}`, filled)
  // A slot filled with a lower-case class can open a sentence.
  return text.replace(/(^|[.!?]\s+)([a-z])/g, (_m, a: string, b: string) => `${a}${b.toUpperCase()}`)
}

/* ───────────────────── the assistant GM reports back ─────────────────────
 * "Shop him around": your assistant GM calls round and texts what came back.
 * Clipped and practical; the offers themselves are real paper on the desk.
 */

/** The lowest value a thin league's block drops to (see Career.blockRows). */
export const BLOCK_FLOOR_VALUE = 2

/** The thread id of the assistant GM's own texts. */
export const AGM_THREAD = 'agm'
/** A "month" of shopping, in season days. */
export const SHOP_MONTH_DAYS = 30
/** Rounds of calls on one man inside a month that cost nothing. */
export const SHOP_FREE_ROUNDS = 2
/** Morale lost by a man shopped past the free rounds (0-100 scale), each time. */
export const SHOP_REPEAT_MORALE = 3

/** Why nobody bid, most telling first. Each is a fact the caller measured. */
export type NoTakersReason = 'contract' | 'age' | 'cap' | 'yourCap' | 'position' | 'nothing'

export interface ShopReportFacts {
  name: string
  /** One line per offer, best first: "Detroit: Anton Lundell and a 2028 second-round pick". */
  offers: string[]
  /** When no offers: why. */
  reason?: NoTakersReason
  /** "$6.5 million", "2 more years", "34", "on the blue line", for the reason. */
  cap?: string
  term?: string
  age?: string
  where?: string
  /** How many clubs liked him and could not fit him (reason 'cap'). */
  clubs?: number
  /** How many times his name has gone out in the last month, this one included. */
  timesThisMonth: number
  /** True when this round cost a little with the man himself (third time on). */
  cost: boolean
  /** Who passed and why, counted by the calls themselves (docs/VALUE.md §6). */
  passes?: { noRole: number; seller: number; cap: number; price: number }
  /** He is in the farm or held rights, not on the NHL roster. */
  farm?: boolean
}

const SHOP_HEAD_ONE: ContentVariant[] = [
  v('sh.one.1', 'One club came back on {name}.'),
  v('sh.one.2', 'I called round on {name}. One real offer.'),
  v('sh.one.3', 'One bite on {name}.'),
]
const SHOP_HEAD_MANY: ContentVariant[] = [
  v('sh.many.1', '{n} clubs came back on {name}. Best first.'),
  v('sh.many.2', 'I called round on {name}. {n} offers, best one on top.'),
  v('sh.many.3', '{n} offers for {name}, in the order I would take them.'),
]
const SHOP_TAIL: ContentVariant[] = [
  v('sh.tail.1', 'They are on your desk. Take one, counter it or pass.'),
  v('sh.tail.2', 'All of it is on your desk to accept, counter or decline.'),
  v('sh.tail.3', 'The paper is on your desk.'),
]
const SHOP_NONE: Record<NoTakersReason, ContentVariant[]> = {
  contract: [
    v('sh.none.con1', 'Nobody bit on {name}. It is the contract: {cap} for {term}, and no club wants to carry it.'),
    v('sh.none.con2', 'No takers for {name}. Every call ended at the same place, {cap} for {term}.'),
  ],
  age: [
    v('sh.none.age1', 'Nobody bit on {name}. At {age}, clubs do not see enough hockey left in him to pay for it.'),
    v('sh.none.age2', 'No takers for {name}. He is {age}, and nobody is giving up an asset for what is left.'),
  ],
  cap: [
    v('sh.none.cap1', 'No offers for {name}. {clubs} liked him and could not fit {cap} under the cap.'),
    v('sh.none.cap2', 'Nobody could make {name} work. The interest was there; the cap room for {cap} was not.'),
  ],
  yourCap: [
    v('sh.none.our1', 'Nothing I can bring you on {name}. What came back would have put us over the cap.'),
    v('sh.none.our2', 'Clubs wanted {name}, but every package had more money coming back than we can fit.'),
  ],
  position: [
    v('sh.none.pos1', 'Nobody bit on {name}. No club has a job open {where} right now.'),
    v('sh.none.pos2', 'No takers for {name}. Everybody I called is full {where}.'),
  ],
  nothing: [
    v('sh.none.any1', 'A few clubs listened on {name}. None would put up anything worth bringing you.'),
    v('sh.none.any2', 'No offers for {name}. There was interest, but nobody would part with a real piece for him.'),
  ],
}
const SHOP_WARN: ContentVariant[] = [
  v('sh.warn.1', 'That is twice this month his name has gone out. Once more and he hears about it.'),
  v('sh.warn.2', 'Second round of calls on him this month. A third and it gets back to him.'),
]
const SHOP_COST: ContentVariant[] = [
  v('sh.cost.1', 'That is {times} times this month. {name} has heard, and it has cost us a little with him.'),
  v('sh.cost.2', '{name} knows we keep shopping him. {times} times in a month. He is not happy about it.'),
]

const TIMES = ['', 'once', 'twice', 'three', 'four', 'five', 'six']

const clubsWord = (n: number): string => (n === 1 ? 'one club' : n === 2 ? 'two clubs' : n === 3 ? 'three clubs' : `${n} clubs`)

/**
 * Who passed, in one plain line: the clubs with no job for him, the sellers,
 * the ones without the cap room, the ones who would not meet the price.
 * Empty when nobody passed for a reason worth saying.
 */
export function passLine(p: { noRole: number; seller: number; cap: number; price: number }): string {
  const bits: string[] = []
  if (p.price > 0) bits.push(`${clubsWord(p.price)} would not meet the price`)
  if (p.cap > 0) bits.push(`${clubsWord(p.cap)} had no cap room for him`)
  if (p.seller > 0) bits.push(`${clubsWord(p.seller)} ${p.seller === 1 ? 'is' : 'are'} selling, not buying`)
  if (p.noRole > 0) bits.push(`${clubsWord(p.noRole)} had no job for him`)
  if (bits.length === 0) return ''
  const list = bits.length === 1 ? bits[0]! : `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]!}`
  return `Passed: ${list}.`
}

/** What the GM types to his assistant. */
export function shopRequestText(name: string, key: string): string {
  return renderStable([
    v('sh.me.1', 'Shop {name} around. See what comes back.'),
    v('sh.me.2', 'Call round on {name}. I want to know what he is worth.'),
    v('sh.me.3', 'Put {name} out there and tell me who bites.'),
  ], {}, `${key}#me`, { name })
}

/** The assistant GM's report: the offers best first, or why there are none,
 *  and (only when it applies) what shopping him again has cost. */
export function shopReportText(f: ShopReportFacts, key: string): string {
  const slots: Record<string, string> = {
    name: f.name,
    n: String(f.offers.length),
    cap: f.cap ?? '',
    term: f.term ?? '',
    age: f.age ?? '',
    where: f.where ?? '',
    clubs: f.clubs === 1 ? 'One club' : `${f.clubs ?? 0} clubs`,
    times: TIMES[f.timesThisMonth] ?? String(f.timesThisMonth),
  }
  const parts: string[] = []
  if (f.offers.length > 0) {
    parts.push(renderStable(f.offers.length === 1 ? SHOP_HEAD_ONE : SHOP_HEAD_MANY, {}, `${key}#h`, slots))
    for (const o of f.offers) parts.push(`${o}.`)
    parts.push(renderStable(SHOP_TAIL, {}, `${key}#t`, slots))
  } else {
    parts.push(renderStable(SHOP_NONE[f.reason ?? 'nothing'], {}, `${key}#n`, slots))
  }
  const passed = f.passes ? passLine(f.passes) : ''
  if (passed) parts.push(passed)
  if (f.cost) parts.push(renderStable(SHOP_COST, {}, `${key}#c`, slots))
  else if (f.timesThisMonth === 2) parts.push(renderStable(SHOP_WARN, {}, `${key}#w`, slots))
  return parts.join('\n')
}

/** Every reply template, for the tests (no unfilled slot, no banned tell). */
export const TRADE_TEXT_POOLS: Readonly<Record<TextKind, Record<TalkPersona, ContentVariant[]>>> = POOLS

/**
 * How big a price is, in words, when the buyer cannot pay it. `firsts` is the
 * man's value on the seller's book divided by what a mid first is worth there:
 * the same pick currency the rest of the desk talks in.
 */
export function priceSizeWords(firsts: number): string {
  if (firsts < 0.25) return 'a late pick'
  if (firsts < 0.5) return 'a mid-round pick'
  if (firsts < 0.85) return 'a second'
  if (firsts < 1.3) return 'a first'
  if (firsts < 1.9) return 'a first and a real prospect'
  if (firsts < 2.8) return 'two firsts and a real prospect'
  return 'a top-six player and a first on top'
}
