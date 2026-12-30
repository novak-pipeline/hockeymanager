/**
 * ONE MIND PER MAN (docs/PLAYER-WANTS.md). What he wants from his next years and why, what he believes about the club he
 * is at, what he remembers of it, and what he means to do: sign, wait, go to market, ask out. The contract room, the June
 * window, the AI clubs, the July market, no-trade consent and the lines on his page all read this one answer.
 *
 * Pure and without dice. The same facts and the same memory give the same mind, so nothing re-rolls on a reload or a
 * second try. The career hands in only what the man could have seen (career/mindDesk.ts); the numbers are in mindTable.ts.
 */
import type { Player } from '@domain'
import type { PriorityWeights } from '@engine/league/negotiation'
import {
  BELIEFS, BY_AGE, BY_LIFE, CONSENT, EVENTS, CALLS, GAP, GOALS, LEARN, LEAVE, LINES, MARKET, PATH, PEOPLE, PLACE, REACT, REMEMBER, SLOW, STAY, TABLE, TASTE, WAIT,
  type Belief, type EventKind, type Goal,
} from './mindTable'

export type { Belief, EventKind, Goal } from './mindTable'

/* ───────────────────────── what he can see ───────────────────────── */

/** A club as a player reads it. All shares run 0 (last) to 1 (first). */
export interface ClubLook {
  id: string
  name: string
  roster: number
  table: number
  /** The last two springs, latest first: 1 a Cup, 0.8 a final, down to 0 a first-round loss and -0.5 no playoffs. */
  springs: readonly number[]
  posture: 'contend' | 'retool' | 'rebuild'
}

export interface MindFacts {
  id: string
  name: string
  age: number
  goalie: boolean
  p: { ambition: number; loyalty: number; determination: number; professionalism: number; temperament: number }
  morale: number
  /** Restricted men, and men on a first deal, cannot walk. */
  free: boolean
  /** Seasons left after this one is counted: 0 his deal is up, 1 his last year. */
  left: number
  /** His cap hit against what the market would pay a man like him (1 = paid in full). */
  paid: number
  /** Among the best paid in the league. */
  rich: boolean
  rings: number
  club: ClubLook
  /** The rung he plays on now, the one he thinks is his, and the one an ordinary club would give him (1 = top). */
  rung: number
  self: number
  fair: number
  /** The lowest rung his position has (3 for a defenceman); past it he is out of the line-up. */
  outAt?: number
  /** With the farm club. */
  farm?: boolean
  /** The man in front of him, when there is one. */
  ahead?: { name: string; until?: number }
  seasons: number
  drafted: boolean
  letter?: 'C' | 'A'
  /** He plays where he grew up; or a club there exists. */
  homeHere: boolean
  homeClub?: { id: string; name: string }
  from?: string
  friends: readonly string[]
  /** Close friends whose own deals are up. */
  friendsUp: readonly string[]
  feud: boolean
  roomMood: number
  /** A long injury within the year. */
  hurt: boolean
  /** This season against his own usual: -1 far below, 1 far above. */
  form: number
  fringe: boolean
  /** How many clubs he thinks would call him in July, 0 to 1 (mindTable CALLS). */
  calls: number
  /** Days since a fixed date, and where the year is. */
  on: number
  season: 'games' | 'playoffs' | 'spring' | 'june' | 'july'
  beforeJanuary: boolean
  /** Days since he joined the club, when it was this season. */
  arrived?: number
  /** Days since a new head coach took over, when recent. */
  newCoach?: number
  /** A promise to him that has not come due. */
  promise?: { text: string; due: string }
  /** Promises the GM has open with all his men. */
  promisesOut: number
  /** He has told the club he is retiring, or a club at home has made him an offer. */
  retiring?: boolean
  homeOffer?: string
  /** What an average clause-eligible man could be given. */
  clause: boolean
}

/* ───────────────────────── what he remembers (in the save) ───────────────────────── */

export interface MindEvent { k: EventKind; on: number; w: number; /** Who or what. */ x?: string }

/** JSON-safe, small: a few dozen bytes a man. */
export interface MindMemo {
  /** The club these beliefs are about. */
  t: string
  /** path, place, word, people, worth. */
  b: number[]
  /** Day last looked at. */
  on: number
  e?: MindEvent[]
  /** Where he stands, and since when. */
  st: Stance
  since: number
  /** The season he last told the GM himself (or his agent did). */
  told?: number
  /** The season the staff last raised him with the GM. */
  raised?: number
}

