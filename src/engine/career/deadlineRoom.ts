/**
 * THE ROOM on deadline day: the few real questions the GM is asked, the staff
 * who disagree about them, and what became of each call (docs/MEETINGS-DESIGN.md,
 * Read → Bet → Payoff → Learn). Career gathers the facts and pulls the levers
 * (trades, watch list, shop list); this module decides who argues what.
 *
 * A question is asked only when at least one man has a true reason to do it and
 * another has a true reason not to. No reason, no line; no disagreement, no
 * question. Pure and seeded: same facts, same room.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { capSentences, theClub } from '@engine/story/prose'
import { pickFresh } from './staffMeetingLines'
import { registerOf, speakExchange, spoken, type Stance, type Take, type TakeBias, type TakeCallback, type TakeSpeaker } from './meetingTakes'
import * as L from './deadlineRoomLines'

/** At most this many questions a day: two booked ones, and a rival closing on
 *  a man he is on, which cannot wait. */
export const ROOM_MAX_QUESTIONS = 3
/** The earliest block each booked question can come up in (0 = 8:00, 7 = 11:30). */
export const ROOM_SLOTS: readonly number[] = [0, 7]
/** An unanswered question stands this long, then the day moves on without it. */
export const ROOM_ANSWER_MIN = 90
/** Games played since the deadline before a call is judged. */
export const ROOM_VERDICT_GAMES = 10
/** Settled calls kept in the save. */
export const ROOM_BETS_KEPT = 36

export type RoomKind = 'buy' | 'sell' | 'offer' | 'closing'
export type RoomChoice = 'pay' | 'watch' | 'leave' | 'shop' | 'keep' | 'accept' | 'wait' | 'pass'

export interface RoomLine {
  speakerId: string
  name: string
  title: string
  faceId?: string
  stance: Stance
  text: string
  /** The lean the GM can learn to hear ("trusts veterans over kids"). */
  biasNote?: string
}

export interface RoomOption {
  id: RoomChoice
  label: string
  /** What the GM puts up. */
  stake: string
  /** What he gets, or what happens next. */
  result: string
  /** Whose side this is: the men for it, the men against, or neither. */
  side: Stance | 'none'
}

export interface RoomResult {
  minute: number
  kind: string
  speakerId: string
  name: string
  title: string
  faceId?: string
  text: string
}

export interface RoomPackage {
  label: string
  give: { playerIds: string[]; pickIds: string[] }
  /** Who in the room will not put his name to this one (speaker ids): his own read of it is an overpay. Additive. */
  against?: string[]
}

/** What the assistant GM says of a deal at the trade desk: 'steep' and 'over' we pay too much, 'blocked' it cannot be done as it stands. */
export type DeskRead = 'good' | 'fair' | 'over' | 'steep' | 'blocked'

export interface RoomQuestion {
  id: string
  kind: RoomKind
  minute: number
  /** When it lapses. */
  byMinute: number
  playerId: string
  /** The other club in it: his club, or the club offering. */
  teamId: string
  last: string
  headline: string
  /** Why this man is in front of the GM: his list, a need, an offer, his club's reason. Additive. */
  why?: string
  /** The read: plain facts, already in words. */
  facts: string[]
  options: RoomOption[]
  takes: RoomLine[]
  give?: { playerIds: string[]; pickIds: string[] }
  /** What his club would take, as packages to open on the trade desk: the GM changes them and sends one himself, or not. */
  packages?: RoomPackage[]
  offerId?: string
  /** What we would send / what we would get, in words, for the follow-up. */
  price?: string
  got?: string
  status: 'open' | 'answered' | 'lapsed' | 'moot'
  chosen?: RoomChoice
  answeredMinute?: number
  reactions?: RoomLine[]
  /** How the answer landed when it did not go through as asked. */
  note?: string
  result?: RoomResult
}

export interface RoomState {
  questions: RoomQuestion[]
  /** Variant ids said today, so nothing is said twice. */
  used: string[]
}

export type BetDid = 'bought' | 'passed' | 'kept' | 'sold'

