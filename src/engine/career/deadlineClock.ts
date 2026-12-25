/**
 * Deadline Day: the intra-day clock.
 *
 * Every other day in the career is atomic. The trade deadline is the one day
 * with an inside, and this module owns it: the state of the clock, the pacing
 * of the market through the day, and the wire's lines. Career walks it.
 *
 * The real NHL deadline is 3:00 PM ET and the day is covered from breakfast, so
 * the clock opens at 08:00 and shuts on the 15:00 buzzer in half-hour blocks.
 *
 * Time moves only when the GM moves it. Nothing here runs on a timer.
 *
 * DETERMINISM: pure functions of their inputs plus a caller-supplied seeded
 * number. A GM who walks all fourteen blocks by hand and one who sims to the
 * buzzer get the same league, because both go through the same block loop on
 * the same seeds.
 */
import { theClub } from '@engine/story/prose'
import type { RoomState } from './deadlineRoom'
import type { AirReport, TalkEnd } from './deadlineBroadcast'
import type { CallTier } from './deadlineDepth'

/** 08:00, the phones start. Minutes since midnight. */
export const DEADLINE_OPEN_MIN = 8 * 60
/** 15:00 ET, the buzzer. Minutes since midnight. */
export const DEADLINE_CLOSE_MIN = 15 * 60
/** One block of the clock. */
export const DEADLINE_BLOCK_MIN = 30
/** Blocks in a full deadline day (fourteen half-hours). */
export const DEADLINE_BLOCKS = (DEADLINE_CLOSE_MIN - DEADLINE_OPEN_MIN) / DEADLINE_BLOCK_MIN
/** The last stop before the buzzer: 14:30. */
export const DEADLINE_LAST_MIN = DEADLINE_CLOSE_MIN - DEADLINE_BLOCK_MIN
/** How many names the GM can flag at once. A short list, not the whole board. */
export const DEADLINE_WATCH_MAX = 8
/** Unsolicited offers rival GMs table through the day, at most. */
export const DEADLINE_INBOUND_MAX = 9
/** With this many unprompted offers unanswered, the next caller waits. */
export const DEADLINE_DESK_MAX = 4

/**
 * New talks tried in each block, index 0 = 8:00. Sums to 90, the number the
 * market used to try in one tick, so the day's volume stays where the world
 * bands want it. Clubs start talking early and the tries thin out: most talks
 * are already open by lunch. When they LAND is {@link DEADLINE_LANDING}.
 */
export const DEADLINE_ATTEMPTS: readonly number[] = [12, 10, 10, 9, 8, 8, 7, 6, 5, 5, 4, 3, 2, 1]

/**
 * Relative weight of a talk landing in each block, index 0 = 8:00 (nothing
 * lands the moment the GM walks in). The shape of the day: a trade or two an
 * hour from breakfast, and clubs holding out until the last ninety minutes.
 */
export const DEADLINE_LANDING: readonly number[] = [0, 2, 3, 3, 4, 4, 4, 5, 6, 7, 8, 10, 12, 14, 15]

export type DeadlineWireKind =
  /** A deal between two other clubs. */
  | 'deal'
  /** A deal the GM made. */
  | 'you'
  /** A rival is closing on a man the GM is on. */
  | 'warning'
  /** A rival got a man the GM was on. */
  | 'snipe'
  /** A club called with an offer. */
  | 'offer'
  /** Word from the AGM about the desk. */
  | 'desk'
  /** The buzzer. */
  | 'bell'

/** One line on the wire. */
export interface DeadlineWireEntry {
  /** Minutes since midnight when it landed. */
  minute: number
  kind: DeadlineWireKind
  text: string
  teamAbbrs: string[]
  /** The AGM's aside, where there is one. */
  note?: string
  /** A deal: who sent what where, and how much it matters to this GM
   *  (3 = his own men and calls, 2 = his race, 1 = the ticker). Additive. */
  deal?: DeadlineDealSides
  size?: 1 | 2 | 3
  /** Why it is that size, as a fact. */
  why?: string
  /** Why each club did it and what it changes for the GM. Additive. */
  story?: DeadlineDealStory
}

/** A league deal explained: every line a fact read when it closed. */
export interface DeadlineDealStory { buy?: string; sell?: string; you?: string }

/** A club that lost its man today and still has the job open. */
export interface DeadlineMiss { teamId: string; playerId: string; name: string; minute: number }

/** What a caller needs, kept beside his offer (the offer itself is a trade record). */
export interface DeadlineOfferNote {
  offerId: string
  teamId: string
  playerId: string
  minute: number
  /** The need he answers, by its key ("RD:depth"), and in words. */
  need: string
  reason: string
  /** His opener was under what the GM's own books would take. */
  light?: boolean
  raised?: boolean
}

export interface DeadlineDealSide { teamId: string; playerIds: string[]; picks: string[] }
/** Each side with what it GAVE. */
export interface DeadlineDealSides { a: DeadlineDealSide; b: DeadlineDealSide }