export type Stance = 'stay' | 'listen' | 'market' | 'gone'
const STEP: readonly Stance[] = ['stay', 'listen', 'market', 'gone']

/** Who tells you: the man, his agent, nobody until you ask, or a reporter. */
export type Voice = 'himself' | 'agent' | 'quiet' | 'press'

/* ───────────────────────── small maths ───────────────────────── */

const clamp = (v: number, lo = -1, hi = 1): number => (v < lo ? lo : v > hi ? hi : v)
const lean = (trait: number): number => clamp((trait - 10.5) / 9.5)
const r2 = (v: number): number => Math.round(v * 100) / 100

/** FNV-1a to 0..1: a man's private taste, fixed for life. */
export function own01(id: string, salt: string): number {
  let h = 0x811c9dc5
  const s = `${salt}|${id}`
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  // One extra mix: ids that differ in the last digit must not give neighbouring numbers.
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12
  return (h >>> 0) / 0xffffffff
}
const byAge = (rows: ReadonlyArray<readonly [number, number]>, age: number): number => (rows.find(([to]) => age <= to) ?? rows[rows.length - 1]!)[1]

/* ───────────────────────── goals ───────────────────────── */

/** Why a goal stands where it does. Keys are worded in mindWords.ts. */
export type GoalWhy =
  | 'ringNever' | 'ringClose' | 'ringHunger' | 'ringAgain' | 'moneyFirst' | 'moneyLast' | 'moneyWorth' | 'securityHurt' | 'securityAge' | 'securityFringe' | 'security'
  | 'roleBlocked' | 'roleYoung' | 'role' | 'rootsHome' | 'rootsCaptain' | 'rootsLong' | 'roots' | 'homeClub' | 'homeLand' | 'peopleFriends' | 'people' | 'proveDown' | 'proveRising' | 'prove'

export interface Want { key: Goal; weight: number; why: GoalWhy }

/** How settled he is here, 0..1. */
const settledIn = (f: MindFacts): number => clamp(f.seasons / 8, 0, 1) * 0.8 + (f.homeHere ? 0.2 : 0)

export function goalsOf(f: MindFacts, place = 0): Want[] {
  const l = BY_LIFE
  const out: Want[] = GOALS.map((g) => {
    const t = TASTE[g]
    let v = t.base + (t.ambition ?? 0) * lean(f.p.ambition) + (t.loyalty ?? 0) * lean(f.p.loyalty) + (t.determination ?? 0) * lean(f.p.determination)
      + (own01(f.id, g) * 2 - 1) * t.own
    v = Math.max(0.05, v) * byAge(BY_AGE[g], f.age)
    let why: GoalWhy
    switch (g) {
      case 'ring': {
        const close = (f.club.springs[0] ?? -1) >= 0.55 && f.rings === 0
        v *= f.rings >= 2 ? l.ringsWon : f.rings === 1 ? l.ringWon : 1
        if (close) v *= l.ringClose
        else if (f.rings === 0 && f.age >= 31) v *= l.ringNeverOld
        why = f.rings > 0 ? 'ringAgain' : close ? 'ringClose' : f.age >= 31 ? 'ringNever' : 'ringHunger'
        break
      }
      case 'money':
        v *= f.rich ? l.moneyMade : f.paid < 0.6 && f.age >= 22 ? l.moneyFirst : 1
        why = f.paid < 0.6 ? 'moneyFirst' : f.age >= 29 && f.age <= 32 ? 'moneyLast' : 'moneyWorth'
        break
      case 'security':
        if (f.hurt) v *= l.securityHurt
        if (f.fringe) v *= l.securityFringe
        why = f.hurt ? 'securityHurt' : f.fringe ? 'securityFringe' : f.age >= 29 ? 'securityAge' : 'security'
        break
      case 'role': {
        const below = f.rung - f.self
        v *= below >= 1 && place < 0.05 ? l.roleBlocked : below <= 0 && place >= 0.1 ? l.roleHad : 1
        why = below >= 1 ? 'roleBlocked' : f.age <= 24 ? 'roleYoung' : 'role'
        break
      }
      case 'roots':
        v *= f.seasons >= 8 ? l.rootsLong : f.seasons >= 5 ? l.rootsFair : f.seasons < 2 && !f.homeHere ? l.rootsNew : 1
        if (f.letter === 'C') v *= l.rootsCaptain
        if (f.drafted) v *= l.rootsDrafted
        why = f.homeHere ? 'rootsHome' : f.letter === 'C' ? 'rootsCaptain' : f.seasons >= 5 ? 'rootsLong' : 'roots'
        break
      case 'home':
        // Only a man with somewhere to go home to wants it, and never one who is there already.
        if (f.homeHere || (!f.homeClub && !f.homeOffer)) v = 0
        why = f.homeClub ? 'homeClub' : 'homeLand'
        break
      case 'people':
        v *= f.friends.length >= 2 ? l.peopleTwo : f.friends.length === 0 ? l.peopleNone : 1
        why = f.friends.length > 0 ? 'peopleFriends' : 'people'
        break
      default:
        v *= (f.form <= -0.4 || f.hurt) && f.left <= 1 ? l.proveDown : f.age <= 25 && f.form > 0.2 ? l.proveRising : 1
        why = f.form <= -0.4 || f.hurt ? 'proveDown' : f.age <= 25 && f.form > 0.2 ? 'proveRising' : 'prove'
    }
    return { key: g, weight: v, why }
  })
  const sum = out.reduce((s, x) => s + x.weight, 0)
  return out.filter((x) => x.weight > 0).map((x) => ({ ...x, weight: x.weight / sum })).sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : 1))
}