/** A deadline call that can still come back months on. */
export interface DeadlineBet {
  id: string
  year: number
  did: BetDid
  choice: RoomChoice
  playerId: string
  name: string
  age: number
  position: string
  /** The other club: where he came from, went, or would have gone. */
  teamId: string
  price?: string
  got?: string
  expiring: boolean
  base: { gp: number; pts: number; pm: number }
  takes: Array<{ speakerId: string; name: string; title: string; stance: Stance; line: string; faceId?: string; demeanor?: string }>
  /** Which stance the GM sided with. */
  sided: Stance | 'none'
  status: 'open' | 'settled'
  /** The stance the results favoured. */
  favoured?: Stance | 'mixed'
  stat?: string
  settledYear?: number
  settledDay?: number
  text?: string
  july?: 'walked' | 'signed'
}

/* ────────────────────────── the cast ────────────────────────── */

/** 'py' (the physio) and 'an' (a hired data analyst) sit in on the staff meeting (staffRoom.ts). */
export type RoomSeat = 'hc' | 'ac' | 'agm' | 'sc' | 'py' | 'an'
export interface RoomPerson extends TakeSpeaker { seat: RoomSeat; title: string; faceId?: string }

/* ────────────────────────── the facts and the reasons ────────────────────────── */

export interface RoomFacts {
  kind: RoomKind
  last: string
  name: string
  age: number
  position: string
  gp: number
  pts: number
  pkMin: number
  blocks: number
  hits: number
  /** Our need he answers, with its article ("a top-four defenceman"). */
  need?: string
  race: { inSpot: boolean; gap: number; left: number; gp: number }
  /** A free agent this July, unsigned. */
  expiring: boolean
  years: number
  capHit: string
  /** The pieces we would send, in words, and what is in them. */
  price?: string
  priceFirst?: boolean
  kid?: { last: string; age: number }
  man?: { last: string }
  /** Cap room left after it, in dollars, and in words. */
  roomAfter?: number
  roomWords?: string
  letter?: 'captain' | 'alternate'
  /** What they have put on the table for him. */
  ret?: string
  /** The assistant GM's own read of this deal at the trade desk: he says the same thing in here. */
  desk?: DeskRead
  /** What they offer, in words, whatever it is worth ({ret} is only set when it is a fair return). */
  got?: string
  /** How far over the cap it puts us, in words. */
  overCap?: string
  ready?: { last: string; age: number; points: number; games: number }
}

/** One true thing to say on one side, and who in the room would raise it (by seat, how strongly). */
export interface Reason {
  key: string
  side: Stance
  by: Partial<Record<RoomSeat, number>>
  pool: ContentVariant[]
  ctx: Record<string, string | number | boolean>
  slots: Record<string, string>
}

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
const points = (n: number): string => `${spoken(n)} point${n === 1 ? '' : 's'}`

