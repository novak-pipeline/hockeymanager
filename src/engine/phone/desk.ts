/**
 * The phone's desk (docs/PHONE.md): opens a talk, takes your answer, brings his reply
 * when it is due, closes what nobody answered. Pure over PhoneState plus a narrow host;
 * the career owns every effect. A talk you never look at costs nothing: only a call you
 * press away, or an answer you send, changes a value.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { pickFresh, stableSeed } from '@engine/story/prose'
import { handOf, typed, type HandKind } from './hands'
import { FEEL_AGMLINE, LATE_ME } from './lines'
import { storyOf, type StoryOption, type StoryStep } from './stories'
import { addDays, dayGap, dayWords, type PhoneEffect, type PhoneFacts, type PhoneMsg, type PhoneState, type PhoneTalk, type PhoneThreadState } from './types'

export interface PhoneHost {
  today: string
  year: number
  day: number
  /** How the man at the other end types; undefined = as written. */
  hand: (threadId: string) => HandKind | undefined
  /** Does it. May hand back facts the reply needs (an offer that came) and what was done, in words. */
  apply: (e: PhoneEffect, f: PhoneFacts) => { facts?: PhoneFacts; note?: string } | void
}

const MAX_MSGS = 80
const MAX_TALKS = 60

export function threadOf(st: PhoneState, id: string): PhoneThreadState {
  let t = st.threads.find((x) => x.id === id)
  if (!t) { t = { id, msgs: [], read: 0 }; st.threads.push(t) }
  return t
}
export function openTalkIn(st: PhoneState, threadId: string): PhoneTalk | undefined {
  return st.talks.find((t) => t.threadId === threadId && t.state !== 'done')
}

