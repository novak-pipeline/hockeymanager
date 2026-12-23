/**
 * THE SCOUTING MEETING: one or two things the scouts cannot settle, argued by
 * the men who saw the player (docs/MEETINGS-DESIGN.md, Read → Bet → Payoff →
 * Learn). Built like the staff meeting (staffRoom.ts) and spoken by the same
 * room (deadlineRoom.ts); the case for or against a kid comes from each scout's
 * own eye and the sheet (scoutEye.ts, meetingTakes.scoutPitches).
 *
 * Three questions, asked only when the save holds a real one:
 *   split  two scouts far apart on a kid: whose word goes on our board, or send another man
 *   look   two kids only one of us has seen: which one gets a second pair of eyes
 *   pro    nobody to argue about in the draft (or no draft class yet): who gets a week of viewings
 *
 * Career gathers the facts and pulls the levers. Pure and seeded. Nothing here
 * knows a true rating: ranks are our own board's, roles are our own read's.
 */
import { stableSeed } from '@engine/story/prose'
import { castArgument, sayRoom, speakRoom, type Reason, type RoomLine, type RoomPerson } from './deadlineRoom'
import { ROOM_REACT_POOL } from './deadlineRoomLines'
import { lastNameOf, firstNameOf, reasonFor, registerOf, scoutPitches, spoken, type PitchEvidence, type Stance, type Take, type TakeBias } from './meetingTakes'
import type { EyeLens } from './scoutEye'
import { SPLIT_GAP } from './scoutSplits'
import type { AskManView } from './staffRoom'
import { SR_PRESS_DONE_POOL } from './staffRoomLines'
import * as L from './scoutRoomLines'

