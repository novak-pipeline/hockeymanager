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

/** How the deal looks for US on paper: love = we win big … lopsided = we overpay badly. */
export type ReadTone = 'love' | 'good' | 'fair' | 'caution' | 'lopsided'

/**
 * What the assistant GM expects the other GM to SAY. The read is written for
 * this answer, so the words can never promise a yes the chip beside them
 * denies (owner report 2026-12-06: "Too much, boss. Nobody would ask us for
 * all of that" printed over "They'd reject"). Absent only when there is no
 * answer to project (the market is closed): then he talks about paper alone.
 */
export type ReadAnswer = 'accept' | 'counter' | 'reject'

/**
 * Why a no is a no, when a RULE decides it rather than the price. These are
 * `evaluateProposal`'s own codes, passed through; the read never re-derives
 * the rule.
 */
export type ReadBlock =
  /** The package is not led by quality: late picks and spare bodies. */
  | 'class'
  /** Their man is a cornerstone: only a player of his class brings him back. */
  | 'cornerstone'
  /** A contender's core piece: nothing that helps them now is coming back. */
  | 'winNowCore'
  /** He is in the first season of a long deal they gave him. */
  | 'justSigned'
  /** Their signed young regular, for a pending free agent of ours. */
  | 'rental'

/** A practical aside about OUR side of the deal — most important first. */
export type ReadNote =
  /** We would be sending a signed young regular for a pending free agent. */
  | 'youngForRental'
  /** We would be sending a contract nobody takes for free. */
  | 'deadMoney'
  /** The same, and we could still keep part of his salary. */
  | 'deadMoneyKeep'
  /** One of our pieces would not crack their lineup. */
  | 'noRole'
  /** We would be moving one of our own core pieces. */
  | 'ourCore'

export interface ReadFacts {
  tone: ReadTone
  answer?: ReadAnswer
  block?: ReadBlock
  note?: ReadNote
  /** A hard fact that ends it (their cap, a no-trade clause, a gutted
   *  position), in the other GM's own sentence. Said in place of a rule. */
  fact?: string
  /** The partner club's name ("Buffalo Sabres"). */
  team: string
  /** Their best player in the deal, when there is one. */
  target?: string
  /** The piece the note is about (a no-role body, our core man, the contract). */
  piece?: string
}

type ToneBand = 'ahead' | 'even' | 'over'
const bandOf = (t: ReadTone): ToneBand => (t === 'love' || t === 'good' ? 'ahead' : t === 'fair' ? 'even' : 'over')

/** No answer to project: he talks about the paper and nothing else. */
const PAPER: Record<ReadTone, ContentVariant[]> = {
  love: [
    { id: 'agm.v.love2', text: 'On paper we walk away with the better of this by a distance.' },
    { id: 'agm.v.love4', text: 'We get the best thing in this deal and give up very little for it.' },
    { id: 'agm.v.love5', text: 'A big win for us on paper.' },
  ],
  good: [
    { id: 'agm.v.good1', text: 'Good value on our end. I like this one.' },
    { id: 'agm.v.good2', text: 'We come out a bit ahead here.' },
    { id: 'agm.v.good4', text: 'Leans our way. Not a robbery, but a good day.' },
  ],
  fair: [
    { id: 'agm.v.fair1', text: 'Fair hockey trade. It comes down to whether he fits our room.' },
    { id: 'agm.v.fair2', text: 'About even. Nobody wins this one on paper.' },
    { id: 'agm.v.fair3', text: 'Even money. The question is fit, not value.' },
  ],
  caution: [
    { id: 'agm.v.caution1', text: 'We would be paying a premium here. Defensible if you really want him.' },
    { id: 'agm.v.caution2', text: 'We give up more than we get. Fine if he is the piece we are missing.' },
    { id: 'agm.v.caution3', text: 'That is an overpay, boss. Not a crazy one.' },
  ],
  lopsided: [
    { id: 'agm.v.lop1', text: 'That is a steep overpay. I would pull back before we regret it.' },
    { id: 'agm.v.lop2', text: 'We are giving them the better end of this by a long way. I would not send that.' },
    { id: 'agm.v.lop5', text: 'We pay far more than he is worth on paper.' },
  ],
}

