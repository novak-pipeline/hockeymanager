/**
 * THE PHONE, its shapes (docs/PHONE.md). One phone: a thread per person, the talks
 * that are open on it, what was said (so it can be quoted later), and the call log.
 * JSON-safe and additive: an old save has no phone and gets an empty one.
 */
import type { ContentUse } from '@engine/story/contentEngine'
import type { Lines, TeamTactics } from '@domain'
import type { LineupRule } from '@engine/league/lineupRules'
import type { LineupTrace } from '@engine/league/lineupWhy'

export type PhoneRole = 'player' | 'former' | 'agent' | 'gm' | 'coach' | 'agm' | 'scout' | 'owner' | 'friend' | 'group'

/** One message. `by`: 'me', a person's name (a group chat), or '' for the man the thread is with. */
export interface PhoneMsg {
  n: number
  by: string
  text: string
  /** Fiction clock: "2030-11-12T19:42". */
  at: string
  /** A line about a call instead of a text: taken, missed, or let go. */
  call?: 'taken' | 'missed'
  /** What came of it, in small print: "Kowal sits the next game." */
  note?: true
  /** A scene in your office: told, not said. */
  scene?: true
  /** What you hear him do as he says it (a player's call). */
  act?: 'laughs' | 'quiet' | 'snaps' | 'sighs' | 'hangs'
}

export type PhoneTone = 'warm' | 'straight' | 'push' | 'joke' | 'cold'

/** A reply the GM can send: `text` is what he types (or says). */
export interface PhoneOption { id: string; text: string; tone: PhoneTone; /** A question, not an answer (a player's call). */ ask?: true }

export type PhoneFacts = Record<string, string | number | boolean>

/** What one choice does to the club. Applied by the career; every one is a real value. */
export type PhoneEffect =
  | { k: 'morale'; playerId: string; d: number }
  | { k: 'form'; playerId: string; d: number }
  | { k: 'room'; d: number }
  /** The men in the room who are close to him. */
  | { k: 'friendsOf'; playerId: string; d: number }
  | { k: 'gm'; teamId: string; d: number }
  | { k: 'agent'; name: string; d: number }
  | { k: 'board'; confidence?: number; patience?: number }
  | { k: 'sit'; playerId: string }
  | { k: 'watch'; playerId: string }
  | { k: 'practice'; focus: 'recovery' | 'defense' }
  /** "Put it on paper": that one club makes its real offer for him. */
  | { k: 'offer'; playerId: string; teamId: string }
  /** The question itself wears on a rival GM (the contact budget). */
  | { k: 'contact'; teamId: string }
  /** He hears that you stood by him. */
  | { k: 'backed'; playerId: string }
  /** His name went round: the living ledger's quiet leak roll. */
  | { k: 'leak'; playerId: string }
  /** He got it off his chest: the memory `kind` weighs a little less. */
  | { k: 'ease'; playerId: string; kind: string }
  /** You take it to the coach: a line for him, or a man beside him or away from him (career/coachDesk.ts, askRule). */
  | { k: 'askLine'; playerId: string; line: number }
  | { k: 'askPair'; playerId: string; mateId: string; apart: boolean }
  | { k: 'focus'; playerId: string; focus: 'offense' | 'defense' | 'skating' | 'physical' }
  | { k: 'mentor'; playerId: string; kidId: string }
  | { k: 'job'; playerId: string; role: string }
  /** A leader talked to him. Once a month counts. */
  | { k: 'word'; playerId: string; d: number }
  /** You name a system: his read of it, as facts. Then: from now on, every other game first, or five games and a report. */
  | { k: 'sysLook'; system: string }
  | { k: 'system'; system: string; how: 'now' | 'ease' | 'try'; against: boolean }
  /** His own idea, taken up: the man on that line, as a standing rule. */
  | { k: 'coachRule'; playerId: string; line: number }
  | { k: 'callUp'; playerId: string }
  | { k: 'remind'; threadId: string; days: number }
  /** The agent puts the talks in the paper. */
  | { k: 'press'; playerId: string; agent: string }

export interface PhoneLink { label: string; screen: 'trades' | 'faMarket' | 'player' | 'gmCareer' | 'practice' | 'tactics' | 'phone'; playerId?: string; teamId?: string; threadId?: string }

export interface PhoneTalk {
  id: string
  story: string
  threadId: string
  medium: 'text' | 'call'
  /** ring: his call is coming in or was missed and can be returned. mine: your turn. theirs: he is typing (days). */
  state: 'ring' | 'mine' | 'theirs' | 'done'
  /** Nobody waits for ever: after this day it closes by itself, at no cost. ISO date. */
  lapseOn: string
  openedOn: string
  f: PhoneFacts
  step: string
  options: PhoneOption[]
  /** The answer that is on its way, and the day it lands. */
  pending?: { on: string; option: string }
  link?: PhoneLink
  /** You started it. */
  byMe?: true
  /** The one-time key it was opened on. */
  key?: string
}