export type ScoutAskKind = 'split' | 'look' | 'pro' | 'war'
/** At most this many questions in one meeting. */
export const SCOUT_ASK_MAX = 2
/** Days a scout is gone on a kid; days the department spends on a pro. */
export const LOOK_DAYS = 14
export const PRO_DAYS = 7
/** One man each, and half the week each: the look is shallower. */
export const PRO_SPLIT_DAYS = 3
/** Calls kept in the save, and how often a man must have argued before he is read. */
export const SCOUT_CALLS_KEPT = 48
export const SCOUT_READ_MIN = 3
export const SCOUT_READ_SHARE = 0.75

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
export const ord = (n: number): string => {
  const v = n % 100
  return `${n}${v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}

/* ────────────────────────── the facts ────────────────────────── */

/** A scout at the table. `id` is his staff id, the same in every room. */
export type ScoutSeat = RoomPerson

/** What one scout has on one kid. */
export interface ScoutView {
  scout: ScoutSeat
  /** Where he has him on the whole board. */
  rank: number
  /** Which way he pulls against the department (value points; never shown). */
  lean: number
  ev: PitchEvidence
  /** His line on the scouts' own board, when nothing else carries his side. */
  reason: string
  /** What he pays for, for the moment he admits it. */
  loves?: EyeLens
}

export interface ScoutKid {
  id: string
  name: string
  man: AskManView
  /** Our board and the public one. */
  ours: number
  book: number
  /** Our scouts who have seen him. */
  eyes: number
  views: ScoutView[]
}

export interface ScoutPro {
  id: string
  name: string
  man: AskManView
  age: number
  pts: number
  gp: number
  min: number
  goalie: boolean
  /** Our file on him: thin or not. */
  thin: boolean
  /** Our own read of him now, in words ("a top-six forward"), and where it sits. The number is never shown. */
  role: string
  mid: number
  /** True things about his situation. */
  need?: string
  ufa: boolean
  seller?: string
  /** His cap hit in words, only when it does not fit under our ceiling. */
  tooDear?: string
}

export interface ScoutRank { name: string; rank: number; faceId?: string; scoutId?: string; mark?: 'ours' | 'book' }

/** What an answer does. Career applies it. */
export type ScoutRoomAction =
  | { type: 'none' }
  /** Our board takes this scout's word on the kid. */
  | { type: 'back'; playerId: string; scoutId: string }
  /** These scouts drop their brief and watch these players. */
  | { type: 'errand'; days: number; jobs: Array<{ scoutId: string; playerId: string }> }

export interface ScoutAskOption {
  id: string
  label: string
  detail: string
  stake: string
  result: string
  side: Stance | 'none'
  action: ScoutRoomAction
}

/** A question as the meeting carries it. Saved with the scene. */
export interface ScoutAsk {
  kind: ScoutAskKind
  why: string
  men: AskManView[]
  /** Who sees him where, for the ruler. Split only. */
  ranks?: ScoutRank[]
  /** What being for each side means. */
  sides: [string, string]
  takes: RoomLine[]
  /** What each man has left if the GM leans on him. */
  more: Record<string, string>
  /** What the room says to each answer. */
  after: Record<string, RoomLine[]>
  /** Each man's place on his own board, and what he sold. */
  ranksBy?: Record<string, number>
  lensBy?: Record<string, EyeLens>
  /** What he pushes, on questions with two men ("a", "b"). */
  subject: { a: string; b?: string }
  /** What our file said when it was asked. */
  was: Record<string, { rank?: number; role?: string; mid?: number }>
  /** Who travels. */
  traveller?: { id: string; name: string }
}

export interface BuiltScoutAsk { id: string; title: string; speakerId: string; options: ScoutAskOption[]; defaultOptionId: string; ask: ScoutAsk }

/* ────────────────────────── one man's words ────────────────────────── */

export interface Case { text: string; kind: string; lens?: EyeLens; bias?: TakeBias }

/** The best true thing he has to say on that side, not said already. */
export function caseFor(v: ScoutView, stance: Stance, key: string, said: Set<string>, used: Set<string>, reasonOk: boolean): Case | null {
  const speaker = v.scout
  const cands = scoutPitches(speaker, v.ev, stance).filter((c) => !said.has(tagOf(c.take, speaker.id)))
  const total = cands.reduce((n, c) => n + c.w, 0)
  if (total > 0) {
    let r = stableSeed(`${key}:pitch`) % total
    const pick = cands.find((c) => { if (r < c.w) return true; r -= c.w; return false }) ?? cands[0]!
    const f = pick.take.fact
    const reason = reasonFor(f, stance, undefined, speaker.id)!
    const lead = reason.lead ? sayRoom(reason.lead.pool, {}, `${key}:where`, reason.lead.slots, used) : ''
    const body = sayRoom(reason.pool, reason.ctx as Record<string, string>, `${key}:why`, reason.slots, used)
    if (body) {
      said.add(tagOf(pick.take, speaker.id))
      return { text: lead ? `${lead} ${body}` : body, kind: f.kind, ...(f.kind === 'eye' ? { lens: f.lens } : {}), ...(pick.take.bias ? { bias: pick.take.bias } : {}) }
    }
  }
  // His written line backs his rank, so it only serves the side his rank is on.
  if (reasonOk && v.reason && !said.has(`written:${speaker.id}`)) {
    said.add(`written:${speaker.id}`)
    return { text: v.reason, kind: 'written' }
  }
  return null
}
/** Two men may both talk about the trait they each see; the sheet is quoted once. */
const tagOf = (t: Take, who: string): string => (t.fact.kind === 'eye' ? `eye:${who}` : t.fact.kind === 'role' ? `role:${t.fact.what}` : t.fact.kind)

/** Put already-worded cases into the room: openers, answers back, who talks over whom. */
export function speakCases(rows: Array<{ p: ScoutSeat; stance: Stance; c: Case }>, cast: ScoutSeat[], key: string, used: Set<string>): RoomLine[] {
  const takes = rows.map((r, i): Take => ({
    speaker: r.p, stance: r.stance,
    fact: { kind: 'line', pool: [{ id: `case:${key}:${i}`, conditions: {}, text: r.c.text }], ctx: {}, slots: {} },
    ...(r.c.bias ? { bias: r.c.bias } : {}),
    ...(i > 0 ? { replyTo: rows[i - 1]!.p.id } : {}),
  }))
  const out = speakRoom(takes, cast, key, used).map(({ biasNote: _learned, ...l }) => l)
  // The case ids are this meeting's own words, not lines from a pool to keep out of the next one.
  for (const id of [...used]) if (id.startsWith('case:')) used.delete(id)
  return out
}

export function moreOf(v: ScoutView | undefined, p: ScoutSeat, stance: Stance, key: string, said: Set<string>, used: Set<string>, pro = false): string {
  const k = `${key}:more:${p.id}`
  const second = v ? caseFor(v, stance, k, said, used, false) : null
  if (second && (!v?.loves || stableSeed(k) % 2 === 0)) return cap(second.text)
  if (v?.loves && stance === 'for') return sayRoom(L.SC_PRESS_EYE_POOL, { lens: v.loves }, k, {}, used)
  if (second) return cap(second.text)
  return sayRoom(pro ? SR_PRESS_DONE_POOL : L.SC_PRESS_DONE_POOL, { reg: registerOf(p.demeanor) }, k, {}, used)
}

export function react(options: ReadonlyArray<Pick<ScoutAskOption, 'id' | 'side'>>, takes: RoomLine[], cast: ScoutSeat[], key: string, used: Set<string>, none: 'third' | 'both' | 'leave'): Record<string, RoomLine[]> {
  const out: Record<string, RoomLine[]> = {}
  for (const o of options) {
    const lines: RoomLine[] = []
    if (o.side === 'none') {
      const t = takes[0]
      const p = t && cast.find((x) => x.id === t.speakerId)
      const text = p ? sayRoom(none === 'third' ? L.SC_THIRD_POOL : none === 'leave' ? L.SC_LEAVE_POOL : L.SC_BOTH_POOL, { reg: registerOf(p.demeanor) }, `${key}|${o.id}`, {}, used) : ''
      if (t && text) lines.push({ ...t, text })
    } else for (const backed of [true, false]) {
      const t = takes.find((x) => (x.stance === o.side) === backed)
      const p = t && cast.find((x) => x.id === t.speakerId)
      const text = p ? sayRoom(ROOM_REACT_POOL, { reg: registerOf(p.demeanor), backed }, `${key}|${o.id}|${backed}`, {}, used) : ''
      if (t && text) lines.push({ ...t, text })
    }
    out[o.id] = lines
  }
  return out
}

/* ────────────────────────── two scouts, one kid ────────────────────────── */

/** The two men furthest apart on him, on opposite sides of the department. Null when it is not a real split. */
export function splitEnds(k: Pick<ScoutKid, 'views'>): { hi: ScoutView; lo: ScoutView } | null {
  const v = [...k.views].sort((a, b) => a.rank - b.rank || (a.scout.id < b.scout.id ? -1 : 1))
  const hi = v[0]
  const lo = v[v.length - 1]
  if (!hi || !lo || lo.rank - hi.rank < SPLIT_GAP || hi.lean <= 0.5 || lo.lean >= -0.5) return null
  return { hi, lo }
}

export function buildSplitAsk(k: ScoutKid, third: ScoutSeat | null, key: string, used: Set<string>): BuiltScoutAsk | null {
  const ends = splitEnds(k)
  if (!ends) return null
  const { hi, lo } = ends
  const last = lastNameOf(k.name)
  const said = new Set<string>()
  const rows: Array<{ p: ScoutSeat; stance: Stance; c: Case; v: ScoutView }> = []
  const put = (v: ScoutView, stance: Stance, reasonOk: boolean): void => {
    const c = caseFor(v, stance, `${key}:${v.scout.id}`, said, used, reasonOk)
    if (c) rows.push({ p: v.scout, stance, c, v })
  }
  put(hi, 'for', true)
  put(lo, 'against', true)
  if (rows.length < 2) return null
  // One more man who saw him, on the side he is nearer to, if he has something of his own to say.
  const mid = (hi.rank + lo.rank) / 2
  for (const v of k.views) {
    if (rows.length >= 3 || v === hi || v === lo || Math.abs(v.lean) < 0.8) continue
    const stance: Stance = v.rank <= mid ? 'for' : 'against'
    if ((v.lean > 0) === (stance === 'for')) put(v, stance, true)
  }
  const cast = rows.map((r) => r.p)
  const takes = speakCases(rows, cast, key, used)
  if (new Set(takes.map((t) => t.stance)).size < 2) return null
  const more: Record<string, string> = {}
  for (const r of rows) more[r.p.id] = moreOf(r.v, r.p, r.stance, key, said, used)
  const hn = lastNameOf(hi.scout.name)
  const ln = lastNameOf(lo.scout.name)
  const same = hn === ln
  const H = same ? hi.scout.name : hn
  const W = same ? lo.scout.name : ln
  const options: ScoutAskOption[] = [
    { id: 'hi', side: 'for', label: `Go with ${H}`, detail: `${k.name} moves up our board`, stake: `He's ${ord(k.book)} on the public lists. If ${H} is wrong, you take him too early`, result: `Our board has ${last} where ${H} has him, around ${ord(hi.rank)}`, action: { type: 'back', playerId: k.id, scoutId: hi.scout.id } },
    { id: 'lo', side: 'against', label: `Go with ${W}`, detail: `${k.name} moves down our board`, stake: `If ${H} is right, another club gets him`, result: `Our board has ${last} where ${W} has him, around ${ord(lo.rank)}`, action: { type: 'back', playerId: k.id, scoutId: lo.scout.id } },
    third
      ? { id: 'third', side: 'none', label: `Send ${third.name}`, detail: `${third.name} watches ${k.name} for two weeks`, stake: `Two weeks of ${lastNameOf(third.name)}'s regular work`, result: `He watches ${last} for two weeks and tells you where he has him`, action: { type: 'errand', days: LOOK_DAYS, jobs: [{ scoutId: third.id, playerId: k.id }] } }
      : { id: 'room', side: 'none', label: 'Leave him where he is', detail: 'The board stays as it is', stake: 'Nobody gets a straight answer', result: `${last} stays ${ord(k.ours)} on our board`, action: { type: 'none' } },
  ]
  const ranks: ScoutRank[] = [
    ...rows.map((r) => ({ name: r.p.name, rank: r.v.rank, scoutId: r.p.id, ...(r.p.faceId ? { faceId: r.p.faceId } : {}) })),
    { name: 'Our board', rank: k.ours, mark: 'ours' as const }, { name: 'Public lists', rank: k.book, mark: 'book' as const },
  ]
  return {
    id: `split:${k.id}`, title: `How good is ${k.name}?`, speakerId: hi.scout.id, options, defaultOptionId: options[2]!.id,
    ask: {
      kind: 'split', why: `${hi.scout.name} has him ${ord(hi.rank)}. ${lo.scout.name} has him ${ord(lo.rank)}.`,
      men: [k.man], ranks, sides: [`Higher, ${ord(hi.rank)}`, `Lower, ${ord(lo.rank)}`], takes, more,
      after: react(options, takes, cast, key, used, third ? 'third' : 'leave'),
      ranksBy: Object.fromEntries(rows.map((r) => [r.p.id, r.v.rank])),
      lensBy: Object.fromEntries(rows.flatMap((r) => (r.c.lens ? [[r.p.id, r.c.lens]] : []))),
      subject: { a: k.id }, was: { [k.id]: { rank: k.ours } }, ...(third ? { traveller: { id: third.id, name: third.name } } : {}),
    },
  }
}

