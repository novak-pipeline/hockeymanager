/**
 * What the phone screen and the ringing strip read (docs/PHONE.md): the thread list,
 * one open conversation, the phone book. Strings and small numbers only.
 */
import { openTalkIn, unreadIn } from './desk'
import type { Topic } from './scan'
import { addDays, dayWords, type CoachAsk, type PhoneLink, type PhoneMsg, type PhoneOption, type PhoneRole, type PhoneState } from './types'

/** Who is at the other end. */
export interface PhoneContact { name: string; role: PhoneRole; sub: string; faceId?: string; playerId?: string; teamId?: string; teamAbbr?: string; /** His club's colour (0xRRGGBB), behind the initials of a man with no picture. */ color?: number; /** A group chat: who is in it. */ faces?: Array<{ name: string; faceId?: string }> }

/** Who he is to you today, beside the conversation. `mood` is his morale, for the word only. */
export interface PhoneSide {
  lines: Array<{ k: 'line' | 'lately' | 'season' | 'contract' | 'injury' | 'forUs' | 'record' | 'standing' | 'lastDeal' | 'clients' | 'strength' | 'named' | 'wants' | 'trust'; v: string }>
  mood?: number
  promises: Array<{ text: string; status: 'open' | 'kept' | 'broken' }>
  said: Array<{ text: string; on: string }>
}

export interface PhoneListRow extends PhoneContact {
  threadId: string
  last: string
  lastMine: boolean
  at: string
  unread: number
  /** He is waiting for your answer, until this day ("Nov 14"). */
  waiting?: string
  /** A call you can still take or return. */
  ringing?: string
  /** He is at your door. */
  door?: true
  pinned?: true
  /** Put away by you; comes back when somebody writes. */
  archived?: true
}
export interface PhoneRing extends PhoneContact { talkId: string; threadId: string; /** Not shown to the GM as a new ring once he let it go. */ letGo: boolean; until: string }
export interface PhoneView {
  rows: PhoneListRow[]
  unread: number
  waiting: number
  rings: PhoneRing[]
  reach: PhoneState['reach']
  agmTakesCalls: boolean
  /** The owner rings about the GM's own contract: once per offer. */
  board?: { id: string; spoken: string }
}
/** Something older that belongs in this thread: a trade question, a call about a player. */
export interface PhoneExtra { by: string; text: string; at: string; note?: true; scene?: true; call?: 'taken' | 'missed'; act?: PhoneMsg['act'] }
/** A player's call in this thread (playerCall.ts): waiting to be taken, or on the line. */
export interface PhonePending { talkId: string; state: 'ring' | 'mine'; options: PhoneOption[]; at: string; /** Last day he waits. */ until?: string; /** He is at your door, not on the phone. */ door?: true; /** You said you would call him back. */ promised?: true }
export interface PhoneConversation extends PhoneContact {
  threadId: string
  msgs: PhoneMsg[]
  talkId?: string
  medium?: 'text' | 'call'
  options: PhoneOption[]
  /** Your message is out and he has not answered yet. */
  sent?: true
  until?: string
  ringing?: true
  link?: PhoneLink
  side?: PhoneSide
  /** You asked to be reminded about him on this day. */
  remindOn?: string
  topics: Array<{ story: string; label: string }>
  /** A player's call: the talk gets the room of a call. */
  talk?: { door?: true; promised?: true }
}
export type BookGroup = 'pinned' | 'forward' | 'defence' | 'goalie' | 'farm' | 'staff' | 'gm' | 'agent' | 'former'
export interface PhoneBookRow extends PhoneContact {
  threadId: string
  topics: Array<{ story: string; label: string }>
  group: BookGroup
  pinned?: true
  /** Where he plays: line, pair or net from 1; 0 = not dressed. */
  at?: number
  pos?: string
  /** The one thing worth knowing today. */
  today?: { k: 'waiting' | 'hurt' | 'unhappy' | 'contract'; v?: string }
  /** Nothing to do with him right now, and why. He can still be read when there is a thread. */
  off?: 'nothing' | 'closed'
  /** There is a thread with him. */
  thread?: true
}

export interface PhoneSource {
  contact: (threadId: string) => PhoneContact | null
  extras: (threadId: string) => PhoneExtra[]
  side?: (threadId: string) => PhoneSide | null
  link?: (threadId: string) => PhoneLink | undefined
  pending?: (threadId: string) => PhonePending | undefined
  /** The coach waits for a word about a rule (career/coachDesk.ts). */
  asks?: (threadId: string) => CoachAsk | undefined
}

const merged = (st: PhoneState, threadId: string, src: PhoneSource): PhoneMsg[] => {
  const own = st.threads.find((t) => t.id === threadId)?.msgs ?? []
  const more = src.extras(threadId).map((e, i): PhoneMsg => ({ n: -1000 + i, by: e.by, text: e.text, at: e.at, ...(e.note ? { note: true as const } : {}), ...(e.scene ? { scene: true as const } : {}), ...(e.call ? { call: e.call } : {}), ...(e.act ? { act: e.act } : {}) }))
  return [...own, ...more].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.n - b.n))
}

const askUntil = (a: CoachAsk): string => dayWords(addDays(a.on, a.kind === 'later' ? 6 : 3))