/** Every true reason in the room, and who would raise it. */
export function roomReasons(f: RoomFacts): Reason[] {
  const out: Reason[] = []
  const base = {
    last: f.last, name: f.name, age: String(f.age), left: String(f.race.left), Left: String(f.race.left),
    price: f.price ?? '', Price: cap(f.price ?? ''), ret: f.ret ?? '', Ret: cap(f.ret ?? ''), cap: f.capHit, Cap: f.capHit,
  }
  const add = (key: string, side: Stance, by: Reason['by'], pool: ContentVariant[], ctx: Reason['ctx'] = {}, slots: Record<string, string> = {}): void => {
    out.push({ key, side, by, pool, ctx, slots: { ...base, ...slots } })
  }
  const buying = f.kind === 'buy' || f.kind === 'closing'
  const side = buying ? 'theirs' : 'ours'
  // "Get him" is a reason to buy and a reason not to sell.
  const likeHim: Stance = buying ? 'for' : 'against'
  const notHim: Stance = buying ? 'against' : 'for'
  const gp = Math.max(1, f.gp)

  if (f.gp >= 20) {
    const pk = Math.round(f.pkMin * 2) / 2
    const job = pk >= 1.5 ? { what: 'pk', v: Number.isInteger(pk) ? spoken(pk) : String(pk) }
      : f.blocks / gp >= 1.3 ? { what: 'blocks', v: spoken(f.blocks) }
        : f.hits / gp >= 1.8 ? { what: 'hits', v: spoken(f.hits) } : null
    if (job) add('job', likeHim, { hc: 3, ac: 2 }, L.ROOM_JOB_POOL, { what: job.what, side }, { value: job.v, Value: cap(job.v) })
    const pace = f.pts / gp
    const hot = f.position === 'D' ? pace >= 0.45 : pace >= 0.6
    const cold = f.position === 'D' ? pace < 0.15 : pace < 0.32
    const pts = { pts: spoken(f.pts), Pts: cap(spoken(f.pts)), gp: spoken(f.gp) }
    if (hot) add('points', likeHim, { ac: 3, hc: 2 }, L.ROOM_POINTS_POOL, { side, hot: true }, pts)
    if (cold && f.pts > 1) add('points', notHim, { ac: 2, sc: 1 }, L.ROOM_POINTS_POOL, { side, hot: false }, pts)
  }

  const gap = Math.abs(f.race.gap)
  const race = { gap: points(gap), Gap: cap(points(gap)) }
  const live = f.race.gp >= 30 && f.race.left > 0
  if (buying) {
    if (f.need) add('need', 'for', { ac: 3, hc: 2, agm: 1 }, L.ROOM_NEED_POOL, {}, { need: f.need, Need: cap(f.need) })
    if (live && gap >= 1 && gap <= 6) add('race', 'for', { hc: 3, agm: 1 }, L.ROOM_RACE_POOL, { say: f.race.inSpot ? 'buyIn' : 'buyOut' }, race)
    if (f.price) {
      if (!f.priceFirst && !f.kid && !f.man) add('cheap', 'for', { agm: 3, sc: 1 }, L.ROOM_CHEAP_POOL)
      else if (f.priceFirst) add('price', 'against', { agm: 3, sc: 1 }, L.ROOM_PRICE_POOL, { rental: f.expiring })
    }
    if (f.kid) add('kid', 'against', { sc: 4, agm: 1 }, L.ROOM_KID_POOL, {}, { kid: f.kid.last, age: String(f.kid.age) })
    if (f.man) add('man', 'against', { hc: 3, ac: 3 }, L.ROOM_MAN_POOL, {}, { man: f.man.last })
    if (!f.expiring && f.years >= 3 && f.age >= 29) {
      add('term', 'against', { agm: 3, sc: 2 }, L.ROOM_TERM_POOL, {}, { years: spoken(f.years - 1), Years: cap(spoken(f.years - 1)) })
    }
    if (f.roomAfter !== undefined && f.roomAfter < 1_500_000 && f.roomWords) {
      add('cap', 'against', { agm: 2 }, L.ROOM_CAP_POOL, {}, { room: f.roomWords, Room: f.roomWords })
    }
  } else {
    if (f.ret) add('return', 'for', { agm: 4, sc: 1 }, L.ROOM_RETURN_POOL, { expiring: f.expiring })
    if (f.expiring) add('walks', 'for', { agm: 3, sc: 1 }, L.ROOM_WALKS_POOL)
    if (f.age >= 31) add('age', 'for', { agm: 2, sc: 2 }, L.ROOM_AGE_POOL)
    if (live && !f.race.inSpot && gap >= 7) add('race', 'for', { agm: 2, sc: 1 }, L.ROOM_RACE_POOL, { say: 'sellOut' }, race)
    if (live && (f.race.inSpot || gap <= 4)) add('race', 'against', { hc: 3, ac: 1 }, L.ROOM_RACE_POOL, { say: 'keepIn' }, race)
    if (f.ready) {
      add('ready', 'for', { sc: 3, ac: 2 }, L.ROOM_READY_POOL, {}, {
        kid: f.ready.last, age: String(f.ready.age),
        points: spoken(f.ready.points), Points: cap(spoken(f.ready.points)), games: spoken(f.ready.games),
      })
    }
    if (f.letter) add('letter', 'against', { hc: 4, ac: 2 }, L.ROOM_LETTER_POOL, { captain: f.letter === 'captain' })
  }
  return f.desk ? deskStand(out, f, f.desk, base, buying) : out
}

