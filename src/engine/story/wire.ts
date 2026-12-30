/**
 * THE WIRE — what the AI front offices are actually doing (WORK-QUEUE item O).
 *
 * Before this, the Wire tab was eight stock GM lines ("We're in win-now mode")
 * that any club could have posted. Now every post reads the league's real state
 * and the trade AI's real plans, the way a well-connected insider would:
 *
 *  - RUMOURS from the league market's talks in progress (career
 *    `pendingLeagueDeals`). An insider hears some of them; his call ("close" or
 *    "far apart") reads the sim's truth through his own reliability, so he can be
 *    wrong. When the talk closes or dies, he follows up, and his season record
 *    (right/wrong) is printed with it.
 *  - WHO'S CHASING WHAT: a club that has asked about two or more men at one
 *    position in a week. Calls are real: talks the market opened plus the AI's
 *    calls about the GM's own players (the block's phone).
 *  - SHOPPING: the league block (a reason to move him, and the club's own price).
 *  - CAP TROUBLE: a club pinned to the ceiling, and the contracts it would move.
 *  - STALLED EXTENSIONS: an AI club's core man in his last year whose extension
 *    did not happen when it was due, and why (his camp wants July, or next
 *    season's books can't take it, or no offer).
 *  - THE BOARD: buyers and sellers by standings and the club's own direction.
 *
 * Fog of war: the Wire prints names, ages, positions, cap hits, terms,
 * standings, cap room and the club's stated needs. Never a rating. The talks'
 * hidden outcome is only ever read through an insider's reliability.
 *
 * Pure + deterministic: the career builds the fact snapshot, this module picks
 * and words the posts. Content picks go through the save's shared no-repeat
 * ledger (`pickFresh`), and every slot is a fact handed in.
 */
import type { ContentUse, ContentVariant } from './contentEngine'
import { renderTemplate } from './contentEngine'
import { capSentences, pickFresh, plural, prosaicList, stableSeed, theClub } from './prose'
import type { FeedAuthor } from './salience'

/* ────────────────────────── the accounts ────────────────────────── */

export interface WireInsider {
  id: string
  /** Surname, as his record line and follow-ups name him. */
  last: string
  /** Chance he hears about a given talk while it is live. */
  hear: number
  /** Chance his "close / far apart" call matches what the talks will do. */
  read: number
}

/** Two trade insiders with different habits: one hears less and is rarely
 *  wrong, the other hears everything and misses more. Their records are real. */
export const WIRE_INSIDERS: readonly WireInsider[] = [
  { id: 'tw:kowalczyk', last: 'Kowalczyk', hear: 0.3, read: 0.88 },
  { id: 'tw:delorme', last: 'Delorme', hear: 0.55, read: 0.64 },
]

export const CAPSHEET_ID = 'tw:capsheet'

export const WIRE_AUTHORS: Record<string, FeedAuthor> = {
  'tw:kowalczyk': {
    id: 'tw:kowalczyk', name: 'Dana Kowalczyk', handle: 'KowalczykTrades', kind: 'insider',
    outlet: 'The Trade Desk',
    bio: 'Trades and talks, front office to front office. Posts when it is real. Keeps a public record of every call.',
  },
  'tw:delorme': {
    id: 'tw:delorme', name: 'Ray Delorme', handle: 'DelormeOnHockey', kind: 'insider',
    outlet: 'Hockey Night Radio',
    bio: 'Hears everything, posts most of it. Ask him about his record and he will tell you, wins and misses.',
  },
  'tw:capsheet': {
    id: 'tw:capsheet', name: 'CapSheet', handle: 'CapSheet', kind: 'stats',
    outlet: 'cap & contracts',
    bio: 'Cap space, contracts and who has to move money. Numbers from the books, no rumours.',
  },
}

/* ────────────────────────── the facts in ────────────────────────── */

export type WireShape = 'rental' | 'prospectFor' | 'hockey' | 'goalie' | 'capDump' | 'pickSwap'
export type WireGroup = 'F' | 'D' | 'G'

export interface WirePlayerFacts {
  id: string
  name: string
  /** 'C' | 'LW' | 'RW' | 'D' | 'G' (or the position code the domain uses). */
  pos: string
  age: number
  salary: number
  years: number
  shoots?: 'L' | 'R'
}

export interface WireClubFacts {
  teamId: string
  name: string
  abbr: string
  city: string
  posture: 'contend' | 'retool' | 'rebuild'
  /** Playoff race: in a spot, by how much (points), games played and left. */
  inSpot: boolean
  gap: number
  pts: number
  gp: number
  gamesLeft: number
  cap: number
  capUsed: number
  /** The persona's own trigger for "has to clear money" (aiMarket.capSqueezed). */
  squeezed: boolean
  /** Contracts the club could move for room, biggest first (cap facts only). */
  movable: WirePlayerFacts[]
  /** The club's most pressing position need, in its own words ("a top-four defenceman"). */
  need?: { label: string; group: WireGroup }
}

export interface WireTalkFacts {
  id: string
  shape: WireShape
  sellerTeamId: string
  buyerTeamId: string
  /** The man the deal is about (the seller's piece). */
  main: WirePlayerFacts
  /** A player going back the other way, if any (a hockey trade). */
  back?: WirePlayerFacts
  /** True when the seller attaches a pick (a cap dump with a sweetener). */
  sweetener: boolean
  openedDay: number
  beatsToClose: number
  /** The sim's truth (willClose). Only ever read through an insider. */
  willClose: boolean
  /** Is this piece worth a post at all (a real trade chip)? */
  notable: boolean
}

export type WireBlockReason = 'unhappy' | 'capSqueeze' | 'expiring' | 'decline' | 'logjam'

export interface WireBlockFacts {
  player: WirePlayerFacts
  teamId: string
  reason: WireBlockReason
  /** He has asked his club for a trade. */
  asked?: boolean
  /** The club's price, in pick words ("a first-round pick"). */
  ask: string
  /** The rumour mill's heat on him, if the mill has him (0-100). */
  heat?: number
}

export interface WireStall {
  playerId: string
  teamId: string
  reason: 'market' | 'cap' | 'notWanted'
  player: WirePlayerFacts
  /** Payroll already promised to next season. */
  committedNext: number
  day: number
  year: number
}

export interface WireCall {
  day: number
  year: number
  callerId: string
  targetTeamId: string
  player: WirePlayerFacts
  /** A talk the market opened ('talk') or a call about the GM's own man ('you'). */
  via: 'talk' | 'you'
}

/* ────────────────────────── state (saved) ────────────────────────── */