/** The list has the date beside it: "On Nov 13 Vane took ..." of that same day drops it. */
export function previewOf(text: string, at: string): string {
  const lead = `On ${dayWords(at)} `
  return text.startsWith(lead) ? text.charAt(lead.length).toUpperCase() + text.slice(lead.length + 1) : text
}
/** Your coach, your captain and the assistant GM are on top until you choose yourself. */
export const pinsOf = (st: PhoneState, captainId?: string): string[] => st.pins ?? ['coach', ...(captainId ? [`player:${captainId}`] : []), 'agm']

export function phoneView(st: PhoneState, src: PhoneSource, extraThreads: string[], captainId?: string): PhoneView {
  const pins = new Set(pinsOf(st, captainId))
  const ids = [...new Set([...st.threads.map((t) => t.id), ...st.talks.filter((t) => t.state !== 'done').map((t) => t.threadId), ...extraThreads])]
  const rows: PhoneListRow[] = []
  for (const threadId of ids) {
    const who = src.contact(threadId)
    if (!who) continue
    const msgs = merged(st, threadId, src).filter((m) => !m.note)
    const talk = openTalkIn(st, threadId)
    const last = msgs[msgs.length - 1]
    const call = src.pending?.(threadId)
    if (!last && !talk && !call) continue
    const own = st.threads.find((t) => t.id === threadId)
    rows.push({
      ...who, threadId, last: call?.state === 'ring' && !call.promised ? (call.door ? ':door' : ':ring') : last ? (last.call ? `:${last.call}` : previewOf(last.text, last.at)) : ':ring', lastMine: last?.by === 'me', at: call && (!last || last.at < call.at) ? call.at : last?.at ?? `${talk!.openedOn}T18:00`,
      unread: own ? unreadIn(own) : 0,
      ...(talk?.state === 'mine' && !(talk.byMe && talk.medium === 'call') ? { waiting: dayWords(talk.lapseOn) } : {}),
      ...(talk?.state === 'ring' ? { ringing: talk.id } : {}),
      // His call comes first: a question by text can wait until you hang up.
      ...(call ? (call.state === 'mine' ? { waiting: call.until ?? '-' } : { ringing: call.talkId }) : {}),
      ...(call?.door ? { door: true as const } : {}),
      ...(!call && src.asks?.(threadId) ? { waiting: askUntil(src.asks(threadId)!) } : {}),
      ...(pins.has(threadId) ? { pinned: true as const } : {}),
    })
    const row = rows[rows.length - 1]!, put = st.archived?.[threadId]
    // Put away until something new comes: a message, a call, a question.
    if (put && !row.waiting && !row.ringing && !own?.msgs.some((m) => m.n >= put.n) && row.at.slice(0, 10) <= put.on) row.archived = true
  }
  const first = (r: PhoneListRow): number => (r.waiting || r.ringing ? 0 : r.pinned ? 1 : 2)
  rows.sort((a, b) => first(a) - first(b) || (a.at < b.at ? 1 : a.at > b.at ? -1 : a.name < b.name ? -1 : 1))
  const rings = st.talks.filter((t) => t.state === 'ring').flatMap((t) => {
    const who = src.contact(t.threadId)
    return who ? [{ ...who, talkId: t.id, threadId: t.threadId, letGo: !!t.f.letGo, until: dayWords(t.lapseOn) }] : []
  })
  return {
    rows, rings, reach: st.reach, agmTakesCalls: st.agmTakesCalls,
    unread: rows.reduce((n, r) => n + (r.unread > 0 ? 1 : 0), 0),
    waiting: rows.filter((r) => r.waiting || r.ringing).length,
  }
}

export function conversation(st: PhoneState, src: PhoneSource, threadId: string, topics: Topic[]): PhoneConversation | null {
  const who = src.contact(threadId)
  if (!who) return null
  const talk = [...st.talks].reverse().find((t) => t.threadId === threadId)
  const open = talk && talk.state !== 'done' ? talk : undefined
  const link = src.link?.(threadId) ?? talk?.link
  const side = src.side?.(threadId)
  const call = src.pending?.(threadId)
  if (call) {
    return {
      ...who, threadId, msgs: merged(st, threadId, src).slice(-60), options: call.state === 'mine' ? call.options : [],
      talkId: call.talkId, medium: 'call', ...(call.until ? { until: call.until } : {}), ...(call.state === 'ring' ? { ringing: true as const } : {}),
      ...(side ? { side } : {}), topics: [], talk: { ...(call.door ? { door: true as const } : {}), ...(call.promised ? { promised: true as const } : {}) },
    }
  }
  const ask = src.asks?.(threadId)
  if (ask) return { ...who, threadId, msgs: merged(st, threadId, src).slice(-60), options: ask.options, talkId: ask.id, medium: 'text', until: askUntil(ask), ...(side ? { side } : {}), topics: [] }
  return {
    ...who, threadId, msgs: merged(st, threadId, src).slice(-60), options: open?.state === 'mine' ? open.options : [],
    ...(open ? { talkId: open.id, medium: open.medium } : {}),
    ...(open?.state === 'theirs' ? { sent: true as const } : {}),
    ...(open && open.state !== 'theirs' ? { until: dayWords(open.lapseOn) } : {}),
    ...(open?.state === 'ring' ? { ringing: true as const } : {}),
    ...(link ? { link } : {}),
    ...(side ? { side } : {}),
    topics: topics.map((t) => ({ story: t.story, label: t.label })),
  }
}
