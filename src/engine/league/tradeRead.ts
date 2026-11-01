/**
 * Your assistant GM's read of a trade you are building, and the deal desk's
 * one-line market verdict — in words, never percentages.
 *
 * Owner rule (2026-10-31): "i dont want percentages in the suggestion from
 * assistant gm". A GM does not tell his boss "you come out 23% ahead"; he says
 * "we win this on paper, and that's exactly why Buffalo won't take it". The
 * engine still owns every number (the bands below are computed from the same
 * package judgement the AI decides with); this module only chooses the words.
 *
 * Every line is selected with `pickStable` keyed by the package, so the read is
 * consistent while the GM looks at one deal and varies across deals.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable } from '@engine/story/prose'

export type ReadTone = 'love' | 'good' | 'fair' | 'caution' | 'lopsided'

/** The one fact that decides the read, when one does — most important first. */
export type ReadReason =
  /** Their best player leaving is part of their core; our package is no match. */
  | 'theirCore'
  /** We are offering several pieces for one clearly better player. */
  | 'quantity'
  /** One of our pieces would not crack their lineup. */
  | 'noRole'
  /** We would be asked to take on a bad contract. */
  | 'deadMoney'
  /** We would be moving one of our own core pieces. */
  | 'ourCore'

export interface ReadFacts {
  tone: ReadTone
  reason?: ReadReason
  /** The partner club's name ("Buffalo Sabres"). */
  team: string
  /** Their best player in the deal, when there is one. */
  target?: string
  /** The piece the reason is about (a no-role body, our core man, the contract). */
  piece?: string
}

const VERDICT: Record<ReadTone, ContentVariant[]> = {
  love: [
    { id: 'agm.v.love1', text: 'If they say yes to this, we are robbing them.' },
    { id: 'agm.v.love2', text: 'On paper we walk away with the better of this by a distance.' },
    { id: 'agm.v.love3', text: 'This is a big win for us on paper. Too big, probably.' },
    { id: 'agm.v.love4', text: 'We get the best thing in this deal and give up very little for it.' },
  ],
  good: [
    { id: 'agm.v.good1', text: 'Good value on our end. I like this one.' },
    { id: 'agm.v.good2', text: 'We come out a bit ahead here.' },
    { id: 'agm.v.good3', text: 'I would take this. We get the better of it without gouging them.' },
    { id: 'agm.v.good4', text: 'Leans our way. Not a robbery, but a good day.' },
  ],
  fair: [
    { id: 'agm.v.fair1', text: 'Fair hockey trade. It comes down to whether he fits our room.' },
    { id: 'agm.v.fair2', text: 'About even. Nobody wins this one on paper.' },
    { id: 'agm.v.fair3', text: 'Even money. The question is fit, not value.' },
    { id: 'agm.v.fair4', text: 'Square deal. I could sell it to the owner either way.' },
  ],
  caution: [
    { id: 'agm.v.caution1', text: 'We would be paying a premium here. Defensible if you really want him.' },
    { id: 'agm.v.caution2', text: 'We give up more than we get. Fine if he is the piece we are missing.' },
    { id: 'agm.v.caution3', text: 'That is an overpay, boss. Not a crazy one.' },
    { id: 'agm.v.caution4', text: 'They win this one on paper. Make sure he is worth it to us.' },
  ],
  lopsided: [
    { id: 'agm.v.lop1', text: 'That is a steep overpay. I would pull back before we regret it.' },
    { id: 'agm.v.lop2', text: 'We are giving them the better end of this by a long way. I would not send that.' },
    { id: 'agm.v.lop3', text: 'Too much, boss. Nobody would ask us for all of that.' },
    { id: 'agm.v.lop4', text: 'They would take this before you hung up. That should tell you something.' },
  ],
}

