/**
 * A player's call as a conversation (docs/PHONE.md, "When a player calls"): he says his
 * piece, you may ask one thing, you answer, he reacts, done. It goes on only for a promise
 * (what, by when) or a man who wants out. A layer
 * over PlayerInteraction: what was said lives in `interaction.talk`, and the last answer
 * goes back through the option ids the career has always resolved, so morale, promises,
 * memories, the assistant GM and the autopilot are the same as before. Pure over the
 * interaction plus a narrow host.
 */
import type { ContentUse, ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { pickFresh, stableSeed } from '@engine/story/prose'
import type { PlayerInteraction, ResponseTone } from '@engine/league/interactions'
import { slotsOf } from './desk'
import { BACKED_OFF_POOL, DEAL_BEATS, DOUBT_POOL, GOOD_SAY, HELLO_POOL, JOKE_SAY, LESS_POOL, MATTER_POOL, OTHER_END_POOL, REACT_POOL, splitAct, TALK_ONLY_POOL, TURN_POOL, type CallAct, type CallShape, type CallVoice } from './callVoice'
import { ASK_POOL, BEAT_POOL, CLOSE_POOL, HOLD_POOL, LATER_POOL, NO_CALL_POOL, SAY, SAY_BACK, SAY_COACH, SAY_LATER, SCENE_FORM, TOLD_POOL } from './playerCallLines'
import { addDays, dayWords, type PhoneFacts, type PhoneLink, type PhoneOption } from './types'

/** Morale points the way you handle the second half of the call can move, at most. */
export const BEAT_MAX = 2
export const CALL_PREFIX = 'pi:'

export type CallManner = 'hot' | 'pro' | 'plain'
type Step = 'first' | 'terms' | 'push' | 'show' | 'stand' | 'settle' | 'when' | 'bye' | 'role' | 'agent' | 'owner' | 'job' | 'nojob' | 'why' | 'offer' | 'less' | 'over'

export interface CallLine { by: '' | 'me'; text: string; at: string; note?: true; call?: 'taken' | 'missed'; /** A scene in your office: told, not said. */ scene?: true; /** What you hear him do as he says it. */ act?: CallAct }

/** What was said so far. JSON-safe; lives on the interaction, in the save. */
export interface CallTalk {
  said: CallLine[]
  asked: string[]
  step: Step
  options: PhoneOption[]
  /** The answer under discussion (an option id of the interaction). */
  pick?: string
  /** The coach is going to see him. */
  coach?: true
  /** He would stay if he played: the request became one for ice time. */
  fix?: true
  /** "I'll call you back": he waits until this day. Once per talk. */
  back?: { on: string; day: number }
  letGo?: true
  /** Jobs he has said no to on this call. */
  refused?: string[]
  /** A prospect: the reason you gave him. */
  why?: string
  /** The seasons he would sign on for. */
  years?: number
  /** What kind of call this is; the next one is another kind. */
  shape?: CallShape
  /** You answered with a joke: did he laugh? */
  joke?: 'good' | 'bad'
  /** You offered less than he asked for (a DEAL_BEATS key). */
  less?: string
  /** Where it leads: the trade desk, his page. */
  link?: PhoneLink
  /** The day the coach has seen him, and tells you. */
  coachDay?: number
  /** The line is open (or was left open). */
  live?: true
}

/** The facts his answers may use. Everything here is read from the club today. */
export interface CallFacts extends PhoneFacts { manner: CallManner }
export interface CallRead {
  /** What the call is about (a key of SAY), 'scene' for one in your office, 'call' for an authored one on the phone. */
  topic: string
  f: CallFacts
  /** Which questions make sense today, with the state each answer is told in. A question with no true answer is left out. */
  asks: Partial<Record<'why' | 'want' | 'coach' | 'number' | 'mind' | 'room' | 'form' | 'plan' | 'sure' | 'bother' | 'rather' | 'mates' | 'else' | 'home', Record<string, string>>>
  voice: CallVoice
  /** His last game, if it was in the last days. */
  night: 'big' | 'won' | 'lost' | 'sat' | 'none'
  shape: CallShape
  /** Would he laugh at a joke today? */
  laughs: boolean
  /** Something true about him he may let slip. */
  turn?: 'friend' | 'letter' | 'long' | 'new'
  /** He already holds a promise of yours: one at a time. */
  promised?: true
  /** How many questions he stands for. */
  patience: number
  ambitious: boolean
  serious: boolean
  /** Why warm words will not do: he has heard them, or you broke one. */
  doubt?: 'heard' | 'broke'
  /** What a promise would be about, when there is one to make. */
  promise?: 'ice' | 'out' | 'deal' | 'stay'
  /** He is not in a hurry: the day he stops waiting, whatever his manner (an old player who wants a job). */
  waits?: string
  inSeason: boolean
  beforeDeadline: boolean
  /** An authored scene told over the phone (sceneCalls.ts): your words for its answers, and what each one is worth to him. */
  call?: { voice: 'player' | 'agent' | 'owner'; you: Record<string, string>; heft: Record<string, { morale: number; ice?: true }> }
  /** Scenes only: what your assistant would do, and how the man is doing. */
  agm?: string
  form?: Record<string, string | boolean>
}
export interface CallTerms { due?: number; dressed?: true; coach?: 'tomorrow' | 'week'; fix?: true; /** Five games next to a better man. */ beside?: true; /** One of the next three starts. */ net?: true; /** Seasons on a job. */ years?: number }
export interface CallHost {
  today: string
  day: number
  ledger: ContentUse[]
  read: () => CallRead
  /** How well this tone sits with him, in morale points (toneDelta). */
  taste: (tone: ResponseTone) => number
  /** You offer him this job: what he says to it, and for how long. `other` = he would hear of a different one. */
  job?: (optionId: string) => { yes: boolean; said?: string; note?: string; term?: string; years?: number; other?: true }
  /** The old answer path. `left` = the talk goes on with new words of his (a retiring man). */
  resolve: (optionId: string, terms: CallTerms, beat: number) => { ok: boolean; note?: string; went?: 'good' | 'bad' | 'out'; said?: string; left?: boolean }
}

const last = (t: CallTalk): string => t.said[t.said.length - 1]?.at ?? ''

/** A minute after the line above it, in the evening. */
function stamp(i: PlayerInteraction, t: CallTalk, today: string, gap: number): string {
  const prev = last(t)
  let min = 17 * 60 + (stableSeed(`${i.id}|${today}`) % 180)
  if (prev.slice(0, 10) === today) min = Number(prev.slice(11, 13)) * 60 + Number(prev.slice(14, 16)) + gap
  min = Math.min(min, 23 * 60 + 58)
  return `${today}T${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}
const unquote = (s: string): string => (/^["“][^"“”]*["”]$/.test(s.trim()) ? s.trim().slice(1, -1) : s)

export function talkOf(i: PlayerInteraction): CallTalk {
  i.talk ??= { said: [], asked: [], step: 'first', options: [] }
  return i.talk
}
export type CallClock = Pick<CallHost, 'today' | 'day' | 'ledger'>
export function line(i: PlayerInteraction, h: CallClock, pool: ContentVariant[], ctx: Record<string, string | boolean>, f: PhoneFacts, key: string): string {
  const slots = slotsOf(f)
  const v = pickFresh(pool, ctx, `${i.id}|${key}`, slots, { ledger: h.ledger, year: 0, day: h.day })
  return v ? renderTemplate(v.text, slots) : ''
}
export function put(i: PlayerInteraction, h: CallClock, by: '' | 'me', text: string, extra: Partial<CallLine> = {}): void {
  const t = talkOf(i)
  const x = by === '' && !extra.note ? splitAct(text) : { text }
  if (text || extra.call) t.said.push({ by, ...x, at: stamp(i, t, h.today, extra.note || extra.call ? 0 : 1), ...extra })
}
/** Stable, and says nothing about which one is better. */
export const mixed = (i: PlayerInteraction, o: PhoneOption[]): PhoneOption[] =>
  [...o].sort((a, b) => stableSeed(`${i.id}|${a.id}`) - stableSeed(`${i.id}|${b.id}`))

/** Your own words for one of the old answers. An answer nobody wrote speech for keeps its label. */
function sayOf(i: PlayerInteraction, r: CallRead, id: string): string {
  const slots = slotsOf(r.f)
  if (r.call) return r.call.you[id] ? renderTemplate(r.call.you[id]!, slots) : unquote(i.options.find((o) => o.id === id)?.label ?? id)
  const all = (r.topic === 'scene' ? undefined : GOOD_SAY[r.topic]?.[id] ?? SAY[r.topic]?.[id]) ?? []
  const can = all.filter((x) => [...x.matchAll(/\{([a-zA-Z]+)\}/g)].every((m) => slots[m[1]!] !== undefined))
  if (can.length > 0) {
    // A chair with a man in it: you say who makes room, so nobody loses a job by surprise.
    const out = /\((.+) makes way\)$/.exec(i.options.find((o) => o.id === id)?.label ?? '')?.[1]
    return renderTemplate(can[stableSeed(`${i.id}|${id}`) % can.length]!, slots) + (out ? ` ${out} makes room for you.` : '')
  }
  return i.options.find((o) => o.id === id)?.label ?? id
}
const toneOf = (i: PlayerInteraction, id: string): ResponseTone => i.options.find((o) => o.id === id)?.tone ?? 'supportive'

function firstOptions(i: PlayerInteraction, h: CallHost, r: CallRead): PhoneOption[] {
  const t = talkOf(i)
  const ask = (id: string, text: string): PhoneOption => ({ id: `ask:${id}`, text, tone: 'straight', ask: true })
  const asks: PhoneOption[] = []
  if (r.topic === 'scene') {
    if (r.agm && !t.asked.includes('agm')) asks.push(ask('agm', 'Ask your assistant what he would do'))
    if (r.form && !t.asked.includes('how')) asks.push(ask('how', 'Ask your assistant how he is doing'))
  } else if (t.asked.length < (t.shape === undefined || t.shape === 'ask' ? r.patience : 0)) {
    for (const k of Object.keys(r.asks)) if (!t.asked.includes(k)) asks.push(ask(k, line(i, h, ASK_POOL[k]!, {}, r.f, `ask|${k}`)))
  }
  const spare = i.options.some((o) => o.tone !== 'promise')
  const say: PhoneOption[] = i.options.filter((o) => !t.refused?.includes(o.id) && !(r.promised && spare && o.id === 'promise' && !r.call)).map((o) => ({ id: `say:${o.id}`, text: sayOf(i, r, o.id), tone: 'straight' }))
  const more: PhoneOption[] = []
  const jokes = r.call || r.topic === 'scene' || !i.options.some((o) => o.id === 'supportive') ? undefined : JOKE_SAY[r.topic]
  if (jokes) more.push({ id: 'say:joke', text: jokes[stableSeed(`${i.id}|joke`) % jokes.length]!, tone: 'straight' })
  if (!r.call && t.asked.includes('coach') && i.options.some((o) => o.id === 'supportive')) more.push({ id: 'do:coach', text: line(i, h, SAY_COACH, {}, r.f, 'coach'), tone: 'straight' })
  if (!r.call && t.asked.includes('number') && i.options.some((o) => o.id === 'firm')) more.push({ id: 'do:price', text: sayOf(i, r, 'price'), tone: 'straight' })
  if (!r.call && t.asked.includes('mind') && r.asks.mind?.state === 'ice' && !r.promised && i.options.some((o) => o.id === 'promise')) more.push({ id: 'do:fix', text: sayOf(i, r, 'fix'), tone: 'straight' })
  const later: PhoneOption[] = t.back || r.topic === 'retiring' || r.topic === 'oldAsk' ? [] : [{ id: 'later', text: r.topic === 'scene' ? 'Take a few days to think about it' : line(i, h, SAY_LATER, {}, r.f, 'later'), tone: 'straight' }]
  return [...asks, ...mixed(i, [...say, ...more]), ...later]
}

/** Can he be reached: the call is waiting to be taken, or the line is open. */
export function callState(i: PlayerInteraction): 'ring' | 'mine' {
  return i.talk?.live ? 'mine' : 'ring'
}

/** Hello, with last night in it, and what he rang about, in his own way of talking. */
function opening(i: PlayerInteraction, h: CallHost, r: CallRead): void {
  const own = unquote(i.spoken ?? i.message)
  const good = GOOD_SAY[r.topic] !== undefined
  if (r.call || i.byGm || ['retiring', 'roleChange', 'oldHand', 'oldAsk', 'prospect'].includes(r.topic)) { put(i, h, '', own); return }
  const t = talkOf(i)
  t.shape = r.shape
  if (!good) put(i, h, '', line(i, h, HELLO_POOL, { night: r.night, voice: r.voice }, r.f, 'hello'))
  // A request born of a broken promise already says so, in the words you gave him.
  const matter = r.topic === 'tradeRequest' && r.doubt === 'broke' ? '' : line(i, h, MATTER_POOL, { topic: r.topic, voice: r.voice }, r.f, 'matter')
  put(i, h, '', matter || own)
  if (t.shape === 'talk' && !good) put(i, h, '', line(i, h, TALK_ONLY_POOL, { voice: r.voice }, r.f, 'only'))
}

/** Pick up, ring him back, or have the man at the door come in. */
export function takeCall(i: PlayerInteraction, h: CallHost): void {
  const t = talkOf(i)
  if (i.status !== 'open' || t.live) return
  const again = t.back !== undefined
  t.live = true
  const r = h.read()
  if (r.topic !== 'scene') put(i, h, '', '', { call: 'taken' })
  if (again) { if (r.topic !== 'scene') put(i, h, 'me', line(i, h, SAY_BACK, {}, r.f, 'back')) }
  else if (r.topic === 'scene') put(i, h, '', i.message, { scene: true })
  else opening(i, h, r)
  t.options = firstOptions(i, h, r)
}

/** You let it ring. It costs nothing: he waits the days he always waited. */
export function letCallGo(i: PlayerInteraction, h: CallHost): void {
  const t = talkOf(i)
  if (i.status !== 'open' || t.letGo || t.live) return
  t.letGo = true
  if (h.read().topic !== 'scene') put(i, h, '', '', { call: 'missed' })
}

/** He was promised a call that never came (or never got an answer): his last word on it. */
export function callLapsed(i: PlayerInteraction, h: Pick<CallHost, 'today' | 'day' | 'ledger'>): void {
  const t = i.talk
  if (!t) return
  delete t.live
  t.options = []
  if (t.back && i.chosenOptionId === 'ignored') put(i, h as CallHost, '', line(i, h as CallHost, NO_CALL_POOL, {}, { day: dayWords(t.back.on) }, 'nocall'))
  if (i.outcome && !i.scene) put(i, h as CallHost, '', i.outcome, { note: true })
  t.step = 'over'
}

/** The beats that name a day. */
const DEALS: Record<string, string> = { t21: 'more', t35: 'later', beside: 'beside', net: 'net', dressed: 'dressed', real: 'up', thats: 'thats' }

const opts = (i: PlayerInteraction, h: CallHost, r: CallRead, ctx: Record<string, string>, ids: string[]): PhoneOption[] =>
  mixed(i, ids.map((id) => ({ id: `b:${id}`, text: line(i, h, (r.f.d35 ? DEAL_BEATS[DEALS[id] ?? ''] : undefined) ?? BEAT_POOL[id]!, ctx, r.f, `b|${id}`), tone: 'straight' as const })).filter((o) => o.text))

/** His second beat, and what you can say to it. */
function hold(i: PlayerInteraction, h: CallHost, r: CallRead, step: Step, ctx: Record<string, string>, ids: string[]): void {
  const t = talkOf(i)
  t.step = step
  const f = r.f
  let said = line(i, h, HOLD_POOL, { step, manner: f.manner, ...ctx }, f, `hold|${step}`)
  if (!said && step === 'push') said = line(i, h, HOLD_POOL, { step, manner: f.manner, why: 'vague' }, f, 'hold|vague')
  put(i, h, '', said)
  t.options = opts(i, h, r, { state: f.goalie ? 'goalie' : String(f.formState ?? 'ok') }, ids)
}

function toTerms(i: PlayerInteraction, h: CallHost, r: CallRead): void {
  const t = talkOf(i)
  const about = t.fix ? 'ice' : r.promise
  if (about === 'ice') {
    if (!r.inSeason) return hold(i, h, r, 'terms', { about }, ['start', 'vague'])
    const plain = !t.fix && i.kind === 'iceTime'
    const small = !plain ? [] : r.f.dNet ? ['net'] : r.topic === 'scratched' || r.asks.why?.state === 'sat' ? ['dressed'] : r.f.partner ? ['beside'] : []
    return hold(i, h, r, 'terms', { about }, ['t21', ...(small.length > 0 ? small : ['t35']), 'vague'])
  }
  if (about === 'out') return hold(i, h, r, 'terms', { about }, [r.inSeason && r.beforeDeadline ? 'deadline' : 'spring', 'fair'])
  if (about === 'deal') return hold(i, h, r, 'terms', { about }, ['season', 'wait'])
  if (about === 'stay') return hold(i, h, r, 'terms', { about }, ['word', 'asof'])
  return hold(i, h, r, 'settle', {}, ['keep', 'more'])
}

/** How he takes it: his nature, what you told him before, and what your answer did. Now and then he lets something slip. */
function reaction(i: PlayerInteraction, h: CallHost, r: CallRead, x: { tone: ResponseTone; went: 'good' | 'bad'; out: boolean }): string {
  const t = talkOf(i)
  const { tone, went } = x
  if (r.call && r.call.voice !== 'player') return line(i, h, OTHER_END_POOL, { who: r.call.voice, yes: went === 'good' ? 'yes' : 'no' }, r.f, 'close')
  if (x.out) return line(i, h, CLOSE_POOL, { went: 'out' }, r.f, 'close')
  if (tone === 'promise' || r.topic === 'retiring') return line(i, h, CLOSE_POOL, { tone, went }, r.f, 'close')
  // (a man who rang about the broken promise has quoted it once already)
  const measured = tone === 'supportive' && !t.joke && r.doubt && r.topic !== 'brokenPromise' && GOOD_SAY[r.topic] === undefined && (went === 'bad' || r.doubt === 'broke' || stableSeed(`${i.id}|doubt`) % 2 === 0)
  const said = (measured ? line(i, h, DOUBT_POOL, { doubt: r.doubt!, voice: r.voice }, r.f, 'close') : '')
    // (when you rang him, he has no call of his own to be sorry about)
    || line(i, h, i.byGm ? REACT_POOL.filter((v) => !/\bcall/i.test(v.text)) : REACT_POOL, { tone: t.joke ? 'joke' : tone, went: t.joke ?? went, voice: r.voice }, r.f, 'close')
  if (went === 'good' && t.joke !== 'bad' && !measured && !r.call && r.turn && t.shape !== 'answer' && r.topic !== 'brokenPromise' && stableSeed(`${i.id}|turn`) % 2 === 0) {
    put(i, h, '', said)
    return line(i, h, TURN_POOL, { turn: r.turn }, r.f, 'turn')
  }
  return said
}

/** Hand the answer to the career and hang up on his last words. */
function finish(i: PlayerInteraction, h: CallHost, optionId: string, terms: CallTerms, beatTone?: ResponseTone, extra = 0, bye?: string, note?: string): void {
  const t = talkOf(i)
  const beat = beatTone ? Math.max(-BEAT_MAX, Math.min(BEAT_MAX, Math.round(h.taste(beatTone) / 6) + extra)) : Math.max(-BEAT_MAX, Math.min(BEAT_MAX, extra))
  const r = h.read()
  const f = r.f
  const out = h.resolve(optionId, terms, beat)
  // (no money for him: that job is not offered again on this call)
  if (!out.ok && optionId.startsWith('job:')) (t.refused ??= []).push(optionId)
  if (!out.ok) { put(i, h, '', out.note ?? '', { note: true }); t.step = 'first'; t.options = firstOptions(i, h, h.read()); return }
  if (note && out.note) out.note = i.outcome = note
  if (out.said) put(i, h, '', unquote(out.said))
  if (out.left) { t.step = 'first'; t.options = firstOptions(i, h, h.read()); return }
  const heft = r.call?.heft[optionId]?.morale ?? 0
  const old = r.topic === 'oldHand' || r.topic === 'oldAsk'
  const tone = r.call ? (heft >= 4 ? 'supportive' : heft <= -10 ? 'dismissive' : 'firm') : toneOf(i, optionId)
  const went = r.call ? (heft >= 0 ? 'good' : 'bad') : out.went === 'bad' ? 'bad' : 'good'
  if (old) put(i, h, '', line(i, h, CLOSE_POOL, { went: optionId.startsWith('job:') ? 'hired' : optionId === 'no' ? 'refused' : r.topic === 'oldAsk' ? 'hello' : 'nojob' }, f, 'close'))
  else if (r.topic !== 'scene' && !out.said && optionId !== 'agm') put(i, h, '', bye ?? reaction(i, h, r, { tone, went, out: out.went === 'out' }))
  if (out.note) put(i, h, '', out.note, { note: true })
  t.step = 'over'
  t.options = []
  delete t.live
}

const smallTerms = (id: string): CallTerms => (id === 'beside' ? { due: 35, beside: true } : id === 'net' ? { net: true } : { due: 35, dressed: true })
const lessLine = (i: PlayerInteraction, h: CallHost, r: CallRead, less: 'push' | 'take' | 'refuse'): string => line(i, h, LESS_POOL, { less, voice: r.voice }, r.f, `less|${less}`)

/** What a promise falls back to when you will not put terms on it. */
const softer = (i: PlayerInteraction, ...want: string[]): string => want.find((id) => i.options.some((o) => o.id === id)) ?? i.options[0]!.id

export function answerCall(i: PlayerInteraction, h: CallHost, optionId: string): boolean {
  const t = i.talk
  const shown = t?.options.find((o) => o.id === optionId)
  if (!t || !t.live || i.status !== 'open' || !shown) return false
  const r = h.read()
  const [kind, ...rest] = optionId.split(':')
  const id = rest.join(':')

  if (kind === 'ask') {
    t.asked.push(id)
    if (id === 'agm') put(i, h, '', r.agm ?? '', { note: true })
    else if (id === 'how') put(i, h, '', line(i, h, SCENE_FORM, { has: !!r.form?.has }, (r.form ?? {}) as PhoneFacts, 'form'), { note: true })
    else {
      put(i, h, 'me', shown.text)
      put(i, h, '', line(i, h, TOLD_POOL, { ask: id, ...(r.asks[id as 'why'] ?? {}) }, r.f, `told|${id}`))
    }
    t.options = firstOptions(i, h, r)
    return true
  }
  if (kind === 'later') {
    const days = r.f.manner === 'hot' ? 2 : r.f.manner === 'pro' ? 6 : 4
    const on = r.waits ?? addDays(h.today, days)
    put(i, h, 'me', shown.text, r.topic === 'scene' ? { note: true } : {})
    t.back = { on, day: h.day + days }
    if (r.topic !== 'scene') put(i, h, '', line(i, h, LATER_POOL, { manner: r.waits ? 'old' : r.f.manner }, { day: dayWords(on), days: ['', '', 'Two days', '', 'Four days', '', 'Six days'][days]! }, 'waits'))
    t.options = []
    delete t.live
    return true
  }

  // An answer in the office that is an act and not a sentence reads as what you did.
  if (r.topic === 'scene' && !/^["“]/.test(shown.text)) put(i, h, 'me', shown.text, { note: true })
  else put(i, h, 'me', unquote(shown.text))
  if (kind === 'say' || kind === 'do') {
    if (r.topic === 'scene') { finish(i, h, id, {}); return true }
    if (r.call) {
      t.pick = id
      if (r.call.heft[id]?.ice) hold(i, h, r, 'terms', { about: 'ice' }, r.inSeason ? ['t21', 't35'] : ['start'])
      else finish(i, h, id, {})
      return true
    }
    if (id === 'joke') {
      t.joke = r.laughs ? 'good' : 'bad'
      finish(i, h, r.laughs ? 'supportive' : softer(i, 'firm', 'supportive'), {}, undefined, r.laughs ? 1 : -1)
      return true
    }
    if (r.topic === 'oldHand' || r.topic === 'oldAsk') {
      t.pick = id
      if (!id.startsWith('job:')) {
        if (r.topic === 'oldAsk') { finish(i, h, id, {}); return true }
        hold(i, h, r, 'nojob', {}, ['nothing', 'ring'])
        return true
      }
      const a = h.job?.(id) ?? { yes: true }
      if (a.note) { delete t.pick; put(i, h, '', a.note, { note: true }); (t.refused ??= []).push(id); t.options = firstOptions(i, h, r); return true }
      if (a.said) put(i, h, '', a.said)
      if (!a.yes) {
        delete t.pick
        ;(t.refused ??= []).push(id)
        if (a.other && i.options.some((o) => o.id.startsWith('job:') && !t.refused!.includes(o.id))) { t.options = firstOptions(i, h, r); return true }
        finish(i, h, 'no', {})
        return true
      }
      if (a.years !== undefined) t.years = a.years
      hold(i, h, { ...r, f: { ...r.f, ...(a.term ? { term: a.term } : {}) } }, 'job', {}, ['one', 'full'])
      return true
    }
    if (r.topic === 'retiring') {
      if (id !== 'thank') { finish(i, h, id, {}); return true }
      t.pick = id
      hold(i, h, r, 'bye', {}, ['stories', 'door'])
      return true
    }
    if (r.topic === 'roleChange') {
      t.pick = id
      if (id === 'backOff') finish(i, h, id, {})
      else hold(i, h, r, 'role', {}, ['spell', 'stays'])
      return true
    }
    if (kind === 'do' && id === 'coach') { t.pick = 'supportive'; t.coach = true; finish(i, h, 'supportive', { coach: 'tomorrow' }, undefined, 1); return true }
    if (kind === 'do' && id === 'price') { finish(i, h, 'firm', {}); return true }
    if (kind === 'do' && id === 'fix') { t.pick = 'promise'; t.fix = true; toTerms(i, h, r); return true }
    t.pick = id
    // An ordinary call ends on how he takes it. Only a promise and a man who wants out are talked through.
    if (id === 'letter' || (toneOf(i, id) !== 'promise' && r.topic !== 'tradeRequest')) { finish(i, h, id, {}); return true }
    switch (toneOf(i, id)) {
      case 'promise':
        toTerms(i, h, r)
        return true
      case 'supportive':
        if (r.doubt || r.ambitious || r.serious || r.f.manner === 'hot') {
          const can = !r.promised && i.options.some((o) => o.id === 'promise')
          hold(i, h, r, 'push', { why: r.doubt ?? 'vague' }, [...(can ? ['make'] : []), 'mean', ...(can ? [] : ['open'])])
        } else hold(i, h, r, 'settle', {}, ['keep', 'more'])
        return true
      case 'firm':
        hold(i, h, r, 'show', { about: 'other' }, ['final', 'open'])
        return true
      case 'dismissive':
        hold(i, h, r, 'stand', {}, ['stand', 'soften'])
        return true
    }
  }

  const pick = t.pick ?? i.options[0]!.id
  switch (id) {
    case 'one': finish(i, h, pick, { years: 1 }); return true
    case 'full': finish(i, h, pick, { years: t.years ?? 2 }); return true
    case 't21': finish(i, h, pick, { due: 21, ...(t.fix ? { fix: true } : {}) }, 'promise'); return true
    case 't35': finish(i, h, pick, { due: 35, ...(t.fix ? { fix: true } : {}) }); return true
    case 'start': finish(i, h, pick, t.fix ? { fix: true } : {}); return true
    case 'dressed': case 'beside': case 'net': {
      const terms = smallTerms(id)
      // Less than he asked for: an ambitious man asks once more.
      if (id === 'net' || (id === 'dressed' && r.f.missed) || !r.ambitious) { finish(i, h, pick, terms, undefined, 0, lessLine(i, h, r, 'take')); return true }
      t.less = id
      put(i, h, '', lessLine(i, h, r, 'push'))
      t.step = 'less'
      t.options = opts(i, h, r, {}, ['real', 'thats'])
      return true
    }
    case 'real': finish(i, h, pick, { due: 35 }); return true
    case 'thats':
      if (r.voice === 'hot' || (r.voice === 'vet' && r.serious)) finish(i, h, softer(i, 'firm', 'supportive'), {}, undefined, -1, lessLine(i, h, r, 'refuse'))
      else finish(i, h, pick, smallTerms(t.less ?? 'dressed'), undefined, 0, lessLine(i, h, r, 'take'))
      return true
    case 'vague': case 'wait': {
      finish(i, h, id === 'wait' ? softer(i, 'firm', 'supportive') : softer(i, 'supportive', 'firm'), {}, undefined, -1, line(i, h, BACKED_OFF_POOL, { voice: r.voice }, r.f, 'off'), 'You took it back before it was a promise. Nothing went in the book.')
      return true
    }
    case 'asof': case 'fair': finish(i, h, softer(i, 'supportive', 'firm'), {}, undefined, -1); return true
    case 'make': t.pick = 'promise'; toTerms(i, h, r); return true
    case 'mean': finish(i, h, pick, {}, undefined, -1); return true
    case 'open': finish(i, h, pick, {}, 'supportive'); return true
    case 'work': finish(i, h, pick, {}, 'firm'); return true
    case 'up': finish(i, h, pick, {}, undefined, -1); return true
    case 'soften': finish(i, h, softer(i, 'firm', 'supportive'), {}, undefined, -2); return true
    // (an old save may hold the beats of a longer call)
    case 'keep': finish(i, h, pick, {}, 'supportive'); return true
    case 'more': finish(i, h, pick, {}, 'firm'); return true
    case 'tomorrow': finish(i, h, pick, { coach: 'tomorrow' }, undefined, 1); return true
    case 'week': finish(i, h, pick, { coach: 'week' }); return true
    default: finish(i, h, pick, {}); return true
  }
}