export interface WireReport {
  /** The talk id (or `stall:<playerId>`). */
  id: string
  insiderId: string
  year: number
  day: number
  sellerTeamId: string
  buyerTeamId: string
  player: WirePlayerFacts
  claim: 'close' | 'far'
  status: 'open' | 'done' | 'dead'
  resolvedDay?: number
  right?: boolean
}

export interface WireRecord {
  insiderId: string
  year: number
  right: number
  wrong: number
}

export interface WirePostLog {
  key: string
  day: number
  year: number
  kind: WireLogKind
  authorId: string
  text: string
  facts: Record<string, string | number | boolean>
}

export interface WireState {
  reports: WireReport[]
  records: WireRecord[]
  /** Post keys already used (one post per club/player per beat). */
  posted: Array<{ key: string; year: number; day: number }>
  calls: WireCall[]
  /** Talk ids already counted as calls. */
  seenTalks: string[]
  stalls: WireStall[]
  /** The last posts with their facts (the harness and any later "why" view read it). */
  log: WirePostLog[]
  /** The last day whose calls about the GM's men were read into `calls`. */
  callsThrough?: { year: number; day: number }
}

export function emptyWireState(): WireState {
  return { reports: [], records: [], posted: [], calls: [], seenTalks: [], stalls: [], log: [] }
}

/** Queue a stalled extension once a season per man. */
export function queueWireStall(state: WireState, stall: WireStall): void {
  if (state.stalls.some((s) => s.playerId === stall.playerId && s.year === stall.year)) return
  if (state.posted.some((p) => p.key === `wire-stall-${stall.playerId}-${stall.year}`)) return
  state.stalls.push(stall)
  if (state.stalls.length > 30) state.stalls.splice(0, state.stalls.length - 30)
}

/* ────────────────────────── the posts out ────────────────────────── */

export type WirePostKind = 'rumour' | 'done' | 'dead' | 'chasing' | 'shopping' | 'capTrouble' | 'stall' | 'stallDone' | 'board'
/** Log-only kind: a GM's deadline quote (voices.ts), logged with its facts. */
export type WireLogKind = WirePostKind | 'gmQuote'

export interface WirePost {
  key: string
  kind: WirePostKind
  authorId: string
  text: string
  score: number
  teamId?: string
  playerId?: string
  facts: Record<string, string | number | boolean>
}

export interface WireTickInput {
  day: number
  year: number
  deadlineDay: number
  /** The save's seed: salts every insider's draws. */
  seed: number
  clubs: Map<string, WireClubFacts>
  talks: WireTalkFacts[]
  /** Talks that died (ids), most recent. */
  fizzled: ReadonlySet<string>
  /** Where a man is today (NHL club id), for follow-ups. */
  teamOf: (playerId: string) => string | undefined
  /** AI extensions agreed this season (player ids), for stall follow-ups. */
  extended: ReadonlySet<string>
  block: WireBlockFacts[]
  /** Calls about the GM's own men since the last tick. */
  newCalls: WireCall[]
  /** The shared no-repeat ledger. */
  ledger: ContentUse[]
}

/** Most Wire posts on one day (follow-ups first). */
export const WIRE_DAILY_CAP = 3
/** Most follow-ups on one day (the deadline buzzer can end many talks at once;
 *  past this the record still counts the call, the post is skipped). */
export const WIRE_FOLLOWUP_CAP = 3
/** Most GM deadline quotes on the Wire in one day (voices.ts, career runSalience). */
export const WIRE_GM_DAILY_CAP = 2
/** The Wire stream's whole daily ceiling. */
export const WIRE_STREAM_CAP = WIRE_DAILY_CAP + WIRE_FOLLOWUP_CAP + WIRE_GM_DAILY_CAP

/* ────────────────────────── pools ────────────────────────── */
/* Slots common to the club pools: {club} mid-sentence ("the Detroit Red Wings"),
 * {city}, {abbr}. Player slots: {name} {last} {age} {pos} {cap} {term}.
 * {Club}/{Seller}/{Buyer} are filled already capitalised for a sentence start. */

/** An insider hears of a talk. ctx: claim 'close' | 'far'. Slots: {seller}
 *  {Seller} {buyer} {Buyer} {name} {age} {pos} {cap}. */
export const WIRE_RUMOUR_POOL: ContentVariant[] = [
  { id: 'wr.close.a', conditions: { claim: 'close' },
    text: `{Buyer} and {seller} are close on {name}. Talks moved quickly, and I'd expect it done within days.` },
  { id: 'wr.close.b', conditions: { claim: 'close' },
    text: `Hearing {name} is headed to {buyer}. {Seller} have the framework of a deal; what's left is paperwork.` },
  { id: 'wr.close.c', conditions: { claim: 'close' },
    text: `{name} to {buyer} is getting close. {Seller} have been offered something they like.` },
  { id: 'wr.close.d', conditions: { claim: 'close' },
    text: `Close: {seller} and {buyer}, on {name}. Don't be surprised by an announcement this week.` },
  { id: 'wr.close.e', conditions: { claim: 'close' },
    text: `{Seller} and {buyer} are working on a deal for {name}, and I'm told they're near the finish.` },
  { id: 'wr.far.a', conditions: { claim: 'far' },
    text: `There's a conversation between {seller} and {buyer} about {name}. They're a long way apart.` },
  { id: 'wr.far.b', conditions: { claim: 'far' },
    text: `Talks between {seller} and {buyer} on {name}, but I wouldn't call them close. The two sides don't agree on the price.` },
  { id: 'wr.far.c', conditions: { claim: 'far' },
    text: `{name} has come up between {seller} and {buyer}. I'm told this one may not get done.` },
  { id: 'wr.far.d', conditions: { claim: 'far' },
    text: `{Seller} and {buyer} have talked about {name}. Nothing is imminent.` },
  { id: 'wr.far.e', conditions: { claim: 'far' },
    text: `Early days on {name}: {seller} and {buyer} have swapped numbers, and the numbers don't match.` },
]

/** What the deal is, in one sentence: the second line of a rumour. ctx: shape.
 *  Slots: the rumour's plus {term} {back} {backPos} {sellerRoom}. */