/**
 * One man, one opinion. The assistant GM reads every deal at the trade desk, so
 * his seat in here follows that read: an overpay there is a no here, for that
 * reason; a deal he likes there he does not argue down here. What he may not
 * say is left to the others, who are free to disagree with him.
 */
function deskStand(reasons: Reason[], f: RoomFacts, desk: DeskRead, base: Reason['slots'], buying: boolean): Reason[] {
  const mine = (r: Reason): boolean => {
    if (desk === 'good') return r.side === 'for'
    // An even deal: he does not call it dear, and he does not call it a steal.
    if (desk === 'fair') return r.key !== 'price' && r.key !== 'cheap' && r.key !== 'return'
    return r.side === 'against'
  }
  const out = reasons.map((r): Reason => {
    if (r.by.agm === undefined || mine(r)) return r
    const { agm: _agm, ...by } = r.by
    // Somebody still counts the picks when he does not.
    return { ...r, by: r.key === 'price' ? { ...by, sc: 3, ac: 1 } : by }
  })
  if (desk === 'over' || desk === 'steep') {
    const slots = { ...base, got: f.got ?? '', Got: cap(f.got ?? '') }
    if (buying ? f.price : f.got) out.push({ key: 'overpay', side: 'against', by: { agm: 9 }, pool: L.ROOM_OVERPAY_POOL, ctx: { buying, steep: desk === 'steep' }, slots })
  }
  if (desk === 'blocked' && f.overCap) out.push({ key: 'overCap', side: 'against', by: { agm: 9 }, pool: L.ROOM_OVER_CAP_POOL, ctx: {}, slots: { ...base, over: f.overCap, Over: f.overCap } })
  return out
}

export interface RoomLeans { hcYouth: number; agmCaution: number }

/**
 * Who takes which side. Each man goes where his own reasons (and his lean) are
 * heaviest and says the one nobody has said yet. Null when they all agree and
 * nobody has a true reason on the other side: then there is nothing to ask.
 */