/** He expects a YES. Every line here is true only if they take it. */
const YES: Record<ReadTone, ContentVariant[]> = {
  love: [
    { id: 'agm.y.love1', text: 'They take this, and we are robbing them.' },
    { id: 'agm.y.love2', text: 'We win this by a distance on paper, and I think they say yes anyway.' },
    { id: 'agm.y.love3', text: 'We get the best thing in the deal and give up very little. Send it today.' },
    { id: 'agm.y.love4', text: 'Big win for us, and they will sign it. Send it before they look twice.' },
  ],
  good: [
    { id: 'agm.y.good1', text: 'Good value on our end, and I think they take it.' },
    { id: 'agm.y.good2', text: 'We come out a bit ahead here. I would send it.' },
    { id: 'agm.y.good3', text: 'Leans our way without gouging them. That is a deal they can say yes to.' },
    { id: 'agm.y.good4', text: 'I like this one. They get enough to say yes.' },
  ],
  fair: [
    { id: 'agm.y.fair1', text: 'Fair hockey trade, and I think they see it the same way.' },
    { id: 'agm.y.fair2', text: 'About even, and they take even.' },
    { id: 'agm.y.fair3', text: 'Square deal. I expect a yes.' },
    { id: 'agm.y.fair4', text: 'Even money. Nothing in it for either side to argue about.' },
  ],
  caution: [
    { id: 'agm.y.caution1', text: 'We are paying a premium here. They take it. Make sure he is worth it to us.' },
    { id: 'agm.y.caution2', text: 'They win this one on paper, so they say yes. Fine if he is the piece we are missing.' },
    { id: 'agm.y.caution3', text: 'That is an overpay, boss. Not a crazy one, and it gets him.' },
    { id: 'agm.y.caution4', text: 'We give up more than we get. It gets done. The question is whether we want it done.' },
  ],
  lopsided: [
    { id: 'agm.y.lop1', text: 'They would take this before you hung up. That should tell you something.' },
    { id: 'agm.y.lop2', text: 'Too much, boss. They would say yes to less than this.' },
    { id: 'agm.y.lop3', text: 'That is a steep overpay. They take it today and we regret it by spring.' },
    { id: 'agm.y.lop4', text: 'We are giving them the better end of this by a long way. Take something off before you send it.' },
  ],
}

/** He expects a COUNTER: close, and they will want a little more. */
const NEARLY: Record<ToneBand, ContentVariant[]> = {
  ahead: [
    { id: 'agm.c.ahead1', text: 'On paper we come out ahead, which is why they will ask for a little more.' },
    { id: 'agm.c.ahead2', text: 'The numbers like it for us. Expect them to come back wanting a sweetener.' },
    { id: 'agm.c.ahead3', text: 'We win it on paper. They are close to yes, not there.' },
  ],
  even: [
    { id: 'agm.c.even1', text: 'Close to even. They will want a little more before they say yes.' },
    { id: 'agm.c.even2', text: 'About square on paper, and they still come back asking for a bit on top.' },
    { id: 'agm.c.even3', text: 'Near enough that they pick up the phone. Not enough that they say yes.' },
  ],
  over: [
    { id: 'agm.c.over1', text: 'We are already paying over on paper, and they will still ask for more.' },
    { id: 'agm.c.over2', text: 'Paper says we overpay. Their book says not yet. They rate their man higher than the market does.' },
    { id: 'agm.c.over3', text: 'This costs us plenty already, and it is still a counter, not a yes.' },
  ],
}

/** He expects a NO on price alone: enough quality, not enough of it. */
const SHORT: Record<ToneBand, ContentVariant[]> = {
  ahead: [
    { id: 'agm.n.ahead1', text: 'We win this on paper, and that is exactly why {team} say no.' },
    { id: 'agm.n.ahead2', text: 'Good for us, not close for them. They value their side well above what we are sending.' },
    { id: 'agm.n.ahead3', text: 'I like it for us. They will not, and I cannot blame them.' },
  ],
  even: [
    { id: 'agm.n.even1', text: 'Even on paper, but not on their book. {team} want more than this.' },
    { id: 'agm.n.even2', text: 'Looks square to us. They rate their side higher than the market does, so it is a no.' },
    { id: 'agm.n.even3', text: 'Fair on a spreadsheet. Short of what {team} would take.' },
  ],
  over: [
    { id: 'agm.n.over1', text: 'We would be overpaying on paper and it still falls short of their price. I would walk away from this one.' },
    { id: 'agm.n.over2', text: 'They want more than the market says it is worth. Even this is not enough for them.' },
    { id: 'agm.n.over3', text: 'More than the market price, and still a no. That tells you how {team} rate their side.' },
  ],
}