/* ────────────────────────── two kids, one plane ticket ────────────────────────── */

export function buildLookAsk(a: ScoutKid, b: ScoutKid, traveller: ScoutSeat, host: ScoutSeat, key: string, used: Set<string>): BuiltScoutAsk | null {
  const va = a.views[0]
  const vb = b.views[0]
  if (!va || !vb || va.scout.id === vb.scout.id) return null
  const said = new Set<string>()
  const ca = caseFor(va, 'for', `${key}:a`, said, used, true)
  // The second man may quote the same kind of fact: it is about another kid.
  const cb = caseFor(vb, 'for', `${key}:b`, new Set(), used, true)
  if (!ca || !cb) return null
  const la = lastNameOf(a.name)
  const lb = lastNameOf(b.name)
  // Every line has to say whose case it is: two kids are on the table.
  const named = (c: Case, last: string): Case => (c.text.includes(last) ? c : { ...c, text: `${last}. ${c.text}` })
  const rows: Array<{ p: ScoutSeat; stance: Stance; c: Case }> = [
    { p: va.scout, stance: 'for', c: named(ca, la) },
    { p: vb.scout, stance: 'against', c: named(cb, lb) },
  ]
  // The head scout breaks in for the file that worries him: the bigger gap to the lists, if he has not spoken already.
  if (host.id !== va.scout.id && host.id !== vb.scout.id) {
    const gap = (k: ScoutKid): number => Math.abs(k.ours - k.book)
    const k = gap(a) !== gap(b) ? (gap(a) > gap(b) ? a : b) : a.ours <= b.ours ? a : b
    const v = k === a ? va : vb
    const text = sayRoom(L.SC_LOOK_POOL, { why: gap(k) >= 10 ? 'book' : 'eyes' }, `${key}:host`, { last: lastNameOf(k.name), only: firstNameOf(v.scout.name), book: ord(k.book), Book: cap(ord(k.book)), ours: ord(k.ours), Ours: cap(ord(k.ours)) }, used)
    if (text) rows.push({ p: host, stance: k === a ? 'for' : 'against', c: { text, kind: 'host' } })
  }
  const cast = rows.map((r) => r.p)
  const takes = speakCases(rows, cast, key, used)
  if (new Set(takes.map((t) => t.stance)).size < 2) return null
  const more: Record<string, string> = {}
  for (const t of takes) more[t.speakerId] = moreOf(t.speakerId === va.scout.id ? va : t.speakerId === vb.scout.id ? vb : undefined, cast.find((p) => p.id === t.speakerId)!, 'for', key, t.speakerId === va.scout.id ? said : new Set([cb.kind === 'eye' ? `eye:${vb.scout.id}` : cb.kind]), used)
  const tn = traveller.name
  const opt = (id: 'a' | 'b', k: ScoutKid, other: ScoutKid, v: ScoutView): ScoutAskOption => ({
    id, side: id === 'a' ? 'for' : 'against', label: `Send him to see ${lastNameOf(k.name)}`, detail: `${tn} watches ${k.name} for two weeks`,
    stake: `${lastNameOf(other.name)} stays on one man's word`, result: `Two weeks on, a second report beside ${lastNameOf(v.scout.name)}'s`,
    action: { type: 'errand', days: LOOK_DAYS, jobs: [{ scoutId: traveller.id, playerId: k.id }] },
  })
  const options = [opt('a', a, b, va), opt('b', b, a, vb)]
  return {
    id: `look:${a.id}`, title: `Who does ${tn} go to see?`, speakerId: va.scout.id, options,
    defaultOptionId: takes.filter((t) => t.stance === 'for').length >= takes.filter((t) => t.stance === 'against').length ? 'a' : 'b',
    ask: {
      kind: 'look', why: `${tn} has two weeks. Only one of our scouts has seen each of these two.`,
      men: [{ ...a.man, role: `${lastNameOf(va.scout.name)}'s kid` }, { ...b.man, role: `${lastNameOf(vb.scout.name)}'s kid` }], sides: [`For ${la}`, `For ${lb}`], takes, more,
      after: react(options, takes, cast, key, used, 'both'),
      lensBy: { ...(ca.lens ? { [va.scout.id]: ca.lens } : {}), ...(cb.lens ? { [vb.scout.id]: cb.lens } : {}) },
      subject: { a: a.id, b: b.id }, was: { [a.id]: { rank: a.ours }, [b.id]: { rank: b.ours } }, traveller: { id: traveller.id, name: tn },
    },
  }
}