export function castArgument(
  reasons: Reason[], cast: RoomPerson[], leans: RoomLeans, callbacks: ReadonlyMap<string, TakeCallback> = new Map(),
  room: {
    /** How much his own habits add to a reason he would already raise. Replaces the deadline leans. */
    pull?: (p: RoomPerson, r: Reason) => number
    /** The habit he gives away while saying it. */
    bias?: (p: RoomPerson, r: Reason) => TakeBias | undefined
    /** At most this many speak; the quietest drop out, never a whole side. */
    max?: number
  } = {},
): Take[] | null {
  const lean = (p: RoomPerson, r: Reason): number => {
    const w = r.by[p.seat] ?? 0
    if (w === 0) return 0
    if (room.pull) return Math.max(0.1, w + room.pull(p, r))
    if (p.seat === 'agm' && leans.agmCaution >= 13 && (r.key === 'price' || r.key === 'term' || r.key === 'cap')) return w + 1
    if (p.seat === 'hc' && leans.hcYouth <= 9 && (r.key === 'need' || r.key === 'job' || r.key === 'letter')) return w + 1
    return w
  }
  const taken = new Set<string>()
  const picks: Array<{ p: RoomPerson; r: Reason; w: number }> = []
  const bestFor = (p: RoomPerson, side?: Stance): { r: Reason; w: number } | null => {
    let best: { r: Reason; w: number } | null = null
    for (const r of reasons) {
      if (taken.has(r.key) || (side && r.side !== side)) continue
      const w = lean(p, r)
      if (w > 0 && (!best || w > best.w)) best = { r, w }
    }
    return best
  }
  for (const p of cast) {
    const b = bestFor(p)
    if (!b) continue
    taken.add(b.r.key)
    picks.push({ p, ...b })
  }
  const sides = new Set(picks.map((x) => x.r.side))
  if (picks.length === 0) return null
  if (sides.size < 2) {
    // One of them has a case for the other side, even if it is not his first thought.
    const other: Stance = picks[0]!.r.side === 'for' ? 'against' : 'for'
    let swap: { i: number; r: Reason; w: number } | null = null
    if (picks.length >= 2) {
      picks.forEach((x, i) => {
        const alt = bestFor(x.p, other)
        if (alt && (!swap || alt.w - x.w > swap.w - picks[swap.i]!.w)) swap = { i, r: alt.r, w: alt.w }
      })
    }
    const s = swap as { i: number; r: Reason; w: number } | null
    if (!s) return null
    picks[s.i] = { p: picks[s.i]!.p, r: s.r, w: s.w }
  }
  // Strongest voice first, then back and forth, so every line answers somebody.
  picks.sort((a, b) => b.w - a.w || (a.p.id < b.p.id ? -1 : 1))
  while (room.max !== undefined && picks.length > room.max) {
    let i = picks.length - 1
    while (i >= 0 && picks.filter((y) => y.r.side === picks[i]!.r.side).length < 2) i--
    if (i < 0) break
    picks.splice(i, 1)
  }
  const first = picks[0]!
  const same = picks.filter((x) => x !== first && x.r.side === first.r.side)
  const opp = picks.filter((x) => x.r.side !== first.r.side)
  const order = [first]
  while (same.length || opp.length) {
    const wantOpp = order[order.length - 1]!.r.side === first.r.side
    order.push((wantOpp ? opp.shift() ?? same.shift() : same.shift() ?? opp.shift())!)
  }
  return order.map((x, i): Take => {
    const prev = i > 0 ? order[i - 1]! : undefined
    const bias: TakeBias | undefined = room.bias ? room.bias(x.p, x.r) : x.p.seat === 'hc' && leans.hcYouth <= 9 && x.r.key === 'job' ? { kind: 'vets' }
      : x.p.seat === 'agm' && leans.agmCaution >= 13 && x.r.key === 'price' ? { kind: 'picks' } : undefined
    const cb = callbacks.get(x.p.id)
    return {
      speaker: { id: x.p.id, name: x.p.name, role: x.p.role, ...(x.p.demeanor !== undefined ? { demeanor: x.p.demeanor } : {}) },
      stance: x.r.side,
      fact: { kind: 'line', pool: x.r.pool, ctx: x.r.ctx, slots: x.r.slots },
      ...(bias ? { bias } : {}),
      ...(prev ? { replyTo: prev.p.id } : {}),
      ...(cb ? { callback: cb } : {}),
    }
  })
}

/** The argument, spoken. `used` collects the variant ids. */
export function speakRoom(takes: Take[], cast: RoomPerson[], key: string, used: Set<string>): RoomLine[] {
  const by = new Map(cast.map((p) => [p.id, p]))
  return speakExchange(takes, { key, avoid: new Set(used), used }).map((l) => {
    const p = by.get(l.speakerId)
    return {
      speakerId: l.speakerId, name: l.speaker, title: p?.title ?? '', stance: l.stance, text: l.text,
      ...(p?.faceId ? { faceId: p.faceId } : {}),
      ...(l.biasNote ? { biasNote: l.biasNote } : {}),
    }
  })
}

/** One line from a room pool. '' when nothing fits. */
export function sayRoom(pool: ContentVariant[], ctx: Record<string, string | number | boolean>, key: string, slots: Record<string, string>, used: Set<string>): string {
  const v = pickFresh(pool, ctx, key, used, used)
  return v ? capSentences(renderTemplate(v.text, slots)) : ''
}

/* ────────────────────────── the stake ────────────────────────── */