/** A rival closing on a man the GM is engaged on. */
export interface DeadlineWarning {
  /** The talk that raised it (pendingLeagueDeals id). */
  talkId: string
  playerId: string
  /** Where he is going, and where he is now. */
  toTeamId: string
  fromTeamId: string
  /** Minute the GM was told. */
  atMinute: number
  /** The earliest the deal can land. Always at least one block after `atMinute`. */
  byMinute: number
  line: string
  status: 'live' | 'lost' | 'won' | 'off'
}

/** A club due back on the phone about one of the GM's players. */
export interface DeadlineCall {
  playerId: string
  minute: number
  /** `shop`: he put the name out. `inbound`: the club called unprompted. */
  kind: 'shop' | 'inbound'
  /** The last call booked for this name today. */
  last: boolean
  /** An unprompted call books a kind of player, not a name: who it is about is
   *  settled when it rings, by who has a real offer. Additive. */
  tier?: CallTier
}

/** A name the GM has put out today. */
export interface DeadlineShopEntry {
  playerId: string
  minute: number
  offers: number
}

/** A deal done today, for the recap card. Team fields are team ids. */
export interface DeadlineRecapEntry {
  teamA: string
  teamB: string
  aGave: string[]
  bGave: string[]
}

/** Why a jump or a sim stopped short of where the GM aimed it. */
export type DeadlineStop = 'warning' | 'lastCall' | 'question' | 'breaking' | null

/** An offer that left the GM's phone, and why. `playerId`: the man of his they wanted. */
export interface DeadlinePhoneEnd { minute: number; teamId: string; playerId?: string; text: string }

/** The whole inside of the day. Additive on CareerSnapshot; JSON-safe. */
export interface DeadlineClockState {
  minute: number
  /** Blocks walked so far, the seed axis for every roll in the day. */
  tick: number
  closed: boolean
  wire: DeadlineWireEntry[]
  /** Names the GM flagged off the board. */
  watching: string[]
  shopped: DeadlineShopEntry[]
  calls: DeadlineCall[]
  warnings: DeadlineWarning[]
  recap: DeadlineRecapEntry[]
  /** Unsolicited offers tabled so far. */
  inbound: number
  /** Deals the league did / deals the GM did. */
  dealsLeague: number
  dealsYou: number
  /** The 2:30 stop has been used; a second sim runs through it. */
  lastCallShown: boolean
  stop: DeadlineStop
  /** The questions in the GM's room today (deadlineRoom.ts). Additive. */
  room?: RoomState
  /** What the insiders have said on air (deadlineBroadcast.ts). Additive. */
  air?: AirReport[]
  airUsed?: string[]
  /** How the day's talks ended, for the insiders' follow-ups. Additive. */
  ends?: TalkEnd[]
  /** The minute the GM left the rest of the day to his assistant. Additive. */
  delegatedAt?: number
  /** Trades the league is headed for today. Additive. */
  target?: number
  missed?: DeadlineMiss[]
  notes?: DeadlineOfferNote[]
  /** The need the GM's club woke up with, for the end of the day. Additive. */
  myNeeds?: Array<{ key: string; label: string }>
  /** Calls that ended without his answer, with what became of each. Additive. */
  phoneEnds?: DeadlinePhoneEnd[]
  /** The minute the last jump of the clock started from. Additive. */
  jumpFrom?: number
  /** Offers that ran out on his desk at the buzzer. Additive. */
  diedOnDesk?: number
}

export function createDeadlineClock(): DeadlineClockState {
  return {
    minute: DEADLINE_OPEN_MIN,
    tick: 0,
    closed: false,
    wire: [],
    watching: [],
    shopped: [],
    calls: [],
    warnings: [],
    recap: [],
    inbound: 0,
    dealsLeague: 0,
    dealsYou: 0,
    lastCallShown: false,
    stop: null,
  }
}