/* ────────────────────────── a week on one pro ────────────────────────── */

/** Every true reason to watch him rather than the other man. */
export function proReasons(a: ScoutPro, b: ScoutPro): Reason[] {
  const out: Reason[] = []
  for (const [me, other, side] of [[a, b, 'for'], [b, a, 'against']] as const) {
    const last = lastNameOf(me.name)
    const add = (key: string, by: Reason['by'], pool: Reason['pool'], slots: Record<string, string> = {}): void => { out.push({ key: `${key}:${side}`, side, by, pool, ctx: {}, slots: { last, other: lastNameOf(other.name), ...slots } }) }
    if (me.thin) add('blank', { sc: 2 }, L.SC_PRO_BLANK_POOL)
    if (!me.goalie && me.gp >= 15 && me.pts >= me.gp * 0.5) add('points', { sc: 2.4 }, L.SC_PRO_POINTS_POOL, { n: spoken(me.pts), N: cap(spoken(me.pts)), g: spoken(me.gp) })
    if (!me.goalie && me.gp >= 15 && me.min >= 18) add('min', { sc: 2.2 }, L.SC_PRO_MIN_POOL, { n: spoken(Math.round(me.min)), N: cap(spoken(Math.round(me.min))) })
    if (me.need) add('need', { agm: 2.4 }, L.SC_PRO_NEED_POOL, { group: me.need, Group: cap(me.need) })
    if (me.ufa) add('ufa', { agm: 2.6 }, L.SC_PRO_UFA_POOL)
    if (me.seller) add('sell', { agm: 2.5 }, L.SC_PRO_SELL_POOL, { club: me.seller })
    if (other.age >= 32 && me.age <= other.age - 4) add('old', { sc: 1.8, agm: 1.5 }, L.SC_PRO_OLD_POOL, { age: String(other.age) })
    if (other.tooDear && !me.tooDear) add('paid', { agm: 2.7 }, L.SC_PRO_PAID_POOL, { money: other.tooDear, Money: cap(other.tooDear) })
  }
  return out
}