/** Lead-in before a rule that blocks the deal, by how the paper looks. */
const BLOCK_LEAD: Record<ToneBand, ContentVariant[]> = {
  ahead: [
    { id: 'agm.p.1', text: 'On paper we come out ahead.' },
    { id: 'agm.p.2', text: 'The numbers like it for us.' },
    { id: 'agm.p.3', text: 'It looks good for us on a spreadsheet.' },
  ],
  even: [
    { id: 'agm.p.4', text: 'On paper it is about even.' },
    { id: 'agm.p.5', text: 'The numbers say fair.' },
    { id: 'agm.p.6', text: 'It adds up on a spreadsheet.' },
  ],
  over: [
    { id: 'agm.p.7', text: 'We would be sending a lot.' },
    { id: 'agm.p.8', text: 'That is plenty going out on paper.' },
    { id: 'agm.p.9', text: 'On paper we would be the ones overpaying.' },
  ],
}

/** Lead-in before a hard fact (cap, clause, roster) that ends the deal as built. */
const FACT_LEAD: ContentVariant[] = [
  { id: 'agm.f.1', text: 'It cannot happen as built.' },
  { id: 'agm.f.2', text: 'This one stops before the price does.' },
  { id: 'agm.f.3', text: 'Not as it stands.' },
]

const BLOCK: Record<ReadBlock, ContentVariant[]> = {
  class: [
    { id: 'agm.b.class1', text: 'It is the wrong kind of package, though. {team} will want {target} led by a first, a real prospect or a lineup player, not late picks and spare bodies.' },
    { id: 'agm.b.class2', text: 'More bodies will not get us {target}. The deal has to be led by real quality.' },
    { id: 'agm.b.class3', text: 'No GM swaps {target} for a handful of spare parts. Put a first or a real prospect at the front of it.' },
  ],
  cornerstone: [
    { id: 'agm.b.corner1', text: '{team} will not move {target} for a package. They build around him, and only a player of his class brings him back.' },
    { id: 'agm.b.corner2', text: '{target} is who they are building around. Picks and prospects do not get that call returned.' },
    { id: 'agm.b.corner3', text: 'None of it matters with {target}. He is their future, and it takes a player like him to get him.' },
  ],
  winNowCore: [
    { id: 'agm.b.win1', text: '{team} are going for it this year and {target} is in the middle of it. A man who can do his job has to go back the other way.' },
    { id: 'agm.b.win2', text: 'No contender weakens itself in a season it thinks it can win. For {target} it has to be a hockey trade, with a real lineup player going back.' },
    { id: 'agm.b.win3', text: 'They need {target} this spring. Whatever else is in it, a player who helps them now has to go back.' },
  ],
  justSigned: [
    { id: 'agm.b.signed1', text: '{target} is in the first year of a new deal there. They did not sign him to move him.' },
    { id: 'agm.b.signed2', text: 'They only just committed to {target}. Nobody trades a man in the first season of a long contract.' },
    { id: 'agm.b.signed3', text: 'Wrong year to ask about {target}. His new deal there has barely started.' },
  ],
  rental: [
    { id: 'agm.b.rent1', text: '{target} is young and signed, and we are sending a man whose deal is up. {team} want more back that they can keep.' },
    { id: 'agm.b.rent2', text: 'Nobody gives up {target} for a rental. It takes a signed player, a real prospect or high picks.' },
    { id: 'agm.b.rent3', text: 'If our man walks in July, {team} have nothing left for {target}. They need more in it that lasts.' },
  ],
}

