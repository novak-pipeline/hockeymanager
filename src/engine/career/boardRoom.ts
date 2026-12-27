/**
 * The owner's room: Read, Bet, Payoff, Learn on top of the September meeting
 * and the April review (boardMeeting.ts keeps the choices and what they do).
 *
 * The GM puts up to two true facts in front of the owner. Each owner listens to
 * some kinds of fact and not to others, by temperament, and a card he listened
 * to stays marked for next year. Evidence that lands buys goodwill, and he does
 * not agree to a softer number without it. Evidence that does not
 * land costs nothing. Then the commitments, with the coach and the assistant GM
 * on opposite sides, each from a true reason. In April the season says which of
 * them had read the team right. Pure and seeded.
 */
import type { MeetingSpeaker } from './boardMeeting'
import { sayRoom, type RoomLine } from './deadlineRoom'
import { ROOM_REACT_POOL } from './deadlineRoomLines'
import { lastNameOf, registerOf, type Stance } from './meetingTakes'
import type { AskManView } from './staffRoom'
import { SR_PRESS_DONE_POOL } from './staffRoomLines'
import * as L from './boardRoomLines'
import { spokenRank } from '@engine/league/tiers'

/* ────────────────────────── the evidence ────────────────────────── */

export type CardId = 'results' | 'kids' | 'cap' | 'word' | 'crowd' | 'paper' | 'age'
/** What a card argues for: a softer number, a higher one, or simply you. */
export type CardFit = 'time' | 'up' | 'both'
export interface BoardCard {
  id: CardId
  label: string
  fact: string
  fits: CardFit
  players?: Array<{ playerId: string; name: string }>
  slots: Record<string, string>
}
export const CASE_MAX = 2
/** What one card that landed is worth. */
export const LAND_GOODWILL = 2
/** Patience enough that one good argument for time will do; below the second he needs two, and under that he is done waiting. */
export const PATIENCE_EASY = 60
export const PATIENCE_LOW = 30
/**
 * How many cards for time must land before he agrees to a softer number (Max, 2026-12-22: harder to persuade, and the
 * evidence has to matter). Nobody gets time for the asking, except the GM of a club that is plainly rebuilding, which is
 * an argument by itself. More than CASE_MAX is a no whatever he hears.
 */
export function cardsForTime(patience: number, rebuilding: boolean): number {
  return (patience >= PATIENCE_EASY ? 1 : patience >= PATIENCE_LOW ? 2 : CASE_MAX + 1) - (rebuilding ? 1 : 0)
}
/** Why he said no: out of patience, or nobody gave him a reason. */
export const refusalOf = (patience: number, rebuilding: boolean): 'refused' | 'unheard' => (cardsForTime(patience, rebuilding) > CASE_MAX ? 'refused' : 'unheard')

const LOVES: Record<string, readonly CardId[]> = {
  fiery: ['results', 'crowd', 'word'],
  analytical: ['cap', 'paper', 'age'],
  calm: ['kids', 'word', 'paper'],
  motivator: ['kids', 'crowd', 'results'],
  pragmatic: ['cap', 'results', 'word', 'paper'],
}
export const cardLands = (id: CardId, demeanor: string | undefined): boolean => (LOVES[demeanor ?? 'pragmatic'] ?? LOVES['pragmatic']!).includes(id)

/** The cards he put down, as the choices carry them ("kids,cap"). */
export function playedCards(cards: readonly BoardCard[] | undefined, choice: string | undefined): BoardCard[] {
  const ids = [...new Set((choice ?? '').split(','))]
  return ids.flatMap((id) => { const c = cards?.find((x) => x.id === id); return c ? [c] : [] }).slice(0, CASE_MAX)
}
export function landedCards(cards: readonly BoardCard[] | undefined, choice: string | undefined, demeanor: string | undefined, fit?: 'time' | 'up'): BoardCard[] {
  return playedCards(cards, choice).filter((c) => cardLands(c.id, demeanor) && (!fit || c.fits === fit || c.fits === 'both'))
}