export function buildProAsk(a: ScoutPro, b: ScoutPro, scouts: [ScoutSeat, ScoutSeat], agm: ScoutSeat | null, key: string, used: Set<string>): BuiltScoutAsk | null {
  const cast = [...scouts, ...(agm ? [agm] : [])]
  const reasons = proReasons(a, b)
  // Each scout already has a man in mind: his first instinct, the same however often you ask him.
  const mine = new Map(scouts.map((s, i): [string, Stance] => [s.id, i === stableSeed(`${key}:who`) % 2 ? 'for' : 'against']))
  const drafted = castArgument(reasons, cast, { hcYouth: 11, agmCaution: 11 }, new Map(), {
    pull: (p, r) => (p.seat !== 'sc' ? 0 : mine.get(p.id) === r.side ? 2 : -1.5), max: 3,
  })
  if (!drafted) return null
  const takes = speakRoom(drafted, cast, key, used).map(({ biasNote: _learned, ...l }) => l)
  if (new Set(takes.map((t) => t.stance)).size < 2) return null
  const la = lastNameOf(a.name)
  const lb = lastNameOf(b.name)
  const saidPools = new Set(drafted.map((t) => (t.fact.kind === 'line' ? `${t.stance}:${t.fact.pool[0]!.id}` : '')))
  const more: Record<string, string> = {}
  for (const t of takes) {
    const p = cast.find((x) => x.id === t.speakerId)!
    const second = reasons.filter((r) => r.side === t.stance && (r.by[p.seat] ?? 0) > 0 && !saidPools.has(`${r.side}:${r.pool[0]!.id}`)).sort((x, y) => y.by[p.seat]! - x.by[p.seat]!)[0]
    if (second) saidPools.add(`${second.side}:${second.pool[0]!.id}`)
    more[p.id] = second ? sayRoom(second.pool, second.ctx, `${key}:more:${p.id}`, second.slots, used) : moreOf(undefined, p, t.stance, key, new Set(), used, true)
  }
  const [s1, s2] = scouts
  const one = (id: 'a' | 'b', me: ScoutPro, other: ScoutPro): ScoutAskOption => ({
    id, side: id === 'a' ? 'for' : 'against', label: `Both on ${lastNameOf(me.name)}`, detail: `${s1.name} and ${s2.name} watch ${me.name} for a week`,
    stake: `You learn nothing new about ${lastNameOf(other.name)}`, result: `A full report on ${lastNameOf(me.name)} in a week`,
    action: { type: 'errand', days: PRO_DAYS, jobs: scouts.map((s) => ({ scoutId: s.id, playerId: me.id })) },
  })
  const ownA = takes.find((t) => t.stance === 'for' && scouts.some((s) => s.id === t.speakerId))?.speakerId ?? s1.id
  const forA = scouts.find((s) => s.id === ownA)!
  const forB = scouts.find((s) => s.id !== ownA)!
  const options: ScoutAskOption[] = [
    one('a', a, b), one('b', b, a),
    { id: 'both', side: 'none', label: 'One on each', detail: `${forA.name} watches ${a.name}, ${forB.name} watches ${b.name}`, stake: 'Two short reports, neither of them finished', result: `A bit more on ${la} and a bit more on ${lb}`,
      action: { type: 'errand', days: PRO_SPLIT_DAYS, jobs: [{ scoutId: forA.id, playerId: a.id }, { scoutId: forB.id, playerId: b.id }] } },
  ]
  return {
    id: `pro:${a.id}`, title: `Who do we watch this week, ${la === lb ? a.name : la} or ${la === lb ? b.name : lb}?`, speakerId: takes[0]!.speakerId, options, defaultOptionId: 'both',
    ask: {
      kind: 'pro', why: `${s1.name} and ${s2.name} have a week. Together on one man they come back with a full report.`,
      men: [a.man, b.man], sides: [`Watch ${la}`, `Watch ${lb}`], takes, more, after: react(options, takes, cast, key, used, 'both'),
      subject: { a: a.id, b: b.id }, was: { [a.id]: { role: a.role, mid: a.mid }, [b.id]: { role: b.role, mid: b.mid } },
    },
  }
}