/** The next free minute in a thread today: evenings, and never before the line above it. */
function stamp(t: PhoneThreadState, today: string, gapMin: number): string {
  const last = t.msgs[t.msgs.length - 1]
  const h = stableSeed(`${t.id}|${today}|${t.msgs.length}`)
  let min = 17 * 60 + (h % 200)
  if (last && last.at.slice(0, 10) === today) min = Number(last.at.slice(11, 13)) * 60 + Number(last.at.slice(14, 16)) + Math.max(1, gapMin)
  min = Math.min(min, 23 * 60 + 58)
  return `${today}T${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

function push(st: PhoneState, threadId: string, by: string, text: string, today: string, gap: number, extra: Partial<PhoneMsg> = {}): void {
  const t = threadOf(st, threadId)
  t.msgs.push({ n: st.counter++, by, text, at: stamp(t, today, gap), ...extra })
  if (t.msgs.length > MAX_MSGS) t.msgs.splice(0, t.msgs.length - MAX_MSGS)
  if (by === 'me') t.read = st.counter - 1
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
/** Every fact as a slot, and its capital twin for the start of a sentence. */
export function slotsOf(f: PhoneFacts): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, val] of Object.entries(f)) {
    if (typeof val === 'boolean' || val === '') continue
    out[k] = String(val)
    const K = cap(k)
    if (!(K in f)) out[K] = cap(String(val))
  }
  return out
}
/** The ledger runs over all years (year 0): a man should not say in March what he said last June. It alone takes turns
 *  in a fixed order, so a GM who makes his calls in the same order would hear the same line from the same man every time:
 *  what was used in this thread lately is out first. */
function say(st: PhoneState, host: PhoneHost, pool: ContentVariant[], f: PhoneFacts, key: string, threadId: string): string {
  const slots = slotsOf(f)
  const thread = threadOf(st, threadId)
  const used = thread.used ?? []
  const ledger = { ledger: st.ledger, year: 0, day: host.day }
  // All of them used here: the one he said longest ago comes back first. The ledger is shared by every thread, so its own
  // turn-taking can hand one scout the same line each time.
  let got: ContentVariant | null = null
  for (let from = 0; !got && from <= used.length; from++) got = pickFresh(pool.filter((x) => !used.includes(x.id, from)), f, key, slots, ledger)
  if (got) thread.used = [...used, got.id].slice(-48)
  if (st.ledger.length > 500) st.ledger.splice(0, st.ledger.length - 400)
  if (!got) return ''
  const text = renderTemplate(got.text, slots)
  // "{years}, {ask} per": a slot at the front still starts a sentence.
  return got.text.startsWith('{') ? cap(text) : text
}
const properNames = (f: PhoneFacts): Set<string> => {
  const out = new Set<string>()
  for (const val of Object.values(f)) if (typeof val === 'string') for (const w of val.split(/[^\p{L}'’.-]+/u)) if (/^\p{Lu}/u.test(w)) out.add(w)
  return out
}

function speak(st: PhoneState, host: PhoneHost, talk: PhoneTalk, pool: ContentVariant[], byKey: string | undefined, key: string, gap: number): void {
  const text = say(st, host, pool, talk.f, `${talk.id}|${key}`, talk.threadId)
  if (!text) return
  const by = byKey ? String(talk.f[byKey] ?? '') : ''
  const kind = talk.medium === 'call' ? undefined : host.hand(byKey ? `${byKey}` : talk.threadId)
  const msgs = kind ? typed(text, handOf(kind, by || talk.threadId), properNames(talk.f)) : [text]
  msgs.forEach((m, i) => push(st, talk.threadId, by, m, host.today, i === 0 ? gap : 1))
}

function optionsFor(st: PhoneState, host: PhoneHost, talk: PhoneTalk, step: StoryStep): void {
  talk.options = step.options
    .filter((o) => !o.when || o.when(talk.f))
    .map((o) => ({ id: o.id, tone: o.tone, text: say(st, host, o.say, talk.f, `${talk.id}|${talk.step}|${o.id}`, talk.threadId) }))
    .filter((o) => o.text)
}

function enter(st: PhoneState, host: PhoneHost, talk: PhoneTalk, stepId: string, gap: number): void {
  const step = storyOf(talk.story)?.steps[stepId]
  if (!step) { talk.state = 'done'; talk.options = []; return }
  talk.step = stepId
  step.say?.forEach((s, i) => speak(st, host, talk, typeof s.pool === 'function' ? s.pool(talk.f) : s.pool, s.by, `${stepId}|${i}`, i === 0 ? gap : 3 + i))
  optionsFor(st, host, talk, step)
  talk.state = talk.options.length > 0 ? 'mine' : 'done'
}

function newTalk(st: PhoneState, host: PhoneHost, story: string, threadId: string, f: PhoneFacts, key?: string): PhoneTalk | null {
  const def = storyOf(story)
  if (!def || openTalkIn(st, threadId)) return null
  const lapseOn = addDays(host.today, def.lapse)
  const talk: PhoneTalk = {
    id: `ph${st.counter++}`, story, threadId, medium: def.medium, state: 'mine', openedOn: host.today, lapseOn,
    f: { ...f, until: dayWords(lapseOn) }, step: 'start', options: [], ...(key ? { key } : {}),
  }
  st.talks.push(talk)
  if (st.talks.length > MAX_TALKS) {
    const old = st.talks.findIndex((t) => t.state === 'done')
    if (old >= 0) st.talks.splice(old, 1)
  }
  if (key) { st.done.push(key); if (st.done.length > 400) st.done.splice(0, st.done.length - 300) }
  st.lastOf[story] = host.today
  st.lastOf[`${story}|${threadId}`] = host.today
  return talk
}

/** Somebody gets in touch. A call rings; a text is simply there. */
export function receive(st: PhoneState, host: PhoneHost, story: string, threadId: string, f: PhoneFacts, key?: string): PhoneTalk | null {
  const talk = newTalk(st, host, story, threadId, f, key)
  if (!talk) return null
  if (talk.medium === 'call') talk.state = 'ring'
  else enter(st, host, talk, 'start', 0)
  return talk
}

/** The assistant GM took the call for you and says so. */
export function agmTook(st: PhoneState, host: PhoneHost, f: PhoneFacts, key: string): void {
  const text = say(st, host, FEEL_AGMLINE, f, key, 'agm')
  if (text) push(st, 'agm', '', text, host.today, 0)
  st.done.push(key)
}

/** You text first. */
export function begin(st: PhoneState, host: PhoneHost, story: string, threadId: string, f: PhoneFacts): PhoneTalk | null {
  const mine = storyOf(story)?.mine
  if (!mine) return null
  const talk = newTalk(st, host, story, threadId, f)
  if (!talk) return null
  talk.byMe = true
  if (talk.medium === 'call') push(st, threadId, '', '', host.today, 2, { call: 'taken' })
  push(st, threadId, 'me', say(st, host, mine.say, talk.f, `${talk.id}|me`, threadId), host.today, 2)
  runFx(host, talk, mine.fx?.(talk.f) ?? [])
  if (mine.wait > 0) { talk.state = 'theirs'; talk.options = []; talk.pending = { on: addDays(host.today, mine.wait), option: '@start' } }
  else enter(st, host, talk, 'start', 4 + (stableSeed(talk.id) % 26))
  return talk
}

function runFx(host: PhoneHost, talk: PhoneTalk, fx: PhoneEffect[]): string[] {
  const notes: string[] = []
  for (const e of fx) {
    const r = host.apply(e, talk.f)
    if (r && r.facts) Object.assign(talk.f, r.facts)
    if (r && r.note) notes.push(r.note)
  }
  return notes
}

export function answer(st: PhoneState, host: PhoneHost, talkId: string, optionId: string): PhoneTalk | null {
  const talk = st.talks.find((t) => t.id === talkId)
  const shown = talk?.options.find((o) => o.id === optionId)
  const step = talk ? storyOf(talk.story)?.steps[talk.step] : undefined
  const opt = step?.options.find((o) => o.id === optionId)
  if (!talk || talk.state !== 'mine' || !shown || !opt) return null
  push(st, talk.threadId, 'me', shown.text, host.today, talk.medium === 'call' ? 1 : 6)
  if (opt.keep) {
    st.memory.push({ threadId: talk.threadId, story: talk.story, key: opt.id, said: shown.text, on: host.today, year: host.year })
    if (st.memory.length > 80) st.memory.shift()
  }
  const notes = runFx(host, talk, opt.fx?.(talk.f) ?? [])
  const own = opt.note?.(talk.f)
  if (own) notes.push(own)
  if (opt.wait && talk.medium === 'text') {
    talk.state = 'theirs'; talk.options = []
    talk.pending = { on: addDays(host.today, opt.wait), option: opt.id }
  } else reply(st, host, talk, opt)
  for (const n of notes) push(st, talk.threadId, '', n, host.today, 1, { note: true })
  return talk
}

function reply(st: PhoneState, host: PhoneHost, talk: PhoneTalk, opt: StoryOption): void {
  const gap = talk.medium === 'call' ? 1 : 2 + (stableSeed(`${talk.id}|${opt.id}`) % 17)
  speak(st, host, talk, typeof opt.reply === 'function' ? opt.reply(talk.f) : opt.reply, opt.by, `re|${opt.id}`, gap)
  const link = opt.link?.(talk.f)
  if (link) talk.link = link
  talk.f.asked = true
  if (opt.next) enter(st, host, talk, opt.next, 1)
  else { talk.state = 'done'; talk.options = [] }
}

/** You pick up, or you call him back. */
export function pickUp(st: PhoneState, host: PhoneHost, talkId: string): PhoneTalk | null {
  const talk = st.talks.find((t) => t.id === talkId && t.state === 'ring')
  if (!talk) return null
  push(st, talk.threadId, '', '', host.today, 2, { call: 'taken' })
  if (talk.f.letGo) push(st, talk.threadId, 'me', say(st, host, LATE_ME, talk.f, `${talk.id}|late`, talk.threadId), host.today, 1)
  enter(st, host, talk, 'start', 1)
  return talk
}

/** You let it ring out. He writes, and he waits a few days for your call. */
export function letGo(st: PhoneState, host: PhoneHost, talkId: string): PhoneTalk | null {
  const talk = st.talks.find((t) => t.id === talkId && t.state === 'ring' && !t.f.letGo)
  if (!talk) return null
  talk.f.letGo = true
  push(st, talk.threadId, '', '', host.today, 0, { call: 'missed' })
  const def = storyOf(talk.story)
  if (def?.letGo) push(st, talk.threadId, '', say(st, host, def.letGo.say, talk.f, `${talk.id}|letgo`, talk.threadId), host.today, 3)
  return talk
}

/** The reason for a talk is gone: it ends here, with a last word when he has one, and it costs nobody anything. */
export function closeTalk(st: PhoneState, host: PhoneHost, talk: PhoneTalk, last?: { pool: ContentVariant[]; by?: string; f?: PhoneFacts }): void {
  if (talk.state === 'ring' && !talk.f.letGo) push(st, talk.threadId, '', '', host.today, 0, { call: 'missed' })
  if (last) {
    if (last.f) Object.assign(talk.f, last.f)
    // After a call that never came about, the last word is a text.
    if (talk.medium === 'call') push(st, talk.threadId, '', say(st, host, last.pool, talk.f, `${talk.id}|over`, talk.threadId), host.today, 2)
    else speak(st, host, talk, last.pool, last.by, 'over', 0)
  }
  talk.state = 'done'
  talk.options = []
  delete talk.pending
}

/** Something he tells you that asks for nothing. */
export function tell(st: PhoneState, host: PhoneHost, pool: ContentVariant[], f: PhoneFacts, key: string, threadId: string): void {
  push(st, threadId, '', say(st, host, pool, f, key, threadId), host.today, 2)
}

/** What you say outside a story (a rule for the coach). */
export function sayMine(st: PhoneState, host: PhoneHost, threadId: string, text: string): void {
  push(st, threadId, 'me', text, host.today, 4)
}
/** The same small print a story leaves. */
export function noteIn(st: PhoneState, host: PhoneHost, threadId: string, text: string): void {
  push(st, threadId, '', text, host.today, 1, { note: true })
}

/** Every new day: answers that are due arrive, and what was left alone closes. */
export function settle(st: PhoneState, host: PhoneHost): void {
  for (const talk of st.talks) {
    if (talk.state === 'theirs' && talk.pending && dayGap(talk.pending.on, host.today) >= 0) {
      const { option } = talk.pending
      delete talk.pending
      if (option === '@start') enter(st, host, talk, 'start', 0)
      else {
        const opt = storyOf(talk.story)?.steps[talk.step]?.options.find((o) => o.id === option)
        if (opt) reply(st, host, talk, opt)
        else talk.state = 'done'
      }
      // The clock starts when it is your turn, not when you asked.
      talk.lapseOn = addDays(host.today, storyOf(talk.story)?.lapse ?? 5)
    } else if ((talk.state === 'mine' || talk.state === 'ring') && dayGap(talk.lapseOn, host.today) > 0) {
      const def = storyOf(talk.story)
      // Only a call the GM pressed away himself and never returned has a price.
      if (talk.state === 'ring' && talk.f.letGo && def?.letGo) {
        push(st, talk.threadId, '', say(st, host, def.letGo.gone, talk.f, `${talk.id}|gone`, talk.threadId), host.today, 0)
        runFx(host, talk, def.letGo.fx?.(talk.f) ?? [])
      } else if (talk.state === 'ring') push(st, talk.threadId, '', '', host.today, 0, { call: 'missed' })
      talk.state = 'done'
      talk.options = []
    }
  }
}

export function markRead(st: PhoneState, threadId: string): void {
  const t = st.threads.find((x) => x.id === threadId)
  if (t) t.read = st.counter - 1
}
/** Tidying up: nothing is ever deleted. `on` is today; a pin list is written out the first time you change it. */
export function keepPhone(st: PhoneState, act: 'pin' | 'unpin' | 'archive' | 'restore' | 'readAll' | 'archiveOld', ids: string[], today: string, pins: string[]): void {
  if (act === 'readAll') { for (const t of st.threads) t.read = st.counter - 1; return }
  for (const id of ids) {
    if (act === 'pin') st.pins = [...(st.pins ?? pins).filter((x) => x !== id), id]
    else if (act === 'unpin') st.pins = (st.pins ?? pins).filter((x) => x !== id)
    else if (act === 'restore') delete st.archived?.[id]
    else { (st.archived ??= {})[id] = { n: st.counter, on: today }; markRead(st, id) }
  }
}
export function unreadIn(t: PhoneThreadState): number {
  return t.msgs.filter((m) => m.by !== 'me' && !m.note && m.call !== 'taken' && m.n > t.read).length
}