const weightOf = (wants: readonly Want[], g: Goal): number => wants.find((w) => w.key === g)?.weight ?? 0

/* ───────────────────────── beliefs ───────────────────────── */

export const placeScore = (rung: number, self: number): number => {
  const d = rung - self
  return (d < 0 ? PLACE.above : d === 0 ? PLACE.level : d === 1 ? PLACE.one : d === 2 ? PLACE.two : PLACE.three) + (rung === 1 ? PLACE.first : 0)
}

/** Where a club is going, as a player of this age reads it. */
export function pathScore(c: ClubLook, age: number): number {
  const s = c.springs
  const springs = s.length === 0 ? 0 : s.length === 1 ? s[0]! : s[0]! * 0.65 + s[1]! * 0.35
  const posture = c.posture === 'contend' ? PATH.contend : c.posture === 'rebuild' ? (age <= PATH.youngUntil ? PATH.rebuildYoung : PATH.rebuild) : 0
  return clamp(PATH.roster * (c.roster * 2 - 1) + PATH.table * (c.table * 2 - 1) + PATH.springs * springs + posture)
}

/** What he sees today, before memory. */
export function looksLike(f: MindFacts): number[] {
  const place = placeScore(f.rung, f.self) + (f.rung > 1 && f.ahead?.until !== undefined ? PLACE.blocked : 0)
  const people = (f.friends.length >= 2 ? PEOPLE.more : f.friends.length === 1 ? PEOPLE.one : PEOPLE.none)
    + (f.feud ? PEOPLE.feud : 0) + (f.letter ? PEOPLE.letter : 0) + (f.roomMood - 58) * PEOPLE.mood
  return [pathScore(f.club, f.age), clamp(place), 0, clamp(people), clamp(f.form * 0.7 + (f.paid < 0.7 ? 0.15 : 0))]
}

/** A first look at a club: a new save, an old save, or a man who has just come in. He believes what he can see, a little
 *  less than fully, and he starts no worse than willing to listen. */
export function freshMemo(f: MindFacts, events: MindEvent[] = []): MindMemo {
  const b = looksLike(f).map((v) => r2(v * 0.8))
  const memo: MindMemo = { t: f.club.id, b, on: f.on, st: 'listen', since: f.on, ...(events.length ? { e: events.slice(-REMEMBER.events) } : {}) }
  if (gapOf(f, memo) >= LINES.stay) memo.st = 'stay'
  return memo
}

export function beliefOf(memo: MindMemo, key: Belief, on: number): number {
  let v = memo.b[BELIEFS.indexOf(key)] ?? 0
  for (const e of memo.e ?? []) if (EVENTS[e.k].on === key) v += e.w * Math.pow(0.5, Math.max(0, on - e.on) / EVENTS[e.k].fade)
  return clamp(v)
}