export function scoutOpening(asks: readonly ScoutAsk[], key: string, used: Set<string>): string {
  const pros = asks.every((a) => a.kind === 'pro')
  return sayRoom(L.SC_OPEN_POOL, { n: asks.length > 1 ? 'two' : 'one', on: pros ? 'pros' : 'kids' }, key, {}, used)
}

/* ────────────────────────── the call, and what became of it ────────────────────────── */

export type CallVerdict = 'right' | 'wrong' | 'mixed'

/** One answer, kept until something settles it, and after that for the record. */
export interface ScoutCall {
  id: string
  year: number
  day: number
  kind: ScoutAskKind
  /** What was done, in a few words, and whom it is about. */
  title: string
  playerId: string
  name: string
  otherId?: string
  otherName?: string
  /** The option taken. */
  did: string
  sided: Stance | 'none'
  delegated?: boolean
  was: Record<string, { rank?: number; role?: string; mid?: number }>
  takes: Array<{ speakerId: string; name: string; title: string; stance: Stance; line: string; faceId?: string; demeanor?: string; rank?: number; lens?: EyeLens }>
  travellerId?: string
  travellerName?: string
  /** The traveller's own place for the kid, once he is back (split). */
  thirdRank?: number
  status: 'open' | 'settled'
  /** Did what was decided work out? */
  verdict?: CallVerdict
  /** Each man, by name. Nobody is judged on a kid nobody went to see. */
  each?: Record<string, CallVerdict>
  stat?: string
  text?: string
  lines?: RoomLine[]
  settledYear?: number
  settledDay?: number
  said?: boolean
}

/** Scouts away from their brief on the GM's word, and where each goes back to. */
export interface ScoutErrand {
  callId: string
  scoutId: string
  scoutName: string
  playerId: string
  year: number
  untilDay: number
  back: { target: import('@domain/scouting').ScoutTarget; focus?: import('@domain/scouting').ScoutFocus; positionFilter?: 'any' | 'F' | 'D' | 'G'; minPotentialStars?: number }
}

/** The GM took one scout's word on a kid: our board has him where that man does, this draft year. */
export interface ScoutBacking { playerId: string; scoutId: string; year: number }

const NOT_PICKED = 260

/** The draft settles an argument: who was nearer to where he went. */
export function splitVerdict(hiRank: number, loRank: number, overall: number | undefined): Stance | 'mixed' {
  const at = overall ?? NOT_PICKED
  const dh = Math.abs(at - hiRank)
  const dl = Math.abs(at - loRank)
  return Math.abs(dh - dl) <= 2 ? 'mixed' : dh < dl ? 'for' : 'against'
}
/** Two more weeks on a kid: did our board move his way? */
export function lookVerdict(was: number, now: number): CallVerdict {
  const bar = Math.max(4, Math.round(was * 0.12))
  return was - now >= bar ? 'right' : now - was >= bar ? 'wrong' : 'mixed'
}