export const WIRE_SHAPE_POOL: ContentVariant[] = [
  { id: 'ws.rental.a', conditions: { shape: 'rental' },
    text: `He's a {age}-year-old {pos} on an expiring deal at {cap}.` },
  { id: 'ws.rental.b', conditions: { shape: 'rental' },
    text: `A rental: {cap} for the rest of this season, then he's a free agent.` },
  { id: 'ws.rental.d', conditions: { shape: 'rental' },
    text: `{last}'s contract is up in July. {Buyer} would have him for the stretch at {cap}.` },
  { id: 'ws.rental.c', conditions: { shape: 'rental' },
    text: `{last} is in the last year of his deal, which is why {seller} will listen.` },
  { id: 'ws.prospect.a', conditions: { shape: 'prospectFor' },
    text: `{last} has {term} at {cap}. {Seller} want a prospect back, not just picks.` },
  { id: 'ws.prospect.b', conditions: { shape: 'prospectFor' },
    text: `The return would be built around a prospect. {last}, {age}, carries {cap} with {term}.` },
  { id: 'ws.prospect.d', conditions: { shape: 'prospectFor' },
    text: `A prospect would head to {seller} in this one. {last} is {age}, with {term}.` },
  { id: 'ws.prospect.c', conditions: { shape: 'prospectFor' },
    text: `{Seller} are asking for a young player in any deal for the {age}-year-old.` },
  { id: 'ws.hockey.a', conditions: { shape: 'hockey' },
    text: `It's a hockey trade: {back} would go the other way.` },
  { id: 'ws.hockey.b', conditions: { shape: 'hockey' },
    text: `Player for player. {Buyer} would send {back}, a {backPos}, back to {seller}.` },
  { id: 'ws.hockey.c', conditions: { shape: 'hockey' },
    text: `{back} is the name going back to {seller} if it happens.` },
  { id: 'ws.goalie.a', conditions: { shape: 'goalie' },
    text: `{Buyer} have been looking for help in goal. {last} is {age} and carries {cap}.` },
  { id: 'ws.goalie.b', conditions: { shape: 'goalie' },
    text: `A goalie trade: {Buyer} want a different look in the crease for the stretch.` },
  { id: 'ws.goalie.c', conditions: { shape: 'goalie' },
    text: `{Buyer} have made goaltending the priority. {last}'s deal runs {cap} with {term}.` },
  { id: 'ws.dump.a', conditions: { shape: 'capDump' },
    text: `This is about money: {last} carries {cap} with {term}, and {seller} have {sellerRoom} in cap space.` },
  { id: 'ws.dump.b', conditions: { shape: 'capDump' },
    text: `{Seller} need the room. {last}'s {cap} with {term} is the contract that goes.` },
  { id: 'ws.dump.c', conditions: { shape: 'capDump' },
    text: `A cap move for {seller}, who have {sellerRoom} to work with. {last} is at {cap}.` },
  { id: 'ws.any.a', text: `{last} is {age} and carries {cap}.` },
  { id: 'ws.any.b', text: `{last}'s deal: {cap} with {term}.` },
  { id: 'ws.any.c', text: `A {age}-year-old {pos} at {cap}.` },
]

/** The deal closed. ctx: called 'right' | 'wrong'. Slots: {name} {seller}
 *  {Seller} {buyer} {Buyer} {ago}. */
export const WIRE_DONE_POOL: ContentVariant[] = [
  { id: 'wd.right.a', conditions: { called: 'right' },
    text: `Done. {name} is going to {buyer}. I had it as close {ago}.` },
  { id: 'wd.right.b', conditions: { called: 'right' },
    text: `{Seller} and {buyer} have finished it: {name} is moving. Reported here {ago}.` },
  { id: 'wd.right.c', conditions: { called: 'right' },
    text: `As reported {ago}, {name} to {buyer} is official.` },
  { id: 'wd.right.d', conditions: { called: 'right' },
    text: `{name} plays for {buyer} now. That's the deal I had as close {ago}.` },
  { id: 'wd.right.e', conditions: { called: 'right' },
    text: `Confirmed: {seller} have sent {name} to {buyer}. It came together the way it was reported {ago}.` },
  { id: 'wd.right.f', conditions: { called: 'right' },
    text: `The {name} deal is in. {Buyer} have their man. I had it as close {ago}.` },
  { id: 'wd.wrong.a', conditions: { called: 'wrong' },
    text: `I had {seller} and {buyer} far apart on {name} {ago}. They found a way. The deal is done.` },
  { id: 'wd.wrong.b', conditions: { called: 'wrong' },
    text: `Got this one wrong. {name} is going to {buyer}; the gap I reported {ago} closed.` },
  { id: 'wd.wrong.c', conditions: { called: 'wrong' },
    text: `{name} to {buyer} is done after all. When I reported it {ago}, I didn't think they'd get there.` },
]

/** The talks died. ctx: called 'right' | 'wrong'. */
export const WIRE_DEAD_POOL: ContentVariant[] = [
  { id: 'wx.right.a', conditions: { called: 'right' },
    text: `The {name} talks between {seller} and {buyer} are over. They never got close.` },
  { id: 'wx.right.b', conditions: { called: 'right' },
    text: `{Buyer} have moved on from {name}. I first reported the talks {ago}.` },
  { id: 'wx.right.c', conditions: { called: 'right' },
    text: `Nothing between {seller} and {buyer} on {name}. That one is dead.` },
  { id: 'wx.right.d', conditions: { called: 'right' },
    text: `{Buyer} and {seller} have stopped talking about {name}. The gap I reported {ago} never closed.` },
  { id: 'wx.wrong.a', conditions: { called: 'wrong' },
    text: `I had {name} to {buyer} as close {ago}. It fell apart before the paperwork.` },
  { id: 'wx.wrong.b', conditions: { called: 'wrong' },
    text: `Miss on my part: {name} isn't going to {buyer}. The talks I reported {ago} are off.` },
  { id: 'wx.wrong.c', conditions: { called: 'wrong' },
    text: `{Seller} and {buyer} couldn't finish the {name} deal. I said close {ago}; it wasn't.` },
  { id: 'wx.wrong.d', conditions: { called: 'wrong' },
    text: `The {name} deal I had {ago} is dead. {Buyer} walked away from it.` },
]

/** The insider's season record, printed on every follow-up. Slots: {right}
 *  {wrong} {total}. */
export const WIRE_RECORD_POOL: ContentVariant[] = [
  { id: 'wrec.a', text: `Trade calls this season: {right} right, {wrong} wrong.` },
  { id: 'wrec.b', text: `My record on these this year: {right} of {total}.` },
  { id: 'wrec.c', text: `That's {right} right and {wrong} wrong on trade calls this season.` },
  { id: 'wrec.d', text: `Season tally on reported talks: {right} right, {wrong} wrong.` },
  { id: 'wrec.e', text: `{right} of {total} on my trade calls so far this year.` },
  { id: 'wrec.f', text: `For the record: {right} right, {wrong} wrong on reported talks this season.` },
  { id: 'wrec.g', text: `Keeping score, as always. This season: {right} right, {wrong} wrong.` },
  { id: 'wrec.h', text: `Where I stand this year on trade calls: {right}-{wrong}.` },
]