/** What moved this belief most, of the things he still carries. */
export function behind(memo: MindMemo, key: Belief, on: number, sign: number): MindEvent | undefined {
  let best: MindEvent | undefined, top = 0.05
  for (const e of memo.e ?? []) {
    if (EVENTS[e.k].on !== key || Math.sign(e.w) !== sign) continue
    const v = Math.abs(e.w) * Math.pow(0.5, Math.max(0, on - e.on) / EVENTS[e.k].fade)
    if (v > top) { top = v; best = e }
  }
  return best
}

/** Something happened. How hard it lands depends on what he wants. Mutates the memo. */
export function happened(f: MindFacts, memo: MindMemo, k: EventKind, x?: string, scale = 1): void {
  const spec = EVENTS[k]
  const care = weightOf(goalsOf(f, beliefOf(memo, 'place', f.on)), spec.goal)
  const hot = spec.w < 0 && f.p.temperament <= 7 ? REACT.hotTemper : 1
  const w = r2(spec.w * scale * hot * clamp(REACT.floor + REACT.perWeight * care, REACT.floor, REACT.top))
  let list = (memo.e ?? []).filter((e) => Math.abs(e.w) * Math.pow(0.5, (f.on - e.on) / EVENTS[e.k].fade) > 0.03)
  // His place was never in danger after all: the worry goes.
  if (k === 'heldSpot') list = list.filter((e) => e.k !== 'rivalIn')
  // The same news about the same man is one memory, not two.
  if (x) list = list.filter((e) => !(e.k === k && e.x === x))
  const same = list.filter((e) => e.k === k)
  if (same.length >= REMEMBER.sameKind) list.splice(list.indexOf(same[0]!), 1)
  list.push({ k, on: f.on, w, ...(x ? { x } : {}) })
  memo.e = list.slice(-REMEMBER.events)
}

/** Time passes: what he believes moves towards what he sees, and where he stands may move one step. Mutates the memo. */
export function look(f: MindFacts, memo: MindMemo): void {
  const days = Math.max(0, f.on - memo.on)
  if (days > 0) {
    const seen = looksLike(f)
    // Nobody learns anything new about his place in July: only a season moves that one, at half speed in the summer.
    memo.b = memo.b.map((v, i) => {
      const key = BELIEFS[i]!
      const d = key === 'place' && f.season !== 'games' ? days / 2 : days
      return r2(v + (seen[i]! - v) * (1 - Math.pow(0.5, d / LEARN[key])))
    })
    memo.on = f.on
  }
  const next = stepped(memo, gapOf(f, memo), f.on, canTurn(f))
  if (next !== memo.st) { memo.st = next; memo.since = f.on }
}

/** Once the season is over nothing new happens on the ice, until July. */
const canTurn = (f: MindFacts): boolean => f.season === 'games' || f.season === 'july'
/** The stance the gap asks for, one step at a time downwards; a man comes round at once when he is given a reason. */
function stepped(memo: MindMemo, gap: number, on: number, mayTurn: boolean): Stance {
  const at = STEP.indexOf(memo.st)
  const h = SLOW.hold
  const line = (edge: number, above: number): number => (at <= above ? edge - h : edge + h)
  const to = gap >= line(LINES.stay, 0) ? 0 : gap >= line(LINES.listen, 1) ? 1 : gap >= line(LINES.market, 2) ? 2 : 3
  if (to <= at) return STEP[to]!
  // A man who would listen when the season ended does not turn in June: the GM has had no sign of it. His price can still move.
  if (!mayTurn && at <= 1) return STEP[Math.min(to, 1)]!
  return on - memo.since >= SLOW.daysBetweenSteps ? STEP[at + 1]! : memo.st
}

/* ───────────────────────── staying against leaving ───────────────────────── */

export type Driver = Goal | 'word' | 'mood'

/** How many clubs he thinks would call. `share` is his place among the league's jobs at his position, 0 the best man, 1 the last. */
export function callsFor(share: number, age: number, hurt: boolean, ambition: number): number {
  const base = (CALLS.none - share) / (CALLS.none - CALLS.full)
  return clamp(Math.min(1, base) - Math.max(0, age - CALLS.oldFrom) * CALLS.oldEach - (hurt ? CALLS.hurt : 0) + CALLS.ego * lean(ambition), 0, 1)
}