function quotes(c: ScoutCall, last: string, used: Set<string>): RoomLine[] {
  const at = (v: CallVerdict): ScoutCall['takes'][number] | undefined => c.takes.find((t) => c.each?.[t.name] === v)
  const right = at('right')
  const wrong = at('wrong')
  const line = (t: ScoutCall['takes'][number], text: string): RoomLine => ({ speakerId: t.speakerId, name: t.name, title: t.title, stance: t.stance, text, ...(t.faceId ? { faceId: t.faceId } : {}) })
  const out: RoomLine[] = []
  if (right) {
    const s = sayRoom(L.SC_RIGHT_POOL, { backed: c.sided === right.stance }, `${c.id}|r`, { last }, used)
    if (s) out.push(line(right, s))
  }
  if (wrong && right) {
    const s = sayRoom(L.SC_WRONG_POOL, {}, `${c.id}|w`, { last, to: firstNameOf(right.name) }, used)
    if (s) out.push(line(wrong, s))
  }
  return out
}

type Settled = Pick<ScoutCall, 'verdict' | 'each' | 'stat' | 'text' | 'lines'>

/** Draft day has been: judge a split. `club` as said in a sentence ("Montreal"). */
export function settleSplit(c: ScoutCall, went: { overall?: number; club?: string }, used: Set<string>): Settled {
  const hi = c.takes.find((t) => t.stance === 'for')!
  const lo = c.takes.find((t) => t.stance === 'against')!
  const fav = splitVerdict(hi.rank ?? 1, lo.rank ?? 1, went.overall)
  const each = Object.fromEntries(c.takes.map((t) => [t.name, fav === 'mixed' ? 'mixed' : t.stance === fav ? 'right' : 'wrong'] as [string, CallVerdict]))
  const at = went.overall !== undefined ? `${ord(went.overall)} overall` : 'undrafted'
  let verdict: CallVerdict = fav === 'mixed' ? 'mixed' : c.sided === fav ? 'right' : 'wrong'
  if (c.sided === 'none') {
    // Another man went: his number against the nearer of the two.
    const off = (r: number): number => Math.abs((went.overall ?? NOT_PICKED) - r)
    const best = Math.min(off(hi.rank ?? 1), off(lo.rank ?? 1))
    verdict = c.thirdRank === undefined ? 'mixed' : off(c.thirdRank) <= best + 2 ? 'right' : off(c.thirdRank) > Math.max(off(hi.rank ?? 1), off(lo.rank ?? 1)) ? 'wrong' : 'mixed'
  }
  const last = lastNameOf(c.name)
  const surname = (t: { name: string }): string => (lastNameOf(hi.name) === lastNameOf(lo.name) ? t.name : lastNameOf(t.name))
  const base = sayRoom(L.SC_LATER_POOL, { k: 'split', drafted: went.overall !== undefined, did: c.sided === 'for' ? 'hi' : c.sided === 'against' ? 'lo' : 'third' }, `later|${c.id}`,
    { last, at, club: went.club ?? 'Somebody', hi: surname(hi), lo: surname(lo), hr: ord(hi.rank ?? 1), lr: ord(lo.rank ?? 1) }, used)
  const text = c.thirdRank !== undefined && c.travellerName ? `${base} ${lastNameOf(c.travellerName)} came back with ${ord(c.thirdRank)}.` : base
  const full = { ...c, each }
  return { verdict, each, stat: went.overall !== undefined ? `went ${at}` : 'went undrafted', text, lines: quotes(full, last, used) }
}

/** The traveller is back from a kid only one man had seen. */
export function settleLook(c: ScoutCall, now: { rank: number }, used: Set<string>): Settled {
  const chosen = c.sided === 'for' ? c.playerId : c.otherId!
  const name = c.sided === 'for' ? c.name : c.otherName!
  const was = c.was[chosen]?.rank ?? now.rank
  const v = lookVerdict(was, now.rank)
  // Only the men who spoke for the kid somebody went to see have an answer.
  const each = Object.fromEntries(c.takes.filter((t) => t.stance === c.sided).map((t) => [t.name, v] as [string, CallVerdict]))
  const last = lastNameOf(name)
  const text = sayRoom(L.SC_LATER_POOL, { k: 'look', moved: v === 'right' ? 'up' : v === 'wrong' ? 'down' : 'same' }, `later|${c.id}`,
    { last, who: lastNameOf(c.travellerName ?? 'He'), was: ord(was), Was: cap(ord(was)), now: ord(now.rank) }, used)
  const wrong = c.takes.find((t) => each[t.name] === 'wrong')
  const own = wrong ? sayRoom(L.SC_WRONG_POOL, {}, `${c.id}|w`, { last, to: firstNameOf(c.travellerName ?? wrong.name) }, used) : ''
  return {
    verdict: v, each, stat: `${ord(was)} on our board before, ${ord(now.rank)} after`, text,
    lines: wrong ? (own ? [{ speakerId: wrong.speakerId, name: wrong.name, title: wrong.title, stance: wrong.stance, text: own, ...(wrong.faceId ? { faceId: wrong.faceId } : {}) }] : []) : quotes({ ...c, each }, last, used),
  }
}