/** A club chasing one position. ctx: hasNeed. Slots: {Club} {club} {city}
 *  {count} {group} {list} {need}. */
export const WIRE_CHASING_POOL: ContentVariant[] = [
  { id: 'wc.plain.a', conditions: { hasNeed: false },
    text: `{Club} have asked about {count} {group} this week: {list}.` },
  { id: 'wc.plain.b', conditions: { hasNeed: false },
    text: `Busy phone in {city}. {Club} have called on {count} {group} in the last seven days: {list}.` },
  { id: 'wc.plain.c', conditions: { hasNeed: false },
    text: `{Club} are working through {group}: {list}, all asked about this week.` },
  { id: 'wc.need.a', conditions: { hasNeed: true },
    text: `{Club} want {need}, and they're working the phones for one. This week alone: {list}.` },
  { id: 'wc.need.b', conditions: { hasNeed: true },
    text: `{Club} have called on {count} {group} this week: {list}. The hole they're trying to fill is {need}.` },
  { id: 'wc.need.c', conditions: { hasNeed: true },
    text: `The {city} search for {need} is on. {Club} have asked about {list} in the last seven days.` },
]

/** A man on the block, with his club's price. ctx: why. Slots: {Club} {club}
 *  {name} {last} {age} {pos} {posPlural} {cap} {term} {ask}. */
export const WIRE_SHOPPING_POOL: ContentVariant[] = [
  { id: 'wsh.unhappy.a', conditions: { why: 'unhappy', asked: true },
    text: `{Club} are taking calls on {name}, who wants out. The ask: {ask}.` },
  { id: 'wsh.unhappy.b', conditions: { why: 'unhappy', asked: true },
    text: `{name} has asked out of {club}, and they're listening. They want {ask} for the {age}-year-old {pos}.` },
  { id: 'wsh.unhappy.d', conditions: { why: 'unhappy', asked: true },
    text: `{Club} know {name} wants a new address. They'll grant it for {ask}.` },
  { id: 'wsh.unhappy.c', conditions: { why: 'unhappy', asked: true },
    text: `{name} wants a trade and {club} will make one, for {ask}. He carries {cap} with {term}.` },
  { id: 'wsh.unhappy.q1', conditions: { why: 'unhappy', asked: false },
    text: `{name} hasn't been happy in {city}, and {club} are taking calls on him. The ask: {ask}.` },
  { id: 'wsh.unhappy.q2', conditions: { why: 'unhappy', asked: false },
    text: `{Club} would move {name} for {ask}. He hasn't asked to go. It just hasn't been a good year for him there.` },
  { id: 'wsh.unhappy.q3', conditions: { why: 'unhappy', asked: false },
    text: `Clubs calling {club} about {name}, {cap} with {term}, are told {ask}. The {pos} has looked unhappy for weeks.` },
  { id: 'wsh.cap.a', conditions: { why: 'capSqueeze' },
    text: `{Club} need cap room, and {name} at {cap} is the contract they're shopping. They want {ask} back.` },
  { id: 'wsh.cap.b', conditions: { why: 'capSqueeze' },
    text: `{Club} are out of room. {name}, {cap} with {term}, is available, and the price is {ask}.` },
  { id: 'wsh.cap.d', conditions: { why: 'capSqueeze' },
    text: `{name}'s {cap} is the money {club} would most like off the books. The ask is {ask}.` },
  { id: 'wsh.cap.c', conditions: { why: 'capSqueeze' },
    text: `To make room, {club} are shopping {name} and his {cap}. They'd take {ask}.` },
  { id: 'wsh.exp.a', conditions: { why: 'expiring' },
    text: `{name} is in the last year of his deal and {club} are shopping him. The ask is {ask}.` },
  { id: 'wsh.exp.b', conditions: { why: 'expiring' },
    text: `{Club} won't let {name} walk in July for nothing. A {age}-year-old {pos} at {cap}, available for {ask}.` },
  { id: 'wsh.exp.c', conditions: { why: 'expiring' },
    text: `Rental on the market: {name}, {cap}, from {club}. They want {ask}.` },
  { id: 'wsh.exp.d', conditions: { why: 'expiring' },
    text: `{name}, {age}, is a free agent in July, and {club} are taking calls. Their number: {ask}.` },
  { id: 'wsh.dec.a', conditions: { why: 'decline' },
    text: `{Club} are shopping {name}, {age}, with {term} at {cap}. The ask: {ask}.` },
  { id: 'wsh.dec.b', conditions: { why: 'decline' },
    text: `{name} is available. {Club} aren't contending, he's {age}, and he has {term} at {cap}. They want {ask}.` },
  { id: 'wsh.dec.d', conditions: { why: 'decline' },
    text: `A veteran with term: {Club} will move {name}, {age}, for {ask}.` },
  { id: 'wsh.dec.c', conditions: { why: 'decline' },
    text: `{Club} would move {name} and the {term} left on his deal for {ask}.` },
  { id: 'wsh.jam.a', conditions: { why: 'logjam' },
    text: `{Club} have more {posPlural} than lineup spots, and {name} is the one they'd move. The ask: {ask}.` },
  { id: 'wsh.jam.b', conditions: { why: 'logjam' },
    text: `{name} has been the odd man out in {city}. {Club} would take {ask} for him.` },
  { id: 'wsh.jam.d', conditions: { why: 'logjam' },
    text: `{Club} are carrying an extra {pos}, and it's {name}. They'd move him for {ask}.` },
  { id: 'wsh.jam.c', conditions: { why: 'logjam' },
    text: `No spot for {name} in the {abbr} lineup, so {club} are shopping him. Price: {ask}.` },
]

/** Appended to a shopping post when the rumour mill has him at a boil. */
export const WIRE_HOT_POOL: ContentVariant[] = [
  { id: 'whot.a', text: `The calls on him have picked up this week.` },
  { id: 'whot.b', text: `More than one club has been in touch.` },
  { id: 'whot.c', text: `His name has been on a lot of phones lately.` },
  { id: 'whot.d', text: `The interest is real: the calls about him have doubled in a week.` },
  { id: 'whot.e', text: `Contenders have been asking about him by name.` },
  { id: 'whot.f', text: `This one has gone past tire-kicking.` },
]

/** A club pinned to the cap. ctx: over. Slots: {Club} {club} {room} {over}
 *  {used} {list}. */