/** Each thing that pulls, in gap units: positive towards staying. */
export function pulls(f: MindFacts, memo: MindMemo, wants = goalsOf(f, beliefOf(memo, 'place', f.on))): Array<{ key: Driver; v: number }> {
  const bel = (k: Belief): number => beliefOf(memo, k, f.on)
  const settled = settledIn(f)
  const old = f.age >= LEAVE.oldRisk || f.hurt
  const fit: Record<Goal, [number, number]> = {
    ring: [bel('path'), LEAVE.ring],
    money: [0, f.age >= LEAVE.oldFrom ? LEAVE.moneyOld : LEAVE.money + LEAVE.moneyWorth * Math.max(0, bel('worth'))],
    security: [STAY.security, old ? LEAVE.securityOld : LEAVE.security],
    role: [bel('place'), f.fringe ? LEAVE.roleFringe : clamp(placeScore(f.fair, f.self), -0.3, LEAVE.role + PLACE.first)],
    roots: [STAY.rootsBase + STAY.roots * settled, LEAVE.roots * settled],
    home: f.homeHere ? [1, LEAVE.homeLeft] : [0, LEAVE.homeFound],
    people: [bel('people'), LEAVE.people],
    prove: [STAY.prove + (bel('place') < 0 ? bel('place') / 2 : 0), LEAVE.prove],
  }
  const reach = Math.max(CALLS.least, Math.min(1, f.calls / CALLS.sure))
  const out: Array<{ key: Driver; v: number }> = wants.map((w) => {
    const d = fit[w.key][0] - fit[w.key][1]
    return { key: w.key, v: GAP.scale * w.weight * (d < 0 ? d * reach : d) }
  })
  // July itself. A restricted man has no July.
  if (f.free) {
    const fear = CALLS.risk * (CALLS.even - f.calls)
    const on = out.find((x) => x.key === (fear > 0 ? 'security' : 'money'))
    if (on) on.v += fear
    else out.push({ key: fear > 0 ? 'security' : 'money', v: fear })
  }
  out.push({ key: 'word', v: GAP.word * bel('word') })
  out.push({ key: 'mood', v: GAP.morale * clamp((f.morale - 58) / 35) })
  return out
}

export function gapOf(f: MindFacts, memo: MindMemo): number {
  return pulls(f, memo).reduce((s, x) => s + x.v, 0) + GAP.inertia + GAP.loyalty * lean(f.p.loyalty) + GAP.ambition * lean(f.p.ambition)
}

/* ───────────────────────── the mind ───────────────────────── */

/** What he means to do. `short` and `ask` only for a man who cannot walk. */
export type Option = 'sign' | 'less' | 'wait' | 'market' | 'out' | 'home' | 'retire' | 'bridge'
export type WaitWhy = 'arrived' | 'promise' | 'coach' | 'place' | 'path' | 'bet' | 'private'
export type LeverKey = 'role' | 'help' | 'clause' | 'pay' | 'friend' | 'word' | 'win' | 'minutes'
export interface Lever { key: LeverKey; /** Enough by itself. */ alone: boolean; gain: number; x?: string }

export interface Mind {
  wants: Want[]
  belief: Record<Belief, number>
  gap: number
  stance: Stance
  option: Option
  /** The next best thing he could do. */
  runnerUp: Option
  wait?: { why: WaitWhy; until: 'weeks' | 'january' | 'season' | 'due'; date?: string }
  /** The strongest pull each way. */
  forStay: Driver
  forGo: Driver
  /** What moved him: an event he still carries, on the belief that decides it. */
  event?: MindEvent
  levers: Lever[]
  voice: Voice
}

export function voiceOf(f: Pick<MindFacts, 'id' | 'p'>): Voice {
  const r = own01(f.id, 'voice')
  if (f.p.temperament <= 6 && f.p.professionalism <= 10) return r < 0.5 ? 'press' : 'himself'
  if (f.p.professionalism >= 14 || f.p.temperament <= 7) return r < 0.6 ? 'himself' : 'agent'
  return r < 0.35 ? 'quiet' : r < 0.75 ? 'agent' : 'himself'
}

/** What the GM's word is worth with him today, 0.1 to about 1. */
export function trustIn(memo: MindMemo, on: number, promisesOut: number): number {
  const t = clamp(TABLE.trustBase + TABLE.trustPer * beliefOf(memo, 'word', on), TABLE.trustMin, TABLE.trustMax)
  return Math.max(TABLE.trustMin, t * (1 - TABLE.crowd * Math.max(0, promisesOut - TABLE.crowdFree)))
}