/** The answers to a question, each saying what goes up and what follows. */
export function roomOptions(kind: RoomKind, s: { last: string; club: string; price: string; got: string; offerDies: string; expiring: boolean }): RoomOption[] {
  switch (kind) {
    case 'buy': return [
      { id: 'pay', label: 'Make an offer', stake: cap(s.price), result: 'Opens on the trade desk. You send it', side: 'for' },
      { id: 'watch', label: 'Stay on him', stake: 'Nothing yet', result: 'You are told before anyone else closes on him', side: 'none' },
      { id: 'leave', label: `Leave ${s.last}`, stake: 'Nothing', result: 'He stays on the market for everybody else', side: 'against' },
    ]
    case 'closing': return [
      { id: 'pay', label: 'Make an offer now', stake: cap(s.price), result: 'Opens on the trade desk. You send it', side: 'for' },
      { id: 'leave', label: 'Let him go', stake: `Your shot at ${s.last}`, result: 'Their deal can land in the next half-hour', side: 'against' },
    ]
    case 'sell': return [
      { id: 'shop', label: 'Put his name out', stake: `Every club knows ${s.last} is available`, result: 'Clubs call back through the day. You can still say no', side: 'for' },
      { id: 'keep', label: `Keep ${s.last}`, stake: s.expiring ? 'He can leave for nothing in July' : 'He is a year older next time you try', result: 'He plays for you the rest of the way', side: 'against' },
    ]
    case 'offer': return [
      { id: 'accept', label: 'Accept their offer', stake: s.price ? cap(s.price) : s.last, result: cap(s.got), side: 'for' },
      { id: 'wait', label: 'Make them wait', stake: 'They can pull it', result: `It stays on your phone until ${s.offerDies}`, side: 'none' },
      { id: 'pass', label: 'Turn it down', stake: 'The offer is gone', result: `${s.last} stays`, side: 'against' },
    ]
  }
}

/* ────────────────────────── after the call ────────────────────────── */

/** The two men it matters to: one it went for, one it went against. */
export function roomReactions(q: Pick<RoomQuestion, 'id' | 'takes' | 'last'>, choice: Pick<RoomOption, 'id' | 'side'> | { id: string; side: Stance | 'none' }, cast: RoomPerson[], used: Set<string>, club: { city: string }): RoomLine[] {
  const key = `${q.id}|${choice.id}`
  const by = new Map(cast.map((p) => [p.id, p]))
  if (choice.side === 'none') {
    const agm = cast.find((p) => p.seat === 'agm')
    const text = agm ? sayRoom(L.ROOM_WAIT_POOL, { what: choice.id === 'watch' ? 'watch' : 'wait' }, key, { last: q.last, city: club.city }, used) : ''
    return agm && text ? [{ speakerId: agm.id, name: agm.name, title: agm.title, stance: 'for', text, ...(agm.faceId ? { faceId: agm.faceId } : {}) }] : []
  }
  const out: RoomLine[] = []
  for (const backed of [true, false]) {
    const t = q.takes.find((x) => (x.stance === choice.side) === backed)
    const p = t && by.get(t.speakerId)
    if (!t || !p) continue
    const text = sayRoom(L.ROOM_REACT_POOL, { reg: registerOf(p.demeanor), backed }, `${key}|${backed}`, {}, used)
    if (text) out.push({ speakerId: t.speakerId, name: t.name, title: t.title, stance: t.stance, text, ...(t.faceId ? { faceId: t.faceId } : {}) })
  }
  return out
}

/* ────────────────────────── months on ────────────────────────── */

export interface BetSince { gp: number; pts: number; pm: number }

/**
 * Which side the games favoured. "For" is always "do the deal". For a man we
 * bought or let go elsewhere, his playing well favours "for"; for a man we kept
 * or sold, it favours "against". Production against his own rate before the
 * deadline, and whether his side outscored the other with him on the ice.
 */
export function betVerdict(bet: Pick<DeadlineBet, 'did' | 'base'>, since: BetSince): Stance | 'mixed' {
  const rate = since.pts / Math.max(1, since.gp)
  const was = bet.base.pts / Math.max(1, bet.base.gp)
  const p = rate >= was * 0.95 && since.pts > 0 ? 1 : rate < was * 0.65 ? -1 : 0
  const m = since.pm >= 2 ? 1 : since.pm <= -2 ? -1 : 0
  const score = p + m
  if (score === 0) return 'mixed'
  const good = score > 0
  const wanted = bet.did === 'bought' || bet.did === 'passed'
  return good === wanted ? 'for' : 'against'
}