export const WIRE_CAP_POOL: ContentVariant[] = [
  { id: 'wcap.tight.a', conditions: { over: false },
    text: `{Club}: {room} in cap space. To add anything, they have to move money first. Contracts to watch: {list}.` },
  { id: 'wcap.tight.b', conditions: { over: false },
    text: `{Club} are {room} under the cap with {used} committed. The deals that would go to make room: {list}.` },
  { id: 'wcap.tight.c', conditions: { over: false },
    text: `Cap check on {club}: {room} of space. If they buy, {list} are the contracts that leave first.` },
  { id: 'wcap.tight.d', conditions: { over: false },
    text: `{room}. That is all {club} have under the ceiling, with {used} on the books. Watch {list}.` },
  { id: 'wcap.tight.e', conditions: { over: false },
    text: `No room in {city}: {club} sit {room} under the cap. A buy means one of {list} goes the other way.` },
  { id: 'wcap.over.a', conditions: { over: true },
    text: `{Club} are over the cap by {over}. Something has to go: {list}.` },
  { id: 'wcap.over.b', conditions: { over: true },
    text: `{used} committed against the ceiling: {club} are {over} over and have to shed salary. Likeliest to move: {list}.` },
  { id: 'wcap.over.c', conditions: { over: true },
    text: `{Club} must get {over} under the cap. The contracts in play: {list}.` },
]

/** An extension that didn't happen. ctx: reason. Slots: {Club} {club} {name}
 *  {last} {age} {pos} {cap} {committed}. */
export const WIRE_STALL_POOL: ContentVariant[] = [
  { id: 'wst.market.a', conditions: { reason: 'market' },
    text: `{name} and {club} aren't close on an extension. His camp wants to see July 1.` },
  { id: 'wst.market.b', conditions: { reason: 'market' },
    text: `No extension for {name}. {Club} have talked to his camp, and his camp is talking about free agency.` },
  { id: 'wst.market.c', conditions: { reason: 'market' },
    text: `{name}, {age}, is in the last year of a {cap} deal, and he's in no hurry to sign again with {club}. He wants to test the market.` },
  { id: 'wst.cap.a', conditions: { reason: 'cap' },
    text: `{Club} have {committed} committed to next season already. An extension for {name} doesn't fit under that, so there isn't one.` },
  { id: 'wst.cap.b', conditions: { reason: 'cap' },
    text: `{name}'s extension with {club} has stalled on money. Next year's books already carry {committed}.` },
  { id: 'wst.cap.c', conditions: { reason: 'cap' },
    text: `{Club} want {name} back, but with {committed} on next season's cap they can't make his number work yet.` },
  { id: 'wst.none.a', conditions: { reason: 'notWanted' },
    text: `No extension talks between {club} and {name}. A {age}-year-old {pos} at {cap} with one year left, and no offer from the club.` },
  { id: 'wst.none.b', conditions: { reason: 'notWanted' },
    text: `{Club} haven't offered {name} an extension, and I'm told they don't plan to. He's {age}, at {cap}, in his last year.` },
  { id: 'wst.none.c', conditions: { reason: 'notWanted' },
    text: `{name}'s deal ends in summer and {club} have made no move to keep him.` },
]

/** A stalled extension got done after all. */
export const WIRE_STALL_DONE_POOL: ContentVariant[] = [
  { id: 'wsd.a', text: `{Club} and {name} got the extension done after all.` },
  { id: 'wsd.b', text: `Update on {name}: the extension with {club} is signed.` },
  { id: 'wsd.c', text: `{name} isn't going to free agency. {Club} found the deal.` },
]

/** The board's lede. Slots: {days}. */
export const WIRE_BOARD_POOL: ContentVariant[] = [
  { id: 'wb.a', text: `Deadline board, {days} out.` },
  { id: 'wb.b', text: `{days} to the deadline. Where the market stands.` },
  { id: 'wb.c', text: `The deadline is {days} away. Buyers and sellers as of today.` },
  { id: 'wb.d', text: `Market check with {days} to go.` },
]

/** Every pool, for the integrity tests and the prose audit's coverage. */
export const WIRE_POOLS: Record<string, ContentVariant[]> = {
  rumour: WIRE_RUMOUR_POOL,
  shape: WIRE_SHAPE_POOL,
  done: WIRE_DONE_POOL,
  dead: WIRE_DEAD_POOL,
  record: WIRE_RECORD_POOL,
  chasing: WIRE_CHASING_POOL,
  shopping: WIRE_SHOPPING_POOL,
  hot: WIRE_HOT_POOL,
  cap: WIRE_CAP_POOL,
  stall: WIRE_STALL_POOL,
  stallDone: WIRE_STALL_DONE_POOL,
  board: WIRE_BOARD_POOL,
}

/* ────────────────────────── words ────────────────────────── */

const NUM_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const numWord = (n: number): string => NUM_WORDS[n] ?? String(n)

/** Money as a reporter prints it ("$6.5 million", "$850,000"). */
export function wireMoney(dollars: number): string {
  if (Math.abs(dollars) >= 1_000_000) return `$${Number((dollars / 1e6).toFixed(1))} million`
  return `$${(Math.round(dollars / 1000) * 1000).toLocaleString('en-US')}`
}

export function posWord(pos: string): string {
  if (pos === 'D') return 'defenceman'
  if (pos === 'G') return 'goalie'
  if (pos === 'C') return 'centre'
  return 'winger'
}

function posPlural(pos: string): string {
  return pos === 'D' ? 'defencemen' : pos === 'G' ? 'goalies' : 'forwards'
}

/** Years left in words, counting this season: "this season only" never reads
 *  well in a list, so an expiring deal is "an expiring deal". */
export function termWords(years: number): string {
  if (years <= 1) return 'this season left'
  return `${numWord(years)} years left`
}

function groupOfPos(pos: string): WireGroup {
  return pos === 'D' ? 'D' : pos === 'G' ? 'G' : 'F'
}

/** "right-shot defencemen", "centres", "forwards", "goalies" for a set of men
 *  at one position group. Handedness is named only when they all share it. */
export function groupWords(men: WirePlayerFacts[]): string {
  const g = groupOfPos(men[0]?.pos ?? 'F')
  if (g === 'G') return 'goalies'
  if (g === 'D') {
    const hands = new Set(men.map((m) => m.shoots).filter(Boolean))
    if (hands.size === 1 && men.every((m) => m.shoots)) return `${[...hands][0] === 'R' ? 'right' : 'left'}-shot defencemen`
    return 'defencemen'
  }
  if (men.every((m) => m.pos === 'C')) return 'centres'
  if (men.every((m) => m.pos === 'LW' || m.pos === 'RW' || m.pos === 'W')) return 'wingers'
  return 'forwards'
}