/** What is said or written at the table, beyond money and years. */
export interface TableTalk {
  /** The rung promised, when a role was. */
  rung?: number
  clause?: boolean
  help?: boolean
}

/** What the table adds to his gap. */
export function tableGain(f: MindFacts, memo: MindMemo, talk: TableTalk, wants = goalsOf(f, beliefOf(memo, 'place', f.on))): number {
  const trust = trustIn(memo, f.on, f.promisesOut)
  let g = 0
  if (talk.rung !== undefined) {
    // Against where he believes he plays now; a job he has already is worth nothing said again. Being offered less than
    // he has is believed at once.
    const up = f.rung - talk.rung
    g += GAP.scale * weightOf(wants, 'role') * TABLE.rung * (up > 0 ? Math.min(2, up) * trust : Math.max(-2, up))
  }
  if (talk.clause && f.clause) g += GAP.scale * (weightOf(wants, 'security') + weightOf(wants, 'roots')) * TABLE.clause * 0.5
  if (talk.help) g += GAP.scale * weightOf(wants, 'ring') * TABLE.help * trust
  return g
}

/** The gap as money: a share of his asking price taken off (plus) or put on (minus). */
export function priceShift(gap: number, moneyWeight: number, free: boolean, calls = 0): number {
  if (gap >= LINES.stay) return Math.min(TABLE.discountMax, (gap - LINES.stay) * TABLE.discount)
  // Asked before he is sure, a man with other clubs to go to names a higher number. One without them does not.
  const hand = free ? TABLE.leverage * Math.max(0, (calls - CALLS.even) / (1 - CALLS.even)) * (LINES.stay - Math.max(LINES.listen, gap)) : 0
  if (gap >= LINES.listen) return hand > 0 ? -hand : 0
  const care = clamp(TABLE.moneyPar / Math.max(0.02, moneyWeight), TABLE.careMin, TABLE.careMax)
  return -Math.min(free ? TABLE.premiumMax : TABLE.restrictedMax, (LINES.listen - gap) * TABLE.premium * care + hand)
}

/** His price shift with this on the table. */
export function shiftAt(f: MindFacts, memo: MindMemo, talk: TableTalk = {}): number {
  const wants = goalsOf(f, beliefOf(memo, 'place', f.on))
  return priceShift(gapOf(f, memo) + tableGain(f, memo, talk, wants), weightOf(wants, 'money'), f.free, f.calls)
}

/** How he weighs the paper itself, in the four parts the offer arithmetic knows (negotiation.ts). */
export function paperWeights(wants: readonly Want[]): PriorityWeights {
  const w = (g: Goal): number => weightOf(wants, g)
  const raw = { money: 0.12 + w('money') * 1.6 + w('prove') * 0.3, term: 0.08 + w('security') * 1.5, loyalty: 0.04 + w('roots') + w('people') * 0.4, clauses: 0.03 + w('roots') * 0.6 + w('security') * 0.4 }
  const s = raw.money + raw.term + raw.loyalty + raw.clauses
  return { money: raw.money / s, term: raw.term / s, loyalty: raw.loyalty / s, clauses: raw.clauses / s }
}

const BELIEF_OF: Partial<Record<Driver, Belief>> = { ring: 'path', role: 'place', people: 'people', word: 'word', money: 'worth', prove: 'place' }