const NOTE: Record<ReadNote, ContentVariant[]> = {
  youngForRental: [
    { id: 'agm.r.rent1', text: 'I would stop here, though. {piece} is young and signed, and the man coming back can leave this summer.' },
    { id: 'agm.r.rent2', text: 'We would lose {piece} for years to get a rental. Send them a pick instead.' },
    { id: 'agm.r.rent3', text: 'Keep {piece} out of it. He is under contract and we would be renting the man we get.' },
    { id: 'agm.r.rent4', text: 'If their man walks in July, we gave away {piece}. I would not do it.' },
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
  deadMoneyKeep: [
    { id: 'agm.r.keep1', text: 'It is {piece}\'s contract, not {piece}. Keep part of his salary and {team} look at this differently.' },
    { id: 'agm.r.keep2', text: 'At his full number {piece} is a cap dump. Either we keep some of the money or we add a pick.' },
    { id: 'agm.r.keep3', text: 'Nobody wants all of {piece}\'s deal. We can hold on to up to half of it, and that would help.' },
  ],
  ourCore: [
    { id: 'agm.r.ours1', text: 'And remember {piece} is one of ours that we build around. The room will notice.' },
    { id: 'agm.r.ours2', text: 'We would be moving {piece}, and he is part of our core. Make sure that is the plan.' },
    { id: 'agm.r.ours3', text: 'Just know that {piece} leaving opens a hole in our lineup we would have to fill.' },
  ],
}

/**
 * The AGM's read, one or two sentences, written for the answer he expects.
 *
 *  - a rule blocks it  → how the paper looks, then the rule (and nothing that
 *    reads as a yes);
 *  - he expects a no   → the gap, said from our chair;
 *  - a counter         → close, and they will ask for more;
 *  - a yes             → what we think of the price we are paying;
 * and, when the deal can happen, one practical aside about our own side.
 */
export function agmTradeRead(facts: ReadFacts, key: string): string {
  const slots = { team: facts.team, target: facts.target ?? 'him', piece: facts.piece ?? 'him' }
  const band = bandOf(facts.tone)
  const say = (pool: ContentVariant[], tag: string): string => renderStable(pool, {}, `${key}#${tag}`, slots)
  if (facts.answer === 'reject' && facts.block) return `${say(BLOCK_LEAD[band], 'p')} ${say(BLOCK[facts.block], 'b')}`
  if (facts.answer === 'reject' && facts.fact) return `${say(FACT_LEAD, 'f')} ${facts.fact}`
  const lead =
    facts.answer === 'accept' ? say(YES[facts.tone], 'y')
    : facts.answer === 'counter' ? say(NEARLY[band], 'c')
    : facts.answer === 'reject' ? say(SHORT[band], 'n')
    : say(PAPER[facts.tone], 'v')
  return facts.note ? `${lead} ${say(NOTE[facts.note], 'r')}` : lead
}

/** Every line the read can produce for an expected answer — for the tests that
 *  prove a "no" never sounds like a yes. */
export function agmReadPool(answer: ReadAnswer | 'none'): string[] {
  const all = (pools: ContentVariant[][]): string[] => pools.flat().map((v) => v.text)
  if (answer === 'accept') return all(Object.values(YES))
  if (answer === 'counter') return all(Object.values(NEARLY))
  if (answer === 'reject') return all([...Object.values(SHORT), ...Object.values(BLOCK_LEAD), ...Object.values(BLOCK), FACT_LEAD])
  return all(Object.values(PAPER))
}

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
export type DeskVerdict = 'wellShort' | 'short' | 'close' | 'fair' | 'overpay' | 'blocked' | 'empty'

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

const DESK: Record<Exclude<DeskVerdict, 'empty' | 'blocked'>, ContentVariant[]> = {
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
  if (v === 'empty' || v === 'blocked') return marketLineFor('empty', false, key)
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

/* ───────────────────────────── their needs ───────────────────────────── */

/** One of our pieces answers something they are short of (a player need). */
const NEED_MET: ContentVariant[] = [
  { id: 'agm.need.met1', text: 'They are looking for {need}. {piece} is one.' },
  { id: 'agm.need.met2', text: '{team} want {need}, and {piece} gives them that.' },
  { id: 'agm.need.met3', text: '{piece} fills a hole for them: {need}.' },
  { id: 'agm.need.met4', text: '{piece} is what they are short of, {need}. That counts for more with them than his value on paper.' },
]
/** They want futures (picks, young players) and that is what we are sending. */
const NEED_MET_FUTURES: ContentVariant[] = [
  { id: 'agm.need.fut1', text: '{team} want {need}, and that is what we are sending.' },
  { id: 'agm.need.fut2', text: 'This is the kind of return they are after: {need}.' },
  { id: 'agm.need.fut3', text: 'They are selling for {need}. We are offering the right currency.' },
]
/** Nothing we are sending is what they are shopping for. */
const NEED_OPEN: ContentVariant[] = [
  { id: 'agm.need.open1', text: 'Nothing here is what they are short of. {team} are looking for {need}.' },
  { id: 'agm.need.open2', text: 'It does not touch their need. They want {need}.' },
  { id: 'agm.need.open3', text: 'We are not solving anything for them. They are after {need}.' },
  { id: 'agm.need.open4', text: '{team} are shopping for {need}, and none of this is that.' },
]

/** The right player for the hole, but older than a rebuilding club wants. */
const NEED_TOO_OLD: ContentVariant[] = [
  { id: 'agm.need.old1', text: '{piece} plays the spot they need filled, but {team} want {need}. He is too old for their timeline.' },
  { id: 'agm.need.old2', text: 'They want {need}. {piece} is good enough, just a few years too old for a rebuild.' },
  { id: 'agm.need.old3', text: '{piece} would help {team} tonight. They are shopping for {need}, somebody who is there when they are good again.' },
]

export interface NeedsReadFacts {
  team: string
  /** Our pieces that answer one of their needs, most pressing need first. */
  met: Array<{ piece: string; need: string; futures: boolean }>
  /** Their needs nothing in the package answers, most pressing first (labels). */
  open: string[]
  /** A piece that would answer a need but for his age. */
  tooOld?: { piece: string; need: string }
}

/**
 * The assistant GM on whether the package addresses what the other club needs.
 * One sentence, or '' when there is nothing to say (nothing offered).
 */
export function agmNeedsLine(facts: NeedsReadFacts, key: string): string {
  const first = facts.met[0]
  if (first) {
    return renderStable(first.futures ? NEED_MET_FUTURES : NEED_MET, {}, `${key}#need`, { team: facts.team, need: first.need, piece: first.piece })
  }
  if (facts.tooOld) return renderStable(NEED_TOO_OLD, {}, `${key}#need`, { team: facts.team, ...facts.tooOld })
  if (facts.open.length === 0) return ''
  const need = facts.open.slice(0, 2).join(' or ')
  return renderStable(NEED_OPEN, {}, `${key}#need`, { team: facts.team, need, piece: '' })
}

/** Every needs line, for the tests. */
export function agmNeedsPool(): string[] {
  return [...NEED_MET, ...NEED_MET_FUTURES, ...NEED_OPEN, ...NEED_TOO_OLD].map((v) => v.text)
}

/* ───────────────────────── why they want more ───────────────────────── */

/**
 * WHY a club asks more than the market says (trading audit 2026-12-20: a fair
 * offer on market numbers is short on the partner's book, and the desk only
 * said how short). The reasons are the partner book's own terms
 * (`judgePackages`): it keeps a premium on its own man by his role, it counts
 * the best piece coming in at full value and the rest for much less, and a
 * man with no job on its roster is worth next to nothing to it. Words only,
 * never a number (owner rule).
 */
export interface WhyMoreFacts {
  team: string
  /** Their man leaving and what he is to them, when they price him above market. */
  keep?: { name: string; role: 'key' | 'core' | 'regular' }
  /** Several pieces going their way that they add up to less than the sum. */
  twoForOne?: { best: string }
  /** Our players who would have no job on their roster. */
  noJob?: string[]
}

const WHY_KEEP: Record<'key' | 'core' | 'regular', ContentVariant[]> = {
  key: [
    { id: 'agm.why.key1', text: '{team} rate {name} higher than the market does. He is one of the men they build around, and nobody sells that at the going rate.' },
    { id: 'agm.why.key2', text: 'To {team}, {name} is worth more than his market price. He is at the top of their lineup, and they would have to replace him.' },
  ],
  core: [
    { id: 'agm.why.core1', text: '{team} price {name} above the market. He is a core piece for them, and they charge for the hole he leaves.' },
    { id: 'agm.why.core2', text: '{name} plays a big role for {team}, so they want more than the market number to move him.' },
  ],
  regular: [
    { id: 'agm.why.reg1', text: '{team} want a little over market for {name}. He is a regular for them and they have to fill his spot.' },
  ],
}
const WHY_TWO_FOR_ONE: ContentVariant[] = [
  { id: 'agm.why.two1', text: 'Two pieces do not add up to one for them. They count {best} in full and the rest for a lot less.' },
  { id: 'agm.why.two2', text: 'They are paying for {best}. The rest is a throw-in to them, not half a player.' },
]
const WHY_NO_JOB: ContentVariant[] = [
  { id: 'agm.why.job1', text: '{name} would not have a job on their roster, so they barely count him.' },
  { id: 'agm.why.job2', text: 'They have no spot for {name}. A man they would not dress is worth little to them.' },
]

/** One or two sentences: the biggest reason first. Empty when there is none. */
export function agmWhyMoreLine(facts: WhyMoreFacts, key: string): string {
  const parts: string[] = []
  if (facts.keep) parts.push(renderStable(WHY_KEEP[facts.keep.role], {}, `${key}#why-keep`, { team: facts.team, name: facts.keep.name }))
  if (facts.twoForOne) parts.push(renderStable(WHY_TWO_FOR_ONE, {}, `${key}#why-two`, { best: facts.twoForOne.best }))
  else if (facts.noJob && facts.noJob.length > 0) {
    parts.push(renderStable(WHY_NO_JOB, {}, `${key}#why-job`, { name: facts.noJob[0]! }))
  }
  return parts.slice(0, 2).join(' ')
}

/** Every why line, for the tests. */
export function agmWhyMorePool(): string[] {
  return [...WHY_KEEP.key, ...WHY_KEEP.core, ...WHY_KEEP.regular, ...WHY_TWO_FOR_ONE, ...WHY_NO_JOB].map((v) => v.text)
}

/* ───────────────────────── what stops it, not the price ───────────────────────── */

/**
 * A deal-breaker is not a price (docs/VALUE.md §5; owner 2026-12-20: "the red
 * bar should say, they'd be over the cap"). When a rule ends the deal as
 * built, the desk headline names the rule and the bar is drawn as blocked; the
 * price read moves underneath as "price aside". Each kind is one of
 * `evaluateProposal`'s own codes (or our own cap), never re-derived here.
 */
export type DeskBlockKind =
  | 'cap' | 'yourCap' | 'shortG' | 'shortD' | 'shortF'
  | 'noTrade' | 'justSigned' | 'winNowCore' | 'cornerstone' | 'class' | 'rental'

const DESK_BLOCK: Record<DeskBlockKind, ContentVariant[]> = {
  cap: [
    { id: 'dk.b.cap1', text: '{team} would be over the cap. They need {money} cleared before this works.' },
    { id: 'dk.b.cap2', text: 'Over the cap for {team}. Take {money} back, or send less salary.' },
  ],
  yourCap: [
    { id: 'dk.b.ycap1', text: 'This puts you {money} over the cap. Clear that first.' },
    { id: 'dk.b.ycap2', text: 'You would be {money} over the cap. Send salary back or take less.' },
  ],
  shortG: [
    { id: 'dk.b.g1', text: '{team} won\'t leave themselves without a goalie.' },
    { id: 'dk.b.g2', text: '{team} won\'t give up their last goalie. A goalie has to come back.' },
  ],
  shortD: [
    { id: 'dk.b.d1', text: '{team} won\'t strip their blue line bare. A defenceman has to come back.' },
  ],
  shortF: [
    { id: 'dk.b.f1', text: '{team} won\'t leave themselves short up front. A forward has to come back.' },
  ],
  noTrade: [
    { id: 'dk.b.ntc1', text: '{name} has a no-trade clause. He has to waive it first.' },
  ],
  justSigned: [
    { id: 'dk.b.js1', text: '{name} just signed there. {team} won\'t move him this season.' },
  ],
  winNowCore: [
    { id: 'dk.b.wn1', text: '{team} won\'t sell {name} in a season they mean to win. A player who helps them now has to come back.' },
  ],
  cornerstone: [
    { id: 'dk.b.cs1', text: '{team} build around {name}. Only a player of his class gets him.' },
  ],
  rental: [
    { id: 'dk.b.rn1', text: '{team} won\'t move {name} for a rental. It takes a signed player, a real prospect or high picks.' },
  ],
  class: [
    { id: 'dk.b.cl1', text: '{team} want this led by a 1st, a real prospect or a lineup player. More pieces won\'t do it.' },
  ],
}

export function deskBlockLineFor(kind: DeskBlockKind, slots: { team: string; name?: string; money?: string }, key: string): string {
  return renderStable(DESK_BLOCK[kind], {}, `${key}#blk`, { team: slots.team, name: slots.name ?? 'He', money: slots.money ?? 'room' })
}

/** Every block headline, for the tests. */
export function deskBlockPool(): string[] {
  return Object.values(DESK_BLOCK).flat().map((v) => v.text)
}