/** "today", "yesterday", "two days ago", "on day N" for a report's age. */
function agoWords(days: number): string {
  if (days <= 0) return 'earlier today'
  if (days === 1) return 'yesterday'
  if (days <= 10) return `${numWord(days)} days ago`
  return `${Math.round(days / 7)} weeks ago`
}

function playerSlots(p: WirePlayerFacts): Record<string, string> {
  return {
    name: p.name,
    last: p.name.split(' ').slice(-1)[0] ?? p.name,
    age: String(p.age),
    pos: posWord(p.pos),
    posPlural: posPlural(p.pos),
    cap: wireMoney(p.salary),
    term: termWords(p.years),
  }
}

function clubSlots(c: { name: string; city: string; abbr: string }, prefix = ''): Record<string, string> {
  const lower = prefix === '' ? 'club' : prefix
  const upper = lower.charAt(0).toUpperCase() + lower.slice(1)
  return {
    [lower]: theClub(c.name),
    [upper]: theClub(c.name, true),
    ...(prefix === '' ? { city: c.city, abbr: c.abbr } : {}),
  }
}

/* ────────────────────────── the desk ────────────────────────── */

export function chanceFor(seed: number, key: string, p: number): boolean {
  return (stableSeed(`${seed}|${key}`) % 10_000) / 10_000 < p
}

function recordOf(state: WireState, insiderId: string, year: number): WireRecord {
  let r = state.records.find((x) => x.insiderId === insiderId && x.year === year)
  if (!r) {
    r = { insiderId, year, right: 0, wrong: 0 }
    state.records.push(r)
    if (state.records.length > 12) state.records.splice(0, state.records.length - 12)
  }
  return r
}

function wasPosted(state: WireState, key: string): boolean {
  return state.posted.some((p) => p.key === key)
}

function markPosted(state: WireState, key: string, year: number, day: number): void {
  state.posted.push({ key, year, day })
  if (state.posted.length > 400) state.posted.splice(0, state.posted.length - 400)
}

/** Render one line from a pool, or '' when nothing fits. */
function line(pool: ContentVariant[], ctx: Record<string, string | number | boolean>, key: string, slots: Record<string, string>, input: WireTickInput): string {
  const v = pickFresh(pool, ctx, key, slots, { ledger: input.ledger, year: input.year, day: input.day })
  return v ? capSentences(renderTemplate(v.text, slots)) : ''
}

/** The insider who hears a talk (the first whose draw comes up), if anyone. */
export function insiderFor(seed: number, talkId: string): WireInsider | null {
  for (const ins of WIRE_INSIDERS) {
    if (chanceFor(seed, `hear|${talkId}|${ins.id}`, ins.hear)) return ins
  }
  return null
}

/**
 * One day of the Wire. Mutates `state` (reports, records, calls, posted, log)
 * and returns today's posts, most important first, capped.
 */