function waitFor(f: MindFacts, memo: MindMemo, wants: readonly Want[], gap: number): Mind['wait'] {
  if (f.season === 'june' || f.season === 'july' && f.left === 0) return undefined
  if (gap >= WAIT.sure) return undefined
  const top = wants.slice(0, 2).map((w) => w.key)
  const until = f.beforeJanuary ? 'january' as const : 'season' as const
  if (f.promise && f.season === 'games') return { why: 'promise', until: 'due', date: f.promise.due }
  if (f.arrived !== undefined && f.arrived < WAIT.arrivedDays) return { why: 'arrived', until: 'weeks' }
  if (gap >= LINES.stay + SLOW.hold) return undefined
  if (f.newCoach !== undefined && f.newCoach < WAIT.newCoachDays && f.beforeJanuary) return { why: 'coach', until: 'january' }
  if (f.beforeJanuary && top.includes('role') && beliefOf(memo, 'place', f.on) < WAIT.placeBelow && gap >= LINES.market) return { why: 'place', until: 'january' }
  if (top.includes('ring') && Math.abs(beliefOf(memo, 'path', f.on)) < WAIT.pathUnsure && f.season === 'games') return { why: 'path', until }
  if (f.age <= WAIT.betUntil && (top[0] === 'prove' || (top.includes('money') && beliefOf(memo, 'worth', f.on) > WAIT.worthOver))) return { why: 'bet', until: 'season' }
  if (f.season === 'games' && f.p.professionalism >= WAIT.privatePro && own01(f.id, 'private') < WAIT.privateShare) return { why: 'private', until: 'season' }
  return undefined
}

export function think(f: MindFacts, memo: MindMemo): Mind {
  const wants = goalsOf(f, beliefOf(memo, 'place', f.on))
  const belief = Object.fromEntries(BELIEFS.map((k) => [k, beliefOf(memo, k, f.on)])) as Record<Belief, number>
  const pl = pulls(f, memo, wants)
  const gap = gapOf(f, memo)
  const stance = stepped(memo, gap, f.on, canTurn(f))
  const sorted = [...pl].sort((a, b) => b.v - a.v)
  // Everybody likes a sure contract a little: that is his reason only when it means more to him than to most.
  const forStay = [...pl].sort((a, b) => b.v - (b.key === 'security' ? STAY.securityPar : 0) - (a.v - (a.key === 'security' ? STAY.securityPar : 0)))[0]!.key
  const forGo = sorted[sorted.length - 1]!.key
  // A man who is leaning away says that, not "later": the GM has to see it while there is time. Only a man who has just
  // come, or who is holding you to a promise, may keep it at "later", and only while the games are on.
  const held = stance === 'gone' && gap < LINES.market ? undefined : waitFor(f, memo, wants, gap)
  const wait = held && (stance === 'stay' || stance === 'listen' || f.season === 'games' && (held.why === 'arrived' || held.why === 'promise') && stance !== 'gone') ? held : undefined

  const hot = f.p.temperament <= 7 || f.p.ambition >= 12
  const cause = forGo === 'role' || forGo === 'ring' || forGo === 'word' || forGo === 'mood'
  let option: Option
  if (f.retiring) option = 'retire'
  else if (f.homeOffer && f.left === 0 && stance !== 'stay') option = 'home'
  else if (gap < LINES.out && hot && cause && f.season === 'games' && (stance === 'market' || stance === 'gone')) option = 'out'
  else if (wait) option = 'wait'
  else if (!f.free && (stance === 'market' || stance === 'gone' || wants[0]!.key === 'prove' || wants[0]!.key === 'role' && belief.place < 0)) option = 'bridge'
  else if (stance === 'market' || stance === 'gone') option = 'market'
  else option = priceShift(gap, weightOf(wants, 'money'), f.free, f.calls) >= 0.02 ? 'less' : 'sign'
  const runnerUp: Option = option === 'sign' || option === 'less' ? (wants[0]!.key === 'prove' ? 'wait' : 'market')
    : option === 'market' ? (gap >= LINES.market ? 'sign' : 'wait')
    : option === 'wait' ? (stance === 'market' ? 'market' : 'sign')
    : option === 'out' ? 'market' : option === 'bridge' ? 'wait' : 'sign'

  const decides = stance === 'stay' || stance === 'listen' ? forStay : forGo
  const on = BELIEF_OF[decides]
  const event = on ? behind(memo, on, f.on, decides === 'money' ? 1 : stance === 'stay' || stance === 'listen' ? 1 : -1) : undefined
  return { wants, belief, gap, stance, option, runnerUp, ...(wait ? { wait } : {}), forStay, forGo, ...(event ? { event } : {}), levers: leversOf(f, memo, wants, gap, belief), voice: voiceOf(f) }
}

