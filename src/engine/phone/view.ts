/**
 * What the phone screen and the ringing strip read (docs/PHONE.md): the thread list,
 * one open conversation, the phone book. Strings and small numbers only.
 */
import { openTalkIn, unreadIn } from './desk'
import type { Topic } from './scan'
import { dayWords, type PhoneLink, type PhoneMsg, type PhoneOption, type PhoneRole, type PhoneState } from './types'

/** Who is at the other end. */
export interface PhoneContact { name: string; role: PhoneRole; sub: string; faceId?: string; playerId?: string; teamId?: string; teamAbbr?: string; /** His club's colour (0xRRGGBB), behind the initials of a man with no picture. */ color?: number; /** A group chat: who is in it. */ faces?: Array<{ name: string; faceId?: string }> }

/** Who he is to you today, beside the conversation. `mood` is his morale, for the word only. */
export interface PhoneSide {
  lines: Array<{ k: 'season' | 'contract' | 'injury' | 'forUs' | 'record' | 'standing' | 'lastDeal' | 'clients' | 'strength' | 'named' | 'wants' | 'trust' | 'close' | 'favourite' | 'lastWrote'; v: string }>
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
export interface PhoneExtra { by: string; text: string; at: string; note?: true; call?: 'taken' }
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
  topics: Array<{ story: string; label: string }>
}
export interface PhoneBookRow extends PhoneContact { threadId: string; topics: Array<{ story: string; label: string }> }

export interface PhoneSource {
  contact: (threadId: string) => PhoneContact | null
  extras: (threadId: string) => PhoneExtra[]
  side?: (threadId: string) => PhoneSide | null
  link?: (threadId: string) => PhoneLink | undefined
}

const merged = (st: PhoneState, threadId: string, src: PhoneSource): PhoneMsg[] => {
  const own = st.threads.find((t) => t.id === threadId)?.msgs ?? []
  const more = src.extras(threadId).map((e, i): PhoneMsg => ({ n: -1000 + i, by: e.by, text: e.text, at: e.at, ...(e.note ? { note: true as const } : {}), ...(e.call ? { call: e.call } : {}) }))
  return [...own, ...more].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.n - b.n))
}

export function phoneView(st: PhoneState, src: PhoneSource, extraThreads: string[]): PhoneView {
  const ids = [...new Set([...st.threads.map((t) => t.id), ...st.talks.filter((t) => t.state !== 'done').map((t) => t.threadId), ...extraThreads])]
  const rows: PhoneListRow[] = []
  for (const threadId of ids) {
    const who = src.contact(threadId)
    if (!who) continue
    const msgs = merged(st, threadId, src).filter((m) => !m.note)
    const talk = openTalkIn(st, threadId)
    const last = msgs[msgs.length - 1]
    if (!last && !talk) continue
    const own = st.threads.find((t) => t.id === threadId)
    rows.push({
      ...who, threadId, last: last ? (last.call ? `:${last.call}` : last.text) : ':ring', lastMine: last?.by === 'me', at: last?.at ?? `${talk!.openedOn}T18:00`,
      unread: own ? unreadIn(own) : 0,
      ...(talk?.state === 'mine' ? { waiting: dayWords(talk.lapseOn) } : {}),
      ...(talk?.state === 'ring' ? { ringing: talk.id } : {}),
    })
  }
  rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.name < b.name ? -1 : 1))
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