const REASON: Record<ReadReason, ContentVariant[]> = {
  theirCore: [
    { id: 'agm.r.core1', text: 'But {target} is part of their core, and {team} will want a player of his class back, not a pile.' },
    { id: 'agm.r.core2', text: '{team} will not move {target} for pieces. They build around guys like him.' },
    { id: 'agm.r.core3', text: 'Problem is {target}. He plays a big role there, and nothing in our package replaces him.' },
  ],
  quantity: [
    { id: 'agm.r.qty1', text: 'Thing is, we are offering quantity for quality. {team} will want one piece in {target}\'s class, not three below it.' },
    { id: 'agm.r.qty2', text: 'Adding more bodies will not get us {target}. The deal has to be led by somebody close to him.' },
    { id: 'agm.r.qty3', text: 'It adds up on a spreadsheet, but no GM swaps {target} for a handful of spare parts.' },
  ],
  noRole: [
    { id: 'agm.r.role1', text: '{piece} would not crack their lineup, so to {team} he is a roster spot, not an asset.' },
    { id: 'agm.r.role2', text: 'They have no job for {piece}. He counts for close to nothing on their side.' },
    { id: 'agm.r.role3', text: 'Do not count on {piece} moving the needle. {team} would be waiving somebody to fit him.' },
  ],
  deadMoney: [
    { id: 'agm.r.dead1', text: '{piece}\'s contract is dead money to anyone else. Expect {team} to charge us for taking it.' },
    { id: 'agm.r.dead2', text: 'They will see {piece} as a cap dump, and cap dumps cost a pick.' },
    { id: 'agm.r.dead3', text: 'Nobody takes {piece} at that number for free. Budget a sweetener.' },
  ],
  ourCore: [
    { id: 'agm.r.ours1', text: 'And remember {piece} is one of ours that we build around. The room will notice.' },
    { id: 'agm.r.ours2', text: 'We would be moving {piece}, and he is part of our core. Make sure that is the plan.' },
    { id: 'agm.r.ours3', text: 'Just know that {piece} leaving opens a hole in our lineup we would have to fill.' },
  ],
}

/** The AGM's read, one or two sentences. */
export function agmTradeRead(facts: ReadFacts, key: string): string {
  const slots = { team: facts.team, target: facts.target ?? 'him', piece: facts.piece ?? 'him' }
  const verdict = renderStable(VERDICT[facts.tone], {}, `${key}#v`, slots)
  // A blocking reason replaces a rosy verdict: "we rob them on paper" is no
  // help when the deal cannot happen, and saying it first reads as a yes.
  if (facts.reason === 'theirCore' || facts.reason === 'quantity') {
    const lead = facts.tone === 'love' || facts.tone === 'good'
      ? renderStable(ON_PAPER, {}, `${key}#p`, slots)
      : verdict
    return `${lead} ${renderStable(REASON[facts.reason], {}, `${key}#r`, slots)}`
  }
  return facts.reason ? `${verdict} ${renderStable(REASON[facts.reason], {}, `${key}#r`, slots)}` : verdict
}

/** Lead-in when the paper says yes and the hockey says no. */
const ON_PAPER: ContentVariant[] = [
  { id: 'agm.p.1', text: 'On paper we come out ahead.' },
  { id: 'agm.p.2', text: 'The numbers like it for us.' },
  { id: 'agm.p.3', text: 'It looks good for us on a spreadsheet.' },
]

export type MarketVerdict = 'fair' | 'overpay' | 'fleece' | 'empty'

const MARKET: Record<Exclude<MarketVerdict, 'empty'>, Record<'mild' | 'wide', ContentVariant[]>> = {
  fair: {
    mild: [
      { id: 'mk.fair1', text: 'Even value on paper.' },
      { id: 'mk.fair2', text: 'About even on paper.' },
    ],
    wide: [{ id: 'mk.fairw', text: 'Even value on paper.' }],
  },
  fleece: {
    mild: [
      { id: 'mk.fl1', text: 'Leans your way on paper.' },
      { id: 'mk.fl2', text: 'You get a little the better of it on paper.' },
    ],
    wide: [
      { id: 'mk.flw1', text: 'Clearly in your favour on paper.' },
      { id: 'mk.flw2', text: 'A big win for you on paper.' },
    ],
  },
  overpay: {
    mild: [
      { id: 'mk.op1', text: 'You pay a little over on paper.' },
      { id: 'mk.op2', text: 'Leans their way on paper.' },
    ],
    wide: [
      { id: 'mk.opw1', text: 'A clear overpay on paper.' },
      { id: 'mk.opw2', text: 'You give up a lot more than you get on paper.' },
    ],
  },
}