/** The week on a pro is over. `delta` is how far our own read moved; the words carry only the role. */
export function settlePro(c: ScoutCall, seen: Array<{ playerId: string; name: string; delta: number; role: string; who: string }>, used: Set<string>): Settled {
  const each: Record<string, CallVerdict> = {}
  const parts: string[] = []
  const stats: string[] = []
  let score = 0
  for (const s of seen) {
    const v: CallVerdict = s.delta >= 1.5 ? 'right' : s.delta <= -1.5 ? 'wrong' : 'mixed'
    score += v === 'right' ? 1 : v === 'wrong' ? -1 : 0
    const stance: Stance = s.playerId === c.playerId ? 'for' : 'against'
    for (const t of c.takes) if (t.stance === stance) each[t.name] = v
    const was = c.was[s.playerId]?.role ?? s.role
    const last = lastNameOf(s.name)
    parts.push(sayRoom(L.SC_LATER_POOL, { k: 'pro', role: was !== s.role ? 'changed' : v === 'right' ? 'more' : v === 'wrong' ? 'less' : 'same' }, `later|${c.id}|${s.playerId}`, { last, who: s.who, wasRole: was, nowRole: s.role, NowRole: cap(s.role) }, used))
    stats.push(was === s.role ? `${last} is ${s.role}` : `${last} is ${s.role}, not ${was}`)
  }
  const subject = seen[0]
  return {
    verdict: score > 0 ? 'right' : score < 0 ? 'wrong' : 'mixed', each, stat: stats.join('; '), text: parts.filter(Boolean).join(' '),
    lines: subject && seen.length === 1 ? quotes({ ...c, each }, lastNameOf(subject.name), used) : [],
  }
}

/* ────────────────────────── what the GM has learned ────────────────────────── */

export function scoutCallRecord(calls: readonly ScoutCall[], name: string): { right: number; wrong: number } {
  let right = 0
  let wrong = 0
  for (const c of calls) {
    const v = c.status === 'settled' ? c.each?.[name] : undefined
    if (v === 'right') right++
    else if (v === 'wrong') wrong++
  }
  return { right, wrong }
}

const LENS_WORD: Record<EyeLens, string> = { skating: 'skating', compete: 'compete', sense: 'hockey sense', size: 'size', skill: 'hands' }

/** How he leans, from what he has argued in front of the GM. Nothing until there is a pattern. */
export function scoutReads(calls: readonly ScoutCall[], name: string): string[] {
  const mine = calls.flatMap((c) => { const t = c.takes.find((x) => x.name === name); return t ? [{ c, t }] : [] })
  const out: string[] = []
  const tail = (rows: typeof mine): string => {
    const judged = rows.map((r) => r.c.each?.[name]).filter((v) => v === 'right' || v === 'wrong')
    const n = judged.filter((v) => v === 'right').length
    return judged.length === 0 ? '' : judged.length === 1 ? ` ${n ? 'Right' : 'Wrong'} the one time there was an answer.` : ` Right on ${n} of the ${judged.length} that had an answer.`
  }
  const split = mine.filter((x) => x.c.kind === 'split')
  if (split.length >= SCOUT_READ_MIN) {
    const up = split.filter((x) => x.t.stance === 'for')
    const rows = up.length * 2 >= split.length ? up : split.filter((x) => x.t.stance === 'against')
    if (rows.length / split.length >= SCOUT_READ_SHARE) out.push(`${rows === up ? 'Higher than the room on a kid' : 'Lower than the room on a kid'}: ${rows.length} times out of ${split.length}.${tail(rows)}`)
  }
  const talked = mine.filter((x) => x.t.lens)
  if (talked.length >= SCOUT_READ_MIN) {
    const by = new Map<EyeLens, typeof mine>()
    for (const x of talked) by.set(x.t.lens!, [...(by.get(x.t.lens!) ?? []), x])
    const top = [...by].sort((a, b) => b[1].length - a[1].length)[0]!
    if (top[1].length / talked.length >= 0.6) out.push(`Always comes back to ${LENS_WORD[top[0]]}: ${top[1].length} kids out of ${talked.length}.${tail(top[1])}`)
  }
  return out
}