export function runWireDay(state: WireState, input: WireTickInput): WirePost[] {
  const { day, year, clubs } = input
  const out: WirePost[] = []
  const club = (id: string): WireClubFacts | undefined => clubs.get(id)

  /* ── 0. the call log: talks the market opened, calls about the GM's men ── */
  const seen = new Set(state.seenTalks)
  for (const t of input.talks) {
    if (seen.has(t.id)) continue
    seen.add(t.id)
    state.seenTalks.push(t.id)
    // Who rang whom: the dumper shops his contract; everyone else is buying.
    const callerId = t.shape === 'capDump' ? t.sellerTeamId : t.buyerTeamId
    const targetTeamId = t.shape === 'capDump' ? t.buyerTeamId : t.sellerTeamId
    if (t.shape !== 'capDump') state.calls.push({ day, year, callerId, targetTeamId, player: t.main, via: 'talk' })
  }
  if (state.seenTalks.length > 300) state.seenTalks.splice(0, state.seenTalks.length - 300)
  state.calls.push(...input.newCalls)
  state.calls = state.calls.filter((c) => c.year === year && day - c.day <= 21).slice(-200)

  /* ── 1. follow-ups: every open report whose talks have ended ── */
  const live = new Set(input.talks.map((t) => t.id))
  for (const r of state.reports) {
    if (r.status !== 'open' || r.id.startsWith('stall:')) continue
    if (live.has(r.id)) continue
    const now = input.teamOf(r.player.id)
    const closed = now === r.buyerTeamId
    r.status = closed ? 'done' : 'dead'
    r.resolvedDay = day
    r.right = (r.claim === 'close') === closed
    const rec = recordOf(state, r.insiderId, year)
    if (r.right) rec.right++
    else rec.wrong++
    const seller = club(r.sellerTeamId)
    const buyer = club(r.buyerTeamId)
    if (!seller || !buyer) continue
    const slots = {
      ...playerSlots(r.player), ...clubSlots(seller, 'seller'), ...clubSlots(buyer, 'buyer'),
      ago: agoWords(day - r.day),
      right: String(rec.right), wrong: String(rec.wrong), total: String(rec.right + rec.wrong),
    }
    const called = r.right ? 'right' : 'wrong'
    const head = line(closed ? WIRE_DONE_POOL : WIRE_DEAD_POOL, { called }, `wf|${r.id}`, slots, input)
    if (!head) continue
    const recLine = rec.right + rec.wrong >= 2 ? line(WIRE_RECORD_POOL, {}, `wrec|${r.id}`, slots, input) : ''
    out.push({
      key: `wire-${closed ? 'done' : 'dead'}-${r.id}`,
      kind: closed ? 'done' : 'dead',
      authorId: r.insiderId,
      text: [head, recLine].filter(Boolean).join(' '),
      score: 58 + (closed ? 4 : 0),
      teamId: r.buyerTeamId,
      playerId: r.player.id,
      facts: {
        talk: r.id, claim: r.claim, outcome: closed ? 'closed' : 'died', right: r.right,
        seller: seller.abbr, buyer: buyer.abbr, player: r.player.name, reportedDay: r.day,
        record: `${rec.right}-${rec.wrong}`,
      },
    })
  }
  // Stalled extensions that got done.
  for (const r of state.reports) {
    if (r.status !== 'open' || !r.id.startsWith('stall:')) continue
    if (!input.extended.has(r.player.id)) continue
    r.status = 'done'
    r.resolvedDay = day
    const c = club(r.sellerTeamId)
    if (!c) continue
    const slots = { ...playerSlots(r.player), ...clubSlots(c) }
    if (input.teamOf(r.player.id) !== r.sellerTeamId) continue // (signed, but with the club that traded for him)
    const text = line(WIRE_STALL_DONE_POOL, {}, `wsd|${r.id}`, slots, input)
    if (text) out.push({ key: `wire-stalldone-${r.id}-${year}`, kind: 'stallDone', authorId: r.insiderId, text, score: 48, teamId: c.teamId, playerId: r.player.id, facts: { player: r.player.name, club: c.abbr, stalledDay: r.day } })
  }
  // Keep the open reports and this season's resolved ones (the record's receipts).
  state.reports = state.reports.filter((r) => r.status === 'open' || r.year === year).slice(-120)

  if (day > input.deadlineDay) return finish(state, out, input)

  /* ── 2. rumours: an insider hears a live talk ── */
  const reported = new Set(state.reports.map((r) => r.id))
  for (const t of input.talks) {
    if (reported.has(t.id) || !t.notable || t.beatsToClose < 1) continue
    if (t.shape === 'pickSwap') continue
    const ins = insiderFor(input.seed, t.id)
    if (!ins) continue
    const seller = club(t.sellerTeamId)
    const buyer = club(t.buyerTeamId)
    if (!seller || !buyer) continue
    const readRight = chanceFor(input.seed, `read|${t.id}|${ins.id}`, ins.read)
    const claim: 'close' | 'far' = readRight === t.willClose ? 'close' : 'far'
    const slots: Record<string, string> = {
      ...playerSlots(t.main), ...clubSlots(seller, 'seller'), ...clubSlots(buyer, 'buyer'),
      sellerRoom: wireMoney(Math.max(0, seller.cap - seller.capUsed)),
      ...(t.back ? { back: t.back.name, backPos: posWord(t.back.pos) } : {}),
    }
    const head = line(WIRE_RUMOUR_POOL, { claim }, `wr|${t.id}`, slots, input)
    const shape = t.shape === 'rental' && t.main.years > 1 ? 'any' : t.shape
    const detail = line(WIRE_SHAPE_POOL, { shape }, `ws|${t.id}`, slots, input)
    if (!head) continue
    state.reports.push({
      id: t.id, insiderId: ins.id, year, day,
      sellerTeamId: t.sellerTeamId, buyerTeamId: t.buyerTeamId,
      player: t.main, claim, status: 'open',
    })
    reported.add(t.id)
    out.push({
      key: `wire-rumour-${t.id}`,
      kind: 'rumour',
      authorId: ins.id,
      text: [head, detail].filter(Boolean).join(' '),
      score: 55 + (claim === 'close' ? 4 : 0),
      teamId: t.buyerTeamId,
      playerId: t.main.id,
      facts: {
        talk: t.id, shape: t.shape, claim, seller: seller.abbr, buyer: buyer.abbr,
        player: t.main.name, cap: t.main.salary, years: t.main.years,
        insider: ins.id, opened: t.openedDay,
        // The truth the insider was reading (not shown): settles his record later.
        willClose: t.willClose,
      },
    })
  }

  /* ── 3. a club chasing one position ── */
  {
    const byCaller = new Map<string, WireCall[]>()
    for (const c of state.calls) {
      if (day - c.day > 7) continue
      const xs = byCaller.get(c.callerId) ?? []
      xs.push(c)
      byCaller.set(c.callerId, xs)
    }
    for (const [callerId, calls] of [...byCaller].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))) {
      const caller = club(callerId)
      if (!caller) continue
      for (const g of ['D', 'F', 'G'] as const) {
        const men = new Map<string, WireCall>()
        for (const c of calls) if (groupOfPos(c.player.pos) === g && !men.has(c.player.id)) men.set(c.player.id, c)
        if (men.size < 2) continue
        const key = `wire-chasing-${callerId}-${g}-${year}-${Math.floor(day / 14)}`
        if (wasPosted(state, key)) continue
        const list = [...men.values()].slice(0, 4).map((c) => {
          const t = club(c.targetTeamId)
          return `${c.player.name}${t ? ` (${t.abbr})` : ''}`
        })
        const need = caller.need && caller.need.group === g ? caller.need.label : undefined
        const slots: Record<string, string> = {
          ...clubSlots(caller), count: numWord(men.size), group: groupWords([...men.values()].map((c) => c.player)),
          list: prosaicList(list), ...(need ? { need } : {}),
        }
        const text = line(WIRE_CHASING_POOL, { hasNeed: !!need }, key, slots, input)
        if (!text) continue
        markPosted(state, key, year, day)
        const ins = WIRE_INSIDERS[stableSeed(key) % WIRE_INSIDERS.length]!
        out.push({
          key, kind: 'chasing', authorId: ins.id, text, score: 52 + men.size * 2, teamId: callerId,
          facts: {
            caller: caller.abbr, group: g, calls: men.size,
            names: [...men.values()].map((c) => `${c.player.name}/${c.via}`).join(', '),
            need: need ?? '',
          },
        })
        break
      }
    }
  }

  /* ── 4. stalled extensions ── */
  state.stalls = state.stalls.filter((s) => s.year === year)
  for (const s of state.stalls) {
    const key = `wire-stall-${s.playerId}-${year}`
    if (wasPosted(state, key)) continue
    const c = club(s.teamId)
    if (!c) continue
    const slots = { ...playerSlots(s.player), ...clubSlots(c), committed: wireMoney(s.committedNext) }
    const text = line(WIRE_STALL_POOL, { reason: s.reason }, key, slots, input)
    if (!text) continue
    markPosted(state, key, year, day)
    const authorId = s.reason === 'cap' ? CAPSHEET_ID : WIRE_INSIDERS[stableSeed(key) % WIRE_INSIDERS.length]!.id
    state.reports.push({ id: `stall:${s.playerId}`, insiderId: authorId, year, day, sellerTeamId: s.teamId, buyerTeamId: s.teamId, player: s.player, claim: 'far', status: 'open' })
    out.push({
      key, kind: 'stall', authorId, text, score: 50, teamId: s.teamId, playerId: s.playerId,
      facts: { club: c.abbr, player: s.player.name, reason: s.reason, cap: s.player.salary, committedNext: s.committedNext, age: s.player.age },
    })
  }

  /* ── 5. cap trouble (once a month per club) ── */
  for (const c of [...clubs.values()].sort((a, b) => (a.cap - a.capUsed) - (b.cap - b.capUsed))) {
    const room = c.cap - c.capUsed
    if (!c.squeezed || room > 1_500_000 || c.movable.length === 0) continue
    const key = `wire-cap-${c.teamId}-${year}${room < 0 ? '-over' : ''}`
    if (wasPosted(state, key)) continue
    const over = room < 0
    const list = prosaicList(c.movable.slice(0, 3).map((p) => `${p.name} (${wireMoney(p.salary)}, ${termWords(p.years)})`))
    const slots = { ...clubSlots(c), room: wireMoney(Math.max(0, room)), over: wireMoney(-room), used: wireMoney(c.capUsed), list }
    const text = line(WIRE_CAP_POOL, { over }, key, slots, input)
    if (!text) continue
    markPosted(state, key, year, day)
    out.push({
      key, kind: 'capTrouble', authorId: CAPSHEET_ID, text, score: 50, teamId: c.teamId,
      facts: { club: c.abbr, cap: c.cap, used: c.capUsed, room, movable: c.movable.slice(0, 3).map((p) => p.name).join(', ') },
    })
    break
  }

  /* ── 6. shopping: one name off the block a day ── */
  for (const b of input.block) {
    const key = `wire-shop-${b.player.id}-${year}`
    if (wasPosted(state, key)) continue
    // Not while his name is already in a reported talk.
    if (state.reports.some((r) => r.status === 'open' && r.player.id === b.player.id)) continue
    const c = club(b.teamId)
    if (!c) continue
    const slots = { ...playerSlots(b.player), ...clubSlots(c), ask: b.ask }
    const text = line(WIRE_SHOPPING_POOL, { why: b.reason, asked: b.asked === true }, key, slots, input)
    if (!text) continue
    const hot = (b.heat ?? 0) >= 70 ? line(WIRE_HOT_POOL, {}, `whot|${b.player.id}|${year}`, slots, input) : ''
    markPosted(state, key, year, day)
    const ins = WIRE_INSIDERS[stableSeed(key) % WIRE_INSIDERS.length]!
    out.push({
      key, kind: 'shopping', authorId: ins.id, text: [text, hot].filter(Boolean).join(' '), score: 50, teamId: b.teamId, playerId: b.player.id,
      facts: { club: c.abbr, player: b.player.name, reason: b.reason, ask: b.ask, cap: b.player.salary, years: b.player.years, heat: b.heat ?? 0 },
    })
    break
  }

  /* ── 7. the board: buyers and sellers, every other week in the run-up ── */
  const daysOut = input.deadlineDay - day
  if (daysOut >= 2 && daysOut <= 42 && daysOut % 14 === 0) {
    const key = `wire-board-${year}-${day}`
    const buyers = [...clubs.values()].filter((c) => c.posture === 'contend' && c.inSpot)
      .sort((a, b) => b.pts - a.pts || (a.teamId < b.teamId ? -1 : 1)).slice(0, 4)
    const sellers = [...clubs.values()].filter((c) => !c.inSpot && (c.posture === 'rebuild' || (c.gp >= 30 && c.gap <= -6)))
      .sort((a, b) => a.gap - b.gap || (a.teamId < b.teamId ? -1 : 1)).slice(0, 4)
    if (buyers.length >= 2 && sellers.length >= 2 && !wasPosted(state, key)) {
      const lede = line(WIRE_BOARD_POOL, {}, key, { days: plural(daysOut, 'day') }, input)
      const b = buyers.map((c) => `${theClub(c.name)} (${c.gap > 0 ? `in a spot by ${plural(c.gap, 'point')}` : 'tied for a spot'}, ${wireMoney(Math.max(0, c.cap - c.capUsed))} in room)`)
      const s = sellers.map((c) => `${theClub(c.name)} (${c.gap < 0 ? `${plural(-c.gap, 'point')} out` : 'rebuilding'})`)
      markPosted(state, key, year, day)
      out.push({
        key, kind: 'board', authorId: 'tw:kowalczyk',
        text: capSentences(`${lede}\nBuying: ${prosaicList(b)}.\nSelling: ${prosaicList(s)}.`),
        score: 54,
        facts: {
          daysOut,
          buyers: buyers.map((c) => `${c.abbr}:${c.posture}:+${c.gap}`).join(' '),
          sellers: sellers.map((c) => `${c.abbr}:${c.posture}:${c.gap}`).join(' '),
        },
      })
    }
  }

  return finish(state, out, input)
}