/** What would move him, best first. True by construction: each gain is what the table or the season would really add. */
function leversOf(f: MindFacts, memo: MindMemo, wants: readonly Want[], gap: number, belief: Record<Belief, number>): Lever[] {
  const need = LINES.listen - gap
  const w = (g: Goal): number => weightOf(wants, g)
  const out: Lever[] = []
  const add = (key: LeverKey, gain: number, x?: string): void => { if (gain >= 0.035) out.push({ key, gain, alone: gain >= need, ...(x ? { x } : {}) }) }
  if (f.rung > 1 && f.self < f.rung) {
    const said = tableGain(f, memo, { rung: f.rung - 1 }, [...wants])
    // To a man who does not believe you, only the ice time itself says anything.
    if (trustIn(memo, f.on, f.promisesOut) >= 0.45) add('role', said)
    else add('minutes', GAP.scale * w('role') * TABLE.rung)
  }
  if (belief.path < 0.5) {
    if (trustIn(memo, f.on, f.promisesOut) >= 0.45) add('help', tableGain(f, memo, { help: true }, [...wants]))
    if (f.season === 'games') add('win', GAP.scale * w('ring') * 0.4)
  }
  if (f.clause) add('clause', tableGain(f, memo, { clause: true }, [...wants]))
  if (f.friendsUp[0]) add('friend', GAP.scale * w('people') * TABLE.friend, f.friendsUp[0])
  if (belief.word <= -0.25) add('word', GAP.word * 0.45)
  if (need > 0 && f.free) {
    const over = -priceShift(gap, w('money'), true)
    if (over <= TABLE.payLever) out.push({ key: 'pay', gain: need, alone: true })
  }
  return out.sort((a, b) => Number(b.alone) - Number(a.alone) || b.gain - a.gain).slice(0, 4)
}

/* ───────────────────────── another club ───────────────────────── */

/** How a move looks to him, in gap units: the new place against the one he has. For trade consent and offers. */
export function moveLooks(f: MindFacts, memo: MindMemo, to: { club: ClubLook; rung: number; home: boolean; friend: boolean }): { v: number; parts: Array<{ key: Driver; v: number }> } {
  const wants = goalsOf(f, beliefOf(memo, 'place', f.on))
  const w = (g: Goal): number => GAP.scale * weightOf(wants, g)
  const settled = settledIn(f)
  const parts: Array<{ key: Driver; v: number }> = [
    { key: 'ring', v: w('ring') * (pathScore(to.club, f.age) - beliefOf(memo, 'path', f.on)) },
    { key: 'role', v: w('role') * (placeScore(to.rung, f.self) - beliefOf(memo, 'place', f.on)) },
    { key: 'roots', v: -w('roots') * settled },
    { key: 'home', v: to.home ? Math.max(0.15, w('home') * 0.9) : f.homeHere ? -0.15 : 0 },
    { key: 'people', v: w('people') * ((to.friend ? 0.4 : LEAVE.people) - beliefOf(memo, 'people', f.on)) },
    { key: 'word', v: -GAP.word * beliefOf(memo, 'word', f.on) },
    { key: 'mood', v: -GAP.morale * clamp((f.morale - 58) / 35) },
  ]
  return { v: parts.reduce((s, x) => s + x.v, 0), parts }
}

/** Would he give up his clause for this move? */
export const consents = (f: MindFacts, looks: number): boolean => looks >= CONSENT.bar + CONSENT.settled * settledIn(f) * 0.5

/** How his goals bend the parts of a July offer (contracts.ts rankOffers): 1 is an ordinary man. */
export function marketTaste(wants: readonly Want[]): { term: number; win: number; role: number } {
  const x = (g: Goal, par: number): number => clamp(weightOf(wants, g) / par, MARKET.min, MARKET.max)
  return { term: x('security', 0.14), win: x('ring', 0.16), role: x('role', 0.15) }
}

/** The things about one club that no offer sheet shows: home, a friend, the club he just left. Bounded. */
export function marketPull(wants: readonly Want[], c: { home: boolean; friend: boolean; old?: number }): number {
  const w = (g: Goal): number => weightOf(wants, g)
  return clamp((c.home ? 0.012 + w('home') * 0.08 : 0) + (c.friend ? w('people') * 0.06 : 0) + (c.old !== undefined ? w('roots') * 0.1 * c.old : 0), -MARKET.pull, MARKET.pull)
}

/** The player as the mind reads his character. */
export const traitsOf = (p: Player): MindFacts['p'] => ({
  ambition: p.personality.ambition, loyalty: p.personality.loyalty, determination: p.personality.determination,
  professionalism: p.personality.professionalism, temperament: p.personality.temperament,
})