/** The desk's one-line market read. `wide` = a gap well past a sweetener. */
export function marketLineFor(verdict: MarketVerdict, wide: boolean, key: string): string {
  if (verdict === 'empty') return 'Add players or picks to both sides to see the balance.'
  return renderStable(MARKET[verdict][wide ? 'wide' : 'mild'], {}, `${key}#m`, {})
}

/**
 * The deal desk's headline: what the package is worth to THIS partner on its
 * own book (judgePackages gain vs loss), capped by the projected answer so the
 * two never disagree. From the user's chair: short of their price, close, fair,
 * or paying over.
 */
export type DeskVerdict = 'wellShort' | 'short' | 'close' | 'fair' | 'overpay' | 'empty'

export function deskVerdictFor(
  theyGet: number,
  theyGive: number,
  partnerVerdict: 'accept' | 'counter' | 'reject' | 'blocked' | 'empty',
  /** Your AGM's misjudgement of their book, as a ratio multiplier (1 = exact).
   *  The desk is your staff's read, not the other club's price list: near a
   *  boundary the state can land a step either side of the truth. */
  misread = 1,
): DeskVerdict {
  // Nothing of value coming back from them (or a contract they are glad to
  // shed) reads as an overpay on the book — still capped by the answer below.
  const r = (theyGive <= 0 ? (theyGet > 0 ? Infinity : 0) : theyGet / theyGive) * misread
  let v: DeskVerdict = r >= 1.3 ? 'overpay' : r >= 1.0 ? 'fair' : r >= 0.88 ? 'close' : r >= 0.7 ? 'short' : 'wellShort'
  // The projected answer is the cap: a no is never better than "short", a
  // counter never better than "close", a yes never worse than "fair".
  if (partnerVerdict === 'reject' || partnerVerdict === 'blocked') {
    if (v === 'overpay' || v === 'fair' || v === 'close') v = 'short'
  } else if (partnerVerdict === 'counter') {
    if (v === 'overpay' || v === 'fair') v = 'close'
  } else if (partnerVerdict === 'accept') {
    if (v === 'close' || v === 'short' || v === 'wellShort') v = 'fair'
  }
  return v
}

const DESK: Record<Exclude<DeskVerdict, 'empty'>, ContentVariant[]> = {
  wellShort: [
    { id: 'dk.ws1', text: 'Well short of what {team} would want.' },
    { id: 'dk.ws2', text: 'Nowhere near the price {team} would want.' },
  ],
  short: [
    { id: 'dk.s1', text: 'Short of what {team} would want.' },
    { id: 'dk.s2', text: 'Not enough for {team} yet.' },
  ],
  close: [
    { id: 'dk.c1', text: 'Close. {team} would likely come back with a counter.' },
    { id: 'dk.c2', text: 'Near the price {team} would want. Expect them to ask for a little more.' },
  ],
  fair: [
    { id: 'dk.f1', text: 'A fair price for {team}.' },
    { id: 'dk.f2', text: 'About what {team} would want for it.' },
  ],
  overpay: [
    { id: 'dk.o1', text: 'You\'re paying {team} more than they would ask.' },
    { id: 'dk.o2', text: 'An overpay. {team} would take this in a heartbeat.' },
  ],
}

export function deskLineFor(v: DeskVerdict, team: string, key: string): string {
  if (v === 'empty') return marketLineFor('empty', false, key)
  return renderStable(DESK[v], {}, `${key}#d`, { team })
}

/** How the partner's book differs from the market, in words. */
export function lensLineFor(team: string, stance: string, delta: number): string {
  const a = Math.abs(delta)
  if (a < 0.06) return `${team} are ${stance}. They see your side about the way the market does.`
  const dir = delta > 0 ? 'above' : 'below'
  if (a < 0.2) return `${team} are ${stance}. They rate your side a little ${dir} the market.`
  return `${team} are ${stance}. They rate your side well ${dir} what the market would.`
}