/** What you told somebody, kept so he can say it back. */
export interface PhoneMemory { threadId: string; story: string; key: string; said: string; on: string; year: number; ref?: string }

export interface PhoneThreadState { id: string; msgs: PhoneMsg[]; read: number; /** How close (family and friends), 0-100. */ close?: number; /** The lines used in it lately: two people do not hear the same answer from each other every month. */ used?: string[] }

export interface PhoneState {
  threads: PhoneThreadState[]
  talks: PhoneTalk[]
  memory: PhoneMemory[]
  /** One-time keys: this story about this fact has been told. */
  done: string[]
  counter: number
  /** When a story last came, by story and by story|thread. */
  lastOf: Record<string, string>
  /** The men on the roster at the last look, and those who left it. */
  roster: string[]
  gone: Array<{ id: string; on: string; how: 'traded' | 'retired'; games: number }>
  ledger: ContentUse[]
  lastTick: string
  /** Who may write: everybody, work only, or only what needs an answer. */
  reach: 'all' | 'work' | 'urgent'
  /** Rival GMs' feelers and agents' pitches go to the assistant GM instead of ringing. */
  agmTakesCalls: boolean
  /** Practice goes back to what it was on this day (the group chat's "day off"). */
  practiceBack?: { on: string; focus: string }
  /** The days somebody got in touch, the last two weeks of them: the week's cap reads this. */
  came?: string[]
  /** What you settled with your coach (career/coachDesk.ts). Absent until you first ask him for something. */
  coach?: CoachBook
  lines?: CoachLinesMemo
  /** Kept on top of the list. Absent: your coach, your captain and the assistant GM. */
  pins?: string[]
  /** "Remind me about him": the day the assistant GM brings him up. One for each man. */
  remind?: Array<{ threadId: string; on: string; set: string }>
  /** What your men told you when you rang them, newest last (his page and his thread show it). */
  told?: Array<{ playerId: string; story: string; text: string; on: string }>
  /** Put away: hidden until somebody writes in it again. Nothing is ever deleted. */
  archived?: Record<string, { n: number; on: string }>
}

/** He waits for a word from you about a rule: he disagrees, or it has not worked. */
export interface CoachAsk { id: string; kind: 'push' | 'later' | 'try'; rule: LineupRule; on: string; options: PhoneOption[] }
export interface CoachBook {
  rules: LineupRule[]
  asks: CoachAsk[]
  n: number
  /** How far he goes along with you, 0-100. Low: he argues sooner. */
  trust: number
  /** A system being brought in, or tried for five games: what we played before, and the table when it started. */
  system?: { id: string; was: string; wasTactics: TeamTactics; how: 'ease' | 'try'; coachId: string; on: string; year: number; at: { gp: number; w: number; l: number; o: number; gf: number; ga: number }; told?: true; done?: { w: number; l: number; o: number; gf: number; ga: number } }
  /** Rules your own board has overruled since. */
  drawn?: string[]
}
/** The last time your coach set the lines: what stood before, what he made of it, and the sums he decided with. */
export interface CoachLinesMemo { on: string; was: Lines; now: Lines; trace: LineupTrace }
export const COACH_TRUST = 60

export function emptyPhone(): PhoneState {
  return { threads: [], talks: [], memory: [], done: [], counter: 1, lastOf: {}, roster: [], gone: [], ledger: [], lastTick: '', reach: 'all', agmTakesCalls: false }
}

/** Old and half-written saves: fill what is missing, keep it bounded. */
export function hydratePhone(raw: Partial<PhoneState> | undefined): PhoneState {
  const st: PhoneState = { ...emptyPhone(), ...(raw ?? {}) }
  // (no family on the phone: Max, 2026-12-27; older saves lose those threads)
  return { ...st, threads: st.threads.filter((t) => !t.id.startsWith('family:')), talks: st.talks.filter((t) => !t.threadId.startsWith('family:')) }
}

/* ── the calendar, on ISO dates only (three phase clocks agree on those) ── */

export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso.slice(0, 10)}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}
export function dayGap(from: string, to: string): number {
  return Math.round((Date.parse(`${to.slice(0, 10)}T12:00:00Z`) - Date.parse(`${from.slice(0, 10)}T12:00:00Z`)) / 86_400_000)
}
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "in November", "last week", "last year": when something was said. */
export function whenSaid(on: string, today: string): string {
  const gap = dayGap(on, today)
  if (gap <= 1) return 'yesterday'
  if (gap < 14) return 'last week'
  if (gap > 330) return 'last year'
  return `in ${MONTH[Number(on.slice(5, 7)) - 1]}`
}
export function dayWords(iso: string): string {
  return `${MONTH[Number(iso.slice(5, 7)) - 1]!.slice(0, 3)} ${Number(iso.slice(8, 10))}`
}