/** "8:00 AM" / "2:30 PM". */
export function clockLabel(minute: number): string {
  const h24 = Math.floor(minute / 60)
  const m = minute % 60
  const suffix = h24 >= 12 ? 'PM' : 'AM'
  const h = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h}:${m.toString().padStart(2, '0')} ${suffix}`
}

/** "6h 30m to the buzzer" / "30m to the buzzer" / "Window shut". */
export function buzzerLabel(state: Pick<DeadlineClockState, 'minute' | 'closed'>): string {
  if (state.closed) return 'Window shut'
  const left = Math.max(0, DEADLINE_CLOSE_MIN - state.minute)
  const h = Math.floor(left / 60)
  const m = left % 60
  return h > 0 ? `${h}h ${m.toString().padStart(2, '0')}m to the buzzer` : `${m}m to the buzzer`
}

/** 0 at 08:00, 1 at the buzzer. */
export function dayProgress(minute: number): number {
  return Math.max(0, Math.min(1, (minute - DEADLINE_OPEN_MIN) / (DEADLINE_CLOSE_MIN - DEADLINE_OPEN_MIN)))
}

/** The stops the GM can jump to: every hour, then the last half-hour. */
export function deadlineStops(): number[] {
  const out: number[] = []
  for (let m = DEADLINE_OPEN_MIN + 60; m < DEADLINE_CLOSE_MIN; m += 60) out.push(m)
  out.push(DEADLINE_LAST_MIN)
  return out
}

/** The clock minute a block index stands for. */
export function blockMinute(block: number): number {
  return DEADLINE_OPEN_MIN + block * DEADLINE_BLOCK_MIN
}

/** The block a talk open at `block` lands in: always a later one, drawn from
 *  the day's shape. `roll` is a seeded 0..1. */
export function landingBlock(block: number, roll: number): number {
  const from = Math.min(block + 1, DEADLINE_BLOCKS)
  let total = 0
  for (let b = from; b <= DEADLINE_BLOCKS; b++) total += DEADLINE_LANDING[b] ?? 0
  let left = roll * total
  for (let b = from; b <= DEADLINE_BLOCKS; b++) {
    left -= DEADLINE_LANDING[b] ?? 0
    if (left < 0) return b
  }
  return DEADLINE_BLOCKS
}

/**
 * The minutes a shopped name gets call-backs, measured from when the GM put
 * him out. First reply next block, then further out. Only stops he can still
 * answer count; a name put out at 2:30 gets its answers on the spot.
 */
export function shopCallMinutes(minute: number, rollA: number, rollB: number): number[] {
  const out: number[] = []
  for (const blocks of [1, 2 + rollA, 4 + rollA + rollB]) {
    const at = minute + blocks * DEADLINE_BLOCK_MIN
    if (at <= DEADLINE_LAST_MIN) out.push(at)
  }
  return out.length > 0 ? out : [minute]
}

/* ─────────────────────────────── the wire's lines ─────────────────────────────── */

/** Stable pick: same key, same line, so a re-read never rewrites the wire. */
function pick(pool: readonly string[], key: string): string {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return pool[(h >>> 0) % pool.length]!
}

function fill(line: string, slots: Record<string, string>): string {
  return line.replace(/\{(\w+)\}/g, (_, k: string, at: number) => {
    const v = slots[k] ?? ''
    // Clubs are spoken with their article: "the Detroit Motormen closed it".
    return k === 'rival' || k === 'seller' || k === 'club' ? theClub(v, at === 0 || line.slice(0, at).endsWith('. ')) : v
  })
}

/** The AGM, clipped. Slots: player, rival, seller, by. */
export const WARNING_LINES: readonly string[] = [
  '{rival} are close on {player}. If we want him, we move before {by}.',
  '{player} is about to go to {rival}. We have until {by}.',
  '{seller} have an offer from {rival} for {player} and they like it. Call before {by}.',
  'Heads up on {player}. {rival} are in deep, and it gets done by {by} unless we step in.',
  '{rival} and {seller} are down to paperwork on {player}. {by} is the line.',
]

/** Slots: player, rival. */
export const SNIPE_LINES: readonly string[] = [
  'That was our man. {rival} got there first.',
  '{player} is off the board. {rival} closed it.',
  'We were on {player}. {rival} made the better call.',
]

/** Slots: player, rival. */
export const FELL_THROUGH_LINES: readonly string[] = [
  '{rival} are out on {player}. The talks fell apart.',
  'Nothing doing between {rival} and {player} after all. He is still there.',
]

/** Slots: club, gm, player. */
export const OFFER_LINES: readonly string[] = [
  '{club} call about {player}. Offer on the desk.',
  '{gm} is on the line from {club} about {player}.',
  '{club} are in on {player}. Their offer is on the desk.',
  '{club} want {player}. {gm} has put a number down.',
]

/** Slots: player. */
export const NO_TAKERS_LINES: readonly string[] = [
  'Nobody came in on {player}.',
  'No takers for {player} today.',
]

export function warningLine(slots: { player: string; rival: string; seller: string; by: string }, key: string): string {
  return fill(pick(WARNING_LINES, key), slots)
}
export function snipeLine(slots: { player: string; rival: string }, key: string): string {
  return fill(pick(SNIPE_LINES, key), slots)
}
export function fellThroughLine(slots: { player: string; rival: string }, key: string): string {
  return fill(pick(FELL_THROUGH_LINES, key), slots)
}
export function offerLine(slots: { club: string; gm: string; player: string }, key: string): string {
  return fill(pick(OFFER_LINES, key), slots)
}
export function noTakersLine(slots: { player: string }, key: string): string {
  return fill(pick(NO_TAKERS_LINES, key), slots)
}

/** The 2:30 line. Only written with offers on the desk. */
export function lastCallLine(offers: number): string {
  return offers === 1
    ? 'Thirty minutes left, and one offer still on your desk. It dies at the buzzer.'
    : `Thirty minutes left, and ${offers} offers still on your desk. They die at the buzzer.`
}

/** The buzzer. */
export function bellLine(league: number, you: number): string {
  const deals = (n: number): string => `${n} deal${n === 1 ? '' : 's'}`
  if (you === 0) return `3:00 PM. The window is shut. ${deals(league)} around the league, none of them yours.`
  return `3:00 PM. The window is shut. ${deals(league)} around the league, ${you} yours.`
}