function finish(state: WireState, out: WirePost[], input: WireTickInput): WirePost[] {
  // Follow-ups always run; the rest share what's left of the day's room.
  const order: WirePostKind[] = ['done', 'dead', 'rumour', 'stallDone', 'board', 'chasing', 'stall', 'capTrouble', 'shopping']
  const sorted = [...out].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.score - a.score)
  const follow = sorted.filter((p) => p.kind === 'done' || p.kind === 'dead' || p.kind === 'stallDone').slice(0, WIRE_FOLLOWUP_CAP)
  const rest = sorted.filter((p) => !follow.includes(p) && p.kind !== 'done' && p.kind !== 'dead' && p.kind !== 'stallDone').slice(0, WIRE_DAILY_CAP)
  const kept = [...follow, ...rest]
  // A post the cap held back is not lost: its key is released so a later day
  // can run it, and nothing it would have opened (a report) stays open.
  const held = sorted.filter((p) => !kept.includes(p) && p.kind !== 'done' && p.kind !== 'dead' && p.kind !== 'stallDone')
  if (held.length > 0) {
    const heldKeys = new Set(held.map((p) => p.key))
    state.posted = state.posted.filter((p) => !heldKeys.has(p.key))
    // A rumour or a stall that never ran cannot be followed up: the report goes,
    // and the talk (still live) or the stall (still queued) can run another day.
    const unopened = new Set(held.flatMap((p) => p.kind === 'rumour' ? [String(p.facts.talk)] : p.kind === 'stall' && p.playerId ? [`stall:${p.playerId}`] : []))
    if (unopened.size > 0) state.reports = state.reports.filter((r) => !(r.status === 'open' && unopened.has(r.id)))
  }
  // A stall is queued until it runs.
  const ran = new Set(kept.filter((p) => p.kind === 'stall').map((p) => p.playerId))
  state.stalls = state.stalls.filter((s) => s.year === input.year && !ran.has(s.playerId) && !state.posted.some((x) => x.key === `wire-stall-${s.playerId}-${s.year}`))
  for (const p of kept) {
    state.log.push({ key: p.key, day: input.day, year: input.year, kind: p.kind, authorId: p.authorId, text: p.text, facts: p.facts })
  }
  if (state.log.length > 80) state.log.splice(0, state.log.length - 80)
  return kept
}

/** Share of resolved rumour calls that came true this season (null: none yet). */
export function wireTruthShare(state: WireState, year: number): { right: number; wrong: number } {
  let right = 0
  let wrong = 0
  for (const r of state.records) if (r.year === year) { right += r.right; wrong += r.wrong }
  return { right, wrong }
}