export function sinceWords(s: BetSince): string {
  return `${s.pts === 0 ? 'no' : s.pts} point${s.pts === 1 ? '' : 's'} in ${s.gp} game${s.gp === 1 ? '' : 's'}`
}

/** The man who called it, then the man who did not. Nothing when it was too close to call. */
export function payoffLines(
  c: { id: string; name: string; young: boolean; stat: string; takes: DeadlineBet['takes']; sided: Stance | 'none'; favoured: Stance | 'mixed' }, used: Set<string>,
): RoomLine[] {
  const speaker = (t: DeadlineBet['takes'][number]): TakeSpeaker => ({ id: t.speakerId, name: t.name, role: 'agm', ...(t.demeanor ? { demeanor: t.demeanor } : {}) })
  const caller = c.takes.find((t) => t.stance === c.favoured)
  if (c.favoured === 'mixed' || !caller) return []
  const wrong = c.takes.find((t) => t.stance !== c.favoured)
  const fact = { kind: 'payoff' as const, name: c.name, young: c.young, stat: c.stat, callerId: caller.speakerId, right: true, backed: c.sided === caller.stance }
  const takes: Take[] = [{ speaker: speaker(caller), stance: caller.stance, fact }]
  if (wrong) takes.push({ speaker: speaker(wrong), stance: wrong.stance, fact, replyTo: caller.speakerId })
  return speakExchange(takes, { key: `later|${c.id}`, used }).map((l) => {
    const src = c.takes.find((t) => t.speakerId === l.speakerId)!
    return { speakerId: l.speakerId, name: l.speaker, title: src.title, stance: l.stance, text: l.text, ...(src.faceId ? { faceId: src.faceId } : {}) }
  })
}

/** The follow-up as the GM reads it: the facts, then the man who called it and the man who did not. */
export function betFollowUp(bet: DeadlineBet, since: BetSince, club: string, used: Set<string>): { text: string; lines: RoomLine[]; favoured: Stance | 'mixed' } {
  const favoured = betVerdict(bet, since)
  const stat = sinceWords(since)
  const text = sayRoom(L.ROOM_LATER_POOL, { did: bet.did }, `later|${bet.id}`, {
    name: bet.name, club: theClub(club), price: bet.price ?? '', got: bet.got ?? '', stat,
  }, used)
  return { text, lines: payoffLines({ id: bet.id, name: bet.name, young: bet.age < 23, stat, takes: bet.takes, sided: bet.sided, favoured }, used), favoured }
}

/** What each man's past deadline calls came to, for the seat beside his take. */
export function deadlineRecord(bets: readonly DeadlineBet[], name: string): { right: number; wrong: number } {
  let right = 0
  let wrong = 0
  for (const b of bets) {
    if (b.status !== 'settled' || !b.favoured || b.favoured === 'mixed') continue
    const t = b.takes.find((x) => x.name === name)
    if (!t) continue
    if (t.stance === b.favoured) right++
    else wrong++
  }
  return { right, wrong }
}

/** His most recent settled call, to throw back across the table. Only calls the GM went along with. */
export function deadlineCallbacks(bets: readonly DeadlineBet[], cast: readonly RoomPerson[], notPlayer: string): Map<string, TakeCallback> {
  const out = new Map<string, TakeCallback>()
  for (const b of bets) {
    if (b.status !== 'settled' || !b.favoured || b.favoured === 'mixed' || !b.stat || b.playerId === notPlayer) continue
    for (const p of cast) {
      const t = b.takes.find((x) => x.name === p.name)
      if (t && t.stance === b.sided) out.set(p.id, { callerId: p.id, name: b.name, young: b.age < 23, right: t.stance === b.favoured, stat: b.stat })
    }
  }
  return out
}