/** Every number said here is a club's place. */
const ord = (place: number): string => {
  const n = spokenRank(place)
  const v = n % 100
  return `${n}${v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}
const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
const millions = (v: number): string => `$${(v / 1e6).toFixed(1)}M`

export interface BoardMan { id: string; name: string; age: number; position: string; faceId?: string; /** Last season, in words a man would say ("21 goals in 70 games"). */ line?: string; hit?: number }

/** What the career layer knows, beyond what the choices need. */
export interface BoardRoomFacts {
  /** The day of the meeting, as he would say it ("October 7, 2026"). */
  date: string
  target: number
  /** The softer and the raised number, when they are on offer. */
  softer?: number
  raised: number
  /** Where the roster ranks in the league, best first. */
  paper: number
  teamCount: number
  last?: { rank: number; asked: number }
  capRoom: number
  over: number
  coreAge: number
  fanInterest: number
  kids: BoardMan[]
  vets: BoardMan[]
  /** The contract the assistant GM would move first. */
  heavy?: BoardMan
}

export function boardCards(f: BoardRoomFacts, memory: readonly BoardMemory[]): BoardCard[] {
  const out: BoardCard[] = []
  if (f.last && f.last.rank < f.last.asked) {
    out.push({ id: 'results', fits: 'up', label: 'Last season', fact: `You finished ${ord(f.last.rank)}. He had asked for ${ord(f.last.asked)}.`, slots: { rank: ord(f.last.rank), asked: ord(f.last.asked) } })
  }
  const kids = f.kids.slice(0, 2)
  if (kids.length > 0) {
    out.push({
      id: 'kids', fits: 'time', label: kids.length > 1 ? 'The kids' : 'The kid', players: kids.map((k) => ({ playerId: k.id, name: k.name })),
      fact: kids.map((k) => k.line ? `${k.name}, ${k.age}: ${k.line}.` : `${k.name} is ${k.age}.`).join(' '), slots: { kid: lastNameOf(kids[0]!.name) },
    })
  }
  const kept = memory.flatMap((m) => m.promises.filter((p) => p.kept).map((p) => ({ p, m }))).slice(-1)[0]
  if (kept) out.push({ id: 'word', fits: 'both', label: 'Your word', fact: `On ${kept.m.date} you told him ${kept.p.said}. You kept it.`, slots: { said: kept.p.said } })
  if (f.capRoom >= 2_000_000) out.push({ id: 'cap', fits: 'up', label: 'The cap sheet', fact: `${millions(f.capRoom)} of cap room, with the roster signed.`, slots: { room: millions(f.capRoom) } })
  if (f.fanInterest >= 62) out.push({ id: 'crowd', fits: 'both', label: 'The building', fact: 'Tickets are selling and the town is talking about the club.', slots: {} })
  if (Math.abs(f.paper - f.target) >= 2) {
    out.push({ id: 'paper', fits: f.paper > f.target ? 'time' : 'up', label: 'The roster on paper', fact: `Your roster ranks ${ord(f.paper)} of ${f.teamCount}. He is asking for ${ord(f.target)}.`, slots: { paper: ord(f.paper) } })
  }
  const age = Math.round(f.coreAge)
  if (f.coreAge <= 26.4 || f.coreAge >= 29.5) {
    out.push({ id: 'age', fits: f.coreAge <= 26.4 ? 'time' : 'up', label: 'The age of the core', fact: `Your six best players are ${age} on average. ${f.coreAge <= 26.4 ? 'They are still getting better.' : 'They will not wait.'}`, slots: { age: String(age) } })
  }
  return out
}

/* ────────────────────────── what he remembers ────────────────────────── */

/** One September in the owner's room, kept in the save. */
export interface BoardMemory {
  year: number
  /** "October 7, 2026". */
  date: string
  owner: string
  teamId: string
  objective: string
  target: number
  /** Card ids he put down, and which of them the owner took. */
  cards: string[]
  landed: string[]
  granted?: boolean
  promises: Array<{ kind: string; said: string; kept?: boolean }>
  /** Who argued what about the number. For = ask for time, against = aim higher. */
  takes: Array<{ name: string; stance: Stance; line: string }>
  finish?: number
  /** Which side the season favoured. */
  favoured?: Stance | 'mixed'
  /** What the GM answered in April, and the trust it carries into the next September. */
  april?: { answer: string; confidence: number; patience: number; done?: boolean }
}
export const BOARD_YEARS_KEPT = 8

/** A commitment as the owner quotes it. */
export function promiseSaid(kind: string, value: number): string {
  switch (kind) {
    case 'finishAtLeast': return value <= 1 ? 'first overall' : spokenRank(value) === 1 ? 'first' : `${ord(value)} or better`
    case 'playoffBerth': return 'the playoffs'
    case 'youthGames': return 'forty games each for two kids'
    case 'shedSalary': return 'the payroll under the cap'
    case 'marqueeName': return 'a big name in this building'
    default: return 'you would get it done'
  }
}

/** The season is in: who had read the team right. A finish on the number is nobody's win. */
export const seasonFavours = (finish: number, target: number): Stance | 'mixed' => (finish > target ? 'for' : finish < target ? 'against' : 'mixed')

export function boardRecord(memory: readonly BoardMemory[], name: string): { right: number; wrong: number } {
  let right = 0, wrong = 0
  for (const m of memory) {
    const t = m.takes.find((x) => x.name === name)
    if (!t || !m.favoured || m.favoured === 'mixed') continue
    if (t.stance === m.favoured) right++; else wrong++
  }
  return { right, wrong }
}

/* ────────────────────────── the page ────────────────────────── */

export interface BoardOptionView { id: string; label: string; stake: string; result: string; side: 'for' | 'against' | 'none' }
export interface BoardRankView { name: string; rank: number; faceId?: string; mark?: 'ours' | 'book' }
export interface BoardAskView {
  id: string
  title: string
  why: string
  /** How the owner puts the question. */
  ownerAsks?: string
  men: AskManView[]
  ranks?: BoardRankView[]
  sides: [string, string]
  takes: RoomLine[]
  /** What each has left if the GM pushes him. */
  more: Record<string, string>
  after: Record<string, RoomLine[]>
  options: BoardOptionView[]
  /** The owner's words to each answer. */
  says: Record<string, string>
}
export interface BoardRoomView {
  date: string
  /** How he feels about you today. */
  mood: string
  greeting: string
  /** An old commitment, brought up. */
  recall?: string
  /** His book: what you told him before, and what became of it. */
  book: Array<{ date: string; said: string; kept?: boolean }>
  cards: Array<{ id: CardId; label: string; fact: string; players?: Array<{ playerId: string; name: string }>; /** What he made of this card before. */ before?: string; reply: string; lands: boolean; time: boolean }>
  heard: Record<'none' | 'some' | 'all' | 'silent', string>
  /** Cards for time that must land before he agrees to wait (more than two = never). */
  need: number
  asks: BoardAskView[]
  /** Everybody who speaks, with his record. Filled in by the career layer. */
  people: import('./views').StaffMeetingPersonView[]
}

/** How he feels about you, in words. */
export function ownerMood(confidence: number, patience: number): string {
  const c = confidence >= 75 ? 'He believes in you' : confidence >= 55 ? 'He is with you' : confidence >= 35 ? 'He has doubts about you' : 'He is close to a change'
  const p = patience >= 65 ? 'and he can wait' : patience >= PATIENCE_LOW ? 'and he will wait a little' : 'and he is done waiting'
  return `${c}, ${p}.`
}

interface Seat extends MeetingSpeaker { demeanor?: NonNullable<MeetingSpeaker['demeanor']> }
interface Reason { side: Stance; pool: typeof L.BR_UP_POOL; ctx: Record<string, string>; slots: Record<string, string> }

const say = (what: string, demeanor: string | undefined, key: string, slots: Record<string, string>, used: Set<string>): string =>
  sayRoom(L.BR_SAY_POOL, { what, reg: registerOf(demeanor) }, `${key}|say|${what}`, slots, used)

/** The owner's words to an answer: the same on the page and in the minutes. */
export function ownerSays(what: string, demeanor: string | undefined, ownerId: string, year: number, bar = ''): string {
  return say(what, demeanor, `${ownerId}|${year}`, { bar }, new Set())
}

function manView(m: BoardMan, role: string): AskManView {
  return {
    playerId: m.id, name: m.name, position: m.position, age: m.age, role, ...(m.faceId ? { faceId: m.faceId } : {}),
    rows: [...(m.line ? [{ label: 'Last season', value: m.line }] : []), ...(m.hit ? [{ label: 'Cap hit', value: millions(m.hit) }] : [])],
  }
}

/** One man a side where both have something true to say; what he has left is his second reason. */
function argue(reasons: Reason[], wants: Array<[Seat, Stance]>, options: BoardOptionView[], key: string, used: Set<string>): Pick<BoardAskView, 'takes' | 'more' | 'after'> {
  const takes: RoomLine[] = []
  const more: Record<string, string> = {}
  const spent = new Set<Reason>()
  const seated: Array<[Seat, Stance]> = []
  for (const [p, want] of wants) {
    // He argues his side; with nothing true to say for it he comes over to the other.
    const r = reasons.find((x) => x.side === want && !spent.has(x)) ?? reasons.find((x) => !spent.has(x))
    const text = r && sayRoom(r.pool, r.ctx, `${key}|${p.id}`, r.slots, used)
    if (!r || !text) continue
    spent.add(r)
    seated.push([p, r.side])
    takes.push({ speakerId: p.id, name: p.name, title: p.title, stance: r.side, text, ...(p.faceId ? { faceId: p.faceId } : {}) })
  }
  for (const [p, side] of seated) {
    const r = reasons.find((x) => x.side === side && !spent.has(x))
    if (r) spent.add(r)
    more[p.id] = r ? sayRoom(r.pool, r.ctx, `${key}|more|${p.id}`, r.slots, used) : sayRoom(SR_PRESS_DONE_POOL, { reg: registerOf(p.demeanor) }, `${key}|more|${p.id}`, {}, used)
  }
  const after = Object.fromEntries(options.map((o) => [o.id, o.side === 'none' ? [] : takes.map((t) => {
    const p = seated.find(([x]) => x.id === t.speakerId)![0]
    return { ...t, text: sayRoom(ROOM_REACT_POOL, { reg: registerOf(p.demeanor), backed: t.stance === o.side }, `${key}|${o.id}|${p.id}`, {}, used) }
  })]))
  return { takes, more, after }
}

export interface BoardRoomInput {
  year: number
  owner: Seat
  coach: Seat
  agm: Seat
  mandateText: string
  greeting: string
  demand: string
  facts: BoardRoomFacts
  cards: BoardCard[]
  /** This owner's Septembers with this GM, oldest first. */
  memory: readonly BoardMemory[]
  confidence: number
  patience: number
  rebuildPosture: boolean
  /** Option ids on the agenda, by item. */
  agenda: Array<{ id: string; title: string; options: string[] }>
  recentLines: readonly string[]
}

export function buildBoardRoom(i: BoardRoomInput): { view: BoardRoomView; usedLines: string[] } {
  const { facts: f, owner, coach, agm, memory } = i
  const had = new Set(i.recentLines)
  const used = new Set(had)
  const key = `${owner.id}|${i.year}|room`
  const mood = owner.demeanor
  const asks: BoardAskView[] = []
  const vet = f.vets[0]
  const kid = f.kids[0]
  const age = String(Math.round(f.coreAge))
  const bold = coach.demeanor === 'fiery' || coach.demeanor === 'motivator' || f.paper < f.target

  for (const a of i.agenda) {
    const k = `${key}|${a.id}`
    const has = (id: string): boolean => a.options.includes(id)
    const words = (ids: string[], bar = ''): Record<string, string> => Object.fromEntries(ids.map((id) => [id, ownerSays(id, mood, owner.id, i.year, bar)]))
    if (a.id === 'objective') {
      const raised = promiseSaid('finishAtLeast', f.raised)
      const wait = has('askPatience')
      const options: BoardOptionView[] = [
        ...(wait ? [{ id: 'askPatience', side: 'for' as const, label: 'Ask him for time', stake: 'Two kids have to play forty games. He needs a reason, and a no costs you trust', result: `He comes down to ${ord(f.softer ?? f.target)}, if he agrees` }] : []),
        { id: 'accept', side: wait ? 'none' : 'for', label: 'Take his number', stake: `${cap(promiseSaid('finishAtLeast', f.target))}`, result: 'He trusts you a little more' },
        { id: 'promiseMore', side: 'against', label: 'Go higher, and get time for it', stake: `${cap(raised)}, on the record`, result: 'He gives you a good deal more patience' },
        ...(has('promiseMoney') ? [{ id: 'promiseMoney', side: 'against' as const, label: 'Go higher, and get money for it', stake: `${cap(raised)}, on the record`, result: i.agenda.some((x) => x.id === 'wc-invest') ? 'He pays for more scouts and for player development' : 'He pays for player development this season' }] : []),
      ]
      const gap = Math.abs(f.paper - f.target)
      const slots = { paper: ord(f.paper), Paper: cap(ord(f.paper)), asked: ord(f.target), Asked: cap(ord(f.target)), gap: String(gap) }
      const last = f.last
      const reasons: Reason[] = [
        ...(f.paper - f.target >= 2 ? [{ side: 'for' as const, pool: L.BR_TIME_POOL, ctx: { why: 'paper' }, slots }] : []),
        ...(kid ? [{ side: 'for' as const, pool: L.BR_TIME_POOL, ctx: { why: 'kids' }, slots: { kid: lastNameOf(kid.name), age: String(kid.age) } }] : []),
        ...(last && last.rank > last.asked && last.rank > f.target ? [{ side: 'for' as const, pool: L.BR_TIME_POOL, ctx: { why: 'missed' }, slots: { ...slots, rank: ord(last.rank), Rank: ord(last.rank) } }] : []),
        ...(f.target - f.paper >= 2 ? [{ side: 'against' as const, pool: L.BR_UP_POOL, ctx: { why: 'paper' }, slots }] : []),
        ...(last && last.rank < last.asked && last.rank < f.target ? [{ side: 'against' as const, pool: L.BR_UP_POOL, ctx: { why: 'results' }, slots: { ...slots, rank: ord(last.rank), Rank: ord(last.rank), before: ord(last.asked) } }] : []),
        ...(f.coreAge >= 29.5 ? [{ side: 'against' as const, pool: L.BR_UP_POOL, ctx: { why: 'age' }, slots: { age } }] : []),
        ...(f.capRoom >= 4_000_000 ? [{ side: 'against' as const, pool: L.BR_UP_POOL, ctx: { why: 'room' }, slots: { room: millions(f.capRoom) } }] : []),
        ...(f.target > 10 ? [{ side: 'against' as const, pool: L.BR_UP_POOL, ctx: { why: 'none' }, slots }] : []),
      ]
      asks.push({
        id: a.id, title: 'How high do we aim?', why: i.demand, men: [], options, sides: wait ? ['Ask for time', 'Aim higher'] : ['Take his number', 'Aim higher'],
        ranks: [
          { name: 'His number', rank: f.target, mark: 'ours' },
          ...(f.last ? [{ name: 'Last season', rank: f.last.rank, mark: 'book' as const }] : []),
          { name: 'Your roster on paper', rank: f.paper, mark: 'book' },
          { name: 'If you go higher', rank: f.raised, mark: 'book' },
          ...(wait && f.softer ? [{ name: 'If he gives you time', rank: f.softer, mark: 'book' as const }] : []),
        ],
        ...argue(reasons, bold ? [[coach, 'against'], [agm, 'for']] : [[agm, 'against'], [coach, 'for']], options, k, used),
        says: {
          ...words(['accept']), promiseMore: ownerSays('more', mood, owner.id, i.year, raised), promiseMoney: ownerSays('money', mood, owner.id, i.year, raised), ...words(['granted']), refused: ownerSays(refusalOf(i.patience, i.rebuildPosture), mood, owner.id, i.year),
        },
      })
    } else if (a.id === 'direction') {
      const options: BoardOptionView[] = [
        { id: 'now', side: 'for', label: 'We play to win now', stake: 'The playoffs, on the record', result: 'Kids sit when it is close. A kept promise buys a lot of trust' },
        { id: 'balance', side: 'none', label: 'Promise him neither', stake: '', result: 'The best players play, and nothing goes in his book' },
        { id: 'youth', side: 'against', label: 'We play the kids', stake: 'Two of them play forty games', result: 'He puts up with a worse winter' },
      ]
      const reasons: Reason[] = [
        ...(vet && vet.age >= 30 ? [{ side: 'for' as const, pool: L.BR_NOW_POOL, ctx: { why: 'vet' }, slots: { vet: lastNameOf(vet.name), age: String(vet.age) } }] : []),
        { side: 'for', pool: L.BR_NOW_POOL, ctx: { why: 'bench' }, slots: {} },
        ...f.kids.slice(0, 2).map((x): Reason => ({ side: 'against', pool: L.BR_KIDS_POOL, ctx: { why: x.line ? 'line' : 'age' }, slots: { kid: lastNameOf(x.name), age: String(x.age), line: x.line ?? '', name1: coach.name.split(' ')[0]! } })),
      ]
      asks.push({
        id: a.id, title: 'Who is this season for?', why: 'Win now or bring the kids along. Either one is a promise.', ownerAsks: sayRoom(L.BR_ASK_POOL, { on: 'direction' }, `${k}|ask`, {}, used), options, sides: ['Win now', 'Play the kids'],
        men: [...(vet ? [manView(vet, 'Wants to win now')] : []), ...(kid ? [manView(kid, 'Needs the ice')] : [])],
        ...argue(reasons, [[coach, 'for'], [agm, 'against']], options, k, used), says: words(['now', 'balance', 'youth']),
      })
    } else {
      asks.push({ id: a.id, ownerAsks: sayRoom(L.BR_ASK_POOL, { on: a.id.replace('wc-', '') }, `${k}|ask`, { over: millions(f.over) }, used), ...wildcard(a.id, a.title, i, k, used), says: words(a.options) })
    }
  }

  const played = memory.filter((m) => m.promises.some((p) => p.kept !== undefined))
  const lastBook = played.slice(-1)[0]
  const quote = lastBook && (lastBook.promises.find((p) => p.kept === false) ?? lastBook.promises.find((p) => p.kept))
  const april = memory.slice(-1)[0]?.april
  const recall = quote && lastBook
    ? sayRoom(L.BR_MEMORY_POOL, { kept: quote.kept === true }, `${key}|mem`, { when: lastBook.date, When: lastBook.date, said: quote.said, Said: cap(quote.said) }, used)
    : april ? sayRoom(L.BR_APRIL_POOL, { april: april.answer }, `${key}|apr`, {}, used) : ''
  const before = (id: string): string | undefined => {
    const m = [...memory].reverse().find((x) => x.cards.includes(id))
    return m && (m.landed.includes(id) ? `He listened to this in ${m.year}` : `This did nothing for him in ${m.year}`)
  }
  const view: BoardRoomView = {
    date: f.date, mood: ownerMood(i.confidence, i.patience), greeting: i.greeting, ...(recall ? { recall } : {}),
    book: memory.flatMap((m) => m.promises.map((p) => ({ date: m.date, said: p.said, ...(p.kept !== undefined ? { kept: p.kept } : {}) }))).slice(-5).reverse(),
    cards: i.cards.map((c) => {
      const lands = cardLands(c.id, mood)
      const was = before(c.id)
      const slots = { ...c.slots, ...Object.fromEntries(Object.entries(c.slots).map(([n, v]) => [cap(n), cap(v)])) }
      return { id: c.id, label: c.label, fact: c.fact, ...(c.players ? { players: c.players } : {}), ...(was ? { before: was } : {}), lands, time: c.fits !== 'up', reply: sayRoom(L.BR_CARD_POOL, { card: c.id, lands }, `${key}|card|${c.id}`, slots, used) }
    }),
    heard: Object.fromEntries((['none', 'some', 'all', 'silent'] as const).map((landed) => [landed, sayRoom(L.BR_HEARD_POOL, { landed }, `${key}|heard`, {}, used)])) as BoardRoomView['heard'],
    need: cardsForTime(i.patience, i.rebuildPosture),
    asks, people: [],
  }
  return { view, usedLines: [...used].filter((x) => !had.has(x)) }
}

function wildcard(id: string, title: string, i: BoardRoomInput, k: string, used: Set<string>): Omit<BoardAskView, 'id' | 'says' | 'ownerAsks'> {
  const f = i.facts
  const on = id.replace('wc-', '')
  const man = on === 'payroll' ? f.heavy : f.vets[0]
  const slots = { vet: man ? lastNameOf(man.name) : 'him', hit: man?.hit ? millions(man.hit) : '', age: String(on === 'rebuild' && man ? man.age : Math.round(f.coreAge)), over: millions(f.over), kid: f.kids[0] ? lastNameOf(f.kids[0].name) : 'the next kid' }
  const o = (oid: string, side: BoardOptionView['side'], label: string, stake: string, result: string): BoardOptionView => ({ id: oid, side, label, stake, result })
  const spec: Record<string, { sides: [string, string]; why: string; options: BoardOptionView[] }> = {
    payroll: {
      sides: ['Fix it', 'Keep the players'], why: `The payroll is ${millions(f.over)} over the ceiling, and he is paying for it.`,
      options: [o('shed', 'for', 'Promise him you will fix it', 'Under the cap by the end of the season', 'He leaves it with you'), o('defend', 'against', 'Defend every contract', 'A good part of his patience', 'He pays, and nobody has to go')],
    },
    rebuild: {
      sides: ['Tear it down', 'One more year'], why: `The six best players are ${Math.round(f.coreAge)} on average, and the club is in the middle.`,
      options: [o('sanction', 'for', 'Ask him for a rebuild', 'This group, and this season', 'You sell veterans, and a losing year cannot get you fired'), o('ride', 'against', 'One more year with this group', 'Next year they are a year older', 'He trusts you a little more, and the number stands')],
    },
    fans: {
      sides: ['Get a name', 'Just win'], why: 'There are empty seats on weeknights, and he sees every one of them.',
      options: [o('star', 'for', 'Promise him a big name', 'A star traded for before the season ends', 'A kept promise buys a lot of trust'), o('wins', 'against', 'Tell him winning sells tickets', '', 'Nothing goes in his book')],
    },
    invest: {
      sides: ['Scouts', 'Development'], why: 'He has the money for one project this year. It lasts the season.',
      options: [o('scouting', 'for', 'Hire two more scouts', 'No extra help for the kids you have', 'Room for two more scouts on staff'), o('development', 'against', 'Pay for player development', 'No extra scouts', 'Your prospects grow faster this season')],
    },
  }
  const s = spec[on] ?? spec['invest']!
  const reasons: Reason[] = (['for', 'against'] as const).map((side) => ({ side, pool: L.BR_WILD_POOL, ctx: { on, side }, slots }))
  const wants: Array<[Seat, Stance]> = [[i.agm, 'for'], [i.coach, 'against']]
  return {
    title: { payroll: 'Who pays for being over the cap?', rebuild: 'Is this group finished?', fans: 'What fills the seats?', invest: 'Where does his money go?' }[on] ?? title, why: s.why,
    men: on === 'payroll' && man ? [manView(man, 'The first one out')] : on === 'rebuild' ? f.vets.slice(0, 2).map((v) => manView(v, 'Part of the core')) : on === 'invest' ? f.kids.slice(0, 2).map((x) => manView(x, 'In the system')) : [],
    ...(on === 'fans' && f.vets.length ? { men: f.vets.slice(0, 2).map((v) => manView(v, 'Your best known now')) } : {}),
    sides: s.sides, options: s.options, ...argue(reasons, wants, s.options, k, used),
  }
}

/* ────────────────────────── April ────────────────────────── */

export interface BoardSeasonRow { label: string; value: string; player?: { playerId: string; name: string; faceId?: string } }

export interface BoardSpringView {
  date: string
  mood: string
  title: string
  ranks: BoardRankView[]
  /** September's commitments, dated, with what became of them. */
  book: Array<{ date: string; said: string; kept?: boolean }>
  /** The man whose September argument the season settled. */
  settled: RoomLine[]
  /** The season he is talking about, in a few lines: the record, the goals, the spring, the two men who carried it. */
  season?: BoardSeasonRow[]
  ask: BoardAskView
  people: import('./views').StaffMeetingPersonView[]
}

export function buildBoardSpring(i: {
  year: number; owner: Seat; coach: Seat; agm: Seat; date: string; finish: number; target: number; verdict: 'good' | 'even' | 'bad' | 'fired'
  confidence: number; patience: number; options: string[]; labels: Record<string, string>; details: Record<string, string>; memory?: BoardMemory | undefined
  promises: Array<{ said: string; kept: boolean }>; recentLines: readonly string[]
}): BoardSpringView {
  const used = new Set(i.recentLines)
  const key = `${i.owner.id}|${i.year}|spring`
  const calm = i.owner.demeanor === 'calm' || i.owner.demeanor === 'analytical'
  const spec: Record<string, Omit<BoardOptionView, 'id'>> = {
    credit: { side: 'for', label: 'Give the credit away', stake: '', result: 'He thinks a little more of you, now and next September' },
    leverage: { side: 'against', label: 'Ask him for time while he is happy', stake: 'A little of his trust', result: 'You start next September with more patience' },
    steady: { side: 'for', label: 'We did what we said we would', stake: '', result: 'He trusts you a little more, now and next September' },
    raise: { side: 'against', label: 'Next year we take the next step', stake: 'He asks for one place more next September', result: 'You start it with more trust and more patience' },
    own: { side: 'for', label: 'Take it on yourself', stake: 'You have no excuse left to use', result: 'It buys back a little trust, now and next September' },
    defend: { side: 'against', label: 'Defend the plan', stake: 'Some trust and patience, if he does not follow you', result: 'Some owners read the same things you do. Some have heard it before' },
  }
  const options = i.options.map((id): BoardOptionView => ({ id, ...(spec[id] ?? { side: 'none' as const, label: i.labels[id] ?? id, stake: '', result: i.details[id] ?? '' }) }))
  const slots = { rank: ord(i.finish), Rank: ord(i.finish), asked: ord(i.target) }
  const reasons: Reason[] = i.verdict === 'fired' ? [] : (['for', 'against'] as const).map((side) => ({ side, pool: L.BR_SPRING_POOL, ctx: { on: i.verdict, side }, slots }))
  const settled = i.memory && i.memory.favoured && i.memory.favoured !== 'mixed' && i.verdict !== 'fired'
    ? i.memory.takes.flatMap((t): RoomLine[] => {
      const p = [i.coach, i.agm].find((x) => x.name === t.name)
      return p ? [{ speakerId: p.id, name: p.name, title: p.title, stance: t.stance, ...(p.faceId ? { faceId: p.faceId } : {}), text: sayRoom(L.BR_SETTLED_POOL, { side: t.stance, right: t.stance === i.memory!.favoured }, `${key}|set|${p.id}`, slots, used) }] : []
    }) : []
  const what = (id: string): string => (id === 'defend' ? (calm ? 'defend2' : 'defend3') : id)
  return {
    date: i.date, mood: i.verdict === 'fired' ? 'He has made up his mind.' : ownerMood(i.confidence, i.patience), title: `You finished ${ord(i.finish)}. He asked for ${ord(i.target)}.`,
    ranks: [{ name: 'His number', rank: i.target, mark: 'ours' }, { name: 'Your finish', rank: i.finish, mark: 'book' }],
    book: i.promises.map((p) => ({ date: i.memory?.date ?? `September ${i.year}`, said: p.said, kept: p.kept })), settled, people: [],
    ask: {
      id: 'answer', title: 'What do you say to him?', why: '', men: [], options,
      sides: i.verdict === 'good' ? ['Thank the players', 'Ask for something'] : i.verdict === 'even' ? ['Leave it there', 'Say you want more'] : ['Own it', 'Explain it'],
      ...argue(reasons, i.verdict === 'bad' ? [[i.agm, 'against'], [i.coach, 'for']] : [[i.coach, 'for'], [i.agm, 'against']], options, key, used),
      says: Object.fromEntries(i.options.map((id) => [id, ownerSays(what(id), i.owner.demeanor, i.owner.id, i.year)])),
    },
  }
}
